# 堕落 R04 独立审理与自愿移送专项

父提交 `268aba2ffba4bb09cf73f79594ffa8e0bf18b228`。隔离目录新增 `fall.r04` 一行，候选共 105 完整＋2 局部，待独审。默认入口 `/unified/?row=fall.r04`，种子 7，读器 `unified-35`。只在带 `--protection-witness` 的构建中保留[切片 A](witness-protection.md) 的独立技术样本。它继续用 `unified-34`、原槽和原包，不能审理、同意或结案。

## 原动作和凭据

原表 CM4:CS4（节点大纲第 211 行），固定输入 `fall-r04-pack.json`，版本 `v04-fall-r04-s1`。下标从 0 开始。主轨先取身份证明 A，再安置和取证，到第二处取身份证明 B，前往现场勘验、核身和开谈。

| 原动作 | 主轨修订 | 必须核对的记录 |
|---|---:|---|
| /4 安置，/5 口供 | 2、3 | 两处原热点分开。口供引用在先的安置回执。安置无取证条件。 |
| /6 火场勘验 | 7 | 勘验独立取自 `site2/point-site2-3`，允许先于安置。 |
| /0 核身，/1 开谈 | 8、9 | 同一现场的本人。 |
| /7 审理 | 10 | 在 `site2/subject` 按原序出示 `[scene,voice]`。一次 1 时的 `compared` 同时记录 `independent-review-completed`，回指前五项修订、本次修订、原动作、地点、本人及包和来源绑定。 |
| /9 同意，/10 移送 | 11、12 | 本人同意事件与回执均引用审理修订 10。玩家确认后以 0 时移送，再验全链。 |

`/actions/7`、`/evidence/5` 与 `/investigation/investigationBeats/do-judge/0` 固定原审理结果和本人认责。本人为交涉对象。没有新增裁判、处罚、裁量或移送权限。

## 定向实测

Node 24.3.0 对照 `legacy-v03/1`，每步以新消费者读回各自档字节、视图和现场回顾。Chrome 158.0.8127.108 从统一目录选择本行，主轨在修订 2、3、7、10、11 和归档后关页续读，取消移送零写入。

- 主轨修订 12，11 时，100 分。先开谈勘验再回去安置、审理后回访、延后取证三轨均为修订 14，13 时，96 分。
- /8 买证只在认人开谈后、安置前可选。第 7 时直接拒绝和第 8 时勘验后拒绝都不可恢复，后者保留勘验。缺材料时可以补齐。
- 沿原边移动到第 31 时，分别提交安置、口供、勘验、审理、拒绝、同意，均在第 32 时耗尽，只保留既有记录。第 30 时同意、第 31 时移送成功，60 分。
- 普通调查与核对的内存对照同得 100 分，缺少审理回执。移入该事件、反转或替换材料、篡改位置、来源和修订、换用 A 的安置记录，均不能取得新授权。旧档无迁移。
- D3 实际结果画布只显示评价、耗时、预算和余时。另以欲望 R04 含内部基准的报告核验，改变基准不影响画面。
- 两次默认构建逐文件相同。父版 104＋2 的包、来源映射、固定绑定和槽键逐项比对。凯旋 R12、堕落 R08、邪教 R11 的旧档从同意后续至手动归档，两份局部参照冷续。A 技术样本另验六条浏览器路径。

## 固定摘要

| 对象 | SHA-256 |
|---|---|
| 原包 | `2e76a25e1255f8807cdfe6bcc64cc4e6ccd4835781a850424e1c58fb487362e5` |
| 隔离包 | `3acec2f5659d263fe4ca73cf15c680c3adb0618e7ce922b9d5825a2b1b61cac8` |
| 来源映射 | `6f00b38a1aa8aeaf4a77bae084d914ad13a82a263aafa720838b9204ed923391` |
| bundle | `b0ff7b2dbe5a7b85a73240c9b13cfa97eb2c6be21721222468e22353a01881c5` |
| 完整目录 manifest | `c128d1d14c867cc51bf94a72c828347d4fa12882143ff555045b86a58378b240` |
| 运行时 | `9a862716bee22eaef581d743b8f33bb7e9322cd036fba3b73c87619995b891d6` |
| 主轨归档 | `9fc3730e113bb168eecc43a2c3830f6dad4f92721a781a2b7d03df92edf2a876` |

## 复跑


从仓库根目录运行。`CANDIDATE_DATA` 指向原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别为本机 Playwright 模块与 Chrome 可执行文件的绝对路径。子 shell 退出时清理本轮临时产物。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/independent-review.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 268aba2ffba4bb09cf73f79594ffa8e0bf18b228 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" --protection-witness
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/build.mjs "$qa/technical" "$CANDIDATE_DATA" "$qa/reference" --protection-witness
node tools/unified/verify-witness-protection.mjs "$qa/technical" "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
node tools/unified/verify-independent-review.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
for row in fall.r04 desire.r04; do
  node tools/unified/verify.mjs "$qa/new" "$qa/$row-node.json" "$row"
  node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/$row-node.json" "$qa/$row-chrome.json"
done
)
```
