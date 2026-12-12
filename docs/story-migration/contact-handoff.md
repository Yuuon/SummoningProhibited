# 邪教 R04《配水单》隔离验收

直接父 `57369b1dcb3030f3fef4a1f63f7d1fd057a7ca26` 已审 102 完整、2 局部。本次仅增加 `cult.r04` 一条候选自愿线，待独审。入口 `/unified/?row=cult.r04`，种子 7，读器 `unified-32`。

原表 BW4:CC4（节点大纲第 185 行），固定包 `cult-r04-pack.json`，版本 `v04-cult-r04-s1`。原表提及按可行性打断召唤源，原包没有该分支的动作、判据或结果。本次只验收原包已有的救援后自愿送还线，未实现或计入可选断源。

## 来源与履行

11 个原动作、6 条移动边、9 个短拍。下标从 0 开始。三项依据由三个不同原热点实查取得，调查次序可变。接应与院门同在 site2，办理点各自独立。

| 源动作 | 现场 | 主轨修订 | 观察结果 |
| --- | --- | ---: | --- |
| /4 配给 | site0/point-site0-2 | 1 | ration |
| /5 轮换 | site1/point-site1-4 | 5 | rotation |
| /6 接应 | site2/point-site2-3 | 7 | meet |
| /7 院门交接 | site2/point-site2-4 | 8 | local-handoff-completed，引用 1、5、7，取得 rescue |
| /0、/1 认人开谈 | site2/subject | 9、10 | 此前已可救援 |
| /9 本人同意 | site2/subject | 11 | 同意事件和回执均指向交接修订 8 |
| /10 玩家手动送还 | site2/subject | 12 | 取消零写入，确认耗时 0 |

交接回执保留原动作 ID、事实、地点、热点与实查修订。同意与送还重验三份历史及办理记录。只有声明了 `receiverInput` 的新包使用三来源约束。旧两来源交接保留原绑定。

## 定向结果

旧 `legacy-v03/1` 和候选逐步重建消费者，比对各自原档字节、公开视图与现场回顾。Chrome 158 从隔离目录操作真实热点，在调查、交接、同意、归档处关页冷续。主轨 Chrome 与 Node 归档字节摘要相同。

| 路线 | 归档修订 | 时 | 分 |
| --- | ---: | ---: | ---: |
| 先查配给，救援后认人 | 12 | 11 | 100 |
| 先开谈，再查接应、轮换和配给 | 15 | 14 | 94 |
| 先救援，再补身份双证 | 14 | 13 | 96 |
| 救援后离场再返回 | 14 | 13 | 96 |
| 30 时同意，31 时手动送还 | 32 | 31 | 60 |

- 三项逐一缺失时不能办理，失败命令不写档，补齐后可继续。主动选择 /8 在第 7 时或三证齐备后的第 10 时留下拒绝，冷读和往返均不能恢复。交接后拒绝关闭，不能重复办理或越过本人同意。
- 通过原地图移动到第 31 时，分别提交接应、救援、拒绝或同意，均在第 32 时耗尽，保留前序记录，不写当次结果。
- 普通调查对照也得 100 分，仅有 `researched` 和同名事实。去掉接应要求的两来源内存对照跳过接应得到 102 分。两份对照档均未登记，改绑后均报 `invalid-save-state`。另验错地点、错目标、重复来源、未来修订、伪造交接和同意引用。
- 五条成功路线及欲望 R04 的真实 D3 结算画布均通过基准变更对照，页面及无障碍标签未泄露基准。主轨显示 100 分、11/32 时、剩余 21 时。
- 两次构建逐文件一致。父版 102＋2 的包和来源映射字节、固定绑定与槽键相同。追杀 R06、绝望 R12/R09、追杀 R04、潮流 R04、绝望 R08、堕落 R08 各五处父档冷续，最终归档字节一致。

## SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `f86898f923b5739b7f7fe17b8bf33ffe6f44562012c474543abaec770555c447` |
| 候选包 | `eab69ebc00b0a9aef9b31066b0ac3fb9ce3ed4a423c15f19fb2ba3d85bc046f8` |
| 来源映射 | `3a75403a1fcc1b214f5f437e1d4837e7146cafa5dd7afa4de1daa92896384c24` |
| bundle | `0c7dfd601ca65772f05b37476b6a9ccd18dc369d7eb02f571833760d6bde333e` |
| 完整目录 manifest | `6144d5b508a874354005904f679e591acef11208fe35aecc35203b03b167ffc9` |
| 运行时 | `944cb4aa54f2d25d0955a79b96d6c4f1b5966159beaa65eb924accd7933df6b2` |
| 模块指纹清单 | `f56939643a47234474bf6a0ac27e264ebfb7eb10583f46d6e7a901bbe52a0ae7` |
| 主轨归档 | `9f61cb452db3163e000182a7b8fb39f3b09d0553fac79f2a02edd78b0bd10e4d` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别为本机 Playwright 模块与 Chrome 可执行文件的绝对路径。子 shell 退出时清理本轮临时产物。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/contact-handoff.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 57369b1dcb3030f3fef4a1f63f7d1fd057a7ca26 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-contact-handoff.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" cult.r04 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"

)
```
