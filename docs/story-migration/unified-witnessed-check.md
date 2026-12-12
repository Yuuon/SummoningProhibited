# 迷途 R11 与堕落 R06 · 本人核对时的现场见证

基线 `2e2bdb5f2722947a67779c0ec32a3d4617be4d3f`。统一隔离目录由 75 条完整候选增至 77 条，另有 2 条局部参照。仅新增两份 [使用见证的映射](../../tools/story-migration/witnessed-check-comparison.mjs)，供原独审复跑。

## 见证和本人同意

- [迷途 BG11:BM11](../节点大纲.md#L158) 有 11 个动作、6 条边、9 个短拍。更夫时刻和向导入境记录分别实查后，在旅店互校得出 `order`。现场请向导澄清的依据是 `/actions/7`、`/evidence/5` 和 `do-repair` 短拍。
- [堕落 CM6:CS6](../节点大纲.md#L213) 有 13 个动作、6 条边、11 个短拍。原令、钟楼时序、平民记录分别实查后，在军医棚互校得出 `timeline`。独立证人参加对质的依据是 `/actions/9`、`/evidence/6` 和 `do-witness` 短拍。单方名单保留为陈述，只开启原拒绝选项。结局限于本人接受原移送方案，没有新增裁决或强制处置。
- 两案均在 `site2/subject` 使用原 `compare`，耗时 1。见证角色取自原动作，核对结果仍由本人提供。新增的 `compared.witness` 只证明这一次在场参与，保留上游实查、互校、认人和开谈修订。没有新增常驻角色、移动、签名或台词。
- `unified-16` 仅用于带见证规则的包。[运行规则](../../dist/world-witnessed-check.mjs)在本人同意和手动送还时重查上述记录。同意事件与回执的 `witnessRevision` 均指向该次见证。送还另行确认，耗时 0。

## 定向验收

种子 7，隔离入口为 `/unified/?row=lost.r11` 和 `/unified/?row=fall.r06`。旧包使用 `legacy-v03/1`。下表的五个阶段列均为新包修订号。

| 顺序 | 互校 | 开谈 | 见证 | 同意 | 归档 | 耗时 / 得分 |
| --- | --- | --- | --- | --- | --- | --- |
| 迷途原顺序 | 7 | 9 | 10 | 11 | 12 | 11 / 100 |
| 迷途先开谈 | 11 | 5 | 12 | 13 | 14 | 13 / 96 |
| 堕落原顺序 | 8 | 10 | 11 | 12 | 13 | 12 / 98 |
| 堕落先开谈 | 13 | 6 | 14 | 15 | 16 | 15 / 92 |

[专项](../../tools/unified/verify-witnessed-check.mjs)逐步重建新旧消费者。普通核对对照可达到相同分数，但缺少第三人参与记录，不能用来取得新包同意。缺任一上游来源、地点或角色错误、修订伪替、重复操作均不得推进。两案在材料齐备后仍可选错，拒绝档分别停在修订 10 和 12，见证后关闭拒绝选项。用合法移动抵达 30 时再见证或同意可成功，31 时开始则耗尽，无新见证或同意。31 时已有同意仍可送还。

逐项对照父版 75＋2 的包、来源映射、绑定和槽键。异类 R08 的普通核对和以下犯上 R12 的本人声明各取五个旧档节点，续读至归档并比对字节。Chrome 在见证、同意、归档和拒绝后关页重读，核对取消送还零写入，以及 D3 实际结算绘制与无障碍标签。

## 固定 SHA-256

| 对象 | 迷途 R11 | 堕落 R06 |
| --- | --- | --- |
| 旧包 | `6944f60ea8de669a97de84fc90840dec78e382d91be5494d9b4a758ac7d461ce` | `2822a93252d9b0c5f116a31f704ddb0be47109556505d9bd2ebf908475446851` |
| 新包 | `ef6fa463ae27d87aa1ff1e10b3c93af076ca1d3ec51ce5e41a2529eadb25b2b7` | `96a5f38bb89cd143ed375b4e1a9c85fda76cea0dd455be6f728279b2ed264069` |
| 来源映射 | `54ebe77a11f026468516df5585194b1e94d8bb5a9c0b0161699cf913f81c8e0d` | `56f7d78f6767e65885f9e6b14cc103793ef37f3d3cd8435afb65ae2db1e67936` |
| 组合绑定 | `397a204f036605e964766b64c2229039ebd5c2625259d009869d2a72261519d6` | `46b5602791b065c1272bb6eaf5faa144e3715c79f2756b54aeb3202c74d5a105` |

完整清单为 `c05d9f127eedb2090e8e4b2dede26e7b94381e33a722326130b82cb7ac321edb`。运行时为 `a30391d2a7ff2d2872784bc31e29974a955c914abc75f003dd3adc2629d1366e`。

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留正轨和先开谈两种顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/witnessed-check.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 2e2bdb5f2722947a67779c0ec32a3d4617be4d3f dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-witnessed-check.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" lost.r11 fall.r06 desire.r04 outsider.r08 uprising.r12
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
