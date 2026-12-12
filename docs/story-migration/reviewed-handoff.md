# 两份独立实查、一次核验与原现场交接

[固定映射](../../tools/story-migration/reviewed-handoff-comparison.mjs)绑定原表与旧包摘要。基线 `b1ae78c95116608c72eef9cbc9a83ddccadfbfe0` 的 81 条完整线和 2 条独立局部参照保留原绑定。两份新包使用 `unified-19`，本地完整候选计 83 条，局部仍为 2 条。

核验动作在原有调查修订中写入 `event.review` 与 `localHandoffState.review`，列出两个独立来源的事实、动作、地点及取得修订。实际办理须提交原核验材料并核对整条历史，另写 `local-handoff-completed`。本人同意回执同时指向 `reviewRevision` 和 `handoffRevision`。手动送还前重验这两次记录。

- [绝望 AI10:AO10](../节点大纲.md#L106) 的主、备路实查在不同热点。备用口也办理切换约定，允许早于核身。交岗由 `site1/subject` 的本人验明，须已核身并开谈。没有额外调派、协作者或到岗步骤。
- [改革 AQ9:AW9](../节点大纲.md#L122) 以独立曲线和别班故障单在 `site2/point-site2-3` 完成复测，交付在原接班人热点 `point-site2-4`。允许先交付再认人。单方报表仅为拒绝分支的陈述。

| 种子 7 | 两项实查修订（原材料顺序） | 核验 | 交接 | 本人同意 | 手动归档 | 耗时／分 |
|---|---|---:|---:|---:|---:|---:|
| 绝望原序 | 2、5 | 6 | 9 | 10 | 11 | 10／102 |
| 绝望先开谈 | 8、6 | 10 | 11 | 12 | 13 | 12／98 |
| 改革原序 | 2、5 | 7 | 8 | 11 | 12 | 11／100 |
| 改革先开谈 | 10、8 | 12 | 13 | 14 | 15 | 14／94 |

绝望早拒修订 6、迟拒 11，改革早拒 8、迟拒 14。迟拒保留核验，交接、同意与送还均不可补办。绝望仅有两地，往返每次增加 2 时，交岗可从 30 时办到 31 时，随后同意在 32 时耗尽。改革可在 31 时提交交付并耗尽。失败档不产生当步成功结果。

旧轨与候选用公开命令逐步重建消费者。专项还核对同分普通核对／调查对照、伪造来源、修订、顺序、错误目标、重复和缺件。Chrome 走 `/unified/`，在核验、交接、本人同意、拒绝和归档后关页继续，核对 D3 和取消送还零写入。全量比较原包、来源映射、绑定及槽键，原流程只选受影响代表档续走。

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留正轨与先开谈两种顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/reviewed-handoff.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive b1ae78c95116608c72eef9cbc9a83ddccadfbfe0 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify.mjs "$qa/new" "$qa/selected.json" despair.r10 reform.r09
node tools/unified/verify-reviewed-handoff.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" despair.r10 reform.r09 desire.r04 trend.r04 uprising.r11
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
