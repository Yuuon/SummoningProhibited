# 追杀 R06、绝望 R12 原热点接续隔离验收

直接父提交 `a57f19cd376bc8daa9cf645bc078d18bce0d48b1`。候选统一目录从 69 行增至 71 行，独立局部参照仍为 2 行。两条新线使用 `system-exploration/unified-11`，待原独审。正式池增量为 0。

每案保留 10 个源动作、8 个调查短拍、2 条移动边和 1 份自愿协议。`/actions/4–5` 对应两次实查，`/actions/6` 在 `site1/point-site1-3` 主动办理，耗时 1。来源映射指向 `/evidence/2–4`、原热点和结果短拍。下表按原前置顺序列出种子 7 正线的实查修订。

| 隔离入口与原表 | 办理依据 | 办理结果 | 旧、新正线 | 先开谈再办 |
| --- | --- | --- | --- | --- |
| `/unified/?row=pursuit.r06`，`DC6:DI6` | `person` 修订 5、`proof` 修订 4 | `do-transfer`，原接应人接过保护任务 | 9 时、104 分 | 反序核查，9 时、104 分 |
| `/unified/?row=despair.r12`，`AI12:AO12` | `survey` 修订 5、`capacity` 修订 2 | `do-receive`，旧线转运接妥 | 9 时、104 分 | 实勘后回查运力再返回，11 时、100 分 |

两案正线均在修订 6 取得 `local-handoff-completed`。此时未认人。修订 7 认人、8 开谈、9 本人同意，回执的 `handoffRevision` 回指 6。修订 10 玩家主动送还，耗时 0。绝望只记录旧渠热点办理结果，不新增接收人、签名、调派或人物移动。

## 定向证据

- Chrome 158 从统一隔离目录选案，跑两条正线和两条换序线。实查、办理、本人同意及归档后关页续读，原档字节保持。正线取消送还确认写入 0 次。实绘结算与欲望 R04 对照通过 D3，调整内部基准不影响画面，未显示基准或分项。对照了 58 份响应的模块摘要。
- 两项实查齐备且已开谈时，办理前仍可触发拒绝。两份修订 8 拒绝档关页续读后均不能办理、同意或送还。正常办理后原拒绝选项关闭。Node 另在办理后往返一次，两案均为 11 时、100 分。
- Node 以固定 `legacy-v03/1` 和候选逐步冷读，比较原始字节、视图和现场回顾。缺任一实查、错地点、错目标、重复或篡改来源与回执均受阻。把办理降为普通调查的内存对照也得到 104 分，但只留下 `researched`，换绑或改名均不能冒充候选档。
- 以合法移动到达第 30 时，办理可在 31 时生效。第 31 时才办理则在 32 时耗尽，无接续记录或新增证据。另测第 30 时发起本人确认，31 时取得同意并零耗送还。两地往返每次增加 2 时，正线同意前只能到偶数时，未用合成时钟制造 31 时起办同意。
- 原 69+2 的包、映射、绑定和槽键逐条一致。定向续读迷途 R07、邪教 R10、以下犯上 R06、绝望 R09 的交接，以及邪教 R08、征战 R04 的热点通行。每案分别从办理后、同意后、归档后读入父版存档，续至结案的字节与父版相同。

## 固定摘要

| SHA-256 | 追杀 R06 | 绝望 R12 |
| --- | --- | --- |
| 原包 | `90c5d416e3edab74967c83afcfba96171dd2f158422a7a5a5579446f11d6471d` | `08e5e068cf5c8e715f65a45ec3233afcca798b5ebf93ed515e2b9d13bfd3db30` |
| 隔离包 | `364d5fadbaca332a98e3ed163e5998c058e90dcbfbf8fecfc8cc4109747eda94` | `8180e3d065e35280475326a9d15fd6537a435f62c63738601da0fa27b6a27e8d` |
| 来源映射 | `04cf2f97845529730dfbff27c91c3dbb5d3e36e199dc9a89bd600e4b7ef34eb4` | `a31bb4a58ef3e2f4e4c576a803373dff57af64e22b6adc8c6fbda57f57359c30` |
| 组合绑定 | `4879c0187a26ab2a8a09cd8b515b62fc6d77c632b456252da726b8b97084cac7` | `98a2e327d6811eb48db89131d3a3688b53802d99ece835e1437c30354e8d2e55` |

两次隔离构建逐字节一致。完整清单 `edce1420ad816c04ae89d94578f1dd620c35aac3ef48ff89af868eb232085693`，运行时清单 `2d7011d2b3397582a3f6755c97e367817039aebb1d098fea7bfebdbd7e2d73ec`。

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留原顺序和回访顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/hotspot-handoff.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive a57f19cd376bc8daa9cf645bc078d18bce0d48b1 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-hotspot-handoff.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" pursuit.r06 despair.r12 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
