# Transformer 纵向实操（CPU）

本目录连接 D.P1、D.09、D.12、E.02 与 E.15。所有数据为本仓库原创，无在线 API、数据下载或远程训练。合成模式只衡量模8数列任务；自然文本是六篇原创短文，不能代表大语料或真实语言能力。

## 环境与入口

从仓库根目录运行。先按 [0.03 本地环境](../../environment-setup.html) 使用项目 `requirements-labs.txt` 建立隔离 `.venv`；参考 Python 3.12 / torch 2.9.1 / numpy 2.3.5。不要把依赖装进系统 Python。Node 用于导出既有网页的参数，无 npm 依赖。CPU固定一线程、float32训练、确定性算法；框架对齐用float64。具体平台由report自动记录。

```sh
.venv/bin/python -m unittest discover -s labs/transformer -p 'test_*.py' -v
node labs/transformer/export_browser_reference.cjs > /tmp/learning-lab-decoder-reference.json
.venv/bin/python labs/transformer/browser_parity.py /tmp/learning-lab-decoder-reference.json
.venv/bin/python labs/transformer/decoder_lab.py paper
.venv/bin/python labs/transformer/decoder_lab.py run --steps 160 --output runs/transformer
.venv/bin/python labs/transformer/text_corpus.py --steps 160 --output runs/transformer-text
```

命令只写指定输出目录；重跑相同目录会覆盖该实验结果，请为新配方指定新目录。每模式1–2000更新，默认160；这是CPU教学预算，不是效果承诺。无需GPU，尚不验收CUDA/MPS、混合精度、多卡或跨版本位级恢复。

## 每一步读什么

1. `decoder_lab.py:dataset/batch`：24个模8模板，按起点分18训练/6验证；`X=s[:-1], Y=s[1:]`只做一次。每条序列11个token，10个标签，含EOS。训练与留出共享局部片段，明确是模板组合隔离。
2. `Attention/Block/Decoder`：Pre-Norm、两层、64宽、4头、FFN128、学习位置16、词表13、独立head、无dropout。真实参数总计69,248，head832。参数账本与公式有独立测试。
3. `update`：相同初始化和sampler；head-only只训练head，full全部训练。AdamW矩阵衰减0.01，一维bias/norm不衰减；warmup10步到0.003后固定，clip norm=1。日志含更新前loss、裁剪前梯度范数、lr、抽取批次。
4. `evaluate/baseline`：token平均NLL、exp(NLL)、accuracy及分母；bigram只从训练计数、固定add-one平滑。验证不参与优化或早停，不依据验证更改本次阈值。第一项step和下一项起点本就有不确定性，整体loss不应被要求趋零。
5. `save/restore/resume_check`：配置、词表、数据身份、权重、AdamW、step、CPU RNG、sampler RNG在完整更新边界保存。启动新Python子进程，逐项比较同一下一批、loss、未裁剪梯度、下一步权重、m/v/step与RNG。
6. `causal_cache_checks`：改变未来token不得影响过去logits；故障移除mask必须暴露泄漏；逐token缓存对整段logits，float32最大绝对误差≤2e−5。新进程恢复同CPU环境≤1e−7；不是跨硬件保证。

`paper` 仅做原论文形状走读：一层Post-Norm Encoder–Decoder、正弦位置、输入×√D、共享词嵌入/输出表、三类mask中的源padding和目标causal，当前目标等长无padding。每个Add后归一化；最后不额外叠一个现代final LN。参数随机，未训练，不复现WMT。Harvard Annotated Transformer采用Pre-Norm，不当该分支金标准。

## 自然文本路径与自有语料

`corpus/` 的六篇完整中文微型叙事是2026-10-29为本课程原创的材料，按CC0-1.0贡献；不是外部小说的片段。`manifest.json` 记录来源/许可、四篇训练与两篇留出，程序保存每篇原始字节SHA256。词表只由训练文本构建，留出新字符映射UNK，报告其数量；比较不同词表的NLL无效。

`text_corpus.py` 是可运行的字符LM路径，32宽/1层/4头/FFN64/context32，无padding、每步一个chunk。先按完整文档定split，再切成最多32个目标的连续段，每个目标只计一次；各段重新开始上下文，报告中公开这一限制。输出真实未训练/head-only/full/bigram对照、日志、checkpoint、新进程下一步恢复和贪心样本。微型语料过拟合或生成重复是正常可报告的失败，不能删掉留出结果。

使用自己有权处理的UTF-8文档时，建立独立目录与以下清单；只读取清单明确列出的目录内文件，不递归扫描用户文件。先冻结文档split，不随机拆窗口；精确重复内容拒绝，近重复仍需人工审查。

```json
{"version":"my-corpus-v1","documents":[
  {"file":"a.txt","split":"train","source":"作者/获取位置","license":"明确许可或本人原创"},
  {"file":"b.txt","split":"validation","source":"作者/获取位置","license":"明确许可或本人原创"}
]}
```

```sh
.venv/bin/python labs/transformer/text_corpus.py --manifest /path/to/corpus/manifest.json --steps 160 --output runs/my-corpus
```

## 独立验证与失败排查

- 注意力参考：Q=K=0、V取输入、O为单位矩阵时，三行结果应为`[[2,0],[1,2],[2,2]]`，来自可见前缀均值而非被测实现。
- float64前向：`browser_parity.py`独立用PyTorch函数表达212参数模型，逐节点对齐当前JS导出，并比较全部212个autograd梯度及同一CE。默认atol1e−9/rtol1e−7；梯度通过中央有限差分eps1e−5对比autograd，atol2e−7/rtol2e−5。
- 全参数：预期参数都有有限梯度，单batch180步过拟合到NLL<0.08；head-only测试保证其他张量逐位未变。该阈值针对固定测试任务，不能搬作自然文本质量要求。
- 恢复失败先看manifest/词表、AdamW状态、step和sampler RNG；输出看似正常不代表恢复正确。
- NaN先看是否全屏蔽、非法输入或学习率；loss不动看requires_grad和optimizer参数集合；训练好留出差看模板隔离、预算与任务难度。
- 原始结果保留在各输出目录；checkpoint仅加载自己生成的文件，使用`weights_only=True`。为了小仓库不提交二进制权重，完整命令可以重新生成它们。

## 文件交付

报告`report.json`、`manifest.json`、两个模式的逐步`*.jsonl`、`head-only.pt/full.pt`及恢复验证临时快照由脚本生成。`evidence/`如存在只收录本次真实运行的文本报告与日志，不冒充另一设备实测。提交学习作业时另外附一页解释：监督位置/分母、训练参数集合、错误mask如何被发现、恢复需要哪些状态、toy结果不能推出哪些结论。

参考：[原论文](https://arxiv.org/abs/1706.03762)、[PyTorch 2.9 Transformer](https://docs.pytorch.org/docs/2.9/generated/torch.nn.Transformer.html)、[保存与加载](https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html)。

## 跨边界恢复增量（与原160步配方分开）

```sh
.venv/bin/python labs/transformer/epoch_resume.py --output lab-runs/transformer/epoch-resume
.venv/bin/python -m unittest discover -s labs/transformer -p 'test_epoch_resume.py' -v
```

原主实验是每步重新抽minibatch，不含epoch游标；原下一步对齐不证明跨尾批与洗牌恢复。新增`epoch_resume.py`用一层16宽模型检验协议：18样本batch8保留尾批，保存于更新2后；新进程续5步覆盖尾批、epoch重新洗牌、StepLR变化。比较每步batch IDs、有效目标数、loss、未裁剪梯度、参数、AdamW、StepLR、sampler order/cursor/RNG及torch RNG。保存边界为完整optimizer+scheduler更新之后；不声称支持半个累积周期保存。原64宽训练效果报告保持原配方身份。

`test_epoch_resume.py`另检查全部预期Parameter确实进入optimizer；EOS仅作为目标时其输入Embedding行可以合法零梯度（独立head），框架padding_idx也有明确零梯度规则。零梯度不等于一定零更新，AdamW衰减/历史矩仍可能变化；冻结参数则独立检查不变。全参数训练不要求每一步每个标量都非零改变。
