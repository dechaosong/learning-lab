# Learning Lab · 学习实验室

一套可以离线学习的中文交互教程，共 157 个单元。动手调一条直线、给读者推荐下一本书，再看语言模型怎样逐词生成答案。

## 开始学习

在 GitHub 选择 **Code → Download ZIP**，解压后用浏览器打开 [index.html](index.html)。首页会根据你已有的基础推荐起点。拿不准时，可以先做 [8 道先修自测](learning-guide.html#selftest)。

| 学习路线 | 你会解决的问题 |
| --- | --- |
| [机器学习与推荐](index.html#mlStart) | 模型怎样从预测误差中学习，最后排出一张推荐榜？ |
| [LLM 入门](index.html#llmStart) | 给定一句话的开头，下一个词的概率怎么算？ |
| [LLM4Rec](index.html#llmrecStart) | 语言模型怎样用简介找新书、给候选重排，或直接生成书号？ |
| [Agent 工程](index.html#agentStart) | 助手说已经预留两本书，怎样查证？ |
| [LLM 系统架构](index.html#systemsStart) | 一次请求要做多少计算、占多少内存？ |

从一次曝光到推荐效果评估，可以用同一家书店的例子做 [6 个实验](bookstore.html)。[26 篇论文选读](papers.html)按问题组织，配有原文、练习和适用条件。

## 从一个问题开始

| 想弄清的问题 | 动手试一试 |
| --- | --- |
| VQ recall 为什么会漏掉精确打分第一名？ | [把粗选预算从 4 改到 6](ann-vq-retrieval.html#vq-merge) |
| 生成式推荐（GR）预测的是动作、物品还是列表？ | [算一条被贪心搜索丢掉的书号路径](llm-recommendation-map.html#gr) |
| OneRec 的线上对照用了缓存吗？ | [对读快手两份技术报告的主表与附录](end-to-end-generative-rec.html#online-evidence) |
| Scaling Up 增加了多少计算？ | [从特征张量算到 RankMixer 的前馈层](industrial-rec-scaling.html#scaling-up) |
| 同一对模型换个 benchmark，谁会领先？ | [枚举六本书的候选组合](recommendation-benchmark.html) |
| Yann LeCun 提出的 JEPA 要预测什么？ | [改变小车的编码，观察零损失和表示坍塌](jepa.html) |

## 在本地运行

想在同一地址保存学习进度，可以在仓库根目录运行 `python3 -m http.server 8765 --bind 127.0.0.1`，再打开 `http://127.0.0.1:8765/`。进度保存在当前浏览器中。

想用 Python 训练小模型，可以在仓库根目录执行以下命令，先在 CPU 上跑一次梯度更新。示例适用于 macOS 和 Linux，其他平台见 [0.03 环境说明](environment-setup.html)。

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-labs.txt
.venv/bin/python labs/environment/check.py
```

[各实验的代码与数据说明](labs/) · [实现约定](IMPLEMENTATION.md) · [更新与验证记录](PROGRESS.md)
