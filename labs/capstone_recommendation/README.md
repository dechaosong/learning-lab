# P.01：从浏览器项目到真实写盘与新进程恢复

核心数据是原项目的原创合成数据，不下载真实用户资料。复用且不修改 `assets/small-recommender-project-core.js` 的真实计算：28参数MF做400次同步梯度更新，48个已成熟曝光训练5参数BCE排序器200步，冻结标准化、精确索引、召回并集与MMR。三维内容向量是作者给定的特征，不是LLM、embedding模型或语义生成结果。

## 普通电脑 / Mac 入口

只需Node，不安装包、不联网、不需要GPU。在仓库根目录运行，输出目录须不存在：

```sh
node labs/capstone_recommendation/experiment.cjs --output lab-runs/my-p01-processes
# 也可分开观察真实退出和续跑
node labs/capstone_recommendation/run.cjs --output lab-runs/my-p01
node labs/capstone_recommendation/run.cjs --output lab-runs/my-p01-crash --crash-after-mf200
# 上一条预期退出75；已保存真实MF200状态
node labs/capstone_recommendation/run.cjs --output lab-runs/my-p01-crash --resume
```

进程实验按 full0 / crash75 / resume0 / reload-complete0 执行，每个子进程30秒上限。新进程从MF200继续到400，重新建立派生索引和排序特征，完成排序训练、召回、重排、全部方法比较。完整报告与不中断运行逐项相同；再加载已完成checkpoint不重复训练或增加服务工作计数。

## 固定协议与工件身份

`run.cjs`中的`PROTOCOL`在运行前冻结：原始默认配置、normal时点过滤、MF400、rank200、观测成熟时点50、全部6个固定请求与10个方法/消融。没有依结果调超参或选最好的一次。保留浏览器原八阶段交互、未来信息污染、零初始化和冷启动反例；脚本主路径使用合法normal快照。

`p01-checkpoint/v1`含完整训练/派生状态；绑定core源码、运行器源码、协议和数据hash，并有整个payload校验和。输入hash覆盖目录、历史、迟到事件、曝光及评价请求；报告另外保存MF参数、索引、排序参数与标准化mean/sd的身份链。写临时文件后rename替换，不宣称已验证断电fsync或恶意修改者认证。

修改数据/代码/协议后不能直接续用旧checkpoint。上游表示重建并继续更新会清空派生index和ranker；带旧modelId的索引在服务前拒绝。修改MMR目标或候选集合也应重新开始重排，而不是沿用旧半成品列表。hash一致只说明这些输入和工件相同，不证明真实用户收益。

## 实际结果与独立分母

MF loss从.693448降到.206273，排序BCE从.693147降到.545886。最终流水线的宏Recall@3=.4、NDCG@3≈.326186；热门基线分别.5/.387501，完整候选排序约.5/.432760。这里不宣称更复杂方案一定胜出。

6个请求全部报告：5个有正例进入宏Recall/NDCG，1个零正例显式null而非偷偷记0/1；1个冷启动单独切片。冷启动最终B/A/D，正例A排第2，Recall=1，NDCG=1/log2(3)≈.630930。它用明确的热门回退，不捏造新用户MF向量。

Q1完整正例是C/E。故意从候选池移除E，仍以2为召回分母；最终C/D/G只能Recall=.5，不能把“候选内命中全部”写成100%。标准库之外的Node独立公式逐请求重算所有10方法的Recall/NDCG，误差0。原core的解析梯度、时点、重排与训练测试仍是另一层证据。

`noContent`会按原协议重新训练去内容特征的排序器，不能只在已训练模型上把输入清零就声称是同一个消融。`fullRank`的候选工作量更多；比较必须同时列成本口径。逻辑点数/项读取不是毫秒，也不是整个进程内存。

## 验证和迁移

```sh
node --test tests/small-recommender-project.test.cjs tests/capstone-recommendation.test.cjs
```

新增测试包括独立完整分母、真实文件恢复、校验和污染、输入身份变化、完成状态幂等与派生索引拒绝。实际子进程崩溃实验单列在`evidence/recovery.json`，不是把JSON stringify称作跨进程恢复。

迁移时加入一个新用户和一个没有交互的新物品，先冻结可见时点及回退，再计算冷启动分母；上游再训练后验证旧索引拒绝。扩展真实标题编码与MovieLens子集请转[F.09实操](../../text-recommendation-lab.html)。该扩展有独立数据许可与缓存规则；这里不复制MovieLens原始数据、人口属性或每用户工件进可再分发核心包。

证据是原创极小数据上的机制验证，不是离线大样本排名结论、线上A/B或真实用户偏好证明。参考：[Google推荐课程](https://developers.google.com/machine-learning/recommendation/overview)。
