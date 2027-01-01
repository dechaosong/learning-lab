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
         "workshop-reading.html", "model-workshop.html",
         "station-extension.html", "model-extension.html", "mentor-extension.html")
ASSETS = (
    "interface.css", "interface.js", "favicon.svg",
    "lesson.css", "lesson.js", "study.css", "ai-terms.js", "build-course.css",
    "build-course.js", "build-recommender.js", "build-agent.js",
    "small-recommender-project-core.js", "recommender-assistant-project-core.js",
    "capstone-projects-evidence.js", "project-workshop.js", "project-workshop.css",
    "model-workshop.js", "model-workshop.css", "pretrained-adaptation-evidence.js", "model-review.js",
    "project-extension.js", "project-extension.css", "station-extension.js", "station-extension.css",
    "model-extension.js", "model-extension.css", "mentor-extension.js", "mentor-extension.css",
)
MODEL = ("program.js", "kit.js", "app.js", "create.cjs", "serve.cjs", "README.md")
LABS = (
    "workbook.js", "radio.js", "agent.js", "radio-checks.js", "agent-checks.js",
    "run-practice.js", "station.js", "mentor.js", "project.js", "product.js", "field.js", "create-project.cjs",
)

HOME = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>学习实验室 · 项目实战</title><link rel="stylesheet" href="assets/lesson.css">
<link rel="stylesheet" href="assets/interface.css">
<style>main{max-width:940px;margin:auto;padding:clamp(16px,4%,38px)}h1{font-family:var(--display)}
.cards{display:grid;gap:14px;margin:24px 0 32px}
.cards .card{padding:16px 20px}.card b{display:block;color:var(--muted);font-size:14px}.card a{display:inline-flex;align-items:center;min-height:44px;margin-right:15px}
.card a:first-of-type{display:flex;font-size:20px;font-weight:650}input{width:100%}</style></head>
<body><main id="build"><h1>项目实战</h1>
<p>每门课都能从空文件写到独立应用。选择一门，先试成品或直接开始。三项拓展均可离线练习。</p>
<div class="cards">
<div class="card"><b>推荐系统实战 · 9 章主线 + 3 章进阶</b><a href="build-recommender.html">搭建个人电台 →</a>
<a href="station-workshop.html#app">先试成品</a><a href="station-workshop.html#p1">开始编程</a><a href="station-extension.html">拓展 · 语言模型重排</a></div>
<div class="card"><b>LLM 实战 · 9 章主线 + 1 章进阶</b><a href="model-workshop.html">训练一个小语言模型 →</a>
<a href="model-workshop.html#app">先试成品</a><a href="model-workshop.html#p1">开始编程</a><a href="model-workshop.html#pretrained">微调评测</a><a href="model-extension.html">拓展 · 本地推理服务</a></div>
<div class="card"><b>AI Agent 实战 · 9 章主线 + 3 章进阶</b><a href="build-agent.html">制作学习计划助手 →</a>
<a href="mentor-workshop.html#app">先试成品</a><a href="mentor-workshop.html#p1">开始编程</a><a href="mentor-extension.html">拓展 · 个人知识库</a></div>
</div>
<p>示例使用合成资料。默认随包回放公开权重模型在本机的运行记录。运行预训练模型和 P.01–P.03 独立挑战需完整课程。包内小模型服务使用 Node.js 18 或更新版本。</p>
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
  document.querySelectorAll('.card a').forEach(a=>a.search='?preview=1');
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
        if ref.path.endswith("-project.html") and match[2].startswith("独立挑战"):
            return match[2].rstrip(" →") + "（完整课程）"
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
