"""Regenerate the read-only baseline from the supplied v3 workbook."""
import json
from pathlib import Path
from openpyxl import load_workbook

root = Path(__file__).resolve().parent.parent
source = next(root.glob("*.xlsx"))
workbook = load_workbook(source, data_only=True, read_only=True)

def rows(sheet):
    return (r for r in list(workbook[sheet].values)[4:] if r[0])

# Owner-facing wording for each signal. "{t}" is replaced with the threshold's absolute value.
default_criteria = {
    "D01": "전월보다 {t}%p 이상 오르면",
    "D02": "같은 거래처 매입이 전월보다 {t}% 이상 늘면",
    "D03": "전월보다 {t}% 이상 떨어지면",
    "D04": "전월보다 {t}% 이상 줄면",
    "D05": "가장 낮은 요일이 요일 평균의 {t}%보다 낮으면",
    "D06": "고정비가 매출의 {t}% 이상이면",
    "D07": "전월보다 {t}% 이상 줄면",
    "D08": "전월보다 {t}%p 이상 오르면",
    "D09": "전년 같은 달보다 {t}% 이상 늘면",
    "D10": "입금액과 매출이 {t}원 이상 차이 나면",
    "D11": "전년 같은 달보다 {t}% 이상 줄면",
    "D12": "광고비가 늘었는데 결제 건수가 늘지 않으면",
}
signal_header = list(workbook["데이터 신호"].values)[3]
criterion_column = signal_header.index("알림 기준 문구") if "알림 기준 문구" in signal_header else None

def criterion(row):
    text = row[criterion_column] if criterion_column is not None and criterion_column < len(row) else None
    return str(text).strip() if text else default_criteria.get(row[0], "")

# Optional owner-facing columns: "한 줄 요약" and "실행 단계" (steps separated by "|").
# When the workbook has no such column, the value already in rules.json is kept (hand-written for demo actions).
action_header = list(workbook["액션 목록"].values)[3]
summary_column = action_header.index("한 줄 요약") if "한 줄 요약" in action_header else None
steps_column = action_header.index("실행 단계") if "실행 단계" in action_header else None
rules_path = root / "public" / "rules.json"
existing = {a["id"]: a for a in json.loads(rules_path.read_text()).get("actions", [])} if rules_path.exists() else {}

def cell(row, column):
    value = row[column] if column is not None and column < len(row) else None
    return str(value).strip() if value else ""

def action(r):
    item = dict(zip(("id", "category", "enabled", "title", "situation", "method", "metric", "sources",
                     "measures", "stop"), (r[i] for i in (0, 1, 2, 3, 4, 5, 6, 9, 11, 12))))
    previous = existing.get(item["id"], {})
    item["summary"] = cell(r, summary_column) if summary_column is not None else previous.get("summary", "")
    item["steps"] = ([step.strip() for step in cell(r, steps_column).split("|") if step.strip()]
                     if steps_column is not None else previous.get("steps", []))
    item["review"] = r[13]
    return item

data = {
    "version": "v3 · 2026-11-23",
    "actions": [action(r) for r in rows("액션 목록")],
    "signals": [
        {**dict(zip(("code", "title", "comparison", "threshold", "condition"), r[:5])),
         "criterion": criterion(r),
         **dict(zip(("sources", "enabled", "notes"), (r[i] for i in (5, 7, 8))))}
        for r in rows("데이터 신호") if r[0] != "D00"
    ],
    "rules": [
        {"code": r[0], "enabled": r[1], "actionId": r[2], "rank": r[3]}
        for r in rows("매칭 규칙")
    ],
    "concerns": [
        {"code": r[0], "title": r[1], "enabled": r[2]}
        for r in rows("고민 목록")
    ],
    "settings": {
        "signalPoints": workbook["매칭 설정"]["B5"].value,
        "concernPoints": workbook["매칭 설정"]["B6"].value,
        "limit": workbook["매칭 설정"]["B7"].value,
        "excludeDeferred": workbook["매칭 설정"]["B9"].value == "Y",
        "excludeMerged": workbook["매칭 설정"]["B10"].value == "Y",
    },
}
rules_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
