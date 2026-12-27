# 从零做两个可以带走的项目

两门课可以任选一门开始。直接打开[个人电台](../../build-recommender.html)或[短课助手](../../build-agent.html)，点“开始第 1 课”。先猜结果，再调实验。每一课补全一个 JavaScript 函数，卡住时展开“参考实现与排错”。

- **运行本课**只替换这一课的函数，其他部分用参考实现。可以单独练习任意一课。实验图表也使用参考实现。
- **验收我的项目**会组合所有编辑器里的代码，按顺序执行全部检查。再点**运行我的代码**，换个输入，看自己的程序会怎样响应。
- 浏览器允许本地存储时会保存草稿与位置。换浏览器、移动文件、清除站点数据前，请先**下载我的代码**。预览模式 `?preview=1` 不读写已有的学习进度。终端编辑和网页编辑互相独立。

## 在空目录跟写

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

把生成的 ZIP 发给读者，解压后打开其中的 `learning-lab/index.html`。包内保留两门课、术语速查、实验、起步文件与参考程序下载。完整课程的延伸阅读和真实模型选修留在仓库内。打包器只读取明确列出的课程文件，不打包浏览器草稿、自己的项目目录、模型缓存或运行日志。
