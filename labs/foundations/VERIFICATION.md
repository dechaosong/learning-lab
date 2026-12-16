# 基础桥接验收记录

2026-10-29，PyTorch 2.9.1 / Python 3.12，CPU float64、单线程。本记录由实际本地运行所得，不代表浏览器视觉验收或泛化效果。

## 内容与交互边界

- B.01：矩阵批量前向与可学习表示、隐藏重排、sigmoid饱和桥接；保留九参数XOR原实验、失败起点和全部题目。
- B.02：共享参数多边累加、VJP、差分步长/折点边界；原三个inline script与HEAD逐字一致，原计算图/分支/手算/差分交互保留。
- B.03：B/T/D轴、框架权重转置、有效token及不等微批归约；保留原广播故障和全部题目。
- B.04：参数叶子与缓冲、真实DataLoader尾批、在线与终点loss、推理重载与完整续训的区别；保留七参数分阶段实验。
- B.06：二阶矩与方差的区别、Xavier/He独立近似、真实hook和更新比；保留原逐层实验和裁剪交互。
- B.07：高维BN/LN、Pre/Post-LN Jacobian、投影与相消；保留原归一化状态和残差两路交互。

所有补充嵌入既有对应正文小节，含图示、可执行实操和独立迁移题量规；不是另加一条概括旁注。先修依赖与正式标题按docs/curriculum-v2/outline.json逐项核对。原全部DOM ID保留，原五章专用JS资产未改。没有新增浏览器控件或改变现有控件语义。

## 实际数值证据

六项Python独立测试通过；五个原Node套件通过（B.01/B.03/B.04/B.06/B.07），包括原数值、故障、DOM和题目检查。B.02无独立旧Node套件，本批核对inline源码不变，并新增对应框架数值检查；浏览器交互仍需主审统一检查。

| 对象 | 实测证据 |
|---|---|
| B.01 | 九参数见证logit[−1,1,1,−1]；标量/Tensor误差0；linear折叠[3,1,1,−1] |
| B.02 | 手写/自动梯度[4,2,3,1]；差分最大差6.684e−11；实际detach漏路径梯度3，修复共享图为7；VJP[5,3] |
| B.03 | 正确加权与全批梯度差8.882e−16；错误等权最大差1.833333；正确loss2.114583，丢标签轴错loss7.059028 |
| B.04 | 七参数首步解析/自动差2.776e−17；120更新/240读取；固定终点train loss0.000615937、公开留出0.000052388；新进程推理预测逐值一致 |
| B.06 | zero/Xavier/He原梯度norm分别0.195782、0.727424、1.601655；同起点阈值.1后norm均≤.1；每层二阶矩恒等式及SGD总位移≤.005通过 |
| B.07 | running mean[1,2.5]、variance[1.5,4.5]；eval不改变状态；残差相消梯度[0,0]；Pre-LN VJP[.911612,2.088388]与Post-LN[−.128008,.128008]不同 |

完整数值及源码哈希：`lab-runs/foundations/report.json`、`summary.json`。诊断产物：`training.csv`、`initialization-diagnostics.csv/.svg`；新进程重载产物：`seven.pt`、`loaded.json`。这些本地输出被gitignore；README提供重建命令。summary是本次紧凑验收索引，suite直接重建完整report、日志、诊断图及checkpoint。

## 限制

六章为公开微型模型/合成数据，不报告真实任务排名。B.04 checkpoint只承诺推理重载；完整连续训练恢复复用已有labs/optimizers与labs/training_diagnostics。无GPU、混合精度、多worker或中途DataLoader恢复承诺。浏览器布局、窄屏图示滚动与离线加载由主审统一验收，不能由本记录代替。

本次实际 CPU 运行的可版本控制记录：[完整数值报告](evidence/report.json)、[紧凑汇总](evidence/summary.json)。源代码身份与环境见报告元数据；这些是固定教学样本证据，不代替浏览器或学习效果验收。
