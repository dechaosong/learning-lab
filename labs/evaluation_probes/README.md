# H.05–H.08：真实输出与证据边界

普通电脑/Mac、CPU FP32单线程。无远程请求、训练或自动下载，不执行GPU实验。现有网页机制工作台仍独立保留；本目录是新增真实框架桥接。数据为原创英语合成记录，不包含用户资料。

## 入口与依赖

从仓库根执行。先读 [0.03环境](../../environment-setup.html)。文字实验使用项目现有可选依赖 Transformers 4.57.1、PEFT 0.17.0，以及 torch 2.9.1 / numpy 2.3.5。复用 E.16 已校验的本地 SmolLM2-135M-Instruct@12fd25f77366fa6b3b4b768ec3050bf629380bac（Apache-2.0，134,515,008参数、FP32约538MB权重载荷）；缺少缓存直接失败，按 E.16 文档单独准备，不会偷偷联网。读取固定缓存的全部文件SHA，关闭远程代码，运行前后权重摘要相同。磁盘快照约269MB不等于FP32内存；本实验没有测进程RSS。

```sh
.venv/bin/python -m unittest labs.evaluation_probes.test_probes -v
.venv/bin/python -m labs.evaluation_probes.run --out lab-runs/my-evaluation-probes
.venv/bin/python -m labs.evaluation_probes.diagnose --report lab-runs/my-evaluation-probes/report.json --out lab-runs/my-evaluation-probes/diagnostic.json
.venv/bin/python -m labs.evaluation_probes.vision --out lab-runs/my-vision-probes
```

两个实验拒绝复用已有输出目录，防止覆盖记录。`diagnose`是事后诊断，不能用于更改本次主指标、阈值或重调提示后仍称盲测。测试不加载135M权重、不重新生成64条；只实际前向小视觉网络、核对保存的逐条记录。

## H.05 与 H.06：先锁协议，再看输出

`protocol.py` 定义2个记录数（8/24）×3个证据位置（首/中/尾）×2种背景（普通键/相似旧键）×2个任务（单键/双键），24条件。每条件比较完整输入与精确键检索后的输入，共48次真实greedy生成。输出最多16token，遇EOS停止；不截断，不改RoPE。`locked-input.json`在模型加载和生成前保存，保存模型/模板/数据/解码身份与逐题输出。实际最大prompt371token，总输入输出硬限1024；config窗口8192不是本次验收长度。

检索器遍历全部记录，仅按查询键`Item TARGET is `等精确匹配，既不读取答案也不读取证据索引。它是已知字段语法下的规则基线，不是语义检索，也不代表RAG在自然文档上的效果。相似键TARGET_old不匹配。输入顺序和重复内容保留。长度因素以“记录数”定义，token长度逐条记录；不能声称普通/相似背景的token长度完全相等。两种task共享四个公开fixture族；没有独立人群抽样。

主指标在运行前规定为strip后的严格文本相等。full/retrieved均0/24：例如正确事实`Item TARGET is RED.`也不满足`RED`格式。事后实体-颜色诊断分别7/24、12/24：单键检索12/12，但双键检索12次都只回答TARGET，漏SECOND。诊断匹配明确实体和颜色，不能替代开放式语义判卷。保留全部失败，没有改提示重跑以获得更漂亮的曲线。

配对bootstrap固定seed71、2000次，以task×interference四个fixture族重采样，每族6个位置/长度条件一起保留。主指标差0、区间[0,0]仅由本次两组全0造成，不证明两流程能力相同。四组太少、公开合成任务窄；这里没有独立最终性能宣称。`test_access_log`记录matrix一次、H07测试一次；用户看过这些数据后再调方案，应将它标开发数据并准备新题。本次没有训练；“训练前冻结评测”是后续训练的必要步骤，不冒称我们在预训练前锁过这份数据。

记录一次生成墙钟跨度仅用于运行账目，不作延迟/吞吐比较：没有warmup/多次重复，也未与其他进程隔离。CPU调用同步；GPU选修需另加同步/重复/内存口径，未执行。逻辑KV上界计每层K/V的FP32载荷，保守包含最后输出token；generate结束时末token可能尚未写入cache。不是实测分配或RSS。

## H.07：格式、事实与拒答是不同事件

16个新原创题，validation/test各8，ID空间分离；各含直接、版本冲突、缺失、否定四种情况×2。规则族共享，泛化范围很窄。系统要求`COLOR [S1/S2]`或`UNKNOWN`；单一事实对应一个当前来源。所有原始输出、来源和候选主张保存。正则只抽取颜色词与引用，任意长文/引用/否定必须另审，不能称FActScore复现。对本次16条已逐项人工阅读：两集各6个正确当前颜色事实以完整句回答但缺引用；验证缺失题2次编造RED；测试缺失题2次在`[S1] TEST`处耗尽预算，无完整回答。

拒答分数是输出选中token概率（含实际生成EOS）的几何平均，不是模型自报置信度，也不是已校准的事实概率。主事件是整个格式/答案/引用契约严格正确。阈值候选0/.25/.5/.75/.9/1.000001；仅用validation，选零观察错误下最高覆盖，平局低阈值。`threshold-before-test.json`在test生成前写入。实际选.9，两集全拒答，覆盖0、作答风险null、严格事件Brier约.53618/.46486。不能将null写100%正确，也不能说校准有效。事后事实内容各6/8正确，所以策略还拒掉6个事实正确但格式不合约的回答；这和主合同下“误拒正确”0是不同分母/事件。

弱核验器只检查`[Sx]`确实存在。测试集接受2条截断回答且2条均不满足任务；这暴露核验器漏判，不代表它核实了引用支持。全部16条是公开演示，不是大规模可靠性证据。不把[0,0]区间或零作答风险误写成能力通过。

## H.08：无新依赖的小视觉接口

`vision.py`只需torch/Transformers，不需要Pillow、图片下载或任何预训练权重。原创3×16×24 uint8像素：红底中央绿色8×8；短边已16所以resize为恒等，中心裁剪x=4..19，除255，按公开CLIP均值/标准差逐通道归一化。实现为显式torch运算，不是官方CLIPImageProcessor兼容验证，更没有测一般插值。

官方CLIPVisionModel随机小配置：D16/FFN32/1层/4头/image16/patch4，共3344参数；实际卷积产生4×4patch，含CLS的视觉序列[1,17,16]，丢CLS后Linear16→12投影192参数；官方随机小Llama1692参数接BOS+16图像位置+2文本位置，[1,19,12]→logits[1,19,17]。全部冻结eval，无训练、无视觉语义对齐。完整输入/中间张量、配置和输出均公开保存。

三条真实前向：原图；中央8×8归一化前置黑；只改最终裁掉的左右边框。中央遮挡logit最大差.0083388612；边框改动精确0。所有下一ID都可能相同，数值依赖并不保证行为改变，更不证明识物。独立unfold+矩阵乘验证Conv2d patch投影，本次误差0；黑像素归一化后不是零。位置账本19输入+4保留输出=23≤64。视觉最后层而非LLaVA常用倒数层，本课不声称复现某预训练VLM协议。

尚未验收：预训练小VLM语义质量、官方processor通用resize等价、图文训练、GPU设备性能。真实预训练架构配置另见I05；当前主线接口实验不掩盖这些缺口。

## 来源

- [Transformers v4.57.1 CLIP源码](https://github.com/huggingface/transformers/blob/v4.57.1/src/transformers/models/clip/modeling_clip.py)：官方类、patch/CLS行为。本机使用同版本已安装源码。
- [CLIP](https://arxiv.org/abs/2103.00020)、[LLaVA](https://arxiv.org/abs/2304.08485)、[BLIP-2](https://arxiv.org/abs/2301.12597)：不同训练/接口路线；本实验未复现论文训练。
- [Lost in the Middle](https://arxiv.org/abs/2307.03172)、[Position Interpolation](https://arxiv.org/abs/2306.15595)：借鉴设计，不搬用论文分数。
- [校准](https://proceedings.mlr.press/v70/guo17a.html)、[FActScore](https://arxiv.org/abs/2305.14251)：概率事件和原子主张的区分，不能把简单正则称原方法。

`evidence/source-sha256.json`记录源码与完整输出身份；原始完整记录没有过滤失败。先手算分母、形状、字节，再运行；不得用成功退出代替教学理解。
