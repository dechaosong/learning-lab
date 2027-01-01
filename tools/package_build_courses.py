"""Create the three-course offline edition from a fixed allowlist."""
import argparse
from hashlib import sha256
from html import escape
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("build-recommender.html", "build-agent.html", "station-workshop.html", "mentor-workshop.html",
         "workshop-reading.html", "model-workshop.html")
ASSETS = (
    "interface.css", "interface.js",
    "lesson.css", "lesson.js", "study.css", "ai-terms.js", "build-course.css",
    "build-course.js", "build-recommender.js", "build-agent.js",
    "small-recommender-project-core.js", "recommender-assistant-project-core.js",
    "capstone-projects-evidence.js", "project-workshop.js", "project-workshop.css",
    "model-workshop.js", "model-workshop.css",
)
MODEL = ("program.js", "kit.js", "app.js", "create.cjs", "README.md")
LABS = (
    "workbook.js", "radio.js", "agent.js", "radio-checks.js", "agent-checks.js",
    "run-practice.js", "station.js", "mentor.js", "project.js", "product.js", "field.js", "create-project.cjs",
)

HOME = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>学习实验室 · 编程实战</title><link rel="stylesheet" href="assets/lesson.css">
<link rel="stylesheet" href="assets/interface.css">
<style>main{max-width:900px;margin:auto;padding:24px}h1{font-family:var(--display)}
.card a{display:block;font-size:18px;font-weight:600}input{width:100%}</style></head>
<body><main id="build"><h1>从零写出自己的项目</h1>
<p>解压后直接打开，选择一门开始。三门课的起步代码、参考实现、实验和验收都在本地。
分享包附课程与图书阅读指南，延伸阅读需联网，助手的外部模型选修需要完整仓库。默认实验都使用合成教学材料。</p>
<div class="cards">
<div class="card"><a href="build-recommender.html">从零搭建一个推荐系统 →</a>9 章主线 + 3 章进阶 + 9 节练习 · 训练电台、逐人评估改版</div>
<div class="card"><a href="build-agent.html">从零制作一个 AI Agent →</a>9 章主线 + 3 章进阶 + 8 节练习 · 查证选课、确认计划、超时后查账</div>
<div class="card"><a href="model-workshop.html">从零训练一个小语言模型 →</a>9 章主线 + 1 章进阶 · 写注意力、训练模型、从断点恢复并续写</div>
</div>
<h2 id="terms">术语速查</h2><label>搜索中英文名称或缩写<input type="search" placeholder="如 Agent、Skill、Embedding"></label>
<div id="entries"></div></main><script src="assets/ai-terms.js"></script>
<script>
const input = document.querySelector('input'), list = document.getElementById('entries');
function render() {
  const hits = input.value.trim() ? AiTerms.search(input.value.trim(), '', true) : AiTerms.entries;
  list.replaceChildren();
  if (!hits.length) list.textContent = '没有找到，试试另一个说法。';
  for (const t of hits) {
    const block = document.createElement('details');
    for (const [tag,value] of [['summary',t.name+' · '+t.zh],['p',t.definition],['p',t.example],['p',t.distinction]]) {
      const node = document.createElement(tag);
      node.textContent = value;
      block.append(node);
    }
    list.append(block);
  }
}
input.addEventListener('input',render);
render();
if (new URLSearchParams(location.search).get('preview')==='1')
  document.querySelectorAll('.card a').forEach(a=>a.href+='?preview=1');
</script></body></html>
"""


def course(name):
    html = (ROOT / name).read_text(encoding="utf-8")
    # The numbered curriculum, its search dialog and optional model files live in the full edition.
    html = re.sub(r'<script src="assets/(?:curriculum|study)\.js[^"]*"></script>\n', '', html)
    html = re.sub(r'<details><summary>选修 · 用已有的本地小模型.*?</details>', '', html, flags=re.S)
    html = re.sub(r'<details class="local-model">.*?</details>', '', html, flags=re.S)
    html = html.replace('href="ai-glossary.html"', 'href="index.html#terms"')
    html = html.replace('<div class="topbar">', '<div class="topbar"><a href="index.html#terms" target="_blank" rel="noopener">术语速查</a>')

    def link(match):
        ref = urlsplit(match[1])
        if name == "workshop-reading.html" and ref.scheme == "https":
            return '<b>' + match[2] + '</b><small class="address">' + escape(match[1]) + '</small>'
        return match[0] if ref.path in ("", "index.html", *PAGES) else match[2]

    html = re.sub(r'<a [^>]*?\bhref="([^"]+)"[^>]*>(.*?)</a>', link, html)
    return html.replace("分享教程时请保留完整课程文件夹", "分享教程时请转发原始压缩包").encode()


class Verify(HTMLParser):
    def __init__(self, files):
        super().__init__()
        self.files = files

    def handle_starttag(self, tag, attrs):
        for key, ref in attrs:
            if key not in ("href", "src"):
                continue
            url = urlsplit(ref)
            if url.scheme or url.netloc or (url.path and url.path not in self.files):
                raise ValueError("Missing or external link: " + ref)
            if url.query.startswith("v=") and sha256(self.files[url.path]).hexdigest()[:12] != url.query[2:]:
                raise ValueError("Stale asset. Run tools/build_catalog.py first: " + ref)


def pack(output):
    files = {"index.html": HOME.encode(), **{name: course(name) for name in PAGES}}
    for folder, names in (("assets", ASSETS), ("labs/from_zero", LABS), ("labs/model_workshop", MODEL)):
        for name in names:
            source = ROOT / folder / name
            if source.is_symlink() or source.resolve().parent != ROOT / folder:
                raise ValueError("Expected a local course file")
            files[folder + "/" + name] = source.read_bytes()
    for name, data in files.items():
        if name.endswith(".html"):
            Verify(files).feed(data.decode())
        if re.search(rb"/Users/|/home/|[a-zA-Z]:\\Users\\|-----BEGIN [^-\n]*PRIVATE KEY", data):
            raise ValueError("Check local paths or private data in " + name)
    with ZipFile(output, "x", compression=ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr("learning-lab/" + name, data)
    print(f"{len(files)} files · {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    pack(parser.parse_args().output)
