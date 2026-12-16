# P.02 可复跑CPU项目包

本包可移出原仓库。核心依赖Python3.12/torch2.9.1/numpy2.3.5（requirements.txt）；不自动安装、不联网、不读外部语料。以下python应替换为你已准备的虚拟环境解释器。源码和原创CC0语料随包保存，权重是本课程自己训练的微型模型，无真实用户数据。

## 先核身份，再复算

```sh
python check_package.py --package . --out ../my-project-verification
```

输出目录必须不存在。脚本先核manifest列出的每个文件大小/SHA，再导入包内源代码、以weights_only=True读取checkpoint。重新评价四个checkpoint、重做四份真实生成、四路新进程下一更新与epoch边界5步恢复；对比保留的实际评价和状态。每条新进程日志与输出均留在新目录。

manifest可发现文件被改、缺失或路径越界；它没有签名，不能认证一起被替换的manifest与内容。只加载来源可信的本课程文件，不把SHA称供应链认证。包不承诺GPU/MPS/其他版本位级恢复。

## 文件职责

- src/decoder_lab.py：E.15合成任务原实现；X=s[:-1],Y=s[1:]只shift一次。
- src/text_corpus.py和src/corpus：六篇原创中文短文，先按文档切分，train-only字符词表；保留UNK问题。
- runs/synthetic和runs/text：原始manifest、160步每模式日志、head-only/full checkpoint、全部质量/生成报告。
- src/epoch_resume.py与runs/epoch：另一个16宽配置，18样本batch8，完成2次更新后保存；续5步跨尾批、洗牌与StepLR。不能把它的参数量/训练配方与主64宽质量实验混合。
- check_package.py：本次独立验收入口；没有隐藏训练或包外源码依赖。
- optional/：E.16固定源码、协议和历史报告。不会自动运行，也不包含135M底座或适配权重。

## 从头重建（可选，会真实重新训练）

```sh
python src/decoder_lab.py run --steps 160 --output ../rebuilt-synthetic
python src/text_corpus.py --manifest src/corpus/manifest.json --steps 160 --output ../rebuilt-text
python src/epoch_resume.py --output ../rebuilt-epoch
```

给新目录，原训练器会覆盖同名输出所以不要指向runs。核心包默认复核既有文件而不重做640次主训练。合成按模板分18/6，语料按4/2文档分；不混作独立自然语言能力评估。主输出、准确率和NLL的全部目标分母可核，失败不删。

恢复核对完整状态：模型、AdamW矩、完成步数、sampler/torch RNG；epoch分支另有order/cursor/epoch与scheduler。只读权重的新模型可能生成一致，但下一次更新不同。verify中的负对照保留权重、下一batch和完成步数，却重置AdamW，必须观察参数分歧；另把数据绑定改错，加载必须拒绝。

## E.16适配扩展，单独验收

optional/labs/pretrained_adaptation下有原始运行指南、协议、源码和历史证据。它比较同一个预训练SmolLM2-135M-Instruct@12fd25f77366fa6b3b4b768ec3050bf629380bac的冻结、全量与内部q/v LoRA。每种训练方法两档LR×32步，单训练种子；按validation NLL各选一个，再看test/retention，所有候选都保留。不是用训练后最好样本与未经调参基线偷偷比较。

如需重新运行扩展，在optional作为项目根准备其README所列固定依赖和对应公开模型快照；模型文件需放在其download.py定义的固定.cache路径，先逐文件SHA验证。完成这些显式前置后：

```sh
cd optional
python -m labs.pretrained_adaptation.run --output lab-runs/my-adaptation
```

这会真实重跑四个CPU训练trial；本包默认验收不运行它，也未复制约269MB底座。保留报告的真实新进程推理重载误差0和单probe合并误差约1.335e-4<2e-4；其保存格式未包括完整optimizer/sampler训练状态，不能称训练续跑。算术保持题“2+2”的输出从事实正确变成2；严格格式基线0分不代表事实全错，不可称保持能力提高。格式、任务事实、训练恢复三份验收分开交付。

## 答辩

说明一次shift在哪里、每个指标分母、四个训练模式对应哪些参数、为什么UNK会影响自然文本报告、为什么相同权重不足以恢复训练、为什么配置/来源SHA不是签名。展示一条失败生成和一条错误恢复，而不只展示loss下降。GPU扩展与其他语言能力未验收。
