"""Conservative, explicit updates from a trusted committed ADF checkout."""
import json
import os
import stat
import subprocess
import tempfile
from pathlib import Path
from .distribution import (InputError, ConflictError, check_directory, destination,
                           inspect_path, git, load_plan, sha256)
from .project import Project, read_json, validate_schema, index, require


MANIFEST = '.adf/manifest.json'
PREFIX = '.adf/framework/'
SCHEMAS = tuple(PREFIX + 'Core/Schemas/' + n + '.schema.json' for n in
                ('manifest', 'project', 'state', 'evidence', 'approval', 'report'))


def regular_bytes(path):
    st = inspect_path(path)
    require(st is not None and stat.S_ISREG(st.st_mode), 'missing/nonregular file: ' + str(path))
    return path.read_bytes()


def update(source, target, apply=False, expected_revision=None):
    root = Path(os.path.abspath(target))
    check_directory(root)
    top = Path(os.fsdecode(git(root, 'rev-parse', '--show-toplevel').rstrip(b'\r\n'))).resolve()
    require(top == root.resolve(), 'use Git project root')
    require(not apply or expected_revision, '--apply requires --expected-revision')
    manifest_path = destination(root, MANIFEST)
    old = read_json(manifest_path)
    project = read_json(destination(root, '.adf/project.json'))
    root, files, _ = load_plan(Path(source), root, project['project_name'], project['project_id'])
    new = json.loads(files[MANIFEST])
    schema = json.loads(files[SCHEMAS[0]])
    validate_schema(schema, old)
    validate_schema(schema, new)
    previous = index(old['managed_files'], 'path')
    incoming = index(new['managed_files'], 'path')
    conflicts, backups = [], {}
    require(all(p.startswith((PREFIX + 'Core/', PREFIX + 'Tools/')) and p.endswith(('.md', '.json', '.py')) for p in previous), 'invalid old managed path')
    require(len({p.casefold() for p in previous}) == len(previous), 'old managed case collision')
    tracked = set(os.fsdecode(x) for x in git(root, 'ls-files', '--cached', '-z').split(b'\0') if x)
    dirty = bool(git(root, 'status', '--porcelain=v1', '-z', '--untracked-files=all'))
    if dirty:
        conflicts.append('target Git working tree must be clean')
    for p, item in previous.items():
        try:
            data = regular_bytes(destination(root, p))
            if sha256(data) != item['sha256'] or p not in tracked:
                conflicts.append('modified or untracked managed file: ' + p)
            backups[p] = data
        except (ValueError, OSError) as exc:
            conflicts.append(str(exc))
    if MANIFEST not in tracked:
        conflicts.append('manifest must be tracked')
    backups[MANIFEST] = regular_bytes(manifest_path)
    removed = sorted(set(previous) - set(incoming))
    added = sorted(set(incoming) - set(previous))
    changed = sorted(p for p in set(previous) & set(incoming) if previous[p]['sha256'] != incoming[p]['sha256'])
    if removed:
        conflicts.append('removal candidates require manual migration; no automatic deletion')
    for p in SCHEMAS + (PREFIX + 'Core/workflow.json',):
        if p not in previous or p not in incoming or previous[p]['sha256'] != incoming[p]['sha256']:
            conflicts.append('schema/workflow migration unsupported: ' + p)
    for p in added:
        try:
            if inspect_path(destination(root, p)) is not None:
                conflicts.append('unmanaged destination exists: ' + p)
            ignored = subprocess.run(['git', '-C', str(root), 'check-ignore', '--no-index', '-q', '--', p], capture_output=True, check=False)
            if ignored.returncode != 1:
                conflicts.append('new path ignored or could not be checked: ' + p)
        except (ValueError, OSError) as exc:
            conflicts.append(str(exc))
    if (added or changed) and old['framework_version'] == new['framework_version']:
        conflicts.append('managed content changed without a version change')
    if expected_revision is not None and expected_revision != new['source_revision']:
        conflicts.append('source revision differs from reviewed revision')
    result = dict(decision='blocked' if conflicts else 'ready', dry_run=not apply,
                  old_version=old['framework_version'], new_version=new['framework_version'],
                  source_revision=new['source_revision'], added=added, changed=changed,
                  removed=removed, unchanged=sorted(set(previous) & set(incoming) - set(changed)),
                  conflicts=conflicts, applied=False)
    if conflicts or not apply:
        return result
    if old['framework_version'] == new['framework_version'] and not added and not changed:
        return result
    # A clean tracked checkout is the recovery point. Single-writer operation only.
    replaced, created, directories = [], [], []

    def mkdir(path):
        if inspect_path(path) is None:
            mkdir(path.parent)
            path.mkdir()
            directories.append(path)
        else:
            check_directory(path)

    def replace(path, data):
        temp = None
        try:
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
                temp = Path(out.name)
                out.write(data)
            os.replace(temp, path)
        finally:
            if temp is not None:
                temp.unlink(missing_ok=True)

    try:
        for p in changed + [MANIFEST]:
            if regular_bytes(destination(root, p)) != backups[p]:
                raise ConflictError('target changed since preflight: ' + p)
        for p in added:
            path = destination(root, p)
            mkdir(path.parent)
            with path.open('xb') as out:
                created.append(path)
                out.write(files[p])
        for p in changed + [MANIFEST]:
            path = destination(root, p)
            replace(path, files[p])
            replaced.append(p)
        Project(root)  # New distribution, real schema and preserved history must load.
    except (ValueError, OSError, KeyError, TypeError):
        for p in reversed(replaced):
            try:
                replace(destination(root, p), backups[p])
            except (ValueError, OSError):
                pass
        for path in reversed(created):
            try:
                path.unlink()
            except OSError:
                pass
        for path in reversed(directories):
            try:
                path.rmdir()
            except OSError:
                pass
        raise
    result['applied'] = True
    return result
