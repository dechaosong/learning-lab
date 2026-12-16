# 真实文本推荐与LLM重排（F.09 / F.10）

从仓库根运行，使用 [0.03](../../environment-setup.html) 的项目环境，以及 `requirements-labs-pretrained-macos.lock` 对应的可选依赖（无需 sentence-transformers 新包）。核心是普通电脑/Mac CPU，所有模型推理与MF训练在本地；GPU只是后续扩展，未测性能。网页中的切换读取已保存的真实记录，不会在浏览器运行这些模型。

## F09：准备来源并运行

```sh
.venv/bin/python -m labs.text_recommendation.download
.venv/bin/python -m labs.text_recommendation.download_data
.venv/bin/python -m labs.text_recommendation.run --out lab-runs/my-text-recommendation
.venv/bin/python -m unittest labs.text_recommendation.test_text_recommendation -v
```

前两条命令读取公开网络来源，其后离线。请先阅读 [MovieLens许可](https://files.grouplens.org/datasets/movielens/ml-100k-README.txt)：研究用途需致谢，原数据未经许可不能再分发，商业/营利用途需另行许可。本课程作教学研究，**没有把原始数据提交到课程**。论文致谢：Harper & Konstan (2015), *The MovieLens Datasets: History and Context*, DOI [10.1145/2827872](https://doi.org/10.1145/2827872)。不暗示GroupLens为本实验背书。

`download_data.py` 只从约5MB公开压缩包提取 `u.data`、`u.item`、`u.genre`、`README` 到忽略的 `.cache/datasets/movielens100k/`；不读取/提取人口属性文件。数据manifest锁定archive及四文件SHA；后续内容不符会拒绝。首次再现应检查许可与数据版本，不把“HTTP下载成功”当身份校验。

编码器是 `sentence-transformers/all-MiniLM-L6-v2`，Apache-2.0，revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`，约91MB权重，22,713,216可冻结参数。下载代码只获取10个固定非可执行配置/权重文件，核验LFS SHA或Git blob；模型卡和pooling配置保留。`AutoModel` / `AutoTokenizer` 均 `local_files_only=True, trust_remote_code=False`。

## 数据与训练协议

`run.py:PROTOCOL` 在执行时先写到新输出目录。固定用户ID≤120、物品ID≤400，并要求已知上映日期早于1997-11-01，得到386部。正反馈为评分≥4；低评分未用作显式负标签。训练截止1997-11-01、验证截止1998-01-01、测试截止1998-03-01，边界均UTC且右开，测试画像仍只使用训练历史。目录/文本是后来整理的快照，预训练模型也晚于数据；因此不声称完全符合1997年的可见性，更没有证明预训练无污染。

人为扣留ID%17==0的41条训练正反馈，用作受控物品冷启动，未删除物品文本。训练829对，验证1790对，测试953对。120个用户中只有43个测试用户有目录内正例；77个无分母单列。43个里33个训练无历史，所有方法统一热门回退；用户分层报告在 `test_user_slices`，不能把总体表现全部归因于个性化组件。147个物品无训练正反馈，混合自然缺少与人工扣留。长尾阈值只取训练计数；12个物品是把已编码向量直接置零以模拟表示缺失，未重新编码空字符串，不代表真实文本缺失分布。

真实编码：标题和类型文本→模型分词→`[B,T,384]`→attention-mask mean（包含有效特殊Token）→L2。batch16，上限64Token，超长报错；实际6402输入Token、最长28。用户画像仅平均训练正反馈物品向量，再L2归一；空历史使用热门。

比较方法：

- 热门：`log1p(train-positive-count)`。
- ItemCF：训练二元列向量余弦、对角线0，对历史相似度求和。
- MF：16维点积、BPR、AdamW decay=.001，lr .01/.03×3seed，每次100步×64对，共6次真实训练。正例从训练对有放回抽样，负例从有训练正反馈的物品中排除该用户训练正例；未知不是已知讨厌。归档结果中无训练正反馈物品打 0。当前复跑对有画像用户将这些物品设为负无穷，无画像用户仍按热门回退。不同seed的完整损失及验证结果全部保留。
- 融合：ItemCF/文本分数各转带平均并列秩的百分位，alpha网格0/.25/.5/.75/1。平均验证NDCG@10选alpha=.25；MF按三seed平均验证NDCG选lr=.01，同分取较小值。**两项选择文件写完后才打开测试评价**。

推荐屏蔽训练已知正例；当前每用户至少284个合格候选。若修改协议导致候选不足K，函数明确拒绝固定长列表，不用已见项补位。每个切片仍在完整候选列表上评价，只改变正例集合；切片互有重叠。宏平均只除有该切片正例的用户数，微平均除完整正例数，零分母为null。

结果不保证升级：热门macro Recall .114470、NDCG .300353，文本Recall .101319，融合 .108308；有画像的10个测试用户中热门Recall .093485、文本 .036939。160个无训练正反馈测试正例，文本命中3、融合0。保留不利结果，不再按测试选择alpha。

网页结果台可互斥切换“按物品目标”和“按用户训练历史”。用户切片直接读取已保存的 `test_user_slices`：有历史共28人，其中10人有测试正例、18人无评分分母，完整正例128；无历史共92人，其中33人有测试正例、59人无评分分母，完整正例825。两组宏平均分别除以10和33；它们按这两个分母加权后才还原43个有正例用户的总体宏平均。不能直接平均两个切片均值，也不能除以全部120人。

表中ΔRecall/ΔNDCG是同一切片“方法指标减热门指标”的绝对差，零分母仍显示“无分母”。有历史用户的真实文本Recall差为−.056547（约−5.655个百分点）；无历史用户全部方法按既定协议统一热门回退，差值为0不证明个性化能力等同。报告没有用户×物品交叉统计，页面不叠加两个维度，不据已有边际切片推算交叉结果。

## 工件、成本与恢复边界

本地输出包含协议、选择记录、embedding与身份绑定、选中MF seed11及绑定、逐用户划分和聚合report。原始输入/逐用户工件留在忽略的 `lab-runs/`，不复制进课程证据。绑定校验模型/文本/训练/目录/协议及载荷SHA；错误身份、篡改载荷、NaN均拒绝。实际写盘重载分数差0、120个完整列表一致。**这不是AdamW/RNG续训恢复**。

报告记录真实编码秒数、向量592,896字节、编码时完整进程RSS高水位；高水位不是纯模型增量内存。查询计时先120次预热，再360次顺序查询，保存全部ns与p50/p95；包含内存画像/点积/屏蔽/排序，排除加载、编码、磁盘、网络和并发。不能将极小本地计时换算成生产API SLA或货币成本。MF只做100步，不保证各模型达到充分优化。

最终便携聚合证据来自 `lab-runs/text-recommendation-v4/report.json`，见 [evidence/report.json](evidence/report.json)；权重和原数据不随报告分发。旧v1–v3只保留在本机过程目录，最终协议/结果未据测试调参。

## F10：真实模型、固定候选、全部失败

先按 [E16指南](../pretrained_adaptation/README.md) 下载固定135M snapshot（若已有则复用，不重复联网）。然后：

```sh
.venv/bin/python -m labs.text_recommendation.rerank --out lab-runs/my-real-rerank
.venv/bin/python -m unittest labs.text_recommendation.test_rerank -v
```

`rerank.py` 只读F04冻结的720排列请求，预先取0/143/359/719四个；同六候选、同偏好，相关项预定C/D。人工英文渲染topic/level便于小模型阅读，原始SHA和真实消息都记录；不称中文prompt原样复现。自由接口4×3seed、temperature=.7/top-k20/top-p.9、最多96新Token，无任何修复/重试/挑选。真实12次输出全部不满足JSON契约，NDCG按预定无效=0保留全部分母；共2700输入、900实际生成Token。

第二接口每排列一次真实前向，验证六标签在回答位置为唯一单Token，读其log概率和允许质量，归一后排序。它由宿主保证合法ID，不是模型生成JSON；4次平均NDCG .306574，四次首项均为输入第一项。没有生成解释，事实率null、覆盖0。不能把4/4宿主合法性对比0/12自由生成称作模型能力改善；两种任务和成本不同。

固定规则基线4/4与NDCG1仅说明此预设小规则任务可解；不是用户偏好的普遍真值。F10只研究固定候选重排，不推断全目录召回。所有原文、Token、采样seed、停止原因、耗时、独立审计见 [rerank-report.json](evidence/rerank-report.json)，源于 `lab-runs/real-rerank-v2`。权重前后SHA一致，未训练LoRA。适配只是课内可选设计分支，需新建独立情境数据与选择协议，不能重复利用已公开四排列后仍称最终测试。

## 独立验收

5个F09测试覆盖完整正例分母、零分母、已见屏蔽与不足K拒绝、并列秩、PAD均值/L2手算、缓存身份/篡改/非有限拒绝、真实3步MF预算与冷列覆盖。3个F10测试覆盖相同候选事实/不同排列、排名与空/伪造解释的独立口径、实际tokenizer前缀契约。Node测试核对网页记录选择、浏览器证据与保存报告一致、用户分母重组、热门回退和基线差值，不替代数学或模型运行。

源代码与聚合报告另经独立只读复算：F09热门43用户/953正例/116命中，F10全部无效JSON、允许质量及条件分布与排序均匹配。GPU、跨平台逐位一致、线上用户收益、扩大模型后的质量与适配收益均未验证。
