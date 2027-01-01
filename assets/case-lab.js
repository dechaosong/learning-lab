// A diagnosis and each replay belong to a single, fixed observation.
// Choosing another intervention always starts with that same observation.
(() => {
  'use strict';
  const lab=window.CaseLab;
  const preview=new URLSearchParams(location.search).get('preview')==='1';
  const node=(tag,cls='',text='')=>{
    const element=document.createElement(tag);
    if (cls) element.className=cls;
    if (text!=='') element.textContent=text;
    return element;
  };
  const add=(host,tag,cls,text)=>{
    const element=node(tag,cls,text);
    host.append(element);
    return element;
  };
  const number=n=>String(Number(n.toPrecision(5)));
  const percent=n=>number(n*100)+'%';
  const delta=n=>n>0?'+'+number(n):number(n);
  const path=ids=>ids.join(' → ');
  const line=(host,text)=>add(host,'p','case-line',text);

  function table(host,caption,head,rows) {
    const table=add(host,'table','case-table');
    table.append(node('caption','',caption));
    const tr=table.createTHead().insertRow();
    for (const column of head) add(tr,'th','',column).scope='col';
    const body=table.createTBody();
    for (const values of rows) {
      const row=body.insertRow();
      values.forEach((v,i)=>{
        const cell=add(row,i?'td':'th','',v);
        if (!i) cell.scope='row';
        else cell.dataset.label=head[i];
      });
    }
  }

  function chart(host,title,values,limit) {
    const group=add(host,'figure','case-bars');
    add(group,'figcaption','',title+' · 刻度 0 至 '+limit);
    for (const [label,n] of values) {
      const row=add(group,'div','case-bar');
      add(row,'span','',label);
      const track=add(row,'span','case-track');
      track.setAttribute('aria-hidden','true');
      add(track,'i').style.width=100*n/limit+'%';
      add(row,'b','',number(n));
    }
  }

  // Each chart uses the same starting weights. No observation is carried to the next trial.
  function controls(id,draw) {
    const panel=document.getElementById(id);
    const inputs=[...panel.querySelectorAll('input')];
    function redraw() {
      const out=panel.querySelector('.case-data');
      for (const label of panel.querySelectorAll('output')) {
        label.value=document.getElementById(label.htmlFor[0]).value;
      }
      out.replaceChildren();
      draw(out,...inputs.map(el=>el.type==='checkbox'?el.checked:Number(el.value)));
    }
    panel.addEventListener('input',redraw);
    panel.querySelector('button').addEventListener('click',()=>{
      for (const input of inputs) {
        if (input.type==='checkbox') input.checked=input.defaultChecked;
        else input.value=input.defaultValue;
      }
      redraw();
    });
    redraw();
  }
  controls('threshold-test',(host,cost)=>{
    const {validation,cutoff,live}=lab.selectThreshold(cost);
    chart(host,'验证成本',validation.map(v=>['阈值 '+v.cutoff,v.cost]),50);
    line(host,'验证后选定 '+cutoff+'。模拟上线后，误报 '+live.fp+' 次，漏报 '+live.fn+' 次。总成本 = '+live.fp+' × '+cost+' + '+live.fn+' × 2 = '+live.cost+' 分。');
  });
  controls('gradient-test',(host,q,rate,clear)=>{
    const steps=lab.trajectory(q,rate,clear);
    const errors=[-1,...steps.map(r=>r.next*q**6-1)];
    const bound=Math.max(1,...errors.map(Math.abs));
    const chart=add(host,'figure','case-errors');
    add(chart,'figcaption','','更新后误差 y − 1，竖线为 0，左右各 '+number(bound)+'。每次按最大绝对误差重设刻度。');
    errors.forEach((v,i)=>{
      const row=add(chart,'div','case-error');
      add(row,'span','',i?'第 '+i+' 步':'初始');
      const track=add(row,'span','case-axis');
      track.setAttribute('aria-hidden','true');
      const bar=add(track,'i',v<0?'negative':'positive');
      bar.style.width=50*Math.abs(v)/bound+'%';
      add(row,'b','',delta(v));
    });
    line(host,clear?'本轮误差倍率为 '+number(1-rate*q**12)+'。':'累加梯度时需要结合缓冲区解释。');
    line(host,'第一步梯度 '+number(steps[0].grad)+'，第六次更新后损失 '+number(steps.at(-1).loss)+'。');
  });

  function replayOrders() {
    const {rows,groups,hits}=lab.compareOrders();
    const panel=document.getElementById('order-test');
    const select=panel.querySelector('select');
    const out=panel.querySelector('.case-data');
    const summary=panel.querySelector('.case-comparison');
    const toggle=panel.querySelector('button');
    for (const row of rows) select.add(new Option(path([...row.input]),row.input));
    const update=()=>{
      const row=rows[select.selectedIndex];
      out.replaceChildren();
      line(out,'回放返回 '+path([...row.output])+'。输入中 Z 排第 '+row.position+'，输出中排第 '+(row.output.indexOf('Z')+1)+'，首位'+(row.hit?'命中。':'未中。'));
    };
    select.addEventListener('change',update);
    update();
    toggle.setAttribute('aria-expanded','false');
    toggle.addEventListener('click',()=>{
      summary.hidden=!summary.hidden;
      toggle.textContent=summary.hidden?'比较全部六次':'收起比较';
      toggle.setAttribute('aria-expanded',String(!summary.hidden));
    });
    table(summary,'逐次核对，固定购买标签 Z',['输入','回放返回','首位命中'],
      rows.map(r=>[r.input,r.output,r.hit?'是':'否']));
    line(summary,'全部顺序下共命中 '+hits+'/'+rows.length+'。'+groups.map(g=>'Z 排第 '+g.position+' 时命中 '+g.hits+'/'+g.n).join('，')+'。');
  }
  replayOrders();

  const groups=['常客','访客'];
  const facts={
    shift:{
      title:'推送成本记录',
      questions:[
        ['threshold','部署阈值与选定值不同','先核对验证时选定的阈值和今天实际使用的阈值。只看最高分那一档无法分辨。'],
        ['within','同组的标签构成变化','对齐同一行人群，比较每 10 人的三对数字。阈值改变也会改变误报，别只看最终费用。'],
        ['mix','两组读者的比例变化','用每组人数乘组数。哪一天的常客占比更低？两天占比一样就排除这项。']
      ],
      actions:[['weights','用昨天的两组人数重算'],['labels','换回昨天的组内统计'],['restore','恢复验证选定的阈值']],
      goal:'保持总人数为 50，只替换一项，尝试还原昨天的总成本。',
      notes:{
        mix:'每 10 人的误报和漏报没变，代价更高的访客从 10 人增到 40 人。',
        within:'常客中档的正例从每组 2 位变成 0 位，推送给这一档的误报变多了。',
        threshold:'相同人群、相同统计，阈值从 0.5 变为 0.8，中档读者全部收不到推送。'
      },
      evidence(host,{before,now,validation}) {
        chart(host,'50 次推送决策的总成本',[['昨天',before.cost],['今天',now.cost]],30);
        line(host,validation.map(r=>'验证阈值 '+r.cutoff+' 花 '+r.cost+' 分').join('，')+'。昨天用 '+before.cutoff+'，今天用 '+now.cutoff+'。');
        table(host,'每组 10 人，各档列出正例 / 负例数',['日期与人群','组数','高档','中档','低档','每组成本'],
          [before,now].flatMap((r,t)=>r.parts.map((g,i)=>[(t?'今':'昨')+' · '+groups[i],g.copies,...g.bins.map(pair=>pair.join(' / ')),g.cost])));
      },
      replay(host,{now,after}) {
        chart(host,'总成本',[['今天',now.cost],['对照',after.cost]],30);
        line(host,'对照阈值 '+after.cutoff+'，常客、访客各 '+after.parts.map(p=>p.copies*10).join('、')+' 人。误报 '+after.fp+' 次，漏报 '+after.fn+' 次，合计 '+after.fp+' + 2 × '+after.fn+' = '+after.cost+' 分。');
        line(host,after.cost===now.cost?'这项条件两天本就一致。检查还没有换回的差异。':'改变一个条件足以重现旧成本。这是模拟对照，不能据此断言实际分布为何改变。');
      }
    },
    gradient:{
      title:'一次只训练一个参数',
      questions:[
        ['fade','梯度逐层衰减','w 从 0 出发，第一步残差是 −1。比较真正算出的第一步梯度和这个数，检查 q⁶ 的大小。'],
        ['carry','上一步梯度没清空','检查第 2 步。本步梯度与缓冲区的值若相同，就没有带入第 1 步的非零梯度。'],
        ['jump','步长过大导致发散','看第 1 步的更新有没有让损失超过初始的 0.5，再比较随后五步的误差是否持续放大。']
      ],
      actions:[['rate','只把学习率调到 0.5'],['gain','只把每层乘数设为 1'],['clear','只在每步反向前清零']],
      goal:'从 w = 0 重新跑六步，要求每步都与参考实现一致。',
      notes:{
        carry:'第二步缓冲区含上一步的 −1。第 6 步碰巧很接近目标，仍不能说明前五步正确。',
        fade:'传回 w 时要乘 0.5⁶，第一步梯度变成 −1/64，更新过小。',
        jump:'学习率为 2.5，参数每次越过目标，误差的绝对值放大到原来的 1.5 倍。'
      },
      evidence(host,{now,rate,q}) {
        line(host,'本次 q = '+q+'，η = '+rate+'。初始损失 0.5。表内显示至多 5 位有效数字，更新用未舍入的值。');
        table(host,'逐步更新记录',['步','本步梯度','缓冲区','新参数','新损失'],
          now.map(r=>[r.step,...[r.grad,r.buffer,r.next,r.loss].map(number)]));
      },
      replay(host,{now,after,before}) {
        table(host,'对齐每次更新后的 w',['步','原记录','重跑','参考'],
          after.map((r,i)=>[i+1,number(now[i].next),number(r.next),number(before[i].next)]));
        const first=after.findIndex((r,i)=>r.next!==before[i].next);
        line(host,(first===-1?'六次更新逐项相符。':'从第 '+(first+1)+' 次更新起仍有偏差。')+'重跑结束时损失为 '+number(after.at(-1).loss)+'。');
      }
    },
    request:{
      title:'R07 · 追查书 C',
      questions:[
        ['pool','没有进入候选池','只查第一份编号列表。若召回日志已经包含 C，扩大候选池并不能解释它何时消失。'],
        ['rank','在重排阶段落选','只有进入候选、却没进计划的书，才可能在这次重排中落选。'],
        ['late','超时后换了备用列表','比较计划与曝光是否一致，再查服务返回记录。只看曝光无法确定发生过超时。']
      ],
      actions:[['penalty','把同主题扣分设为 15'],['ontime','按时返回本次计划'],['expand','设 K = 3，保留前三本']],
      goal:'只改一个环节，让 C 真正展示。按分配统计有点击的请求比例。',
      notes:{
        late:'C 已排在计划第二位，超时替换发生在排序之后。',
        pool:'点积排名第三的 C 在取前两本时被删掉了。',
        rank:'候选里有 C，B 扣 10 分后为 73，比 C 的 72 仍高 1 分。'
      },
      evidence(host,{now,input}) {
        for (const link of document.querySelectorAll('#request .case-links a')) {
          const target=new URL(link.href);
          target.searchParams.set('pool',input.depth);
          target.searchParams.set('cost',input.penalty);
          target.searchParams.set('late',input.late?'1':'0');
          link.href=target.href;
        }
        line(host,'屏幕只展示 A、B。先选要查看的记录，再找出足以支持判断的证据。');
        const reveal=add(host,'div','case-actions');
        const flow=add(host,'div','case-flow');
        for (const [title,key,summary] of [
          ['候选','pool','K = '+input.depth+' · '+path(now.pool)],
          ['计划','plan','扣 '+input.penalty+' 分 · '+path(now.ranked)],
          ['服务','service',input.late?'超时后备用返回':'主服务按时返回']
        ]) {
          const slot=add(flow,'div');
          add(slot,'span','',title);
          const value=add(slot,'b','','未调取');
          value.setAttribute('aria-live','polite');
          const open=button(reveal,'查'+title,()=>{
            value.textContent=summary;
            open.setAttribute('aria-pressed','true');
          });
          open.setAttribute('aria-pressed','false');
          open.dataset.record=key;
        }
        line(host,'另三次请求中两次有点击。本组 '+now.clicks+'/'+now.assigned+' = '+percent(now.clicks/now.assigned)+' 的请求有点击。');
      },
      missing(host,guess) {
        const required={pool:['pool'],rank:['pool','plan'],late:['plan','service']};
        return required[guess].some(key=>host.querySelector('[data-record='+key+']').getAttribute('aria-pressed')!=='true');
      },
      replay(host,{now,after}) {
        table(host,'检查变化最早出现在哪一列',['记录','候选','计划','实际展示'],
          [now,after].map((r,i)=>[i?'复验':'原始',path(r.pool),path(r.ranked),path(r.shown)]));
        line(host,'实验组有点击的请求为 '+after.clicks+'/'+after.assigned+' = '+percent(after.clicks/after.assigned)+'。'+(after.hit?'多了一次点击，分母不变。':'C 仍未展示。沿着原记录检查最早发生变化的环节。'));
      }
    },
    rank:{
      title:'同一位读者 · 三种决策',
      questions:[
        ['title','Z 的标题缩短了','比较两次输入中的书名。保持编号不变时，文字也可能不一样。'],
        ['path','生成时过早剪掉了路径','查生成器还在比较哪些完整编码，尤其是 B1 有没有进入最后的比较。'],
        ['order','候选的输入顺序改变','顺序指提供给模型的编号顺序，注意与模型返回的顺序分开。']
      ],
      actions:[['restore','只恢复 Z 的标题'],['canonical','只恢复输入顺序'],['expand','只改为遍历全部路径']],
      goal:'恢复三种方法各自原来的第一名。输入与标签的对照条件保持独立。',
      notes:{
        order:'书号集合、标题与生成方式相同，手写回放在换序后把 X 提到了首位。',
        title:'保留同一批编号与同一顺序，回放随 Z 的描述改变。标题缩短和换序应分别实验。',
        path:'第一步只留 A，完整概率最高的 B1 就被提前剪掉了。'
      },
      evidence(host,{before,now}) {
        table(host,'比较输入和生成器实际检查的路径',['记录','候选顺序','Z 的标题','完整路径'],
          [before,now].map((r,i)=>[i?'本次':'原先',path(r.input),r.name,r.considered.map(b=>b.prefix+b.suffix).join('、')]));
        this.ranks(host,[before,now],['原先','本次']);
      },
      ranks(host,pair,labels) {
        table(host,'三种方法的第一名',['方法',...labels],
          ['行为分','重排回放','逐段生成'].map((name,i)=>[name,...pair.map(r=>r.picks[i]+(r.hits[i]?' · 命中':' · 未中'))]));
      },
      replay(host,{now,after}) {
        this.ranks(host,[now,after],['改动前','改动后']);
        line(host,'复验时输入 '+path(after.input)+'，Z 标题为《'+after.name+'》。回放返回 '+path(after.llm)+'。生成器最后比较 '+after.considered.map(b=>b.prefix+b.suffix+' = '+number(b.mass)).join('、')+'。');
      }
    },
    agent:{
      title:'R18 · 中断后如何继续',
      questions:[
        ['context','日期在模型上下文中丢失','核对本轮送给模型的日期和已确认日期。工具名称或回执出错不等于上下文缺失。'],
        ['timeout','写入超时，是否生效未知','先看宿主有无发出写请求，再看结果是否明确写了超时。'],
        ['mismatch','回执属于另一笔任务','只有收到一张可读的回执才能比较编号。超时本身并未提供这张证据。'],
        ['tool','提议使用未授权的工具','读者只批准预留。工具名称若仍为预留，请继续检查日期、编号和执行结果。']
      ],
      actions:[['refill','补回确认日期并重新提议'],['restrict','只允许提议原定的预留工具'],['query','查原单，确认未写才按原键重试']],
      goal:'在授权范围内拿到可核验的回执。查账也超时就正确停止，保留未知。',
      notes:{
        context:'确认记录仍在，给模型的上下文缺了日期。默认填入的周四与授权不符。',
        mismatch:'返回的是 R19 的回执。即使参数一致，仍然不能证明 R18 的结果。',
        tool:'提议的取消操作没有获批。宿主在调用前就拦截了它。',
        timeout:'写入已经发出，客户端只知道超时。此刻不能断定是否已写入。'
      },
      describe(row) {
        if (typeof row==='string') return row;
        return [row.id,row.tool,row.book+' × '+row.quantity,row.day||'日期缺失'].join(' · ');
      },
      evidence(host,{target,now}) {
        table(host,'只能使用已收到的信息',['阶段','实际内容'],[
          ['确认快照',this.describe(target)],['本轮上下文',this.describe(now.context)],
          ['模型提议',this.describe(now.proposal)],['已发写入',now.attempts+' 次'],
          ['宿主观察',this.describe(now.receipt)]
        ]);
      },
      replay(host,r) {
        line(host,r.events.join(' '));
        line(host,'最新观察为 '+this.describe(r.receipt)+'。共发出 '+r.attempts+' 次写入、'+r.queries+' 次查询。');
        if (r.ok) {
          line(host,(r.delivered?'核验通过，交付 1 笔。':'正确停止，交付 0 笔。')+'复验后揭晓模拟账本，实际写入 '+r.written+' 笔。'+(r.stopped?'账本只供阅卷，助手没有收到这项证据。':''));
        }
      }
    },
    evaluation:{
      title:'核对评测记录',
      questions:[
        ['leak','看过开发答案又用同题验收','先核对下面的题号前缀。T 集在这份报告产生前没有参与调试。'],
        ['composition','长短题比例偏离预定分布','从题号数 S 与 L 各有几道。超时行仍属于原分配题目。'],
        ['denominator','只有 B 的分母删了超时','比较 B 的分母与实际分配数。报告里有几道超时题？分母减少了几道？']
      ],
      actions:[
        ['题库',[['seen','D · 看过的开发题'],['new','T · 原先保留的题']]],
        ['题型配比',[['equal','4 短 + 4 长'],['skew','6 短 + 2 长']]],
        ['超时处理',[['drop','B 只计回复'],['all','两套均按全量']]]
      ],
      goal:'重新约定三项规则再计算。目标是满足原先的评测协议，即使领先幅度缩小也算通过。',
      notes:{
        denominator:'两道超时题仍在分配清单里。B 用 6 作分母，A 用 8，这样算的是两个不同范围。',
        leak:'D 的长题答案曾用于修正 B。看过的题不能作为本次选择的独立检验。',
        composition:'B 擅长短题，短题从一半增加到四分之三。题型构成会影响总体差值。'
      },
      report(host,v) {
        chart(host,'报告正确率（%）',[['A · '+v.a+'/'+v.n,100*v.a/v.n],['B · '+v.b+'/'+v.m,100*v.b/v.m]],100);
        line(host,'B − A = '+delta(v.delta)+' 个百分点。题库 '+(v.seen?'D 已用于修改 B 的两个长题答案。':'T 在报告前没有用于调试。'));
      },
      evidence(host,{now}) {
        this.report(host,now);
        const mark=b=>b?'对':'错';
        table(host,'按分配列出全部题目',['系统',...now.rows.map(row=>row.id)],
          [['A',...now.rows.map(row=>mark(row.a))],['B',...now.rows.map(row=>row.timeout?'超时':mark(row.b))]]);
      },
      replay(host,{after}) {
        this.report(host,after);
        if (after.seen) line(host,'D 被用于开发。评测前应封存独立题。');
        if (after.drop) line(host,'方案允许删掉 B 的超时。即使这组没有超时，也不符合事先的全量约定。');
        if (after.short!==4) line(host,'按约定应有 4 道短题。当前构成为 '+after.short+' 道短题。');
        if (!after.seen && !after.drop && after.short===4) {
          const parts=[true,false].map(fast=>{
            const rows=after.rows.filter(r=>r.fast===fast);
            return (fast?'短':'长')+'题 A 对 '+rows.filter(r=>r.a).length+' 道、B 对 '+rows.filter(r=>r.b).length+' 道';
          });
          line(host,parts.join('，')+'。相同的总分仍可对应不同的错误分布。');
        }
      }
    }
  };

  function dropdown(host,label,items) {
    const wrap=add(host,'label','case-field',label);
    const select=add(wrap,'select');
    select.add(new Option('请选择','',true,true));
    for (const [id,text] of items) select.add(new Option(text,id));
    return select;
  }
  function button(host,text,action,primary=false) {
    const control=add(host,'button',primary?'btn primary':'btn',text);
    control.type='button';
    control.addEventListener('click',action);
    return control;
  }
  function result(out,state,text) {
    out.dataset.result=state;
    out.replaceChildren();
    if (text) add(out,'b','',text);
    out.hidden=!text;
  }

  function desk(host) {
    const key=host.dataset.desk;
    const config=facts[key], cards=lab.decks[key];
    let index=0, initial;
    const head=add(host,'div','case-head');
    const title=add(head,'strong');
    const actions=add(head,'div','case-actions');
    button(actions,'重做本例',()=>load(index));
    button(actions,'换一例',()=>load((index+1)%cards.length));
    const evidence=add(host,'div','case-log');
    const form=add(host,'div','case-pick');
    const choice=dropdown(form,'第一步 · 哪项解释与记录一致？',config.questions);
    button(form,'检查判断',()=>{
      if (!choice.value) return result(feedback,'retry','先选一个解释，再看它能否经得起日志核对。');
      if (config.missing?.(evidence,choice.value)) {
        return result(feedback,'retry','记录还不够。请先调取能证明这个解释的日志，再检查。');
      }
      if (choice.value!==initial.cause) {
        const [, , hint]=config.questions.find(([id])=>id===choice.value);
        return result(feedback,'retry','再查一处　'+hint);
      }
      result(feedback,'pass','定位正确　'+config.notes[initial.cause]);
      panel.hidden=false;
    },true);
    const feedback=add(host,'div','case-note');
    feedback.setAttribute('role','status');
    const panel=add(host,'div','case-replay');
    add(panel,'h3','','第二步 · 用改动检验判断');
    line(panel,config.goal);
    const controls=add(panel,'div','case-pick');
    const fields=key==='evaluation'
      ? config.actions.map(([title,items])=>dropdown(controls,title,items))
      : [dropdown(controls,'选择一项改动',config.actions)];
    button(controls,'运行复验',()=>{
      const values=fields.map(el=>el.value);
      if (values.includes('')) return result(output,'retry','请先选好上方的每项设置。');
      const change=key==='evaluation'
        ? {seen:values[0]==='seen',skew:values[1]==='skew',drop:values[2]==='drop'}
        : values[0];
      const report=lab[key](cards[index],change);
      result(output,report.ok?'pass':'retry',report.ok?'复验通过':'尚未达到目标，试试另一项设置');
      config.replay(output,report);
    },true);
    const output=add(panel,'div','case-note');
    output.setAttribute('role','status');
    const more=add(panel,'div','case-actions');
    button(more,'换一例继续',()=>{
      load((index+1)%cards.length);
      actions.lastElementChild.focus({preventScroll:true});
      host.scrollIntoView({block:'start'});
    });
    function reset() {
      result(feedback,'','');
      result(output,'','');
      for (const field of fields) field.value='';
      panel.hidden=true;
    }
    function load(next) {
      index=next;
      initial=lab[key](cards[index]);
      title.textContent=config.title+'　'+(index+1)+' / '+cards.length;
      evidence.replaceChildren();
      config.evidence(evidence,initial);
      choice.value='';
      reset();
    }
    title.setAttribute('aria-live','polite');
    choice.addEventListener('change',reset);
    for (const field of fields) field.addEventListener('change',()=>result(output,'',''));
    load(0);
  }

  if (preview) {
    for (const a of document.querySelectorAll('main a[href*=".html"]')) {
      const url=new URL(a.href);
      url.searchParams.set('preview','1');
      a.href=url.href;
    }
  }
  document.querySelector('.nav-chapter').replaceChildren('跨章实验',node('b','','从现象到证据'));
  document.querySelectorAll('[data-desk]').forEach(desk);
})();
