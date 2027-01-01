'use strict';

// Each chapter contributes ordinary JS functions. The reference, terminal files and
// browser runner take their code from these definitions, without any global weights.
function modelLessons() {
  function sample() {
    return {train:'红灯停\n绿灯行\n红旗停\n绿旗行\n看红灯停\n看绿灯行', dev:'看红旗停\n看绿旗行'};
  }
  function lines(text) {
    if (typeof text !== 'string' || text.length > 512) throw Error('请输入短句文本');
    const rows = text.trim().split(/\r?\n/).map(row => row.trim());
    if (rows.length > 12 || rows.some(row => !row || Array.from(row).length > 6 || /[\s^$]/.test(row)))
      throw Error('每组 1 至 12 句，每句 1 至 6 个字符，句内不能有空格、^ 或 $');
    if (new Set(rows).size !== rows.length) throw Error('同一组不能有重复句');
    return rows;
  }
  function encode(vocab, text) {
    return Array.from(text, char => {
      const id = vocab.indexOf(char);
      if (id < 2) throw Error('训练词表中没有普通字符 '+char);
      return id;
    });
  }
  function corpus({train,dev}) {
    const a = lines(train), b = lines(dev);
    if (a.some(row => b.includes(row))) throw Error('训练和验证有重复句');
    const vocab = ['^','$',...new Set(a.join(''))];
    if (vocab.length > 24) throw Error('训练语料最多使用 22 个不同字符');
    const doc = row => [0,...encode(vocab,row),1];
    return {vocab, train:a.map(doc), dev:b.map(doc)};
  }

  function bigram(data, last) {
    const counts = data.vocab.map(() => 1);
    for (const doc of data.train) {
      for (let i=0; i<doc.length-1; i++) {
        if (doc[i] === last) counts[doc[i+1]]++;
      }
    }
    const total = counts.reduce((a,b) => a+b, 0);
    return counts.map(n => n/total);
  }

  function random(seed) {
    let x = seed >>> 0;
    return () => {
      x = (1664525*x + 1013904223) >>> 0;
      return x / 4294967296;
    };
  }
  function init(size, seed=18) {
    const draw = random(seed);
    const matrix = (rows,cols) => Array.from({length:rows}, () =>
      Array.from({length:cols}, () => draw()-0.5));
    return {
      E:matrix(size,4), P:matrix(7,4),
      Q:matrix(4,4), K:matrix(4,4), V:matrix(4,4),
      U:matrix(4,4), W:matrix(4,4), O:matrix(4,size)
    };
  }
  function plus(a,b) {
    return a.map((v,i) => v+b[i]);
  }
  function embed(net,id,t) {
    return plus(net.E[id], net.P[t]);
  }

  function dot(a,b) {
    return a.reduce((s,x,i) => s+x*b[i],0);
  }
  function project(x,M) {
    return M[0].map((_,j) => x.reduce((s,v,i) => s+v*M[i][j],0));
  }
  function softmax(z) {
    const top = Math.max(...z);
    const w = z.map(s => Math.exp(s-top));
    const sum = w.reduce((a,b) => a+b,0);
    return w.map(s => s/sum);
  }
  function attend(q,keys,values) {
    const scores = keys.map(k => dot(q,k)/2);
    const a = softmax(scores);
    return {a, context:project(a,values)};
  }

  function readout(net,x,context) {
    const r = plus(x,context);
    const h = project(r,net.U).map(Math.tanh);
    const z = plus(r,project(h,net.W));
    const logits = project(z,net.O);
    return {r,h,z,logits,p:softmax(logits)};
  }
  function forward(net,ids) {
    const keys = [], values = [];
    return ids.map((id,t) => {
      const x = embed(net,id,t);
      const q = project(x,net.Q);
      keys.push(project(x,net.K));
      values.push(project(x,net.V));
      const {a,context} = attend(q,keys,values);
      return {x,q,k:keys[t],v:values[t],a,...readout(net,x,context)};
    });
  }

  function zeros(net) {
    const g = {};
    for (const name of Object.keys(net)) g[name] = net[name].map(row => row.map(() => 0));
    return g;
  }
  function back(x,M,dy,dM) {
    return M.map((row,i) => {
      dy.forEach((d,j) => { dM[i][j] += x[i]*d; });
      return dot(row,dy);
    });
  }
  function backward(net,g,rows,t,target,ids,n) {
    const {p,z,h,r,a,x,q} = rows[t];
    const dl = p.map((v,j) => (v-Number(j===target))/n);
    const dz = back(z,net.O,dl,g.O);
    const dh = back(h,net.W,dz,g.W);
    const du = dh.map((v,i) => v*(1-h[i]*h[i]));
    const dr = plus(dz,back(r,net.U,du,g.U));
    const da = a.map((_,j) => dot(dr,rows[j].v));
    const mean = dot(a,da);
    function addInput(j,dx) {
      g.E[ids[j]] = plus(g.E[ids[j]],dx);
      g.P[j] = plus(g.P[j],dx);
    }
    addInput(t,dr);
    a.forEach((weight,j) => {
      const ds = weight*(da[j]-mean)/2;
      const src = rows[j];
      addInput(t,back(x,net.Q,src.k.map(v => ds*v),g.Q));
      addInput(j,back(src.x,net.K,q.map(v => ds*v),g.K));
      addInput(j,back(src.x,net.V,dr.map(v => weight*v),g.V));
    });
  }
  function loss(net,docs,g=null) {
    const n = docs.reduce((s,doc) => s+doc.length-1,0);
    let total = 0;
    for (const ids of docs) {
      const rows = forward(net,ids.slice(0,-1));
      rows.forEach((row,t) => {
        const target = ids[t+1], top = Math.max(...row.logits);
        const sum = row.logits.reduce((s,v) => s+Math.exp(v-top),0);
        total += top + Math.log(sum) - row.logits[target];
        if (g) backward(net,g,rows,t,target,ids,n);
      });
    }
    return total/n;
  }

  function train(net,docs,steps,rate,names=Object.keys(net)) {
    if (!Number.isInteger(steps) || steps<0 || steps>160 || !Number.isFinite(rate) || rate<=0 || rate>0.5)
      throw Error('每次训练 0 至 160 步，学习率大于 0 且不超过 0.5');
    const history = [];
    for (let i=0; i<steps; i++) {
      const g = zeros(net);
      history.push(loss(net,docs,g));
      for (const name of names) net[name].forEach((row,j) => {
        row.forEach((v,k) => { row[k] = v-rate*g[name][j][k]; });
      });
    }
    history.push(loss(net,docs));
    if (!history.every(Number.isFinite)) throw Error('损失无效，请降低学习率重新开始');
    return history;
  }

  function generate(net,vocab,prompt,temperature,seed) {
    if (typeof prompt !== 'string' || Array.from(prompt).length>6 ||
        !Number.isFinite(temperature) || temperature<0 || temperature>3)
      throw Error('前缀最多 6 个字符，温度范围 0 至 3');
    const draw = random(seed), ids = [0,...encode(vocab,prompt)];
    const trace = [];
    while (ids.length<=7) {
      const scores = forward(net,ids).at(-1).logits.slice(1);
      let k = scores.indexOf(Math.max(...scores));
      if (temperature>0) {
        const top = Math.max(...scores);
        const p = softmax(scores.map(v => (v-top)/temperature));
        let u = draw();
        k = 0;
        while (k<p.length-1 && u>=p[k]) u-=p[k++];
      }
      const id = k+1;
      trace.push(vocab[id]);
      if (id===1) break;
      ids.push(id);
    }
    return {text:ids.slice(1).map(i => vocab[i]).join(''),trace,
      stop:trace.at(-1)==='$' ? '句尾' : '位置用尽'};
  }

  function restore(state,data,rate) {
    if (!state || state.version!=='lamp-1' || state.rate!==rate ||
        !Number.isSafeInteger(state.step) || state.step<0 || state.step>100000 ||
        JSON.stringify(state.data)!==JSON.stringify(data))
      throw Error('快照版本、语料、步数或学习率不符');
    const net = init(data.vocab.length);
    const saved = state.net;
    if (!saved || Object.keys(saved).length!==Object.keys(net).length) throw Error('快照矩阵数不符');
    for (const key of Object.keys(net)) {
      const m = saved[key];
      if (!Array.isArray(m) || m.length!==net[key].length || !m.every(row =>
          Array.isArray(row) && row.length===net[key][0].length &&
          row.every(v => Number.isFinite(v) && Math.abs(v)<=10))) throw Error('坏矩阵 '+key);
      net[key] = m.map(row => row.slice());
    }
    return net;
  }
  function run(input={}) {
    const {train:raw,dev,prompt='红灯',steps=80,rate=0.4,temperature=0,seed=18,state=null} = input;
    const data = corpus({train:raw ?? sample().train,dev:dev ?? sample().dev});
    if (!Number.isInteger(seed) || seed<0 || seed>4294967295) throw Error('种子应为 32 位无符号整数');
    const net = state===null ? init(data.vocab.length,seed) : restore(state,data,rate);
    const before = loss(net,data.dev);
    const history = train(net,data.train,steps,rate);
    const after = loss(net,data.dev);
    const checkpoint = {version:'lamp-1',step:(state?.step ?? 0)+steps,rate,data,net};
    restore(checkpoint,data,rate);
    const result = generate(net,data.vocab,prompt,temperature,seed);
    const ids = [0,...encode(data.vocab,prompt)];
    const p = forward(net,ids).at(-1).p;
    const base = bigram(data,ids.at(-1));
    return {history,before,after,checkpoint,result,p,base};
  }

  function adapt(net,docs,steps,rate) {
    train(net,docs,steps,rate,['O']);
  }
  function cached(net) {
    const keys = [], values = [];
    return id => {
      const x = embed(net,id,keys.length);
      keys.push(project(x,net.K));
      values.push(project(x,net.V));
      const {context} = attend(project(x,net.Q),keys,values);
      return readout(net,x,context).p;
    };
  }

  const stages = [
    ['准备语料和词表',[sample,lines,encode,corpus],'corpus',({eq,ok,reject}) => {
      const data = corpus({train:'星河\n星落',dev:'河落'});
      eq(data.vocab,['^','$','星','河','落'],'按训练首次出现编号');
      eq(data.train,[[0,2,3,1],[0,2,4,1]],'每句首尾各一个标记');
      eq(data.dev,[[0,3,4,1]],'验证仍用训练词表');
      reject(() => corpus({train:'星河',dev:'星落'}),'验证生词应报错');
      reject(() => corpus({train:'星河',dev:'星河'}),'禁止重叠句');
      reject(() => corpus({train:'abcdef\nghijkl\nmnopqr\nstuvw',dev:'abc'}),'普通字符上限为 22 种');
      reject(() => corpus({train:'星 河',dev:'河星'}),'去掉句内空格');
      ok(corpus(sample()).train.length===6,'请保留六句出厂样本');
      return '星河 → 0,2,3,1';
    }],
    ['两字计数基线',[bigram],'bigram',({near}) => {
      const d = corpus({train:'星海\n星河\n海',dev:'河星'});
      const p = bigram(d,2);
      [1,1,1,2,2].forEach((x,i) => near(p[i],x/7,'先给每个词元一票'));
      near(bigram(d,3)[1],3/7,'句尾也参与计数');
      near(bigram(d,1)[0],1/5,'不能跨句统计');
      return '“星”后“海”和“河”各 2/7';
    }],
    ['把字和位置变成向量',[random,init,plus,embed],'embed',({eq,near,ok}) => {
      const w=init(5,18);
      ok(w.P.length===7 && w.E.length===5 && w.O.length===4 && w.O[0].length===5,'先核对词表宽度和位置行数');
      near(w.E[0][0],-0.2569560834672302,'按给出的种子公式生成第一格');
      w.E[3]=[1,2,3,4]; w.P[2]=[3,4,5,6];
      eq(embed(w,3,2),[4,6,8,10],'字取第 3 行，位置取第 2 行');
      eq(w.E[3],[1,2,3,4],'不要原地覆盖字向量');
      return '字与位置相加得 4,6,8,10';
    }],
    ['只看过去的注意力',[dot,project,softmax,attend],'attend',({eq,near}) => {
      eq(project([1,2],[[2,3,4],[2,1,0]]),[6,5,4],'行向量乘矩阵，按列求和');
      near(softmax([1000,1000])[0],0.5,'先减最大值再取指数');
      const r=attend([2,0,0,0],[[1,0,0,0],[0,0,0,0]],[[0,2],[3,2]]);
      near(r.a[0],Math.E/(1+Math.E),'先把点积除以 √4');
      near(r.context[0],3/(1+Math.E),'将权重乘在值向量上');
      return '第一项权重约 0.7311';
    }],
    ['接起一个解码块',[readout,forward],'forward',({eq,near}) => {
      const net=init(9), a=forward(net,[0,2,3]);
      eq(a.map(r => r.a.length),[1,2,3],'每行恰好读到自己');
      eq(forward(net,[0,2,3,4]).slice(0,3),a,'添加未来词不应改变过去');
      near(a[2].r[0],0.11862194187021419,'检查注意力残差');
      near(a[2].p[4],0.19187554525808628,'检查前馈、第二次残差和输出投影');
      return '未训练 P(停 | 红灯) ≈ 0.1919';
    }],
    ['算损失并反向传播',[zeros,back,backward,loss],'backward',({eq,near}) => {
      const docs=[[0,2,2,1],[0,3,1]], net=init(4,4), g=zeros(net);
      near(loss(zeros(net),docs),Math.log(4),'均匀分布的平均损失应等于 ln(4)');
      const dm=[[0,0],[0,0]];
      eq(back([1,2],[[1,2],[3,4]],[5,6],dm),[17,39],'别漏转置');
      eq(dm,[[5,6],[10,12]],'权重梯度来自外积');
      loss(net,docs,g);
      for (const name of Object.keys(net)) {
        const row=name==='E'?2:0;
        const v=net[name][row][0], h=1e-5;
        net[name][row][0]=v+h; const right=loss(net,docs);
        net[name][row][0]=v-h; const left=loss(net,docs);
        net[name][row][0]=v;
        near(g[name][row][0],(right-left)/(2*h),'梯度未对上 '+name+'，检查累加与分母');
      }
      return '八张表各取一格，与中心差分相符';
    }],
    ['全批量训练',[train],'train',({near,reject,ok}) => {
      const rows=corpus(sample()).train, net=init(9);
      const log=train(net,rows,1,0.4);
      ok(log.length===2,'应有更新前和更新后两个数');
      near(log[0],2.093708192748982,'每句只左移标签一次，按 26 个目标求平均');
      near(log[1],2.0393766313542745,'所有参数应使用同一步的梯度');
      reject(() => train(net,rows,161,0.1),'单次训练步数超限时应报错');
      return '训练损失 2.0937 → 2.0394';
    }],
    ['让模型续写',[generate],'generate',({eq,reject}) => {
      const d=corpus(sample()), net=init(9);
      eq(generate(net,d.vocab,'红灯',0,18).trace,['停','$'],'得分最大者优先，跳过句首');
      eq(generate(zeros(net),d.vocab,'绿灯',0,18).trace,['$'],'并列取编号较小者');
      const r=generate(zeros(net),d.vocab,'红灯',1,18);
      eq(r.trace,['红','看','红','灯','停'],'核对减去累计概率的顺序');
      reject(() => generate(net,d.vocab,'海',0,18),'词表外前缀应报错');
      return '贪心与随机分支都已核对';
    }],
    ['复现和交付',[restore,run],'run',({near,eq,reject}) => {
      const a=run({steps:3}), state=JSON.parse(JSON.stringify(a.checkpoint));
      const b=run({state,steps:2}), c=run({steps:5});
      eq(b.checkpoint,c.checkpoint,'保存 3 步再走 2 步应等于连续 5 步');
      eq(state,a.checkpoint,'恢复不能改坏旧快照');
      near(b.after,c.after,'恢复后验证损失应相同');
      reject(() => run({state,rate:0.1}),'学习率不符应报错');
      state.net.E[0].pop();
      reject(() => run({state}),'缺列应报错');
      return '独立还原快照，3 + 2 = 5';
    }],
    ['微调与增量推理',[adapt,cached],'cached',({eq,ok}) => {
      const net=init(6), before=init(6), docs=[[0,2,3,1],[0,4,5,1]];
      adapt(net,docs,3,0.2);
      for (const key of Object.keys(net)) if (key!=='O') eq(net[key],before[key],'只微调 O');
      ok(loss(net,docs)<loss(before,docs),'微调应降低这组样本的损失');
      const ids=[0,2,3,4], step=cached(net), output=[];
      for (const id of ids) output.push(step(id));
      eq(output,forward(net,ids).map(r => r.p),'每步概率应与完整前向相同');
      eq(cached(net)(0),output[0],'新句要重建缓存');
      return '只更新输出头，四个位置均与完整前向一致';
    }]
  ];
  function exam({eq,near,reject}) {
    const task={train:'风起船行\n风停船停\n风起舟行\n风停舟停',dev:'舟停\n船行',prompt:'风起',steps:8,rate:0.25,seed:3};
    const a=run(task), b=run({...task,state:a.checkpoint,steps:1});
    eq(b.checkpoint,run({...task,steps:9}).checkpoint,'新词表断点恢复失败');
    near(a.history[8],1.7314130922561126,'复查换语料后的损失');
    near(a.after,2.0528109325175614,'复查验证分母');
    reject(() => run({...task,state:a.checkpoint,train:task.train+'\n舟行'}),'不能换语料续训');
    return '新语料 · 20 个训练目标，6 个验证目标，8 + 1 步与连续训练一致';
  }
  return {stages,exam};
}
if (typeof module!=='undefined') module.exports=modelLessons;
