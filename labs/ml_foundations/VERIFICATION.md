# A.01–A.06 本地验证记录

2026-10-29，主分支起点 `8ff3a71` 的共享工作区，本批未提交。CPU、float64、单线程；Python 3.12.14 / NumPy 2.3.5 / PyTorch 2.9.1，准确环境和源码/data.csv SHA256以 [report.json](evidence/report.json) metadata为准。

实际完成：

```text
.venv/bin/python labs/ml_foundations/run.py --out lab-runs/ml_foundations
→ 正常结束，report/summary及CSV/SVG全部写出。
.venv/bin/python -m unittest discover -s labs/ml_foundations -p 'test_*.py' -v
→ 6 tests，OK，0.227s（工具所在机器的一次记录，不是性能基准）。
node --test tests/data-experiments.test.cjs tests/multivariable-regression.test.cjs \
  tests/logistic-regression.test.cjs tests/softmax-classification.test.cjs \
  tests/classification-metrics.test.cjs
→ 5个既有测试文件通过，0失败；未改旧数值JS。
```

第一次新测试手写的A.03原坐标梯度常数有算术错误，按独立四行残差乘特征重新算出 `[-18.5,-19.75,-8.5]` 后修正测试；运行实现未为迎合错误常数修改。首次CSV导出有重复keyword错误，已修复导出并完整重跑；最终报告对应修复后源码摘要。

| 章节 | 独立核对与实际数值 |
| --- | --- |
| A.01 | 原五点首步 `[.148,2.38]`、MSE5.342368；40步 `[1.2699999975,.7002791379]`、MSE .0022000779；解析 `[1.27,.7]`。新点解析 `[1.2,.9]`、MSE .45；常数设计秩亏、不唯一。 |
| A.02 | 合法μ2、σ√.5；全数据无效μ5；主时间协议测试MSE18.25，无效泄漏46.99795918，不能据误差方向判是否合法。测试标签+1000不改变候选/所选参数。三类清单完整8行、分组无实体交叉。 |
| A.03 | 标准首梯度 `[-1.5,-2.75,-8.5]`；新点[5,−2]各步反变换恒等；100步原/标准半MSE .00549321348 / 2.89478715e−8。单位100故障保留损失增加。 |
| A.04 | 逻辑首步w5/24、b0；极值BCE `[0,1000,1000,0]`。200步可分无L2 w4.93257272，有L2 w1.48211017；前者从100→200仍增长。 |
| A.05 | 原九参数首梯度与手算相等。两行hard CE .1178649617，soft .5178649617，错误广播2.1178649617；两有效位置mean1000.20380298；全忽略null且禁止更新。 |
| A.06 | T4.9131038572；测试NLL .8313338248→.6280913984、Brier .2628988088→.2192166537，AUC均.7382352941；5箱ECE .2013792759→.0842192864。阈值.2导致TP34/FP30/FN0/TN0，错例30条全部保留。分布变化反例T.2388646653，评价NLL2.5877576813→10.4662948211。 |

实际输出已归档：[完整报告](evidence/report.json)、[紧凑汇总](evidence/summary.json)、[两路回归曲线](evidence/regression-curves.csv)、[可分权重曲线](evidence/separable-curves.csv)、[可靠性表](evidence/reliability.csv)、[可靠性图](evidence/reliability.svg)。数字来源相同但测试另用手算、独立恒等式和信息非干扰，不把报告自比较当正确性证据。

六个HTML的旧ID全集和inline脚本与HEAD比对相同，所有本地链接存在、资源哈希与当前资产一致；保存 [源码保留检查](evidence/source-preservation.json)。A.01维持原独立reading结构和样式。新增内容的先修编号/正式标题由outline解析，0.03从chapter-status补出实际文件。

内容边界：A.01/A.03保留既有充分推导，新增解析/向量化桥接；A.02/A.04–A.06补真实Pipeline、API轴与校准实操。无新增浏览器JS控制；新增折叠迁移练习不计作自动掌握判定。浏览器操作与六宽布局交由主审，本记录不替主审声称通过。公开合成数据、短CPU预算不证明未知数据泛化、总体校准或论文基准效果。
