# 统一目录增量：迷途 R07、邪教 R10 的同地人员交接

基线为已审的 `fbd148d72399ca08752d8a2281f260393ae46d0f`。按原表行键去重后 43→45，原 43 行的绑定、案包和来源映射逐字节一致。正式池增量为 0。

两案共用可选规则 `world.localHandoff`，凭已核材料完成现场人员交接。迷途 R07 以连续行动记载为依据，由已就位的可信陪送人参与本次陪送交接。邪教 R10 以主备出口勘验为依据，与已就位的可信接应人交接。两份固定原包均无物品实例或物权转移声明。就位与交接只记录本次现场协作，不推导全局角色移动。

| 行与坐标 | 固定原包 SHA-256 | 隔离案包 SHA-256 | 来源映射 SHA-256 | 动作／边／短拍 |
| --- | --- | --- | --- | --- |
| `lost.r07` · BG7:BM7 | `03a3ae2a68840dfa7086e8a319cfd9d899e0b62271c5bbc8618d00db23e2007b` | `b3bc4f76c63edd245383a9bbdb897177f8c090848e449e155fd5e1bd52df3c1e` | `ef20f1fbcbd605a1bbbce3d92408bcb1933e2f572fd719787ec081b5ced89003` | 11／2／9 |
| `cult.r10` · BW10:CC10 | `5ae1764db31d0bb154d0305db36f250f2b74ff644056c4f20f07e6f7fbe96bc2` | `3720e17d4f92b3d69f1f19c1d3725b90af9b13c22344781eb2c8cf9cf038e50a` | `dfab885002e8801aa5bb68f05b2803b7ebf5a28253fb5328b3d440a1d4f64e3a` | 12／6／10 |

原台账与原表沿用 [rows.mjs](../../tools/unified/rows.mjs) 的固定摘要。两次构建逐字节一致。45 行 manifest SHA-256 为 `4e70a22373550a95abd9822aca50054234ef0f4c9032aea14e4d33ff75f993ec`，运行时清单 SHA-256 为 `4e7baff4f46c321de2e6ad9ee563b8cce731c285b7d6cc773043b14b265dd60c`。Chrome 核对 53 个实际模块响应，交接执行模块 SHA-256 为 `1e535ec183b2619f881ca4605b3379489b8d57bf3f81945914c2302011c0119e`。

## 定向验收

从统一隔离入口用 Chrome 各走正线和换序路线。正线在就位、交接、同意、归档分别关页续读，另冷续就位后拒绝档。两条正线和两条换序路线也用 `legacy-v03/1` 与 `system-exploration/unified-1` 的固定读者复验。

| 原表行 | 协作者和出处 | 正线修订号（就位／交接／同意／送还） | 耗时／分数 | 换序与拒绝 |
| --- | --- | --- | --- | --- |
| 迷途 R07 | `companion`，`site1/point-site1-3`，原动作 6、7 与交接短拍。身份证人仍在独立热点 `point-site1-2` | 7／9／10／11 | 10／102 | 可在修订 4 先就位，之后补连续记载、认人和开谈。正线就位后拒绝在修订 8 冷读 |
| 邪教 R10 | `reception-contact`，`site2/point-site2-5`，原动作 7、8 与原接应人热点 | 9／11／12／13 | 12／98 | 验备路后可在修订 7 先就位，再验主路、认人和开谈。正线就位后拒绝在修订 10 冷读 |

就位事件记录协作者、地点、办理热点、源事实和修订。人员交接在原地点与已就位的协作者、已核明身份并开谈的本人共同办理，记录调查员、协作者、本人、地点、前序就位修订和本次交接修订。本人同意单独提交并绑定交接修订，最后在原本人热点手动送还。缺就位、缺材料、邪教缺备路、未认人开谈、离开现场、错协作者、错送还对象和重复提交均有拒绝对照。就位后主动拒绝保留历史就位事件，交接和送还仍被拒。

迷途 R07 的修订 8→9、邪教 R10 的修订 10→11 均产生独立的人员交接事件，物品格、库存与全局角色位置均未变化。普通核对不能替代这次交接。隔离反例通过阅读与核对取得同分，档内缺少交接事件与参与者记录。将该档改绑到本批交接规则的案包时，固定读者拒绝冷读。伪造前序就位修订、回执交接修订以及删去同意选项上的交接绑定也被拒。

末时检查通过实际地图移动消耗时间。30 时执行交接可在 31 时记录交接，下一时点耗尽时无同意回执。31 时启动的就位操作和邪教交接操作均在 32 时失败，无相应成功记录或事实。

绝望 R04 的跨地点 relief（修订 14、13 时、92 分）和迷途 R04 的既有 handoff（修订 17、17 时、90 分）在 43 与 45 案两次构建中定向跑通，归档及现场回顾一致。既有存档槽仍按原 manifest、原绑定和原入口复建，无自动迁移。

## 复跑

`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`。本机 Node 执行下列命令，`PLAYWRIGHT_MODULE` 与 `CHROME` 使用绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-handoff.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs |
  tar -xf - -C "$qa_root/reference"
git archive fbd148d72399ca08752d8a2281f260393ae46d0f dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-43" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-45" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-local-handoff.mjs "$qa_root/build-45" "$qa_root/build-43" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-45" "$qa_root/node.json" lost.r07 cult.r10
node tools/unified/verify-browser.mjs "$qa_root/build-45" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```

手动服务用 `node tools/unified/serve.mjs "$qa_root/build-45" PORT`，原 43 行入口用原端口服务 `"$qa_root/build-43"`。生成物和运行记录留在临时目录。
