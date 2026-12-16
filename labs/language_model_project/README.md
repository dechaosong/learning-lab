# P.02 框架路线交付

新增范围是“可交给另一台普通电脑的文件包”，不重写 E.15/E.16 训练实现，也不把浏览器的212参数协议换成框架参数。保留浏览器基础结业路线；本目录提供独立CPU框架验收。

## 从已有实测成果打包

在仓库根运行，要求E.15的合成/自然文本160步与epoch恢复路径已生成原文件。默认位置为lab-runs/transformer/{synthetic,text,epoch-resume}。若尚没有，先按 [E.15指南](../transformer/README.md) 完成那些真实实验，不能用页面快照冒充checkpoint。

```sh
.venv/bin/python -m labs.language_model_project.build --out lab-runs/my-project/package
.venv/bin/python lab-runs/my-project/package/check_package.py --package lab-runs/my-project/package --out lab-runs/my-project/verification
.venv/bin/python -m unittest labs.language_model_project.test_package -v
```

两个入口都拒绝覆盖已有目标。builder仅复制列出的原创语料、冻结源码、真实日志和checkpoint，不扫描用户目录，不安装依赖，不联网。portable verifier只依赖包内src及已安装torch；可以把包移出仓库再执行。每份文件都有源相对路径、字节数和SHA；完整manifest不是数字签名。仅加载自己创建、来源可信的checkpoint，使用weights_only=True。

## 实测产物和独立再验证

本次最终包在 `lab-runs/language-model-project-v3/package`，共45个列明文件，2,561,782字节载荷；tar.gz信息见 `evidence/artifact.json`。包装审计中v1遗漏了可选扩展requirements文件，v2还缺其-r引用的核心requirements；v3补齐完整依赖清单后重新执行最终校验与仓库外解压检查。早期包和失败记录保留，v3为最终交付。二进制包在被忽略的lab-runs下，不进入课程源码；这不妨碍本机交付与按命令重建。

- 四个checkpoint重新评价与原160步报告差0；生成也逐项一致。
- 合成head-only/full、文本head-only/full均启动新Python进程，比较下一batch/loss/未裁剪grad/权重/AdamW/RNG，最大差0，门槛1e-7。
- epoch子项目是独立D16配置，保存于更新2后；续5步跨尾批、洗牌、StepLR，目标数20/80/80/20/80，lr .003/.0015/.0015/.0015/.00075。新进程及历史状态比较差0。
- 保留权重、batch和完成步数，只重置AdamW的负对照造成参数差.0042514876；错数据manifest被拒绝。独立测试另改文件字节、删文件、注入包外路径，均在模型加载前拒绝。

恢复检查包括真实更新，所以是有限新增计算；没有重复主640步训练，也没有重新计时作性能比较。仅承诺当前CPU/torch2.9.1环境，未测GPU/MPS/跨版本。

已实际把tar.gz解压到仓库外临时目录，以包目录为cwd再跑完整验证，全部通过。第一次误把虚拟环境解释器符号链接解析为底层系统Python，报缺torch；保留失败日志后改用原.venv/bin/python入口，未改包源码，成功记录见evidence/relocation.json。

## 质量不能被恢复成功遮盖

合成留出60目标：head-only NLL1.791159/正确率.233333，full1.196234/.75。全量生成0→1→…→7→EOS，head-only跳数。自然文本留出168目标：head-only NLL5.278256，full5.857914（更差）；各真实生成、train-only词表与UNK计数在包中保留。没有质量必胜门槛；“可复现退化”仍是有效项目交付。

## 适配扩展单列

包内optional有E.16源代码/全部报告/协议/requirements与模型身份文件；核对原报告列出的每个源SHA及protocol SHA，拒绝版本漂移。没有复制135M权重，也未重新跑四次适配训练。E.16的完成情况是此前真实CPU训练与新进程**推理重载**证据，不是当前核心包的训练恢复检查。完整可选运行说明随包 [PACKAGE_README.md](PACKAGE_README.md)，先显式准备锁定模型缓存与依赖，再执行。

每方法两档LR、32步×1样本，每trial96有效目标；各按validation选优后看test/retention。保持集严格格式得分0→2/6或4/6不能说保留能力提高；“2+2”回答从事实正确变2是明确退化。单个probe合并误差1.335e-4<2e-4不保证所有输入或量化合并等价；没有optimizer完整续训验收。

作业按包内答辩问题说明：身份、目标分母、标签shift、参数范围、真实失败、状态边界、未知。主结果文本保存于evidence，浏览器只查看摘要，不在网页运行Python或加载二进制权重。
