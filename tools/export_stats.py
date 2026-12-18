# -*- coding: utf-8 -*-
"""옵션 확률표.xlsx 의 '뽑기 기록' 시트를 사이트용 stats.json 으로 내보냅니다.
사용법: python tools/export_stats.py "옵션 확률표.xlsx" stats.json
"""
import sys, json, datetime
from openpyxl import load_workbook

def main(src, dst):
    ws = load_workbook(src, data_only=True)["뽑기 기록"]
    recs = []
    for r in ws.iter_rows(min_row=5, values_only=True):
        kind, key, val, q = r[1], r[2], r[3], r[8]
        if not kind or not key or not isinstance(val, (int, float)) or not isinstance(q, (int, float)):
            continue
        recs.append({"t": str(kind), "o": str(key).split(" / ")[-1], "v": round(float(val), 2), "q": round(float(q), 6)})
    out = {"updated": datetime.date.today().isoformat(), "count": len(recs), "records": recs}
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(len(recs), "records ->", dst)

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
