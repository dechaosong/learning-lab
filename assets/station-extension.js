'use strict';
(() => {
  const lessons = typeof module !== 'undefined' ? require('../labs/from_zero/station.js') : stationLessons;
  const station = Object.fromEntries(lessons().flatMap(([stage]) => stage.map(fn => [fn.name, fn])));
  const data = station.sample();
  const model = station.train(data);
  const ids = data.items.map(item => item.id);
  // stdout of .venv/bin/python -B -m labs.from_zero.station-inference, formatted for review.
  const archive =
    {
      "model": "HuggingFaceTB/SmolLM2-135M-Instruct",
      "revision": "12fd25f77366fa6b3b4b768ec3050bf629380bac",
      "weights": "5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c",
      "system": "Choose the radio episode that best fits the listener's request. Reply only with its ID.",
      "captions": [
        "Sunlight takes about eight minutes to reach Earth.",
        "The first train arrives at a station in the morning.",
        "Fish and hermit crabs in a tide pool.",
        "Footprints on the Moon and tiny impacts.",
        "A watchmaker listens to repaired watches.",
        "Moss and seedlings grow on a fallen tree in a forest.",
        "Sunlight bends in raindrops to make a rainbow.",
        "The last ferry leaves the city pier at night.",
        "Migrating birds stop to feed and rest in spring.",
        "Why thunder comes after lightning.",
        "A musician hears echoes under a bridge.",
        "Dandelion seeds travel on the wind."
      ],
      "runs": [
        {
          "request": "I want to hear about plants growing or spreading in nature.",
          "pair": [
            {
              "order": "ABCDEFGHIJKL",
              "tokens": 201,
              "labelTokens": [49,50,51,52,53,54,55,56,57,58,59,60],
              "logps": [-1.4202361555566685,-2.1701045485010044,-2.2238574476709263,-1.824975535439481,-2.966077372597684,-2.6804309339990513,-4.205394312905302,-4.49020342545413,-3.513562724160184,-5.935020014809599,-3.9698501081933872,-4.236264750527372]
            },
            {
              "order": "LKJIHGFEDCBA",
              "tokens": 201,
              "labelTokens": [49,50,51,52,53,54,55,56,57,58,59,60],
              "logps": [-3.3895696337770373,-3.300647133166686,-4.402808540637389,-4.22646462279071,-5.904830330188171,-4.348615043933288,-5.187875145251647,-4.186318748767272,-3.1799043353151233,-4.396230095202819,-5.585921638781921,-2.5398534472536]
            }
          ]
        },
        {
          "request": "Tell me a story about public transport in the city.",
          "pair": [
            {
              "order": "ABCDEFGHIJKL",
              "tokens": 200,
              "labelTokens": [49,50,51,52,53,54,55,56,57,58,59,60],
              "logps": [-1.0124843443837106,-2.0232761229481637,-2.3696334685292184,-2.008513244530195,-3.3037345732655465,-3.3451679076161325,-4.409594329735273,-5.238871368309492,-4.6173332060780465,-5.159724029442304,-3.947529586693281,-4.711262496849531]
            },
            {
              "order": "LKJIHGFEDCBA",
              "tokens": 200,
              "labelTokens": [49,50,51,52,53,54,55,56,57,58,59,60],
              "logps": [-2.9708078858797284,-4.2965315339510175,-4.632819986099455,-4.580037927383635,-5.8316572663728925,-4.540346002334807,-5.510930871719572,-5.256896829361174,-4.2240847108309,-4.438722467178557,-5.412271356338713,-2.1712492463533613]
            }
          ]
        },
        {
          "request": "How does sunlight travel or change direction?",
          "pair": [
            {
              "order": "ABCDEFGHIJKL",
              "tokens": 197,
              "labelTokens": [49,50,51,52,53,54,55,56,57,58,59,60],
              "logps": [-1.1173183278437941,-2.3409225301143017,-2.161750014245161,-1.874419386803755,-3.4922134236689892,-3.226174529015669,-4.764065916955122,-4.521834547936567,-4.249068434655317,-4.843781645714888,-4.384226973473677,-3.356778319298872]
            },
            {
              "order": "LKJIHGFEDCBA",
              "tokens": 197,
              "labelTokens": [49,50,51,52,53,54,55,56,57,58,59,60],
              "logps": [-2.888226819609155,-3.337449384306421,-3.5514634376511474,-3.2185643440232177,-5.251937223051538,-3.7308858161911864,-3.9962533241257567,-4.018510175322046,-3.267033887480249,-2.9893582588181395,-5.119277310942163,-2.095757794950952]
            }
          ]
        }
      ]
    };

  // The listening task is evaluated against manual judgments, independent of click labels.
  const topics = ['FL', 'BH', 'AG'];
  const cases = archive.runs.map((run, i) => ({...run, truth:topics[i]}));
  const totalMass = row => row.logps.reduce((sum, logp) => sum + Math.exp(logp), 0);

  function parseRecord(raw, truth) {
    let record;
    try { record = JSON.parse(raw); }
    catch { throw Error('无法读取 JSON。只粘贴脚本输出的对象，去掉终端提示和警告。'); }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!['model', 'revision', 'weights', 'system', 'captions'].every(k => same(record?.[k], archive[k])))
      throw Error('模型版本、提示或目录不一致，请用本课的脚本重新计算。');
    const run = record.runs?.[0];
    if (!Array.isArray(record.runs) || record.runs.length !== 1 || typeof run?.request !== 'string' ||
        !run.request.trim() || !Array.isArray(run.pair) || run.pair.length !== 2)
      throw Error('请用 --request 计算一条请求，保留正序和倒序两次结果。');
    run.pair.forEach((row, i) => {
      const ref = archive.runs[0].pair[i];
      if (row?.order !== ref.order || !same(row.labelTokens, ref.labelTokens) ||
          !Number.isInteger(row.tokens) || row.tokens < 1 || row.tokens > 512)
        throw Error('检查节目顺序、回答位置的词元编号和输入长度。');
      if (!Array.isArray(row.logps) || row.logps.length !== ids.length ||
          !row.logps.every(x => Number.isFinite(x) && x <= 0) || totalMass(row) > 1 + 1e-9)
        throw Error('每个排列需要 12 个有限的对数概率，概率总和不能超过 1。');
    });
    const labels = truth.trim().toUpperCase();
    if ([...labels].some(id => !ids.includes(id)) || new Set(labels).size !== labels.length)
      throw Error('请连续填写互不重复的 A 到 L，例如 FL。没有标注就留空。');
    return {...run, truth:labels};
  }

  function normalizeIds(logps) {
    if (!logps.length || !logps.every(Number.isFinite)) throw Error('需要有限的对数概率');
    const max = Math.max(...logps);
    const weights = logps.map(x => Math.exp(x - max));
    const sum = weights.reduce((s, x) => s + x, 0);
    return weights.map(x => x / sum);
  }

  function pickThree(rows, penalty) {
    const remaining = rows.slice();
    const used = new Set();
    const result = [];
    const value = row => row.score - (used.has(row.topic) ? penalty : 0);
    while (remaining.length && result.length < 3) {
      remaining.sort((a,b) => value(b) - value(a) || b.score - a.score || a.id.localeCompare(b.id));
      const chosen = remaining.shift();
      used.add(chosen.topic);
      result.push(chosen.id);
    }
    return result;
  }

  const exercises = [
    {
      title:'把模型分数变成可比较的份额',
      prompt:'实现 normalizeIds(logps)。输入是 1 到 12 个编号的自然对数概率。按输入顺序返回普通数组，总和为 1。每项先减去最大值再取指数，防止全部下溢为零。空数组或出现非有限数就抛错。不要改写输入。',
      starter:'function normalizeIds(logps) {\n  // 先检查，再计算权重，最后除以总和\n}',
      reference: normalizeIds.toString(),
      check:`const near = (a,b) => Number.isFinite(a) && Math.abs(a-b)<1e-9;
const input = [Math.log(0.1), Math.log(0.3), Math.log(0.1)];
const before = input.join();
const p = normalizeIds(input);
assert(Array.isArray(p) && p.length === 3 && near(p[0],0.2) && near(p[1],0.6) && near(p[2],0.2),'0.1、0.3、0.1 只占一半，总和除以 0.5。');
assert(before === input.join(), '保留原始记录。');
const q = normalizeIds([-1001,-1000]);
assert(near(q[1],1/(1+Math.exp(-1))) && near(q[0]+q[1],1),'先减最大值，直接取指数会全部变成 0。');
assert(near(normalizeIds([-9])[0],1),'只有一个编号时份额为 1。');
for (const invalid of [[], [NaN], [-Infinity, -2], [0, '0']]) {
  let failed = false;
  try { normalizeIds(invalid); } catch { failed = true; }
  assert(failed, '空数组、非数值和非有限数要明确报错。');
}
return '0.2 / 0.6 / 0.2，极小概率和非法输入已检查。';`
    },
    {
      title:'在候选池内逐个选三期',
      prompt:'实现 pickThree(rows, penalty)。每行有唯一的大写字母 id、主题 topic 和融合分 score。每次选当前分最高的一期，若主题已出现，当前分等于融合分减一次 penalty。同分先选融合分高的，再按字母升序。返回至多三个编号，不能改写输入或重复选择。',
      starter:'function pickThree(rows, penalty) {\n  const used = new Set();\n  // 每选一期，就更新 used 并重算剩余节目当前分\n}',
      reference:pickThree.toString(),
      check:`const rows = [['D','城',0.55],['B','海',0.75],['C','林',0.625],['A','海',1]]
  .map(([id,topic,score]) => ({id,topic,score}));
const before = JSON.stringify(rows);
const checkOrder = (items, cost, answer) => {
  const out = pickThree(items,cost);
  assert(Array.isArray(out) && out.join(',') === [...answer].join(','),'期望按顺序返回 ' + (answer || '空数组') + '。每步检查已选主题，同分看原分再看编号。');
};
checkOrder(rows,0,'ABC');
checkOrder(rows,0.25,'ACD');
checkOrder(rows,0.125,'ABC');
checkOrder(rows.slice(0,1),1,'D');
checkOrder([],1,'');
checkOrder(['K','A','L','F'].map(id=>({id,topic:'海',score:0.1})),1,'AFK');
checkOrder(['A','B','C','D'].map((id,i)=>({id,topic:i<2?'海':'林',score:[1,0.6,0.7,0.65][i]})),0.5,'ACD');
assert(JSON.stringify(rows) === before,'请在副本上排序，不改写原始候选。');
return '无扣分 ABC，扣 0.25 后 ACD，同分和短列表已检查。';`
    }
  ];

  const defaults = {user:'U1', width:3, language:false, reverse:false, alpha:0.85, penalty:0};
  function experiment(task, options = {}) {
    const {user, width, language, reverse, alpha, penalty} = {...defaults, ...options};
    const record = task.pair[Number(reverse)];
    const probs = normalizeIds(record.logps);
    const all = station.recommend(model, user, ids.length, 0);
    const history = station.retrieve(model.view, user, width);
    const sources = new Map(history.map(row => [row.id, row.sources]));
    const byLanguage = ids.map((id,i) => ({id, score:probs[i]})).sort(station.order);
    if (language) {
      for (const {id} of byLanguage.slice(0,width))
        sources.set(id, [...(sources.get(id) || []), '语言']);
    }
    const rows = all.pool.map(item => {
      const q = probs[ids.indexOf(item.id)];
      return {...item, history:item.score, q, sources:sources.get(item.id) || [],
        score:(1-alpha)*item.score + alpha*q};
    });
    const pool = rows.filter(r => r.sources.length).sort(station.order);
    const truth = new Set(task.truth);
    const measure = list => ({list, ...station.metrics(list, truth)});
    const original = measure(pool.slice().sort((a,b) => b.history-a.history || a.id.localeCompare(b.id)).slice(0,3));
    const fused = measure(pool.slice(0,3));
    const final = measure(pickThree(pool, penalty).map(id => pool.find(row => row.id === id)));
    const missing = [...truth].filter(id => !sources.has(id));
    const coverage = truth.size ? (truth.size-missing.length)/truth.size : null;
    return {record, mass:totalMass(record), cold:all.cold, rows, pool, byLanguage,
      original, fused, final, missing, coverage};
  }

  if (typeof module !== 'undefined') {
    module.exports = {archive, cases, parseRecord, normalizeIds, pickThree, experiment, exercises};
    return;
  }

  const el = key => document.getElementById('station-'+key);
  const put = (key,text) => {el(key).textContent = text;};
  const block = (tag,text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  const short = rows => rows.map(r => r.id).join('、');
  const score = x => x == null ? '无标注' : x.toFixed(3);
  const pct = x => (x*100).toFixed(1)+'%';
  function render() {
    const index = Number(el('request').value);
    const task = cases[index];
    const options = {};
    for (const [key, value] of Object.entries(defaults)) {
      const input = el(key);
      if (typeof value === 'number') {
        options[key] = Number(input.value);
        put(key+'-value', options[key].toFixed(key === 'width' ? 0 : 2));
      } else options[key] = typeof value === 'boolean' ? input.checked : input.value;
    }
    const result = experiment(task, options);
    const {record, rows, pool, original, fused, final, byLanguage, missing} = result;
    put('prompt', (index === 3 ? '自行导入 · ' : '课程回放 · 手译请求　') + task.request);
    const routes = result.cold ? ['热门'] : ['热门','协同向量','主题'];
    const recalled = rows.filter(r => routes.some(name => r.sources.includes(name)));
    put('history', (result.cold ? '新听众只用热门' : '热门、协同向量、主题') + '，合并后有 ' +
      recalled.length + ' 期。' + short(recalled));
    put('llm',record.order[0]+' 开头，合法编号概率合计 '+pct(result.mass)+'。语言分前 '+options.width+
      ' 名为 '+short(byLanguage.slice(0,options.width))+'。'+(options.language ? '已加入召回。' : '仅参与排序。'));
    const targets = [...task.truth].map(id => id+'《'+model.items.get(id).title+'》').join('、');
    const below = [...task.truth].filter(id => !missing.includes(id) && !final.list.some(r => r.id === id));
    put('verdict','候选池 '+pool.length+' / 12 期。'+ (task.truth ?
      '目标为 '+targets+'。池内覆盖 '+pct(result.coverage)+'。'+
      (missing.length ? missing.join('、')+' 未召回。' : '')+
      (below.length ? below.join('、')+' 已进池，没进前三。' : '')+
      (!missing.length && !below.length ? '相关节目全部上榜。' : '') : '暂无相关性标注。'));
    const used = new Set();
    el('feed').replaceChildren(...final.list.map((r,i) => {
      const card = document.createElement('div');
      const deduction = used.has(r.topic) ? options.penalty : 0;
      card.append(block('strong',(i+1)+'　'+r.id+' · '+r.title+(task.truth.includes(r.id)?' ★':'')),
        block('span',r.topic+'　'+score(r.score)+' − '+score(deduction)+' = '+score(r.score-deduction)));
      used.add(r.topic);
      return card;
    }));
    el('metrics').replaceChildren(...[original,fused,final].map((row,i) => {
      const box = document.createElement('div');
      box.append(block('span',['仅历史分','融合后','主题重排后'][i]),block('strong',short(row.list)),
        block('span','Recall@3　'+score(row.recall)),block('span','NDCG@3　'+score(row.ndcg)));
      return box;
    }));
    el('rows').replaceChildren(...ids.map(id => {
      const r = rows.find(row => row.id === id);
      const rank = final.list.findIndex(item => item.id === id)+1;
      const tr = document.createElement('tr');
      const fields = [id+' '+r.title+(task.truth.includes(id)?' ★':''), r.sources.join('、') || '池外',
        score(r.history), score(r.q), r.sources.length ? score(r.score) : '—', rank || '—'];
      fields.forEach((text,i) => tr.append(block(i ? 'td':'th',text)));
      return tr;
    }));
    const catalog = [...record.order].map(id => id+'. '+archive.captions[ids.indexOf(id)]);
    put('evidence',[archive.model,'revision '+archive.revision,'权重 SHA-256 '+archive.weights,
      '', 'system',archive.system,'','user',task.request,...catalog,'Episode ID:','',
      '输入词元数 '+record.tokens, 'A 到 L 的词元编号 '+record.labelTokens.join(' '),
      'logps '+JSON.stringify(record.logps)].join('\n'));
  }

  el('controls').addEventListener('input',render);
  el('reset').onclick = () => {
    for (const [key, value] of Object.entries(defaults))
      el(key)[typeof value === 'boolean' ? 'checked' : 'value'] = value;
    el('request').value = '0';
    el('request').options[3].hidden = el('request').options[3].disabled = true;
    cases.length = 3;
    el('truth').value = el('raw').value = '';
    put('message','');
    render();
  };
  el('import').onclick = () => {
    try {
      cases[3] = parseRecord(el('raw').value,el('truth').value);
    } catch (error) {
      put('message',error.message+' 点播台保留上次结果。');
      return;
    }
    el('request').options[3].disabled = el('request').options[3].hidden = false;
    el('request').value = '3';
    put('message','已按导入记录重算。');
    render();
    el('request').focus({preventScroll:true});
    el('controls').scrollIntoView({block:'start'});
  };
  window.ProjectExtension.mount(exercises);
  render();
})();
