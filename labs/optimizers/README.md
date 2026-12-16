# 优化器实操：从状态递推到真实 CPU 小 MLP

先读 [0.03 本地环境](../../environment-setup.html)、[B.10](../../momentum-nesterov.html)、[B.11](../../adaptive-optimizers.html)。网页用于手算与可解释轨迹；这里实际运行 PyTorch 自动微分、写入 checkpoint，并启动新进程验证恢复。所有数据为固定生成的合成数据，无网络模型、下载数据、真实凭据或远程训练。

## 固定实验协议

- 参考 Python 3.12、PyTorch 2.9.1；复用仓库 `.venv` 和 `requirements-labs.txt`。脚本强制 CPU、float64、单线程、确定性算法，报告另记实际环境。
- 数据生成器种子 20261029，共193个二维样本。目标 `x0*x1 + .35*x0 > 0`，固定打乱后训练97、验证48、测试48，按原始行 ID 分离，完整数据和划分 SHA-256 入 checkpoint。
- MLP 为 2→12→1，Tanh、Dropout(.1)，共49个参数。每种方法同一初始化族，配对种子11、22、33，采样使用独立generator；同种子在各方法有同一批序和Dropout随机流。
- 每方法两候选：Momentum(.8) 学习率 `.03/.1`；Adam与AdamW `.003/.01`，β=(.9,.99)，ε=1e-8。Momentum/Adam无衰减；AdamW矩阵权重衰减.01，bias不衰减。这比较公开的完整配方，并非隔离“只改算法”效应。候选范围只是一份教学搜索空间。
- 每候选每种子42次更新，batch16，97行的一轮是6批16行加1批1行；尾批保留并按真实样本数平均，因此42步读取582个样本。无梯度累积、无AMP；梯度范数裁剪阈值5。实际loss、步长、裁剪前范数、样本ID均保留。
- warmup更新数 `max(1,total//10)`；第k次更新开始前，若已完成c次且c<warm，则学习率倍率 `(c+1)/warm`，之后cosine衰减到.1。最后一次更新的开始点未必到最终.1。顺序：zero_grad→forward→mean loss→backward→clip→optimizer.step→scheduler.step→zero_grad。
- 用每候选三个种子的**最终验证BCE均值**选参，同分取候选索引较小者；只有全部种子成功的候选可入选。所有候选搜索完成后，对选中配置的三个已训练模型各报告一次测试。测试从不进入搜索选择；脚本重复运行仍属于已公开合成留出，不是盲测。

## 算法版本与主预算补充

三步框架参考固定 PyTorch 2.9.1、CPU float64，θ₀=[1,−1]，η=.1，显式梯度[(1,−2),(.5,1),(−1,.5)]。SGD无动量/衰减；Momentum的μ=.5、dampening=0；AdaGrad累积从0开始，lr_decay=0，ε=1e−8；RMSProp α=.9、centered=False、momentum=0、无偏差修正、ε=1e−8且在根号外；Adam/AdamW β=(.9,.99)，ε=1e−8，m/v从0开始，Adam无衰减、AdamW λ=.2。无AMSGrad，foreach=False。此表与浏览器可调默认值不同；欲逐数对齐，必须先逐项对齐配置，不直接比较两张默认输出。

搜索主预算是每候选/种子的42次有效更新；候选数2、配对种子3是另两项预算。记录 attempted_updates、completed_updates、sample_gradient_reads、samples_read和train_seconds，失败尝试仍计入资源。相同候选数和更新数不保证相同墙钟或运算量。本CPU路径不启用AMP，scheduler只在实际optimizer.step成功后推进；AMP属于扩展，不能把本记录当作跳步实现已验证。

恢复已有验收为第6步完整更新边界→新进程第17步，实际覆盖第7步1样本尾批、第8步新排列及连续cosine学习率变化；检查器比较完整state、逐步批ID、loss和lr，仅排除墙钟时间。复核这些已有证据即可，不因文案更新重复训练。

## 从仓库根目录运行

```sh
.venv/bin/python labs/optimizers/train.py search --output lab-runs/optimizers/search
.venv/bin/python labs/optimizers/train.py verify-resume --output lab-runs/optimizers/resume-check
.venv/bin/python -m unittest discover -s labs/optimizers -p 'test_*.py' -v
```

`search/report.json` 包含18个候选训练记录、3个选择结果、9个测试记录。耗时口径仅训练循环墙钟时间，不含初始化、验证、checkpoint写盘；它不是硬件基准。参数字节与optimizer tensor字节分别报告，不含Python对象、激活、暂存区或进程峰值，不能冒充总内存。失败记录保留错误、完成更新、尝试更新、已完成样本数和所有尝试的样本梯度读取数；训练循环计时包含失败尝试。参数或梯度非有限会中止该候选，不保存它作为成功模型。

手动演练中断（保存于完整更新边界，运行同一路径会覆盖该命名的输出）：

```sh
.venv/bin/python labs/optimizers/train.py train --method adamw --lr .01 --seed 11 --updates 42 --stop 6 --output lab-runs/optimizers/partial.pt
.venv/bin/python labs/optimizers/train.py resume --checkpoint lab-runs/optimizers/partial.pt --output lab-runs/optimizers/resumed.pt
```

只载入自己刚生成的checkpoint。恢复校验使用 `weights_only=True`；检查格式、环境、数据身份。checkpoint保存模型、optimizer全状态与参数组、scheduler、CPU/Python RNG、独立采样RNG、当前排列、游标、epoch、有效步数、读取数、完整配置和逐步日志。当前无AMP，scaler明确为None。没有跨更新累积梯度，因此在更新并清空梯度后保存；不能把此实现用于任意半步中断恢复。

`verify-resume` 对三种方法各做17步连续运行，再重新启动同种子到第6步保存，并用 `subprocess` 启动全新Python进程完成第7–17步。分叉正好覆盖单样本尾批及后续重新洗牌。比较参数、全部optimizer状态、scheduler、RNG、采样状态和逐步loss/批ID；仅墙钟时间不要求相同。通过只证明同环境恢复，不证明跨版本/设备逐位一致。

## 先预测，再运行，再解释

1. 手算梯度 `[(1,-2),(.5,1),(-1,.5)]` 对SGD/Momentum/AdaGrad/RMSProp/Adam/AdamW的状态。测试用历史加权和独立计算参考，不从被测optimizer抄状态做期望。
2. 对 `f(x,y)=.5*((x-1)^2+16*(y+1)^2)` 推导NAG前瞻。测试将显式 `theta,velocity` 映射到PyTorch的 `q=theta+mu*velocity`；不要直接比较不同参数化的同名“参数”。映射仅用于固定η、μ、零初速、无衰减/dampening。
3. AdamW先测零历史＋显式零→纯收缩，再先写入非零历史→零梯度→仍有矩更新，最后None→整个参数状态保持。解释为什么只测第一种会漏错误。
4. 写一页报告：声明哪种配方在本合成任务的验证选择下得到了什么测试结果；并列列出三种子，不只报最好的一个。解释候选范围、裁剪、Dropout和衰减差异；三种子不是广泛性能结论。
5. 故障迁移：若删去sampler状态、optimizer状态或torch RNG，分别预测从哪一步开始差异；可以复制脚本到自己的实验副本，勿把故障结果当原实现失败。

## 原始和官方资料

- [Adam论文](https://arxiv.org/abs/1412.6980)：算法1的矩与偏差修正。
- [AdamW论文](https://arxiv.org/abs/1711.05101)：L2与解耦衰减不是一般等价。
- [PyTorch 2.9 SGD](https://docs.pytorch.org/docs/2.9/generated/torch.optim.SGD.html)：缓冲初始化与Nesterov参数化。
- [PyTorch zero_grad](https://docs.pytorch.org/docs/2.9/generated/torch.optim.Optimizer.zero_grad.html)：None与显式零的行为不同。
- [数值精度](https://docs.pytorch.org/docs/2.9/notes/numerical_accuracy.html)：设备、归约与有限精度边界。

浏览器实验、Python数值测试、完整默认搜索、新进程恢复、浏览器视觉检查应分别记录是否实际运行；文件存在不表示已经通过这些验收。
