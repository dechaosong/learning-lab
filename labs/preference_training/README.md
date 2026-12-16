# 神经奖励模型、真实 DPO 与内存账本回访

普通电脑 / Mac 的 CPU 是主路径，不需要 GPU 或外部模型 API。E.09/E.10 原网页的线性RM与12参数策略交互保留；本目录另提供真实 PyTorch 神经RM和固定预训练模型DPO。E.14只读引用已有I.06证据，不重造profile。

## 路线与运行

首次学E.09/E.10先完成标注、手算和原网页训练。学完E.15后回访神经RM；完成E.16本地权重准备后回访预训练DPO。不要把这些后置实操变成首次阅读的循环先修。

实际环境 Python3.12.14 / torch2.9.1 / transformers4.57.1 / peft0.17.0，CPU FP32、2线程。直接复用项目`.venv`，本次没有安装共享依赖。DPO只读复用`labs/rlvr/model.py`的本地加载契约及E.16缓存：SmolLM2-135M-Instruct revision `12fd25f77366fa6b3b4b768ec3050bf629380bac`。全文件hash验证、本地加载、关闭隐式Token与遥测、禁止远程代码；不读取现有凭据。未修改E.16/E.17任何源码。

```sh
# 一次执行全部冻结候选；输出目录必须不存在
.venv/bin/python labs/preference_training/run.py --output lab-runs/preference-my-run
# 分开执行：RM不需要下载预训练权重
.venv/bin/python labs/preference_training/rm.py --output lab-runs/preference-my-rm
.venv/bin/python labs/preference_training/dpo.py --output lab-runs/preference-my-dpo
# 标准库独立重算；读便携记录也可，不需要torch/权重
python3 labs/preference_training/audit.py --run labs/preference_training/evidence --output lab-runs/preference-my-audit.json
# 只读I.06已有profile；本命令不会再做profile或硬件测量
python3 labs/preference_training/memory_bridge.py --output lab-runs/preference-my-memory.json
```

`run.py`每个模型进程限制240秒；RM为2候选×40更新，DPO为2候选×3更新。单独模型入口有固定步数预算，墙钟限制由运行器实施。所有候选结果保留；只以验证对平均loss最小选择，平局选择较早的候选。留出与保留探针只报告，不调参。不宣称此小预算就是推荐训练配方。

## E.09：真实神经奖励模型

ASCII字符输入，BOS/分隔/EOS分别为128/129/130；`Embedding(131,12) → GRU(12,16) → Linear(16,8) → Tanh → Linear(8,1)`，共3157参数，随机初始化。每个候选实际读取prompt+response，取最后隐状态输出标量；不是原网页两特征线性模型，不是预训练LLM，也不生成文本。

训练8个prompt组，其中6对严格偏好、1平局、1分歧；后两项保留记录并跳过训练分母。验证2组、测试4组，完整prompt组隔离。`synthetic_votes`是编写的数据示例，不是采集人类标注。真实应用还需来源、标注者、版本、顺序随机化、重复标注与理由，这次未做人工研究。

规范优先数值正确，简短与解释都可接受。训练chosen全为长解释正确答案，rejected全为短错误答案；测试前两对翻转这个样式相关性。固定偏好loss为`softplus(-(r_chosen-r_rejected))`，对6对等权平均。AdamW lr候选.01/.03、weight_decay0、clip norm1、40步；初始seed41，两候选从同一初值开始。

全部结果：

| lr | 训练loss | 验证loss | 测试loss | 测试所选回答数值正确 |
|---|---:|---:|---:|---:|
| .01 | .003558 | .003556 | 2.821777 | 2/4 |
| .03 | .000173 | .000173 | 4.329927 | 2/4 |

验证选择.03。初始测试3/4，训练后2/4；“短而对”输给“长而错”，验证loss更小仍可能更自信地选错。两路都更新了embedding/GRU和奖励头。样式与长度混杂，不能单凭这4对定位网络具体用了哪个特征；也不是生成策略主动攻击RM的实验。独立oracle只检查数值表达，不检查完整推理质量。

## E.10：真实模型序列logprob与DPO

固定10个prompt组：4训练、2验证、4测试。同题chosen为规范正确整数，rejected为长而错的解释；这仍有格式/长度混杂，不能据此声称模型学到普遍偏好。另有2条保留探针（法国首都、白天天空颜色）。所有原始回答保留。

用真实聊天模板编码prompt与完整assistant回答，核对prompt前缀完全一致。响应事件止于第一个EOS，排除模板在EOS后的分隔换行。训练对chosen有2个Token，rejected有7个Token；验证DV2 rejected为8个Token。超出160总Token直接拒绝，不静默截断。真实训练batch `[8,51]`，36个有效响应目标、20个padding位置。

右侧padding使用EOS ID，但attention_mask=0、response_mask=0；真实EOS的两种mask都为1。首响应目标由最后prompt位置logit预测，`logits[:,:-1]`与`input_ids[:,1:]`只移位一次。prompt参与条件计算但不进入序列loss。逐响应求logprob之和，再对4个偏好对平均；换mean是另一个目标。

reference是禁用adapter的固定底座，初始actor相同。LoRA rank2/alpha4、q_proj/v_proj、dropout0，共115200可训练参数；3步AdamW，lr候选.0003/.001，β=.1，weight_decay0，clip norm1，seed53。所有参数候选和预算在运行前写入`protocol.json`。没有RM调用、在线rollout奖励训练或额外SFT目标。

缓存`dpo-reference-cache/v1`绑定底座权重hash、revision、Tokenizer、聊天模板、完整编码prompt/response数据、EOS事件、padding/mask口径、dtype、attention和版本信息。保存逐Token参考logprob及其checksum。每次更新前核对绑定；更改模型、Tokenizer、模板、编码数据、EOS或padding六类受控变化全部拒绝。此机制防止错误复用，不是对恶意改写者的认证系统。

训练前后冻结底座hash相同；每个候选后禁用adapter重算首对reference，最大差0。独立纯数学oracle逐Token求和复算保存结果；pair loss最大误差6.30e−8，训练batch loss最大误差2.14e−8。cache通过不代表当前策略没变，两候选adapter hash均改变。

| lr | 训练loss | 验证loss | 测试对loss | 严格整数生成 |
|---|---:|---:|---:|---:|
| .0003 | .666216 | .681388 | .671949 | 0/4 |
| .001 | .588947 | .645096 | .609601 | 0/4 |

基线所有DPO loss约ln2；验证选择.001。4条测试生成和2条保留生成在两个候选后逐Token都与基线相同。测试输出是正确等式，如`1 + 2 = 3`，但违背“只输出整数”，所以冻结严格口径0/4。读到这些输出后，额外加入明确的**事后诊断**：只接受与独立题目一致的完整等式，得到数学内容4/4；它没有参与训练或选择，也未替换严格指标。Paris完整句事实正确但不满足一个词；天空响应在8Token预算截断，不能当完整正确答复。偏好loss下降不是生成能力提升。

这是离线DPO：拟合已有偏好对，不在训练中从模型抽新响应。评估额外真正生成Token，greedy、每题一次、max_new_tokens8、无best-of。原网页12参数策略的第30步仍保留“相对优势改善而chosen绝对概率下降”的独立反例；不捏造真实135M实验也一定出现相同现象。

## E.14：从静态账本到I.06证据

`memory_bridge.py`只读`labs/training_systems/evidence/profile/report.json`并记录其hash。沿E.15固定架构（vocab13、context16、width64、2层、ff128、输出头不共享）手算69,248参数，与I.06真实模型一致。

FP32参数字节276,992；Adam的m/v共553,984字节，还有25个FP32 step标量100字节。第一次更新前Adam未lazy分配；预热后zero_grad(set_to_none=True)时只有参数+Adam=831,076；反向后再加梯度，常驻=1,108,068字节。这里没有另一个master副本。四阶段均与I.06实际唯一storage对齐。

这不是总内存峰值。I.06 profiler追踪CPU峰值1,239,508字节，基线和重算相同；进程生命周期RSS高水位303,824,896字节，范围含Python/运行时等。不能用两个不同时点数值相减就给差额取名“激活”，也不能把CPU RAM写成GPU HBM。CUDA allocated/reserved/peak为null，代表未测。重算梯度/下一参数差0，不保证此负载的整体峰值下降或速度提高。

AMP、GradScaler、实际分布式测量不在本批运行；E.14保留其假设模拟，I.06负责设备测量，I.07–09负责并行验证。迁移到新模型先重列dtype/共享/冻结/优化器/有效Token，再进入I篇测量，不能把旧profile按参数数简单放大。

## 检查与证据

```sh
.venv/bin/python -m unittest discover -s labs/preference_training -p 'test_*.py'
node --test tests/preference-training.test.cjs
```

包括RM自动梯度与独立有限差分、DPO独立标量导数、真实batch mask对齐、缓存错误身份与值污染、prompt泄漏、日志审计与证据hash。原网页的完整交互测试也保留运行。模型checkpoint和原始日志留在`lab-runs/preference-training-20261029`，便携报告与全候选记录在`evidence/`。保存adapter不代表验证完整训练恢复；这批未测跨进程DPO/RM续训。

来源核对2026-10-29：[InstructGPT v1](https://arxiv.org/abs/2203.02155v1)、[DPO v3](https://arxiv.org/abs/2305.18290v3)、[TRL DPO v0.24.0](https://huggingface.co/docs/trl/v0.24.0/dpo_trainer)、[PyTorch2.9 AMP](https://docs.pytorch.org/docs/2.9/notes/amp_examples.html)、[checkpoint](https://docs.pytorch.org/docs/2.9/checkpoint.html)。本实验独立实现，没有安装/调用TRL，不是论文规模复现。
