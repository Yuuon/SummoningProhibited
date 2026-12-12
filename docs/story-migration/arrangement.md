# 迷途 R12 与潮流 R12 的既有安排解除

基线 `7336e54346de5189617278717166c1e292357b0a` 有 85 条完整路线及 2 个局部参照。两份新包使用 `unified-21`，隔离目录候选增至 87＋2，待独审。[固定映射和原包摘要](../../tools/story-migration/arrangement-comparison.mjs)对应[迷途 BG12:BM12](../节点大纲.md#L159) 与[潮流 CU12:DA12](../节点大纲.md#L236)。

[共用解除规则](../../dist/world-obligations.mjs)按原争议 ID 记录解除。原动作 4、5、6 各耗 1 时，分别对应办理、凭据和本人核对。原动作 8 取得本人同意，回执和事件都引用关系及前三项修订。原动作 9 由玩家在现场手动送还，再验完整依据，耗时 0。

- 迷途在 `site1/point-site1-3` 签字撤单，签署人取该热点的原角色。独立中止凭据来自 `site0/point-site0-2`，两处可任意先后办理。本人在 `site1` 核对 `[waiver,stop]` 后决定时机。没有同意后新增的动态撤回动作。
- 潮流在 `site2/point-site2-4` 撤销绑定，同一热点另行签发凭据，须引用该次撤销。本人核对 `[pass]` 后匿名离队，仍在 `site2` 接受送还。凭据只记录在现场手续中，不改变库存或公开登记。

## 定向验收

种子 7。表内前五个数为成功提交修订号。按[路线](../../tools/unified/routes.mjs)逐步对照原 `legacy-v03/1` 与新消费者，每步换消费者冷读原字节、现场和回顾。Chrome 在 `/unified/` 选择行键，关键手续后关页续读，再验取消零写入和手动归档。

| 路线 | 解除 | 凭据 | 本人核对 | 同意 | 手送 | 耗时／分 |
|---|---:|---:|---:|---:|---:|---:|
| 迷途原序 | 5 | 2 | 8 | 9 | 10 | 9／104 |
| 迷途先开谈 | 6 | 8 | 10 | 11 | 12 | 11／100 |
| 迷途先撤单 | 2 | 6 | 10 | 11 | 12 | 11／100 |
| 迷途核对后回访 | 5 | 2 | 8 | 11 | 12 | 11／100 |
| 潮流原序 | 5 | 6 | 9 | 10 | 11 | 10／102 |
| 潮流先开谈 | 7 | 8 | 9 | 10 | 11 | 10／102 |
| 潮流先撤销签发 | 2 | 3 | 10 | 11 | 12 | 11／100 |
| 潮流核对后回访 | 5 | 6 | 9 | 12 | 13 | 12／98 |

- 早拒与迟拒分别停在迷途第 6、8 时及潮流第 7、9 时。保留已经生效的手续，关闭核对、同意和送还。正常核对完成后关闭拒绝。
- 两案第 31 时办理解除或本人核对，潮流另验签发或同意，第 32 时均只写耗尽。普通调查与误关联解除同分对照缺少有效手续，不能换绑重放。篡改签字、跨次签发、错目标、漏材料、伪造离队或同意依据均被拒。
- 旧 85＋2 逐项比对包、来源映射、绑定与槽键。追杀 R12、潮流 R05、欲望 R06、绝望 R10、迷途 R06 和 R09 从旧构建的分段档继续，归档字节一致。D3 另以欲望 R04 实际办理报告核对基准不可见。

## 定向复跑


从任务树根目录运行，使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE`、`CHROME` 指向本机模块和浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/arrangement.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 7336e54346de5189617278717166c1e292357b0a dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-arrangement.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" lost.r12 trend.r12 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
