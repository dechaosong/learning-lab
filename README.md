# Learning Lab · 学习实验室

用中文讲解、逐步推导、图解、交互实验和真实代码，学习深度学习、LLM、训练与推理架构，以及 Agent 的执行与评估。

**完整课程共155个单元，其中104个为原有单元，45个为新增单元，6个为篇内论文小课。** 每章说明先修、学习目标、理论与实现的对应关系、实验假设、失败例、练习和延伸阅读。实现与本地验收范围见 [最新进度](PROGRESS.md) 和 [逐章证据](docs/curriculum-v2/implementation-status.json)；两类读者试学、GPU和真实服务扩展仍单列，不由自动测试代替。

网站是 HTML / CSS / 原生 JavaScript，可离线阅读，不需要前端构建、在线模型或 API Key。**代码实操以普通电脑 / Mac CPU 为主，GPU 可选。** 浏览器中的实时计算、教学模拟和已保存的真实模型记录分别标注；Python实操在独立项目环境运行，不把展示记录称作浏览器模型推理。

第一次学 LLM，可以从[首页的 28 步核心路线](index.html#llmStart)开始，也可以对照[每一步的操作、预期结果和下一课的问题](docs/curriculum-v2/llm-core-first-walk-2026-12-03.md)。概率分母、点积与梯度在用到时都有算例。

2026-12-16 完成五批系统升级与通用化拓展，课程扩充至 **155 个单元**：首页整合 5 条学习路线（LLM 零基础、ML + 推荐回顾、LLM4Rec、Agent 工程、LLM 系统架构），全站新增 12 组可步进交互机制动画，增补 6 篇 2025–2026 前沿章节（[C.12 工业推荐扩展](industrial-rec-scaling.html)、[D.18 现代序列架构](modern-sequence-architectures.html)、[E.19 后训练前沿](post-training-frontiers.html)、[F.11 端到端生成式推荐](end-to-end-generative-rec.html)、[G.18 上下文工程与协议栈](context-engineering-protocols.html)、[I.13 现代推理与 RL 系统](modern-serving-systems.html)）及 3 篇通用推荐机制与排障章节（[C.13 HNSW 与 VQ 召回](ann-vq-retrieval.html)、[C.14 时机与内容联合决策](timing-budget-decisions.html)、[C.15 在线流式训练与实验故障侦探](online-experiment-diagnostics.html)），并在 C.01/C.02/C.12/P.01/G.14/H.06 深化了通用可复算实验。

2026-12-03 逐章复核了当时的全部 146 个单元。可按课程查到具体算例、图解和修正，或从广播错配、候选覆盖、合法路径概率与服务回放几处开始复学。[逐章复核与学习入口](docs/curriculum-v2/chapter-review-2026-12-03.md)

2026-10-30 已完成六类修复与两处教学深化，验证及保留的失败见[当次复审报告](docs/curriculum-v2/review-2026-10-30.md)。随后已完成[I.04参数账本修复与复查](docs/curriculum-v2/i04-ledger-review-2026-10-30.md)：保留无bias实际结构，旧实验原样保存，新账本与浏览器验收一致。

教学衔接后续已补充：A.12/M.10分层先修、F.05的GRU状态形状与B.14诊断入口，见[补充与验证报告](docs/curriculum-v2/teaching-followup-2026-10-30.md)。

本轮进一步修正文案范围、明确B.02标量与VJP先修，并为H.05–H.07增加新冻结数据上的两项基线与三种编码对照。低成绩、汇总失败和无模型恢复均保留，详见[教学修正与编码对照](docs/curriculum-v2/teaching-encoding-2026-10-30.md)。真实读者试学仍未完成。

2026-10-31 新增 [D.P2 MoE论文精读](moe-paper.html)：以2017稀疏门控论文为主，串联Switch、Mixtral和DeepSeekMoE/V3；同步深化D.16路由、E.03预算、I.03架构、I.04通信和I.09并行。新交互是确定性算术，保留全部旧实验；真实读者试学仍未完成。

2026-10-31 后续补齐 [NLP发展脉络](llm-introduction.html#nl-history)，并深化ELMo/ULMFiT/BERT/T5、Seq2Seq/加性Attention，以及ICL、推理预算、特征叠加、检索训练、核状态与数据配比。12页增加21幅原创图解，关键交互可以改变路径、状态和读出；早期NNLM只作概述。详见[内容与图解审阅](docs/curriculum-v2/nlp-lineage-2026-10-31.md)。

2026-12-02 新增 [D.17 掩码扩散语言模型](diffusion-language-models.html) 与 [H.09 多模态生成](multimodal-generation.html)，并更新在策略蒸馏、GRPO、门控递推与推理预算的相关原理。[本轮增补与复学入口](docs/curriculum-v2/generative-frontiers-2026-12-02.md)。

2026-12-02 复核了 143 个原有单元，修订 23 课并加入 [精确推测解码选读](speculative-decoding.html)。分组交叉验证、注意力、MoE、DPO 与 Agent 评估等修改按课程集中在 [复核报告](docs/curriculum-v2/review-2026-12-02.md)。

2026-10-31 再逐课复核143课，126课各补1幅原创解释图；已有充分图解的17课保留并说明理由。新增图覆盖矩阵、梯度、组件关系、数据与状态通路，支持局部横滚和大图。详见[逐课图解报告](docs/curriculum-v2/course-figures-2026-10-31.md)。

随后逐课对照图解、正文和实现，修正32课中的计算依赖、组件职责、监督边界和交互显示问题，见[图解与交互语义复核](docs/curriculum-v2/visual-semantics-review-2026-10-31.md)。

## 开始学习

从仓库根目录启动本地服务：

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

打开 **http://127.0.0.1:8765/index.html**，停止时按 `Ctrl+C`。

建议先读 [0.01任务地图](ai-task-map.html) → [0.02学习指南与先修自测](learning-guide.html) → [0.03实验环境](environment-setup.html)。自测不锁课；有深度学习基础的读者可按薄弱点回补数学和基础章。

首页可搜索、选择路线。阅读和练习记录只保存在当前浏览器本地；切换浏览器或服务地址后记录可能不同。验收时在章节URL加 `?preview=1`，不写学习记录。各页保留相对资源和普通脚本，HTTP和 `file://` 的已检验范围见浏览器报告。

## 课程结构

| 篇 | 内容 | 单元数 |
| --- | --- | ---: |
| 0 | 导学、学习方法与实验环境 | 3 |
| A | 机器学习：数据、模型、评价与泛化 | 12 |
| B | 深度学习：反传、优化器、网络与诊断 | 14 |
| C | 推荐系统：反馈、召回、排序、时机决策与在线排障 | 15 |
| D | LLM原理、Transformer与现代序列架构 | 20 |
| E | 预训练、SFT、LoRA、对齐、后训练前沿与优化器 | 20 |
| H | 推理机制、评估、可靠性与多模态 | 10 |
| I | LLM架构、训练系统与现代推理服务 | 14 |
| F | LLM4Rec、端到端生成式推荐与真实模型实验 | 11 |
| G | LLM应用、Agent、harness、上下文工程与协议 | 19 |
| M | 数学工具箱 | 14 |
| P | 三个综合项目 | 3 |
| **合计** | **含 Transformer、MoE、LoRA、推测解码、FlashAttention、ReAct 六个篇内论文插页** | **155** |

页面入口由 [chapter-status.json](chapter-status.json) 管理；开放状态和本轮升级验收状态是两个字段体系。完整先修、小节、实操、论文及保留/深化/新增标记见 [逐章设计](docs/curriculum-v2/chapter-designs.md)。

- **深度学习**：从 [B.01小网络](neural-networks.html) 和 [B.02反传](backpropagation.html) 到训练循环，再读 [优化器总览](optimizers-learning-rate.html)、[Momentum/Nesterov](momentum-nesterov.html)、[自适应优化器](adaptive-optimizers.html)。[EMA](exponential-moving-average.html) 和 [数值稳定](numerical-stability.html) 随用随查；后续接CNN、RNN和训练诊断。
- **LLM**：首页提供24个核心章节入口，按页底导航共28步、27个不同单元，含 Transformer、PyTorch Decoder、LoRA 三处插读。H.06 分基础和扩展两次学习。完成后可按兴趣选读 [掩码扩散语言模型](diffusion-language-models.html)、[图像生成通路](multimodal-generation.html)、[精确推测解码](speculative-decoding.html)、[真实预训练底座适配](pretrained-adaptation.html)、[生成式RLVR](generative-rlvr.html) 与 [LLM优化器配方](llm-optimizer-recipes.html)。论文结果与课程的小模型结果分开。
- **架构与系统**：先看 [I.01总图](llm-architecture-overview.html)，再读模型配置、架构演进、MoE、多模态、单机训练、DDP、分片、混合并行和服务生命周期；以 [I.12综合方案](architecture-capstone.html) 串联。图中张量、状态和数据流分别解释，CPU计时不代替GPU性能。
- **Agent**：从 [G.01应用](llm-application.html) 的输入输出契约，经RAG、工具、状态和评价，进入 [模型适配](model-adapters.html)、[harness](agent-harness.html)、[持久恢复](durable-agent-execution.html)、权限、trace、MCP/A2A、长期任务和 [Jev类型化决策](typed-agent-decisions.html)。真实模型、规则fixture与录制重放各自计分。
- **推荐与LLM4Rec**：先完成 C 篇全链路（涵盖行为反馈、协议、双塔与 [C.13 HNSW/VQ](ann-vq-retrieval.html)、排序与 [C.12 工业扩展](industrial-rec-scaling.html)、[C.14 时机与 Bellman 规划](timing-budget-decisions.html) 及 [C.15 在线实验故障侦探](online-experiment-diagnostics.html)），再走 F 篇语义/行为、重排、生成式检索与 [F.11 端到端生成式推荐](end-to-end-generative-rec.html)；[F.09真实文本表示](text-recommendation-lab.html) 与 [F.10真实LLM重排](llm-reranking-lab.html) 保留热门基线更强、无效输出及位置偏差等失败结果。

综合交付：[P.01推荐链路](small-recommender-project.html)、[P.02小语言模型](tiny-language-model-project.html)、[P.03推荐助手](recommender-assistant-project.html)。各项目都有完整输入身份、独立评价和持久恢复边界，不以“程序运行了”代替任务正确。

## 普通电脑上的真实实操

网页无需安装以下依赖。准备代码环境时，先按 [0.03](environment-setup.html) 核对平台说明；Mac参考环境为 Python 3.12：

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-labs.txt
.venv/bin/python labs/environment/check.py --output lab-runs/environment.json
```

基础依赖固定 NumPy 2.3.5、PyTorch 2.9.1。真实预训练模型章节另用 `requirements-labs-pretrained.txt`；`requirements-labs-macos.lock` 和 `requirements-labs-pretrained-macos.lock` 记录本次macOS arm64参考环境，不保证其他平台逐位一致。首次依赖/模型/公开数据下载需要联网；缓存完成后的核心运算在本地，具体命令、资源和未验证扩展见每个 `labs/<topic>/README.md`。

| 实操入口 | 交付重点 |
| --- | --- |
| [优化器](labs/optimizers/README.md) / [训练诊断](labs/training_diagnostics/README.md) | 梯度、状态、同预算比较和完整恢复 |
| [Transformer](labs/transformer/README.md) / [注意力基础](labs/attention_foundations/README.md) | 前向/梯度独立对照、mask、张量轴和真实训练 |
| [底座适配](labs/pretrained_adaptation/README.md) / [LLM优化器](labs/llm_optimizers/README.md) | 固定公开revision、验证选择、完整测试分母与失败记录 |
| [训练系统](labs/training_systems/README.md) / [并行系统](labs/parallel_systems/README.md) | CPU进程、状态字节、分片/通信与框架对照 |
| [Agent harness](labs/agent_harness/README.md) / [真实推荐助手](labs/capstone_assistant/README.md) | 执行证据、未知提交状态、同键恢复和独立任务判卷 |
| [真实文本推荐与重排](labs/text_recommendation/README.md) | 编码器身份、时间切分、冷启动、合法性与效果分开 |
| [可搬移小语言模型项目](labs/language_model_project/README.md) | 训练工件、新目录加载、新进程恢复与失败诊断 |

下载量和耗时以各报告中的模型、数据、设备和协议为准。小数据演示不推断生产规模收益；没有执行的GPU、真实API、开放任务与线上用户实验均明确标注。

## 维护与验证

参考运行环境：Node.js 24.19.0、Python 3.12.14。Node测试使用内建模块；浏览器验收另需本地Playwright/Chromium及上面的HTTP服务。

```sh
node --test tests/*.test.cjs
.venv/bin/python tools/build_catalog.py
.venv/bin/python tools/check_course_sources.py
# 在已有Playwright/Chromium的验收环境执行
node tools/check_course_browser.cjs --all --output lab-runs/browser-check
```

目录生成器读取历史基线、完整结构化大纲和开放状态，更新 `assets/curriculum.js` 及HTML中已有的资源哈希引用；不自动标记课程通过。各Python实操的独立校验命令在对应README中。浏览器脚本检查六档宽度、折叠/展开、导航、离线资源、测验接线和适用的定向交互；它不独立证明公式、读者理解或模型能力。

`assets/tiny-pretrained.js` 是原教学模型的固定输入，常规整合不要重建；仅修改其训练配方或核心实现时才按 [实现约定](IMPLEMENTATION.md) 重建并复核相关测试。历史 `linear-regression-lab-v1.html` 与预览图保留，不计入155单元。

| 文档 | 用途 |
| --- | --- |
| [完整设计](docs/curriculum-v2/README.md) / [三个样板](docs/curriculum-v2/sample-specs.md) | 范围、先修、实验协议和质量要求 |
| [逐章实施状态](docs/curriculum-v2/implementation-status.json) / [进度](PROGRESS.md) | 当前证据、验收边界和历史批次 |
| [实现约定](IMPLEMENTATION.md) | 数学与状态契约、页面布局、验证方式 |
| [原课程总纲](CURRICULUM_PLAN.md) / [原LLM设计](LLM_CURRICULUM.md) | 保留的历史编号与基线；扩展以完整设计为准 |

## 数据与参考资料

青禾书店、合成反馈及多数小模型任务为原创教学数据。公开文档、模型和MovieLens实操另有来源版本、许可和使用边界；MovieLens原数据留在本机缓存，不随课程再分发。每章提供已核对的论文或官方教程链接，课程结果不冒充论文复现成绩。

源码和必要的便携证据位于 `labs/` 与 `docs/curriculum-v2/evidence/`。环境、模型权重、数据下载缓存和可重建运行产物留在忽略的 `.venv/`、`.cache/`、`lab-runs/`；不保存密钥或认证信息。学习者的本地学习记录不会上传。
