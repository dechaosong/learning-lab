# I.03–I.05：架构条件、专家放置与多模态配置

从仓库根使用统一 `.venv`（Python3.12、torch2.9.1、numpy2.3.5）。无需下载权重或安装新包。所有运行单线程CPU；没有在线模型、GPU或真实网络通信。

```sh
.venv/bin/python -m labs.architecture_variants.evolution
.venv/bin/python -m labs.architecture_variants.moe
.venv/bin/python -m labs.architecture_variants.multimodal
.venv/bin/python -m unittest labs.architecture_variants.test_evolution labs.architecture_variants.test_moe labs.architecture_variants.test_multimodal -v
```

默认JSON写入 `lab-runs/architecture-variants/`，可用 `--out` 指定；I.04 新默认名为 `moe-ledger-v2.json`，目标文件存在会拒绝覆盖，重跑应另选新路径。`evidence/`保存各版本完整轻量报告。总运行通常数秒，不做训练。

## I.03

`evolution.py`在相同随机Q/K/V上应用全因果、窗口3、窗口+固定key0三种可见性。T8连接数36/21/26；仅value0非零，窗口末行输出0，而另两路不为0。它是直接读取能力示例，不是任务准确率。

预算固定B1/L2/FP32/Hq4/Hkv2/d2/latent3/rotary2，单列状态元素，不含权重、激活、分配器。分解K=C Uk、V=C Uv的展开/投影吸收输出差3.33e-16；这不是把任意MHA无损转换成MLA。固定递推碰撞说明压缩会丢信息，不是Mamba复现。

## I.04

`moe.py`真实创建4位2→3→2专家，seed41，执行按专家/轮次打包、MLP计算、按token加权回填；逐token参考路径独立核对。计算float64，通信只按声明FP32协议计账，没有网络发送。8条top2请求，专家负载[3,3,1,1]。

同一输入、路由、专家只换设备映射。方案A热门专家同机，跨设备6支路、每支路输入8+元数据12+返回8+元数据8=36B，总216B，负载[2,6]。方案B总144B、负载[4,4]。A去重仅输入载荷48→32B，不能称总流量32B。queue C2分两轮保持函数；drop C2删两支路、未重归一门值，真实改变输出。报告保留所有包与加权结果。

router只有2×4权重，没有bias，共8元素；每位专家两层均有bias，2×3+3+3×2+2=17。当前CPU创建的独立权重张量共8+4×17=76。`parameter_ledger`直接对实际张量调用`numel()`，同时记录形状，浏览器由形状独立复算。输入、激活和门值不是模型参数，不加入这个总数。

按假设的两设备部署：专家分片、router复制时每台34+8=42，总参数槽84；完整复制专家库及router时每台76，共152。这些是部署账本，当前CPU并未复制两份router，也没有测实际驻留内存。满容量top2每token涉及34+8=42；C2 drop后为42/42/25/25，未接纳支路不执行，但专家权重仍存在，不能从总参数或驻留账本扣除。D.16使用不同专家形状、bias、残差和通信协议，不能复用其数值。

2026-10-30修复：原代码漏实现bias却把4个bias计入账本，旧报告80/92/160不作为当前参数验收。原 [moe.json](evidence/moe.json) 和 [浏览器快照](../../assets/moe-systems-evidence.js) 原样保留；新 [moe-ledger-v2.json](evidence/moe-ledger-v2.json) 来自当前代码真实CPU重跑，六场景全部非参数结果逐项一致，包括不利的drop输出。新 [身份与对照清单](evidence/moe-ledger-v2-identity.json) 绑定源码、旧/新证据和比较结果。计算协议仍是moe-placement-v1，仅参数统计版本升级为tensor-ledger-v2。

物理设备是CPU进程内的逻辑分组，不是DDP/EP分布式运行；不测延迟和加速。训练梯度同步、协议开销、拓扑、算子融合均不含。

## I.05

来源固定到 `llava-hf/llava-1.5-7b-hf@e2214c2851fadaf9241c9f9ac91dcdee51981021`；两份官方JSON及SHA256位于 `llava-config/`，运行每次验证哈希。仅下载1455字节，不下载tokenizer或权重。

处理器窄路径：输入RGB uint8，最短边必须已336，resize恒等；真实中心裁剪、1/255缩放、通道归一化与patch展开。336×504→336×336，横向起点84；红/蓝边条裁剪丢失。576patch、加CLS577，default删CLS后576。其他短边尺寸明确拒绝，不以其他插值代替官方bicubic；尚未与AutoProcessor核对逐像素输出。

配置省略的Llama字段按Transformers v4.36.0默认明确回填：4096宽、11008 FFN、32层、32Q/KV头。文件声明4.36.0.dev0，正式tag参考不等于已复现开发版环境。自编meta参数形状清单与独立公式核对：视觉303507456、projector20979712、语言含head6738939904。未构造官方AutoModel、未执行视觉encoder/LLM前向。projection_dim768不是本接口投影输入；官方读取1024维hidden states。

训练策略是本课程明确设置的两个阶段：vision始终冻结，projector始终可训练，language仅instruction阶段可训练。实际对meta参数切换requires_grad，但没有数据训练、优化器或权重更新证据。配置不能证明历史checkpoint的冻结策略。20文本位置是给定数，合并长度20+576=596；未调用tokenizer。

官方网站与固定源码链接见各HTML来源节。此次仅验收CPU数据流、数学不变量、配置推导和形状/冻结清单；真实多模态任务、官方processor像素一致性和模型推理仍未验收。
