# -*- coding: utf-8 -*-
"""style.css, options.js 같은 공용 파일을 고친 뒤 실행합니다.
모든 HTML 이 부르는 주소 뒤의 ?v= 값을 파일 내용에 맞춰 바꿔, 방문자 브라우저가 예전 파일을 쓰지 않게 합니다.
사용법: python tools/stamp.py
"""
import hashlib, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
for page in ("index.html", "calc.html", "records.html", "simulation.html", "tiers.html", "trade.html"):
    p = root / page
    s = p.read_text(encoding="utf-8")
    for asset in ("theme.js", "style.css", "options.js", "recognize.js", "autocapture.js", "api.js"):
        if asset + "?v=" not in s:
            continue
        v = hashlib.sha1((root / asset).read_bytes()).hexdigest()[:8]
        s, n = re.subn(re.escape(asset) + r"\?v=[0-9a-f]+", f"{asset}?v={v}", s)
        assert n == 1, (page, asset, n)
    p.write_text(s, encoding="utf-8")
    print(page, "ok")
