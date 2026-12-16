# E.16：真实小模型的全参数 SFT 与内部层 LoRA

核心路径面向普通电脑与 Mac，使用 CPU、FP32、2 个线程，不要求 CUDA、MPS、模型 API 或账户凭据。公开底座为 `HuggingFaceTB/SmolLM2-135M-Instruct`，固定 revision `12fd25f77366fa6b3b4b768ec3050bf629380bac`。它是已经过指令后训练的英文模型；本实验是在它上面继续适配，不是在本机完成原始预训练。

## 先安装和下载，再断网运行

从仓库根目录，在 0.03 已创建的项目 `.venv` 中执行：

```sh
PIP_CACHE_DIR="$PWD/.cache/pip" .venv/bin/python -m pip install -r requirements-labs-pretrained.txt
.venv/bin/python -m labs.pretrained_adaptation.download
.venv/bin/python -m unittest labs.pretrained_adaptation.test_adaptation -v
.venv/bin/python -m labs.pretrained_adaptation.run --output lab-runs/my-pretrained-adaptation
```

安装固定 Transformers 4.57.1、PEFT 0.17.0、Accelerate 1.11.0，并保持核心 torch 2.9.1 / NumPy 2.3.5。`requirements-labs-pretrained-macos.lock` 是本次 macOS arm64 / Python 3.12.14 的确切安装记录，不保证其他平台具有相同 wheel。

下载器只读取公开 JSON、分词器、模型卡和 safetensors：模型权重 269,060,552 字节，全部文件受 300 MB 上限约束，落在项目 `.cache/pretrained-models/`。大文件按范围续传，检查 `Content-Range`，最终核对官方 LFS SHA256；小文件核对 Git blob 身份。使用原始 urllib，不读取或发送 Hugging Face token。权重不进入 Git。许可证和各文件身份记录在 `evidence/model-manifest.json`。

运行时 `HF_HUB_OFFLINE=1`、`local_files_only=True`、`trust_remote_code=False`，只接受本地 safetensors。不要把其他模型的文件改名放入此缓存来跳过身份检查。输出目录必须是 `lab-runs/` 下的新目录；失败的日志和部分工件会保留。

## 读懂一次样本，而不是只运行命令

`data.py` 定义原创英文合成目录任务：提示给出两个物品的颜色，要求只输出指定物品的小写颜色词。训练 16 条、验证 8 条、测试 8 条，物品 ID 不跨集合；颜色和语法刻意共享，测试的是该窄模板的迁移，不是新概念理解。另有 6 条公开英文保留能力探针，没有参与训练或选择；它们不是通用知识基准。

1. 用底座自带 `chat_template` 拼出 system / user / assistant。不是手工猜控制符，也不在模板 token 上再次添加 BOS。
2. 用带 generation prompt 的前缀与完整示范逐 ID 比较，确认前缀一致才构造监督。本次所有完整序列不超过 57 token；不截断。
3. prompt 标签为 `-100`，监督答案词、`<|im_end|>` 和模板换行。本次每条均 3 个目标 token，其中只有 1 个是答案词。训练 loss 下降也可能主要来自结束格式，必须同时看生成正确率。
4. 显式使用 `logits[:, :-1]` 预测 `labels[:, 1:]`。第一位答案由前一位 assistant header 的 logit 预测；不要再右移两次，也不要把输入 ID 直接当标签后忘记 prompt mask。
5. batch 为 1，无 padding，loss 是有效目标的交叉熵均值。改为变长 batch 后，必须另做 padding、attention mask 和跨样本分母的审计。

`audit/audit.json` 保存全部输入 ID、标签、前缀、模板及哈希，可逐位置复算。四项独立检查包含手算两目标的 CE 梯度、前缀不匹配拒绝、内部投影 LoRA 的参数账本与冻结参数无梯度、严格输出判分。

## 固定比较协议

`protocol.json` 在模型运行前写定；每个 trial 从同一底座和 seed23 开始。

| 项 | 本次设置 |
|---|---|
| 冻结基线 | 不更新，运行相同任务与生成预算 |
| 全参数 | 所有唯一模型参数更新；候选学习率 2e−5、8e−5 |
| LoRA | 全部层内部 q_proj / v_proj，r=4、α=8、dropout=0、bias不训练；候选 2e−4、8e−4 |
| 每 trial | 固定顺序 32 次更新，即训练集两轮；batch1，无梯度累积 |
| 优化 | AdamW，β=(.9,.999)、ε=1e−8、weight_decay=0，梯度范数裁剪1；无warmup/scheduler/混合精度 |
| 配置选择 | 每种方法各两次搜索，只按验证集每目标 token NLL 选最小值，精确并列取较小学习率 |
| 最终生成 | 两种配置均冻结后才评估；greedy，最多8新token；完整保存无效输出和所有任务 |

两个方法具有相同样本/更新/目标 token 预算与相同搜索次数，不具有相同训练时长、优化器状态量或可训练参数数。不同学习率候选是事先声明的小范围搜索，不证明每种方法都已充分调优；单一训练种子没有给出训练随机性的稳定性证据。

`score` 只去掉生成结果首尾空白，额外解释、大小写或标点均失败。生成正确率、答案序列 NLL、保留能力、时间和资源分别报告，不挑选成功任务作为分母。微型数据集和一次本机运行不能支持“LoRA 总是更好/更快”的结论。

## 保存、绑定与新进程验收

全参数路径保存实际权重；PEFT 路径保存 adapter，而非一份完整 LLM。`binding.json` 绑定底座 ID/revision/权重 hash、tokenizer hash、chat template hash。评估先校验这些身份，再由新进程加载。保存目录里的名字相同或参数 shape 一样都不足以证明底座兼容。

每个训练进程留下固定输入的下一 token logits；新进程加载后必须逐位一致。LoRA 另外执行 `merge_and_unload(safe_merge=True)`，对比同一输入的 logits，预先规定 FP32 最大绝对误差不超过 2e−4；合并后的线性乘法重排允许舍入差。只合并一次，不能保留 adapter 又把增量重复加到主干。

这批保存物用于**推理重载**，没有保存 AdamW、RNG、数据游标或调度状态，所以不是完整训练续跑 checkpoint。完整恢复学习 B.14 / E.15；不要用重新加载后能生成文字代替恢复下一训练步的证据。

## 资源与失败

CPU FP32 权重本身约 538 MB；全参数 AdamW 还需要梯度和两份矩，实际进程会使用更多内存。输出保留两个全参数候选，需给实验预留数 GB 磁盘；如果机器资源不足，先运行 `audit` 和单步训练验证，不必进入全部四个 trial。单步运行只完成机制检查，不能冒充本协议完整比较。

每个子进程 20 分钟上限，失败/超时会中止整次实验并保留报告；不会静默缩小模型或把已完成部分写成完整成功。实测 RSS 是各进程高水位，含加载、Python、训练、验证与保存，不是 GPU 显存或纯 tensor state。不同平台的时间和内存不保证相同。

GPU、量化底座和 QLoRA 是后续选修；本次不安装 bitsandbytes，也不把 CPU LoRA 称为 QLoRA。换模型、dtype、模板或硬件后，需要重新执行身份、监督、数值和质量验收。

## 独立迁移

- 先从 `audit.json` 手算第一条监督位置和分母，再故意监督 prompt，解释优化目标怎样改变。
- 将答案从一词改为多词，重新审计模板边界、目标数与生成停止规则，不直接沿用“每条3个目标”。
- 改 binding 的底座 revision，确认在执行生成前拒绝；保留原模型和适配器。
- 设计新的验证/测试物品与措辞，在看新测试标签前固定搜索预算；同时保留旧任务退化结果。

参考：[固定模型快照](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac)、[Transformers 4.57.1 chat templates](https://huggingface.co/docs/transformers/v4.57.1/en/chat_templating)、[PEFT 0.17 adapter格式](https://huggingface.co/docs/peft/v0.17.0/en/developer_guides/checkpoint)、[LoRA原论文](https://arxiv.org/abs/2106.09685v2)。这里使用直接 PyTorch 循环和官方 PEFT，不声称复现模型原训练或 TRL Trainer 的完整行为。
