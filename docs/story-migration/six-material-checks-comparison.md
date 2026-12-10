# 六行现场材料核对的隔离验收

本批见证包括追杀 R08 一条完整自愿线和五条现场核对前缀。编译器以现有台账和逐包原始 SHA-256 双重核对来源，执行通过已有的 `world.negotiation.materialChecks`。

## 复编

```sh
node tools/story-migration/six-material-checks-comparison.mjs "$SOURCE" "$QA/pursuit"
node tools/story-migration/six-material-checks-comparison.mjs "$SOURCE" "$QA/witnesses" --partial
```

`SOURCE` 为既有 `story-drafts/candidate-data`，`QA` 为隔离临时目录。两个目标各自连续复编，输出目录文件逐字节一致。完整输出只有 `pursuit-r08-comparison` 的本机预览登记，局部输出的 `comparison-entry.json` 为空数组。产物仅由隔离发布树或固定消费者读取。

完整案的 `packSha256` 为 `0f091ef1b6a6f36770717e425fc1a4320276c5ae3eb07ea2bae7bfd09cd7ce5f`，`bundleSha256` 为 `4a22b855764a6052aec89f004c21b70a94bba5213f39194eb7e5595997578865`。旧、新固定档均使用 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 的外层消费者，分别绑定 `legacy-v03` 和 `system-exploration` reader 1。

## 实际执行

下表各行的 `sourcePresent` 均为 `true`。修订和时间取实际核对结束时的值，追杀 R08 另列送还结果。

| 行 | `compiledScope` | 原核对路径与材料 | 核对修订／时 | `omittedSourcePointers` 与待决效果 | `consentReached`／`returnReached` |
| --- | --- | --- | ---: | --- | --- |
| 追杀 R08 | `isolated-comparison` | `/actions/6`，`invite, id-b`，另核查 `silent` | 8／8 | 空 | true／true |
| 王道 R09 | `material-check-witness` | `/actions/7`，`truth, movement, supply` | 14／14 | `/actions/8`，解除王室阻碍 | false／false |
| 征战 R09 | `material-check-witness` | `/actions/6`，`war, mage` | 9／9 | `/actions/7`、`/actions/8`，引开眼线、摆脱围堵 | false／false |
| 邪教 R05 | `material-check-witness` | `/actions/6`，`list, release` | 8／8 | `/actions/7`，本人持有合法旧物及获准携带 | false／false |
| 潮流 R11 | `material-check-witness` | `/actions/6`，`bill, original` | 11／11 | `/actions/7`、`/actions/8`，停印停发、告知结果并解除冲突 | false／false |
| 迷途 R09 | `material-check-witness` | `/actions/4`，`id-a, id-b` | 7／7 | `/actions/6`、`/actions/7`，可撤销试验、原样收回 | false／false |

追杀 R08 的原动作顺序如下。新侧从源映射读取公开命令。读线路静默核查单只取得 `silent`，现场核对才产生 `verify`，同意与手动送还是各自独立的提交。两套固定消费者均冷读到修订 10、9 时和 104 分。

```text
do-id-a → do-invite → go-0-1 → do-id-b → identify → open
→ do-silent → do-verify → agree → send
```

六行新侧均记录一个由现场本人得出的 `compared` 结论。旧、新固定消费者逐步核对原动作、事实、地点、时数、短拍和冷读。缺材料、重复材料或错物证、错目标、错地点、未开谈、拒绝后再提交及伪造结果未取得核对或同意资格。迷途身份本身使用两份核对材料，所以缺一份时在开谈之前就被拦下。邪教揭穿后扣物拒绝可冷续到 9／9，迷途只作口头保证可冷续到 8／8。迷途核对后仍能实地查验对照试片，试验和收回仍各需一次独立执行。

局部案保留原同意前置，所列省略效果无取得路径。把原同意条件改成刚核对的结果，局部编译会拒绝。删除显示剧情后，已核对局部档仍可冷读，原同意条件仍有效。追杀额外验证了缺 `silent`、错人送还和从 31 时提交核对；耗尽落档只记录失败，不产生 `verify`。

以下 `executedSourcePointers` 为旧、新对照中实际成功提交过的原路径并集，含各行的拒绝及移动反例准备。临界失败的提交未计入新增成功路径。

| 行 | `executedSourcePointers` |
| --- | --- |
| 追杀 R08 | `/actions/0–9`，`/edges/0–1` |
| 王道 R09 | `/actions/0–7`、`/actions/9`，`/edges/0–1`、`/edges/3–5` |
| 征战 R09 | `/actions/0–6`、`/actions/9`，`/edges/0`、`/edges/3–4` |
| 邪教 R05 | `/actions/0–6`、`/actions/8`，`/edges/0–1` |
| 潮流 R11 | `/actions/0–6`、`/actions/9`，`/edges/0–1`、`/edges/3–4` |
| 迷途 R09 | `/actions/0–5`、`/actions/8`，`/edges/0–1`、`/edges/3–4` |

Chrome 覆盖追杀 R08 的自愿与公开呼喊两线。自愿线在核对、本人同意和结案三个修订冷续，取消最终确认保持档字节和写入次数。公开呼喊发生在修订 8，冷续后只有返程可执行，返回车厢管理员处后仍无同意或报告。热点消失是交互投影，现场人物迁离、围堵和强制处置未作执行见证。另五案的范围为固定消费者局部核对，共计零次结案。
