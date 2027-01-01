// One local source for home search, chronology, comparisons and the numeric examples.
// Dates identify the named event. The access note is scoped to the cited artifact.
(function (root) {
  'use strict';
  const labels = {
    method:'基础方法', open:'开放权重', custom:'权重另有条款',
    gated:'限申请研究', closed:'闭源／未放权重'
  };
  const paper = id => ['论文', 'https://arxiv.org/abs/' + id];
  const card = id => ['模型卡', 'https://huggingface.co/' + id];
  const repo = id => ['项目与许可', 'https://github.com/' + id];
  const announcement = url => ['发布说明', url];
  const openai = slug => announcement('https://openai.com/index/' + slug + '/');
  const anthropic = slug => announcement('https://www.anthropic.com/news/' + slug);
  const eras = [
    {id:'roots', years:'2003–2017', title:'从记住词组到按需读原文',
     intro:'没见过“周五读书会”，能从“周四读书会”学到什么？词向量让相似的词共享经验。翻译又提出一个问题，译到句尾时，怎样重新读到句首的人名？这推动了注意力的发展。'},
    {id:'transfer', years:'2018–2020', title:'一个模型能接多少种任务？',
     intro:'先在大量文本上练习，再把学到的表示带到具体任务。几条路线同时出现。看清输入能读到哪里，以及新任务需不需要再改权重，才能读懂 GPT、BERT 和 T5 的差别。'},
    {id:'scale', years:'2021–2022', title:'规模、数据和人类偏好',
     intro:'把算力给更多参数，还是给更多训练文本？就算预测下一个词更准，人也一定更喜欢回答吗？前者用训练预算做对照，后者要请人直接比较输出。'},
    {id:'ecosystem', years:'2023', title:'从在线试用到自己运行',
     intro:'同一年，在线模型开始看图，研究者也能下载更多语言的模型。能否自行改权重、能否重新训练、能否商用，是三道不同的问题。'},
    {id:'systems', years:'2024', title:'更长的输入，更多的计算位置',
     intro:'可以把预算花在读完整本书、生成前多推敲几步，或调用工具后检查屏幕。输入长度、每次激活的参数和解决一项任务的总成本，分别需要不同的证据。'},
    {id:'reason', years:'2025', title:'推理方法与开放配方',
     intro:'推理能力可以通过训练改变，运行时还可以选择思考预算。把公开的模型、完整训练过程与在线产品分开看，同一家机构也可能同时走几条路。'},
    {id:'work', years:'2026', title:'模型如何完成一件长任务？',
     intro:'读图、保留长历史、反复使用工具，都会影响任务能否交付。比较两份演示时，记下给了哪些工具、允许多长时间、如何检查最终状态。这里选取几个有明确技术或评测变化的版本。'}
  ];
  const entries = [
    {
      id:'nnlm',date:'2003-02',event:'期刊论文',name:'神经概率语言模型',by:'Bengio 等',access:'method',study:'D.02',
      title:'没见过的词组也能分到概率',change:'把前几个词映射成连续向量，再预测下一个词。预测误差同时更新词向量和预测器。相近的上下文因而可以共享统计信息。',
      limit:'原文使用有限长度的历史。这里追溯表示学习的来源，不把这个模型算作今天的聊天大模型。',
      refs:[['JMLR 原文','https://www.jmlr.org/papers/v3/bengio03a.html']]
    },{
      id:'word2vec',date:'2013-01',event:'预印本',name:'Word2Vec',by:'Mikolov 等',access:'method',study:'D.04',
      title:'从邻近词学出可复用的向量',change:'CBOW 从上下文猜中心词，Skip-gram 从中心词猜邻居。在别的任务里，可以查表取出已学好的向量。',
      limit:'静态词表里，同一个词项“苹果”在水果店和手机店取到同一行。句境还没有改变这次查表的结果。',
      refs:[paper('1301.3781')]
    },{
      id:'alignment',date:'2014-09',event:'预印本',name:'神经机器翻译注意力',by:'Bahdanau 等',access:'method',study:'D.05',
      title:'每翻译一个词，回读不同的来源',change:'编码器保留多个源位置的表示。解码器每一步重新算权重，求加权和。翻译人名时可以重点看句首，翻译日期时转向句尾。',
      limit:'软对齐允许一个输出参考多个位置。最高权重只能告诉你这次读取得多，不能单凭它证明词义或因果。',
      refs:[paper('1409.0473')]
    },{
      id:'transformer',date:'2017-06',event:'预印本',name:'Transformer',by:'Vaswani 等',access:'method',study:'D.P1',
      title:'不再沿循环状态逐词传递整句话',change:'自注意力让同一层的位置直接交换信息，位置编码补充顺序。原始翻译模型还有编码器和解码器之间的交叉注意力。',
      limit:'训练时可以并行算多个已知位置。自回归生成时，下一个词仍要等前一个词生成。原论文也没有发明所有形式的注意力。',
      refs:[paper('1706.03762')]
    },{
      id:'elmo',date:'2018-02',event:'arXiv 首版',name:'ELMo',by:'Peters 等',access:'method',study:'D.04',
      title:'同一个“苹果”，在两句话里表示不同',change:'把前向和后向语言模型的多层状态组合成特征，交给下游模型。同一个词在“苹果成熟了”和“苹果发布新机”中能得到不同向量。',
      limit:'两条语言模型各有读取方向。组合它们的结果，与每层内部就能同时读左右上下文的 BERT 有区别。',
      refs:[paper('1802.05365')]
    },{
      id:'gpt',date:'2018-06',event:'研究发布',name:'初代 GPT',by:'OpenAI',access:'open',grant:'原项目提供代码和模型',study:'D.10',
      title:'先练续写，再为任务微调',change:'用因果 Transformer 根据前文预测下一个词元，再用带标签的样本更新模型，使它能做分类或判断句子关系。先训练再迁移成为可比较的实验步骤。',
      limit:'2018 年的方法仍需要下游微调。不要把后来 GPT-3 的少样本提示实验倒推给初代 GPT。',
      refs:[openai('language-unsupervised'),repo('openai/finetune-transformer-lm')]
    },{
      id:'bert',date:'2018-10',event:'预印本',name:'BERT',by:'Google',access:'open',grant:'BERT 基础模型 · Apache 2.0',study:'D.07',
      title:'让空格同时利用左边和右边',change:'遮住部分输入，训练编码器借助两侧上下文还原原词。原版还使用下一句预测。分类和抽取任务可以在预训练表示上继续微调。',
      limit:'被预测位置右侧已有文本。若给续写模型也看见未来答案，比较就泄漏了信息。',
      refs:[paper('1810.04805'),repo('google-research/bert'),card('google-bert/bert-base-uncased')]
    },{
      id:'gpt2',date:'2019-02',event:'首次公布',name:'GPT-2',by:'OpenAI',access:'open',grant:'2019 年 11 月公开 1.5B 版本',study:'D.13',
      title:'同一个续写目标，可以接出多种任务',change:'给出不同前缀，观察语言模型能否直接补全问答、翻译或摘要。发布方先公布研究和较小版本，当年 11 月 5 日再发布完整的 15 亿参数模型。',
      limit:'2 月是首次公布时间，11 月才是最大版本的权重发布。换一种前缀，生成质量也可能改变。',
      refs:[openai('better-language-models'),['完整权重公告','https://openai.com/index/gpt-2-1-5b-release/']]
    },{
      id:'t5',date:'2019-10',event:'预印本',name:'T5',by:'Google',access:'open',grant:'T5 Base · Apache 2.0，另提供 C4 资料与代码',study:'D.10',
      title:'把分类、翻译和摘要都写成文本到文本',change:'编码器读任务前缀和输入，解码器写出目标文本。预训练时把缺失片段用特殊标记替换，再让模型按顺序生成这些片段。',
      limit:'统一输入输出的样子，不代表所有任务使用完全相同的训练数据。2019 是预印本年份，期刊版发表于 2020 年。',
      refs:[paper('1910.10683'),card('google-t5/t5-base'),repo('google-research/text-to-text-transfer-transformer')]
    },{
      id:'gpt3',date:'2020-05',event:'预印本',name:'GPT-3',by:'OpenAI',access:'closed',study:'D.14',
      title:'把示例放进提示，推理时权重不变',change:'论文评估了多种规模，最大为 175B。即使不做梯度更新，也可以把几条例子和新问题放进同一段上下文，测试模型能否沿用例子的规则。',
      limit:'能按示例输出，不能证明模型把新规则永久学进了参数。API 公告在同年 6 月，和 5 月的论文是两件事。',
      refs:[paper('2005.14165'),openai('openai-api')]
    },{
      id:'switch',date:'2021-01',event:'预印本',name:'Switch Transformer',by:'Google',access:'open',grant:'以 switch-base-8 检查点为例 · Apache 2.0',study:'D.16',
      title:'一个词元只交给一个前馈专家',change:'在稀疏层里，路由器为每个词元选一位专家。增加专家数可以增加总容量，同时限制每个词元经过的专家计算量。',
      limit:'总参数仍要存放。路由不均还会导致部分专家拥堵。能下载的示例检查点和论文中最大的实验规模要分开看。',
      refs:[paper('2101.03961'),card('google/switch-base-8')]
    },{
      id:'codex',date:'2021-07',event:'预印本',name:'Codex',by:'OpenAI',access:'closed',study:'G.20',
      title:'用程序能否跑过测试来评估生成',change:'在代码上继续训练语言模型。HumanEval 给出函数说明，用测试核验候选程序的行为，允许比较一次生成和多次采样的差别。',
      limit:'有 10 次尝试时至少一次通过，与首个答案通过是两种指标。这里说的是 2021 年的模型，后来的同名编程产品还包含工具和执行环境。',
      refs:[paper('2107.03374'),openai('openai-codex')]
    },{
      id:'gopher',date:'2021-12',event:'预印本',name:'Gopher',by:'DeepMind',access:'closed',study:'E.03',
      title:'哪些任务会随着模型变大而改善？',change:'研究团队在不同规模与多类任务上比较表现。最大版本约 280B 参数，训练约 300B 词元，为下一轮计算预算研究提供了对照。',
      limit:'即使某些知识问答随规模提升，也不能推出固定计算量时应把所有预算都用来增加参数。',
      refs:[paper('2112.11446'),['训练量对照表 1','https://arxiv.org/pdf/2203.15556#page=3']]
    },{
      id:'instructgpt',date:'2022-03',event:'预印本',name:'InstructGPT',by:'OpenAI',access:'closed',study:'E.12',
      title:'请人比较回答，让训练目标贴近指令',change:'先用示范微调，收集人给多个回答的排序，训练奖励模型，再用强化学习调整策略。在论文那组提示的人评中，1.3B 的 InstructGPT 输出比 175B 的 GPT-3 更受偏好。',
      limit:'偏好比较有指定的人群和提示分布。它没有证明小模型在所有任务上都胜过大模型。1 月已有产品说明，这里按 3 月论文定位。',
      refs:[paper('2203.02155'),openai('instruction-following')]
    },{
      id:'chinchilla',date:'2022-03',event:'预印本',name:'Chinchilla',by:'DeepMind',access:'closed',study:'E.03',
      title:'给定训练预算，可以多读一些文本',change:'按论文的计算口径，在与 Gopher 相同的训练预算下，把参数降到 70B，把训练量提高到 1.4T 词元。论文报告在一系列下游评估中优于 Gopher。',
      limit:'约 20 个词元配一个参数是这个例子的比值。数据质量、模型结构和推理成本都会影响实际取舍。',
      refs:[paper('2203.15556'),['论文第 4 节','https://arxiv.org/pdf/2203.15556#page=9']]
    },{
      id:'bloom',date:'2022-11',event:'预印本',name:'BLOOM',by:'BigScience',access:'custom',grant:'BigScience BLOOM RAIL 1.0',study:'E.01',
      title:'多人协作，让多语训练资料可追溯',change:'176B 参数的自回归模型使用 ROOTS 语料。项目记录了 46 种自然语言和 13 种编程语言的数据来源，使参与者可以追问各语言如何进入训练集。',
      limit:'覆盖一种语言不保证该语言上同样好。模型卡列出了带使用限制的许可。月份指论文，不能用来推断最早可下载日期。',
      refs:[paper('2211.05100'),card('bigscience/bloom')]
    },{
      id:'chatgpt',date:'2022-11',event:'产品预览',name:'ChatGPT 初版',by:'OpenAI',access:'closed',study:'E.05',
      title:'把跟随指令扩展到多轮追问和纠错',change:'2022 年 11 月 30 日开放的对话预览基于 GPT-3.5 系列。训练者提供双方对话示范，并比较候选回答。用户可以在上一轮之上补充条件。',
      limit:'ChatGPT 是持续变化的产品名。复查一次对话，需要记录当时版本、消息、可用工具和时间。不能用今天的界面重建首发模型。',
      refs:[openai('chatgpt')]
    },
    {
      id:'llama',date:'2023-02',event:'研究发布',name:'LLaMA 初代',by:'Meta',access:'gated',grant:'初次发布采用非商业研究许可，逐案批准',study:'E.02',
      title:'在较小规模上增加训练量',change:'从 7B 到 65B，团队用公开可获得的数据训练多个规模。研究者开始系统地讨论，如果推理调用很多次，能否用更充分的训练换取较小的部署规模。',
      limit:'训练数据的来源可公开获取，和模型权重可以随意分发是两件事。初代的申请条件也不能套到 Llama 2。',
      refs:[announcement('https://ai.meta.com/blog/large-language-model-llama-meta-ai/'),paper('2302.13971')]
    },{
      id:'chatglm',date:'2023-03',event:'权重发布',name:'ChatGLM-6B',by:'清华大学与智谱',access:'custom',grant:'代码 Apache 2.0，模型另有 Model License',study:'H.03',
      title:'中文对话也可以在本机试验',change:'公开中英双语对话权重和量化推理方法。可以在同一组中文任务上比较量化前后的内存占用与回答变化，观察机器能否装下模型。',
      limit:'README 对代码和权重分别列出条款。运行一次成功，不能证明量化在所有任务上都没有损失。',
      refs:[['清华团队时间记录','https://keg.cs.tsinghua.edu.cn/jietang/publications/WWW23-tutorial-v6.pdf#page=106'],repo('zai-org/ChatGLM-6B')]
    },{
      id:'gpt4',date:'2023-03',event:'模型公布',name:'GPT-4',by:'OpenAI',access:'closed',study:'H.08',
      title:'同一个问题可以同时包含图片和文字',change:'技术报告描述了接受图文输入、生成文字的模型。给出日历截图，再追问哪两场活动冲突，考查的是读取图像与使用约束两步。',
      limit:'首发时图像输入有限开放。技术报告第 2 页明确省略了模型规模等架构细节。流传的参数总数和专家数量不能当成论文事实。',
      refs:[openai('gpt-4-research'),['技术报告第 2 页','https://arxiv.org/pdf/2303.08774#page=2']]
    },{
      id:'llama2',date:'2023-07',event:'权重发布',name:'Llama 2',by:'Meta',access:'custom',grant:'Llama 2 社区许可及可接受使用政策',study:'E.09',
      title:'在同一系列里比较基础模型和聊天版本',change:'发布了预训练版与面向对话的微调版。给两个版本相同的事实，分别观察续写和指令回答。再核对聊天模板，避免把输入格式带来的差别归给模型。',
      limit:'提供商业使用路径仍有条件。模型卡包含额外商业条款，不能把社区许可直接写成 Apache 2.0。',
      refs:[paper('2307.09288'),card('meta-llama/Llama-2-7b-hf')]
    },{
      id:'qwen',date:'2023-08',event:'权重发布',name:'Qwen-7B / Chat',by:'阿里云 · 通义千问',access:'custom',grant:'Qwen-7B-Chat · 通义千问许可协议',study:'G.03',
      title:'让聊天模型按格式提出工具请求',change:'基础版和对话版一起发布。技术报告讨论了在对话中选择工具、构造参数并使用返回结果。回答“请查库存”时可以把查询交给外部程序。',
      limit:'生成一段看起来像工具调用的文本，还没有证明库存真的查过。要核对执行日志。后来的 Qwen3 权重许可也不能回填到这个版本。',
      refs:[repo('QwenLM/Qwen'),paper('2309.16609'),card('Qwen/Qwen-7B-Chat')]
    },{
      id:'mistral',date:'2023-09',event:'权重发布',name:'Mistral 7B',by:'Mistral AI',access:'open',grant:'初版 Mistral 7B · Apache 2.0',study:'D.15',
      title:'让多个查询头共享键和值',change:'分组查询注意力减少需缓存的键值头，滑动窗口限制单层直接读取的历史范围。两者分别改变要存多少和每次看多远。',
      limit:'窗口外的信息可能经过多层间接传来，不能把单层窗口大小直接解释成模型能理解的最长文本。',
      refs:[announcement('https://mistral.ai/news/announcing-mistral-7b/')]
    },{
      id:'gemini',date:'2023-12',event:'系列公布',name:'Gemini 1.0',by:'Google DeepMind',access:'closed',study:'I.05',
      title:'把文本、图片、音频和视频放到同一问题里',change:'发布说明描述了从训练阶段结合多种模态的系列。用一段读书会录像定位发言人，再用字幕核对书名，需要把不同来源的证据联系起来。',
      limit:'系列说明涵盖多个版本和输入模态。不能据此认为首日每个产品入口都能处理全部模态。',
      refs:[announcement('https://blog.google/innovation-and-ai/technology/ai/google-gemini-ai/')]
    },{
      id:'mixtral',date:'2023-12',event:'发布说明',name:'Mixtral 8×7B',by:'Mistral AI',access:'open',grant:'Mixtral 8×7B · Apache 2.0',study:'D.16',parameters:[47,13],
      title:'每层八位专家，为每个词元选两位',change:'前馈层分成八个专家，其余部分有共享参数。按论文摘要的约数，总量约 47B，每个词元使用约 13B。可以直接查看开放权重的稀疏结构。',
      limit:'名称里的 8×7B 不能当成八个互不共享的 7B 模型相加。论文在次年 1 月上载，这里用发布说明的月份。',
      refs:[announcement('https://mistral.ai/news/mixtral-of-experts/'),paper('2401.04088')]
    },{
      id:'olmo',date:'2024-02',event:'预印本',name:'OLMo 7B',by:'Ai2',access:'open',grant:'代码与模型 Apache 2.0，另提供 Dolma 数据资料',study:'E.01',
      title:'让人沿着权重往回查训练过程',change:'模型、训练代码、数据与中间检查点一起构成可研究的材料。下载两个不同训练阶段的检查点，就能在固定题集上研究能力怎样变化。',
      limit:'仍需记录具体版本、训练顺序、随机性与硬件。公开材料使复核成为可能，不保证逐位重现原结果。',
      refs:[paper('2402.00838'),card('allenai/OLMo-7B')]
    },{
      id:'gemini15',date:'2024-02',event:'限定预览',name:'Gemini 1.5 Pro',by:'Google DeepMind',access:'closed',study:'H.05',
      title:'长上下文把问题从装得下推到找得到',change:'初次公告区分 128K 标准窗口和有限开发者预览的 100 万词元窗口。可以把同一条改期通知分别埋在材料开头、中间和结尾，测试回答是否一致。',
      limit:'窗口是输入容量。准确率要另测。关于位置影响的研究早于这个版本，只用于设计实验，不能充当它的实测成绩。',
      refs:[announcement('https://blog.google/innovation-and-ai/products/google-gemini-next-generation-model-february-2024/'),['位置对照实验','https://arxiv.org/abs/2307.03172']]
    },{
      id:'gpt4o',date:'2024-05',event:'模型公布',name:'GPT-4o',by:'OpenAI',access:'closed',study:'I.05',
      title:'语音中的语气也能成为输入',change:'团队描述了跨文字、视觉和音频端到端训练的模型。与先把语音转成文字再回答相比，笑声、停顿或说话方式可以直接进入同一模型。',
      limit:'模型具备某种输入或输出能力，和用户当时能在某个接口中调用它，要分开核实。不要把演示中的延迟当成本机耗时。',
      refs:[openai('hello-gpt-4o')]
    },{
      id:'llama31',date:'2024-07',event:'权重发布',name:'Llama 3.1',by:'Meta',access:'custom',grant:'Llama 3.1 社区许可',study:'H.04',
      title:'大模型也能作为本地可检查的教师',change:'这一代包含 405B 版本，发布方把合成数据和蒸馏列为使用场景。可以保留教师给出的候选答案，检查筛选规则，再拿它们训练较小的学生。',
      limit:'学生学到的是训练信号中的模式。若直接收进错误答案，也会传递教师的错误。可下载不等于普通电脑能完整加载。',
      refs:[announcement('https://ai.meta.com/blog/meta-llama-3-1/'),card('meta-llama/Llama-3.1-405B')]
    },{
      id:'o1',date:'2024-09',event:'研究预览',name:'OpenAI o1-preview',by:'OpenAI',access:'closed',study:'E.17',
      title:'把一部分计算预算放到答题时',change:'发布方展示了两条实验曲线。增加训练阶段的强化学习计算，或让模型在输出前用更多推理计算，都可以改变任务表现。',
      limit:'观察到答题更慢不能直接推出内部算法。若要做自己的对照，需固定题目、判分器和模型版本，另外记录时间和成本。',
      refs:[openai('learning-to-reason-with-llms')]
    },{
      id:'claude35',date:'2024-10',event:'工具测试版',name:'Claude 3.5 Sonnet · 电脑操作',by:'Anthropic',access:'closed',study:'G.08',
      title:'动作之后还要再看屏幕',change:'更新版模型配合电脑操作接口，可以根据屏幕提出点击或输入动作。宿主执行后，下一张截图提供新的观察。用户目标开始需要多轮感知、决策和核验。',
      limit:'10 月指电脑操作测试版。点过保存与预约已生效有区别。增加允许的步骤也会改变成功率。',
      refs:[anthropic('3-5-models-and-computer-use')]
    },{
      id:'v3',date:'2024-12',event:'技术报告',name:'DeepSeek-V3',by:'深度求索',access:'custom',grant:'首版代码 MIT，Base / Chat 权重依模型许可',study:'I.04',parameters:[671,37],
      title:'把专家计算与注意力缓存分开优化',change:'在 DeepSeekMoE 与多头潜在注意力（MLA）的基础上，报告给出 671B 总参数、每词元激活 37B。专家路由改变前馈计算，潜在表示压缩的是注意力状态。',
      limit:'37B 不能用来估全部权重的存储量。这里按 2024 年底的首版记录，不能把后续版本的许可证追溯给首版。',
      refs:[paper('2412.19437'),repo('deepseek-ai/DeepSeek-V3')]
    },
    {
      id:'r1',date:'2025-01',event:'预印本',name:'DeepSeek-R1 / R1-Zero',by:'深度求索',access:'open',grant:'R1 原模型与代码 MIT，蒸馏版另查底座许可',study:'E.17',
      title:'能否直接用可验证的结果训练推理？',change:'R1-Zero 从预训练底座出发，在此前不先做监督微调的条件下运行强化学习。R1 则在强化学习前加入冷启动示例，并使用多阶段训练。两条路线可以对照阅读。',
      limit:'“不先做监督微调”限定在 R1-Zero 的这段流程。不能据此说 R1 没有预训练、没有示例，或所有蒸馏版都走过同一套训练。',
      refs:[paper('2501.12948'),repo('deepseek-ai/DeepSeek-R1')]
    },{
      id:'claude37',date:'2025-02',event:'模型发布',name:'Claude 3.7 Sonnet',by:'Anthropic',access:'closed',study:'G.10',
      title:'同一个模型可以选择快速回答或延长思考',change:'发布说明提供常规与扩展思考模式。开发者可以控制推理预算。对简单摘录和复杂排期分别测一次，能看到预算应该花在什么任务上。',
      limit:'同时发布的 Claude Code 是带工具的编程产品。模型本身的推理预算和外部程序能执行哪些命令要分别记录。',
      refs:[anthropic('claude-3-7-sonnet')]
    },{
      id:'qwen3',date:'2025-04',event:'权重发布',name:'Qwen3',by:'阿里云 · 通义千问',access:'open',grant:'以 Qwen3-235B-A22B 为例 · Apache 2.0',study:'E.19',parameters:[235,22],
      title:'把思考模式的对照带到本地权重',change:'首批系列同时包含稠密和混合专家版本。部分后训练模型能切换思考与非思考模式。以 235B-A22B 为例，每个词元激活约 22B 参数。',
      limit:'测试模式差异时，固定同一个检查点、聊天模板和题目。拿 235B 与另一个尺寸比较，会同时改变多项条件。',
      refs:[announcement('https://qwenlm.github.io/blog/qwen3/'),card('Qwen/Qwen3-235B-A22B')]
    },{
      id:'gpt-oss',date:'2025-08',event:'权重发布',name:'gpt-oss',by:'OpenAI',access:'open',grant:'gpt-oss-20b 与 120b · Apache 2.0',study:'G.03',
      title:'下载推理模型，自己接入工具',change:'8 月 5 日发布的两个权重版本支持调整推理力度和提出工具调用。部署者可以独立控制运行环境、工具实现和判分程序。',
      limit:'模型能够请求搜索，不会自动获得联网能力。可下载的权重也不足以从原始语料逐步重训相同模型。',
      refs:[openai('introducing-gpt-oss')]
    },{
      id:'gpt5',date:'2025-08',event:'产品发布',name:'GPT-5 首发系统',by:'OpenAI',access:'closed',study:'G.10',
      title:'用户点一个入口，背后可以有多条回答路径',change:'8 月 7 日发布时，ChatGPT 中的 GPT-5 系统包含快速回答模型、更深入的推理模型和实时路由。相同界面里，任务复杂度与工具需求可以影响走哪条路径。',
      limit:'首发产品系统、单独的 API 型号和同期发布的 gpt-oss 应分别记录。仅凭产品名称无法还原某次请求使用的计算量。',
      refs:[openai('introducing-gpt-5')]
    },{
      id:'olmo3',date:'2025-11',event:'系列发布',name:'Olmo 3',by:'Ai2',access:'open',grant:'以 Olmo-3-1125-32B 为例 · 代码和模型 Apache 2.0',study:'E.19',
      title:'从预训练底座追到后训练分支',change:'公开材料把底座、指令微调、推理与强化学习的中间阶段串起来。研究者能挑选同一底座上的不同分支，固定测例去定位变化从哪一步开始。',
      limit:'单一阶段前后的表现变化仍可能混有数据与训练量的变化。若要说是哪一个因素导致，需再做消融对照。',
      refs:[announcement('https://allenai.org/blog/olmo3'),card('allenai/Olmo-3-1125-32B')]
    },{
      id:'kimi25',date:'2026-01',event:'模型卡',name:'Kimi K2.5',by:'月之暗面',access:'custom',grant:'模型卡标注 Modified MIT',study:'I.05',
      title:'把视觉证据接入工具决策',change:'模型卡描述在 Kimi-K2-Base 上用混合视觉与文本词元继续预训练。对一张预约表，可以先考能否读出日期，再考能否选对对应的操作。',
      limit:'只检查最后一句回答，会漏掉视觉识别和动作执行中的不同错误。许可名称带有 Modified，应核对修改后的原文。',
      refs:[card('moonshotai/Kimi-K2.5')]
    },{
      id:'qwen35',date:'2026-02',event:'权重发布',name:'Qwen3.5-397B-A17B',by:'阿里云 · 通义千问',access:'open',grant:'这个检查点采用 Apache 2.0',study:'D.18',parameters:[397,17],
      title:'不同层可以选不同的历史读取方式',change:'模型卡给出 15 组重复结构。每组三层 Gated DeltaNet 后接一层门控注意力，各层配合 MoE。可以分别追问历史信息如何保存，以及词元交给哪几位专家。',
      limit:'397B 和 17B 分别描述总体与激活参数的量级。层数配比来自这个版本，不能用它猜其他型号内部怎么排层。',
      refs:[card('Qwen/Qwen3.5-397B-A17B'),['团队发布记录','https://github.com/QwenLM/Qwen3.8']]
    },{
      id:'v4flash',date:'2026-04',event:'预览发布',name:'DeepSeek-V4-Flash',by:'深度求索',access:'open',grant:'V4-Flash 模型卡标注 MIT',study:'H.05',parameters:[284,13],
      title:'百万词元窗口要付出多少读取成本？',change:'V4 预览说明将长上下文与压缩、稀疏注意力一起讨论。Flash 版本约 284B 总参数、13B 激活。沿用同一份长文档，可以分别测首词延迟和证据找回率。',
      limit:'长窗口、激活规模和真实服务价格是三个口径。这里记录 4 月预览版，不能把后续 Pro 服务变动归到 Flash。',
      refs:[announcement('https://www.deepseek.com/en/news/v4-preview/'),card('deepseek-ai/DeepSeek-V4-Flash')]
    },{
      id:'qwen38',date:'2026-08',event:'权重发布',name:'Qwen3.8-27B',by:'阿里云 · 通义千问',access:'open',grant:'27B 版本 · Apache 2.0',study:'G.14',
      title:'把本地模型和托管服务拆开核对',change:'这个稠密视觉语言模型可读取图像和视频。模型卡把权重部署与托管服务的工具和上下文配置分列。拿同一个任务比较两种运行方式时，应先列出宿主额外提供的能力。',
      limit:'模型文件相同也可能因上下文截断或外部工具不同而得到不同结果。下载检查点不包含托管服务的整套配置。',
      refs:[card('Qwen/Qwen3.8-27B'),['团队发布记录','https://github.com/QwenLM/Qwen3.8']]
    },{
      id:'astra',date:'2026-12',event:'产品与模型发布',name:'GPT-6.3 Astra',by:'OpenAI',access:'closed',study:'G.16',
      title:'从单次答题走向长时间迭代',change:'发布说明描述了允许单个请求持续更久的模式。模型可以反复尝试、检查前一步结果，再决定接下来做什么。对长任务要保存过程记录和最终验收结果。',
      limit:'厂商内部评测使用了特定的时间上限。不能和只允许一次回答的结果直接比较，更不能把持续运行时间当成成功交付。',
      refs:[openai('introducing-gpt-6-3-astra')]
    },{
      id:'claude56',date:'2026-12',event:'模型发布',name:'Claude Opus 5.6 / Sonnet 5.6',by:'Anthropic',access:'closed',study:'G.06',
      title:'把看图、制作和检查分成三个验收点',change:'发布说明强调视觉、空间判断与检查工作结果。以复现一张日程图为例，可以独立核对读到的文字、元素的相对位置和交互能否使用。',
      limit:'这是厂商描述与本课的验收建议。两个型号要分别测，单张效果图也不能证明交互已经跑通。',
      refs:[announcement('https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6')]
    }
  ];
  const normalize = text => text.toLowerCase().replace(/[\s.\-‑_]/g,'').replaceAll('×','x');
  const downloadable = e => e.access==='open' || e.access==='custom';
  for (const e of entries) {
    e.era = eras.find(era=>e.date.slice(0,4)<=era.years.slice(-4)).id;
  }
  function find(query,access='',era='') {
    const words = query.trim().split(/\s+/).map(normalize).filter(Boolean);
    if (query.trim() && !words.length) return [];
    return entries.filter(e=>{
      if (era && e.era!==era) return false;
      if (access==='download' ? !downloadable(e) : access && e.access!==access) return false;
      const index = normalize([e.date,e.name,e.by,e.title,e.change,e.grant,labels[e.access],
        downloadable(e)?'开放权重 可取权重':'',e.id==='olmo'||e.id==='olmo3'?'开放训练资料 开源':''].join(' '));
      return words.every(word=>index.includes(word));
    });
  }
  const data = {entries,labels,eras,find};
  if (typeof module!=='undefined' && module.exports) module.exports=data;
  else root.LLMHistory=data;
})(globalThis);
