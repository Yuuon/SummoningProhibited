# 默认五关房间工程规格

本文说明正式房间如何登记内置案包、执行现场动作、核验送还并重演存档。欲望 R04 和迷途 R04 启用了自愿与制伏两条送还路径。欲望 R05 可交手，送还仍须完成见证交易。

## 依据与职责

本树没有 `AGENTS.md` 和 `docs/SPEC.md`。下表前两项均以 `docs/project-spec-v03` 的固定提交 `161ec5022fe11dc7acb4ec2c697259bbf907ba13` 为准。

| 资料 | 职责 |
| --- | --- |
| `AGENTS.md`「项目开发入口」 | 规定开工前读哪些规格、怎样处理冲突和授权边界。 |
| `docs/SPEC.md` 第 1–4 节、第 6 节 | 规定出征、调查与送还、时间与评价、信息边界、内容交付和验收。第 7–8 节记录当时的进度与范围。 |
| 人工维护的权威剧情稿 | 决定节点、人物、台词和分支。按明确批准的版本单向接入，语义缺失或冲突交回作者确认，不从运行数据回写。 |
| 本文 | 记录本树的接口、适用条件、已授权的实现和复验依据。局部实现与样本分数不扩展为全项目规则。 |

沿用[整轮播放合同](run-framework.md)「抽取与替换」「房间、关内执行与账目」的分层，以及[案件编写接口](CASE-AUTHORING.md)「当前可用字段」「v0.4 现场同意与单独送还」的证据与交涉约定。旧文中的池规模、入口和确认行为只作历史参考。

## 生产登记与适用条件

[自己的房间](../dist/runtime-entries.mjs) 走 [roomSession → loadPublishedRoom](../dist/run-session.mjs)。[room-manifest.json](../dist/room-manifest.json) 的版本为 `room-manifest-1`，`cases` 数组顺序就是普通池顺序。[publishedRoomConfig](../dist/room-manifest.mjs) 按清单和既有房间规则生成预期配置，与 [run-config.json](../dist/run-config.json) 整体比对。单案目录、旧试玩和本机 `field-round` 登记各自独立。

默认 `room-script-pool-1` 依次登记征战 R05、欲望 R05、欲望 R04、改革 R04、迷途 R04，权重均为 1。[compileScriptPool](../dist/run-itinerary.mjs) 按 `scriptId` 无放回预抽五关。前两关混沌概率为零，混沌池和替换表为空。

每行必填唯一的 `ref`、唯一的 `scriptId`、普通类别 `category`（`standard` 或 `abnormal`）和正安全整数 `weight`。另选下列一种来源。未知字段、重复来源、重复 `configId` 和不匹配的版本均拒载。

| 来源 | 清单附加字段及核对方式 |
| --- | --- |
| 内置模块 | `builtin`、`configId`、`version`。仅由静态导入的提供者按实际 `id + '=' + profile` 匹配，核对配置、版本和 0.4 动作合同。清单不能指定 JS 路径或覆盖执行器。 |
| 固定 JSON | `binding` 取自 [bind](../tools/field/build.mjs)，`caseId` 等于 `ref`，路径限定为 `cases/<ref>.json`，不得占用单案目录或已有登记。[固定加载器](../dist/fixed-pack.mjs) 核验原始字节 SHA-256、案号、配置、版本和实际读者。支持下列两种合同。 |

[欲望 R05](../dist/v04-desire-account-runtime-case.mjs)、[欲望 R04](../dist/v04-desire-justice-case.mjs) 与[迷途 R04](../dist/v04-lost-case.mjs) 分别导出 `roomFieldControl`。正式房间将它作为顶层 `fieldControl` 合入案包副本，由 [createRoomEngine](../dist/run-engine.mjs) 为当前版本选用 `withRoomControl`。其余两案、独立单案、旧试玩和历史房间不会自动启用。

混合清单仍使用普通房间整备、直行、补给与结算。混合档另存清单摘要 `manifestHash`，更换清单后使用新档。

- `system-exploration` 仅接 `unified-44` 静态无物品协议，使用 `publicOffers`、`world.fieldControl`，无案内物品、事实、调查主题或普通提议。[prepareFieldCase](../dist/run-field-case.mjs) 只投影房间背包的原格位和余量。关内重演沿用入场体力，整轮重演核实其来源和交手后的余量。
- `0.4` 见证交易 JSON 使用 `v03-engine`，经 `prepareCase` 和 `withRoomControl` 执行。编译和加载共用 [validateRoomActions](../dist/run-field-control.mjs)，按 `offer.exchange.actionId` 查找交割动作。动作的 `amount`、`tier` 须分别与 `offer.amount`、`offer.exchange.tier` 一致，动作若声明 `unit` 也须与报价一致。

**隔离验证。** 仓库根目录运行以下命令，目标目录须尚不存在。[构建脚本](../tools/field/build-room.mjs) 复制静态目录，重生成副本的 `run-config.json` 并按绑定原样写入编译字节。无需修改单案目录或 JS。用独立端口服务副本根目录，从无参数的 `/` 进入自己的房间。《六月飞霜》仅供机制验证，构建时追加到副本清单，默认清单不含此案。

```sh
node tools/field/build-room.mjs tools/field/cold-store.source.json outputs-room-chrome
node --test tools/field/room-manifest.test.mjs
```

欲望 R05 副本直接使用[完整 JSON 源稿](../tools/field/market-deed.source.json)。构建脚本只在隔离目录替换 `market-deed` 这一行，保持原剧本 ID、类别、权重和位置。首抽种子为 12。条件对照只给源稿 `actions` 中的 `settle-one` 增加 `"requires": ["ledger-read"]`，重编到另一新目录。

```sh
node tools/field/build-room.mjs tools/field/market-deed.source.json outputs-room-contract
node --test tools/field/room-contract.test.mjs
```

### 内置案现场控制

[run-field-control.mjs](../dist/run-field-control.mjs) 的 `withRoomControl` 沿用 `v03-base-time` 或 `v04-base-time` 的原档位和时间参数，不支持独立 `diceEncounter` 或送还 `passage`。执行器不按人名或案号分支。两个 R04 案包使用 `fieldNegotiation`，只接静态人物，约束如下。

- 房间顶层 `fieldControl` 必填 `participants`，另可声明一条 `preparation`。`participants` 恰好列出所有 `mode` 为 `visible` 且有 `dialogue` 的人物热点 ID，每人一次。人物 ID 须为非空字符串，跨地点唯一，也不能与同地其他热点共用。显示名、立绘和说话者名不能代替 ID。
- 人物位于非终点节点，热点至少绑定一个同地且 `target` 指向本人的原动作。`returnRule.targetId` 等于 `identityRule.suspectId`，本人位于 `returnRule.position`。原动作和边不得占用生成的 `engage:<id>`、`roll:<id>`、`return:<id>`。

### 欲望 R05 的现场人物与见证交易

`fieldOffers.witnessedExchange` 案使用 `participants` 和 `bindings`。每条 `{id, at, hotspot}` 把同一人的 ID 绑定到一个地点的既有可见交互点。每次开战和掷骰都从原视图重新取热点，演员还须在 `actorPresent` 筛出的 `sceneActors` 中。命令 `engage:<id>`、`roll:<id>` 的参数须完全匹配 `{targetId, at, hotspotId}`，连同修订号一起复核。回顾按当时地点和热点归档。

- 持契人 `hero` 须取得 `clerk-lead` 才在集市出现。集市 `hero` 与随行到中介所的 `accompanying-hero` 共用一份交手进度。沿用原显隐和称谓，交手不核身。
- 公秤员绑定集市 `scale`，魔女只绑定住处 `witch`。应邀到秤前的魔女没有独立交互点，不从对白背景补点。柜员 `clerk` 和医棚值班人 `medic` 各用本地原热点。
- 失利只将玩家送回起点，演员位置沿用原动作的 `actorPositions`。胜利凭据固定在原地点和修订号，`people[id]` 的制伏记录阻止换地点再战。调查、随行、议价照常。没有 `return:<id>`，战果不产生见证、原契转移、同意或报告。
- 原交割仍须核身、本人持契、双方到场和公秤员见证。交割后只保留手动 `return-hero`，参数仍为 `{targetId}`。[原交易门禁](../dist/v04-confrontation.mjs) 核验交割历史、原契归属、同意和本人在场。报告沿用原格式。旧档无需迁移，交手命令没有旧格式豁免。

## 动作、事实与显示

从 `v03View` 取得当前动作，按房间 `revision` 提交 `{revision, type, actionId, args}`。房间核对修订号后用关内修订号派发。[v03-engine.mjs](../dist/v03-engine.mjs) 的 `inspect`、`v03Dispatch`、`execute` 复核位置、参数、条件和消耗。成功后按 `grant` 等声明更新 `field.evidence`。`claim` 保留说法，核身只认 `identityRule.proof` 中非派生的 `fact`，按 `source` 去重并满足配置的来源组。

房间 `reduce` 在关内未失败时匹配 `cases[ref].events`。默认结案触发，`on` 为 `action` 时匹配指定成功动作，可再要求已有 `evidence`。`flag` 默认去重写入本轮 `flags`，`scope` 为 `persistent` 时写入长期 `progressFlags`。出发时将长期旗标快照存入 `departureFlags`。当前三案未配置交手剧情旗标。提交落盘后从新状态重新投影热点、动作和案卷。

| 动作层级 | 当前投影与提交边界 |
| --- | --- |
| 不列出 | 不在场、阶段不符或 `visibleIf` 未满足时省去相应动作。两个 R04 案包的普通对白尚未开放时，已登记且在场的人物仍可交手，原对白条件不变。 |
| 可见禁用 | `enabled` 为假，`disabledReason` 只说明当前缺项。没有凭据或地点不符时禁用制伏送还，不提前标出正确对象。 |
| 可执行 | `enabled` 为真才允许提交。引擎仍复核实时状态和目标。同地其他人也可获得相同操作，错人到提交送还时才拒绝。 |

现场只反馈已发生的动作、掷骰、耗时与当前可用信息。灰项和提示不得泄露隐藏答案、性格、未来关序或旗标。[app.mjs](../dist/app.mjs) 的 `drawRunPanel` 从已完成的 `reports` 展示实际结果、已有交接记录、耗时和总分。结案报告不展示评分基准或分项。迷途 R04 的探索画面右上角沿用原有的「基准 17」显示。内部的 `plan`、随机状态和凭据修订号不作玩家提示，也不把整份原始视图直接展示。

## 支线准备与首次交手

`preparation` 只含 `targetId`、`actionId`、`factId`、`enemyHealth`。目标须为本案核身对象。动作须为本案一次性普通互动，直接以 `grant` 产生指定的 `fact`，不能用核身、交涉或结案动作。对方起始体力须为低于原值的正整数，且为单次命中伤害的整数倍。

仅迷途 R04 声明此项。核身后，关内历史须有 `receive-guide`，且 `guide-sheltered` 仍在本案证据中。仅核身、预留床位或单有证据均无效。提交对 `lost-traveler` 的首次开战时，对方体力从 4 改为 2。查看或取消不写状态，未核身时不显示差异。失利后按该人 `control.remaining` 续战，事后准备不追补。旁人和下一关不继承效果。

交手沿用原确认、玩家体力、骰流和计分规则，仍须实际掷骰获胜并手动送还。入住不产生 `lost-consent`，自愿路线仍须向本人执行 `show-handoff`。

## 欲望 R04 与迷途 R04 的两种送还凭据

两案保留原核身与自愿流程，另允许未核身时尝试制伏。两路都必须在时限内、正确地点，对在场的正确本人单独提交送还。核身、同意、胜利和评分都不会自动结案。

| 路径 | 可重演的依据 | 手动提交与报告 |
| --- | --- | --- |
| 自愿 | [v04-confrontation.mjs](../dist/v04-confrontation.mjs) 的 `createFieldNegotiation` 在核身、开谈并完成相应 `agree` 后写入 `confrontation.receipt`。`inspectReturnGate` 核对 `consent`、`recipientId`、时间和地点。 | 同意后只开放 `returnRule.actionId`。新命令带 `targetId`，`args.basisRevision` 必须等于 `receipt.revision`。沿用协议档位、原结果和交接步骤。 |
| 制伏 | [world-field-control.mjs](../dist/world-field-control.mjs) 的 `createFieldControl` 在胜利后将 `people[id]` 置为 `controlled`，向 `control.receipts` 写入 `{target, at, revision}`。`receipt` 核对在场与制伏状态，回查 `field.history[revision-1].event` 的同人同地 `rolled` 胜利记录。 | `return:<id>` 的参数只有 `targetId`，由引擎取胜利修订号。按原 `other` 档结算，不补发核身、同意、向导安置或接应事实，不合成交接步骤、引语或回联。 |

[app.mjs](../dist/app.mjs) 的 `fieldConfirmationMode` 读取当前动作的 `fieldConfirmation` 和 `fieldReturn`。交手期间只开放该人的掷骰。取消确认或回顾不派发动作，已提交的消耗不会因关闭界面撤销。过期修订、错参、无凭据和重复送还均不推进。失利按[既有骰制](../dist/v03-dice-encounter.mjs) 扣恢复时间、回起点并保留各对手进度，不发胜利凭据。动作或恢复耗尽时间时只记录一次失败，不发该步成功效果和本关报告。

成功送还才写 `field.report` 并追加到房间 `reports`，进入关间或末关结算。新报告的 `returnAuthorization` 保存 `target` 和 `basisRevision`，用 `kind` 区分 `voluntary` 与 `controlled`。只有自愿路径的 `consent` 为真。`scoreFieldEnding` 按原策略计分，得分不参与资格判断。

## 可选评分试配

正式默认仍用原策略。仅在临时副本试配欲望 R04。在仓库根目录运行下列命令取得[试配数据](../tools/field/room-scoring-sample.mjs)，在 `dist/run-session.mjs` 的内置提供者注册处把 `register(housing,roomFieldControl)` 换成 `register({...housing,scoringPolicy:<试配 JSON>},roomFieldControl)`。权重未定，样本仅供验规则。试配副本只走正式房间，使用独立存档。

```sh
node --input-type=module -e "import {scoringPolicy} from './tools/field/room-scoring-sample.mjs'; console.log(JSON.stringify(scoringPolicy))"
```

`createRoomEngine` 调用 [compileRoomScoring](../dist/run-field-control.mjs) 校验 `scoringPolicy`。新策略 `id` 为 `room-events-v1`，`caseRef`、`configId`、`packVersion` 必须匹配登记和案包。仅支持 `room-script-pool-1` 非挑战剧本池的静态 `fieldNegotiation`。房间 `fieldControl` 必填 `participants`，可同时声明 `preparation`，准备条件仍由原 `withRoomControl` 路径校验。错案、错模式、混用策略、未知字段、无效引用或数值在构建时拒绝。

- `timePolicy` 保留原案的时间策略，供原协议档位校验、普通解计时和历史房间使用。自愿与制伏都在实际送还成功后、报告入账前共用一次评分。协议档位为 `optimal` 时直接取独立的安全整数 `optimalScore`，不计时间或事件调整，不要求分数高于普通解。实际耗时、体力、凭据与交接结果照实保留。
- 普通解含制伏。原时间分加上 `eventAdjustment`。本关成功执行过至少一次 `event.type === 'rolled'` 才减一次非负安全整数 `combatPenalty`，不限对象或胜负。查看、取消、仅开战和无效命令都不算。耗尽时限的失败不出报告。
- `adjustments` 每项为 `{actionId,points}` 或 `{factId,points}`。仅引用本案一次性普通互动或其 `grant`、`alsoGrant` 发放的直接 `fact`。[derivedEvidenceSource](../dist/evidence-origin.mjs) 必须返回 `null`，排除 `derivedFrom`、`photoOf`、`copiedFrom` 三种派生来源。按关内执行历史或已得证据各计一次，`points` 为有符号安全整数，同类引用不得重复。说法不能作事实，移动、核身、交涉和生成的交手命令不能作普通互动。显眼程度、当地关系暂无获批映射，样本留空。界面和兑换规则不变。

## 存档、重演与跨关体力

[runtime-slot-entry.mjs](../dist/runtime-slot-entry.mjs) 以 `summoning-prohibited:single-run:1` 保存各入口共用的单活跃档。房间的逻辑标识是 `summoning-prototype-runtime:room`。当 `active.key` 等于这个标识时，房间从 `active.rawSave` 读取整轮进度。否则只查本入口的 `records[key]`，不借用其他入口的活跃进度。

[v03-storage.mjs](../dist/v03-storage.mjs) 的 `createV03SlotCoordinator` 在槽锁内校验来源快照和修订号，冲突或写入失败不发布新进度。房间 `replay` 从初态按已记录的抽签和完整命令历史重建，用 `sameJSON` 比较整个快照。受控案派发前也重演。失配拒读并保留原槽。只有重演旧自愿命令时才兼容缺少 `basisRevision` 的原格式，保持旧报告原样。

试配不改版本号。评分仅由重演重建，命令不携带分值。同版切换策略或权重时，结案前且此前账目一致的档可续，送还按当前配置计分。若已结案的报告、补给或收益等导致整档重演不一致，则拒读，不迁移。即使总分相同，报告中的策略标识变化也会导致报告失配。

仅实际触发准备的 `engage:<id>` 在 `args.targetId` 外带 `preparationRevision`，由引擎按准备动作在关内历史中的位置从 1 起算。实时提交须与当前动作完全匹配。仅重演时兼容参数恰为 `{targetId}` 的旧开战命令，按原体力和原命令重建，仍比较完整快照。旧档尚未开战时，续玩按新规则派发。

`prepareCase` 返回的 `carry` 优先取现场交手体力，其次取原遭遇体力，否则沿用房间 `health`。直行保留余量，`resupply` 将其置为 `null`。新关重置关内时钟。首次交手前，进场和普通调查不写 `control`、`people`，查看动作仅作临时投影。首次提交交手时，`ready` 用本关种子初始化，取经房间重演核验的体力与初始上限的较小值，`null` 取满值。后续沿用本关交手状态。

## 复验

在默认房间只固定首抽种子，使用实际动作和自然骰序，不注入身份、胜负或凭据。数字和内部断言仅供工程复核。

评分用 `node --test tools/field/room-scoring.test.mjs` [单独复验](../tools/field/room-scoring.test.mjs)。种子 21 读申诉后，往返旅舍与交手魔女（6 对 3、5 胜）再走同一过渡安顿，均用时 21，样本分别得 66、59。交手后转接用时 22，仍得 90。直接制伏本人并送还用时 2，得 97。种子 11 失利后过渡安顿用时 30，得 41。专项另用临时互动、事实引用及较低的独立分值验证契约，不赋予剧情含义。

欲望 R05 用 `node --test tools/field/room-dynamic.test.mjs` [单独复验](../tools/field/room-dynamic.test.mjs)。依次执行 `market-broker → ask-clerk → read-ledger → broker-market → show-contract → market-broker`，从随行热点开战。首抽 12 两掷获胜。首抽 49 四掷失利，累计用时 18，玩家在集市、持契人留在中介所。再走 `market-broker`，对方余 2，重开后一掷 6 获胜。两条路线继续核账、核身、交割二两并手动送还，分别用时 21、33，得 78、54 分。

| 样本 | 操作与观察 |
| --- | --- |
| Chrome，种子 4，迷途 R04 制伏 | 零线索交手，三回合获胜后仍在现场，另行送还。用时 3，98 分，无同意或向导安置。刷新续玩并进入下一关。 |
| Chrome，种子 4，迷途 R04 自愿 | 完成双比对、核身、实际安置与核交回联，取得同意后另行送还。用时 17，90 分。刷新续玩并进入下一关。 |
| Node，种子 4，迷途 R04 入住后制伏 | 准备动作关内修订号 14。首掷 1 对 4，次掷 5 获胜。手动送还后用时 18，余 4/6，68 分，无本人同意。 |
| 父版 `3a4b6740`，同一路线六份房间档 | 只改起始体力时仅开战前可读，开战后、三次掷骰后及结案后均拒读。兼容后六档原样读回，旧战中途续玩仍第三掷获胜，送还后用时 19，余 2/6，66 分。 |
| 父版 `0a63271a9b28e50fb31ed82c5ccb38100f1dd19e`，种子 92 | 欲望 R04 两次掷骰获胜，余 4/6，手动送还。分别直行、回补再出发，在迷途 R04 保存。只加登记的对照版直行拒读、回补可读。修复后两档原样读回，首次交手依次为 4/6、6/6。 |

短回归用 `node --test tools/field/room-control.test.mjs`。[专项测试](../tools/field/room-control.test.mjs) 用仅登记欲望的房间动态生成旧样本，另查旁人、失利、超时、篡改拒绝及两路报告。本文不覆盖完整战斗、全案接入、价格平衡或部署。
