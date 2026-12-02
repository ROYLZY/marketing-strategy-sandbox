# 数据字典和交接契约

默认案例由代码中的 `makeCase` 生成，类别为 `synthetic`。金额使用原币金额，前端显示时才舍入。允许小数点击和订单期望值。

| 字段 | 类型、单位或解释 |
| --- | --- |
| `scenarioId` | portfolio 为当前默认组合；历史快照保留原标识 |
| `budget`、`currency`、`days` | 计划预算、CNY 或 USD、天数 |
| `goal` | max_gmv 或 min_stress_cpa |
| `roasFloor`、`utilizationFloor` | 压力 ROAS 下限倍数、利用率下限百分数 |
| `pressure` | CPC 上调百分数、CVR 和容量下调百分数 |
| `pools[].id` | intent_search、discovery、retargeting，固定顺序 |
| `pools[].cpc`、`aov` | 每次点击成本、每单成交额，使用案例币种 |
| `pools[].firstCvr`、`nextCvr` | 两段转化率百分数 |
| `pools[].firstCapacity`、`capacity` | 优质段最大点击、总池最大点击 |
| `pools[].min`、`max` | 各池计划额下限、上限 |
| `lines[]` | 品线配置，1–8 条，包含唯一 ID、名称、预算与容量占比、CPC/CVR/客单价系数。占比分别合计 100% |
| `plans[].weights` | 三池分配百分数，合计 100% |
| `decision` | 方案 ID、选择理由、指标及复核条件 |
| `results.rows[].base`、`stress` | 两情景及池级明细。组合模式附各品线结果。输出 CVR 和利用率用小数比例；未定义比率为 null |
| `results.rows[].failures` | 未通过的计划约束与压力护栏 |
| `budgetBaseline` | 选中方案的池级 `planned` 与 `estimatedSpend`，含预算、币种、周期及模拟归因标识；组合模式补充 `productLines` |

JSON 带 `schemaVersion`、`modelVersion`、`runId`、`dataKind`、`scenarioId`、`period`、`currency`、`assumptions`、`evidenceRefs` 和 `limitations`。导入以模型版本和输入为依据重算，结果副本供人工比较。CSV 供阅读和对照，复现用 JSON。优化器只读取计划分配来创建预算基线，增量模型参数独立提供。没有选择方案时基线为空。

组合模式使用模型与快照版本 1.1.0。支持载入 1.0.0 历史快照。
