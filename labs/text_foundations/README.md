# D.01–04 / D.10 文本基础CPU实操

这些实验补充旧浏览器机制，不替代旧交互。D.01任务/职责练习无需Python；D.02–04可先读保存记录，完整Decoder隐藏状态探针在D.09/E.15后回访。D.10使用三个官方模型类的微型随机配置；没有下载权重，没有调用模型API。

## 环境与运行

普通电脑/Mac CPU单线程。基础torch2.9.1；分词与官方模型类还需项目可选依赖，实际运行使用Python3.12.14、transformers4.57.1、tokenizers0.22.1、regex2026.9.29。依赖见根目录 `requirements-labs-pretrained.txt` 与平台锁；安装仅由读者在自己的项目环境显式执行，不需GPU或模型账户。

从仓库根运行：

```sh
.venv/bin/python -m labs.text_foundations.run --out lab-runs/text-foundations
.venv/bin/python -m unittest labs.text_foundations.test_foundations -v
```

运行会重建该输出目录内自己的产物；要保留旧记录，请用新的 `--out`。训练仅100步、4ID Embedding小任务，其余为短前向/数值检查。输出不是性能基准，没有记录速度结论。使用不同库版本重新生成时，应标为新实验，不能默认为保存产物具有相同ID。

## 逐章对应

- D.01：页面通知问答任务卡及输入/参数/KV/外部存储诊断，不声称运行问答模型。
- D.02：统一 `score(logp, targets, valid)` 评分接口；原三句计数模型、可手算logits和真实GPT类输出分别核对。包含EOS/分母切换与同概率不同token数的反例。
- D.03：七条原创文本训练byte-BPE，256字节初始字母表、3特殊token、min_frequency2、上限290、实际275。保存tokenizer.json和NFC变体。中英文、双空格、换行、组合音调、emoji、未见字符及special拼写均实际编码/解码。错词表只交换a/b两个ID而长度不变；截断一个emoji字节token产生替代字符。offsets使用库返回的原文字符偏移，不是UTF-8字节位置。
- D.04：Embedding读取[1,1,2]的sum loss，梯度按重复次数累加；另以固定readout训练4个ID的任意两类。只拟合训练集，不宣称泛化/语义。E15 Decoder只读复用：D16/H4/L2/FF32、未训练权重；同ID2同位置2在step1/step2前缀下导出输入与两层hidden。未来扰动检查与参数不变对照保存。
- D.10：同原文教学ID[5,6,7,8,9]生成BERT MLM、T5 span和GPT causal三套输入。固定特殊ID0/1/2/30/31仅本实验通用，不是实际三家tokenizer统一。三个小config保存并通过官方Config类本地读回；三模型随机初始化，CPU实际前向，框架loss与独立CE、统一score接口核对。

## 重要边界

BERT目标不shift，未选位置-100；只展示全部MASK的选中分支，不复现完整80/10/10采样。T5 labels经框架构成右移decoder输入；GPT2内部将logits[:-1]配labels[1:]，不要再外部shift。E15自写Decoder反而在batch函数外部shift一次。接口不能混用。

byte-BPE保留全部字节起点，在本设置的有效Unicode字符串中可避开UNK，但不等于模型理解未见字符。特殊拼写即使出现在正文也可匹配已注册special；模板添加BOS/EOS之后可能重复。默认decode跳过special会改变原文。NFC按规范化文本往返，不保留原码点形式。

真实模型类的前向只证明结构/目标/张量口径。没有预训练权重、没有BERT/T5/GPT能力比较；不同目标的loss绝对值不可排名。Embedding训练和隐藏状态探针是两项独立实验，后者并未使用前者训练出的参数。

## 可复核产物

`evidence/report.json`保存环境、全部编码、概率、Embedding训练摘要、两层向量、模型配置、目标、attention矩阵与loss差。
`evidence/tokenizer*.json`为真实分词器产物；`evidence/{bert,t5,gpt}/config.json`为本地小配置；`evidence/source-sha256.json`绑定源码及只读Decoder版本。

独立验收：手算ln4总NLL及分母；实际加载保存tokenizer复验roundtrip/special；用ID出现次数预测Embedding梯度；读取GPT/T5 attention上三角必须为0；BERT右侧可见权重为正；逐个核对T5源不含移除的7/8、decoder首ID0和最后目标EOS1。

来源：官方Tokenizers ByteLevel API（https://huggingface.co/docs/tokenizers/api/pre-tokenizers）；Transformers4.57.1 BERT/T5/GPT2文档；PyTorch2.9 Embedding；SentencePiece官方仓库。页面提供具体链接，网络仅用于资料阅读，运行保持本地。
