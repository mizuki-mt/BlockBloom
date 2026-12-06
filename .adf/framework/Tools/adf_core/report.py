"""Render and save one validated gate result without changing progress."""
import html
import json
import re
import uuid
from collections import Counter
from .verification import safe_path


STATUSES = ("passed", "failed", "blocked", "not_run", "waived", "not_applicable")


def cell(value):
    if value is None:
        return "—"
    text = str(value).replace("\r\n", "\n").replace("\r", "\n").replace("\n", " ↵ ")
    text = html.escape(text, quote=False)
    return re.sub(r"([\\`*_{}\[\]()#+.!|~-])", r"\\\1", text)


def markdown(report):
    counts = Counter(row["status"] for row in report["checks"])
    lines = ["# ADF 検証レポート", "", "## 判定", "",
             "| 項目 | 値 |", "|---|---|"]
    for key in ("schema_version", "project_id", "stage_id", "framework_version", "plan_hash",
                "snapshot_id", "generated_at", "decision", "approval_status"):
        lines.append(f"| {key} | {cell(report[key])} |")
    lines.extend(["", "## 検証状態の集計", "", "| 状態 | 件数 |", "|---|---:|"])
    for status in STATUSES:
        lines.append(f"| {status} | {counts[status]} |")
    lines.extend(["", "集計は当該工程のみ。移行許可は全項目合格を意味しない。"])
    if report["decision"] == "ready_with_exceptions":
        lines.append("例外付き移行許可。S10の場合はS09に由来する例外も確認する。")
    lines.extend(["", "## 全検証項目", "", "| ID | 必須 | 状態 | 証拠ID | 承認ID | 理由 |",
                  "|---|---|---|---|---|---|"])
    for row in report["checks"]:
        fields = (row["check_id"], "yes" if row["required"] else "no", row["status"],
                  row["evidence_id"], row["approval_id"], row["reason"])
        lines.append("| " + " | ".join(cell(x) for x in fields) + " |")
    lines.extend(["", "## 移行阻害理由", ""])
    lines.extend(["- " + cell(x) for x in report["reasons"]] or ["なし（任意未達・例外は上表を参照）"])
    lines.extend(["", "## 承認参照", ""])
    lines.extend(["- " + cell(x) for x in report["approval_ids"]] or ["なし"])
    lines.extend(["", "証拠IDは .adf/evidence/ID.json、承認IDは .adf/approvals/ID.json を参照。",
                  "実行環境・日時・終了コード・ログのハッシュは証拠記録、検証条件は対象計画を参照。",
                  "ログ本文は転載しない。共有前に理由等の機密情報を確認する。",
                  "本レポートは生成時点の判定であり、承認や工程完了を新規発行しない。", ""])
    return "\n".join(lines)


def generate(project, stage, format="both"):
    if format not in ("both", "json", "markdown"):
        raise ValueError("invalid report format")
    report = project.gate(stage)
    project.check("report", report)
    root = project.root
    folder = safe_path(root, ".adf/reports")
    folder.mkdir(exist_ok=True)
    stem = "report-" + uuid.uuid4().hex
    outputs = {}
    if format in ("both", "json"):
        outputs[stem + ".json"] = (json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    if format in ("both", "markdown"):
        outputs[stem + ".md"] = markdown(report).encode("utf-8")
    created = []
    try:
        for name, data in outputs.items():
            path = safe_path(root, ".adf/reports/" + name)
            with path.open("xb") as stream:
                created.append(path)
                stream.write(data)
    except (OSError, ValueError):
        for path in reversed(created):
            path.unlink(missing_ok=True)
        raise
    return {"decision": report["decision"], "report": report,
            "files": [p.relative_to(root).as_posix() for p in created]}
