# A.07–A.12 本地实现与验证记录

2026-10-29，主分支起点 `8ff3a71` 的共享未提交工作区。仅本批六HTML与新 `labs/ml_generalization`；没有修改冻结的A.01–A.06算法/数据、全局目录或公共资产。

## 实际运行

```text
.venv/bin/python labs/ml_generalization/run.py --out lab-runs/ml_generalization
→ 正常结束；所有六章及故障成员均写入报告。
.venv/bin/python -m unittest discover -s labs/ml_generalization -p 'test_*.py' -v
→ 6 tests，OK，0.302s（单次本机工具记录，不作性能比较）。
node --test tests/generalization-regularization.test.cjs tests/error-analysis.test.cjs \
  tests/decision-trees.test.cjs tests/ensemble-learning.test.cjs \
  tests/clustering.test.cjs tests/pca.test.cjs
→ 6个既有测试文件通过；Node报告68 tests / 0 fail，另有自定义套件内部检查打印。
```

CPU单线程float64，Python3.12.14 / NumPy2.3.5 / PyTorch2.9.1。当前 `run.py` / `trees.py` SHA256与 [完整报告](evidence/report.json) metadata相符。无下载/新增依赖。实际框架桥是PyTorch autograd、one-hot/掩码分裂评分、cdist、SVD，**没有运行scikit-learn估计器**；报告明确 `sklearn_executed=false`。

## 数值证据

| 章节 | 实际结果与独立参考 |
| --- | --- |
| A.07 | 162网格全部200步预算完成，仅54满足预声明驻点阈值1e−5，不能把其余108称已收敛。另18嵌套样本量、6故障、3预算探针。6故障全部失败，整组禁止成功均值；10/200/2000步目标差约.200122/.000944739/1.69576e−7。L1独立首步w=.18；Torch首梯度与逐幂手算对照。 |
| A.08 | 基线20/40错误，三候选20/40、10/40、0/40；全部20基线错例入CSV，四方案逐行预测可追踪。只有T9/T10训练标签修复；V03/V04原/审校冲突始终按同一审校标签评价。3次预算、未来特征拒绝不扣预算、最终测试40条保留。 |
| A.09 | 根x0≤4.5，根评分7/48；完整/两叶/根叶路径α=0,7/96,49/144；训练错0/1/5（分母12），验证错2/0/4（分母8）。Torch所有根候选与手工比例核对；双特征AND全对；严格正增益XOR停根错2/4。 |
| A.10 | 每集成8棵根读取128，单树16。森林深度1 m1/m2评分24/48，深度2 m1/m2评分52/102；不能称同树数同资源。配对bootstrap下Bagging/森林均覆盖15/16，未覆盖null；独立从抽样索引累计OOB计数。Boosting首残差和F0+.3h按定义独立核对。相同树重复平均与单树差0。 |
| A.11 | 原六点SSE19→26/3，中心(5/3,2)/(8,6)；四角坏起点36，六个标准D²起点本次均4。y乘4后六成员保留3个64、3个36，按相同选择规则取36；两尺度共簇关系改变，跨尺度SSE不直接比较。重复点保留空簇，D²分母0明确退化。 |
| A.12 | 首轴比例100/104.01=.9614460148；训练重构逐元素MSE4.01/3=1.3366667；固定验证全维8/8、PCA1维4/8，错误ID保留。NumPy/Torch首轴投影差0，轴翻转重构差0且分类不变；标准化谱相等，全常数总方差0时比例null。 |

## 保留与新增

- A.07属于深化：保留原多项式/L1/L2/偏差方差，增加目标差、嵌套数据量和预算诊断。
- A.08保留原预算与审校流程：增加20条实错的完整分层记录模板和干预追踪，不编造真实用户数据。
- A.09保留完整树与剪枝课：增加多特征联合路径、PyTorch评分桥与XOR搜索反例。
- A.10保留三种真实集成：增加深度/特征预算、配对抽样、工作量和OOB完整分母。
- A.11保留原Lloyd与控件：增加标准K-means++、多起点/尺度对照和编号不变量。
- A.12保留几何与退化边界：增加8×3 SVD和低方差信号的下游分类反例。

六页原DOM ID全集、inline脚本与HEAD保留一致，本地引用有效、资源hash与资产一致，见 [源码保留检查](evidence/source-preservation.json)。没有新增浏览器控制逻辑；新增details迁移反馈不计作自动掌握判定。六页已冻结交主审，浏览器和学习者验收不由本文件代为宣称。

## 可复现附件

[紧凑汇总](evidence/summary.json)、[162配置表](evidence/capacity-grid.csv)、[学习曲线](evidence/learning-curves.csv)、[20条错误](evidence/errors-20.csv)、[审校证据](evidence/audit-evidence.json)、[集成成本](evidence/ensemble-costs.csv)。完整报告包含未收敛配置、拒绝更新、全部初始化成员、未覆盖OOB以及PCA错误，不只保存成功指标。

限制：合成数据和公开验证不证明总体泛化；A.07固定seed分布不是总体置信区间；A.09 NumPy树与PyTorch基础评分不是完整sklearn估计器复刻；A.10 elapsed记录共享负载与不同工作，不能据此作速度排名；A.12是刻意构造的目标冲突反例，不代表PCA通常无效。GPU未使用，也非课程基础前置。
