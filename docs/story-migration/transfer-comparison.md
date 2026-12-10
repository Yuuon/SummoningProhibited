# 《欲望》《异类》利己 R05 隔离对照

| 原表行 | 固定原案 | 隔离入口 |
| --- | --- | --- |
| `desire.r05`，`BO5:BU5` | `?desire=self-interested`，`desire-account-runtime-slice`，`v04-desire-account-runtime-slice-6` | `/?case=desire-r05-comparison` |
| `outsider.r05`，`S5:Y5` | B1 的 `outsider-r05-pack.json`，SHA-256 `b8e60ab7e4cad9f33d396797f253dfc118bb66b3c3448c6e637e7b1a9329d04d` | `/?case=outsider-r05-comparison` |

## 复编与对照

《欲望》的运行模块、依赖及 D01–D08 接线计划固定于 `9e490e804e51eddba51768071e4f08c94aab2ce9`。逐份 SHA-256 见 `tools/story-migration/desire-transfer-source.mjs`。两个生产命令分别生成案包、清单、临时登记和逐条源映射。源映射记录原表范围、动作、边、短拍及变体。案包正文取自固定输入。

```sh
node tools/story-migration/desire-r05-comparison.mjs "$QA_DIR/desire"
node tools/story-migration/outsider-r05-comparison.mjs "$CANDIDATE_SOURCE" "$QA_DIR/outsider"
```

`QA_DIR` 为独立临时目录，`CANDIDATE_SOURCE` 指向 B1 原包目录。测试用 `DESIRE_R05_OUTPUT`、`OUTSIDER_R05_OUTPUT` 指向两个输出，`WORLD_COMPARISON_SOURCE` 指向原包目录，`WORLD_FIXED_CONSUMER` 指向独立 B1 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 的 `tools/fixed-case/consumer.mjs`，并由该模块加载本候选的运行代码。执行 `node --test test/world-transfer.test.mjs test/desire-r05-comparison.test.mjs test/outsider-r05-comparison.test.mjs`。浏览器在临时发布树中将生成的 `comparison-entry.json` 加入该树的 `dist/cases/catalog.json`，把对应 JSON 复制到该树的 `dist/cases/`，然后从上表隔离入口进入。

| 原表行 | 案包 SHA-256 | 清单 SHA-256 |
| --- | --- | --- |
| `desire.r05` | `5e82016da54b0188187d0f521b60e81a52573fe06c1ed9ed977f19291dca5e1e` | `fe2be30c83ab18a75923cd6c3637d577367ef04c52dbff0c7d59242773ccce2d` |
| `outsider.r05` | `dd4877c49c23f81bbc801528bf8f04f04faf08caf8b4ad370058d1839928bb38` | `2bbec1c71cdbe009deb55ab0d6c243f57940b141305fae8b4026b37aeec4cb2c` |

## 种子 7 整案结果

| 原表行 | 路线 | 时间／分数 |
| --- | --- | ---: |
| `desire.r05` | 直接找柜员，一两成交 | 13／74 |
| `desire.r05` | 先找魔女，听价后离场核账，二两成交 | 22／76 |
| `desire.r05` | 先查齐旧账，再依次听价、改价 | 19／82 |
| `desire.r05` | 已改二两后离场，重聚依原报价成交 | 25／70 |
| `outsider.r05` | 先领实物，再核身、开谈及核交 | 13／90 |
| `outsider.r05` | 先开谈，两次劝说失败后补办实收及核交 | 16／84 |

《欲望》对照 D01–D08、4 地、8 边、23 个非边动作、22 组基础短拍、4 条短拍变体和两个实收价位。独立消费者逐步比对时钟、修订、证据、人物位置、持物、调查板、对白及报告。相机路线消耗两张相纸，报告保留原影像分支和契文照片附注。医棚材料可交换取得顺序，账页照片保留原材料的来源。《异类》对照 4 地、6 边、15 个动作、15 组短拍和一条实物兑付线。受领人收入自己的背囊，调查员库存与收入不变。

现场实收检查当前报价或核拨、在场人和原物归属。一次提交记录给付与反向交物。《欲望》的本人同意以同修订的独立回执关联实收，《异类》随后核交才取得本人回执。两案都需要主动执行一次零时送还，报告随后出现。独立测试还覆盖缺材料、错地、错对象、旧价、原物移走、伪造回执、截止、重复执行和写盘失败后的重试。既有 reader 和新案包按各自原始记录逐步冷读。

Mac Chrome 从两个隔离入口用现场热点完成《欲望》直接找柜员一两线（13／74）、先找魔女并拍两张照片再陪同核账的二两线（24／72），以及《异类》先兑付再核交线（13／90）。实收各写档一次。取消交割或最终送还确认、结案冷续、回看结案对白均未写档。低难度提示分别关闭和开启时，一两线的 14 次提交逐步得到相同的存档字节，包括实收、送还和分数。其余表列路线与写盘失败由独立消费者和存档协调器覆盖。

## 公开标题与拍摄现场复审

《欲望》的案包公开标题和隔离目录均取固定来源的「欲望」。内部标题、案包 ID、版本和单案存档键沿用原值。`c0984b8` 生成的合法单案记录可直接冷续。固定消费者的存档外层仍绑定旧清单与原包摘要，用旧绑定可在当前引擎读取，只有新清单的消费者拒绝旧摘要绑定。

在仅用于验证的持契勇者变体中，陪同到中介后仍持原契，当前配置的拍摄地点为集市。旧运行可在中介消耗一张相纸并取得影像；修订后中介无拍摄入口，直接提交也被拒，时钟、相纸、证据和存档保持原值。回到集市可正常拍摄。这份旧合成档若已记入错地拍摄，会在重放该动作时被严格拒绝。实案拍摄路线沿用原动作和报告。
