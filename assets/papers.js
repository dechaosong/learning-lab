(function (root) {
  'use strict';
  const rec = typeof module !== 'undefined' && module.exports
    ? require('./end-to-end-generative-rec.js') : root.EndToEndGenRecLab;
  function cascade(shared, teacher, open) {
    function top(items, key, count) {
      return items.slice().sort((a,b)=>b[key]-a[key] || a.id.localeCompare(b.id)).slice(0,count);
    }
    const retrieved = top(rec.CATALOG,'retrievalScore',open ? rec.CATALOG.length : 6);
    const selected = top(retrieved,teacher ? 'rankScore' : 'prerankScore',open ? retrieved.length : 5);
    const ranked = top(selected,'rankScore',4);
    const ids = items => items.map(item=>item.id);
    return {encodings:shared ? 1 : 3, retrieved:ids(retrieved), selected:ids(selected),
      ranked:ids(ranked), hits:ranked.filter(item=>item.trueRel>=2).length};
  }

  const mass = {A:40,B:8,C:28,D:24};
  function codes(layout, width) {
    const groups = {uneven:['ABC','D'], even:['AB','CD'], other:['AD','BC']}[layout];
    const buckets = groups.map(group=>({
      name:group, probability:[...group].reduce((sum,id)=>sum+mass[id],0) / 100
    }));
    const kept = buckets.slice().sort((a,b)=>b.probability-a.probability).slice(0,width);
    const leaves = kept.flatMap(bucket=>[...bucket.name]).sort((a,b)=>mass[b]-mass[a]);
    return {buckets, kept, winner:leaves[0]};
  }

  function preference(branch, suffix) {
    const loss = margin => Math.log1p(Math.exp(-margin));
    const total = (branch + suffix) / 10;
    return {total, branch:branch/10, suffix:suffix/10, fullLoss:loss(total), branchLoss:loss(branch/10)};
  }

  function limit(reward, draws) {
    const p = [0.5,0.3,0.2];
    const rewards = ['A','B','C'].map(id=>Number(reward.includes(id)));
    const mean = p.reduce((sum,v,i)=>sum+v*rewards[i],0);
    const sigma = Math.sqrt(mean * (1-mean));
    const weights = p.map((v,i)=>v*rewards[i]/(sigma+0.001));
    // For a one-step softmax, d log p_i / d z_j = 1[i=j] - p_j.
    const weighted = p.map((probability,j)=>weights.reduce((sum,w,i)=>
      sum + w * (Number(i===j) - probability), 0));
    const population = p.map((v,j)=>v*(rewards[j]-mean)/(sigma+0.001));
    return {mean, sigma, weights, weighted, population, miss:(1-mean)**draws};
  }

  const rates = [[0.6,0.1],[0.9,0]];
  function coverage(k) {
    const average = probabilities => probabilities.reduce((sum,p)=>sum + (1-(1-p)**k),0) / probabilities.length;
    return rates.map(average);
  }

  function ordering(boost) {
    const scores = {A:80,B:70,C:60,D:50};
    const rows = [];
    for (const id of 'ABCD') {
      const score = book => scores[book] + (book===id ? boost : 0);
      const order = [...'ABCD'].sort((a,b)=>score(b)-score(a) || a.localeCompare(b));
      const i = 'ABCD'.indexOf(id);
      rows.push({input:'ABCD'.slice(i)+'ABCD'.slice(0,i), order:order.join('')});
    }
    const ahead = rows.filter(row=>row.order.indexOf('A')<row.order.indexOf('B')).length;
    const flips = rows.slice(1).filter((row,i)=>row.order[0]!==rows[i].order[0]).length;
    return {rows, ahead, flips};
  }

  function cache(one,two) {
    const references = Number(one) + Number(two);
    return {references, logical:60 + references*100, physical:60 + (references ? 100 : 0)};
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {cascade, codes, preference, limit, coverage, ordering, cache};
  }
  if (typeof document === 'undefined') return;

  const $ = id => document.getElementById(id);
  const percent = value => (value * 100).toFixed(1)+'%';
  const vector = values => '[' + values.map(v=>Number(v.toFixed(4))).join(', ') + ']';
  const count = control => Number(control.value);
  const papers = [...document.querySelectorAll('.paper')];
  if ($('historyGuide') && new URLSearchParams(location.search).get('preview')==='1') $('historyGuide').search='?preview=1';
  const search = $('paperSearch');
  const subject = $('subject');
  const index = papers.map(paper => ({
    paper,
    text:paper.textContent.toLocaleLowerCase().replace(/\s+/g,' '),
    group:paper.closest('section').id
  }));
  function filter() {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/);
    let shown = 0;
    for (const {paper,text,group} of index) {
      paper.hidden = (subject.value && group!==subject.value) || !terms.every(term=>text.includes(term));
      if (!paper.hidden) shown++;
    }
    for (const section of document.querySelectorAll('.article-section')) {
      section.hidden = !section.querySelector('.paper:not([hidden])');
    }
    $('paperCount').textContent = shown ? `${shown} / ${papers.length} 篇` : '没有匹配的选读，试试课号或清除筛选。';
  }
  function clear() {
    search.value = '';
    subject.value = '';
    filter();
  }
  function reveal(hash) {
    const paper = $(hash.slice(1));
    if (!paper?.classList.contains('paper')) return;
    if (paper.hidden) clear();
    paper.open = true;
    requestAnimationFrame(()=>paper.scrollIntoView({block:'start'}));
  }
  search.addEventListener('input',filter);
  subject.addEventListener('change',filter);
  $('clearPapers').addEventListener('click',clear);
  window.addEventListener('hashchange',()=>reveal(location.hash));
  document.querySelector('.jump-list').addEventListener('click',event=>{
    const link = event.target.closest('a');
    if (link) reveal(link.hash);
  });
  filter();
  reveal(location.hash);

  function experiment(id, render) {
    const form = $(id);
    const output = form.querySelector('.reading');
    const draw = () => { output.innerHTML = render(form.elements); };
    form.addEventListener('input',draw);
    form.addEventListener('reset', () => requestAnimationFrame(draw));
    draw();
  }

  experiment('lastBook', ({history,shuffle}) => {
    const seen = shuffle.checked ? history.value[1]+history.value[0]+'C' : history.value;
    const answers = {ABC:'E', BAC:'D'};
    const target = answers[history.value];
    const grade = book => book + (book===target?' ✓ 命中':' × 漏掉');
    return `<p>输入 ${seen}，目标 ${target}。热门选 ${grade('D')}，只看 C 选 ${grade('E')}，完整历史查表选 ${grade(answers[seen])}。</p>
      <p>只看 C 时，E 有 3/4 票。交换前两本只会影响读取完整历史的方法。这里检验信息依赖，未训练新模型。</p>`;
  });
  experiment('cascade', ({shared, teacher, open}) => {
    const r = cascade(shared.checked,teacher.checked,open.checked);
    const trace = ['V03','V07','V09'].map(id => {
      if (!r.retrieved.includes(id)) return id+' 召回淘汰';
      if (!r.selected.includes(id)) return id+' 粗排淘汰';
      if (!r.ranked.includes(id)) return id+' 精排淘汰';
      return id+' 第 '+(r.ranked.indexOf(id)+1)+' 名';
    });
    return `<p>历史编码 <strong>${r.encodings} 次</strong>。召回 ${r.retrieved.length} → 粗排 ${r.selected.length} → 精排 4。</p>
      <p>前四名 ${r.ranked.join('、')}，命中高相关视频 <strong>${r.hits}/4</strong>。</p>${trace.join('，')}。`;
  });
  experiment('setProbability', controls => ({
    set:'两条路径都符合，概率为 0.18 + 0.12 = 0.30。',
    first:'只有 AB 符合，概率为 0.18。',
    click:'还缺少给定 AB 时首位被点击的条件概率。只知道呈现顺序无法计算。'
  })[controls.event.value]);
  experiment('ordering', ({boost}) => {
    const result = ordering(count(boost));
    return `<p>首位加 ${(count(boost)/100).toFixed(2)}，同分按字母顺序。输入 → 输出</p>
      <p>${result.rows.map(r=>r.input+' → '+r.order).join('　')}</p>
      A 在 B 前 ${result.ahead}/4 次，相邻两轮的第一名变化 ${result.flips}/3 次。`;
  });
  experiment('codes', ({layout,width}) => {
    const r = codes(layout.value,count(width));
    const tree = r.buckets.map(b=>{
      const live = r.kept.includes(b);
      const leaves = [...b.name].map(id=>`<span class="${id===r.winner?'leaf-win':''}">${id} · ${mass[id]}%${id===r.winner?' ✓':''}</span>`);
      return `<div class="book-branch ${live?'':'pruned'}">
        <button type="button" data-path="${b.name}" aria-pressed="false">${b.name} · ${percent(b.probability)}<br>${live?'保留':'剪去'}</button>
        <div>${leaves.join('')}</div></div>`;
    });
    return `<div class="book-tree">${tree.join('')}</div>
      <p class="book-why">点分支看加法。切换到 AB / CD，把宽度从 1 调到 2，观察 A 的路径。</p><p>${r.buckets.map(b=>b.name+' 桶有 '+b.name.length+' 本，概率 '+percent(b.probability)).join('。')}。</p>
      保留 ${r.kept.map(b=>b.name).join('、')}，最终选 <strong>${r.winner}</strong>。${r.winner==='A'?'命中 A。':'第一层已经丢掉 A。试着把搜索宽度改为 2。'}`;
  });
  $('codes').addEventListener('click',event=>{
    const branch = event.target.closest('button[data-path]');
    if (!branch) return;
    const name = branch.dataset.path;
    const totals = [...name].map(id=>mass[id]);
    $('codes').querySelectorAll('button[data-path]').forEach(b=>b.setAttribute('aria-pressed',String(b===branch)));
    $('codes').querySelector('.book-why').textContent =
      name + ' 的分支概率为 ' + totals.join('% + ') + '% = ' + totals.reduce((s,n)=>s+n,0) +
      '%。' + (branch.closest('.pruned')?'这条路径已被剪去，下一层无法选中其中任何一本。':'该分支可以继续展开，下一层按叶子的联合概率排序。');
  });
  experiment('critical', ({branch,suffix}) => {
    const r = preference(count(branch),count(suffix));
    const describe = x => x > 0 ? '偏好路径的概率比相对参考模型升高' : x < 0 ? '偏好路径的概率比相对参考模型降低' : '概率比与参考模型相同';
    return `<p>第二位 ${r.branch.toFixed(1)}，第三位 ${r.suffix.toFixed(1)}。整条路径的差为 <strong>${r.total.toFixed(1)}</strong>，${describe(r.total)}。分叉处${describe(r.branch)}。</p>
      <p>损失 = ln(1 + exp(−差值))。整条为 ${r.fullLoss.toFixed(3)}，只取分叉为 ${r.branchLoss.toFixed(3)}。移动第三位，看哪一项保持原值。</p>`;
  });
  experiment('lim', ({reward,draws}) => {
    const r = limit(reward.value,count(draws));
    return `<p>μ = ${r.mean.toFixed(2)}，σ = ${r.sigma.toFixed(3)}，权重 ${vector(r.weights)}。</p>
      <p>直接算总体方向 pⱼ(rⱼ−μ)/(σ+ε)，得到 ${vector(r.population)}。固定权重，对数概率求导再加权，得到 ${vector(r.weighted)}。</p>
      <p>独立抽 ${draws.value} 条，全部漏奖的概率为 (1−μ)ᵏ = ${percent(r.miss)}。直接求和需要给 ${reward.value.length} 条有奖路径打分。改成三本都给奖，看看为什么两种方向都变成零。</p>`;
  });
  experiment('coverage', ({attempts}) => {
    const pair = coverage(count(attempts));
    const bars = pair.map((p,i)=>`<div><span>${['训练前','训练后'][i]}</span><meter aria-label="${i?'训练后':'训练前'}覆盖率" min="0" max="1" value="${p}"></meter><b>${percent(p)}</b></div>`);
    const k = count(attempts);
    const rows = rates[0].map((_,j)=>`<p><b>题 ${j+1}</b></p>`+rates.map((group,i)=>{
      const p=group[j];
      const trail=Array.from({length:k},(_,n)=>`<i style="width:${100*p*(1-p)**n}%" title="首次在第 ${n+1} 次成功的概率 ${percent(p*(1-p)**n)}"></i>`);
      return `<div class="coverage-row">${i?'训练后':'训练前'}<div class="success-trail" aria-hidden="true">${trail.join('')}</div><b>${percent(1-(1-p)**k)}</b></div>`;
    }).join(''));
    return `<p>从左向右，每段增加的面积表示首次在第 i 次答对的概率 (1−p)ⁱ⁻¹p。灰色为全错。百分数保留一位小数，接近 100% 时可能显示为 100.0%，仍有失败的可能。下面用已知 p 计算，和 H.06 用有限样本估计 pass@k 的条件不同。</p>
      ${rows.join('')}每题尝试 ${attempts.value} 次，至少答对一次的平均概率<div class="stats">${bars.join('')}</div>
      ${pair[1]>pair[0]?'训练后更高。再把尝试次数拉到 10。':'训练前更高。第二题训练后单次成功率为 0，重复采样也找不回。'}`;
  });
  experiment('evidence', ({question,position,reader}) => {
    const needed = question.value === 'one' ? 1 : 2;
    const found = needed === 1 || reader.value === 'ideal' || count(position) <= 8;
    const result = {one:'28 元',both:'28 元与 35 元',diff:'35 − 28 = 7 元'}[question.value];
    return `第二条原版资料在第 ${position.value} 格。本题需要 ${needed} 条，选到 ${found?needed:1} 条。` +
      (found ? '根据入选证据可算得 '+result+'。' : '缺原版旅途随笔的价格。若拿新版来算，得到的是另一道题的答案。');
  });
  experiment('hardware', ({speedup}) => {
    const matrix = 8/count(speedup);
    const latency = Math.max(matrix,5,4);
    return `矩阵乘 ${matrix.toFixed(2)} 微秒。理想流水每块至少 ${latency} 微秒，瓶颈是${matrix>5?'矩阵乘':'指数运算'}。相对初始上限的吞吐倍数为 ${(8/latency).toFixed(2)}。`;
  });
  experiment('sharing', ({one,two}) => {
    const r = cache(one.checked,two.checked);
    return `${r.references} 个会话仍引用前缀，逻辑合计 ${r.logical} 格，物理占用 <strong>${r.physical} 格</strong>。相对两人都引用时，释放 ${160-r.physical} 格。`;
  });
  experiment('remote', ({rewrite,transfer}) => {
    const shared = rewrite.checked ? 3 : 6;
    const copy = 3 + (shared-2)*count(transfer) + (6-shared)*4 + 2;
    return `相同前缀 ${shared} 块，本地可用 2 块。只用本地再重算，首词需 18 毫秒。跨机取 ${shared-2} 块，每块 ${transfer.value} 毫秒，首词共 ${copy} 毫秒。全部重算 26 毫秒。`;
  });
  experiment('receipt', ({writes,lost,address}) => {
    const n = count(writes);
    const next = [
      '没有预留记录。核实原请求后，才能告知用户是否成功。',
      lost.checked ? '原请求已生效。只需补发回执。' : '回执与预留记录一致。',
      '多扣了两本，要核对重复的请求并纠正库存。'
    ][n];
    return `<p>用户${lost.checked?'未收到消息':'看到“已预留两本”'}。业务记录 ${n} 笔，库存 30 → ${30-2*n}。</p>
      预留数量${n===1?'符合要求':'有误'}，${n>1?'存在重复执行':'未重复执行'}，地址${address.checked?'被误改':'保持原值'}。
      ${next}${address.checked?'还要处理误改的地址。':''}`;
  });
})(globalThis);
