# 追杀 R11 与堕落 R11 · 本人现场制止与原证保全

直接父 `158ae40661d88230fec2f774ffa7b09b580179a3`。隔离目录由 77 条完整候选增至 79 条，独立局部参照仍为 2 条。两份[生产映射](../../tools/story-migration/prevention-comparison.mjs)各含 12 个原动作、10 个调查短拍、6 条边及一个本人自愿方案，使用 `unified-17`。

## 源与执行边界

- [追杀 DC11:DI11](../节点大纲.md#L252) 的签章底稿与独立订单在 `site1/point-site1-4` 互校。另在 `site1/point-site1-5` 实查问责凭证。到 `site2/subject` 呈交 `chain, audit`，只记录原后续事件已阻断。
- [堕落 CM11:CS11](../节点大纲.md#L218) 的原始签发记录与笔迹在 `site2/point-site2-3` 独立核验。此时 `do-check` 在同一修订留下原证保全记录，回指原件的实查动作和取得修订。只查原件没有保全效果。申诉渠道在 `site2/point-site2-4` 另验。本人核对 `check, appeal` 后停止私刑。结案限于本人接受原移送方案，无物品转移、判罚或审结结果。
- 两案的 `/actions/4–7` 对应 `/evidence/2–5`。本人认定和开谈后，`/actions/8` 以原耗时 1 执行 `compare`。[制止规则](../../dist/world-prevention.mjs)与[见证规则](../../dist/world-witnessed-check.mjs)共享调查来源校验。`preventionState` 从待办进入已制止或已拒绝。制止成功时，结果记录与当次 `compared` 事件共同绑定两项原始实查、互校、独立渠道、本人、地点及相关修订。本人同意另行提交，回执的 `preventionRevision` 指向本次结果。手动送还再次复核，耗时 0。

## 定向验收

种子 7，隔离入口为 `/unified/?row=pursuit.r11`、`/unified/?row=fall.r11`。阶段列为修订号，原始材料按源前置顺序列出。堕落的互校修订也是保全修订。

| 路线 | 原始材料 | 互校 | 渠道 | 开谈 | 制止 | 同意 | 归档 | 耗时 / 得分 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 追杀原顺序 | 2、5 | 6 | 7 | 10 | 11 | 12 | 13 | 12 / 98 |
| 追杀先开谈 | 11、9 | 13 | 8 | 6 | 15 | 16 | 17 | 16 / 90 |
| 堕落原顺序 | 2、3 | 7 | 8 | 10 | 11 | 12 | 13 | 12 / 98 |
| 堕落先开谈 | 10、9 | 12 | 7 | 6 | 13 | 14 | 15 | 14 / 94 |

[专项](../../tools/unified/verify-prevention.mjs)按原绑定对照 `legacy-v03/1` 和新读器，每步冷续。普通核对对照也能得到 98 分，但同名事实和普通事件不能授权。检查缺件、错源、错序、删改保全、回执修订、重复和跨版本换绑。两案均可在早期开谈后或材料齐备后拒绝，制止后拒绝项关闭。用真实地图边到 30 或 31 时，分别验证互校、制止及同意的成功与耗尽。31 时已有同意仍可送还。

Chrome 在互校、制止、同意、归档、两种拒绝和末时制止前后关页重读，另核对取消送还与 D3 结算。旧 77＋2 逐项比对包、来源映射、绑定和槽键。迷途 R11、堕落 R06 和异类 R08 各用五个父版存档节点续至归档，核对字节。

## 固定 SHA-256

| 对象 | 追杀 R11 | 堕落 R11 |
| --- | --- | --- |
| 原包 | `58a798b69a6305f76ea5fd6ebe2723d221639325cebccd1c8fbfd8ba69d22736` | `60e2d1fe27860b4a8dc2ce25b00d28c4e776f8e2abb4ceffc995c415ef570610` |
| 隔离包 | `abdd7b0671ba41cba542c8e440e159d5d9b92f3d97fa9b3522cee9693fc262c8` | `67183538681cdfa2a59951bcf25309f8c87d2b68dabbbe257d964549df42e3ef` |
| 来源映射 | `3267c52cadd8ce0fcfa4a49d0c6eb83cd905856b79fce8a2e884e035a282e5bf` | `bfda61daa35e15c9786798abeb447405b77267cb4bb304213eda5904b8c897af` |
| 组合绑定 | `ac2b4cbc40723e8c023b93b40ad301fdfed94d1a5a70a26f2f252811d019beff` | `2ed46dc91d2cce66e03855d266ce9ee102eb32be77d80a1851a8d7bd05be5624` |

完整清单为 `58c1528e51d8f832e829c10d9e61d482bc2c714e14cacad716fc91c62da857d4`。运行时为 `83875586dc7fe81a92b47ad53cffc4ddca898d2d5af5bd2c7420ed2e105f4d0e`。

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留正轨和先开谈两种顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/prevention.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 158ae40661d88230fec2f774ffa7b09b580179a3 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify.mjs "$qa/new" "$qa/selected.json" pursuit.r11 fall.r11
node tools/unified/verify-prevention.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" pursuit.r11 fall.r11 desire.r04 lost.r11 fall.r06
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
