# 《欲望》正义感 · D-J 节点稿与 Neon 接线

第二批后端从 `0b36cde` 接续，取《节点大纲》「欲望」第 4 行。魔女召来外来者替她写讨债状，随后将人丢在城里。外来者在住客阿澄、弥莎的帮助下落脚，如今在市集替两人写申诉。两人已结清各自的分租房费，瓦字九号包租账上的欠款却被连带记到他们名下。注销外来者的暂住登记会启动催收和收钥匙手续。问到魔女时，她否认认识三人，指调查员去租务所找送件人。本案的交涉结果取决于两名住客实际获得的保护。 [节点大纲](节点大纲.md)

## D-J 节点

| 节点 | 现场行动 | 玩家得到什么 |
| --- | --- | --- |
| D-J01 市集代书摊（`DJ01`） | `read-petitions` 或 `ask-witch` | 查申诉落款可先去旅舍。问魔女可先去租务所。空手时两个热点都可用。先走旅舍，可循收征联找租务所。先走租务所，可循送件路簿找到旅舍。两边材料在代书摊会合。 |
| D-J02 瓦檐旅舍（`DJ02`） | `read-lodging-book`、`read-arrears-notice` | 值夜人亲见亮缝和初到者，亲笔记下右手分叉旧疤及按印特征。另查房费日账和收征联，得知两人自己的房费已结、担保栏无签押、暂住注销将触发催缴及收钥匙。日账和收征联用于追查欠款及留住资格。 |
| D-J03 租务所（`DJ03`） | `read-delivery-book`、`read-head-lease`、`verify-surety` | 门口送件人亲见初六到场，独立路簿的原拓和交物栏来自亲手归还的铜夹。另按瓦字九号看包租原契，并核保证登记簿，得知东檐包租行有有效的承接账户、未签押欠款由该行承担、守约分租者可留在原屋。 |
| D-J04 代书摊认人 | `match-hand`、`match-clip`、`confirm-identity` | 本人摊手按印、出示铜夹。两次现场比对可换序。认人白名单仅收 `hand-verified` 和 `clip-verified`，分别归住客簿和送件路簿，各记一个来源。 |
| D-J05 代书摊开谈 | `hear-protection` | 勇者说出两个条件，即阿澄、弥莎有门可进，眼下的催收也已停下。离开可以查证和办手续，存档保留原争点与条件。回摊直接续谈。 |
| D-J06A 旅舍过渡安顿 | `reserve-shelter` → `check-in-lodgers` | 值夜人预留三晚床位、约定停催。再次确认后，两人交回原房钥匙，实际入住过渡屋，公所在收征联登记三晚停催及第三天复核。入住花 3 时，两人失去原房，旧账要另审。 |
| D-J06B 租务所转接欠款 | `prepare-transfer` → `register-transfer` | 有收征联、原租契和有效承接账户才可拟更正单。再次确认后，欠款转入包租行账户，驻所收件人签收。收征簿划掉两名住客的催缴和收钥匙指令，两人签收留住回执，保留原屋。登记和送达花 2 时。 |
| D-J07 代书摊核交回执 | `show-shelter-receipt` 或 `show-transfer-receipt` | 保护实际生效后才出现对应行动。本人核对两张入住床签及停催回联，或核对更正号及两张留住回执，亲口同意送还。此时报告仍为空。 |
| D-J08 代书摊现场送还 → 归档（`DJ04`） | `return-writer` | 勇者本人热点给出一次零耗时送还确认。执行后生成报告，列出实际保护、同意和送还经过，分别可按原 revision 回看。 |

预留或拟单各有独立案卷事实。两种预案可以一起查办，先办妥的一种用 `grant: "protection-in-force"` 记入生效事实，同时用 `alsoGrant` 存对应凭据。共用的单次收录规则使另一种手续关闭生效资格。本人同意时另存 receipt，保护手续生效和最后送还各有自己的成功短拍。到达截止时间的命令只提交失败及其历史，保留此前已经生效的事实。

## 复用槽位与扩写成本

- 沿用 `createV03Engine` 的地点、地图边、进入标记、动作耗时、热点参数、事实收录、两组来源及历史重放。空箱沿用 3×3 投影。案内使用 3 个调查场景和 1 个归档节点、4 条有向地图边、18 个互动动作及 17 个证据条目。
- 沿用调查 v1 的 `identity` 泳道，另一泳道声明为 `housing`。用来源叠卡、有条件的端点连线和每道优先提示。18 个短拍及原场景背景按案件数据投影。 [调查契约](v04-investigation-contract.md)
- 沿用 `fieldNegotiation` 的开谈、现场同意和一次性送还。现行 `v03-base-time` 计分槽使用 70／90 起分、每时 2 分调整，基准 19 时，预算 32 时。既有 Web Locks 双键协调器与最后一时的零耗时送还规则也复用。 [案件作者接口](CASE-AUTHORING.md)
- 后端交接快照按含空行的物理行计。D-J 节点与接线稿 **68** 行，新增案件数据 **270** 行，案件入口封装 **35** 行，通用后端改动 **0** 行。该快照交给 Neon 时前端改动 **0** 行，最终接线随 `ee99784` 纳入。重现脚本 **71** 行，专项测试 **268** 行。

## Neon 接线

1. 在 `resolveCaseRoute` 沿用 `v04-desire` 路由模式，为 `?desire=justice` 登记性格与存档键。由主菜单提供「欲望 · 正义感」的独立进入、继续和重开状态。用 `loadV04DesireEngine('./v04-desire-justice.mjs')` 加载。该模块提供 `createV04DesireRun`、`v04DesireView`、`v04DesireDispatch`、`loadV04DesireSave`、`v04DesireReview`、`v04DesireSaveKeyForProfile`。旧利己入口继续加载原 `v04-desire.mjs`。沿用单 selector 及歧义拒绝。
2. 正义感 `caseId: "desire"`、`profile: "justice"`、`configId: "desire-justice-s1"`、`version: "v04-desire-justice-s1"`。传 `summoning-prototype-v04:desire:justice` 和对应 `:home` 给同一协调器及 v0.4 适配器。保留 `?desire=self-interested`、`?expedition=self-interested`、`?expedition=wary|indecisive` 的既有两键与 loader。正义档由本案 history 核验，其他档仍由各自 loader 核验。
3. 同一 raw view 的 `position, description, region, hotspots, actions` 决定场景。坐标及画法由数据给出，复用既有 WebGL 背景和像素小人。用 `investigation.version: 1` 及泳道 `prompt` 画板。若归一化丢失 `prompt`，则从 raw view 读。证据和连线只读。说法补注使用适用于本案的通用说明，例如「人物说法，待核实」。
4. 热点按 ID 关联同快照的动作。确认按 `enabled, disabledReason, cost, detail, requiresConfirmation` 展示。入住和转接动作都要求明确确认，预览显示原钥匙、三晚保障或转接后果。认人和送还都沿用 `type: "interact", entry: "hotspot"`，参数分别取动作的 `{suspectId,evidenceIds}` 与 `{targetId}`。走地图传 `{edgeId}`。同意后的剩余现场动作是 `returnGate.enabled` 对应的本人送还动作。
5. 用 `buildV03Command` 在 `slot.commitCommand` 锁内重验预览的来源 revision 和原始存档。保存成功后才消费本次 `rawView` 与 `scene`，核对 scene 的 revision 和 actionId。沿用 v1 的 `beats, feedback, backdrop`，按 speakerId 绑人物。移动 scene 为空。关闭、开板、回看都只读。终态送还短拍结束或跳过后显示保存下来的报告。

| `view.confrontation.phase` | 同一快照的呈现 |
| --- | --- |
| `unopened` | 可查本案争点。开谈动作须先认人。 |
| `offered` | `offer` 一直是开谈诉求。预案及实际生效由入卷证据、短拍和当前动作呈现。离场显示本案 `statusPill`、`guidanceLine`。`exchange`、`returnGate`、`report` 均为 null。 |
| `agreed` | `offer` 显示实际采用的保护方式。兼容字段 `exchange` 承载本人同意，内有 `summary, steps, revision, recipientId, consent`。沿用无金额的交涉卡片及回看入口。此时可手动送还，报告仍为 null。 |
| `returned` | `view.phase` 为 `complete`。报告按 `report.endingLabel, outcome, handoverSteps, breakdown` 显示。两档分别以核交回执动作作 `endingId`。 |

## 专项实走与重现样例

`node test/v04-desire-justice-routes.mjs` 输出真实命令、revision、地点、耗时、证据与报告。两条样例从申诉入口共用 12 个开谈命令。魔女入口可先走 `ask-witch → market-rent-office → read-delivery-book → rent-office-market → market-lodging → read-lodging-book → read-arrears-notice → lodging-market`，随后接相同的本人核验与开谈。

```text
read-petitions → market-lodging → read-lodging-book → read-arrears-notice
→ lodging-market → market-rent-office → read-delivery-book → rent-office-market
→ match-hand → match-clip → confirm-identity → hear-protection
```

| 路线 | 开谈后的命令 | 实走耗时／分数 |
| --- | --- | --- |
| 过渡安顿 | `market-lodging → reserve-shelter → check-in-lodgers → lodging-market → show-shelter-receipt → return-writer` | 19／70 |
| 转接欠款 | `market-rent-office → read-head-lease → verify-surety → prepare-transfer → register-transfer → rent-office-market → show-transfer-receipt → return-writer` | 20／88 |

`node test/v04-desire-justice-routes.mjs --samples` 在 stdout 发出 `{version:1,samples:[{id,view,scene}]}`。样例 ID 用于选截面，界面以字段渲染。

| 样例 | Revision | 联调看点 |
| --- | ---: | --- |
| `shelter-reserved` | 14 | 刚预留床位，入住动作的确认展示交回原钥匙、三晚保障及复核。 |
| `transfer-drafted` | 16 | 租务所拟单。原争点留存，更正手续仍待办理。 |
| `transfer-in-force` | 17 | 欠款已转接且留住回执签收，可返代书摊续谈，本人同意仍待取得。 |
| `consent-pending-return` | 19 | 本人同意，单独送还可用，报告为空。 |
| `returned` | 20 | 用时仍为 20，最优档报告与独立送还短拍均可读。 |

Node.js 24.3.0 用 `node --test test/v04-desire-justice.test.mjs` 验证 5 项通过，覆盖空手互补入口、同源／口供拒绝、两档生效、带预案离场读档及续谈、失败步、最后一时、篡改与串槽、锁内写档失败重试、一次性送还和旧入口。另选跑既有《欲望》、《征战》旧档及期限专项 4 项，均通过。Neon 横屏接线与首次试玩、独立审核为交接验收项。
