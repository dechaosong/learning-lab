# D.05–D.08：把Attention公式接到框架

普通电脑 / Mac，Python3.12、PyTorch2.9.1、CPU float64、1线程；无网络、外部模型、新依赖或GPU。固定小张量，通常数秒以内。这不是语言能力训练或内核性能测试。

```sh
.venv/bin/python -m unittest labs.attention_foundations.test_attention -v
.venv/bin/python -m labs.attention_foundations.run --output lab-runs/my-attention-foundations
```

输出目录必须是新的。实际记录见[evidence/report.json](evidence/report.json)，含原始数组、输出、误差与源码身份。修改输入后不要覆盖旧报告。

## D.05：Q/K/V都有梯度，Softmax沿Key轴

Q[2,3]、K[4,3]、V[4,2]，得分[2,4]、输出[2,2]，故意选非方形避免把Tq与Tk混淆。设P=softmax(QKᵀ/√3)，上游U=∂L/∂Y，目标L=ΣYᵢⱼUᵢⱼ，U为固定公开矩阵。

- ∂L/∂V=PᵀU。
- G=∂L/∂P=UVᵀ，每行Softmax反向为P⊙(G−ΣKey(P⊙G))。
- 再除√3后得到QKᵀ的梯度D；∂L/∂Q=DK，∂L/∂K=DᵀQ。

程序将这组解析式与显式矩阵autograd、官方SDPA梯度和一个坐标中心差分互查。官方前向差5.55e−17、梯度差1.11e−16；q[1,2]差分约.3132836135。错误沿Query轴softmax仍能产生同shape输出，但最大差约.749687；行概率不再代表各Query自己的候选分布。

这些是中间激活梯度；若Q=XWq，还需继续乘到X和Wq。高Attention权重不是某token对任意最终输出的因果贡献证明。

## D.06：逐头、合并张量与官方模块同一函数

两批、3个Query、5个Key、2头、每头2维、模型宽4。逻辑行向量投影为XW；`nn.MultiheadAttention.in_proj_weight`按[out,in]存放，因此写入Wqᵀ/Wkᵀ/Wvᵀ，output投影也写Woᵀ。

先`[B,T,H*d] → reshape[B,T,H,d] → transpose[B,H,T,d]`；头输出反向transpose再reshape沿特征拼接。固定seed71、同一组非对称参数：逐头与合并、官方MHA输出差都5.55e−17。直接reshape成[B,H,T,d]使最大差.019732，形状本身不能抓到错误。独立哨兵数组中正确第1头第0词为[2,3]，错reshape却是[6,7]。

本例没有bias、dropout、mask或训练。不同query/key长度只表示cross-attention来源不同；每个Query仍必须在自己的5个Key上归一化。

## D.07：先写可见关系，再翻译API

当前PyTorch2.9：SDPA布尔True表示允许；MHA的布尔attn_mask True表示禁止。本实验用恒等投影证明取反后差1.11e−16，忘记取反差3.489394。不能只看参数名相似就复用同一个mask。

把文档[0,0,1,1,1]pack成一行时，需要`相同文档 AND j≤i`。前一文档的V加100后，后一文档输出在隔离mask下差0；只有普通三角mask时会变化。label同样要屏蔽每篇的首token：[-100,1,-100,3,4]右移后3个有效目标。Attention隔离不自动删除跨文档next-token监督。

已有3个缓存位置、新增2个Query时，Query绝对位置为3、4；正确2×5 mask为[1,1,1,1,0]、[1,1,1,1,1]。本版本SDPA `is_causal=True`对非方形采用左上三角，不能直接表示这个缓存布局；实测错用输出差1.013979。显式绝对位置mask与完整前向差0。

只屏蔽padding Key后，无效Query仍可能读取合法Key而输出非零。3个有效输入通常只有2个内部next-token目标；有没有额外BOS/EOS仍要按实际协议重新数。

本机CPU2.9 SDPA全屏蔽行返回0；直接softmax全−∞则NaN。本显式参考拒绝空支持，网页的归零策略另有契约；不把当前后端结果推广为所有版本或第三方实现承诺。SDPA的dropout由显式参数控制，本实验始终传0；外层eval不能替一个错误的非零参数自动关闭它。

## D.08：四维RoPE与缓存位置

按相邻配对(0,1)/(2,3)，频率为1和.01，基数10000。q位置5、k位置2，旋转点积−6.1544236858，等于qᵀR(−3)k；两位置同时加11保持该点积，q范数始终√30。固定浮点容差1e−12，不据此宣称无限精度。

half-split配对(0,2)/(1,3)是另一坐标约定。先用[0,2,1,3]重排坐标再旋转、再还原，与相邻配对逐项相同；直接换配对而不变坐标会使点积变成−15.4793768156。真实模型切换约定还须匹配投影权重的坐标布局，不能只改rotate函数。

5位置完整因果前向与“缓存前3个、追加后2个”的输出差1.11e−16。错误把追加Q/K的位置重置为0/1，在保持同一正确mask的情况下仍差.254526，隔离出了位置错误而非可见性错误。

这只是4维、一头、固定频率的局部算术。相对位移恒等式不证明模型能泛化到更长上下文；窗口、外推、插值和真实任务评价回到H.05。

## 迁移验收

改Tq/Tk和一个上游梯度后，先手写shape与一项预期，再比较实现；故意漏转置或翻错布尔mask，必须得到明确失败。为两篇变长文档分别画attention边界与label边界。把缓存前缀3改成4，重新生成Query绝对位置，不能手改shape后沿用旧mask。每项报告正确不变量、错误对照、误差和版本。

官方依据：[PyTorch2.9 SDPA](https://docs.pytorch.org/docs/2.9/generated/torch.nn.functional.scaled_dot_product_attention.html)、[PyTorch2.9 MHA](https://docs.pytorch.org/docs/2.9/generated/torch.nn.MultiheadAttention.html)、[RoFormer v5](https://arxiv.org/abs/2104.09864v5)。公式与固定张量案例为本课程实现，不复现原论文训练。
