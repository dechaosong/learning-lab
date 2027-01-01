// New inputs, independent of the original question and the state of any sliders.
(function(root) {
  'use strict';
  const topics=[];
  function topic(name,codes,make) {
    topics.push({name,codes:codes.split(' '),make});
  }
  const fmt=n=>Number(n.toFixed(5));
  const question=(text,unit,answer,steps,errors=[])=>({text,unit,answer,steps,errors});
  topic('百分点与相对提升','H.06 G.08 C.15 A.13 M.12 0.case-lab',n=>{
    const m=20+5*n,a=9+n*3,b=a+2+n;
    return question('同一组 '+m+' 道题，基线答对 '+a+' 道，新版答对 '+b+' 道。正确率上升多少个百分点？','百分点',100*(b-a)/m,
      ['把两版的分母都固定为 '+m+'。','多答对 '+(b-a)+' 道。正确率之差为 '+(b-a)+' ÷ '+m+'。','乘 100 得 '+fmt(100*(b-a)/m)+' 个百分点。相对提升要除以原来答对的 '+a+' 道。'],
      [[(b-a)/m,'两个比例已经相减。题目要求用百分点表示，最后还要换单位。'],[100*(b-a)/a,'这是相对提升。分别求出两次正确率，再做减法。']]);
  });
  topic('曝光后的点击率','C.01 A.02 M.06 0.02 0.01 0.build-radio',n=>{
    const all=(4+n)*10, seen=all/2, clicks=n+3;
    return question('书店有 '+all+' 次请求，某本书只在其中 '+seen+' 次展示，获得 '+clicks+' 次点击。按曝光计算点击率。','小数',clicks/seen,
      ['只保留这本书被展示的记录。','每次展示最多记录一次点击。用 '+clicks+' ÷ '+seen+' = '+fmt(clicks/seen)+'。'],
      [[clicks/all,'把未展示的请求也算进来了。先圈出有机会点击这本书的记录。']]);
  });
  topic('误报与漏报的代价','A.06 A.04 A.08 A.07',n=>{
    const fp=3+2*n,fn=2+n;
    return question('阈值固定，有 '+fp+' 次误报和 '+fn+' 次漏报。一次误报损失 2 元，一次漏报损失 7 元，其余没有代价。总损失多少？','元',fp*2+fn*7,
      ['误报支出 '+fp+' × 2 = '+fp*2+' 元。','漏报支出 '+fn+' × 7 = '+fn*7+' 元。','两项相加得 '+(fp*2+fn*7)+' 元。'],
      [[fp+fn,'你得到的是出错次数。两类错误每次的代价不同。'],[fp*7+fn*2,'再对照一次误报和漏报各自的代价。']]);
  });
  topic('梯度更新与方向','B.04 B.05 B.06 B.10 B.11 B.14 A.01 A.03 M.04 M.11',n=>{
    const w=4+n,g=-2-n;
    return question('参数初值 '+w+'，梯度为 '+g+'，学习率 0.2。只做一次普通梯度下降，新参数是多少？','新参数值',w-.2*g,
      ['下坡要沿负梯度方向。','步子是 −0.2 × ('+g+') = '+fmt(-.2*g)+'。','新参数为 '+w+' + '+fmt(-g*.2)+' = '+fmt(w-.2*g)+'。'],
      [[w+.2*g,'这一步沿着梯度走了。负梯度指向哪边？'],[-.2*g,'还要把变化量加到旧参数上。']]);
  });
  topic('共享路径的梯度','B.02 B.01 M.05',n=>{
    const x=n+2;
    return question('y = x² + 3x。在 x = '+x+' 时，y 对 x 的导数是多少？','导数',2*x+3,
      ['第一条路径 x² 的导数为 2x。','第二条路径 3x 的导数为 3。','同一个 x 收到两份贡献，合计 '+(2*x+3)+'。'],[[2*x,'平方项已经算完。还有一条从 x 到输出的直接路径。'],[3,'还要加上平方项的贡献。']]);
  });
  topic('候选池限制下的召回','C.02 C.03 C.04 C.07 C.08 C.10 C.11 C.16 F.02 F.04 F.07 P.01',n=>{
    const truth=5+n,hit=2+n;
    return question('全部 '+truth+' 本相关书中，只有 '+hit+' 本进入候选池。最终恰好展示 '+(hit+1)+' 本，候选充足。只改排序，召回率最高能到多少？','小数',hit/truth,
      ['排序不能补入池外的相关书。','展示位够用，最多命中 '+hit+' 本。','以全部相关书为分母，结果为 '+hit+'/'+truth+' ≈ '+fmt(hit/truth)+'。'],
      [[hit/(hit+1),'这是按展示位数计算。召回率要问全部相关书找回了多少。'],[1,'即使排序完全正确，池外的书仍然缺失。']]);
  });
  topic('改变输入顺序后的翻转率','F.01 F.03 F.05 F.06 F.08 F.09 F.10 F.11',n=>{
    const total=8+n*2, flipped=1+n;
    return question('固定 '+total+' 组候选和标签，逐组只对调输入位置。有 '+flipped+' 组首选书号改变。按候选组计，翻转率是多少？','小数',flipped/total,
      ['每组有前后两次推断，但构成一次配对比较。','分母为 '+total+' 组，结果 '+flipped+' ÷ '+total+' ≈ '+fmt(flipped/total)+'。','翻转衡量顺序敏感性，准确率还要看标签。'],
      [[flipped/(2*total),'两次展示形成一对，只计一次比较。']]);
  });
  topic('点积与缩放','D.05 D.06 D.08 B.09 M.02 C.05',n=>{
    const d=3+n;
    return question('单头维度为 4。q = [1, 2, 0, 1]，k = ['+d+', 1, 3, 1]。进入 Softmax 前的缩放点积是多少？','缩放后的分数',(d+3)/2,
      ['点积为 1 × '+d+' + 2 × 1 + 0 × 3 + 1 × 1 = '+(d+3)+'。','每头宽度的平方根为 2。','除以 2 得 '+(d+3)/2+'。'],
      [[d+3,'点积算对了。还要用每头宽度的平方根缩放。'],[(d+3)/4,'分母是宽度的平方根。']]);
  });
  topic('因果遮罩与有效位置','D.07 D.09 D.11 D.13 P.02 0.trace-lab',n=>{
    const pos=4+n;
    return question('位置从 0 开始，第 0 和第 1 位是左侧填充。第 '+pos+' 位查询可见自身和此前的非填充位置。它能读几个键？','个',pos-1,
      ['因果边界允许读取 0 到 '+pos+'，共 '+(pos+1)+' 个位置。','去掉两列填充，得到 '+(pos-1)+' 个。'],
      [[pos+1,'因果边界正确，别忘记左侧填充。'],[pos-2,'可以看到自己，不需要再减 1。']]);
  });
  topic('有效词元的损失分母','E.06 D.12 E.01 E.02 E.05 E.07 E.10 M.09',n=>{
    const count=n+2;
    return question('短样本有一个有效目标，损失 1。长样本有 '+count+' 个有效目标，每个损失 3。按有效词元平均，损失是多少？','平均损失',(1+3*count)/(count+1),
      ['损失的总和为 1 + 3 × '+count+'。','有效目标共 '+(count+1)+' 个。','相除得 '+fmt((1+3*count)/(count+1))+'。'],
      [[2,'这是按两篇样本平均。较长样本在词元平均里应占更大比重。']]);
  });
  topic('低秩适配的参数量','E.P1 E.08 E.16 M.10',n=>{
    const d=12+4*n;
    return question('冻结 '+d+' × 8 的线性权重矩阵，另训练秩为 2 的两个矩阵。忽略偏置和缩放，新增多少可训练参数？','参数个数',(d+8)*2,
      ['把更新矩阵分成 '+d+' × 2 和 2 × 8。','按元素数量相加，得到 '+(d*2)+' + 16 = '+(2*d+16)+'。'],
      [[8*d,'原权重已冻结。请只统计新增的两个小矩阵。']]);
  });
  topic('混合专家的权重存储','D.16 D.P2 I.04 E.03 0.llm-history',n=>{
    const total=40+n*10,active=total/5;
    return question('教学模型总参数 '+total+'B，每词元激活 '+active+'B。每个参数占 2 字节，全部权重存一份占多少十进制 GB？不计缓存。','GB',total*2,
      ['1B 参数是十亿个参数，十进制 1 GB 是十亿字节。','需要保存所有专家。'+total+' × 2 = '+(total*2)+' GB。'],
      [[active*2,'激活参数影响每步计算。保存模型时，下一步可能用到其他专家。'],[total,'每个参数占两个字节。']]);
  });
  topic('工具交付与正确停止','G.01 G.03 G.04 G.05 G.06 G.07 G.11 G.12 G.14 G.16 G.19 G.20 P.03 0.build-agent',n=>{
    const required=6+n,done=required-2;
    return question('需要写入的 '+required+' 个任务中，'+done+' 个拿到了匹配回执，2 个超时未核实。另有 3 个应取消的任务都正确停止。按需要写入的任务计算已确认交付率。','小数',done/required,
      ['只计应当写入的 '+required+' 个任务。','未核实的两个任务不能报成功，也不能从分母删除。','交付率为 '+done+'/'+required+' ≈ '+fmt(done/required)+'。取消任务另报 3/3。'],
      [[(done+3)/(required+3),'正确停止应单列。这里问的是写入任务的交付率。'],[1,'两个结果未知的任务也进入交付率的分母。']]);
  });
  topic('首词等待与生成间隔','I.11 I.10 I.12 H.01 H.02 H.05',n=>{
    const count=4+n,first=70+n*10,last=first+15*(count-1)+n*5*(count-1);
    return question('从提交开始计时，第一个词元在 '+first+' ms 时到达，第 '+count+' 个也是最后一个，在 '+last+' ms 时到达。相邻词元的平均间隔是多少？','毫秒',(last-first)/(count-1),
      ['先减去等待第一个词元的时间，剩下 '+(last-first)+' ms。','首尾之间只有 '+(count-1)+' 个间隔。','平均间隔为 '+(last-first)/(count-1)+' ms。'],
      [[(last-first)/count,'词元之间的间隔数比词元数少一。'],[last/count,'先分离首词等待，再数相邻间隔。']]);
  });
  topic('矩阵相乘与形状','M.03 B.03 I.02 0.03',n=>{
    const rows=3+n,cols=9+n;
    return question('输入有 '+rows+' 行、5 列，右乘形状为 5 × '+cols+' 的矩阵。输出一共有多少个元素？','个',rows*cols,
      ['内维 5 对齐，每个输出元素需要一次长度为 5 的点积。','保留外维 '+rows+' × '+cols+'，共 '+rows*cols+' 个元素。'],
      [[rows*5,'这是输入元素数。输出列数由右边的矩阵决定。'],[rows*cols*5,'这更接近标量乘法次数，一个点积只产生一个元素。']]);
  });
  const api={topics,forChapter:code=>topics.find(t=>t.codes.includes(code))};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.ReviewPractice=api;
})(globalThis);
