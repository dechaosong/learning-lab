# 真实生成式 RLVR：CPU 纵向样板

本实验实际加载公开 SmolLM2-135M-Instruct 权重生成 Token，再按可验证奖励更新 LoRA。网页展示已保存日志并独立复算，不在浏览器训练、不调用模型 API，也没有用规则或 fixture 代替语言模型。任务和数据都是本地合成算术。

已执行：12 条真实 rollout、24 个 completion Token、6 次 AdamW 更新、115,200 个可训练参数；冻结底座哈希不变。独立留出 **0/4 → 0/4**，不宣称能力收益。一次受控中断后，在新进程继续，最终 adapter、AdamW 状态和 RNG 与不中断运行逐位一致。

## 入口与环境

在仓库根目录操作。普通电脑 / Mac 的 CPU 是核心路径；GPU、分布式和外部 API 均未验证。仅复算日志使用 Python 3.9+ 标准库；实际生成使用项目 E.16 已准备的可选深度学习环境：Python 3.12.14、torch 2.9.1、transformers 4.57.1、peft 0.17.0。本次任务没有安装或升级共享依赖。

底座缓存路径为 `.cache/pretrained-models/smollm2-135m/12fd25f77366fa6b3b4b768ec3050bf629380bac`。缓存准备见 [E.16 指南](../pretrained_adaptation/README.md)。`model.py` 只读复用该缓存和 E.16 的文件清单，逐文件核对 SHA-256；固定本地加载、关闭隐式 Token/telemetry、禁止远程代码。缺文件或身份不符直接失败，不会自动下载、不读取现有账户密钥。LoRA 初始化和所有训练输出保存在新实验目录，底座不写回。

此次不中断进程峰值 RSS 为 1,133,805,568 字节，包含加载、CPU 权重、优化器及评估，不是 GPU 显存。采样与优化累计约 3.87 秒，不含加载及最终评估；机器共享负载，不能据此比较设备性能。各平台时间、数值细节和内存可能不同。建议预留数 GB 内存，模型缓存约 300 MB，实验 checkpoint 是小型 adapter/优化器状态。

```sh
# 无模型、无网络：重算保存的真实 Token 记录
python3 labs/rlvr/audit.py --report labs/rlvr/evidence/rollout-log.json --output lab-runs/rlvr-my-audit.json
# E.11–13 的标准库 MDP / GAE / 长度归约实验
python3 labs/rlvr/foundations.py --output lab-runs/rl-foundations-my-run.json
# 真实模型：不中断、受控崩溃、新进程恢复、独立审计
.venv/bin/python labs/rlvr/experiment.py --output lab-runs/rlvr-my-run
```

输出路径须不存在。`experiment.py` 依次启动独立进程，每个进程最多 240 秒；预期退出码为 full=0、crash=75、resume=0、audit=0、recovery=0，否则停止。训练协议固定最多 6 次更新、12 条 rollout、每条最多 8 个新 Token，提示不超过 160 Token。超时会终止当前子进程并报错；已经落盘的 checkpoint 保留，不能将部分结果当完成。

## 能力预检与冻结时点

先写假设，再生成。首次原模板4题×4次，严格正确0/16；14 条达到 8 token 上限，2 条以 EOS 结束。保存于 `evidence/preflight-chat.json`，没有删除。

第二次只改系统格式指令并增加两条示范（1+1→2、3+1→4），相同模型/采样/长度预算，得到4/16。2+3的奖励为 `[0,1,1,1]`，9−4为 `[0,0,0,1]`；另两题仍全错。由此选择这两题训练，然后冻结 `protocol.json`，再执行留出评估。预检不是留出试验，不能引用4/16作为训练收益。

```sh
.venv/bin/python labs/rlvr/preflight.py --format chat --output lab-runs/rlvr-my-preflight-chat
.venv/bin/python labs/rlvr/preflight.py --format chat_fewshot --output lab-runs/rlvr-my-preflight-fewshot
```

历史预检采用数字串转整数判分，允许前导零；正式训练使用规范整数串。当前预检与训练共用 `strict_reward`。保存的 32 条响应逐一重判后标签完全一致，另造 `05` 则旧预检得 1，现行规则得 0。

## 数据、策略与目标

- T1=2+3、T2=9−4，答案都为5；轮序 T1/T2/T1。这是有意保留的捷径风险，不代表均衡算术训练集。
- 留出 H1=1+2、H2=4+3、H3=9−2、H4=8−2；oracle 独立固定答案 3/7/7/6，未导入训练奖励实现。
- 前后留出都用相同模板、seed4100起、每题一次采样、相同8Token预算；未做 best-of、删失败或依留出调参。
- 初始seed23，rollout seed2900起；temperature=1、top-p=1、top-k=0，完整词表采样，不把截断行为分布误当原策略。
- 每轮采4条，冻结 old adapter 快照和 old logprob，优化2遍再抽新组。reference始终是禁用adapter的原底座，hash核对不变。
- CPU FP32；LoRA q_proj/v_proj rank2、alpha4、dropout0。`eval()`关闭随机训练层，但优化段仍保留 autograd。
- 奖励为规范ASCII非负整数（允许外围空白），须等于题目算术结果。独立oracle以冻结标签核对整个规范字符串；失败仍计入分母。
- A=(reward−group_mean)/population_std；std≤1e−8全组A=0。这里没有 value model，不是完整 PPO/GAE 实现。
- 第一个completion Token由提示最后一个logit预测。无padding；prompt不进loss；每个实际生成Token包括EOS进loss，不补虚构EOS。
- loss先按每条响应实际长度求均值，再对组求均值。actor = −min(ratio×A, clip(ratio,.8,1.2)×A)。reference罚项β=.02，k3=exp(logref−logcurrent)−(logref−logcurrent)−1。
- k3在冻结old采样上计算，直接对current反向传播；不是精确词表KL，多遍后也不是当前策略KL的无偏估计。奖励中不重复加KL。
- AdamW lr=.001、betas=(.9,.999)、eps=1e−8、weight_decay0、foreach=False；梯度范数上限1。ratio clip不是概率投影。

## 保存内容与恢复

`rlvr-real-run/v1`报告含模型/Tokenizer身份、源码和协议hash、所有prompt/completion IDs、生成文本、停止原因、seed、mask、采样及old/reference/current logprob、优势、loss、梯度范数、参数位移、全部留出回答。采样API缓存与完整前向重算的最大误差此次约1.25e−5；统一以完整前向old logprob参与训练。

`rlvr-checkpoint/v1`保存 adapter、AdamW、torch RNG、训练进度、活跃old批次（含旧adapter张量/奖励/优势/参考logprob）、源码hash和底座身份。更新后以临时文件替换checkpoint，然后可以受控 `os._exit(75)`。新进程恢复同批第二遍，不重新采样替代旧批次。

```sh
.venv/bin/python labs/rlvr/train.py --output lab-runs/rlvr-full
# 此命令预期退出75：已落盘第一次更新，再立即终止进程
.venv/bin/python labs/rlvr/train.py --output lab-runs/rlvr-resumed --crash-after-updates 1
.venv/bin/python labs/rlvr/train.py --output lab-runs/rlvr-resumed --resume
python3 labs/rlvr/audit.py --run lab-runs/rlvr-full --compare lab-runs/rlvr-resumed --output lab-runs/rlvr-compare.json
.venv/bin/python labs/rlvr/check_recovery.py --full lab-runs/rlvr-full --resumed lab-runs/rlvr-resumed --output lab-runs/rlvr-recovery.json
```

单独 `train.py` 有固定步数预算，240秒墙钟限制由推荐的 `experiment.py` 子进程运行器实施。源码或协议变更会拒绝旧checkpoint；用新目录重新实验。仅加载已知由本地脚本产生的tensor checkpoint，`weights_only=True`。本次验证的是受控进程退出，不是断电、磁盘损坏、跨版本或跨硬件逐位恢复。

## 独立验收与已知失败

`audit.py` 使用标准库纯数学oracle重算所有组优势与Token目标，检查数量、mask、有限值和old身份，核对独立留出标签。它不运行模型，不能仅凭日志证明这些logprob必然来自所声明权重；实际模型调用和首Token索引另有 `test_tokens.py` 及训练源码。`check_recovery.py` 比较本地完整checkpoint张量，范围与日志复算不同。

本次三组奖励 `[0,0,1,0]`、`[1,1,0,1]`、`[1,1,1,1]`；1/3组零方差。末组actor奖励梯度为0，但KL及历史Adam动量仍能移动参数；不能把移动量当作新的奖励信息。第二次更新后ratio范围约[.473,1.362]，说明clip并非硬范围。

留出前后0/4；最终响应5/6/5/5而oracle为3/7/7/6。H1由解释前缀变成简短5，格式改变、内容仍错。最大loss独立复算误差1.75e−8。恢复后的adapter、AdamW、RNG、源码及底座身份逐位一致，六次更新记录和最终回答相同。没有多种子统计、GPU、分布式或实际业务收益证据。

故障入口包括：缺模型缓存、文件hash不符、提示超过160Token、重复输出目录、缺checkpoint、恢复源码/协议不匹配、超时，以及日志缺响应、错mask或NaN。它们都应报错，不能自动降级成fixture“成功”。

```sh
python3 -m unittest discover -s labs/rlvr -p 'test_math.py'
python3 -m unittest discover -s labs/rlvr -p 'test_evidence.py'
.venv/bin/python -m unittest discover -s labs/rlvr -p 'test_tokens.py'
node --test tests/rl-token-bridge.test.cjs tests/rlvr.test.cjs
```

迁移时换成混合答案、负数或新措辞：先定义规范输出与奖励反例，在新留出之前冻结协议，保留基线和所有失败分母，再判断是否只是格式更整齐。`bad_reward`的子串命中与标签计数仅用作漏洞探针，未进入真实训练。

## 文件与来源

便携证据在 `evidence/`：两次预检、完整Token日志、独立审计、恢复检查、基础MDP结果与hash清单；不含绝对本机路径。大checkpoint和原始进程输出保留在忽略的 `lab-runs/`，可按以上步骤重建。

- [PPO v2](https://arxiv.org/abs/1707.06347v2)
- [DeepSeekMath v3](https://arxiv.org/abs/2402.03300v3)
- [TRL v0.24.0 GRPO文档](https://huggingface.co/docs/trl/v0.24.0/en/grpo_trainer)：核对版本与归约，不将本实验说成TRL复现。
- [SmolLM2固定revision](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac)

来源核对日期：2026-10-29。这里没有复现论文规模、完整R1流程或通用推理结论。
