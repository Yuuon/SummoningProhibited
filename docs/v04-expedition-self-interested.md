# 《征战》利己线 · 节点与 Neon 接线

任务分支为 `feat/v04-expedition-self-interested`，精确起点为 `d989a526faa63823291967e91303d2de29f61b24`。剧情对应《节点大纲》「征战」第 5 行。王室召来的外来者拿出征议价，王室公开用邻国城池的缴获许诺分赏，内部调令却准备在战后撤赏并将人交首席法师看管。勇者向调查员讨补偿。亏掉的工夫不可追回，但他可以要求管理局把出征条件、退出理由及已核实的材料记进笔录。听完笔录并亲口同意之后，调查员另行在本人面前执行送还。

## 节点与行动

| 地点 | 公开动作 | 入卷材料与下一步 |
| --- | --- | --- |
| Z01 外城驿站 | `hear-war-rumor` | 车夫说法 `war-rumor` 打开兵营路线。 |
| Z01B 兵营门口 | `read-royal-pledge` | 盖印分赏令 `royal-pledge` 明记分赏对象和缴获来源。名册号给出档房调查入口，书记官指出旧关卡和粮仓。 |
| Z04 旧关卡 | `ask-medic`、`ask-registrar` | 两人分别提供到场包扎与随身物件的亲历记录，可按任意顺序询问。 |
| Z05 外城粮仓 | `match-wrist`、`match-notch`、`confirm-identity` | 分别核对左腕与缺口，得到 M 与 R 两来源的 `wrist-match`、`notch-match`。再向本人提交身份。战争传言、王室公文、出征态度和同源重复均不算身份凭据。 |
| Z05 外城粮仓 | `hear-compensation` | 认人后问他想怎样补偿。开谈与诉求单独入档。去调查或收起对话后，原争点保留，回粮仓直接续谈。 |
| Z06 王室军需档房 | `read-field-order`、`verify-order-dispatch` | 原页 `sealed-order` 只说明纸面的战后安排。核对用印、发文和签收后取得 `issued-order`，才确认王室公开许诺和已发命令矛盾。可在开谈前调查，也可从粮仓后院往返。 |
| Z05 外城粮仓 | `argue-terms`（普通）或 `present-dismissal`（最优） | 普通路线请本人核算继续等赏的代价，复述退出笔录并听取同意。最优路线请本人核对同号公文，把文书并入笔录并听取同意。最佳档位取实际执行的说服方式。 |
| Z05 → Z07 | `return-guest` | 有效同意后，本人热点只剩一次零耗时手动送还。确认后执行、归档并计分。报告列本次说服方式、结果及现场步骤。 |

## Neon 接线

- `dist/v04-expedition.mjs` 导出 `createV04ExpeditionRun(seed, profile)`、`v04ExpeditionView(state)`、`v04ExpeditionDispatch(state, command)`、`loadV04ExpeditionSave(raw, profile)`、`v04ExpeditionReview(state, revision)` 和 `v04ExpeditionSaveKeyForProfile(profile)`。依次将前五个接入现有引擎接口的 `createV03Run`、`v03View`、`v03Dispatch`、`loadV03Save`、`v04Review`。具体数据、话术、提示、证据、地图和热点在 `dist/v04-expedition-case.mjs`。
- 浏览器入口 `?expedition=self-interested` 已随 `0b36cde` 接入，在 v0.3 征战性格分派前识别此值，沿用现有单 selector 及歧义拒绝逻辑。稳定标记为 `caseId: "expedition"`、`profile: "self-interested"`、`configId: "expedition-self-interested-s1"` 和存档 `version: "v04-expedition-s1"`。用键 `summoning-prototype-v04:expedition:self-interested` 和对应 `:home`，沿用 `createV03SlotCoordinator`。旧征战、欲望的有效存档由各自 loader 读写，新案 loader 拒绝其他槽的存档。
- `view.contractVersion` 为 `"0.4"`。复用现有 v0.4 的案卷、短拍和报告投影。可参考 `adaptV04DesireView` 的通用部分，路由标签及结案入口采用本案对应值。场景只根据同一份 raw view 的 `position`、`description`、`region`、`hotspots` 和 `actions` 绑定，人物名牌与对白以作者数据为准。库存当前为空，结案以本案报告结束。
- 热点的 `actions[]` 按 ID 绑定同一快照中的 `actions[]`。用后者的 `type`、`args`、`enabled`、`disabledReason`、`cost`、`label`、`detail`、`entry` 与 `requiresConfirmation`。认人与送还均为 `type: "interact", entry: "hotspot"`。认人发送当前动作的 `{suspectId,evidenceIds}`，送还发送 `{targetId}`。地图移动发送 `{edgeId}`。动作及人物 ID 都由当前快照读取，下面的样例 ID 供查阅。
- 提交用 `buildV03Command(diskRawView, currentAction)`，在 `slot.commitCommand` 中核对预览来源 revision 及原始档。仅在保存成功后消费 `dispatchResult.scene` 与 `rawView`，核对 scene 的 revision 与 actionId。拒绝、取消、冲突和写档失败维持既有状态。旧动作的回看使用已验证存档和目标 revision，普通移动、截止失败步及无效版本返回 `null`。复用 `scene.version: 1` 的 `beats, feedback, backdrop`，按 `speakerId` 对齐场景人物。收起对话、开板及回看均为只读。结案短拍播毕或跳过后显示已保存报告。
- `investigation.version: 1`，每个泳道有 `prompt: {question,hint} | null`，板卡与关系沿用 v1。已见原页而未核发文时只显示原页及查发文提示。两份核验齐后探查提示引导回本人热点，线索板仅供查阅。结案消费 `report.endingLabel`、`outcome`、`handoverSteps` 与 `breakdown`。

### 对峙状态与报告

| `view.confrontation.phase` | 同一快照可使用的字段 |
| --- | --- |
| `unopened` | `dispute` 是本案争点。尚无 offer、同意凭据或送还 gate。 |
| `offered` | `offer` 是已听取的补偿诉求，包含 `{id,label,detail}`。现场内外共享 offer，`statusPill`、`guidanceLine` 提供续谈提示。 |
| `agreed` | `offer` 是议定条件。为兼容已有 v1 卡片和回看，`exchange` 字段承载现场同意凭据 `{offerId,recipientId,consent,elapsed,revision,summary,steps}`。本案无金额与交物字段。卡片读取 `statusTag,statusPill,headline,guidanceLine`，用 `exchange.revision` 提供「重看交涉」。旧组件的 `silverAndContractPending` 名称只适合银契案件。送还同时以 `returnGate.enabled` 与当前本人热点动作的 enabled 为准。 |
| `returned` | `view.phase` 为 `complete`，报告才出现。report.endingId 指实际说服动作，报告最后一步才记录执行送还。用独立 revision 回看同意和送还。 |

总时限 28，基准 14。普通与最优起分分别为 70 和 90，实际耗时每偏离基准 1 时调整 2 分。耗尽以 `view.phase === "failed"` 为准，截止命令虽入历史但没有行动效果和成功短拍。若在第 27 时已有合法同意，仍可花 0 时送还。

## 可运行路线与联调截面

`node test/v04-expedition-routes.mjs` 通过真实热点、公开命令和后端执行两条最短路线，输出逐步 revision、地点、时间、证据与报告。下表两条线共用 11 个开谈命令。

```text
hear-war-rumor → station-barracks → read-royal-pledge → barracks-post
→ ask-medic → ask-registrar → post-warehouse → match-wrist → match-notch
→ confirm-identity → hear-compensation
```

| 路线 | 开谈后命令 | 最短耗时 | 分数 |
| --- | --- | ---: | ---: |
| 普通 | `argue-terms → return-guest` | 12 | 74 |
| 证据最优 | `warehouse-archive → read-field-order → verify-order-dispatch → archive-warehouse → present-dismissal → return-guest` | 16 | 86 |

`node test/v04-expedition-routes.mjs --samples` 从同一路线输出 `{version:1,samples:[{id,view,scene}]}`。每份 view 都是该次真实快照。可直接读 stdout 或临时重定向给 Neon。

| 样例 | Revision | 要核对的画面和操作 |
| --- | ---: | --- |
| `compensation-open` | 11 | 已听本人要求，只有普通交涉可用，也可离场查验。 |
| `order-unverified` | 13 | 身处档房，原争点与诉求保留。尚无王室已发命令的结论。 |
| `resumed` | 15 | 从后院回到粮仓，可直接出示已核实的文书，也可选普通说服。纯移动的 scene 为 null。 |
| `consent-pending-return` | 16 | 本人已同意，送还可用，报告为空。 |
| `returned` | 17 | 时间仍是 16，报告出现，送还短拍独立可回看。 |

专项测试 `node --test test/v04-expedition.test.mjs` 覆盖独立来源认人、未核发文、离场续谈、最短时长、两档结案、逐步读档和回看、截止与零耗时、旧档隔离、现场参数校验、存档失败重试及不同地点和人物的复用。本地 Node.js 24.3.0 专项 7 项、全量回归 182 项通过。两条路线和五份联调截面输出到 stdout，临时回归日志已清理。真实横屏接线、卡片「重看交涉」、旧存档入口切换和首次试玩留待 Neon 验收。独立审核通过后再认定本项完成。
