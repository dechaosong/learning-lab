# 数学随查与Embedding桥接

先完成[0.03](../../environment-setup.html)，从仓库根目录运行：

```sh
.venv/bin/python labs/math_foundations/run.py --output lab-runs/math_foundations
.venv/bin/python -m unittest discover -s labs/math_foundations -p 'test_*.py' -v
```

使用仓库固定PyTorch2.9.1、NumPy2.3.5，CPU float64、单线程、固定数值，无数据下载/模型API。输出`report.json`按章编号保存完整结果；M.04另写`difference-scan.csv/.svg`。重跑会替换输出目录内本实验同名结果。数学边界如空均值、log(0)、零向量余弦以明确文字记录，JSON不写假数值或非法NaN。

## 保留与深化的范围

M.01–M.04、M.06保留既有完整讲解、控件和全部题目，只补大纲要求的代码映射与迁移证据；B.09和M.05是深化。实操并不重复实现所有网页功能，而是核对七个具体、可独立验收的缺口。

| 章节 | 输出 | 独立检查及边界 |
|---|---|---|
| M.01 函数、下标、求和、指数与对数 | 平方项[1,0,1]，循环/数组均值2/3；有效均值5、权重均值6.5；0.8 的 5000 次幂、逐次连乘与 log 和 | 明确有效集合/权重和；空分母未定义；浮点下溢0不表示数学概率0 |
| M.02 向量、范数、点积、夹角 | 相同点积1但余弦1与1/√2；三维与二维距离表 | q=[0,0,1]，A=[0,0,−1]，B=[.1,0,.9]；删后轴造成近邻逆序，不当成语义事实 |
| M.03 矩阵乘法、转置、张量形状与轴 | X[2,3]、W[4,3]、Y[2,4]；标量/NumPy/Linear及列样本四路对齐 | 预先装入相同权重，不比较随机初值；保留非方形报错和方形静默错值 |
| M.04 导数、偏导与梯度 | f=x³−2x+1在1.3处h=1e−1…1e−16的前向/中心差分误差、CSV、SVG | 解析导数3.07；记录舍入回升而非要求单调；q的η=.1下降到1.16、η=1升到8 |
| M.05 链式法则、Jacobian与反向累加 | 原页2→3→1函数的torch.func.jvp/vjp、种子0/1/−2、独立差分 | 不构造完整Jacobian；Jd=[3,3,6]、Jᵀc=[9,3]、对偶标量15；种子不改变F=2.5 |
| M.06 概率、条件概率、独立性与Bayes | 四格双向条件、两种先验后验、三个token的条件乘积和log和 | 使用Fraction独立检查；.5×.25×.8=.1不需要独立假设；零前缀比值未定义 |

M.04图横轴是log10(h)，从−1到−16；纵轴是绝对误差的对数刻度，蓝色前向差分、橙色中心差分。若误差恰好为0，画图地板为1e−16，仅为显示约定，原CSV不修改实际误差。图由标准库直接输出SVG，不需要额外绘图库或在线服务。

## B.09 Embedding与表示学习

严格复用网页8行二维表、8条训练三元组及8条已知ID留出三元组。实际`nn.functional.embedding`训练查表，另以`nn.Embedding`检查重复ID和新ID错误。SGD η=.6、τ=.5、λ=.02，目标为mean二选一对比loss加`.02*sum(E²)/(2*16)`，100次有效更新，每次8三元组/24次查表出现。无衰减分离、动量、padding_idx、max_norm、频率缩放或稀疏梯度。报告初始梯度的独立逐角色累加参考。

额外查表核对：索引[2,2,5]与one-hot@E相同；上游[[1,2],[3,4],[−1,.5]]在第2行累为[4,6]、第5行为[−1,.5]。这个重复ID探针无正则，不能把训练全表L2贡献混入其“未读取行梯度0”结论。若开启scale_grad_by_freq或padding_idx，必须重写预期。

每次评价固定候选8个ID、排除自身；点积与余弦分开计算，得分相同选择较小索引。保存完整邻居ID、行为组Top1（同奇偶组）、主题Top1（同相邻编号主题）、8条留出边严格胜出数与并列数。不按结果删除失败项、改变候选或选择训练步数；100步预先固定。留出只是公开教学评价，不能称为现实盲测。输入表训练后各行非零，余弦评价无需补零规则；数学零余弦另明确未定义。

新ID任务单独声明I(id8)：主题户外、行为夜行组。直接查8行表应抛越界；不能拿“已知ID的新边”结果宣称能表示新ID。替代方案用已知ID的主题one-hot特征，最小二乘拟合到学到的Embedding，再输入I的主题特征。拟合只读取已知8行；I的行为标签仅用于评价。A/B共享同一主题特征且行为组不同，所以这个编码器必给二者同一输出，无法恢复全部行为区别。这是受限特征编码器的反例，不是文本语义编码器，也不是完整冷启动基准。

报告另保留共同90°旋转的点积/目标不变误差，以及τ=.25/.5/1在同一初始表上的loss和梯度norm。温度对容易与困难三元组的梯度影响不同，不以一个norm替代逐例解释。网页原手工坐标/训练/故障交互全部保留。

## 独立交付

1. 解释每个公式的索引、收缩轴、有效分母与单位；针对一个未定义边界写出拒绝或报告方式。
2. 不读取生成结果，手算投影逆序、非方形Linear首行、M.05的JVP/VJP；再用实际报告校对。
3. 指出同一Embedding训练为什么可以改善行为评价、同时降低主题评价；给出新ID方案的输入限制，而不是把生成向量等同于泛化成功。
4. 更改一个不参与原题的输入重新预测，再复算；不要仅运行测试或复述默认答案作为掌握证据。

## 官方依据

- [PyTorch2.9 Embedding](https://docs.pytorch.org/docs/2.9/generated/torch.nn.Embedding.html)、[cosine_similarity](https://docs.pytorch.org/docs/2.9/generated/torch.nn.functional.cosine_similarity.html)。
- [torch.func.jvp](https://docs.pytorch.org/docs/2.9/generated/torch.func.jvp.html)、[autograd.grad](https://docs.pytorch.org/docs/2.9/generated/torch.autograd.grad.html)。
- [NumPy广播](https://numpy.org/doc/stable/user/basics.broadcasting.html)、[Deep Learning概率章节](https://www.deeplearningbook.org/contents/prob.html)。
- [SimCLR原论文](https://proceedings.mlr.press/v119/chen20j.html)：图像增强、编码器、投影头与批内对比不同于本查表实验；没有复现或引用其性能作为本实验成绩。

历史记录中 M.01 的 `direct_product` 对应 `0.8**5000`。现在运行时用 `power` 标明这项幂运算，另列逐次舍入的 `loop_product`（约 1e−323）和 `log_product`（约 −1115.717757）。

保留的 CPU 运行记录：[完整数值报告](evidence/report.json)、[紧凑汇总](evidence/summary.json)。源代码身份与环境见报告元数据；这些是固定教学样本证据，不代替浏览器或学习效果验收。
