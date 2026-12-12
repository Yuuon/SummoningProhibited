# 以下犯上 R06 与堕落 R09 隔离验收

直接父提交为 `3671f911998fa2ab79b8a43bc2a37149bb4a4b98`。统一隔离目录新增 2 条完整自愿线，合计 **66 条完整线、2 条局部参照**。沿用 `system-exploration/unified-1`。原 64+2 案包、来源映射、固定绑定和档槽逐项一致，正式池增量为 0。

| 隔离入口及原表 | 旧包 SHA-256 | 隔离包 SHA-256 | 来源映射 SHA-256 |
| --- | --- | --- | --- |
| `/unified/?row=uprising.r06`，`AY6:BE6` | `d75d9a5e8e750399580e8499b218559ebcd5da2530aa4b7beddc045ec4754aec` | `6244084c5b77d09ea1aab200b103169dcc60fcf95028f284c9169a8bb495abf3` | `f8c9b3877498b827db1a2329288951a76ff91c2c8fa88faa204e9cdece5b003b` |
| `/unified/?row=fall.r09`，`CM9:CS9` | `509c89e13c434262ec90a453fb440d4b13a3985718f988f5c71837248e071ce9` | `33426fd5f4f2fb126a81ba898f86d3d39412c6f7512f9f836178aa8f4114db95` | `dda47cbbd3a9a20de3e01cb7ac4de56241764367b817ffda1439ee1426285fea` |

- 以下犯上 R06 每案保留 12 个原动作、10 个短拍、2 条地图边及 1 个同意协议。调查原契、独立结清记录与断线指令后，在 `site1/point-site1-4` 依 `/actions/7` 请见证人就位。正路修订 9 产生 `collaborator-ready`，修订 10 依 `/actions/8` 完成同地交割，记录调查员、见证人、本人及就位修订号。修订 11 本人同意并引用交割记录，修订 12 手动送还，共 11 时、100 分。玩家没有付款，库存与人物位置均无变化。
- 堕落 R09 保留 12 个原动作、10 个短拍、6 条地图边及 1 个同意协议。独立更夫日志与断桥痕迹支持 `/actions/6` 的记录棚互查，可在认人前完成。修订 10 的 `compared` 来自在场本人对 `cross` 的核对，修订 11 依 `/actions/8` 产生本人签认及核对修订引用。修订 12 另取同意，修订 13 手动送还，共 12 时、98 分。验收范围是核对、签认和本人同意的移送，原包未提供独立司法裁决、收押或接收机构签收。
- 种子 7，Chrome 从统一目录选择、操作、关页冷续并归档。两案换序均为 13 时、96 分，分别验证先请见证人再补材料，以及先查日志并开谈再去断桥。事务完成前的后段拒绝冷续分别为修订 10、11，仍不能结案。核对、见证就位、交割、签认、同意及送还的冷续检查原始字节，取消最终确认零写档。两案与欲望 R04 的真实结算画布通过 D3。
- 固定旧 reader 与新消费者逐步对照，覆盖缺前置、错协作者、错签约 ID、错误对象、早晚拒绝、伪造修订及两份同分的普通调查对照。普通调查对照缺有效交割或签认记录，改绑后冷读拒绝。两案第 31 时取得同意后仍可零时送还。以下犯上交割、堕落本人同意分别在 31→32 时只写耗尽失败，无成功效果或新同意回执。原迷途 R07、以下犯上 R05 和堕落 R10 的基线活动档通过定向冷读。

两次构建逐字节一致。统一清单 SHA-256 为 `4324bb1a052ebb5cff8e21c0870b8f51c530565e8ab31808724bfc8c5a657a09`，运行时清单 SHA-256 为 `7f4c35a3115f36def42395bbb6be3a73b0c329ebce6e3c2b8f447e41085b9791`。本批范围限表中两案。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向固定只读候选目录。`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/return-transactions.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive 3671f911998fa2ab79b8a43bc2a37149bb4a4b98 dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-64" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-66" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-return-transactions.mjs "$qa_root/build-66" "$qa_root/build-64" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-66" "$qa_root/node.json" uprising.r06 fall.r09 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-66" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
