# 绝望 R09 跨地点调派与交班隔离验收

直接父提交为 `8114eaa894248b277366064caeea7b28640746fd`。统一隔离目录新增绝望 R09 一条完整自愿线，共 **67 条完整线、2 条独立局部参照**。入口为 `/unified/?row=despair.r09`。固定原表 `AI9:AO9`。源包保留 12 个动作、10 个短拍、8 项证据、6 条地图边、1 个本人协议。

| 固定项 | SHA-256 |
| --- | --- |
| `despair-r09-pack.json` | `a2ff40b2b05814b26e8d9da44caed8dd386dc6e55cc76d13e8b36bbab14e8ec1` |
| 隔离包，`system-exploration/unified-9` | `7d577c423e0f2c0db67a59d4dcdee3a23da8d0d63ef6fa3a359e459ce92efd26` |
| 来源映射 | `3734e3007a3ca5a976ae9e64ac9101d2caac4db53ffe1e573f5057e0175e1233` |
| 包与来源映射绑定 | `2c370d54a4be4a8e3030b3ec4558355145ba98e4be1deb33bf2f1472da819659` |
| 统一清单 | `6bd4815014bea28868a4d3d0eb0c9a6b9b9d706f16c309ff0e0332c9dd1d5ab6` |
| 运行时清单 | `1d501371a561bdd5dc973781d2786b6c234672b2571ed89d51004afeb5a4c901` |

调派复用 `localHandoff`。原 `/actions/7` 在 `site0/point-site0-3` 执行，原证据与短拍明确工兵已到接应点。一次行动记录发起点、原热点、接应点 `site2`、工兵、到场事实与修订。玩家仍停在工兵柜，协作者仅参与本次交班。交班独立提交，核验本人在场且已认人开谈、未拒绝、工兵真实到场、独立结构验收和接应容量。原到场叙事已在调派动作中完成，本批未增加等待、人物或签章。

| 正线的事务 | 修订或依据 |
| --- | --- |
| 工兵柜调派并记录到场 | 3 |
| 结构验收、接应容量 | 2、7，各回指原热点，分别来自 `/actions/5`、`/actions/6` |
| 接应点实际交班 | 10，`local-handoff-completed` 引用上述三个修订 |
| 本人同意、玩家手动送还 | 11、12，同意回指交班修订，送还耗时为零 |

种子 7，Chrome 从统一目录实跑常规线和先调派线，两条均 11 时、100 分。开谈后回访补调派为 15 时、92 分。调派、交班、同意和归档均关页冷续并比对原字节。取消最终确认零写档。双单已齐且工兵已到场、尚未交班时，仍可提交错误摘要，11 时拒绝并可冷读。绝望 R09 与欲望 R04 的实际结算绘制通过 D3。

Node 使用固定新旧消费者逐步对照，另跑交班后离开再回来（13 时、96 分）、只读摘要后继续正线（12 时、98 分）、仅凭摘要主动劝走（8 时拒绝）。缺任一张实查单、缺到场、未认人开谈、错对象、拒绝后补办均被拒。重复调派、重复交班拒绝。31→32 时交班或同意只写耗尽失败，已有交班记录照常保留。同意在第 31 时取得后可零时送还。同分的普通调查包缺真实交班，改绑后冷读拒绝。篡改调派地、到场地、协作者、来源热点、证据或同意修订均无法续读。

两次隔离构建逐字节一致。原 66+2 案包、来源映射、固定绑定和档槽逐项一致。迷途 R07、邪教 R10、以下犯上 R06 的同地交接档和绝望 R04、R06 的旧调派／到岗档定向冷续通过，包括送还前和归档。新能力只在本次隔离案登记，正式池增量为 0。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向固定只读候选目录。`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/cross-site-handoff.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive 8114eaa894248b277366064caeea7b28640746fd dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-66" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-67" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-cross-site-handoff.mjs "$qa_root/build-67" "$qa_root/build-66" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-67" "$qa_root/node.json" despair.r09 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-67" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
