# 改革 R12 与堕落 R05 的现场见证和封存

以 `2ba154927932cf91e5f028974c1de09869303e2e` 的 89 条完整线、2 条局部参照为基线。两条新增隔离候选使用 `unified-23`，待独审。[生产映射](../../tools/story-migration/custody-comparison.mjs)固定两份旧包的 SHA-256，[共用规则](../../dist/world-custody.mjs)按包绑定和现场热点记录见证、封存及后续办理。

- [改革 R12，AQ12:AW12](../节点大纲.md#L125) 有 13 个原动作、11 个短拍、6 条边。联名与手册分别实查。见证后封存，只有已核验的安全版交给原班组共管。封存记录继续有效。这三步均可先于认人、开谈。
- [堕落 R05，CM5:CS5](../节点大纲.md#L212) 有 11 个原动作、9 个短拍、2 条边。鉴定摊见证到场与本人签约时的见证参与分别来自原动作 5 和 7。动作 6 完成封存并记录保管单签章。签约回执引用此次封存和另行核实的密信，两项均来自鉴定摊，密信可后查。没有新增随行、角色位置、背包物品或司法结果。

## 两案分别验收

种子 7。固定 `legacy-v03/1` 与候选按[原动作路线](../../tools/unified/routes.mjs)逐步重建消费者，核对存档原字节、视图、现场回顾与原轨进度。Chrome 从隔离目录 `/unified/` 选案，分段关页续读。办理、本人同意及零时手动送还分别提交。表中各步骤为修订号。

| 路线 | 见证 | 封存 | 共管或本人签约 | 本人同意 | 手动归档 | 耗时／分 |
|---|---:|---:|---:|---:|---:|---:|
| 改革正序 | 8 | 9 | 10 | 13 | 14 | 13／96 |
| 改革先开谈、反序核材料 | 12 | 13 | 14 | 15 | 16 | 15／92 |
| 改革先共管 | 5 | 6 | 7 | 16 | 17 | 16／90 |
| 改革封存后回访 | 8 | 9 | 12 | 15 | 16 | 15／92 |
| 堕落正序 | 3 | 4 | 9 | 10 | 11 | 10／102 |
| 堕落先开谈 | 7 | 8 | 11 | 12 | 13 | 12／98 |
| 堕落先封存后核密信 | 1 | 2 | 9 | 10 | 11 | 10／102 |
| 堕落跨场补密信 | 2 | 3 | 9 | 12 | 13 | 12／98 |

- 原拒绝在改革第 8、12 时及堕落第 6、9 时生效。迟拒保留见证与封存记录，后续办理、同意和送还均关闭。共管或签约完成后拒绝关闭。
- 第 31 时分别提交改革封存、共管、同意及堕落封存、同意。第 32 时仅记耗尽，已有记录不变。
- 堕落的普通调查对照仍有真实签约和 102 分，但修订 4 的依据只有 `read:point-site0-2:seal`。候选拒绝这种替换，也拒绝错见证来源、跨包保管记录、错修订、重复办理和将封存部分冒充共管版本。
- 逐项对照原 89＋2 的包、来源映射、绑定和槽键。抽取以下犯上 R05、追杀 R05、迷途 R11、堕落 R06、改革 R09、绝望 R11 和改革 R10 的父版存档，各从五处冷续至归档。D3 另以欲望 R04 的真实办理报告对照，修改内部基准不改变结果绘制。取消送还确认零写入。

## 定向复跑

从任务树根目录运行，使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE`、`CHROME` 指向本机模块和浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/custody.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 2ba154927932cf91e5f028974c1de09869303e2e dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-custody.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" reform.r12 fall.r05 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
