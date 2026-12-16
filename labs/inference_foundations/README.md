# D.13–16 / H.01–04：CPU推理基础的真实对照

旧浏览器模型/模拟器保持原契约；这里提供独立的实际PyTorch数值、训练与少量本地预训练模型前向。普通电脑/Mac为主线，不使用GPU或外部模型API，不启动服务端口。

## 环境与运行

基础为项目Python3.12.14、torch2.9.1；主run仅需基础依赖。D.14真实预训练前向和跨词表文本接口需E.16已准备的可选Transformers4.57.1及固定公开SmolLM2快照，不会自动下载或安装。没有快照时可以先读已保存完整记录；其他实验不依赖它。

```sh
# 仓库根运行；重跑保留旧结果时使用新--out目录
.venv/bin/python -m labs.inference_foundations.run --out lab-runs/inference-foundations
.venv/bin/python -m labs.inference_foundations.icl --out lab-runs/inference-foundations
.venv/bin/python -m labs.inference_foundations.sequence_targets --out lab-runs/inference-foundations
.venv/bin/python -m unittest labs.inference_foundations.test_inference -v
```

run先真实训练18,240参数teacher200更新，再生成、核对GQA/cache、训练Router和student、执行动态量化与有界forward计时。无需安装新依赖。所有输出只写指定本地目录；source和evidence不被run自动覆盖。teacher.pt为本实验生成的tensor-only权重/配置，仅推理保存，不是完整训练恢复checkpoint。

## D.13：同一个模型的生成

teacher：E15只读Decoder类，D32/H4/L2/FF64/context16/V13，seed43、AdamW .003/warmup10/矩阵decay .01/一维不衰减/clip1，200更新；采样Generator143。18训练/6验证mod8模板按起点分组。

生成只取验证起点2的step1/2/3三条，各prefix前三ID、最多6输出，greedy/sample×seed3/11/29共18run。sample先温度.8→top-k5→重归一化→top-p.9保留跨阈值项→重归一化，再逆CDF。greedy直接原logits argmax。保存每一步完整logits、所有候选原/温度/最终概率、随机u、选中ID与cache长度。所有18run达长度上限；greedy正确15/54 token、sample13/54，不删除失败。模型权重摘要前后相同。

## D.14：输入变了，参数没变

固定本地SmolLM2-135M-Instruct@12fd25f77366fa6b3b4b768ec3050bf629380bac，CPU FP32单线程，官方chat template。四题颜色查询，zero/few两条件；few添加两个固定示例，24个序列全部保存。相同temperature.7/top-k20/top-p.9、三个采样seed、每条最多6token。输入长度随示例增加，所以不是相同prefill成本；未作性能比较。

在同3候选池比较first、文本多数票（并列按首出现）、第一个格式通过者。格式检查只认四个大写词，不看答案；真值最后独立判。zero严格0/4但有冗长且事实正确的回答；few1/4，format4/4能选中而事实仍1/4。不能称推理能力提升。模型hash前后相同，无训练，无CoT实验，无独立样本成功率假设。

## D.15 / H.01：两层GQA和缓存

自定义GQA模块接入只读E15容器：D16/Hq4/L2/FF32、随机seed61、float64，Hkv4/2/1、d4、T6。整段、逐token、prefill3+chunk3对照；增量允许矩阵为key j≤offset+i。未复制的各层K/V实际载荷3072/1536/768 B，与公式2BLTHkv d bytes一致。

错误repeat在MHA/MQA端点差0，在中间GQA差0.28726058。另用实际CPU SDPA enable_gqa与显式repeat_interleave核对，差0。

变长batch检查只覆盖一层SDPA：B2、有效长度4/6、填充长6、逐样本valid-key mask，结果与分别未填充前向相同。有效KV1280B，填充1536B；不是已实现任意变长完整Decoder或分页存储。

保存实际失败：位置重置差1.2362433，错前缀差0.20831895，K投影改变后复用旧cache差0.01563336。K投影上实际切换rank-1适配器K(x)+B(Ax)，旧cache来自adapter关闭时；这是纯PyTorch前向，不是PEFT实现，也不是训练好的adapter。所有权、模型/adapter版本、前缀、位置和dtype绑定需由服务接口处理；裸张量cache不会自动发现错误。

## D.16：可训练Router

8个二维点、固定目标±1，Router6参数，三专家是固定常数−1/0/1，0个训练参数；不是原浏览器四个FFN专家。top-2索引离散不可微，selected probability归一化gate可微。SGD .3×100步，λ0/.2同初值。训练queue服务全部16支路；容量3的drop是同权重反事实，不事后重归一化。

辅助项3ΣfP，f为容量前top2请求比例、detach，P为mean full probability。这不是原Switch top1约定。两路最终硬负载[4,8,4]、都会丢7支路或排3轮；辅助变化不证明均衡。top1选中集合内归一化让gate恒1，实测任务Router梯度0；不能套用到用原softmax门值的其他实现。

## H.02：不重新压测

新增页面直接读 `labs/inference_service/evidence/report.json` 的正常/生命周期/截止记录。旧五请求模拟的时间u不换算为ns。截止6未完成、2已发token、0完成请求token；所有分母保留。新lab不创建另一套服务性能报告。

## H.03：实际动态int8路径

torch.backends.quantized.engine显式设为该进程QNNPACK；9个Linear替换为quantized dynamic Linear。per_channel_dynamic_qconfig权重量化为qint8/per_channel_affine，输出通道axis0、zero point0；查询scale为float64/zero point为int64。逐模块保存码域、scale/zp、逻辑载荷与独立反量化差。接口逻辑账本为整数权重16,800B、scale/zp7,376B、Linear返回的FP32 bias1,844B、普通未量化参数4,992B；合计31,012B仍不是打包后端/RSS占用。无bias原层也可返回零bias张量，不按原结构漏计。

没有离线激活校准集。权重observer只读训练后权重；动态算子运行时量化当前输入激活，未持久拟合验证集统计或选择量化超参。静态PTQ须另划训练用途校准集、冻结再评价，不能沿用本动态路径声称已有静态校准实验。

CPU profiler实际出现quantized::linear_dynamic；Embedding/Norm/Attention等仍FP32，不是整个网络纯整数。留出两路44/60正确，NLL1.10603654→1.10782397，logits差0.13638091；完整60预测保留。保存state文件81,812→52,149B含metadata/packing，不等于内存峰值。

3次预热、7组交替顺序配对、每组10次同步前向，固定验证batch[6,10]；不含模型转换/IO/HTTP/队列/生成。单线程当前中位每forward为147.80μs浮点、291.17μs量化，实际更慢。微小负载计时易波动，不能外推生产。不测GPU、RSS/allocated/reserved。后端缺失返回unsupported，转换/执行失败写错误并停止，不伪装为成功。

torch.ao在2.9.1发出弃用/迁移警告，QNNPACK也提示reduce_range行为；保留本机运行日志，固定本课程版本，不自动迁移安装新库。

## H.04：同词表蒸馏与跨词表接口

冻结teacher18,240参数，student2,864参数；同13项词表、同X位置、同shift一次。hard CE用真实Y；soft KL(p_teacher||q_student)先沿V求和再沿有效N平均，T2且乘T²。三个student同初始seed101、样本Generator201、batch8×100步、AdamW .004/decay0/clip1；alpha0/.5/1，其中纯soft负例给teacher数字0 logit加8。teacher hash不变且grad均None。

全部300student训练步保留。hard验证准确率51.67%；mixed46.67%但teacher agreement更高；biased_soft KL下降而真值NLL升到3.33008。真值来自独立mod8规则，不是teacher。无最终test/多训练seed/通用能力结论。统一代码即使hard也计算教师分布供诊断，不能由这里推算hard-vs-KD训练时间。

`sequence_targets.py`实际把13词表teacher输出“3 5 6 7 0 1”转成文本，再用固定SmolLM2 tokenizer的49,152词表/真实chat template构造assistant labels，验证prefix不变与单shift有效目标。没有加载student权重或训练异词表student，不声称有序列蒸馏质量收益。teacher文本含错误也照样保存，不能自动把生成物标为真值。

## 证据和独立验证

- `evidence/report.json`：全部18生成、3GQA模式/故障、两条100步Router、三条100步student、9量化模块、7对时长与预测。
- `evidence/icl-report.json`：全部24真实输出、提示、候选选择及失败。
- `evidence/sequence-targets.json`：跨词表文本标签接口（无学生训练）。
- `evidence/source-sha256.json`：源码和只读依赖身份；模型/分词器另按原快照manifest绑定。
- `test_inference.py`：top-p跨阈值、保存u逆CDF、实际整数载荷、GQA端点陷阱、Router零梯度、T²混合梯度独立手算/复制分母、量化算子与全部记录守恒。

来源：PyTorch2.9 SDPA / quantize_dynamic / KLDivLoss官方文档；GQA arXiv2305.13245v3；Transformers4.57.1生成/缓存/chat template说明。教学图、Router/数列/颜色任务均为原创。没有把论文GPU速度、模型预训练能力或旧浏览器模拟成本当成本机实测。
