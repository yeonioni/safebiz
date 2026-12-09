"""Regenerate the read-only baseline from the supplied v3 workbook."""
import json
from pathlib import Path
from openpyxl import load_workbook

root = Path(__file__).resolve().parent.parent
source = next(root.glob("*.xlsx"))
workbook = load_workbook(source, data_only=True, read_only=True)

def rows(sheet):
    return (r for r in list(workbook[sheet].values)[4:] if r[0])

data = {
    "version": "v3 · 2026-11-23",
    "actions": [
        dict(zip(("id", "category", "enabled", "title", "situation", "method", "metric", "sources",
                  "measures", "stop", "review"), (r[i] for i in (0, 1, 2, 3, 4, 5, 6, 9, 11, 12, 13))))
        for r in rows("액션 목록")
    ],
    "signals": [
        dict(zip(("code", "title", "comparison", "threshold", "condition", "sources", "enabled", "notes"), 
                 (r[i] for i in (0, 1, 2, 3, 4, 5, 7, 8))))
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
(root / "public" / "rules.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
