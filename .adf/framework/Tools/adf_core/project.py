"""Project storage, schema subset, snapshot, semantic checks and completion."""
import json
import os
import re
import stat
import tempfile
import uuid
from pathlib import Path
from datetime import datetime, timezone
from .distribution import InputError, ConflictError, destination, check_directory, inspect_path, git, sha256, json_bytes
from .gate import digest, stamp, evaluate


def require(condition, message):
    if not condition:
        raise InputError(message)


def no_duplicates(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key: " + key)
        result[key] = value
    return result


def reject_constant(value):
    raise InputError("nonfinite JSON: " + value)


def read_json(path):
    st = inspect_path(path)
    require(st is not None and stat.S_ISREG(st.st_mode), "missing/nonregular JSON: " + str(path))
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=no_duplicates, parse_constant=reject_constant)


def validate_schema(schema, value, label="$"):
    def fail():
        raise InputError("schema mismatch: " + label)
    if "const" in schema and (type(value) is not type(schema["const"]) or value != schema["const"]):
        fail()
    if "enum" in schema and value not in schema["enum"]:
        fail()
    if "anyOf" in schema:
        for branch in schema["anyOf"]:
            try:
                validate_schema(branch, value, label)
                return
            except InputError:
                pass
        fail()
    typ = schema.get("type")
    types = {"object": dict, "array": list, "string": str, "boolean": bool, "integer": int, "null": type(None)}
    if typ and type(value) is not types[typ]:
        fail()
    if typ == "object":
        props = schema.get("properties", {})
        if any(k not in value for k in schema.get("required", [])) or (schema.get("additionalProperties") is False and set(value) - set(props)):
            fail()
        for key, val in value.items():
            if key in props:
                validate_schema(props[key], val, label + "." + key)
    if typ == "array":
        if len(value) < schema.get("minItems", 0) or (schema.get("uniqueItems") and len({digest(x) for x in value}) != len(value)):
            fail()
        for i, val in enumerate(value):
            validate_schema(schema["items"], val, f"{label}[{i}]")
    if typ == "string":
        if len(value) < schema.get("minLength", 0) or ("pattern" in schema and not re.fullmatch(schema["pattern"], value)):
            fail()
        if schema.get("format") == "date-time":
            if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)", value):
                fail()
            stamp(value)
    if typ == "integer" and (value < schema.get("minimum", value) or value > schema.get("maximum", value)):
        fail()


def index(items, key):
    result = {x[key]: x for x in items}
    require(len(result) == len(items), "duplicate " + key)
    return result


def excluded(rel):
    return rel == ".adf/state.json" or rel.startswith((".adf/evidence/", ".adf/approvals/", ".adf/reports/"))


def snapshot(root):
    # Product paths may contain Unicode. Git NUL separation preserves spaces.
    paths = set(os.fsdecode(x) for x in git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split(b"\0") if x)
    modes = git(root, "ls-files", "--stage", "-z")
    for entry in modes.split(b"\0"):
        if not entry:
            continue
        meta, rel = entry.split(b"\t", 1)
        mode, _, stage = meta.split()
        require(stage == b"0" and mode in (b"100644", b"100755"), "unmerged or unsupported Git entry: " + os.fsdecode(rel))
    rows, folded = [], set()
    for rel in sorted(paths):
        if excluded(rel):
            continue
        parts = rel.split("/")
        require(all(p not in ("", ".", "..") and "\\" not in p and ":" not in p for p in parts), "unsafe Git path: " + rel)
        require(rel.casefold() not in folded, "case collision: " + rel)
        folded.add(rel.casefold())
        path = root.joinpath(*parts)
        check_directory(path.parent)
        st = inspect_path(path)
        if st is None:
            rows.append([rel, "missing", None])
        else:
            require(stat.S_ISREG(st.st_mode), "unsupported file: " + rel)
            rows.append([rel, "file", sha256(path.read_bytes())])
    return digest(rows), paths


class Project:
    def __init__(self, root):
        self.root = Path(os.path.abspath(root))
        check_directory(self.root)
        top = Path(os.fsdecode(git(self.root, "rev-parse", "--show-toplevel").rstrip(b"\r\n"))).resolve()
        require(top == self.root.resolve(), "use Git project root")
        self.core = ".adf/framework/Core/"
        self.manifest = read_json(destination(self.root, ".adf/manifest.json"))
        # The installed schema is part of the trusted distribution, not a security boundary.
        self.check("manifest", self.manifest)
        managed = index(self.manifest["managed_files"], "path")
        expected = {self.core + p for p in ("workflow.json", "AI_RULES.md", "APPROVAL.md", "GIT_RULES.md", "WORKFLOW.md", "QUALITY.md", "TESTING.md", "DATA_CONTRACT.md", "PROJECT_GUIDE.md", *("Schemas/" + n + ".schema.json" for n in ("manifest", "project", "state", "evidence", "approval", "report")))}
        expected.update(".adf/framework/Tools/" + p for p in ("adf.py", "adf_core/distribution.py", "adf_core/gate.py", "adf_core/project.py", "adf_core/verification.py", "adf_core/report.py", "adf_core/update.py"))
        require(expected <= set(managed), "missing managed file entries")
        for rel, item in managed.items():
            require(rel.startswith(".adf/framework/"), "managed path outside framework")
            p = destination(self.root, rel)
            st = inspect_path(p)
            require(st is not None and stat.S_ISREG(st.st_mode) and sha256(p.read_bytes()) == item["sha256"], "managed file missing/modified: " + rel)
        self.version = self.manifest["framework_version"]
        self.project = self.load("project", ".adf/project.json")
        self.state = self.load("state", ".adf/state.json")
        self.plan = digest({k: v for k, v in self.project.items() if k != "approved_plan_id"})
        self.stages = index(self.project["stages"], "id")
        self.checks = index(self.project["checks"], "id")
        self.validate_plan()
        self.snapshot, paths = snapshot(self.root)
        for rel in set(managed) | {".adf/manifest.json", ".adf/project.json"} | set(self.project["required_documents"]):
            require(rel in paths and not excluded(rel), "required input not in snapshot: " + rel)
        self.evidence = self.records("evidence", "evidence_id")
        self.approvals = self.records("approval", "approval_id")
        self.history = self.state["completed_stages"]
        self.validate_records()
        self.valid_history = self.validate_history()

    def check(self, kind, value):
        schema = read_json(destination(self.root, self.core + "Schemas/" + kind + ".schema.json"))
        validate_schema(schema, value)

    def load(self, kind, rel):
        value = read_json(destination(self.root, rel))
        self.check(kind, value)
        return value

    def validate_plan(self):
        workflow = read_json(destination(self.root, self.core + "workflow.json"))["stages"]
        for s in workflow:
            current = self.stages.get(s["id"])
            require(current is not None and set(s["depends_on"]) <= set(current["depends_on"]), "missing standard stage/dependency")
            if s["approval_policy"] == "required":
                require(current["approval_required"], "mandatory stage approval disabled")
            for c in s["checks"]:
                item = self.checks.get(c["id"])
                require(item and item["required"] and item["stage_id"] == s["id"], "standard check removed or weakened")
                if s["approval_policy"] == "required":
                    require(item["applicability"] == "applicable" and not item["waivable"], "nonwaivable check weakened")
                if c["id"] in ("S04-C2", "S08-C2", "S10-C3") and item["applicability"] == "applicable":
                    require(item["method"] == "manual", "human evaluation requires manual method")
        visited, active = set(), set()
        def visit(sid):
            require(sid in self.stages and sid not in active, "unknown/cyclic stage dependency")
            if sid in visited:
                return
            active.add(sid)
            for dep in self.stages[sid]["depends_on"]:
                visit(dep)
            active.remove(sid)
            visited.add(sid)
        for sid, stage in self.stages.items():
            visit(sid)
            require(set(stage["check_ids"]) == {c["id"] for c in self.checks.values() if c["stage_id"] == sid}, "check ownership mismatch")
        for c in self.checks.values():
            require(c["stage_id"] in self.stages, "unknown check stage")
            require((c["applicability_reason"] is None) == (c["applicability"] == "applicable"), "applicability reason mismatch")
            if c["method"] == "command":
                require(c["argv"] and c["cwd"] is not None and c["timeout_seconds"] is not None, "invalid command definition")
                if c["cwd"] != ".":
                    p = destination(self.root, c["cwd"])
                    require(not excluded(c["cwd"] + "/"), "excluded command cwd")
                    check_directory(p)
            else:
                require(not c["argv"] and c["cwd"] is None and c["timeout_seconds"] is None, "invalid manual/review definition")
        for rel in self.project["required_documents"]:
            p = destination(self.root, rel)
            st = inspect_path(p)
            require(st is not None and stat.S_ISREG(st.st_mode), "required document missing: " + rel)
        for d in self.project["delegations"]:
            require(set(d["stage_ids"]) <= set(self.stages), "unknown delegated stage")
            for rel in d["allowed_paths"]:
                if rel != ".":
                    destination(self.root, rel)

    def records(self, kind, id_key):
        dirname = ".adf/approvals" if kind == "approval" else ".adf/evidence"
        folder = destination(self.root, dirname)
        check_directory(folder)
        records = []
        if folder.exists():
            for path in sorted(folder.glob("*.json")):
                r = self.load(kind, dirname + "/" + path.name)
                require(path.stem == r[id_key], "record filename/ID mismatch")
                records.append(r)
        index(records, id_key)
        return records

    def validate_records(self):
        evidence = index(self.evidence, "evidence_id")
        for e in self.evidence:
            require(e["project_id"] == self.project["project_id"] and stamp(e["started_at"]) <= stamp(e["ended_at"]), "invalid evidence identity/time")
            if e["plan_hash"] == self.plan:
                c = self.checks.get(e["check_id"])
                require(c and c["stage_id"] == e["stage_id"] and e["method"] == c["method"] and e["check_definition_hash"] == digest(c), "current evidence definition mismatch")
            if e["status"] == "blocked":
                require(e["reason"], "blocked evidence needs reason")
            else:
                require(e["artifacts"], "execution evidence requires artifact")
            if e["method"] == "command":
                if e["status"] != "blocked":
                    require(type(e["exit_code"]) is int and (e["exit_code"] == 0) == (e["status"] == "passed"), "exit code/status mismatch")
            else:
                require(e["exit_code"] is None and (e["method"] != "manual" or e["human_reference"]), "invalid manual/review evidence")
            index(e["artifacts"], "path")
            for item in e["artifacts"]:
                rel = item["path"]
                require(rel.startswith(".adf/evidence/") and not rel.endswith(".json") or rel.startswith(".adf/evidence/artifacts/"), "artifact path must not be a record")
                p = destination(self.root, rel)
                st = inspect_path(p)
                require(st is not None and stat.S_ISREG(st.st_mode) and sha256(p.read_bytes()) == item["sha256"], "artifact missing/modified: " + rel)
        for a in self.approvals:
            require(a["project_id"] == self.project["project_id"], "wrong approval project")
            kind = a["kind"]
            require((a["snapshot_id"] is None) == (kind in ("plan", "applicability")), "approval snapshot mismatch")
            if kind in ("plan", "applicability"):
                require(not a["evidence_ids"], "unexpected evidence reference")
            if kind == "plan":
                require(a["target_id"] == self.project["project_id"], "wrong plan approval target")
            if a["plan_hash"] == self.plan and kind != "plan":
                require(a["target_id"] in (self.stages if kind == "stage" else self.checks), "unknown approval target")
            for eid in a["evidence_ids"]:
                e = evidence.get(eid)
                require(e and e["plan_hash"] == a["plan_hash"] and e["snapshot_id"] == a["snapshot_id"] and stamp(e["ended_at"]) <= stamp(a["created_at"]), "approval evidence mismatch")
                require((kind == "stage" and e["stage_id"] == a["target_id"]) or (kind == "waiver" and e["check_id"] == a["target_id"]), "approval evidence target mismatch")
        if self.project["approved_plan_id"] is not None:
            require(self.project["approved_plan_id"] in {a["approval_id"] for a in self.approvals}, "unknown plan approval reference")

    def validate_history(self):
        index(self.history, "completion_id")
        es = index(self.evidence, "evidence_id")
        aps = index(self.approvals, "approval_id")
        valid = []
        for h in self.history:
            end = stamp(h["completed_at"])
            for eid in h["evidence_ids"]:
                e = es.get(eid)
                require(e and all(e[k] == h[k] for k in ("stage_id", "plan_hash", "snapshot_id", "framework_version")) and stamp(e["ended_at"]) <= end, "completion evidence mismatch")
            for aid in h["approval_ids"]:
                a = aps.get(aid)
                require(a and a["plan_hash"] == h["plan_hash"] and a["decision"] == "approved" and stamp(a["created_at"]) <= end and (a["snapshot_id"] is None or a["snapshot_id"] == h["snapshot_id"]), "completion approval mismatch")
            if h["plan_hash"] != self.plan or h["framework_version"] != self.version:
                continue
            report = evaluate(self.project, self.version, h["snapshot_id"], self.evidence, self.approvals, valid, h["stage_id"], end)
            require(report["decision"] == h["decision"] and set(report["approval_ids"]) == set(h["approval_ids"]) and {r["evidence_id"] for r in report["checks"] if r["evidence_id"]} == set(h["evidence_ids"]), "invalid completion history")
            valid.append(h)
        return valid

    def gate(self, stage):
        result = evaluate(self.project, self.version, self.snapshot, self.evidence, self.approvals, self.valid_history, stage)
        self.check("report", result)
        return result

    def status(self):
        current = {h["stage_id"] for h in self.valid_history}
        return dict(project_id=self.project["project_id"], plan_hash=self.plan, snapshot_id=self.snapshot, framework_version=self.version, completed=len(current), total=len(self.stages), stages=[dict(id=s["id"], completed=s["id"] in current, decision=self.gate(s["id"])["decision"]) for s in self.stages.values()])

    def complete(self, stage):
        result = self.gate(stage)
        if result["decision"] == "blocked":
            return result
        if snapshot(self.root)[0] != self.snapshot:
            raise InputError("snapshot changed during completion")
        entry = dict(completion_id=uuid.uuid4().hex, stage_id=stage, plan_hash=self.plan, snapshot_id=self.snapshot, framework_version=self.version, evidence_ids=[r["evidence_id"] for r in result["checks"] if r["evidence_id"]], approval_ids=result["approval_ids"], completed_at=datetime.now(timezone.utc).isoformat(), decision=result["decision"])
        if any(all(h[k] == entry[k] for k in ("stage_id", "plan_hash", "snapshot_id", "framework_version", "evidence_ids", "approval_ids", "decision")) for h in self.valid_history):
            return result
        value = dict(schema_version=1, completed_stages=self.history + [entry])
        self.check("state", value)
        path = destination(self.root, ".adf/state.json")
        require(read_json(path) == self.state, "state changed during completion")
        # Temporary file in excluded reports directory avoids snapshot churn.
        directory = destination(self.root, ".adf/reports")
        directory.mkdir(exist_ok=True)
        temp = None
        try:
            with tempfile.NamedTemporaryFile(dir=directory, delete=False) as out:
                temp = Path(out.name)
                out.write(json_bytes(value))
            os.replace(temp, path)
        finally:
            if temp and temp.exists():
                temp.unlink()
        return result
