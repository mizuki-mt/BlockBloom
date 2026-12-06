"""Pure quality gate evaluation; records must be validated by the loader."""
from datetime import datetime, timezone
import hashlib
import json


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()).hexdigest()


def stamp(value):
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("timezone required")
    return dt.astimezone(timezone.utc)


def latest(records, field):
    ordered = sorted(records, key=lambda x: stamp(x[field]), reverse=True)
    if len(ordered) > 1 and stamp(ordered[0][field]) == stamp(ordered[1][field]):
        raise ValueError("ambiguous latest record")
    return ordered[0] if ordered else None


def evaluate(project, version, snapshot, evidence, approvals, completions, stage_id, cutoff=None):
    plan = digest({k: v for k, v in project.items() if k != "approved_plan_id"})
    stages = {s["id"]: s for s in project["stages"]}
    checks = {c["id"]: c for c in project["checks"]}
    if stage_id not in stages:
        raise ValueError("unknown stage")
    stage = stages[stage_id]
    evidence = [e for e in evidence if e["project_id"] == project["project_id"] and e["plan_hash"] == plan and e["framework_version"] == version and (cutoff is None or stamp(e["ended_at"]) <= cutoff)]
    approvals = [a for a in approvals if a["project_id"] == project["project_id"] and a["plan_hash"] == plan and (cutoff is None or stamp(a["created_at"]) <= cutoff)]
    completions = [c for c in completions if c["plan_hash"] == plan and c["framework_version"] == version and (cutoff is None or stamp(c["completed_at"]) <= cutoff)]
    reasons, rows, used, selected = [], [], set(), []

    def approval(kind, target, snap, ids):
        a = latest([a for a in approvals if a["kind"] == kind and a["target_id"] == target and a["snapshot_id"] == snap], "created_at")
        if a is None or set(a["evidence_ids"]) != set(ids):
            return None
        if any(stamp(a["created_at"]) < stamp(e["ended_at"]) for e in evidence if e["evidence_id"] in ids):
            return None
        return a

    def approved(a):
        return a is not None and a["decision"] == "approved"

    p = approval("plan", project["project_id"], None, [])
    if not approved(p) or p["approval_id"] != project["approved_plan_id"]:
        reasons.append("plan approval missing, stale or rejected")
    else:
        used.add(p["approval_id"])
    for dep in stage["depends_on"]:
        if not any(c["stage_id"] == dep for c in completions):
            reasons.append("prerequisite incomplete: " + dep)
    prior_exception = False
    if stage_id == "S10":
        if not any(c["stage_id"] == "S09" and c["snapshot_id"] == snapshot for c in completions):
            reasons.append("S09 candidate differs or is incomplete")
        prior = evaluate(project, version, snapshot, evidence, approvals, completions, "S09", cutoff)
        if prior["decision"] == "blocked":
            reasons.append("S09 current gate blocked")
        prior_exception = prior["decision"] == "ready_with_exceptions"
    for cid in stage["check_ids"]:
        c = checks[cid]
        e = latest([e for e in evidence if e["stage_id"] == stage_id and e["check_id"] == cid and e["snapshot_id"] == snapshot and e["check_definition_hash"] == digest(c) and e["method"] == c["method"]], "ended_at")
        eid = e["evidence_id"] if e else None
        if eid:
            selected.append(eid)
        status = e["status"] if e else "not_run"
        aid = None
        reason = status if not e or not e.get("reason") else e["reason"]
        if c["applicability"] == "not_applicable":
            a = approval("applicability", cid, None, [])
            if approved(a):
                status, aid, reason = "not_applicable", a["approval_id"], c["applicability_reason"]
            else:
                status, reason = "blocked", "applicability approval missing or rejected"
        elif status != "passed" and c["waivable"]:
            a = approval("waiver", cid, snapshot, [eid] if eid else [])
            if approved(a):
                status, aid, reason = "waived", a["approval_id"], a["reason"]
        if aid:
            used.add(aid)
        if c["required"] and status not in ("passed", "waived", "not_applicable"):
            reasons.append(cid + ": " + status)
        rows.append(dict(check_id=cid, required=c["required"], status=status, evidence_id=eid, approval_id=aid, reason=reason))
    a = approval("stage", stage_id, snapshot, selected)
    approval_status = "not_required"
    if stage["approval_required"]:
        approval_status = a["decision"] if a else "pending"
        if not approved(a):
            reasons.append("stage approval missing, stale or rejected")
        else:
            used.add(a["approval_id"])
    decision = "blocked" if reasons else "ready_with_exceptions" if prior_exception or any(r["status"] == "waived" for r in rows) else "ready"
    return dict(schema_version=1, project_id=project["project_id"], stage_id=stage_id, plan_hash=plan, snapshot_id=snapshot, framework_version=version, generated_at=datetime.now(timezone.utc).isoformat(), decision=decision, checks=rows, approval_status=approval_status, approval_ids=sorted(used), reasons=reasons)
