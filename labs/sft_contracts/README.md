# E.05/E.06：真实模板、collator与监督位置

普通电脑/Mac CPU，无GPU、外部模型API或远程训练。依赖项目可选环境 `requirements-labs-pretrained.txt`：实际PyTorch2.9.1、Transformers4.57.1。复用E.16缓存的固定SmolLM2-135M-Instruct tokenizer，revision `12fd25f77366fa6b3b4b768ec3050bf629380bac`，使用前核对3个tokenizer文件SHA。**不加载该模型权重**。若尚未获取缓存，按E.16下载指南准备公开快照（该指南会同时下载约269MB权重）；离线阅读保存的报告不需下载。

从仓库根运行，输出目录必须不存在：

```sh
.venv/bin/python -m unittest labs.sft_contracts.test_contracts -v
.venv/bin/python -m labs.sft_contracts.run --out lab-runs/my-sft-contracts
```

数据为两份原创英语颜色对话，第一份没有system，因此模板自动加默认system；第二份显式system且两轮assistant。固定模板只读取role/content，tool_calls、tool_call_id不会被保真序列化。原始模板渲染的丢字段证据保留，同时本课验证器拒绝工具字段、空回答和不符合本课文本契约的角色次序。拒绝是本课契约，不是所有模型禁止工具消息。

## 监督契约

完整序列 `add_generation_prompt=False`。每个assistant的前缀通过此前messages + `add_generation_prompt=True`获得，逐ID检查其确为完整序列前缀；assistant结束位置用包含当前回答的完整模板前缀确定。只在通过两项前缀检查后标记区间。对其他模板，拼接token可能不一致，代码会拒绝而非猜边界；不能用搜索正文中的某个role字符串来找监督位置。

本次assistant正文、EOT和末尾换行参与监督；角色头不参与。单轮37输入位置中目标[34,37)共3；多轮46位置中[22,27)、[41,46)共10；只训最后一轮则5。历史user/system仍作为上下文。右padding只按真实长度设attention_mask=0、labels=-100；即使pad ID恰等于EOS，也不按ID抹掉有效结束符。

直接apply模板与渲染后 `add_special_tokens=False`再编码相同。这个锁定tokenizer用`add_special_tokens=True`也未增加ID，因此没有伪造“必然双BOS”；另保留手动额外加BOS造成序列变化的故障，首ID变为[1,1,...]。空回答即使能生成EOT/换行目标，也由验证器拒绝。若截断到第一回答之前，剩余0目标，应拒绝样本而非当作完成一次0损失更新。

## 实际模型与loss

损失实验另建官方GPT2LMHeadModel随机小配置：宽8/1层/2头/上下文128/词表49152，无dropout，CPU FP32。只是复用真实token ID作为结构测试输入，**不是SmolLM模型推理、预训练GPT2或SFT效果实验**。模型内部shift一次；独立显式logits[:,:-1]与labels[:,1:]的CE对账，最大差1.90735e-6。两个样本3/10目标，token mean10.802534、sample mean10.799477、错误double shift10.809014；随机模型的数值高低没有回答质量含义。

每目标loss在report逐位置公开。忽略直接loss不切断路径：样本0输入位置3的下一label为-100，对应logit直接梯度0，但该位置embedding激活梯度范数0.000822365，后续目标通过causal attention仍依赖它。这里只做前向和反向，不执行optimizer.step；实际参数适配及保持能力/退化到E.16按同一目标评价。

4项Python检查验证实际模板/字段、位置padding、1+3目标的独立梯度权重、内部shift与prompt梯度；网页只读取保存数值。token mean按3/13和10/13加权样本，sample mean各1/2；另有可手算损失[1]与[3,3,3]得到2.5与2。改变序列长度、EOS策略或历史监督，应保存新契约，不能直接比较旧训练loss。

[evidence/report.json](evidence/report.json)包含源码摘要、输入messages、逐ID监督、原始工具序列、故障拒绝、batch、config及loss。网页JSON是这一报告的镜像。真实文本泛化、工具模型兼容性、GPU、训练恢复未在本模块验证。
