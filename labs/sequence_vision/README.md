# CNN与循环网络：真实CPU合成任务

先完成 [0.03 环境](../../environment-setup.html)、[B.12 CNN](../../convolutional-networks.html)、[B.13 RNN](../../recurrent-networks.html)。沿用仓库 `.venv`，参考Python3.12/PyTorch2.9.1；不安装新依赖、不下载数据。CPU、float64、单线程。

```sh
.venv/bin/python labs/sequence_vision/run.py vision --output lab-runs/sequence_vision/vision
.venv/bin/python labs/sequence_vision/run.py memory --output lab-runs/sequence_vision/memory
.venv/bin/python -m unittest discover -s labs/sequence_vision -p 'test_*.py' -v
```

两任务各2种结构×2个学习率(.003/.01)×3种子(11/22/33)=12次训练。每次60更新、batch16、Adam β=(.9,.99)、梯度裁剪5、不使用Dropout/AMP。样本顺序使用独立采样generator，同任务/种子在不同结构之间配对；不同架构不存在逐参数相同初始化。按三个种子的最终验证CE均值选一个学习率，同分取索引小者，全部搜索完成后才报告选中配置的测试。失败不会从候选记录中消失，任何种子失败的候选不得入选。

## 图像任务

固定生成种子20261030，160个8×8单通道图，垂直/水平整线叠加标准差.15噪声。线位置只取2–5，按固定置乱分96训练、32验证、32测试；这不是真实视觉分布。CNN为Conv(1→4,3,p1)→ReLU→Conv(4→4,3,p1)→ReLU→全局均值→Linear(4→2)，198参数。MLP为Flatten→Linear(64→16)→Tanh→Linear(16→2)，1074参数；相同更新预算不等于相同计算或参数预算。

报告原测试图及零填充右移1像素后的结果。线位置范围保证该平移未把整条目标线裁掉，但噪声与边界改变；不要将它推广为任意平移不变性。错误记录保留最多8个ID、标签、预测与实际输入矩阵，错误总数可由accuracy与count还原；不是只筛选成功例。看错例时判断是方向混淆、位置敏感还是有限训练预算不足。

## 首位记忆任务

180条序列，长度4/8/16各60条，每长度固定36训练、12验证、12测试。输入2维：第一维±1，目标是第一项正负，其余为干扰位；第二维仅首位为1，显式标出记忆位置。padding为0，不进入真实length。RNN/LSTM均hidden_size8、单层、单向，接Linear(8→2)。参数分别114和402（PyTorch每门有输入/隐藏两组bias）；报告记录实际shape与count。

每次forward用packed sequence且不传hx，因此独立样本从零状态开始；按真实末端h分类。测试证明修改padding不影响预测、独立forward不残留上批状态；训练没有跨batch状态传递，也没有截断BPTT。报告各长度准确率、错误序列和 `|∂(logit1−logit0)/∂x_first|` 均值。这是当前模型的输入敏感度，不是完整梯度历史、信息量或记忆能力的充分证明。

## 结果与复核

每个目录的 `report.json` 记录环境、数据SHA-256、全部配置、每步loss/裁剪前范数/批ID、训练耗时、验证选择及最终测试。耗时仅训练循环，不含初始化或验证，不是性能基准。图像与序列不能按相同步数宣称工作量相同，后者额外记录有效序列token数。

`.pt` 文件是**模型权重导出**（附结构/数据身份），没有optimizer/RNG/sampler恢复协议，不冒充完整训练checkpoint；完整恢复在优化器实操中学习。

独立作业：先手算默认卷积输出，再对照Conv2d；改输入到边缘说明平移命题失效的条件。对RNN先算四步局部导数乘积，再检查autograd；解释最后padding状态与真实末端状态之差。最终报告必须保留三个种子、参数规模与失败项。无论某一结构在这份合成任务上更好或更差，都不是对所有视觉/长序列任务的排名。
