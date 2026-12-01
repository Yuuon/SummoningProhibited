# 调查呈现契约 v1 · 调查 S4 后端

本文记录数据版本 2 的调查与历史重放。新局的数据版本 3 见[当面对质共同计划](v04-desire-confrontation-plan.md)。

S0 作者基线为 a6410d1，调查 S2 后端以 fd444eb 及调查 S1 投影为基础。S0 范围记录在 `artifacts/user-approved-plan.md`。《欲望》利己线的原案见原表“剧情节点／欲望”第 5 行、群聊《一页结案稿》和第一批 D 稿。案件作者在 [D 节点稿](v04-desire-investigation-nodes.md) 声明台词与行动时机，本页声明证据卡、关系与提示。前端只消费本次投影。fixture 是开发用的三个实走截面，线上由案件数据和运行时生成各自的截面。

## 接口与提交时序

S0 将以下接口列为 S1 计划。现行接口由 `dist/v04-desire.mjs` 提供 view、dispatch 与只读 review。欲望 raw view 的 contractVersion 为 "0.4"，investigation.version 和已产生的 scene.version 均为 1。其他案件可缺省调查呈现字段。

```ts
type Beat = {mode: 'speech' | 'thought', speakerId: string, speakerLabel: string, text: string}
type BackdropHotspot = {id: string, label: string, kind: string, u: number, v: number,
  mode?: 'visible', dialogue?: boolean, portraitKind?: string}
type Backdrop = {description: string, hotspots: BackdropHotspot[]}
type Scene = {version: 1, revision: number, actionId: string, beats: Beat[], feedback: string[], backdrop?: Backdrop}
type Card = {
  id: string, lane: string, kind: 'fact' | 'claim', title: string, summary: string,
  source: string, sourceLabel: string, keywords: string[], stackId: string,
  derivedFrom: string | null, sections: {label: string, text: string}[]
}
type End = {cardId: string, keyword: string}
type Link = {id: string, from: End, to: End, label: string}
type Lead = {id: string, lane: string, anchor: End, text: string}
type Board = {lanes: {id: string, label: string}[], cards: Card[], links: Link[], leads: Lead[]}
type Investigation = {version: 1, board: Board}
// v04DesireView(state).investigation?: Investigation
// v04DesireDispatch(state, command).scene?: Scene
// v04DesireReview(verifiedState, revision): Scene | null   只读，按该次确认时的知识重建
```

D 稿台词前缀与 speakerId 对照为 我→investigator、魔女→witch、柜员→clerk、外来者→hero、值班人→medic、公秤员→weigher。speakerLabel 取前缀，“我”显示为“调查员”。hero 取行动前的身份，提交身份当拍仍显示“外来者”，确认后的短拍显示“勇者”。三份样例的行动均无道具收支，feedback 为空数组。revision 是成功确认后的版本号。

- **看板**。从当前 rawView.investigation.board 取数组，按 lane 分栏，按 stackId 叠放，卡片的关键词就是可连的端点。打开案卷、地图返回、切换泳道、展开同源叠卡和选择目标均为本地 UI 操作。两处核验齐后，板内提示回落脚处向本人提交。在落脚处从同一次 view 取 hero 热点的 `confirm-identity`，核对 enabled、type 为 identify 及 args 为 `{suspectId:"hero", evidenceIds:["archive-match","clinic-match"]}`。在其他地点只显示提示。选卡、选本人和开板均不耗时，确认提交耗时 1，成功后 identity.confirmed 为 true。
- **确认**。沿用当前地图／热点给出的 actions[].id、type、args、enabled。锁内以当前磁盘 view 和所选动作调用 buildV03Command，v03Slot.commitCommand 携来源 revision、原始档及出征上下文。保存成功 status === 'ok' 后取 res.rawView.investigation 和 res.dispatchResult.scene，只自动播放 version 为 1、revision 与 res.rawView.revision 相同、actionId 与所选动作一致的本次 scene。拒绝、取消、读写冲突或保存失败不播、不入新卡。已耗尽转 failed 优先于成功短拍。系统的预览 detail、disabledReason、报价、扣时、余纸和保存通知各在自己的 UI 中展示；它们不能成为人物回忆、板卡或说法。查看报价时读到的交割顺序也不能生成已收银记录。
- **播放**。beats 顺序固定，一拍一句。speech 用 speakerId 选择本场人物，无立绘则在像素小人上方发言，有立绘用左右对谈并暗化非发言者；thought 使用调查员思考气泡。绑定不到资源时仍显示 speakerLabel 和文本。点击先补全、再下一拍，允许跳过、重看、在画面设置里关打字机。feedback 是成功后独立的系统文本，例如拍照后的实际余纸。结案现场播完或跳过才展现既有报告，结算在提交时已完成。播放、关窗、重看均不发命令。
- **查阅**。重看用该局的已验证 revision 取 scene；回放历史时使用当时的前后状态及当时已取得的证据，不能用现在的旧账或照片替早先的角色补台词。普通移动、无作者短拍、失败步、未提交或越界的 revision 返回 null。新的、经确认的重复展契可有相同台词及新 revision；只重看旧 revision 用时 0。读档通过现有 loadV04DesireSave，开板投影已取得的事实，不自动重演最后一次现场，也不储存打字游标或另存一套案情。
- **兼容**。单独检测 investigation.version 和 scene.version。没有可识别的 board 则走原案卷、原证据与身份入口；无可播放 beats 则沿用原行动结果／结案／失败画面。旧案两者皆缺时完全走旧流程。v0.1、改革、征战使用原入口和档槽。新局使用 `version: "v04-desire-s3"`、`configId: "desire-s2"` 和整数 `investigationDataVersion: 2`，沿用原档槽。缺调查数据版本的欲望 S1/S2/S3 档按各自版本和配置逐步重放，须先读腕签才能去医棚，只能正序核簿。历史与整档字段一致后才升级活动档，已到落脚处的玩家可在升级后另行确认看簿。旧终局或耗尽档保留原版本、报告和封闭动作，review 返回 null。反序历史删去数据版本、未知版本或事实与历史不符均拒绝加载。

### 固定现场与报告步骤

`scene.backdrop` 是案件为该次短拍提供的只读呈现快照。description 只写该场开拍时可见的情形。hotspots 中的 id 在场内唯一，label 是现场名牌，kind 选择人物、道具或出口的画法，u、v 沿用现场归一化坐标（0 到 1）。可选属性仅用于呈现。出口只画位置；所有操作继续取当前公开 view 的 actions。快照不触发动作、不推进时间、不入存档，也不提供后续报价、收付结果或评分。

首次播放取已写档的 dispatchResult.scene；冷读档后主动重看取 engine.v04Review(已验证状态, revision)。两个入口按同一次确认重建相同数据。正在调查时以真实现场为底，按热点 ID 合并快照的名牌与坐标，保留现场其余热点和动作绑定；终态播放用快照还原当时现场。无 backdrop 也可播放 beats，缺现场资料时使用中性背景。发言人和台词取 beat，角色、名牌、文字或发言顺序可由案件更换；无需从 speakerId 或台词推断秤、人员到场或交易进度。

报告按 `report.handoverSteps?: string[]` 的顺序显示步骤。缺省或空数组时前端省略步骤区。《欲望》沿用原有报告字段，有效旧结案档也已包含该数组。

### I06 的确认与回看

街口确认 `equip-camera` 后从同次 view.box 显示入箱、落位和余纸，scene 缺省。柜台查阅与拍摄各自确认，账页始终留柜。在落脚处须先由本人展契，才能拍他手里的原契。两种拍摄各返回一拍调查员观察，系统收支单列在 scene.feedback，格式如“耗时 1 · 用纸 1 张 · 余 4 张”。数字取该次成功确认的前后状态。回看第一张始终显示当时的余纸，当前余纸读最新 view.box。

在案卷展开照片或重播拍摄都只读。落脚处的 `show-ledger-photo` 是另一次已确认的当面核账，用时 1，勇者亲口辨认手印、说明拿到的银子和票。三句共用一个 revision，feedback 为空，`receipt-verified` 只入卷一次。同次 view 给出来源说明，过场播完、跳过、读档和重看均沿用该结果。拍过原契的交割报告从 report.notes 显示“已留存契文影像，可供复查”，两档仍由公秤员验本人带来的原契。

剩 1 时时，拍照按原动作规则拒绝，保留余纸和行动时间。若此时确认当面核账或交割，截止步记为 failed，既无成功场景，也无新增事实或报告。旧活动档从已验证的历史回看；无调查数据版本的旧终档保留原报告、附注或失败结果。

### 一份文件，三个截面

[中立 JSON fixture](../test/fixtures/v04-investigation.json) 的格式为 `{version:1,samples:[{id,view,scene}]}`。每个 view 仅摘取真实 view 的 caseId、revision、elapsed、position，再附 v1 investigation，scene 对应这一次成功的命令。独立选择一份即可绘制整块板及刚发生的短拍。fixture 不代替现场的 actions、region、identity、box 或 report；这些仍从同一次真实 view 取得。ID 只用于稳定引用，界面显示文案全部取字段，不按 ID 拼剧情。测试按下表从空手新局顺次确认，完整核对每个字段。

| 样例 ID | 公开命令顺序 | 预期玩家能看见 |
| --- | --- | --- |
| claim-only | market-witch ask-witch | 只听到她说“结清”，突出她指的付款账页，没有票号或印鉴结论 |
| ledger-open | market-witch ask-witch witch-broker read-ledger | 同页三栏，魔女说法连到同页，辛七已可查，突出报票号找柜员；尚不知道能否承兑 |
| seal-and-contract | market-witch ask-witch witch-broker read-ledger trace-ticket check-seal broker-lodging show-contract | 已核辛七本地兑不到，已读三两原契，下一步带当事人核账。没有 receipt-verified，绝不标欠二两、已实付或合计。案卷仍保留先前证据 |

## 板卡与出处

泳道固定按 identity（身份核实）、account（旧账与交割）排列，可以为空。每个已取得的公开 evidence 条目对应一张卡，遵循 view.evidence 顺序。id、kind、source、sourceLabel、derivedFrom（缺值取 null）、sections（缺值取空数组）来自该次 view 条目；stackId 等于 source，在泳道内叠放，独立出处按 source 去重。作者标题、摘要和关键词如下。本人核账的两条路径沿用运行时不同的 sourceLabel。照片可从 derivedFrom 打开原件卡，不给玩家移交或持有原件的能力。

| 卡 ID | 泳道 | 来源 ID | 性质 | 标题 | 摘要 | 关键词（依次） |
| --- | --- | --- | --- | --- | --- | --- |
| witch-claim | account | witch | claim | 魔女的说法 | 她说账上三两已经结清，让我查付款账页。 | 付款账页、结清 |
| clerk-lead | identity | broker-clerk | claim | 询价人的去向 | 柜员说持票人住在后巷。 | 后巷、询价 |
| ledger-read | account | payment-ledger | fact | 柜上的付款账页 | 总栏三两。现银栏一两旁有手印，兑票栏二两，票号辛七。 | 付款账页、手印、辛七 |
| seal-checked | account | seal-register | fact | 辛七的本地承兑记录 | 本地簿中没有对应印鉴，这张二两票在此兑不到现银。 | 辛七、本地承兑 |
| contract-terms | account | original-contract | fact | 手中的签名原契 | 本人展开原契，签名上方约定报酬三两。 | 原契、约款 |
| archive-match | identity | missing-archive | fact | 当面辨貌 | 面貌和左耳旧缺口与失踪档案照相符。 | 辨貌、身份 |
| wrist-tag | identity | clinic-rescue | fact | 腕上的诊签 | 本人腕签记着初六、乙九、左臂灼伤。 | 乙九、腕签 |
| clinic-record | identity | clinic-rescue | fact | 医棚的簿联 | 当班人亲历施救，簿联记着初六、乙九、左臂灼伤。 | 乙九、簿联 |
| clinic-match | identity | clinic-rescue | fact | 医棚核合记录 | 当值者亲见到场并施救，两联的日期、编号与伤处相符。 | 乙九、身份 |
| receipt-verified | account | payment-ledger | fact | 本人核过收讫栏 | 本人认出手印和辛七票号，确认原先到手一两现银。 | 手印、实收 |
| price-agreed | account | hero-negotiation | fact | 本人同意的赎价 | 他要求在公秤称足二两，亲自收银。 | 赎价、公秤 |
| witness-scope | account | weigher | claim | 公秤员的见证范围 | 值秤员只见证秤前的契文、银重和当场收付。 | 当场、公秤 |
| photo-ledger | account | payment-ledger | fact | 付款账页影像 | 镜头留住手印与票号，原页留柜。 | 手印、辛七 |
| photo-contract | account | original-contract | fact | 手持原契影像 | 拍到条款和签名，原件仍由本人持有。 | 原契、约款 |
| scale-exchange | account | public-scale | fact | 公秤交割记录 | 当场称足，持契人亲收银子后交契并自愿送返。 | 当场、公秤 |

数据版本 2 的 inspect-clinic-record 只授予 clinic-record，提示 find-wrist。回落脚处 read-wrist 同次授予 wrist-tag 和 clinic-match。腕先时由 read-wrist 指向 find-register，去医棚 check-clinic 才得 clinic-match。三张医棚卡的 stackId 都是 clinic-rescue，只有 clinic-match 带 identity 能力。scale-exchange 是既有完成报告在 view.evidence 的投影，金额读 report.witness.amount，不能在预览阶段建卡。photo-ledger 可辨 paper.signature、paper.number，photo-contract 可辨 paper.wording、paper.signature。两者均无 identity 能力。ledger-read 三个 sections 共一页，receipt-verified 允许核实实收但仍沿用 payment-ledger。identity.verifiedSources 只随 archive-match、clinic-match 增加，最多 missing-archive 与 clinic-rescue 两项。照片与原件可以展开为两张，同源连线或证人指路不增加核验数。

## 两端关键词与生效条件

下面的表供作者和投影器使用，条件不发送到 UI。端点写作 卡ID/关键词。两个关键词都必须属于玩家已有的卡，且满足附加条件才发整个 Link。按表序输出，不返回灰线、隐藏端点或未来标签。没有关系的板返回空数组。支持跨泳道。

| 关系 ID | from | to | 附加必须已得 | label |
| --- | --- | --- | --- | --- |
| claim-page | witch-claim/付款账页 | ledger-read/付款账页 | — | 她指的是这一页 |
| inquiry | ledger-read/辛七 | clerk-lead/询价 | @trace-ticket | 循票号问到去向 |
| redemption | ledger-read/辛七 | seal-checked/辛七 | — | 同号查本地承兑 |
| terms-page | contract-terms/约款 | ledger-read/付款账页 | — | 同笔约款与列账 |
| receipt | ledger-read/手印 | receipt-verified/手印 | — | 本人指认收讫栏 |
| balance | contract-terms/约款 | receipt-verified/实收 | seal-checked | 旧账短付二两 |
| disputed | witch-claim/结清 | receipt-verified/实收 | contract-terms seal-checked | “已结清”与核实的旧账冲突 |
| two-proofs | archive-match/身份 | clinic-match/身份 | — | 两处独立核验 |
| wrist-match | wrist-tag/乙九 | clinic-match/乙九 | — | 腕签与施救记录合核 |
| clinic-first | clinic-record/乙九 | clinic-match/乙九 | — | 回本人处核合簿联 |
| ledger-copy | ledger-read/手印 | photo-ledger/手印 | — | 同一账页留影 |
| contract-copy | contract-terms/原契 | photo-contract/原契 | — | 同一原契留影 |
| price-basis | receipt-verified/实收 | price-agreed/赎价 | contract-terms seal-checked | 按已核旧账议价 |
| witness | witness-scope/当场 | scale-exchange/当场 | — | 本次在场见证 |

@trace-ticket 表示确实确认过该命令，直接打听者只取得 clerk-lead，不能倒填“循票号”。terms-page 只对照纸面；两端材料即使总数相等，也不能据此得出实付。两类需要处理的情况如下。

1. **缺项**。腕签和簿联只见其一时，突出另一半，身份不增加。已读原契且核印鉴、尚无本人实收时，卡上可见“本地兑不到”，只能提示核账。若已有原契与实收但没查印鉴，也不能亮差额。已知端点不预告另一端的调查结果。
2. **冲突**。约定与实际履行的金额差，需要原契、本人实收、本地承兑三项，方亮 balance。魔女“已结清”与已核事实的冲突还须她本人的 witch-claim，方亮 disputed。纯 A 查齐旧账可亮前者，不能画出后者或补她一句台词。只有魔女和账页时，可以指出她所指的原页，不能裁定她撒谎。

## 待查提示的取舍

候选均需锚卡和关键词存在、showWhen 中各条件成立、hideWhen 中无一成立。空条件记 —。普通词为已得证据 ID，@ 表示已成功命令，#confirmed 为公开身份已确认。每道独立取 priority 最大的一条，同分取表中先出现者，按泳道顺序发出获选 Lead。选中的 id、lane、anchor、text 是全部可见字段；隐藏规则、优先级及候选文本留在作者侧。仅探索阶段发提示，终态清空。移动刷新板的位置上下文，提示可指向稍后要去的地点，不保证当前可执行。

| 提示 ID | lane | anchor | priority | showWhen（全部） | hideWhen（任一） | text |
| --- | --- | --- | ---: | --- | --- | --- |
| visit-counter | account | witch-claim/付款账页 | 10 | witch-claim | ledger-read | 去中介所翻她说的那天的账页。 |
| ask-number | account | ledger-read/辛七 | 40 | ledger-read | clerk-lead | 把辛七报给柜员，问问谁来询过价。 |
| inspect-seal | account | ledger-read/辛七 | 30 | ledger-read | seal-checked | 依辛七票号查本地承兑印鉴簿。 |
| open-page | account | contract-terms/约款 | 25 | contract-terms | ledger-read | 到中介所查看付款账页。 |
| inspect-terms | account | seal-checked/本地承兑 | 20 | clerk-lead | contract-terms | 去后巷请本人展开原契，看看约定。 |
| check-payment | account | ledger-read/手印 | 50 | contract-terms ledger-read | receipt-verified photo-ledger | 请本人同去柜前，认一认收讫手印与同笔票号。 |
| show-copy | account | photo-ledger/手印 | 55 | contract-terms | receipt-verified | 把账页相片带到落脚处，请本人核对。 |
| negotiate | account | contract-terms/约款 | 60 | receipt-verified seal-checked | price-agreed | 把核清的旧账摊开，请本人定赎价。 |
| meet-holder | identity | clerk-lead/后巷 | 10 | clerk-lead | archive-match | 对照失踪档案，核一核后巷询价人的面貌。 |
| find-rescue | identity | archive-match/辨貌 | 20 | archive-match | wrist-tag clinic-record clinic-match | 再问问他到集市那天是谁照料的。 |
| find-register | identity | wrist-tag/乙九 | 40 | wrist-tag | clinic-match | 去医棚找当值人，核对当日的另一联。 |
| find-wrist | identity | clinic-record/乙九 | 40 | clinic-record | clinic-match | 回到落脚处，请本人出示腕上的另一联。 |
| compare-face | identity | clinic-match/身份 | 45 | clinic-match | archive-match | 到本人面前比对失踪档案照。 |
| submit-identity | identity | archive-match/身份 | 50 | clinic-match | #confirmed | 在落脚处选中本人，提交两处核验。 |

例如柜员已给出去向，ask-number 即收起；原契与账页齐时，check-payment 优先于 inspect-seal，只拍账页后由更具体的 show-copy 接手。对完实收但没查印鉴时，inspect-seal 可再成为首项。已齐两处身份来源仍需本人确认。

## 确认前后与旧档的对照

| 情形 | 可以呈现 | 本次新知识或代价 |
| --- | --- | --- |
| 刚到中介所，点印鉴簿 | 现有禁用提示要求先核材料 | 没有辛七、承兑结论或角色分析。查账后报号、核印是两项独立命令；追到柜员不等于查过印鉴 |
| 公秤邀齐双方，预览或收起报价 | actions 的 detail 给出一两了结余款，议妥另有二两，按一两、二两排序 | 预览耗时 0，silverReceived 为 0，contractHolder 为 hero，returned 为 false，report 为 null。仍可离开调查 |
| 确认 settle-one 或 settle-two，写档成功 | 同次 res.rawView.report 已含 witness.amount 与评分，板上出现 scale-exchange。短拍播完或跳过后揭示该报告 | 只写一次所选金额（1 或 2），契归 witch，returned 为 true。写档失败可用原档重试，并发确认只成功一次。重开读报告，主动重看调用 v04DesireReview，两者都不另行交割 |
| 账页影像已入卷，再看照片或重播拍摄 | 原页与影像叠放，可重读手印和票号 | 重看用时 0、耗纸 0；同 revision 双击只接受一次。新 revision 再拍同对象也被拒。读过原契后另行确认“再展契”才用时 1 |
| desire-s1-saves.json 的 active 只有 ledger-read、clerk-lead、contract-terms | 从已验证历史恢复三张卡，可看账页手印、提示本人核账 | 不补魔女口供、承兑结论或已核实付、不追播展契；不能用后来的账目为先前展契追加“还差二两” |
| 旧案只有原 evidence、结案报告或原结果文本 | 原案卷可看证据、提交身份；原结果、原结算和旧附注按原样显示 | 缺板不新造一张空板取代案卷；缺拍不把系统提示包装成对白。已结案读档不会再次收银、交契、送还或打分 |

## 接续与验证

S0 在 a6410d1 固定三份共享截面和 D 稿，当时医棚须腕签开路，簿先只作纸面校验。调查 S1 接入问魔女、查账、报号及核印的真实投影。调查 S2 接入两种医棚顺序、本人确认和两档交割短拍。调查 S3 将拍摄及当面出示账页照片接入同一场景接口。浏览器桌面、触屏、播放设置与初见玩家验收另行进行。

运行 `node --test test/v04-investigation-contract.test.mjs` 校验作者表、三个原截面、新版公开命令及旧版腕先重放。运行 `node --test test/v04-investigation-s3-backend.test.mjs` 核对相机现场、旧档和截止步，`node test/v04-desire-routes.mjs` 输出逐步路线与报告，`node --test test/*.test.mjs` 运行全部 Node 回归。
