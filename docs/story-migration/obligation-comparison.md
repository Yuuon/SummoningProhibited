# 《欲望》契约解除隔离对照

| 原表行 | 固定原包 SHA-256 | 源动作和关系范围 |
| --- | --- | --- |
| `desire.r06`，`BO6:BU6` | `703936f17684398aa231b4dd3e4cc5daa7e44616018cec3e4c75421c702ce899` | `/actions/8` 消费 `breach`，在魔女旧址解除该原约 |
| `desire.r09`，`BO9:BU9` | `3d65da712d55523535e877636ece597c07a3d37aaffe20d35b7e0c8f0773df63` | `/actions/7` 消费 `match`，仅解除同名本地人的指定错误关联 |
| `desire.r12`，`BO12:BU12` | `b9c9c5c453fbe9dc8b197d1f7b0ecf2fe8827cece2f1ade679bacaf91a0af9c8` | `/actions/7` 消费 `proof + name`，已核身、已开谈后向本人解除旧约 |
| `desire.r11`，`BO11:BU11` | `f0d6b24fe86d64e8e55f883141462396b9631b250a38858f96abd8ba6e4b9bc0` | `/actions/7` 消费 `compare`，解除原始契约，局部见证 |

`releaseObligation` 接收当前修订、对象和关系标识。一次有效提交将指定关系从 `active` 变为 `released`，按源动作扣时，并记录 `obligation-released` 的范围、地点、对象、依据及修订。本人同意校验关系状态、成功事件和解除事实。解除不写同意回执，也不执行送还。R12 的 `name` 是本人开谈后留下的称谓确认，角色标识始终为 `subject`，提交无需旧名。

| 案例 | 历史线 时／分 | 乱序取材线 时／分 | 两线解除修订 |
| --- | ---: | ---: | ---: |
| R06 | 15／92 | 12／98 | 14、11 |
| R09 | 13／96 | 11／100 | 12、10 |
| R12 | 12／98 | 10／102 | 11、9 |

R11 在第 11 修订解除。旧侧请求同意返回 `evidenceRequired`，新侧仍锁定同意并拒绝送还。两侧均可在解除后触发原拒绝，工时和拒绝陈述一致。旧侧另执行问责后以 13 时／96 分归档。新侧的 `/actions/8` 仅作为缺执行契约的源指针保留，`audit` 仍是独立的同意门槛。局部输出的目录登记为空。

旧、新固定读取器逐节点对照三完整案的 11 地点、14 边、34 动作、3 次同意、32 热点、28 组短拍、22 卡及 13 关系线。每案分别执行原拒绝，冷续后校验同意和送还仍被拒。另验提早、错目标或关系、重复、过期修订、伪造事实或事件、改名跨包档、同意前送还及同意后送错人。将案、人物和关系改名后，新的固定数据仍只更新绑定的一条关系。

R06、R09 第 31 时发起解除均只保存第 32 时的失败，关系仍有效且无解除事实或同意。R12 在原拓扑为同一现场到达时，已满足解除的有效前缀耗时为偶数。实测第 30 时解除在第 31 时成功，随后尝试同意在第 32 时失败且无回执。

Mac Chrome 从三个隔离新入口走完历史线，验证解除前后冷续、从案卷免费回看解除短拍、本人同意后冷续和手动送还。另实跑 R12 原拒绝并冷续回看。旧包、乱序取材、R11 局部及其余反例由固定读取器逐步对照。

## 复编与复跑

```sh
node tools/story-migration/obligation-comparison.mjs "$CANDIDATE_DATA" "$QA_DIR/full"
node tools/story-migration/obligation-comparison.mjs "$CANDIDATE_DATA" "$QA_DIR/partial" --partial
```

两组输出分别独立复编，文件逐字节一致。完整清单 SHA-256 为 `91eb84cd17bc165ec21ca887c1772a582f5ce2d35fe2eb8d4a3b4548c2f01aa9`，局部清单为 `685f72712c2d8a37c8e11b3bac7d26e928d5fc11444676fc1108af484399e35c`。源映射保留原节点、目标、材料、开谈、排除、身份条件、关系范围、代价、短拍及同意的原包指针。只将完整输出的目录登记和 JSON 放入隔离发布树，从 `/?case=desire-r06-comparison`、`/?case=desire-r09-comparison` 和 `/?case=desire-r12-comparison` 进入。

运行 `node --test test/obligation-comparison.test.mjs` 时，`OBLIGATION_OUTPUT`、`OBLIGATION_PARTIAL` 和 `WORLD_COMPARISON_SOURCE` 分别指向完整输出、局部输出和原包目录。`OBLIGATION_B1` 指向 `c50b6732462859b19f5c7b1242f884dbd458be6c` 的 `tools/legacy-batch`。`WORLD_FIXED_CONSUMER` 指向同一提交的 `tools/fixed-case/consumer.mjs`，由该模块加载本候选的运行代码。旧侧使用 `legacy-v03` reader 1，新侧使用 `system-exploration` reader 1。
