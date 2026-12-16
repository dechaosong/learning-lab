# 优化器契约核对记录

本记录仅索引已执行证据；新增说明没有改变数值核心、训练脚本或现有检查。

- 三步版本：见README“算法版本与主预算补充”；检查见test_optimizers.py的闭式历史和测试。
- 主预算与计数：train.py已分别保存attempts、step、attempted_reads、reads和墙钟耗时；真实默认搜索18/18成功，每条42更新、582样本读取。
- 完整恢复：已有resume-check/verification.json中三方法均通过第6→17步新进程全状态对齐；第7步尾批、第8步重新洗牌，schedule随有效更新变化。
- 独立状态/梯度/恢复测试：此前8项Python测试通过；本次无数值源码变化，复用原证据，不重复执行。
- 环境：Python3.12.14、PyTorch2.9.1、CPU float64、单线程。

本地机器结果位于`lab-runs/optimizers/`（不纳入版本控制）；可按README命令重建。此记录不是浏览器视觉验收，也不代表跨设备复现。

可版本控制的实际报告与 SHA256 见 [evidence/](evidence/README.md)；原始 JSON 已原样归档，不需要访问原机器的缓存才能检查数值。
