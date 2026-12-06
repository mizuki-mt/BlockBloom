"""Command evidence and read-only Git scope checks (single-writer operation)."""
import hashlib
import json
import os
import platform
import re
import signal
import stat
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

LOG_LIMIT = 1024 * 1024


def now():
    return datetime.now(timezone.utc).isoformat()


def canonical_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()).hexdigest()


def safe_path(root, rel):
    if not isinstance(rel, str) or not rel or "\\" in rel or ":" in rel or any(x in ("", ".", "..") for x in rel.split("/")):
        raise ValueError("invalid relative path: " + str(rel))
    p = root
    for part in rel.split("/"):
        p = p / part
        try:
            st = p.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(st.st_mode) or getattr(st, "st_file_attributes", 0) & 0x400:
            raise ValueError("link/reparse point: " + rel)
    return p


def git(root, *args):
    p = subprocess.run(["git", "-C", str(root), *args], capture_output=True, check=False)
    if p.returncode:
        raise ValueError("Git command failed: " + p.stderr.decode("utf-8", "replace").strip())
    return p.stdout


def approved_plan(project):
    p = project.project
    records = [a for a in project.approvals if a["project_id"] == p["project_id"] and a["kind"] == "plan" and a["target_id"] == p["project_id"] and a["plan_hash"] == project.plan and a["snapshot_id"] is None and not a["evidence_ids"]]
    def stamp(a):
        return datetime.fromisoformat(a["created_at"].replace("Z", "+00:00"))
    records.sort(key=stamp, reverse=True)
    return bool(records and (len(records) == 1 or stamp(records[0]) != stamp(records[1])) and records[0]["decision"] == "approved" and records[0]["approval_id"] == p["approved_plan_id"])


def run_check(project, check_id, snapshot_fn):
    if not approved_plan(project):
        raise ValueError("approved current plan required")
    c = project.checks.get(check_id)
    if not c or c["method"] != "command" or c["applicability"] != "applicable":
        raise ValueError("applicable command check required")
    root = project.root
    cwd = root if c["cwd"] == "." else safe_path(root, c["cwd"])
    argv = c["argv"]
    if snapshot_fn(root)[0] != project.snapshot:
        raise ValueError("snapshot changed before execution")
    eid = uuid.uuid4().hex
    started = now()
    begin = time.monotonic()
    status, code, reason = "blocked", None, None
    with tempfile.TemporaryFile() as output:
        try:
            if os.name == "nt" and Path(argv[0]).suffix.lower() in (".bat", ".cmd"):
                raise OSError("batch files are unsupported; use an approved executable")
            proc = subprocess.Popen(argv, cwd=cwd, shell=False, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT, start_new_session=(os.name == "posix"))
            try:
                code = proc.wait(timeout=c["timeout_seconds"])
                status = "passed" if code == 0 else "failed"
                reason = None if code == 0 else "nonzero exit code"
            except subprocess.TimeoutExpired:
                if os.name == "posix":
                    try:
                        os.killpg(proc.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                else:
                    proc.kill()
                code = proc.wait()
                reason = "timeout; child process cleanup not guaranteed on Windows"
        except OSError as exc:
            reason = "execution unavailable: " + str(exc)
        output.seek(0)
        data = output.read(LOG_LIMIT + 1)
    truncated = len(data) > LOG_LIMIT
    data = data[:LOG_LIMIT]
    if truncated:
        data += b"\n[ADF: output truncated]\n"
    try:
        changed = snapshot_fn(root)[0] != project.snapshot
    except (OSError, ValueError):
        changed = True
    if changed:
        status, reason = "blocked", "snapshot changed or could not be verified after execution"
    if truncated and status == "passed":
        status, reason = "blocked", "output limit exceeded; incomplete evidence"
    ended = now()
    rel = ".adf/evidence/artifacts/" + eid + ".log"
    log = safe_path(root, rel)
    record_path = safe_path(root, ".adf/evidence/" + eid + ".json")
    log.parent.mkdir(parents=True, exist_ok=True)
    record = dict(schema_version=1, evidence_id=eid, project_id=project.project["project_id"], stage_id=c["stage_id"], check_id=check_id, plan_hash=project.plan, snapshot_id=project.snapshot, check_definition_hash=canonical_hash(c), framework_version=project.version, method="command", status=status, environment=f"{platform.platform()}; Python {sys.version.split()[0]}; HEAD {git(root, 'rev-parse', 'HEAD').decode().strip()}; elapsed {time.monotonic()-begin:.3f}s", started_at=started, ended_at=ended, exit_code=code, artifacts=[dict(path=rel, sha256=hashlib.sha256(data).hexdigest())], human_reference=None, reason=reason)
    project.check("evidence", record)
    written = False
    try:
        with log.open("xb") as stream:
            written = True
            stream.write(data)
        with tempfile.NamedTemporaryFile(dir=log.parent, delete=False) as stream:
            temp = Path(stream.name)
            stream.write((json.dumps(record, ensure_ascii=False, indent=2) + "\n").encode())
        try:
            # Unique ID, single writer; publish complete JSON only.
            if record_path.exists():
                raise FileExistsError(record_path)
            os.replace(temp, record_path)
        finally:
            temp.unlink(missing_ok=True)
    except OSError:
        if written:
            log.unlink(missing_ok=True)
        raise
    return record


def diff_scope(root, base, allowed):
    root = Path(root).absolute()
    top = Path(os.fsdecode(git(root, "rev-parse", "--show-toplevel").rstrip(b"\r\n"))).resolve()
    if root.resolve() != top:
        raise ValueError("use Git project root")
    if not allowed:
        raise ValueError("at least one allowed path required")
    for rel in allowed:
        safe_path(root, rel)
    rev = git(root, "rev-parse", "--verify", "--end-of-options", base + "^{commit}").decode().strip()
    changes = set()
    for args in (("diff", "--name-only", "-z", "--no-renames", rev, "--"), ("diff", "--cached", "--name-only", "-z", "--no-renames", rev, "--"), ("diff", "--name-only", "-z", "--no-renames", "--"), ("ls-files", "--others", "--exclude-standard", "-z")):
        changes.update(os.fsdecode(x) for x in git(root, *args).split(b"\0") if x)
    outside = sorted(p for p in changes if not any(p == a or p.startswith(a + "/") for a in allowed))
    return dict(base_revision=rev, allowed_paths=allowed, changed_paths=sorted(changes), outside_paths=outside, decision="blocked" if outside else "ready")
