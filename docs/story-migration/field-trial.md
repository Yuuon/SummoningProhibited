# 迷途 R06、R09 的本人现场试验

隔离目录基线 `2997dfb2b38dab091448d77ad6667afe7890dc00` 有 83 个完整行、2 个局部参照。两份新包采用 `unified-20`，使用原有隔离槽策略。完整候选增至 85，局部仍为 2。旧的 A0 迷途 R09 材料见证停在核对，保持独立绑定。

[两份映射与原包 SHA-256](../../tools/story-migration/field-trial-comparison.mjs)对应[原表 BG6:BM6](../节点大纲.md#L153) 和 [BG9:BM9](../节点大纲.md#L156)。[共享执行器](../../dist/world-field-trial.mjs)按原动作、现场、本人和历史修订重建试验。对照原读器 `e6e1a54b9553ea341e80f2969c397cb11b488cdc`，种子 7。

| 路径 | 核对 | 试验 | 收回 | 同意 | 手动归档 | 耗时／分 |
|---|---:|---:|---:|---:|---:|---:|
| R06 原序 | 7 | 8 | — | 9 | 10 | 9／104 |
| R06 先开谈 | 7 | 8 | — | 9 | 10 | 9／104 |
| R06 核对后回访 | 7 | 10 | — | 11 | 12 | 11／100 |
| R09 原序 | 8 | 9 | 10 | 11 | 12 | 11／100 |
| R09 核对后查试片 | 7 | 11 | 12 | 13 | 14 | 13／96 |
| R09 试验后回访 | 8 | 9 | 12 | 13 | 14 | 13／96 |

- R06 的 `id-a` 和 `decay` 在同一热点独立取得。本人看过复测单后，演示按当前自愿送还地点和在场本人核验，保留旧路衰减记录，演示本身不送还。修订 8 也可改选拒绝，随后不能演示。
- R09 原序试片实查修订 2，试验修订 9。收回必须指向同一次试验及该对象的原始记录。试验后在修订 10 改选拒绝，原记录仍为待收回，不能补收回或取得同意。全程无新增背包实例、所有权或消耗。
- 两案分别在核对后往返 12 次、试验后往返 11 次。第 31 时提交演示或收回，第 32 时仅写耗尽，保留此前状态。普通调查同分对照缺少试验及收回履历，不能在新绑定下通过重放。
- Node 比对旧 83＋2 的包、来源映射、固定绑定及槽键，另冷续迷途 R08、R11，潮流 R04，绝望 R10 和改革 R09。Chrome 从 `/unified/` 进入，按表中六条路线分段关页冷读，另验早拒、迟拒、末时、取消送还和 D3 结果画布。

## 定向复跑

从任务树根目录运行，使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE`、`CHROME` 指向本机模块和浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/field-trial.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 2997dfb2b38dab091448d77ad6667afe7890dc00 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-field-trial.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" lost.r06 lost.r09 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
