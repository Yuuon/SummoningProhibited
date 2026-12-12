# 以下犯上 R04 · 异地办理与本人同意

隔离目录新增 `uprising.r04` 一行，完整候选 73 行，独立局部参照仍为 2 行。原表 [AY4:BE4](../节点大纲.md#L134)，只读输入 `uprising-r04-pack.json`（`uprising-r04-s1`，`v04-uprising-r04-s1`）。[生产映射](../../tools/story-migration/separate-handoff-comparison.mjs)覆盖 12 个原动作、6 条边和 10 个调查短拍。

## 办理依据和地点

- 在 `site0` 查得 `hospital`，在 `site1` 独立查得 `road`。两项齐备才能在临时岗 `point-site1-4` 执行 `/actions/6`，取得 `trap`。
- 在接收点 `site2/point-site2-3` 执行 `/actions/7`，`receive`（`/evidence/5`）只证明接收人答应接手。可先核实这项承诺。
- 回到 `site1/point-site1-4`（`/hotspots/site1/2`），`/actions/8` 逐项核验两次调查的动作、目标、地点、事实及修订，消耗 1 时。仅此处写入 `local-handoff-completed` 与 `rescue`，依据为 `/evidence/6` 和 `/investigation/investigationBeats/do-rescue/0`。
- `unified-13` 为热点接续增加可选的 `completionAt`。本包办理地点取自 `/actions/8/at`，本人地点 `at` 沿用 `/fieldNegotiation/returnRule/position`。本人核身及开谈可以提早。回到 `site2/subject` 取得的同意回执引用交接修订。玩家仍须主动送还，耗时 0。没有新增人物、实体移动或另路通行。

## 定向验收

种子 7。原 `legacy-v03/1` 与新固定消费器按公开动作逐步执行、换新消费器冷读。Chrome 从统一隔离目录选择 `/unified/?row=uprising.r04`，在两项依据、开谈、交接、同意及归档后分别关页续读。

| 顺序 | trap / receive 修订 | 交接 | 开谈 | 同意 | 手动归档 | 耗时 / 分数 |
| --- | --- | --- | --- | --- | --- | --- |
| 正轨 | 6 / 8 | 10 | 13 | 14 | 15 | 14 / 94 |
| 先确认接收人 | 8 / 4 | 9 | 12 | 13 | 14 | 13 / 96 |
| 先开谈再确认接收人 | 6 / 10 | 12 | 9 | 14 | 15 | 14 / 94 |

- 在接收点即使材料齐全也办不了交接。开谈后有 `trap`、尚未实际交接时，确认接收人前后都能选错。拒绝档冷读后回临时岗仍不可办理。实际交接后拒绝窗口关闭，未同意不能送还。
- [专项](../../tools/unified/verify-separate-handoff.mjs)逐项删去上游和直接依据，检查错目标、错地点、重复、错修订及错误版本。普通调查对照能同分，但只有 `researched`，缺交接回执和同意的修订引用，换绑读入被拒。
- 用合法移动抵达 30 和 31 时，分别测试核对、确认接收人、交接、本人同意。30 时开始可在 31 时生效，31 时开始到 32 时只记耗尽，证据和交接状态保持原样。第 31 时已同意仍可手动送还。
- 逐项比较父版 72＋2 的包字节、来源映射、绑定和槽键。选迷途 R07、邪教 R10、以下犯上 R06、绝望 R09、追杀 R06、绝望 R12、追杀 R12 各四个旧档节点冷续至归档并核对原始字节。浏览器另验原同地两案和欲望 R04 结算画布。未改正式入口和玩家存档。

## 固定 SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `477be41bcbe2c920d9269f4cc1c5556fa36d71623e7b6a2c9d75bbfbdb005c85` |
| 新隔离包 | `e76a3d9cb7c125ebf54b5bd0fd557b83e913a6cdbdafbc783dc583871ac94e53` |
| 来源映射 | `37b5773d1cdf28587482cacf19b95538477faac0c6392a41ce52625dda836b9e` |
| 组合绑定 | `13781b60e963c91c7af5a16d6ac78c0ab8ef0364f5e59ca3cb9b02ff0b53c4b1` |
| 完整清单 | `0cace83fd009db30eca5375f591cca8e4b5ef104d78c82b210e7e5c80f9e425b` |
| 运行时 | `c072cf045111ee5a49fd077ba16325d1d2333706c1106473c97fbddfc37014fb` |

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留正轨、先确认接收人、先开谈三种顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/separate-handoff.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive fdc47f5605a6961d1da4841d14ed7b40fc733b9d dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-separate-handoff.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" uprising.r04 desire.r04 pursuit.r06 despair.r12
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
