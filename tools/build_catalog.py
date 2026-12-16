"""Generate offline browser metadata from curriculum plans and publication status.

Run: python3 tools/build_catalog.py (from any working directory).
This updates assets/curriculum.js and its versioned HTML references.
Use --metadata-only when chapter HTML files are being edited independently.
It never marks a chapter ready itself.
"""
from pathlib import Path
import json
import re
import hashlib
import argparse

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--metadata-only', action='store_true',
                    help='Generate metadata without rewriting chapter HTML')
options = parser.parse_args()

ROOT = Path(__file__).resolve().parents[1]
plan = (ROOT / 'CURRICULUM_PLAN.md').read_text()
detail = (ROOT / 'LLM_CURRICULUM.md').read_text()
status = json.loads((ROOT / 'chapter-status.json').read_text())
clean = lambda value: re.sub(r'\*\*|`|〔已有〕', '', value).strip()
llm_titles = {m.group(1): (m.group(2), m.group(3)) for m in re.finditer(r'^### ([DEH]\.\d{2}) (.+?)〔(核心|进阶)〕$', detail, re.M)}
module_meta = [
    ('A','ml','机器学习','模型怎样从数据中学习','定义预测问题，训练、评估和诊断模型。','拟合直线、数据切分、模型对照'),
    ('B','dl','深度学习','从一个神经元到多层网络','手算梯度，完成小网络训练并定位故障。','计算图、张量流、训练诊断'),
    ('C','rec','推荐系统','从用户行为到推荐列表','建立并评估召回、排序与重排系统。','交互矩阵、向量召回、列表重排'),
    ('D','llm','语言模型与 Transformer','从文字到预测，一步一步拆开','理解文本表示、模型结构、训练目标与生成。','概率树、Token 工坊、Attention 工作台'),
    ('E','training','训练、微调与对齐','数据怎样改变模型行为','理解预训练、SFT、LoRA、偏好与 RL。','监督位置、低秩更新、偏好概率'),
    ('H','inference','推理、评估与扩展','怎样更快运行，怎样判断有效','理解缓存、成本、可靠性与系统取舍。','缓存回放、量化误差、评估对照'),
    ('I','architecture','LLM 架构与运行系统','把模型、训练和服务画清楚','读懂模型配置、设备状态与请求生命周期。','张量结构图、显存时间线、服务 trace'),
    ('F','llmrec','LLM4Rec 与生成式推荐','推荐系统与语言模型会合','区分路线，在统一基线下比较效果和成本。','语义与行为、物品编码、有效生成'),
    ('G','agent','LLM 应用与 Agent','从生成回答到执行任务','构建带工具和状态的过程，检验任务结果。','检索证据、单步执行、失败恢复')
]
modules=[]
for code,identifier,title,question,goal,experiment in module_meta:
    chapters=[]
    for match in re.finditer(r'^\| ('+code+r'\.\d{2}) \| (.+?) \| (.+?) \| (.+?) \|$',plan,re.M):
        chapter_code,topic,lab,assessment=match.groups()
        if chapter_code in llm_titles: name,level=llm_titles[chapter_code]
        else:
            name=clean(topic).split('：',1)[0]
            level='进阶' if '〔进阶〕' in name else ''
            name=name.replace('〔进阶〕','')
        c={'code':chapter_code,'title':name,'description':clean(assessment),'tags':clean(topic)+' '+clean(lab),'level':level,'status':'planned'}
        entry=status.get(chapter_code,{})
        if entry.get('status')=='ready':
            assert (ROOT / entry['href']).is_file(), f'Missing ready chapter {chapter_code}'
            c.update(href=entry['href'],status='ready')
        elif entry.get('status')=='building': c['status']='building'
        chapters.append(c)
    modules.append(dict(id=identifier,code=code,title=title,question=question,goal=goal,experiment=experiment,chapters=chapters))
assert len({c['code'] for m in modules for c in m['chapters']})==87
symbols=['∑','x · y','AB','∂','∂L','P(x)','E[X]','L(θ)','H(p)','rank','∇²','±']
mathematics=[]
mathematics_pages=[]
for i,match in enumerate(re.finditer(r'^\| (M\.\d{2}) \| (.+?) \| (.+?) \| (.+?) \|$',plan,re.M)):
    code,title,uses,task=match.groups()
    mathematics.append([symbols[i],clean(title),clean(task),clean(uses),code])
    page={'code':code,'title':clean(title).replace('〔进阶〕',''),'description':clean(task),'status':'planned'}
    entry=status.get(code,{})
    if entry.get('status')=='ready':
        assert (ROOT/entry['href']).is_file(), f'Missing ready mathematics topic {code}'
        page.update(href=entry['href'],status='ready')
    elif entry.get('status')=='building':page['status']='building'
    mathematics_pages.append(page)
assert len(mathematics)==12
llm_steps=[{'code':'D.01'},{'code':'D.02'},
    {'code':'H.06','part':'basic','anchor':'basics','routeTitle':'评估基础：先建立比较规则'}]
llm_steps += [{'code':f'D.{n:02d}'} for n in [*range(3,10),12]]
# Establish the actual next-token training loop before revisiting model families.
llm_steps += [{'code':f'E.{n:02d}'} for n in [4,1,2]]
llm_steps += [{'code':f'D.{n:02d}'} for n in [10,13,14]]
llm_steps += [{'code':'H.01'},{'code':'H.06','part':'extended','anchor':'extended','routeTitle':'评估扩展：采样、裁判与波动'},{'code':'H.07'}]
llm_steps += [{'code':f'E.{n:02d}'} for n in [5,6,7,9,10]]
llm_core=list(dict.fromkeys(step['code'] for step in llm_steps))
assert len(llm_core)==24
guides=[]
for match in re.finditer(r'^\| (0\.\d{2}) \| (.+?) \| (.+?) \| (.+?) \|$',plan,re.M):
    code,title,lab,assessment=match.groups()
    guide={'code':code,'title':clean(title).split('：',1)[0],'description':clean(assessment),'tags':clean(lab),'status':'planned'}
    entry=status.get(code,{})
    if entry.get('status')=='ready':
        assert (ROOT/entry['href']).is_file(), f'Missing ready guide {code}'
        guide.update(href=entry['href'],status='ready')
    elif entry.get('status')=='building': guide['status']='building'
    guides.append(guide)
assert len(guides)==2

projects=[]
for match in re.finditer(r'^\| (P\.\d{2}) (.+?) \| (.+?) \| (.+?) \|$',plan,re.M):
    code,title,milestones,assessment=match.groups()
    project={'code':code,'title':clean(title),'description':clean(milestones),'assessment':clean(assessment),'status':'planned'}
    entry=status.get(code,{})
    if entry.get('status')=='ready':
        assert (ROOT/entry['href']).is_file(), f'Missing ready project {code}'
        project.update(href=entry['href'],status='ready')
    elif entry.get('status')=='building': project['status']='building'
    projects.append(project)
assert [p['code'] for p in projects]==['P.01','P.02','P.03']

# The accepted expansion is structured data; publication stays separate from
# upgrade acceptance. An old ready page is not evidence that its v2 work passed.
designs = json.loads((ROOT/'docs/curriculum-v2/outline.json').read_text())
design_ids = [c['id'] for c in designs]
assert len(design_ids) == len(set(design_ids)), 'Duplicate curriculum design ID'
legacy_ids = {c['code'] for m in modules for c in m['chapters']}
legacy_ids.update(c['code'] for c in guides + mathematics_pages + projects)
assert legacy_ids <= set(design_ids), 'Expansion must preserve every existing unit'
assert set(status) <= set(design_ids), 'Publication status contains an unknown chapter'
by_design = {c['id']: c for c in designs}

def upgraded(entries, prefix, kind='chapter'):
    previous = {entry['code']: entry for entry in entries}
    result = []
    for design in designs:
        code = design['id']
        if not code.startswith(prefix + '.'):
            continue
        entry = dict(previous.get(code, {}))
        entry.update(code=code, title=design['title'],
                     prerequisites=design['prerequisites'],
                     practicePrerequisites=design.get('practice_prerequisites', []),
                     tags=' '.join(design['sections']),
                     kind='paper' if '.P' in code else kind)
        if code not in previous:
            entry.update(description=design['acceptance'], level='论文精读' if '.P' in code else '')
        entry.pop('href', None)
        publication = status.get(code, {})
        entry['status'] = publication.get('status', 'planned')
        assert entry['status'] in {'planned', 'building', 'ready'}, f'Invalid status for {code}'
        if entry['status'] == 'ready':
            href = publication.get('href', '')
            assert href and (ROOT/href).is_file(), f'Missing ready {kind} {code}'
            entry['href'] = href
        result.append(entry)
    return result

for module in modules:
    module['chapters'] = upgraded(module['chapters'], module['code'])
guides = upgraded(guides, '0', 'guide')
projects = upgraded(projects, 'P', 'project')
mathematics_pages = upgraded(mathematics_pages, 'M', 'mathematics')
all_entries = [c for m in modules for c in m['chapters']] + guides + mathematics_pages + projects
used_by = {}
for item in all_entries:
    for pre in item.get('prerequisites', []):
        code_ref = pre.split('（', 1)[0].strip()
        if re.fullmatch(r'M\.\d{2}', code_ref):
            used_by.setdefault(code_ref, []).append(item['code'])
existing_math = {entry[4]: entry for entry in mathematics}
math_symbols = {'M.13': 'EMA', 'M.14': '≈'}
mathematics = [existing_math.get(c['code'], [math_symbols.get(c['code'], '∑'), c['title'],
    by_design[c['code']]['acceptance'], '、'.join(used_by.get(c['code'], [])) or '按需回补', c['code']]) for c in mathematics_pages]
assert {c['code'] for c in all_entries} == set(design_ids), 'Some designs are absent from the catalog'
# Interludes and framework practice join the route once actually published.
for predecessor, paper in [('D.08', 'D.P1'), ('E.02', 'E.15'), ('E.07', 'E.P1')]:
    if status.get(paper, {}).get('status') == 'ready':
        index = next(i for i, step in enumerate(llm_steps) if step['code'] == predecessor)
        llm_steps.insert(index + 1, {'code': paper})

# Unified 5-route definitions (single source of truth for homepage and lesson pagination).
llm_advanced = [{'code': code} for code in [
    'D.11', 'D.15', 'D.16', 'D.P2', 'D.17', 'D.18',
    'E.03', 'E.08', 'E.11', 'E.12', 'E.13', 'E.14', 'E.16', 'E.17', 'E.18', 'E.19',
    'H.02', 'H.P1', 'H.03', 'H.04', 'H.05', 'H.08', 'H.09', 'P.02'
]]
ml_rec_steps = [{'code': code} for code in [
    *(f'A.{n:02d}' for n in range(1, 13)),
    *(f'C.{n:02d}' for n in range(1, 16)),
    'P.01'
]]
llmrec_steps = [{'code': code} for code in [
    'C.01', 'C.02', 'C.07', 'C.08', 'C.09', 'C.12', 'C.13',
    *(f'F.{n:02d}' for n in range(1, 12)),
    'P.01', 'P.03'
]]
agent_steps = [{'code': code} for code in [
    'D.01', 'D.13', 'D.14',
    'G.01', 'G.02', 'G.03', 'G.04', 'G.P1',
    *(f'G.{n:02d}' for n in range(5, 19)),
    'P.03'
]]
systems_steps = [{'code': code} for code in [
    'I.01', 'I.02', 'I.03', 'I.04', 'I.05',
    'E.14', 'I.06', 'I.P1', 'I.07', 'I.08', 'I.09',
    'H.01', 'H.02', 'H.P1', 'I.10', 'I.11', 'I.12', 'I.13'
]]
route_meta = [
    {'key': 'llm', 'label': 'LLM 零基础完整线', 'shortLabel': 'LLM 核心路线', 'stepsKey': 'llmSteps', 'panelId': 'llmStart',
     'summary': '从一句话的下一词概率出发，走完分词、Attention、Decoder、预训练、SFT、LoRA 与 DPO，并衔接现代强化学习、MoE 与多模态进阶。'},
    {'key': 'ml-rec', 'label': 'ML + 推荐快速回顾', 'shortLabel': 'ML 与推荐路线', 'stepsKey': 'mlRecSteps', 'panelId': 'mlStart',
     'summary': '把经典机器学习（回归/分类/正则/树/降维）与完整推荐系统链路（召回/排序/序列/重排/探索）串联回顾，直通小型推荐综合项目。'},
    {'key': 'llmrec', 'label': 'LLM4Rec 专精线', 'shortLabel': 'LLM4Rec 路线', 'stepsKey': 'llmrecSteps', 'panelId': 'llmrecStart',
     'summary': '复习推荐核心机制后，系统掌握文本/语义表示、LLM 重排解释、生成式推荐、语义 ID（RQ-VAE）与受约束有效生成。'},
    {'key': 'agent', 'label': 'Agent 工程实践线', 'shortLabel': 'Agent 路线', 'stepsKey': 'agentSteps', 'panelId': 'agentStart',
     'summary': '只需先懂 LLM 基本概念与采样，即可从任务契约、RAG、工具调用、循环与状态管理走到持久执行、权限边界、MCP 协议与受控决策。'},
    {'key': 'systems', 'label': 'LLM 系统与架构线', 'shortLabel': '系统架构路线', 'stepsKey': 'systemsSteps', 'panelId': 'systemsStart',
     'summary': '按严格依赖顺序打通模型配置、MoE/多模态架构、显存账本（E.14）、单卡与 FlashAttention、分布式并行与推理服务调度。'}
]

data={'version':'4.0','modules':modules,'mathematics':mathematics,'mathematicsPages':mathematics_pages,
      'routes':{
          'llmCore':llm_core,'llmSteps':llm_steps,'llmAdvanced':llm_advanced,
          'mlRecSteps':ml_rec_steps,'llmrecSteps':llmrec_steps,'agentSteps':agent_steps,'systemsSteps':systems_steps,
          'routeMeta':route_meta,
          'foundation':[f'A.{n:02d}' for n in range(1,9)]+[f'B.{n:02d}' for n in range(1,5)]
      },
      'guides':guides,'projects':projects}
target=ROOT/'assets/curriculum.js'
target.parent.mkdir(exist_ok=True)
source='// Generated by tools/build_catalog.py; edit plans and chapter-status.json.\n'+'globalThis.COURSE = '+json.dumps(data,ensure_ascii=False,indent=2)+';\n'
target.write_text(source)
revision=hashlib.sha256(source.encode('utf-8')).hexdigest()[:12]
lesson_revision=hashlib.sha256((ROOT/'assets/lesson.js').read_bytes()).hexdigest()[:12]
for page in ([] if options.metadata_only else ROOT.glob('*.html')):
    original=page.read_text()
    updated=re.sub(r'(src=[\"\']assets/curriculum\.js)(?:\?[^\"\']*)?([\"\'])',
                   lambda match: match[1]+'?v='+revision+match[2], original)
    updated=re.sub(r'(src=[\"\']assets/lesson\.js)(?:\?[^\"\']*)?([\"\'])',
                   lambda match: match[1]+'?v='+lesson_revision+match[2], updated)
    # Preserve unversioned references, but refresh every explicitly versioned
    # local asset when shared CSS or a chapter's own asset changes.
    def refresh_asset(match):
        asset = ROOT / match[2]
        if not asset.is_file():
            raise ValueError(f'Missing versioned asset: {match[2]}')
        return match[1] + match[2] + '?v=' + hashlib.sha256(asset.read_bytes()).hexdigest()[:12] + match[3]
    updated = re.sub(r'((?:src|href)=[\"\'])(assets/[a-zA-Z0-9_./-]+)\?v=[a-f0-9]+([\"\'])', refresh_asset, updated)
    if updated != original:
        page.write_text(updated)
print(f'{len(modules)} modules, {sum(len(m["chapters"]) for m in modules)} main units, '
      f'{len(all_entries)} total units, {sum(c["status"]=="ready" for c in all_entries)} published, '
      f'{len(mathematics_pages)} mathematics topics')
