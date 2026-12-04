# 案件编写接口 v0.2（现状与挑战性规范草案）

目前生效的是《改革》两个性格版本及渡口旧货梯扩展。旧原型两案的其他流程不迁移。这个版本不增加剧情，不打开下面的高难机制。

## 当前可用字段

- `dist/reform.mjs` 组装纯数据：案底真相、场景入口、人物和证据、性格差分、区域动作和热点。数据能经 JSON 序列化，不携带可执行脚本。引擎用 `dist/case-data.mjs` 按已注册操作解释内容。
- 每条证据有类型；`claim` 记叙人物说法，`fact` 是能核实的事实。`source` 标记实际来源，不按证据条目计票；抄本与原件使用相同来源 ID。只有明确列入 `proof` 的身份事实才计入 `identityRule.minSources`。偏好、愿望可作为收尾条件，不因此变成身份事实。
- 区域动作使用 `collect`（收录证据）、`travel`（移动到地点）、`finish`（认人后的结案）。必填唯一的区域内动作 ID 和行动时间；`requires` 按当前已确认身份、已有物件或证据限制执行。可用 `visibleIf` 区分「完全不露出」和「显示但不可执行」。重复收录不再扣时。
- 结案可指定是否使用独立的最优评价、关系／关注度变化和奖励物件；不能绕过身份确认。物件库存满时禁止选择不能放入的奖励路线，仍应保留替代收尾。
- 热点填写归一化位置、展示模式及绑定的同区域动作 ID，不从界面脚本反推逻辑。图像可引用项目资产文件名。普通、隐藏、道具显形继续由同一 WebGL 画布绘制。保留已发布的 ID；之后若要重命名，先制定存档迁移。
- 加载时拒绝身份事实混入转述、来源门槛大于可用来源、引用不存在的动作或证据等结构问题。结构校验不代表解法必然可达：每个正式案件仍须提供从初始道具开局可以重走的路径测试。

## 拟定约束（未实现）

| 机制 | 内容作者至少写清 | 建议验收 |
| --- | --- | --- |
| 互斥标记 | 互斥组、初始态、设置时点、被关闭和新打开的行动／证据；不可逆选择前让玩家知道将放弃哪类机会 | 两个方向分别跑通；不能从同一局同时兑现互斥收益；关键事实被封时须有独立替代路径，或明确预告此时无法完成目标 |
| 陷阱与误导 | 可先察觉的征兆、触发条件、实际代价、能否补救；标记其揭露条件，不把同源误导当作独立证据 | 无道具也能发现征兆或绕开；踩中后保留可理解的调查方向，不用回档才能猜出唯一答案 |
| 消耗战斗资源的场景 | 消耗哪种资源、确认窗口如何提示、扣除时点、资源不足分支、额外收益及无需战斗资源的路线 | 单次确认只扣一次；取消、无资源和重复点击不扣；低资源仍能推进必要调查 |

先验证选择有没有改变玩家能问谁、去哪查、能保住哪件资源，而不只是改结局文案。对每条主路，留至少一条可核实的备选证据路；让代价形成取舍，而不是所有高收益挤在同一选项。集团案可另做「逐个救回／解决源头」对照，结案硬门槛仍未定。本草案中的标记、陷阱及战斗资源消耗不是当前数据操作；不识别的字段应报错，而不是静默放行。

## v0.3 征战 · 阶段三作者契约

阶段三用 `dist/v03-stage3.json` 叠加到各性格已发布的阶段二案包。节点、评分配置、拍摄对象和性格动作沿用原包。状态的 `inventoryVersion:1` 标记真实箱子格式；案件 configId、存档槽和评分报表沿用原编号。

| 声明 | 编写与校验 |
| --- | --- |
| items、initial、discardable | 每个现场实例给独立 instanceId、itemId、名称、来源、原始矩形宽高、rotatable 和 maxUses。initial 列出开局实物，discardable 列出可舍弃实例。相机与回执定义复用阶段二数据。有限次数从 maxUses 起，非消耗品使用 null。 |
| pickup、discard | pickup 绑定地点、热点与唯一现场实例。确认后记录已拾取，舍弃或用尽后维持已拾状态。拾取前检查完整 3×3 布局。舍弃集合、保留和新件的落位、耗时及 revision 一起提交。discard 只处理当前持有的一件，耗时 0。 |
| tools、targets、use | 实例声明 protocol 和 removeWhenEmpty。use 绑定实例、目标 ID、位置、费用以及成功后的行动效果。目标处于同一地点并匹配该协议才能装载案包。成功一次扣一次。I02 用尽移出箱子，I06 用尽保留相机。 |
| endpoints、pairMatch | 端点声明唯一 id、公开名称、协议和专属接触事实 contact。接触事实必须为非派生 fact。每个配对动作声明两个不同合格端点、取样工具、耗时与证据 grant。View 从案卷过滤未接触的端点；已有全部端点后可任选顺序，确认成功才耗材。 |
| identityRule | proof 白名单只允许非派生 fact。sourceGroups 的各组须全部满足，每组有一个已核实来源即可。本案为 `[["M"],["R","S"]]`，View 开关和提交的证据子集均复核。 |
| 持有与案卷 | 回执的 heldEvidence 只在实物入箱后生效，舍弃即撤掉这条持有标记。读过的号码日期、照片、已经完成的火漆核验各自保留。拿取签柜与现场核对运粮联据同样分别执行。 |

节点大纲「节点详细」「道具节点关系表」规定回执在驿站、签柜在货棚、木楔用于匹配运粮车、取样两端为遗址和粮仓实物。试走将木楔放在验货处、取样片放在阵石旁、空杯盒放在驿站，使玩家可在对应现场选择携带。T04 的 initial 为空，测试通过实际拾取形成杯盒＋回执。通常新局的 initial 仍包含 1×1 五次相机。

前端逐字段与 JSON mock 见工作树 `artifacts/stage3/interface.md`。用 `node --test test/*.test.mjs` 运行回归，`node test/v03-stage3-routes.mjs` 输出与 `test/fixtures/trace-stage3.json` 可逐条比较的公开命令、修订、时间、布局、证据增减及来源。读旧档先按原规则验证完整历史，再迁移原始布局和次数；已迁移历史的动作成本仍按旧规则核验。

## v0.3 阶段四 · 连关与调查片段

`dist/v03-stage4.json` 的 `cases` 决定案件顺序。首项为当前性格的《征战》，后续案包放在 `casePacks`，各案使用稳定的 caseId、configId 和自己的计时、计分配置。生产试玩目前共两案。离线作者夹具也可使用 `createV03Campaign([packA, packB, ...], config)`。实例 ID 在全程指同一物件，相同物品的不同实物须用不同实例 ID。开局由第一案 initial 发放，过关以确认清单里的实物及格位进入下一案。

Z07 的选项取决于当前位置在案件序列中的顺序。中间结案可直行或途中回补，末案结案可收官回程。兑换价格按 itemId 声明，每个仍持有的 world 实例单独计价。试走用 I01/I02/I04 各 1 点，I03/I05 各 2 点。bureau 实例保留，有次数上限的逐件补满。局内补给余额与各案 report 分列。联调字段、命令和取消行为见 `artifacts/stage4/interface.md`。

G01 采用公共 region、hotspots 与 actions。签柜属于无次数上限的 use 工具，target 与工具协议同为 paired-batch。两处台账均需当地目击人核对。两路汇合于 same-batch，此后实查机械表与复测口，询问值班员的顾虑，再取得本人确认。调查片段可省略 identityRule，结案动作须显式声明 requires。该片段无认人动作。暂定每步耗时 1、预算 16、parTime 7、最优起分 90、其他起分 70、每单位调整 2 分。持柜实走 7，双账实走 13，两者均以 file-handoff 最优档结案。第一案继续使用原配置。

存档保存全程 revision 和事件序列。首次转场冻结首案原始快照，读档先按首案规则校验这段历史，再按顺序重放转场和各案动作，比较整份重建结果并拒绝篡改。事件上限为各案预算、可舍弃实例数及每案一次转场之和。照片的来源、纸面能力与案卷随原报告冻结。下一案从空案卷和未确认状态开始。失败沿用本案的耗尽和道具操作临界规则，截止时保留此前已确认的报告及补给余额。

阶段一存档保留原引擎。阶段二先核验旧历史再迁移实物，已结束的旧阶段二流程保留原终态。阶段三活动或结案存档通过原 loader 核验后进入连关。已从阶段二迁移的存档保有 legacyRevision 以重放旧动作成本。

`node --test test/*.test.mjs` 运行 T01–T11 与既有回归。T06/T07 在同一结案分支检查相机、回执、签柜和归档照片；双案小预算夹具在第 4、5、9、10 个事件及调查途中反序列化。T10 只在测试案包启用 fillWith，装样写入原杯实例 contents 并继续占原有 2×2。无杯可查残渣并向保管人追查来源。Clock 与 Ferry 的实走隔离检查沿用生产动作与解法。

## 通用路由选择与跨案件存档接入（v0.3 Stage4 + v0.4 Desire）

前端统一通过 `dist/v04-route.mjs` 的 `resolveCaseRoute` 解析同一路径（`/`）下的查询参数，并在 `dist/app.mjs` 绑定对应视图适配、后端引擎与存档命名空间：

- **有效单一 selector**：
  - 裸 URL（零参数）：保留原型 0.1 旧玩法（`summoning-prototype-v01`）。
  - `?reform=justice|wary`：v0.2《改革》（`summoning-prototype-v01:reform:<profile>`）。
  - `?expedition=wary|indecisive`：v0.3《征战》Stage4 连关（`summoning-prototype-v03:expedition:<profile>`，`dist/v03-engine.mjs` + `adaptV03View`）。
  - `?desire=self-interested`：v0.4《欲望》S3 利己线（`summoning-prototype-v04:desire:self-interested`，`dist/v04-desire.mjs` + `adaptV04DesireView`）。
- **歧义与未知参数 fail closed**：多种 selector 同现或任意 selector 重复出现（按 `URLSearchParams.getAll` 计数 > 1）、以及未知 selector 键或未知值均返回 `mode: 'unknown'`、`unknownRouteParam: true`、`saveKey: null`、`homeKey: null`，界面停在主菜单提示错误且不写入任何默认存档键。
- **共用 Web Locks 存档协调**：v0.3 与 v0.4 均通过 `dist/v03-storage.mjs` 的 `createV03SlotCoordinator` 按当前选定 `SAVE_KEY` / `HOME_KEY` 申请独占锁（`v03-slot:${saveKey}`）并做提交前磁盘快照与 revision 校验；检测到其他标签页推进时显式拒绝陈旧写入并恢复最新进度；环境不支持 Web Locks 时保守进入只读模式，禁止绕过覆盖。

## v0.4 现场同意与单独送还

通过 `createV03Engine(pack)` 装载的案包可声明 `fieldNegotiation`。作者用 `opening.id` 指定一次开谈，`agreements` 按动作 ID 声明可达成同意的分支，`returnRule` 指定送还的目标、地点和动作。对应动作的 `negotiation` 值分别为 `open`、`agree`、`return`。每步均绑定已认人的本人热点，并用既有 `visibleIf`、`requires`、`grant` 声明证据。开谈后可离开，现场同意记录生成后只开放送还。分别用 `offer`、`receipt`、`outcome`、`tier` 声明条件、现场经过、报告结果和档位。选择这套流程的案包统一经现场送还结案。引擎按已执行动作复算同意、时间和报告。

《欲望》的实地交割及现场同意共用 `inspectReturnGate` 校验期限、本人、地点和一次性执行。用 `contractVersion: "0.4"` 并提供 `investigation` 数据可复用 v1 线索板和短拍投影。作者声明 `investigationThoughtSpeaker`，为入卷证据提供板卡，使用已得证据、成功动作和现场状态编排提示或连线。规则与可重放动作见[《征战》利己线节点与接线](v04-expedition-self-interested.md)。

## v0.4 第三批 · 三案出征

`v04-campaign-data.mjs` 声明出征配置对应的案包序列、兑换价、碎片动作映射与闪回清单。`v04-campaign.mjs` 通过各案公开接口派发，复用 v0.3 的兑换清单和实物迁移。案包以 grid inventory 维护实际实例。跨案可用物要求相同实例定义、本地动作和协议匹配的本地目标，剧情件也通过相同兑换规则处理。

《改革》投影沿用两套原案表。需要以卷内总来源数和一条所选事实确认身份时，可声明 `identityRule.candidateCheck`，用候选配置、`minSources`、`incorrectCost` 及各互动的 `candidateId` 声明。保留原截止行为的用物可声明 `allowExpiry`。结案通过 `rewardInstanceId` 在确认成功时按现有装箱规则附上交接物，报告仍由案包声明档位、原结果和基准。具体路由、状态边界和可重放命令见 [第三批 Neon 契约](v04-campaign.md)。

## 在单案菜单添加 JSON 案包

在 `dist/cases/catalog.json` 数组添加一项 `{"id":"<稳定标识>","label":"<菜单名称>"}`，将案包存为同目录的 `<稳定标识>.json`。标识由小写英文字母、数字和分隔它们的连字符组成，与案包的 `id` 相同。案包沿用公共引擎的地点、热点、行动、证据、库存及送还配置，需声明当前 `profile`、`version` 和 `configId`。单案书签为 `?case=<稳定标识>`，当前版存档按该标识隔离。发布后应保留标识；更改规则前，须验证旧行动历史仍能冷读。

目录项可用 `aliases` 为已发布的书签声明额外入口，格式为单个 `"键=值"`。别名与目录书签使用同一案包和 `summoning-prototype-runtime:catalog:<稳定标识>` 存档槽。现有正式入口优先，多个案包共用的别名视为歧义。《限时撤离 · 夜渡口》的 `?evacuation=cautious` 指向 `?case=timed-evacuation`，独立样例存档槽继续保留。

在 `investigation.investigationSpeakers` 中按说话者标识声明 `label`、`role`（`field` 或 `player`）、`mode`（`speech` 或 `thought`），可用 `anchorId` 指向行动现场的人物热点。角色和类型默认分别是 `field` 与 `speech`。`investigationBeats` 按行动标识列出有序的 `[说话者标识, 台词, 可选类型]`，单句类型优先。说话者标识、显示名和热点标识可以各不相同。线索板沿用已有关联、卡片和提示声明。固定对白不需要名称、背景或反馈函数。

地点的 `image` 填写 `dist/assets/` 下的相对文件名，如 `plaza.svg` 或 `places/wharf.webp`。文件类型限 SVG、PNG、WebP，路径段可使用英文字母、数字、下划线和连字符，文件名可含点。省略或留空沿用场景底图。目录中标识重复的项目均不开放，其他有效项目照常可用。
