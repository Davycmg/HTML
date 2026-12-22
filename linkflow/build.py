#!/usr/bin/env python3
"""把 linkflow 打包成一個可離線開啟的 HTML，並內嵌連結資料。

用法：python3 build.py 輸出.html [備份.json]
輸出含個人連結，請勿放進這個公開 repo。
"""
import json
import pathlib
import sys

here = pathlib.Path(__file__).parent
read = lambda n: (here / n).read_text(encoding="utf-8")
data = json.loads(pathlib.Path(sys.argv[2]).read_text(encoding="utf-8")) if len(sys.argv) > 2 else {"items": []}
seed = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
page = read("index.html")
page = page.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + read("style.css") + "</style>")
page = page.replace("<!--SEED-->", '<script type="application/json" id="seed">' + seed + "</script>")
for js in ("core.js", "app.js"):
    code = read(js)
    assert "</script" not in code
    page = page.replace(f'<script src="{js}"></script>', "<script>\n" + code + "</script>")
pathlib.Path(sys.argv[1]).write_text(page, encoding="utf-8")
