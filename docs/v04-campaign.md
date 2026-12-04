# v0.4 四案出征与同轮信物

## 四案运行契约

新开的出征依次进入《征战》利己、《欲望》利己、《改革》正义感或多疑、《迷途》正义感。已有三案档在本轮沿用原关序和报告。下一次真正开始新轮时切入四案，沿用原槽、真相与可复核的命令历史。

首次完成伪结局、确认「迎接次日」并成功存档，取得**长期开放资格**。在其后实际开始的出征中，**本轮收集**从四个暗位开始。尚未激活的快照省略 `runTokens`；实际激活时提供 `runTokens.slots`，每个槽位含 `id, label, lit`，另有 `allCollected`。界面仅在有此投影时显示点亮区。后台用已持久化的出征记录校验阶段和现场条件。合格动作在截止前成功，保存后更新画面。观察、取消、写入失败或重复操作均不会多给一次点亮。

信物是本轮的剧情标记。记录不占格、不参加兑换、不依赖交回清单。同轮普通过关、直行、回局补给、存返、刷新和进入替换关保留收集结果。真正开始下一轮时清空四位，伪结局开放资格继续保留。第五关检查当轮四种，凑齐只增加现场核认选择；核认与随后同意合作分别提交，玩家也能选择原战斗。合作后保留现场存档和后续出征入口。[四个可选节点及第四案](v04-four-tokens-proposal.md)

## 已发布的三案存档与复核依据

下文记录旧三案版本的原关序、数据契约和回放轨迹，供兼容性核对。文末的两条三案脚本按旧版第三案终归编写，可在基线 `ca116c5` 复现。用当前默认入口新建存档时，《改革》结案后可直行或回补，须完成《迷途》才出现最终归局。


从已审核的 `ee99784` 接续。第三批以独立出征档串联《征战》利己、《欲望》利己和《改革：泵站的新规》。前两案复用已审核的认人、交涉、现场送还与报告。《改革》从现有正义感、多疑两个案包投影，出征路线只在第三案分流。已有单案入口、v0.3 连关和 v0.2《改革→渡口》继续由各自的 loader 读取。

## 关间选择与道具

- 初次出勤支给五次即时相机和不限次的回声夹。相机可为《征战》的分赏令和《欲望》的账页／原契留影。回声夹沿用《改革》的残响采集与比对。
- 《征战》查过发文签收后，可向军需官签领王室手谕原件。它占 1×1 格，有剧情件标记，普通结案与已审核的证据最优路径均无需领取。原件可在档房交还，领取记录保留。
- 《欲望》走魔女入口问到付款日期后，持件人可在中介所柜员热点选 `use-royal-warrant`。柜员在一次操作中调出付款账页和本地印鉴簿，分别收录 `ledger-read` 与 `seal-checked`。手谕仍在箱内。还须经过本人辨貌和医棚核验，并请本人复核旧账手印、当面谈价、称银交契和确认送还。空手可以正常分两次查账与核印。《改革》没有接收手谕的本地目标。
- 直行把所有已持实例、格位、朝向及剩余次数传给下一案。归局交回持有的全部异界实例，手谕兑 **2** 点试走补给积分，旁通标尺沿用 **1** 点。已交还的原件没有兑换条目。管理局支给件保留原格位，有次数上限的逐件补满。
- `supplyPoints` 是本轮已兑现的补给积分，`scoreTotal` 是本轮已归档报告的得分之和。中途回局结算后停在管理局，下一次出发重置案内状态和时钟。通关归局结束本轮。同档下一轮会重新发放出勤装备并重置本轮报告及补给积分，真相进度随档保留。

## 改革迁移与评分

原案的前庭、调压机房、热点位置、图像引用、线索正文、来源、伊芙和埃达，以及三种收尾的条件、耗时和结果直接取自 `reform.mjs`。可在任一调查场景提交已得的一条身份事实。案卷须已持两份独立来源，接收原簿与副印同为 `intake`，现场见证或独立残响比对均可补另一来源。误判花 1 时，确认伊芙花 0 时。调压机房的原簿、回声夹、条件验证与前庭的原动作都可实走。

新区分 `v04-base-time` 的普通 70／最优 90 档，每偏离基准 1 时调整 2 分，预算仍为 30 时。基准采用各性格能合法完成原案最优解的最短走法。

| 原案动作 | 正义感 | 多疑 |
| --- | ---: | ---: |
| 接收副印、独立现场见证、确认身份 | 2 + 2 + 0 | 2 + 2 + 0 |
| 询问伊芙、往返机房、验证条件 | 2 + 1 + 1 + 2 | 2 + 1 + 1 + 3 |
| 既有最优送返 | 5 | 5 |
| 基准 | **15** | **16** |

两种原案方案也可改查原簿。回声夹路线可以完成认人，需额外采集及当面比对。立即停机解约的最短路线为 7 时，检修交换的最短路线为 8 时，分别沿用原结案动作。检修交换将标尺放入格箱，`report.localConsequences` 保留当地关系与引人注目变化。`report.summary`、`notice` 和 `outcome.result` 沿用原结案表现。第三批用 `image`、`region.nodes[].image` 和短拍 `backdrop.image` 指向旧场景图。旧档继续用 v0.2 评分和旧结案去向。 [原案说明](REFORM.md)

## Neon 路由与档位

推荐登记 `/?campaign=justice` 和 `/?campaign=wary`，主菜单默认展示正义感配置。沿用 `resolveCaseRoute` 的单 selector 及歧义拒绝规范。推荐路由标记 `v04-campaign`，两案头段相同，第三案取路由所选的《改革》配置。浏览器路由和菜单由 Neon 接入。

`dist/v04-campaign.mjs` 提供 `createV04CampaignRun(seed, profile)`、`v04CampaignView(state)`、`v04CampaignDispatch(state, command)`、`loadV04CampaignSave(raw, profile)`、`v04CampaignReview(state, revision)`。分别绑定现用引擎的 `createV03Run`、`v03View`、`v03Dispatch`、`loadV03Save` 和 `v04Review`。用 `v04CampaignSaveKeyForProfile(profile)` 取得 `summoning-prototype-v04:campaign:justice` 或 `summoning-prototype-v04:campaign:wary`，另配对应的 `:home`。持久化的 `state.profile` 及视图的 `campaignProfile` 是出征配置，视图的 `profile` 属于当前案件。出征存档版本为 `v04-campaign-s1`，公用视图标记为 `contractVersion: "0.4", campaignVersion: 1, campaignId: "field-cycle"`。

| `campaignStatus` | 画面与数据 | 可提交操作 |
| --- | --- | --- |
| `active` | 使用本案的 `caseId/configId/profile`、`position`、`region`、`hotspots`、`actions`、`box`、`identity`、`investigation`。案卷与交涉只显示当前案件。 | 同快照的现场动作，地图移动、确认、用物和拾取沿用既有 DTO。 |
| `awaitingTransition` | 本案 `phase: "complete"`，已保存 `report` 与归档列表 `reports`。末次送还／结案短拍播完或跳过后展示报告与 `transitionPreview`。 | 中途给 `direct`／`resupply`，末案给 `finalReturn`。 |
| `resupply` | `position: "bureau"`，案件标识、时钟和当前报告为 null。用 `lastTransition` 示已兑现的清单，`box` 示补满之后的随身物品，`nextCaseTitle` 示去向。 | `depart`。 |
| `finished` | 管理局整轮结算，展示三案报告、积分、归局清单和真相进度。 | `restart` 保留真相进度。归局后如果快照提供 `ending-enter`，也可进入第五关替换关。 |
| `falseEnding` | `falseEnding` 提供替换关的当前对手、战况或战后剧情。 | 读取当前快照中 `entry: "campaign"` 的互动。进入和迎接次日均需确认。 |
| `failed` | 保留耗尽视图及本轮此前的报告和积分。可消费首次耗尽闪回事件。 | `restart`。 |

`caseIndex` 从 0 计，在中途管理局仍指刚结案的那一案。直行或补给后出发才推进索引。暂停到主菜单用协调器的 `pauseToHome`。关间归局是独立的游戏动作，恢复到管理局时继续用 `depart`。

### 公开命令、确认与短拍

1. 热点引用同一快照的动作 ID，使用动作的 `type, args, enabled, disabledReason, cost, detail, requiresConfirmation`。转场都在 `actions[]`，带 `entry: "campaign"` 和 `type: "transition"`，在报告或管理局面板绑定。现场手谕的 `type: "use"`，目标取 `args.targetId`。改革认人使用 `entry: "case-file"`，从 `identity.candidates` 选人匹配动作，从 `evidence[].capabilities` 选一条含 `identity` 的事实，用 `{suspectId,evidenceIds:[id]}` 提交。
2. 关间确认用 `transitionPreview[].actionId` 关联动作。`keep` 列确认前的保留实例与格位，`refills` 列补充前后次数，`exchange` 列交回清单，`supplyPoints` 为本次增加值，`supplyPointsAfter` 为确认后的余额。取消关窗即可。确认时用 `buildV03Command(diskRawView, diskAction)` 构建命令，转场参数只含 `{mode}`。
3. 调 `slot.commitCommand` 时传入预览的 `sourceRawSave, sourceRevision, sourceCaseIndex, sourceCampaignStatus`，在锁内按 `diskRawView` 重找同一个动作。仅在 `status === "ok"` 时替换视图，并消费 `dispatchResult.scene` 和 `dispatchResult.flashbacks`。冲突处理用协调器返回的最新档状态。写盘失败时仍可用同一预览重试。
4. 场景短拍兼容 v1，`scene.revision` 为提交后的全程 revision，并带 `caseIndex, caseId, configId, runNumber`。现场移动、转场、耗尽步没有成功短拍。安静结案仍可显示报告。按过去的 revision 从已验证档调用 `v04CampaignReview` 回看。闪回列表由 `truth.flashbacks` 提供，按 ID 显式回看。读档时用存档中的当前视图，自动播放只消费刚确认写入的提交结果。

直行路线的手谕操作是一份真实命令，提交成功的快照为 revision 24。

```json
{"type":"use","actionId":"use-royal-warrant","revision":23,"args":{"instanceId":"royal-warrant","targetId":"account-counter"}}
```

补给路线先用 revision 19 提交回局，读回 revision 20 的管理局快照后再发下一案命令。

```json
{"type":"transition","actionId":"transition-resupply","revision":19,"args":{"mode":"resupply"}}
{"type":"transition","actionId":"transition-depart","revision":20,"args":{"mode":"depart"}}
```

## 真相进度与恢复

《改革》验证本性格的调压条件后，机房出现可互动的环壁倒影。成功察看记录 `return-ring-reflection`，并发放闪回 `return-ring`。首次耗尽另有 `first-expiry`。两类记录按稳定 ID、出征轮次及全程 revision 保存。已收碎片的热点会隐藏，再投旧互动命令会拒绝。读取、回看与下一轮出征均沿用已有记录。

当前演示清单含一片。玩家收齐 `requiredFragmentIds` 后，须确认通关归局，才会写入 `falseEndingUnlocked`，在结算页看到第五关替换关的入口。持有相同进度的旧三案档也可以从此处进入。

替换关沿用原型的 d6 回合制。玩家先与流浪的召唤者交手，再挑战失控的封印物。普通攻击和重击的命中门槛、伤害与对手健康值是本段试作参数。每回合按一次命令保存，刷新后从该回合继续。时间耗尽可以撤回管理局，保留三案的报告与真相碎片。

战胜两个对手后，主角受到嘉奖，感到空虚。玩家在此选择「迎接次日」并确认，成功存档后才写入 `falseEndingCompleted`。次日回到出征开始的时间点，同档后续出征的 `tokensUnlocked` 随之开放。四件信物具体的收集地点与取得方式留给后续案包。 [长期设计](设计文档.md)

档内保留公开命令历史。加载从同一配置重放，核对报告、格箱、积分、阶段和真相进度，再接受该快照。结案当天的报告与证据在结案命令提交时固定，纯转场无重复归档。报告列表显示本轮结果，旧轮现场短拍仍按全程 revision 回看。历史随重出征增长，后续扩展轮次前需确定快照压缩和配置演化方案。当前版本的历史契约依赖已发布的动作 ID、成本和数据版本。

## 两条复核轨迹

```sh
node test/v04-campaign-routes.mjs direct
node test/v04-campaign-routes.mjs resupply
node test/v04-campaign-routes.mjs direct --samples
node test/v04-campaign-routes.mjs resupply --samples
node --test test/v04-campaign.test.mjs
```

| 轨迹 | 三案耗时 | 三案分数 | 本轮结算 |
| --- | --- | --- | --- |
| `direct` · 正义感改革 | 18 / 22 / 15 | 82 / 76 / 70 | 54 个确认命令。手谕和标尺一次兑 3 点，相机 3→5。 |
| `resupply` · 多疑改革 | 18 / 23 / 17 | 82 / 74 / 88 | 56 个确认命令。首局间手谕兑 2 点，相机 4→5。通关相机 4→5，总积分仍为 2。 |

两条命令轨迹输出真实 `command, stage, position, elapsed, itemUses, evidence, scoreTotal, supplyPoints`，每步检查存档重放，短拍检查回看。`--samples` 输出 `{version:1,samples:[{id,command,view,scene,flashbacks}]}`。

| 样例 ID | 全程 revision | 核对内容 |
| --- | ---: | --- |
| `take-royal-warrant` | 16 | 档房确认领取后的格箱和发文短拍。 |
| `return-guest` | 19 | 首案报告、两个后续分支、实际库存的确认清单。 |
| `direct-to-desire` | 20 | 相机剩 4 次且原件在箱。 |
| `transition-resupply` / `transition-depart` | 20 / 21 | 管理局已补满及兑换，重新出发后事实和时钟清零。 |
| `witch-broker` / `use-royal-warrant` | 23 / 24（直行） | 柜员处的道具动作绑定与联查后入卷事实。 |
| `direct-to-reform` | 44 / 46 | 界面进入所选泵站版本，库存延续，案卷重新开始。 |
| `inspect-return-ring-reflection` | 51 / 53 | 成功提交发一条闪回，真相标记等到本轮归局才推进。 |
| `assist-repair` / `ideal` | 53 / 55 | 原案结局、评分分解及最终兑换预览。 |
| `transition-finalReturn` | 54 / 56 | 三案归档总分、兑换累计、补满后的箱子。 |
