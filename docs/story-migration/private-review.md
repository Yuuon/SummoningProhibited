# 潮流 R08《面具摊》隔离验收

原表 `CU8:DA8`，大纲第 232 行。固定输入 `trend-r08-pack.json` 版本 `v04-trend-r08-s1`，SHA-256 为 `f53749f57aa5471c97168768810825c9570db38569109a893b754760f550f569`。

隔离入口 `/unified/?row=trend.r08` 使用 `unified-29`。候选包 SHA-256 为 `4abea1054dc40fd6d9fb6ca5f4f9fee3e99bfc448a7b864c8a035a3085f223f4`，与来源映射合计的 `bundleSha256` 为 `fb5a340fec10f3facb9b0e9b048af2f7c10a27d5f5689420da7ce632ff85ffeb`。

## 本人私验与查验纸条

| 原动作 | 正序修订 | 复核内容 |
|---|---:|---|
| `/actions/5`、`/actions/4` | 1、3 | 集市查假猎手收名抄件，转至无旁人处约定不记册、可中止 |
| `/actions/2–3`、`/actions/0–1` | 4–7 | 两处身份调查均需先确认现场条件。双证认人后向本人开谈 |
| `/actions/6` | 8 | 在 `site1/subject` 按 `id-a, id-b, copy` 核对，三份实查修订分别为 4、5、1 |
| `/actions/7` | 9 | `review-record-destroyed` 在同地当面处理修订 8 对应的查验纸条。原结果来自 `/evidence/5` 与 `/investigation/investigationBeats/do-destroy/0` |
| `/actions/9–10` | 10、11 | 本人同意引用私验和毁弃修订。手动送还再次核验，取消确认零写入，确认耗时 0 |

毁弃只作用于这次私验的现场纸条。假猎手抄件及所有审计历史保留，不写公开卷宗，不生成背包实例。原拒绝 `/actions/8` 在开谈后至毁弃前有效。

## 定向结果

- 正序 10 时 102 分。先开谈后补抄件、私验后往返再毁弃均为 12 时 98 分。第 7 时早拒、第 9 时私验后拒绝均不能恢复，离场再返回仍被拒。
- 缺现场条件、缺抄件或尚未开谈可以补办。只传抄件、重复或交换核对材料、错人错地、重复毁弃及修订错绑均不能通过。普通询问对照同为 102 分，但仅留下 `researched`，无法作为本包的毁弃回执。
- 两地往返每次增加 2 时。第 31 时开始私验或拒绝，均在 32 时失败且不写当步结果。第 30 时开始毁弃，31 时再求同意只保留毁弃记录。第 29 时求同意可于 30 时手动归档，62 分。没有用改档构造不可达的第 31 时开始毁弃。
- 对照父提交的 99 完整与 2 局部，逐项比较包、来源映射、绑定及槽键，六例旧档分段冷续。Chrome 从统一目录实走上述四条成功、两条拒绝、三条耗尽路线。成功归档与 Node 比对，D3 画布及页面不显示内部基准，欲望 R04 用作办理正例。

## 定向复跑

使用 Node 24 和种子 7。`CANDIDATE_DATA` 指向只读候选包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 指向本机模块与浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/private-review.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 5825cf4753b8883a3b965c11065edda218d57428 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-private-review.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" trend.r08 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
