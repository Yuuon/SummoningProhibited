# 绝望 R11 与改革 R10 的现场隔离和复验

[原表 AI11:AO11](../节点大纲.md#L107) 和 [AQ10:AW10](../节点大纲.md#L123) 对应[固定输入映射](../../tools/story-migration/continuity-comparison.mjs)。以 `115974f27e60baa20ffe278a5740d6560f7085a0` 的 87 条完整路线、2 个局部参照为基线。隔离目录新增两份 `unified-22` 候选，待独审。每案 11 个原动作、9 个短拍，移动沿原边。

[共享规则](../../dist/world-continuity.mjs)将案包绑定、隔离对象及保留功能热点共同用作实例标识。现场办理独立于认人和开谈，复验引用本次隔离及原依据。本人同意另行记录，现场手动送还时复核各次修订。

- 绝望的 `trial` 只产生试验记录，`core` 改变本局状态，`beacon` 再核验保留功能。核心结果只在本局记录，不生成库存物品。
- 改革的 `stop` 先于 `separate`。独立的 `backup` 可先取得，`drill` 同时引用隔离与备援记录。演练沿用原热点，无新增移动、交接或角色。

## 两案分别验收

种子 7。固定 `legacy-v03/1` 与候选按[原动作路线](../../tools/unified/routes.mjs)逐步换消费者核对存档字节、视图和现场回顾。Chrome 从 `/unified/` 选择两行，办理后关页再续，核对取消零写入、玩家手动送还和结果画布。表内步骤列为修订号。

| 路线 | 依据 | 试验或备援 | 隔离 | 复验 | 本人同意 | 手送 | 耗时／分 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 绝望原序 | 2 | 5 | 6 | 7 | 10 | 11 | 10／102 |
| 绝望先开谈 | 7 | 9 | 10 | 11 | 12 | 13 | 12／98 |
| 绝望先办现场 | 1 | 3 | 4 | 5 | 12 | 13 | 12／98 |
| 绝望隔离后回访 | 2 | 5 | 6 | 9 | 12 | 13 | 12／98 |
| 改革原序 | 4 | 7 | 5 | 8 | 11 | 12 | 11／100 |
| 改革先开谈、先验备援 | 9 | 7 | 10 | 12 | 13 | 14 | 13／96 |
| 改革先办现场 | 4 | 2 | 5 | 7 | 15 | 16 | 15／92 |
| 改革复验前回访 | 4 | 7 | 5 | 10 | 13 | 14 | 13／96 |

- 早拒及隔离后迟拒分别在绝望第 6、9 时和改革第 7、10 时。原拒绝作为陈述保留，既有记录不回滚，此后不能复验、同意或送还。复验成功后拒绝关闭。
- 两案分别在第 31 时提交隔离、复验、同意。第 32 时只记耗尽，未写入当步成功事实或回执。
- 缺依据、普通同名调查、错目标、跨包回执、篡改修订及重复提交均受阻。改革的交接对照同得 100 分且有修订 8 的交接记录，仍缺本局复验依据，不能换绑续读。
- 原 87＋2 对比包、来源映射、绑定和槽键。定向续读邪教 R06、绝望 R10、改革 R09、迷途 R06／R09／R12、潮流 R12 的旧构建档。D3 另用欲望 R04 的实际办理报告对照。

## 定向复跑



从任务树根目录运行，使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE`、`CHROME` 指向本机模块和浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/continuity.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 115974f27e60baa20ffe278a5740d6560f7085a0 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-continuity.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" despair.r11 reform.r10 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
