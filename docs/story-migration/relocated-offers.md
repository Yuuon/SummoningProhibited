# 潮流 R07 与绝望 R07 的现场位移和本人同意

在 `0b3ef0ff5d65c87ac95e1915564c68f64dc28bb0` 的 91 条完整线和 2 条局部参照上新增两个隔离候选，待独审。[原包摘要及映射](../../tools/story-migration/relocated-offer-comparison.mjs)和[生产校验](../../tools/story-migration/field-departure.mjs)绑定原动作、参与热点、位移地点、后续条件及本人协议。两案复用原位移执行器，玩家留在原地。同意回执引用本次位移修订，玩家手动送还时复核位置和实际办理记录。

- [潮流 R07，CU7:DA7](../节点大纲.md#L231) 沿用 `unified-4`。原表聚场、原带离地点和后台认人条件共同限定本人初始位置。摊主留在原摊位，保留原热点外观。后台可提前查排期。本人到场、认人并开谈后按顺序核对两份身份证据与排期，带离另列为前置。
- [绝望 R07，AI7:AO7](../节点大纲.md#L103) 使用 `unified-24`。传令兵退到地图外，原联合热点只签认一次。离场和接应单齐备即能签认，允许先于认人和开谈。普通第三方签认的可选排除条件只取自原动作。原拒绝后现场没有签认选项，直接提交返回 `unavailable`。省略排除项的旧读法对照仍显示禁用签认并返回 `worldConditionRequired`。

## 定向验收

种子 7。固定 `legacy-v03/1` 与候选按[原动作路线](../../tools/unified/routes.mjs)每步重建消费者，检查档字节、视图和现场回顾。Chrome 从隔离目录 `/unified/` 选案，办理后关页续读，取消送还零写入，确认后归档。中间步骤列为修订号。

| 路线 | 位移 | 核对或签认 | 同意 | 手动归档 | 耗时／分 |
|---|---:|---:|---:|---:|---:|
| 潮流正序 | 3 | 10 | 11 | 12 | 11／100 |
| 潮流先查排期 | 8 | 12 | 13 | 14 | 13／96 |
| 潮流先带离 | 2 | 10 | 11 | 12 | 11／100 |
| 潮流回访 | 3 | 12 | 13 | 14 | 13／96 |
| 绝望正序 | 8 | 9 | 10 | 11 | 10／102 |
| 绝望离场后补接应单 | 6 | 10 | 11 | 12 | 11／100 |
| 绝望先签认 | 2 | 6 | 13 | 14 | 13／96 |
| 绝望回访 | 8 | 11 | 12 | 13 | 12／98 |

- 潮流在第 1、3 时拒绝，绝望在第 6、8 时拒绝。两案完成位移后原拒绝都关闭。缺项、错误主体、缩减材料、普通调查冒充位移、篡改历史或同意依据均不能取得有效授权。
- 两案在第 31 时分别提交位移、后续手续、同意或拒绝，第 32 时只记耗尽。第 30 时同意、第 31 时手动送还均得 60 分。
- 核对父版 91＋2 的包、来源映射、绑定与槽键。抽取邪教、堕落、欲望 R07，凯旋 R06／R07，改革 R12 和堕落 R05 的旧构建档各五处续至归档。D3 另用欲望 R04 实际办理报告检查结果画布。
- 异类 R07 的离场与发言次序仍待核，未登记。

## 定向复跑

从任务树根目录运行，使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE`、`CHROME` 指向本机模块和浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/relocated-offers.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 0b3ef0ff5d65c87ac95e1915564c68f64dc28bb0 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-relocated-offers.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" trend.r07 despair.r07 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
