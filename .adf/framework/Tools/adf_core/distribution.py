"""Safe, explicit installation from a committed ADF source checkout."""
import hashlib
import json
import os
import re
import stat
import subprocess
from pathlib import Path


class InputError(ValueError):
    pass


class ConflictError(ValueError):
    pass


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def relative(value):
    if not isinstance(value, str) or not value:
        raise InputError("invalid relative path")
    parts = value.split("/")
    for part in parts:
        stem = part.split(".")[0].upper()
        if (not re.fullmatch(r"[A-Za-z0-9_.-]+", part) or part in (".", "..")
                or part.endswith(".") or part.lower() == ".git"
                or stem in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)),
                            *(f"LPT{i}" for i in range(1, 10))}):
            raise InputError(f"unsafe path: {value}")
    return parts


def inspect_path(path):
    """Reject links/reparse points, even dangling ones; None means absent."""
    try:
        st = path.lstat()
    except FileNotFoundError:
        return None
    if stat.S_ISLNK(st.st_mode) or getattr(st, "st_file_attributes", 0) & 0x400:
        raise ConflictError(f"link/reparse point: {path}")
    return st


def check_directory(path):
    if path.parent != path:
        check_directory(path.parent)
    st = inspect_path(path)
    if st and not stat.S_ISDIR(st.st_mode):
        raise ConflictError(f"not a directory: {path}")


def destination(root, rel):
    current = root
    for part in relative(rel):
        check_directory(current)
        if current.is_dir():
            for child in current.iterdir():
                if child.name.casefold() == part.casefold() and child.name != part:
                    raise ConflictError(f"case collision: {child}")
        current = current / part
        inspect_path(current)
    return current


def git(root, *args):
    try:
        result = subprocess.run(["git", "-C", str(root), *args], capture_output=True, check=False)
    except OSError:
        raise
    if result.returncode:
        raise InputError("git " + args[0] + " failed: " + result.stderr.decode("utf-8", "replace").strip())
    return result.stdout


def blob(root, revision, rel):
    relative(rel)
    info = git(root, "ls-tree", revision, "--", rel).decode("utf-8")
    if not info.startswith(("100644 blob ", "100755 blob ")) or not info.endswith("\t" + rel + "\n"):
        raise InputError(f"not a committed regular file: {rel}")
    return git(root, "show", revision + ":" + rel)


def load_plan(source, target, name, project_id):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}", project_id):
        raise InputError("project ID must be 1-128 ASCII letters/digits, hyphens or underscores")
    if not name or len(name) > 120 or not all(c.isalnum() or c in " -_" for c in name) or name != name.strip():
        raise InputError("name must contain 1-120 letters/digits, spaces, hyphens or underscores")
    source = source.resolve()
    target = Path(os.path.abspath(target))
    check_directory(target)
    if target == source or source in target.parents or target in source.parents:
        raise InputError("source and target must not overlap")
    git_root = Path(os.fsdecode(git(source, "rev-parse", "--show-toplevel").rstrip(b"\r\n"))).resolve()
    if git_root != source:
        raise InputError("source must be the framework repository root")
    rev = git(source, "rev-parse", "HEAD").decode().strip()
    version = blob(source, rev, "VERSION").decode("utf-8").strip()
    if not re.fullmatch(r"\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?", version):
        raise InputError("invalid VERSION")
    dist = json.loads(blob(source, rev, "Templates/distribution.json"))
    if dist.get("schema_version") != 1 or dist.get("generated_files") != [".adf/manifest.json"] or dist.get("empty_directories") != [".adf/approvals", ".adf/evidence", ".adf/reports"]:
        raise InputError("unsupported distribution contract")
    files, managed, sources = {}, [], ["VERSION", "Templates/distribution.json"]
    folded = set()
    for key, prefix in (("template_files", "Templates/Project/"), ("managed_core_files", ".adf/framework/")):
        for item in dist[key]:
            src, dst = item["source"], item["destination"]
            relative(src); relative(dst)
            if key == "template_files":
                if src != prefix + dst or dst not in {"README.md", "AGENTS.md", "CLAUDE.md", ".adf/project.json", ".adf/state.json", *("Docs/" + n + ".md" for n in ("SPEC", "ARCHITECTURE", "ROADMAP", "QUALITY", "TEST_PLAN", "DECISIONS", "CHANGELOG", "RETROSPECTIVE"))}:
                    raise InputError(f"unapproved template mapping: {src}")
            elif not src.startswith(("Core/", "Tools/")) or dst != prefix + src or not src.endswith((".md", ".json", ".py")):
                raise InputError(f"unapproved managed mapping: {src}")
            if dst.casefold() in folded:
                raise InputError(f"duplicate destination: {dst}")
            folded.add(dst.casefold())
            sources.append(src)
            data = blob(source, rev, src)
            if dst in ("README.md", "AGENTS.md"):
                data = data.decode("utf-8").replace("PROJECT_NAME", name).encode("utf-8")
            elif dst == ".adf/project.json":
                project = json.loads(data)
                if project["approved_plan_id"] is not None or project["delegations"]:
                    raise InputError("template contains approval/delegation")
                project.update(project_id=project_id, project_name=name)
                data = json_bytes(project)
            elif dst == ".adf/state.json" and json.loads(data) != {"schema_version": 1, "completed_stages": []}:
                raise InputError("template contains completion history")
            files[dst] = data
            if key == "managed_core_files":
                managed.append({"path": dst, "sha256": sha256(data)})
    if len(dist["template_files"]) != 13 or not managed or ".adf/framework/Tools/adf.py" not in files:
        raise InputError("incomplete distribution")
    if git(source, "diff", "--name-only", "HEAD", "--", *sources):
        raise InputError("commit distribution changes before initialization")
    files[".adf/manifest.json"] = json_bytes({"schema_version": 1, "framework_version": version,
        "source_revision": rev, "managed_files": sorted(managed, key=lambda x: x["path"])})
    return target, files, dist["empty_directories"]


def preflight(root, files, directories):
    changes = []
    for rel in directories:
        p = destination(root, rel)
        st = inspect_path(p)
        if st and (not stat.S_ISDIR(st.st_mode) or any(p.iterdir())):
            raise ConflictError(f"directory not empty or not a directory: {rel}")
    for rel, data in files.items():
        p = destination(root, rel)
        st = inspect_path(p)
        if st is None:
            changes.append(rel)
        elif not stat.S_ISREG(st.st_mode) or p.read_bytes() != data:
            raise ConflictError(f"existing file differs: {rel}")
    return changes


def initialize(source, target, name, project_id, dry_run=False):
    root, files, directories = load_plan(source, target, name, project_id)
    changes = preflight(root, files, directories)
    result = {"target": str(root), "create": changes, "skip": [p for p in files if p not in changes],
              "directories": directories, "dry_run": dry_run}
    if dry_run:
        return result
    created_files, created_dirs = [], []

    def mkdir(path):
        if inspect_path(path) is None:
            mkdir(path.parent)
            path.mkdir()
            created_dirs.append(path)
        else:
            check_directory(path)

    try:
        for rel in directories:
            mkdir(destination(root, rel))
        for rel in changes:
            p = destination(root, rel)
            mkdir(p.parent)
            with p.open("xb") as stream:
                created_files.append(p)
                stream.write(files[rel])
        for rel, data in files.items():
            if destination(root, rel).read_bytes() != data:
                raise ConflictError(f"verification failed: {rel}")
    except (OSError, ValueError):
        # Single-writer assumption. Never remove pre-existing files.
        for p in reversed(created_files):
            try:
                p.unlink()
            except OSError:
                pass
        for p in reversed(created_dirs):
            try:
                p.rmdir()
            except OSError:
                pass
        raise
    return result
