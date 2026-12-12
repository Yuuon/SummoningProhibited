# 追杀 R04 · 撤销误标后交接伤患

隔离目录新增 `pursuit.r04`，完整候选 74 行，独立局部参照 2 行。原表 [DC4:DI4](../节点大纲.md#L245)，只读源 `pursuit-r04-pack.json`（`v04-pursuit-r04-s1`，`pursuit-r04-s1`）。[映射](../../tools/story-migration/release-handoff-comparison.mjs)覆盖 11 个动作、6 条边、9 个调查短拍。

## 两项依据

- `/actions/4` 在 `site1/point-site1-2` 查得伤患户籍 `local`。凭此在 `site0/point-site0-3` 执行 `/actions/5`，解除本案误关联。事件 `obligation-released` 引用原关系 `/fieldNegotiation/dispute/id`，产生 `clear`。此时催离选项关闭，本人仍不能同意。
- `/actions/6` 在 `site2/point-site2-4` 独立核实接应 `rescue`，可以提前。这里只查验原接应凭据，没有新调派、人物移动、外部登记、付款或签署。
- `/actions/7` 在 `site2/point-site2-5` 实办交接。热点接续的可选 `releaseInput` 指明哪项依据须复核真实解除。交接回执保留撤标和接应的动作、地点、目标、事实和修订。完成才产生 `safe`。
- 交接无需先核身。本人身份仍须旧案档案和随身留痕两项独立证据。开谈后，`agree` 只引用 `safe`，同意回执绑定实际交接修订，手动送还前再次核验该记录，送还耗时 0。

## 复验预期

种子 7。固定旧包经 `legacy-v03/1` 与新包经 `unified-14` 逐步冷读，比较修订、位置、时间及证据。Chrome 从统一隔离目录进入 `/unified/?row=pursuit.r04`，撤标、核实接应、交接、本人同意及归档分别关页续读。

| 顺序 | 户籍 | 撤标 | 接应 | 交接 | 同意 | 手动归档 | 耗时 / 分数 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 正轨 | 3 | 5 | 8 | 9 | 12 | 13 | 12 / 98 |
| 先开谈再撤标 | 8 | 10 | 6 | 12 | 13 | 14 | 13 / 96 |
| 先查接应，交接后再查随身留痕 | 5 | 7 | 3 | 9 | 13 | 14 | 13 / 96 |

[专项](../../tools/unified/verify-release-handoff.mjs)覆盖缺项、错误关系与目标、错误修订、重复办理和同名调查。对照包把撤标降为普通调查，三条路线都能同分且有真实交接，但缺解除事件，不能换绑续读。撤标前催离遭拒后，回访不能补查或补撤。合法移动至 30 时可再执行一次 1 时操作，31 时开始的撤标、接应核实、交接或同意均只记耗尽。已于 31 时取得同意仍能手动送还。

父版 73＋2 逐项比较包、来源映射、固定绑定和槽键。另从 9 个既有解除或交接样本各取 4 个节点续读至归档。Chrome 另验追杀 R12、以下犯上 R04 和欲望 R04 的结算画布。

## 固定 SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `bf3d4df2757fcbf8891d8bd1fdae93accbe3337d038903a6343aa1478f6dd2b7` |
| 新隔离包 | `16c785474db8e3a96e132aa40ee3d71863e53a409fb08df718b1050517ada410` |
| 来源映射 | `5961ade0ce5d953908942f320a4d05ba17eccda89e117ea6c2d4b38061401fa8` |
| 组合绑定 | `fd42a67a9b2bf71c3058b24df0b2b23eba494bd34d3353ce9cf43b3758447e0e` |
| 完整清单 | `484265f2f725513ce34dce4e40b7f4e50ce8fcf4b8abd0d9d66b5e225a44b7aa` |
| 运行时 | `b01179634d3695169bde09237d052e40a6edfbb893de58568131bec38408047a` |

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留正轨、先开谈、先查接应三种顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/release-handoff.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 1bdf06721272dbaae625fa2a90b7b5e976a685a2 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify.mjs "$qa/new" "$qa/selected.json" pursuit.r04
node tools/unified/verify-release-handoff.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" pursuit.r04 desire.r04 pursuit.r12 uprising.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
