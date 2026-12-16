# G.17 离线类型化决策与冻结门控

本目录不调用Jev、LLM、网络或SDK，不读取密钥。fixture概率由作者编写，实际版本`offline-authored-v1`；官方示例里的`jev-1.13.0`不是本实验调用过的模型。活动文档于2026-10-29核对，来源/公式契约记在`reference-docs.json`，不是不可变官方文档快照。

```sh
mkdir /tmp/typed-decision-lab
python3 labs/typed_decisions/evaluate.py freeze --output /tmp/typed-decision-lab/policy.json
python3 labs/typed_decisions/evaluate.py evaluate --policy /tmp/typed-decision-lab/policy.json --output /tmp/typed-decision-lab/report.json
python3 -m unittest discover -s labs/typed_decisions -p 'test_*.py' -v
node --test tests/typed-decisions.test.cjs
```

输出文件必须不存在，避免覆盖先前冻结结果。`evidence/policy.json`和`evidence/report.json`是一次真实运行本地脚本的紧凑快照，没有临时路径依赖；不是模型推理证据。

## 数据与接口对照

fixtures.json：24条公开合成状态，validation/test/shift各8条，含Choice概率和单独Noul概率。labels.json独立记录人工设定的意图标签。完整数据公开，不宣称隐藏集或防恶意评测污染。

规则基线按catalog/summary关键词分支，否则manual，不伪造概率。json-fixture将同一手写Choice结果JSON序列化后解析；typed-fixture直接消费同一结构。后两者预测相同是预期结果，不能据此宣称真实结构化LLM与Jev一样好，也不能用规则在这组词面数据上的分数概括通用能力。

浏览器`assets/typed-decisions-data.js`包含同一公开数据；Node测试核对它与两份JSON一致。网页公式与CLI公式分别实现并交叉检查标准算例。

## 冻结规则与分母

候选confidence门槛0/.25/.5/.75/1；只用validation，要求观察错误0、接纳至少3条，再最大化覆盖，并列选较低门槛。得到0.5。文件保存拟合ID、数据/标签/选择器hash和候选统计。evaluate核对冻结身份与内容的一致性，不用测试标签选择门槛。

固定门槛0.5的结果：

| 分组 | 全部N | 接纳K | 错误 | 覆盖K/N | 接纳风险错误/K |
|---|---:|---:|---:|---:|---:|
| validation | 8 | 4 | 0 | 0.5 | 0 |
| test | 8 | 5 | 1 | 0.625 | 0.2 |
| shift | 8 | 5 | 3 | 0.625 | 0.6 |

完整报告另外给各门槛诊断曲线，K=0时risk=null，不能报告“风险0”。看过测试曲线再改策略须新设留出，不再把此test称作未见数据。这是作者设计的反例，不是总体可靠性估计；没有置信区间、小样本泛化或真实模型校准声明。

## 概率与confidence分别验收

- Choice：(p_max−1/n)/(1−1/n)，(.6,.3,.1)→.4；不是0.6，也不是经验正确率。
- Score：Σi·p_i；confidence=max(0,1−Σp_i|i−mode|/MAD_uniform)，MAD_uniform=(1/n)Σ|i−(n−1)/2|。在(0,.57,.43)上mean1.43/confidence.355。众数并列按官方示例代码取第一个，保留等级顺序。
- Noul：只返回yes概率noul，没有独立confidence。若应用另算|2p−1|必须标注派生量，本实验不冒充返回字段。

Noul目标为“是否manual”，binary Brier取平均(p−y)^2；它不单独隔离校准误差。固定三分箱报告平均预测概率与实际yes频率，ECE为按样本数加权的绝对差。test Brier0.013125，shift Brier0.64、ECE0.8；只是24条手写概率的计算结果。不得拿Choice的confidence当yes概率参与这项评分。

## 代码组合与权限

`compose`先判断需要写入则转人工，再做教学confidence门控，最后检查宿主允许工具；返回只读提议，没有执行工具或业务写入。高confidence不增加权限。0.5/.7等阈值是教学配置，不是任何真实领域的安全推荐。

未执行真实API、实际延迟/费用/Token测量、模型重复采样或跨分布可靠性验收。真实选做需先固定实际可用模型版本、问题与数据用途，显式授权外部调用，再完整记录全部失败；不能将fixture报告改名为Jev评估。
