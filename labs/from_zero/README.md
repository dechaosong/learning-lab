# 从空文件开始做三个项目

打开[项目实战](../../index.html#build)，任选[推荐系统](../../build-recommender.html)、[小语言模型](../../model-workshop.html#app)或[学习计划助手](../../build-agent.html)。可以先试成品，换一次请求，再回第一章跟写。三门课各有 9 章主线，代码、数据与进度独立。电台和助手各有 3 章进阶。模型另有 1 章进阶，跟写命令和验收见[模型课说明](../model_workshop/README.md)。

以下先介绍电台和助手的开发流程。也可以从[三个选修拓展](#三个选修拓展)直接开始。

## 从空白文件写出应用

1. [电台第 1 章](../../station-workshop.html#p1)从 `catalog(items)` 开始。调用 `catalog([a,a])` 会暴露重复编号。[助手第 1 章](../../mentor-workshop.html#p1)先插入 `courses()` 样本函数，再写 `directory(items)`，检查 0 和未知时长的区别。
2. “运行参考实验”运行到本章的参考代码。“用我的代码跑”和“验收到第 N 章”只使用你从第一章到现在的代码。实验输入可以改，不会改写项目。编辑前面的函数会清除这章及后续的验收标记，后面的代码仍在。
3. 完成九章后点“验收并打开我的应用”。课程提供页面、运行容器和检查器。你交付的 `main.js` 包含数据、算法和所有业务逻辑。对照毕业任务换数据，运行自动检查。下载的独立网页可单独移动，不依赖课程目录。它包含源代码和初始数据，使用前请核对内容。
4. 草稿和位置依赖浏览器对本地文件的存储支持。移动目录或换浏览器前先下载代码。成品中的试验数据要另行导出 JSON。独立网页还可以主动保存到本浏览器，未结算的点击、编辑框草稿和对话不随数据保存。

### 也可以在终端跟写

使用 Node.js 18 或更新版本，不需要安装包。新建目录，放入一个空白的 `main.js` 和从第一章下载的 `check.cjs`。也可以在完整仓库或解压的分享包根目录运行以下命令。目标目录须尚未创建。

```sh
mkdir -p lab-runs
node labs/from_zero/create-project.cjs station lab-runs/my-station
node labs/from_zero/create-project.cjs mentor lab-runs/my-mentor
```

进入自己选的目录，里面有空白 `main.js`、检查器和 `reference.js`。空文件运行 `node check.cjs 1` 会报告缺少函数。写好第一章再运行，看到 ✓ 后把第二章的函数追加到文件末尾，执行 `node check.cjs 2`。依次写到第 9 章。检查器和导出程序在本机进程中执行代码，只运行自己信任的文件。

```sh
node check.cjs
node check.cjs exam
node check.cjs build
node dist/app.cjs
```

`exam` 先重跑九章再验收新数据。`build` 生成可独立打开的 `dist/index.html` 和可读取 JSON 文件的 `dist/app.cjs`。再次构建时改用 `node check.cjs build dist-v2`，保留旧目录。在当前目录编写 `input.json`，运行 `node dist/app.cjs input.json`。

| 项目 | 可以试的请求 | 对照结果 |
| --- | --- | --- |
| 个人电台 | `{"user":"U2","width":4,"penalty":0.08}` | 展示 E、B、H。默认 U1 为 A、J、G，点 A 后结算，排序训练从 288 行增加到 291 行。 |
| 选课助手 | `{"text":"摄影课，总共28分钟","fault":"once"}` | 第一次读详情超时，第三次工具执行成功。引用 #1 和 #3，交付 J、H，共 26 分钟。 |

电台的 `data` 为 `{items,events}`。把上一次输出的 `data` 和 `receipt` 原样放进同一听众和参数的新请求，再加 `clicked` 数组才能结算。助手的 `data` 是课程数组，追问时用上次交付的 `report.goal` 作为 `previous`。新目录应从新目标开始。不要把两种数据互传。

## 从完成应用到解决第二个问题

[电台进阶](../../station-workshop.html#x1)会增加 `historyAt`、`diversify` 等函数，在两个轮次比较同一批候选的两种排法。[助手进阶](../../mentor-workshop.html#x1)会增加 `prepare`、`record`、`judge` 等函数，把经过确认的计划写入一张模拟表。两门课的进阶入口都叫 `investigate`，输入、输出和检查器各不相同。

网页默认接上九章参考实现，每节只写新增的函数。若已验收主线，编辑器上方可切换到自己的九章代码。切换后保留进阶源码，重新验收。想先看完整算例，直接试[改版评测](../../station-workshop.html#x3)或[计划写入](../../mentor-workshop.html#x3)。页面上方为参考实验，末尾通过毕业检查后才运行你自己的版本。

终端跟写可在刚才的项目目录继续，也可另开新目录。`create-project.cjs` 生成的 `check-extra.cjs` 只测进阶，`extra-reference.js` 包含九章和三章进阶的完整实现。此前创建过项目时，可以从进阶第一章下载检查器到新目录，把九章代码副本命名为 `main.js`。不要覆盖已写的文件。每次把本节的函数追加到同一个文件，再运行相应检查。

```sh
node check-extra.cjs 1
node check-extra.cjs 2
node check-extra.cjs 3
node check-extra.cjs exam
node check-extra.cjs build field
node field/app.cjs
```

打开 `field/index.html`。也可以选下表中的一条请求存成 `input.json`，运行 `node field/app.cjs input.json`。网页下载的 JSON 同时含输入和结果，命令行只需要其中的 `input` 对象。

| 项目 | 请求 | 核对 |
| --- | --- | --- |
| 电台 | `{"at":3,"width":4,"lambda":0.6}` | 11 人可比，2 人改善，4 人持平，5 人变差。U4 的两个正例都进了候选，重排后均落榜 |
| 电台 | `{"at":4,"width":4,"lambda":0.7}` | 432 条历史曝光，12 人可比。B 的目录覆盖率为 0.75。这里另编了 144 条全目录曝光，和主线的个人反馈分开 |
| 助手 | `{"actions":["确认","写后超时","查账"]}` | 1 次写入尝试，1 条记录，判为交付。删去查账时仍有 1 条记录，宿主只能说待核对 |
| 助手 | `{"actions":["确认","写前超时","查账","正常"]}` | 2 次写入尝试，1 条记录。未经查账再次写入会报错 |
| 助手 | `{"request":{"text":"数据课，总共25分钟"}}` | 选课回答交付了无解证明。计划任务正确停止，共 0 条记录 |

助手每次从空表开始模拟。独立网页可主动保存输入和动作，恢复时在本机重演，不会向真实服务提交请求。这里假设读写同一张表且没有并发。电台使用合成的固定点击结果，不能由此推断线上收益。继续学习时可按问题选择[课程与图书](../../workshop-reading.html)。

## 在同一套助手代码中切换模型

网页用语法规则提取主题、时长与偏好，训练一个四分类器决定下一步。第 9 章的语言模型分数来自两次录制。要重新运行真实模型，需完整仓库中 P.03 的 Python 环境和已缓存的 SmolLM2-135M-Instruct。在仓库根目录执行以下命令。省略最后的文件路径可改用课程的参考宿主。

```sh
PYTHON=.venv/bin/python node labs/from_zero/try-policy.cjs '两节数据课，每节25分钟，喜欢图解和实操' lab-runs/my-mentor/dist/app.cjs
PYTHON=.venv/bin/python node labs/from_zero/try-policy.cjs --bits '两节数据课，每节25分钟，喜欢图解和实操' lab-runs/my-mentor/dist/app.cjs
```

每轮将状态转换为英文描述或二进制数字，读取四个候选字母的相对概率，再交给同一个宿主核验。没有网络请求，缺少本地模型会报错。录制时第一种写法完成两次工具调用，第二种第一步便错误地要求澄清，判为失败并以非零状态退出。所有可达状态都已给过示范，不能用这个例子推断开放任务表现。

## 三个选修拓展

每页都可以直接用合成示例。先改一个变量，写下对结果的预测。再做下方两道编程题，点“运行检查”，遇到困难时才打开参考实现。也可下载每道题，运行 `node 文件名.cjs`。拓展草稿和主线代码分开保存。

- [电台点播](../../station-extension.html)沿用主线参考数据。默认 U1 的候选没有 F、L。先把模型看到的简介次序反过来，再打开语言召回。检查相关项在哪一步出现，别把语言分直接解读成点击概率。
- [部署手写模型](../../model-extension.html)沿用默认 80 步模型。先核对全量和缓存推理得到相同的字符和停止位置，再看处理的位置数、内存预算和计时。可直接在课程根目录运行 `node labs/model_workshop/serve.cjs`。详见[模型课运行说明](../model_workshop/README.md)。
- [个人知识库](../../mentor-extension.html)沿用课程标题。[试用助手](../../mentor-workshop.html#app)时保持默认需求，核对计划，点确认、模拟写后超时，再按编号查账。确认成功后展开“带去知识库查笔记”，把两条标题的 JSON 粘贴到[接入学习计划](../../mentor-extension.html#connect)。重新检索，核对当前版本和引文位置。页面不保存笔记。可下载的证据文件会含原文，请只分享合成示例。

完成助手[进阶验收](../../mentor-workshop.html#x3)后，选择“下载完整学习计划助手”，用一个离线网页完成查课、确认、模拟写入和查账。网页使用本次选择的九章代码和三章进阶代码。修改需求会清空上一份演练。选择“下载固定任务演练页”则能保存并重放固定场景。点击“记住偏好”只在本浏览器记住一种学习方式。点击“带入需求”后才应用。用“忘记偏好”删除它。

### 在完整仓库复跑公开权重模型

复用 [E.16 本机环境与模型](../pretrained_adaptation/README.md)，首次准备需联网。下面的命令只读本机权重，使用 CPU，不需 API Key。请为每次训练选一个未使用的输出目录。最后一条命令需要先把知识库默认示例下载的 `mentor-evidence.json` 放在仓库根目录。在该目录没有同名输出时运行。

```sh
.venv/bin/python -B -m labs.from_zero.station-inference --request "What happens to footprints on the Moon?"
.venv/bin/python -B -m labs.pretrained_adaptation.run --output lab-runs/my-llm-review
.venv/bin/python -B -m labs.from_zero.mentor_generate mentor-evidence.json --item 1 > draft.json
```

1. 在电台拓展中，先自行标注相关编号 D，再粘贴第一条命令的 JSON，检查简介排列对语言打分的影响。去掉 `--request` 和句子可复现三条课堂请求的六次推理。
2. 在[微调评测页](../../model-workshop.html#pretrained)导入第二条命令生成的 `report.json`。先用验证损失检查学习率选择，再对 8 道测试题和 6 道保留题逐条核对。固定小题集只适合教学。
3. 在知识库的“实际调用语言模型”中导入 `draft.json`。模型只收到抄写要求和一条引文。网页按当前资料重新核对引用和逐字输出。回复添加了内容就退回原文。改动原文、重新检索，再导入旧草稿，检查错配能否被拦截。

## 需要拆开练习时

直接进入[电台 9 节基础练习](../../build-recommender.html#step1)或[助手 8 节基础练习](../../build-agent.html#step1)。每节补全一个函数。这里沿用 P.01 的 48 条曝光和 P.03 的 12 道题，和上面两个新项目的样本规模与目标不同。

- **运行本课**只替换这一课的函数，其他部分用参考实现。可以单独练习任意一课。实验图表也使用参考实现。
- **验收基础练习**会组合所有编辑器里的代码，按顺序执行全部检查。再点**运行我的代码**，换个输入，看自己的程序会怎样响应。
- 浏览器允许本地存储时会保存草稿与位置。换浏览器、移动文件、清除站点数据前，请先**下载我的代码**。预览模式 `?preview=1` 不读写已有的学习进度。终端编辑和网页编辑互相独立。

### 基础练习的终端版本

如果只学网页课，可跳过此节。使用 Node.js 18 或更新版本，无需安装依赖。下载网页中的“起步文件”并放入空目录即可。完整仓库也可以在根目录执行以下命令，最后一级目录必须还不存在。

```sh
mkdir -p lab-runs
node labs/from_zero/start.cjs radio lab-runs/my-radio
node labs/from_zero/start.cjs agent lab-runs/my-agent
```

新目录里有自己的 `radio.cjs` 或 `agent.cjs`，以及可独立运行的参考文件 `answer.cjs`。网页下载的参考文件名分别为 `radio-answer.cjs`、`agent-answer.cjs`。每个文件都含合成数据、连接各步的代码和公开检查。只运行自己了解的文件。

### 电台的第一条曝光

在电台目录运行以下两条命令。

```sh
node radio.cjs start
node radio.cjs check 1
```

第一条显示节目和三行原始曝光。第二条应提示时刻 27 还不能使用记录。在文件里找到 `samples(rows, now)`，先筛出窗口已结束且已收到的行，再看点击是否落在曝光之后、窗口结束之前或恰好落在结束时。改好重跑，应该看到 48 次曝光、12 次点击。接着写第 2 课，用 `node radio.cjs check 2` 检查。终端会使用你写的前序函数。

写完九课后按下列命令验收。想先看成品，可把文件名换成 `answer.cjs`。

```sh
node radio.cjs check
node radio.cjs Q1
node radio.cjs Q1 dropE
node radio.cjs Q1 leak
node radio.cjs Q3
node radio.cjs play
```

- 历史冻结在时刻 20，训练曝光发生在 22，时刻 30 取成熟样本，评测请求在 40，时刻 50 收齐答案。Q1 的三路候选合并为 6 项，展示 G、E、C。Recall@3 为 1，NDCG@3 约为 0.6934，全目录 AUC 为 0.5。
- `dropE` 删掉 E 后召回率降至 0.5。用 `leak` 把未来反馈写回历史，程序给出 `valid: false` 和 `metric: null`。Q3 在全目录上的 AUC 为 1，但两个正例都没被召回。网页第 8 课还能模拟只看第一位时的点击数，不能据此推断真实线上收益。
- `play` 中输入 C 并回车，再空回车结算。多出 3 次曝光，共 51 行，C 的预测分从 0.2712 变为 0.2808。输入 q 退出。
- 想点选节目，可运行 `node radio.cjs serve` 并打开终端打印的本机地址。只在显式启动时监听本机临时端口。点击后到“本屏曝光记录”核实事件，再返回结算。刷新不重复新增曝光，过期页面的请求会返回 409。所有标签页共用同一次模拟会话。按 Ctrl+C 关闭并清空会话。

项目复用 [P.01](../capstone_recommendation/README.md) 的合成事实。节目向量由人工指定，五个点击率权重实际训练。电台只记录模拟展示与点击，不播放音频。评测使用全目录标签，电台反馈只使用展示过的三项，两份数据分开。

### 助手的第一个动作

在助手目录运行以下命令。

```sh
node agent.cjs start
node agent.cjs check 1
```

第一条展示目标和录制的消息。第二条提示需要取出动作名。在 `choose` 里调用一次给定的函数，检查返回字符串的格式、解析 JSON、确认动作属于菜单，返回 `catalog` 这样的动作名。此时没有工具被执行。完成第 2 至第 8 课后再试下列命令。

```sh
node agent.cjs check
node agent.cjs Q01
node agent.cjs Q01 25
node agent.cjs Q01 30
node agent.cjs Q01 replay
node agent.cjs suite
```

默认用规则选动作。Q01 要求每节不超过 25 分钟，可以选 18 分钟的 A 和 24 分钟的 C。加上总预算 25 分钟时，最短的有效组合也要 28 分钟，结果为 `no_feasible`。预算 30 分钟时应选 D 和 B。总时长变式单独检查。

`suite` 固定为 [P.03](../capstone_assistant/README.md) 的 12 个合成任务。工具从本地应答表中读取，调用编号由本次宿主生成。检查器以原回执、人工核对的目标和字段来源为准。它适用于这批固定任务。更换目录或评分规则后需要重做答案。

| 结果 | 数量 | 复核方式 |
| --- | ---: | --- |
| 交付 | 8 | Q03 首次超时后成功，执行 4 次。Q05 恢复原回执，只执行 3 次。Q11 有证据表明目录里没有符合条件的课程。 |
| 合理拒答 | 2 | Q07 政策冲突，Q08 缺少作出判断需要的时长。 |
| 失败 | 2 | Q10 预算耗尽，Q12 持续超时。遵守停止条件仍未完成任务。 |

`replay` 只取原始 Q01 的四条已录动作文本。若要核对完整录制上下文，请运行 P.03 的原始回放。电台与短课目录彼此独立，助手不会读取电台的分数。

**选修真实推理**需要完整仓库、P.03 的 Python 环境和已缓存的 SmolLM2-135M-Instruct。回到仓库根目录，使用自己的成品或将最后一个文件名换成 `answer.cjs`。

```sh
PYTHON=.venv/bin/python node labs/from_zero/try-model.cjs lab-runs/my-agent/agent.cjs
```

这一步在 CPU 上对 P.03 的固定英文请求做四选一意图判断，再从允许的动作里选首个工具。目标不符就停止，唯一选项由宿主填写。缺少模型文件会报错。这里只测受限选择，不评估开放对话或中文理解。

## 分享离线教程

在完整仓库根目录生成一份新包。已有同名文件时请更换文件名。

```sh
mkdir -p lab-runs
python3 -B tools/package_build_courses.py lab-runs/learning-lab-practice.zip
```

把生成的 ZIP 发给读者，解压后打开其中的 `learning-lab/index.html`。包内保留电台、[小语言模型](../model_workshop/README.md)和学习计划助手三门课、进阶项目、三个选修拓展、术语速查、实验、起步文件、参考程序和阅读指南。外部资料地址在包里显示为可复制的文字。独立挑战、其余章节、预训练模型的 Python 运行环境和权重需另备。打包器只读取明确列出的课程文件，不打包浏览器草稿、自己的项目目录、模型缓存或运行日志。
