# I.10–12：普通电脑上的真实推理循环

主路径仅需仓库 `.venv`（PyTorch 2.9.1、NumPy 2.3.5、Python 3.12），CPU单线程。无需GPU、HTTP端口、下载权重或外部API。必须从仓库根目录运行：

```sh
.venv/bin/python -m unittest labs.inference_service.test_service -v
.venv/bin/python -m labs.inference_service.run --out lab-runs/inference-service
.venv/bin/python -m labs.inference_service.capstone --out lab-runs/inference-service/capstone
```

`run`约42个极小服务循环；`capstone`固定200更新、1600个采样样本读取、7个服务重复。耗时随电脑变化，不能保证课程存档中的延迟。读代码和保存记录即可先完成机制核对；真实复现需要实际运行并保存自己的结果。

## 文件与证据身份

- `service.py`：单进程真实请求队列、准入、逐token前向、取消/拒绝/未完成清理。
- `run.py`：随机权重seed73，6配置×7配对重复，保存全部原始事件与统计。
- `capstone.py`：同配置单独训练，留出评价、实际训练张量账本、训练后服务测量。
- `test_service.py`：缓存、独立容量例子、生命周期和保存证据算术检查。
- `evidence/report.json`：完整42次服务运行、特殊生命周期、截止负例、环境、权重摘要。
- `evidence/proposal.json`：训练曲线、验证、预算、7次训练后服务运行和预设门槛。
- `evidence/source-sha256.json`：历史记录生成时的源码哈希。后续 service.py 在准入前拒绝同批重复 ID，并修订存储说明。原记录及其哈希保留，原六条请求的 ID 各不相同。
- `ARCHITECTURE.md`：I.12可复核方案。

模型来自 `labs.transformer.decoder_lab`，只读复用。D32/H4/L1/FF64/context32/vocab13，10,336参数；它不是预训练语言模型。I.11用随机权重，I.12用固定200步训练后的不同权重。不要跨实验拼接质量与速度。

## 测量协议

6请求一次burst，全部入队后才执行；输入长度3/5/2/4/3/6，输出固定4/6/8/4/6/8，共36token；greedy且故意忽略EOS固定输出量（增量处理53个输入位置，完整重算238个）。slots1/2/4表示活跃请求上限，实际模型仍串行逐请求计算，不是tensor batching。先两次完整预热，再7轮配对重复，slots顺序固定1/2/4、cache顺序交替。这仍可能受顺序/系统漂移影响。

时钟：`perf_counter_ns`，提交前到全部清理后，包含分词、队列、准入、模型、argmax、事件记录、释放；排除模型创建和JSON写盘。CPU调用同步，单线程；无网络或GPU异步同步问题。每run约毫秒级，Python与记录开销占比不能忽略。`model_ns`包括执行器事件与argmax，是执行跨度，不是纯kernel时间。

TTFT=首token−提交，存档E2E=进入清理−提交，TPOT=(末token−首token)/(输出数−1)，少于2token未定义。summary的TTFT/E2E/TPOT均先取每run请求均值，再跨7run取中位数，不是p95。吞吐为完成请求token/完整观察窗口；全部已发token另列。截止/取消的`e2e_ns`只是观察到终止状态的跨度，不能当成功完成延迟。

正常42run均6完成、36token，并检查输出一致；另有保存的完整prompt命中、取消、未知token拒绝和max_dispatches=2截止记录。截止记录6未完成、2已发token、0完成token。不得删除未完成请求来改善完成率。

## 内存和框架边界

16个逻辑预留块，每块4token；请求预留ceil((prompt+max_new−1)/4)块，结束归还。实际K/V在Prefill时为共享QKV底层存储的非连续视图，增量Decode用torch.cat拼接新张量，不是PagedAttention；预留块也没有分配对应KV内存。`peak_live_kv_logical_bytes`是每次调用后活跃请求持有的实际KV张量逻辑字节，不含临时/重复张量、分配器、RSS、prefix缓存。无cache路径为0并不意味着前向不产生临时KV。

prefix cache只保存最多2个完整prompt的克隆KV和末logits，限定同次serve/同模型，无部分匹配；prefix逻辑载荷单独计数。相同提示、不同ID可命中，活跃引用和前缀池可能指向同一份克隆。R1首词时按引用为2304 B，去重逻辑KV为1536 B，按底层storage去重为1920 B，均不含logits。性能主实验关闭prefix cache。没有实现抢占恢复、网络服务、分布式worker或官方vLLM trace。

## I.12评价与限制

固定mod8数据：18训练/6验证模板，按起点隔离；180/60个next-token目标。一次shift，模型全参数AdamW，200步、batch8、lr .003、warmup10、矩阵decay .01、一维不衰减、clip1。15/15参数张量改变。有验证集而没有独立最终test，也没有调参搜索；验证不能被称为自然文本泛化。

训练checkpoint保存于输出目录，但本模块没有新增新进程恢复检查；E.15的恢复证据不能自动覆盖该文件。训练后服务只清grad/关闭梯度，Python进程仍持有optimizer，因此权重+KV预算不是RSS。GPU显存、通信、vLLM、生产负载均未测，均为可选扩展。

官方阅读：
- https://docs.vllm.ai/en/latest/design/arch_overview/
- https://docs.vllm.ai/en/latest/design/prefix_caching/
- https://docs.vllm.ai/en/latest/benchmarking/
- https://docs.vllm.ai/en/latest/features/disagg_prefill/
- https://arxiv.org/abs/2309.06180
- https://arxiv.org/abs/2205.14135
- https://arxiv.org/abs/2211.17192

官方文档于2026-10-29读取，latest不是版本锁。本实验仅借用概念分工，未声称运行官方引擎。
