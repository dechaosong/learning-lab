# I.02 实测证据

`formula.json`是固定Qwen2.5-0.5B配置的纯整数推导；`meta.json`是PyTorch2.9.1下真实构建本站meta模块骨架并传播[1,128]输入形状的结果。唯一参数494,032,768；不去重命名参数计630,167,424；embedding/head实际同对象；全部参数is_meta=true；输出shape[1,128,151936]。

Python5项测试与Node5项测试通过，覆盖独立微型364参数手算、共享对象、GQA形状/缓存比、无效配置和快照哈希一致性。没有下载官方权重、tokenizer或安装Transformers；没有验证官方预训练数值、质量或性能。公开来源和固定revision见报告provenance。
