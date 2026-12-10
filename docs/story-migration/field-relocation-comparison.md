# 《王道》R07 与《以下犯上》R07 的现场迁移对照

| 原表行 | 固定 B1 原包 SHA-256 | 临时单案入口 |
| --- | --- | --- |
| `royal-mandate.r07`，`C7:I7` | `73fbf13780296fd840e533fd07eef490caf6922375891b358c09fa15b6fe1ff8` | `/?case=royal-mandate-r07-comparison` |
| `uprising.r07`，`AY7:BE7` | `64ff25966b1fa3fb855208cb1ff0aebd14d5baad203790c904eaebecbd0b7296` | `/?case=uprising-r07-comparison` |

## 复编

`node tools/story-migration/field-relocation-comparison.mjs CANDIDATE_DATA NEW_OUTPUT_DIR` 使用 B1 台账中的逐行绑定和原表摘要。两次独立编译的文件逐字节一致，清单 SHA-256 为 `803e8008a1e33d37768d3f111fe89da780fbd6752d7fc7d06947474a554bdd7f`。输出只供隔离对照。将 `comparison-entry.json` 的登记加入临时发布树的 `dist/cases/catalog.json`，再放入生成的两个 JSON 案包。源映射包含原表坐标以及地点、场景热点、人员、证据、边、动作、卡片关系、回执和短拍的原包引用。编译器拒绝未知条件并给出原动作的 JSON Pointer。

`test/field-relocation-comparison.test.mjs` 接收 `FIELD_RELOCATION_OUTPUT`、`WORLD_COMPARISON_SOURCE`、`WORLD_FIXED_CONSUMER` 和 `FIELD_RELOCATION_B1`。分别指向编译输出、B1 原包目录、`e6e1a54b9553ea341e80f2969c397cb11b488cdc` 的 `tools/fixed-case/consumer.mjs`，以及 `b086b9a15b3b157420c39d7ab99264b1e68eb1b9` 的 `tools/legacy-batch`。独立消费者加载候选运行代码。旧侧使用 `legacy-v03` reader 1 和 B1 观察函数，新侧使用 `system-exploration` reader 1。

## 逐案结果

| 原表行 | 对照路线 | 时间／分数 |
| --- | --- | ---: |
| 王道 R07 | 直接去配殿调查，再由偏门协助勇者离开 | 10／102 |
| 王道 R07 | 先查城下区酒保，再走偏门 | 11／100 |
| 以下犯上 R07 | 先取双证和撤离凭证，再转移两人 | 12／98 |
| 以下犯上 R07 | 先查临时岗和凭证，会合后回岗补双证 | 14／94 |

两案共覆盖 7 地、8 条有向边、22 个动作、2 个本人回执、18 个热点、18 组短拍、14 张卡片及 8 条关系线。指认和送还均保留原包没有短拍的结果。王道两处勇者热点共用同一身份，酒保记录不计作身份来源，配殿亲见足以核认。以下犯上的双证来自登记卡和排班单，`partner` 的在场人物和同名证据分别校验，接应与本人同意各自重查搭档在场。

`relocate` 仅接受当前修订、目标和规则标识。引擎用固定规则重查原地、全组在场及材料。王道成功修订为 5→6，以下犯上为 6→7。全部人物在同一次提交中改位置，玩家仍须自行走边。拒绝事实在冷续后继续生效，错人、错地、缺同伴、过期修订和重复提交均不能推进。第 31 时发起迁移只产生第 32 时的失败档，所有人物留在原处，迁移事实、本人回执与报告均为空。只有后续本人同意才能产生回执，玩家另行零时送还。

Mac Chrome 从临时书签分别走完两案的旧包和 CLI 对照包的基线路线。逐案验证迁移前、迁移后尚未走边、本人同意后及结案冷续。新包在迁移后撤掉原人物热点，案卷仍能回看实际发生的迁移短拍。读取、回看和取消最终送还确认均无存储写入，实际提交各写档一次。替代调查顺序、拒绝、缺同伴、伪造和超时通过独立消费者定向验证。

本批来源覆盖王道的偏门脱离支线。原表所列战斗突破，以及《改革》R07、《征战》R07 的各自前置和处置，留在本批范围之外。
