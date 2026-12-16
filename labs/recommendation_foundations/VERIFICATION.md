# C.01–C.06 实施与验证记录

2026-10-29，`main@8ff3a71`共享未提交工作区。本批仅修改对应六HTML并新增 `labs/recommendation_foundations`；旧六章JS/控件/题目未改。E.18只读审查问题已单独回报主审，未改其文件。

## 实际执行

```text
.venv/bin/python labs/recommendation_foundations/run.py --out lab-runs/recommendation_foundations
→ 六章报告正常结束；18个共享MF成员全部100步，无失败成员丢弃。
.venv/bin/python -m unittest discover -s labs/recommendation_foundations -p 'test_*.py' -v
→ 6 tests，OK，0.106s（本机单次记录，不是性能基准）。
node --test tests/recommendation-feedback.test.cjs tests/recommendation-evaluation.test.cjs \
  tests/recommendation-baselines.test.cjs tests/collaborative-filtering.test.cjs \
  tests/matrix-factorization.test.cjs tests/recommendation-objectives.test.cjs
→ 6文件通过；Node统计28 tests / 0 fail，另有各自定义套件内部检查打印。
```

实际Python3.12.14 / NumPy2.3.5 / PyTorch2.9.1，CPU单线程float64，无下载、外部服务、GPU或新依赖。PyTorch在稀疏×稀疏乘法时打印CSR beta提示，此路径计算通过，提示未当失败吞掉。最初一次CSV导出重复keyword错误已修复并完整重跑；最终报告包含全部输出，不能把首次尝试视作成功。

## 数值与失败证据

| 章节 | 实际核对 |
| --- | --- |
| C.01 | 原干净快照复现2正/4成熟；到26且可信watermark21时仅2成熟、1正、4等待。LATE发生23/到达32，E4在错误W26路径被标0，在正确等待路径为null，最终40变1并追溯LATE。冲突E1及相关反馈整组隔离，相同E2重复去重1次，BAD错关联拒绝。 |
| C.02 | 固定测试总3查询、可计分2、零正例1。全目录宏Recall .25，采样池1；两者不是可比较的模型改进。漏D仅留E：候选内NDCG1，完整任务Recall .5、NDCG .2754115524；time29/knownAt35不进入截止30训练。 |
| C.03 | u1画像[1,.5,0]，内容F/E/B，E余弦1/√2.5；新用户与零向量画像分别标明回退原因。Z候选余弦未定义，未来X不进入目录；近期窗口不改变全段画像/seen。无额外质量标签，不编造“更准”成绩。 |
| C.04 | UserCF(C)=.6202041029；ItemCF(D)=.4494897428。错误先按历史裁图给C变1。UserCF(E)为有邻域0支持，ItemCF(E)无邻居null；冷用户无定义。Torch COO共同次数逐元素与独立整数参考一致。 |
| C.05 | 原3评分首目标2.05625；所有P/Q解析梯度与autograd一致，P梯度[−.9,−67/60]及[−29/120,−29/60]。100步正确mask训练RMSE1.8540496→.2680696，留出.5→1.9403952；全零保持不动；漏mask轨迹完整保留，偶然更低留出不能洗成合法评分任务。 |
| C.06 | 18个预声明成员，均100有效更新/100正例/200未知读取；每sampler/seed的三目标初值与采样SHA相同。每抽概率归一，无放回2项均来自未知池。均匀83/100步、热门93/100步含后来可见正例，未用留出改池。均匀seed33 BPR Recall@2=1、listwise=.75，全部其他成员也保留。 |

固定CPU/float64、指数增益与零正例约定不是可静默改变的开关；若改成未实现的协议，入口拒绝。独立测试额外核对3步/每步1未知的采样配置确实产生3行，而不是只更新报告文字。原C.06热门不加平滑，新共享MF的热门count+1明确分开。

## 内容变化与边界

C.01保留日志机制，补事件文件、可见时刻与可信watermark；C.02深化完整任务分母并回链F.02；C.03保留三基线并补可配置同协议报告；C.04保留邻域课并补稀疏计算与错误裁图；C.05深化真实Tensor/掩码/留出失败；C.06深化共享MF与条件采样账本，原五独立logit工作台仍在。

六页旧ID、inline脚本与HEAD保留一致，本地引用有效、公共资产hash与当前文件一致，见 [源码保留检查](evidence/source-preservation.json)。先修正式标题按outline解析，M.12概念层保留附注，普通集合/比例按文字先修展示。原始协议/快照链接置于details，未用JSON代替主叙事。HTML已冻结交主审，浏览器与学习者验收未在本记录冒称通过。

## 版本控制内的实际报告

[完整报告](evidence/report.json)、[紧凑汇总](evidence/summary.json)、[曝光样本](evidence/exposure-samples.csv)、[逐查询指标](evidence/query-metrics.csv)、[MF三路曲线](evidence/mf-curves.csv)、[18目标成员](evidence/objective-results.csv)。源码、事件、fixtures和协议SHA256在metadata，当前文件与其一致。

限制：仅公开合成快照；可信watermark是外部数据完整性假设，本代码不会证明上游日志已完整。稀疏5×5结果仍密集展示，不承诺生产性能。C.03没有人为添加质量标签。显式留出只有1评分，共享MF固定留出只有4用户；不支持总体泛化、在线因果效果或方法普适排名。假负诊断单位为更新步，不是独立事件率；没有重要性校正、sampled-softmax修正或ALS复现。
