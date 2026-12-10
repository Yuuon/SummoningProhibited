# 四案现场材料核对隔离对照

| 原表行 | 原包 SHA-256 | 材料 | 独立前置 | 现场结论 |
| --- | --- | --- | --- | --- |
| `outsider.r09`，`S9:Y9` | `5042391238794e9537c11c59f3291db06b0264882c4cd7cc654dceac81af598f` | `receipt`、`order` | — | `chain` |
| `trend.r06`，`CU6:DA6` | `2036a281f2b50b23d20e932c192c41f299c6795f28eb19dd2c9fc1d7c4516519` | `order`、`print` | — | `private` |
| `uprising.r09`，`AY9:BE9` | `3e38ccb6641b210dd10c5cdb69a1b001cf26dd37651eba17c34a22dcbb4e7daa` | `id-a`、`id-b` | `clean` | `cross` |
| `pursuit.r09`，`DC9:DI9` | `4fb3a8b0f5e20c56e963cc52f85a31eaac058bdf8cf15c4169e781f9e4644113` | 依次 `id-a`、`id-b` | 依次 `tags`、`past` | 依次 `past`、`now` |

`compare` 从公开命令取得当前修订、对象和所呈材料 ID，重查本人在场、已核身、已开谈、材料出处、独立前置和排除项。成功按原动作扣时，记为 `compared`；《追杀》第二次出示须有第一次的有效核对记录。核对后仍须另行取得本人同意，并确认零时送还。第 31 时发起核对而触发第 32 时失败时，四案均无该动作的结论、同意或报告。

## 定向对照

| 原表行 | 历史路线 时间／分数 | 先搜材 时间／分数 | 原拒绝与恢复 |
| --- | ---: | ---: | --- |
| 异类 R09 | 12／98 | 11／100 | 两件齐备仍可只凭回执质询；`chain` 关闭该项 |
| 潮流 R06 | 11／100 | 9／104 | 开谈后即能选择公开质询；私下核对成功关闭该项 |
| 以下犯上 R09 | 11／100 | 10／102 | 读过 `bait` 可继续以 `stub` 排伪；`clean` 关闭混件速劝 |
| 追杀 R09 | 12／98 | 11／100 | `past` 后仍可只拿筛选卷宗催离；`now` 关闭该项 |

四行均实际提交一次拒绝并重新加载。原拒绝事实继续约束同意和送还。另逐案验证单一身份来源、未开谈呈证、伪造目标或材料、错地、缺席、过期修订及超过行动预算，非法提交不推进。旧、新固定读取器逐步核对证据出处、短拍、同意人及报告，读取和回顾保持各自的存档字节。

| 行 | 地点 | 有向边 | 动作 | 同意 | 热点 | 短拍 | 卡片 | 关系线 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `outsider.r09` | 4 | 6 | 10 | 1 | 11 | 8 | 6 | 4 |
| `trend.r06` | 3 | 2 | 10 | 1 | 7 | 8 | 6 | 3 |
| `uprising.r09` | 3 | 2 | 11 | 1 | 8 | 9 | 7 | 5 |
| `pursuit.r09` | 3 | 2 | 12 | 1 | 8 | 10 | 8 | 6 |
| 合计 | 13 | 12 | 43 | 4 | 34 | 35 | 27 | 18 |

## 复编与复跑

`node tools/story-migration/material-check-comparison.mjs CANDIDATE_DATA NEW_OUTPUT_DIR` 按固定原包及原表校验源字节。输出逐动作、边、地点、热点、证据、短拍、回执、卡片及关系线的源映射。核对动作还分别标出材料、依赖、开谈和结论的原 JSON Pointer。两次独立编译文件逐字节一致，清单 SHA-256 为 `0545b5dd0d57afb7ffa23698462c359a79abd78d36fb95a0987660a925f4094a`。

`test/material-check-comparison.test.mjs` 的 `MATERIAL_CHECK_OUTPUT` 指向输出，`WORLD_COMPARISON_SOURCE` 指向原包目录，`WORLD_FIXED_CONSUMER` 指向 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 的 `tools/fixed-case/consumer.mjs` 并加载候选运行代码，`MATERIAL_CHECK_B1` 指向 `b086b9a15b3b157420c39d7ab99264b1e68eb1b9` 的 `tools/legacy-batch`。旧侧用 `legacy-v03` reader 1，新侧用 `system-exploration` reader 1。Chrome 使用临时发布树的 `comparison-entry.json` 登记和生成 JSON，以 `/?case=…-comparison` 进入。

Mac Chrome 走完四个新案的历史路线，核对后、本人同意后及结案后均冷续。五次现场核对均在冷续后从案卷回看原短拍。潮流另从同一入口走公开质询，冷续后仍无同意或送还，并从案卷回看拒绝短拍。回顾及取消送还均零写入。旧包、替代顺序及其余反例由固定消费者逐步对照。

本批交付四个隔离执行对照。《潮流》R09、P1 扫查及正式池接入属于独立范围。
