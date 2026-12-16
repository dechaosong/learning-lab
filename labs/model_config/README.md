# 从固定配置到模块与参数账本

对象是官方 `Qwen/Qwen2.5-0.5B`，固定 revision `060db6499f32faf8b98477b0a26969ef7d8b9987`。`config.json`保存该revision的全部字段，`provenance.json`记录官方原始来源、实现版本和本地SHA256；本地JSON排版归一化，哈希不声称是远端文件或权重哈希。

不下载权重或tokenizer，不安装Transformers，不执行预训练模型推理。CPU纯配置入口只需Python标准库；meta入口复用项目 `.venv` 的PyTorch。

```sh
.venv/bin/python labs/model_config/inspect_config.py --output runs/model-config/formula.json
.venv/bin/python labs/model_config/inspect_config.py --meta --tokens 128 --output runs/model-config/meta.json
.venv/bin/python -m unittest discover -s labs/model_config -p 'test_*.py' -v
node --test tests/model-config-architecture.test.cjs
```

`--meta`构造的是本站按照官方Qwen2模块布局写的PyTorch骨架，不是`transformers.AutoModel`。真实框架创建参数对象并传播shape，但meta张量没有数值存储；不证明数值前向、权重完整性、训练质量或设备性能。重复head引用同一embedding参数对象，独立检查默认去重计数和不去重的命名条目。全部参数必须是meta，防止不经意分配约0.5B实际权重。

依据配置声明的`transformers_version=4.40.1`，阅读官方该tag的`modeling_qwen2.py`确认缺省细节：Q/K/V线性层有bias；O、gate/up/down和head没有bias；RMSNorm只有scale；门控FFN是`SiLU(gate(x))*up(x)`后down；RoPE无可训练位置表。`use_sliding_window=false`，不能看见`sliding_window=32768`就说窗口注意力正在启用。代码不推断学习率、训练token数、数据许可或能力。

公式：D=896、Hq=14、Hkv=2、d=64、F=4864、L=24、V=151936。每层注意力`2D²+2D(Hkv*d)+D+2(Hkv*d)`，FFN`3DF`，两个RMSNorm`2D`。总计`VD+L*(attention+FFN+2D)+D`=494,032,768；embedding和head共享，不另加VD。不共享的反事实为630,167,424，不能声称与原检查点兼容。

KV载荷`2*B*L*T*Hkv*d*bytes`只计未复制K/V；BF16 bytes=2。权重载荷也只算参数元素，不包括激活、优化器、临时复制、分页/分配器或框架开销。max_position_embeddings是配置上限，不能单独证明任意32768-token任务质量。B/T变动不会改变参数总数。

独立验收包含微型配置的手算364参数、实际meta对象身份、Q/K/V及门控投影shape、全模型输出shape。`evidence/`如存在为实际运行的文本记录。学习作业：保留固定来源，选新的B/T手算KV载荷；修改Hkv或tie后清楚标注反事实，并解释为什么参数比不等于缓存比。

来源：[固定config](https://huggingface.co/Qwen/Qwen2.5-0.5B/raw/060db6499f32faf8b98477b0a26969ef7d8b9987/config.json)、[固定revision](https://huggingface.co/Qwen/Qwen2.5-0.5B/commit/060db6499f32faf8b98477b0a26969ef7d8b9987)、[官方Qwen2实现v4.40.1](https://github.com/huggingface/transformers/blob/v4.40.1/src/transformers/models/qwen2/modeling_qwen2.py)。模型仓库标记Apache-2.0；本目录只保存配置事实，未复制实现主体或权重。
