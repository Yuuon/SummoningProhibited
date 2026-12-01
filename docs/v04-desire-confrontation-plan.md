# 《异世界召唤？禁止！》v0.4 第一批当面对质 · 共同计划

用户已批准推进，未完的工作记入本文待办。Mac 任务分支 `feat/v04-desire-confrontation` 从 `bbca1a7` 接续。后端负责案件数据、动作、存档重放与联调样例，Neon 负责 WebGL 消费端与试玩。沿用现有路线入口、已验收的气泡、普通操作与持久化锁。游戏内容全部由 WebGL 呈现。场景、状态、人物、文案、对象、金额及交割顺序都由案件数据投影。提交、推送、合并、部署与主工作树均在本次授权范围之外。

## D01–D08 与验收

| 节点 | 第一批规则 | 验收 |
| --- | --- | --- |
| D01 集市入口 | 保留先找外来者、先问魔女两线与公秤入口。领相机是可选准备。 | 空手可进两线，记首个入口。到公秤能问见证范围，案卷不因此得出旧账。 |
| D02 找人／问魔女 | 魔女当面说已结清、指出账页。柜员直接打听与循辛七追问共享一个去向，先成者排斥另一项。 | 首线先问魔女，读账后追票号。A 线可略过口供。路过或走 A/B 出口不产生口供。 |
| D03 旧账 | 三栏同属一个账页来源。约定三两、本人实收一两及余二两票无法本地兑付全部查实才显示差额。 | 刚读账只给循票号提示，漏任一事实无欠款结论，只有听过魔女才连出矛盾。 |
| D04 现场认人 | 从去向找到同一集市场景的当事人，在其热点比对档案照耳缺口并提交。医棚簿联与腕签可两序取得，合查只算一个来源。 | 两项独立来源齐才能提交，线索板只读。离开市场、只看照片、同源叠卡、错误人选均不能确认。 |
| D05 报价、离场、续谈 | 在秤边听一两，旧账可继续查。回原争点对质，允许直接提交已查材料。双方具体回应后才形成二两新价。魔女仍拒认召唤责任。 | 只听一两时无二两交割。离场和读档保留原报价及争点，可续谈。二两协议独立保存，尚无收银、移契或送还。 |
| D06 公秤交割 | 现场原契、在岗秤员及双方到场；称足、本人先收银、再交契，届时同意送还。保留一两收场的路径。 | 按数据顺序出拍，已付金额与移契真实入档，重复提交无效。到截止步失败时没有交割事实、同意或报告。 |
| D07 手动送还 | 交割成功后在当事人热点另行手动确认。目标及地点仍满足时提供一次零耗时操作。 | 无付款无法提交；完成合法交割且只剩 1 时时仍可用；过期前没交割的失败档无法补办；送还后才出现报告。 |
| D08 复查／离案 | 交割和送还短拍可按各自 revision 重看。报告列出现场步骤；契文留影走附注。 | 重看不推进时间，旧完成报告原样读取。报告只列已知账目和秤员当场能见证的内容。 |

## 联调快照与动作入口

`test/fixtures/v04-desire-confrontation.json` 为共用 JSON，外层 `{version:1,samples:[{id,view,scene}]}`。每份取同一次提交的完整 raw view 和 scene。业务字段以真实快照为准，样例 ID 仅用于选取截面。

| 样例 | 可见状态 | 本截面验收 |
| --- | --- | --- |
| `ledger-open` 刚读账页 | `read-ledger` 三栏与已听口供，账户提示可问票号 | 无承兑、差额或矛盾结论，身份未确认。 |
| `price-agreed` 已议二两未付 | `agree-price` 的双方回应、同一争点与二两协议，交割动作可用 | 银未收、原契归原持有人、送还不可用，报告为空；离开再回来仍能续办。 |
| `exchange-pending-return` 已交割待送还 | `settle-two` 的称量、收银、移契、同意短拍，人物热点上出现零耗时送还 | 收付已持久化，无重复交割动作，尚未送还，报告为空。 |

继续使用 `view.contractVersion = "0.4"`、`investigation.version = 1` 与 `scene.version = 1`。从同个 raw view 读取 `revision, phase, position, region, hotspots, actions, identity, box, evidence, report`。场景热点以 `id, label, kind, u, v, actions[]` 绑定。用公开动作的 `id, type, target, args, label, detail, cost, enabled, disabledReason, entry?, requiresConfirmation?` 生成确认项。使用当前 revision 与 `buildV03Command`，经 `v03Slot.commitCommand` 锁内确认，写档成功后播放本次短拍并更新证据。动作 ID 是联调索引，消费端按热点和动作数据绑定。报告从送还完成的快照读取。

- `entry: "hotspot"` 表示只从场景热点进入。新案 `confirm-identity` 和 `return-hero` 使用通用 `interact`，前者传当前动作的 `{suspectId,evidenceIds}`，后者传 `{targetId}`。旧案仍可使用原板内 `identify`。板内查阅、选卡与连线在新案保持只读。
- `investigation.board.lanes[].prompt` 为 `{question,hint}` 或 null。每组待查事项输出一个当前问题和一条可执行提示。已解决的组不再提示。有锚点时 `board.leads` 对应同一条提示。`cards` 与 `links` 继续用 v1。现有归一化器只保留泳道的 ID 与标签，Neon 需透传 `prompt` 或从 `rawV03` 取该字段。
- 续谈在一个正式确认中按序播放调查员呈示材料、持契人指出实收、魔女回应及双方议定。显示新报价时沿用短拍遮挡时序。离场保留当前报价，回来重新召集。二两议定后沿该协议交割。已交割待送还时，唯一现场动作是本人送还，查阅与回看仍为只读。交割与送还短拍分别按 revision 回看。

```ts
type Confrontation = {
  version: 1,
  phase: 'unopened' | 'offered' | 'agreed' | 'exchanged' | 'returned',
  dispute: {id: string, label: string},
  offer: {id: string, label: string, detail: string, amount: number, unit: string} | null,
  exchange: {
    offerId: string, recipientId: string, contractHolderId: string, consent: boolean,
    elapsed: number, revision: number, amount: number, unit: string, steps: string[]
  } | null,
  returnGate: {
    targetId: string, position: string, actionId: string, cost: 0, enabled: boolean,
    disabledReason: {code: string, text: string} | null
  } | null
}
```

`view.confrontation` 在旧历史档可缺省。`phase` 表示对质进度，终态以 `view.phase` 为准。金额、角色名与文案从快照字段读取。只有成功交割才出现 `exchange` 和 `returnGate`；实际确认仍以同快照的 `actions` 为准。独立短拍继续用 `scene.{version,revision,actionId,beats,feedback,backdrop?}`。

首条联调顺序为 `market-witch → ask-witch → witch-broker → read-ledger → trace-ticket → broker-market → show-contract → compare-archive → read-wrist → market-clinic → check-clinic → clinic-market → confirm-identity → invite-parties → hear-offer → market-broker → verify-receipt → check-seal → broker-market → invite-parties → agree-price → settle-two → return-hero`。医棚簿先版本使用 `inspect-clinic-record`，回来后再出示腕签；若影像已核账可跳过陪同指认。议价成功后离场是可选分支，返回重新集合后可直接交割。

## 存档、时限与兼容验收

- 原《欲望》档槽及主菜单标记沿用。现行新案使用 `version: "v04-desire-s3"`、`configId: "desire-s2"`、`investigationDataVersion: 3`。旧规则精确重放完成后，S1/S2/S3 活动档按原数据版本与原 revision 记录迁移边界，保留证据、相机与余纸、时间、身份和入口，旧后巷映射到集市，保留同行状态。已有旧议价证据保留，双方的公秤价格仍需实际听取及回应。再读档须按同一边界分段验证，拒绝篡改。
- 历史完成档及失败档按其旧版验证并原样返回。旧《征战》、改革、v0.1 的入口与槽继续按原逻辑工作。验收覆盖旧档、迁移后继续行动、历史短拍和篡改拒绝。
- 限时 40。普通调查、核查与交割仍沿用耗尽优先；达到截止的命令无成功后果。已在截止前完成交割才进入待送还状态，只在同目标、同地点给一次零耗时手动确认。无报告、无自动送还。验收从实际动作推进到 38 实付、39 手动送还，并对照从 39 发起交割失败。

## 待办与分层验收

| 范围 | 工作与验收 |
| --- | --- |
| 第一批 · 两条线和空手一两 | 验证 A/B 首入口、口供可选、同源与互斥。空手早收一两的报告只写已知事实，读档后手动送还。 |
| 第一批 · 相机 | 优先复用领机、拍摄余纸、留影与附注。求解和实走以同路线对照净耗时。若新集市场景无法安全保留净省，记录原基线和待验收点。 |
| 第一批 · 旧档 | 旧完成/失败档保留；在已确认身份、同行及旧议价等活动阶段，逐项对照映射后继续。 |
| 第一批 · 侧门逃亡 | 仅用不同目标和地点的最小数据夹具，验证通用 gate 在承诺不足、错目标、错地点、已使用时关闭，合法确认时开启；不扩写侧门剧情。 |
| 第一批 · 初见试玩（Neon 联调后） | 首次玩家在不知道答案的情况下，能用两组提示走完首线，能理解报价和实付的区别，能主动退出查印鉴、回原争点续谈、现场送还。验证横屏 WebGL 的已验收气泡和常规操作；不要求极窄或竖屏。 |
| 第二批 | 《征战》利己与《欲望》正义分别完成可玩路线、独立状态、存档、结案及通用场景消费验收。 |
| 第三批 | 《征战→欲望→改革》循环、真相碎片；验收案间交接、读取与回放、旧档隔离，碎片按已得事实逐步解锁。 |

## 第一批验证记录

- `node --test test/v04-desire-confrontation.test.mjs` 覆盖三份样例逐字段重放、两种认人顺序、旧账与口供、原争点续谈、锁内写档重试、错人拒绝、截止步、旧档及侧门 gate 夹具。
- `node test/v04-desire-confrontation-routes.mjs` 输出命令、revision、时间、位置、实收、持契和报告。首联调路线在 22 时交割，第 23 次确认完成零耗时送还。空手求解 A 的一两／二两为 13／19 时，B 的自由换线为 14／20 时，B 实问魔女并循票号为 16／21 时。评分公式保留基准 15 时。
- 同一 B 对照路线三次都在首次柜台查印。空手 22 时、仅拍账页 20 时、再拍契文 21 时，相纸分别为无、余 4 张、余 3 张。合约影像附注只随第三种报告出现。
- 老调查合同与老求解器使用数据版本 2 回归夹具。旧后巷、旧角色热点和旧交割终态使用版本 2 夹具回归；版本 3 新案独立校验现场认人、交割及手动送还。前后端接线后，全量 Node 测试 171 项通过。真实横屏 Chrome 端到端、独立审核与初见试玩仍待验收。
