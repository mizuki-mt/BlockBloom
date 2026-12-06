"""ADF CLI. Phase 12: initialization, workflow, verification, reports and updates."""
import argparse
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from adf_core.distribution import ConflictError, InputError, initialize
from adf_core.project import Project, snapshot
from adf_core.verification import run_check, diff_scope
from adf_core.report import generate
from adf_core.update import update


def main(argv=None):
    parser = argparse.ArgumentParser(description="AI Development Framework (development preview)")
    sub = parser.add_subparsers(dest="command", required=True)
    init = sub.add_parser("init", help="install a committed framework into a project")
    init.add_argument("--target", required=True, type=Path)
    init.add_argument("--name", required=True)
    init.add_argument("--id", dest="project_id")
    init.add_argument("--dry-run", action="store_true")
    for name in ('status', 'validate', 'gate', 'complete'):
        command = sub.add_parser(name)
        command.add_argument('--root', type=Path, default=Path.cwd())
        if name in ('gate', 'complete'):
            command.add_argument('--stage', required=True)
    run = sub.add_parser("run", help="execute an approved command check")
    run.add_argument("--root", type=Path, default=Path.cwd())
    run.add_argument("--check", required=True)
    diff = sub.add_parser("diff", help="compare Git changes with allowed paths")
    diff.add_argument("--root", type=Path, default=Path.cwd())
    diff.add_argument("--base", required=True)
    diff.add_argument("--allow", action="append", required=True)
    report = sub.add_parser("report", help="save a current gate report")
    report.add_argument("--root", type=Path, default=Path.cwd())
    report.add_argument("--stage", required=True)
    report.add_argument("--format", choices=("both", "markdown", "json"), default="both")
    upd = sub.add_parser("update", help="review or apply a committed framework update")
    upd.add_argument("--root", type=Path, default=Path.cwd())
    upd.add_argument("--source", required=True, type=Path)
    mode = upd.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply", action="store_true")
    upd.add_argument("--expected-revision")
    args = parser.parse_args(argv)
    try:
        if args.command == "update":
            result = update(args.source, args.root, args.apply, args.expected_revision)
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 1 if result["decision"] == "blocked" else 0
        if args.command == "diff":
            result = diff_scope(args.root, args.base, args.allow)
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 1 if result["decision"] == "blocked" else 0
        if args.command != 'init':
            project = Project(args.root)
            if args.command == "run":
                result = run_check(project, args.check, snapshot)
                print(json.dumps(result, ensure_ascii=False, indent=2))
                return {"passed": 0, "failed": 1, "blocked": 3}[result["status"]]
            if args.command == "report":
                result = generate(project, args.stage, args.format)
                print(json.dumps(result, ensure_ascii=False, indent=2))
                return 1 if result["decision"] == "blocked" else 0
            if args.command == 'validate':
                result = dict(valid=True, plan_hash=project.plan, snapshot_id=project.snapshot)
            elif args.command == 'status':
                result = project.status()
            elif args.command == 'gate':
                result = project.gate(args.stage)
            else:
                result = project.complete(args.stage)
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 1 if result.get('decision') == 'blocked' else 0
        source = Path(__file__).resolve().parents[1]
        if not (source / "Templates/distribution.json").is_file():
            raise InputError("init must be run from the framework source checkout")
        result = initialize(source, args.target, args.name, args.project_id or args.name, args.dry_run)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except ConflictError as exc:
        print(f"Conflict: {exc}", file=sys.stderr)
        return 1
    except (ValueError, KeyError, TypeError) as exc:
        print(f"Invalid input: {exc}", file=sys.stderr)
        return 2
    except OSError as exc:
        print(f"I/O error: {exc}", file=sys.stderr)
        return 3


if __name__ == "__main__":
    raise SystemExit(main())
