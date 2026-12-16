# E.07/E.08：内部适配器与量化张量实操

Mac/普通电脑CPU，项目PyTorch2.9.1、Transformers4.57.1、PEFT0.17.0。没有下载权重、GPU、外部API。两项实验独立：官方随机小Llama的内部LoRA；原创2×4 NF4打包与PyTorch反向。不得合称“已运行完整预训练QLoRA”。

```sh
.venv/bin/python -m unittest labs.adapter_mechanics.test_adapters -v
.venv/bin/python -m labs.adapter_mechanics.run --out lab-runs/my-adapter-mechanics
```

输出目录必须不存在。依赖准备见0.03和项目可选依赖。源码的PROTOCOL记录实际步数、batch、候选、种子等；若改变预算，代码按配置执行并累计实际有效目标。固定模型结构与NF4小例不作为同一个可任意配置接口。

## E.07真实模块

LlamaForCausalLM随机初始化，D16/FF32/L1/Hq4/Hkv2/vocab13/context32，RoPE/RMSNorm/SwiGLU，无bias/dropout、无权重共享，共2,768参数。输入是原创mod8序列，前3位置BOS/步进/首数字作为prompt，labels设-100；后7数字+EOS共8个监督目标，官方模型内shift一次。18训练/6公开留出模板按起点隔离，符号和规则族共享。

四种模式：全参数2,768；只训head208；PEFT内部q_proj/v_proj LoRA112；gate/up/down LoRA288。r2/alpha4/drop0/bias none，A默认随机、B0；首步A梯度0而B有非零梯度。除full外，所有冻结参数无grad且前后SHA一致。requires_grad=False不等于包住整个前向的no_grad。

两档lr .003/.01 × 种子11/22/33 × 四模式＝24run；每run40update、batch6、1,920目标读取。AdamW β(.9,.999)/eps1e-8/decay0/global clip1；无调度，公共初值与批次hash按seed一致。所有固定条件公开比较，没有按验证选择候选/时刻，没有独立最终test；相同候选数不保证对每种方法都是最优搜索范围。

在随机底座上，内部LoRA没有预训练知识可调用。本次qv .003/seed33仅2/48留出Token正确，不能把少参数当成更好效果；同条件full18/48、head5/48、ffn6/48。这一现象不能外推为预训练适配无效，真实预训练对照见E.16。

每run保存真实PEFT adapter或完整model state，以及底座初始权重SHA、配置、协议、数据SHA。重新初始化同seed底座，先校验权重身份，再加载并比较全部6条留出logits；同进程重载最大差均0。LoRA merge最大差2.90573e-7，阈值预设1e-5；错误seed底座全部拒绝。未保存优化器/RNG，不提供训练恢复；也未验收跨库/跨设备格式兼容。

PEFT提示随机模型缺少外部config路径，无法自动推断词表是否调整；本实验词表13固定、config存于binding，不隐藏该提示。本课重载入口自行先重建并核对底座；不是宣称PEFT自动验证了所有底座身份。

## E.08实际存储和计算

复用网页公开NF4码本与2×4权重，块长4、每字节低/高半字节各存一个码。实际uint8载荷 `[63,138,241,197]` 共4B，两个float64尺度16B；反量化float64矩阵64B、共享码本128B另列。nearest采用本CPU浮点距离的首个最小值；未声称与bitsandbytes边界舍入/内核格式逐位兼容。

PyTorch真实计算 `X W_hat^T + (X A^T) B^T`，半平方误差，A/B float64。首步A梯度0、B非零，输入激活梯度非零；量化码/尺度不求梯度。SGD .05一步后，浮点合并输出误差2.42861e-17，再次NF4量化误差.01083267。重新量化改变了模型，不能保留原合并的等价承诺。

本机审计：bitsandbytes未安装，CUDA不可用；没有执行bitsandbytes、双重量化、paged optimizer、预训练4bit底座或GPU峰值。未安装不是所有Mac/CPU版本永远不支持；可选扩展要按具体OS/硬件/框架版本查官方支持矩阵并实际运行，不能凭`load_in_4bit=True`配置对象就宣布成功。

可选真实QLoRA验收需固定模型/数据/工具链，核查真实Linear4bit模块、packed storage与compute_dtype、训练参数清单/冻结梯度、实际目标分母、峰值口径、adapter绑定和重载/merge误差；不支持应明确记录跳过。本模块基础路径已完成，GPU扩展不作为Mac读者前置。

## 验证

4项Python独立检查：手算2,768/208/112/288参数、精确码载荷和零块、实际adapter回载/错底座拒绝、全部24run配对与目标分母。另测改成2步×3样本确实读48目标。报告：[evidence/report.json](evidence/report.json)，源码SHA含复用的E.15数据定义；原始adapter工件在运行输出目录，可随命令重建。网页读报告，不在浏览器调用PEFT。

参考：PEFT0.17.0 LoRA接口；QLoRA论文2305.14314；bitsandbytes0.43.3 Linear4bit用于机制/固定历史API说明，当前平台支持不能由该版本页面代推。
