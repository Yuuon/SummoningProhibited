# 两案外勤框架专项

只在本机独立浏览器上下文使用。默认发行目录的案包、目录、出征配置及存档版本保持原样。浏览器脚本在随机回环端口提供临时数据，使用主菜单的房间按钮出征，沿用原房间存档键。不要把临时目录登记写回发行数据，也不要在已有玩家进度的同源地址运行。

## 复测

在仓库根目录执行。需要支持 JSON 模块和 Web Crypto 的 Node（实测 v23.11）、Playwright 模块与本机 Chrome。CANDIDATE_DATA 指向原项目只读的 docs/story-drafts/candidate-data。PREVIOUS_TREE 是PR #8 合并基线 44beb1f2 的独立检出目录，可省略，省略时跳过跨版本旧档对照。

```sh
node tools/field/verify.mjs "$CANDIDATE_DATA"
node tools/field/browser.mjs "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME" "$PREVIOUS_TREE"
```

- fixtures 保存固定框架源 349f64174051bdd04a3b2cc57083fa6608c671bf 的两份原生产器输出和对应来源映射。王道 C10:I10 来自 royal-r10-comparison，C12:I12 来自 four-regular-comparison。原表两项均属 standard。
- build.mjs 校验原包、映射和外部原件摘要。topic-interactions.mjs 按原动作和前置关系生成旗标，仅转换有可追溯来源的依赖。再次校验产物摘要、故事相等、登记和读取合同。paths.mjs 只给测试选按钮，游戏不读取。
- verify.mjs 对照互斥选择、改变调查顺序、拒绝退出、重放、未知条件和未公开结果。换 ID、移动旗标写入点及共享事实双来源均为内存对照，不登记入池。
- browser.mjs 通过画布点击验证两轮出征、送还和跨关确认、取消、刷新、真实旧案操作及默认房间和随机五关的存档边界。它只读取本轮浏览器产生的存档作断言，不注入成功状态。

## 范围

本切片支持静态地点、可移动的玩家、调查与交互、身份核实、本人同意和送还。行动和确认由运行时决定。故事条件可读取行动前后状态，不能直接改变身份、同意和结案权限。两关间保留本轮报告和计划。不指定物品模式时仍各案独立配备。下列背包和换关配置仅供本机专项，不新增正式入口。

## 本机共享背包

两份本机登记都明确声明 `round.inventoryMode = "shared-field"` 才启用。版本摘要包含模式、兑换表和原包绑定。上面的 browser.mjs 在第二轮先使用 PR #8 资产，第一次冷读时切到当前资产，验证独立配备的旧档。

```sh
node tools/field/verify-bag.mjs "$CANDIDATE_DATA"
node tools/field/browser-bag.mjs "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
```

- shared-bag.mjs 在原两案编译完成后，只在内存加入取物、消耗和持物条件，重算临时绑定。手谕和相机取自既有 campaignDefinition。原两案没有这套物品组合。相机检验消耗次数，不授予身份材料。
- 物品声明的 source 指向既有关卡物品表，itemId 定位定义，id 代表实持实例。支给物按关卡声明配发，同一实例继承已有次数，包括零次。旧包的不限次支给沿用原定义。异界物须有兑换登记和对应的现场拾取操作，剧情物归异界物。局部用途和显示单位不写入随行背包。
- 直行不结算。中途确认补给时先校验下一关装箱，再交回异界物、补满有限支给、计入物品和该关成绩补给。通关确认归局只兑换仍在手提箱中的异界物，保留补满的支给和本轮收据。下一轮重新整备。失败与放弃沿用原退出规则。此模式没有关间采购或舍弃协议，装不下会拒绝，不能静默丢弃物品。
- Node 固定首次抽选输入，复用一份自然操作产生的关间档分支。Chrome 从空白资料经主菜单进房间，使用真实抽选。若抽到没有拾取点的案在先，关闭该临时上下文重新出发。直行和中途补给分别完整操作一轮，后者同时替换持有实例 ID。两者均校验冷读、预览、取消和确认后在同位置再点一次。

## 本机关间换关

REFERENCE_TREE 指向框架源 349f64174051bdd04a3b2cc57083fa6608c671bf 的只读检出目录，提供原表台账和迷途 R10 生产器。专项检查台账和产物摘要。与前两组专项一样，只从本地临时房间进入，不提交生成数据。

```sh
node tools/field/verify-swap.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE"
node tools/field/browser-swap.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE" "$PLAYWRIGHT_MODULE" "$CHROME"
```

- swap-sample.mjs 在内存登记王道 R10、王道 R12、迷途 R10 和一个无剧情单点样本。三关预抽后始终留一个普通候选。额外的剧情和混沌目标只做调度对照，不代表正式内容。
- 共享背包登记须显式提供一致的 round.routing 才启用换关。结案事件按本案事实写本轮旗标。只有公开且无条件的指定关可提前提示，隐藏条件在提交时判定。挑战模式忽略剧情。试用券沿用原隔离配置，不涉及采购或定价。
- Node 核对抽选、预留释放、拒绝不变、可见投影、重放、容量与优先级。Chrome 从空白上下文自然出征，在关间指定可用类别，第二次经补给换回首个未使用的预留，确认结算后冷读。另跑两关验证隐藏条件下的拒绝和正常出发。脚本只在临时来源模拟一次保存失败，并在两个标签同时确认，不写入预制档。

## 本机强制剧情下一关容量

`capacity-sample.mjs` 在内存合成支给组合、强制剧情关和持物条件。背包从空白新档出发，经首关实际配发和结案形成，不注入预制档。Node 专项还会固定部分抽选输入做对照。Chrome 从空白浏览器上下文经主菜单自然抽关。

Chrome 的直行和回局补给都先验证满箱拒绝，再单选剧情所需的 `held-1` 寄存，确认提示与满箱时一致，取消后回到关间，冷读前后存档字节不变。随后验证取消寄存 `held-0`、重新选择并确认出发，以及恰好装满和留空对照。末行仅在已复制两个容量脚本的旧版导出目录执行，核对两次拒绝和冷读后原档字节不变。

```sh
node tools/field/verify-capacity.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE"
node tools/field/browser-capacity.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE" "$PLAYWRIGHT_MODULE" "$CHROME"
node tools/field/browser-capacity.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE" "$PLAYWRIGHT_MODULE" "$CHROME" --baseline
```

执行 `node tools/field/verify-guards.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE"`，核对新档双证、与／或条件、可选及不可达证据、剧情优先级和真实 2×2 冲突。按顺序区分必真、必假和未知。高优先级已命中时，低优先级未知不影响决议。重演没有结果时，不能据此判定高优先级条件为假或下层剧情可达。

执行 `node tools/field/browser-guards.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE" "$PLAYWRIGHT_MODULE" "$CHROME"`。仅在已复制 `browser-guards.mjs` 和 `capacity-guards.mjs` 的 fe237208 导出目录追加 `--baseline`，复现王道 R10 双证条件误拒。修订版默认自然抽取王道 R10 和其他首关，分别结案进入轻装、重装剧情。真实 2×2 冲突须显示重试，无出征按钮且不建档。

在 790f3d 导出目录复制上述两个脚本后，给同一命令追加 `--priority-baseline`。从空白档主菜单自然抽王道 R12，首抽不符就关闭上下文重试。核对使用 `stone` 取得 `id-b`，结案后同时持有 `heavy` 和 `lower`。直行与回局补给各试不寄存、只存 `prior`、只存 `stone` 和双选，八次均须因容量被拒，取消和冷读后原档字节不变。

默认模式要求同一重装优先配置在 Chrome 装载时即被拦截，不建档。轻装优先时沿用同一条 R12 路线取得两旗，直行进入轻装剧情，核对冷读、结案与归局。

三关新档首关用相机后寄存，二关结案后跨页取回原相机并寄存 `new-0`，核对直行剩 4 次、冷读与通关归局。第三关抽到混沌时关闭该临时上下文重试。

真实五关另须验证首关未配发某物、下一关唯一身份动作却依赖该物的路径。本轮容量专项不处理此缺件问题。

### 王道 R12 绕路复测

在 `3edd705` 的独立导出副本中，只覆盖 `tools/field/browser-guards.mjs`，保留该版夹具、驱动和运行时。在副本根目录执行以下命令，确保两个只读输入仍指向原目录。

```sh
node tools/field/browser-guards.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE" "$PLAYWRIGHT_MODULE" "$CHROME" --detour-baseline
```

从空白档自然抽到王道 R12。内存案包将 `go-1-2` 设为到过地点 2 后才可通行。首次从 1 经 0 到 2，用 `stone` 取得 `id-b`，核实身份并交涉后返回 1 读取 `front`，再直达 2 结案。重装优先，两条规则都由 `front` 触发，须同时拿到 `heavy` 和 `lower`。直行、回局补给各试不寄存、只存 `prior`、只存 `stone` 和双选，八次都应提示调整寄存或取回。再选可用类别确认换关，须提示无法换关且道具未消耗。每次拒绝、取消和刷新冷读后，关间档字节均须不变。

在修订版根目录执行同一命令并去掉 `--detour-baseline`。默认专项对上述双旗重装优先、仅 `front` 触发重装且轻装无条件兜底两组配置，都要求装载时提示必要支给无法装箱，显示重试、无出征按钮且不建档。正例改为 `front` 触发轻装、重装无条件兜底。沿同一绕路取证结案，只拿到 `lower`，确认换关被拒后直行进入轻装剧情，保留 `prior` 且不配发 `starter`，核对两案结案、下一案入场及归局后的冷读。

正式入池时，容量有风险且证明不完整的组合须单独标明并补足证明。未找到结案路线不能证明上层条件为假，也不能据此认定下层可达或容量安全。普通可安全装箱的组合沿用原准入条件。

### 默认构建与隔离预览

`build(source)` 仍校验两份固定来源及产物摘要。已绑定的组合包可直接传给 `build({rows,data})`，其中 `data` 是按路径存放案包字节的 Map。两种构建都经 `register(rows,data)` 强制检查容量证明。预览标记和 `requireCapacityProof:false` 均不能放宽检查。全部通过后才向输入 Map 写入配置和目录。只想验证而保留原 Map 时可调用 `registerForAdmission(rows,data)`。

一个待补证组合即可阻止入池，后续已证实的装箱冲突仍优先报错。仅复核错误的 `TypeError.cause` 记录首个组合的关次 `stage`、目标 `caseRef` 和此前已配发的关卡集合 `completed`（去重后按 ID 排序，不表示路线顺序）。该诊断不含隐藏旗标谓词，仅供准入工具使用，隔离加载、运行界面、公开按钮和存档均不暴露。

仅本机开发工具可显式调用 `registerIsolatedPreview(rows,data)` 复演待补证组合。每行都须满足 `localPreview === true && roundOnly === true`，已证实的冲突仍拒绝。预览使用独立的内存 Map，不新增正式目录入口。`capacity-guards.mjs` 的夹具默认严格准入，只有本机测试显式调用 `samples(source,reference,{isolatedPreview:true})` 且每行均满足上述双标时，才允许隔离预览及通过 `onData` 导出 Chrome 负控的临时配置和目录。

`verify-guards.mjs` 另测王道 R12 重装绕路，在 `go-0-2` 增加 `requiresAny: ['front']`。普通构建和登记均须拒绝第 2 关 `local-check-3` 并提示复核。隔离预览从新档先读 `front` 再绕路取证结案，核对八种出发组合均受阻。安全分支和可装箱的 2×1 支给仍可通过普通构建。

### 本机六案选五关复验

在本机隔离树根目录（基线 `b91185858269d0ce9cc3eaab2f157fc622890877`）执行。两个外部目录只读，`REFERENCE_TREE` 的 HEAD 固定为 `349f64174051bdd04a3b2cc57083fa6608c671bf`。`27f7ec5` 旧产物仅供核对身份，不计验收。
先将 `PLAYWRIGHT_MODULE` 设为本机 Playwright 模块入口文件路径，`CHROME` 设为 Chrome 可执行文件路径。

```sh
CANDIDATE_DATA=../SummoningProhibited-story-completion/docs/story-drafts/candidate-data
REFERENCE_TREE=../SummoningProhibited-unified-1212-desktop
node tools/field/verify-five.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE"
node tools/field/browser-five.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE" "$PLAYWRIGHT_MODULE" "$CHROME"
node tools/field/verify-comparison.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE"
node tools/field/verify-supply.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE"
```

`five-sample.mjs` 按原生产器重建，核对台账、来源映射、包摘要及剧情一致性。原表 `scriptId` 按 `ledgerCategory` 读取实际类别。
- `standard` 为 `royal-mandate.r10`、`royal-mandate.r12`、`outsider.r09`。
- `abnormal` 为 `lost.r10`、`trend.r06`、`fall.r10`。

六案等权，共享背包，预抽五案留一案。内存登记经 `build({rows,data})` 严格检查容量与供给，不走隔离预览。主路线仅供专项操作。
Node 从同一次出征分别直行、换关后补给换回，两路合查六案。Chrome 在临时回环地址从空白上下文经主菜单自然抽一轮，点击画布核对换关、补给、送还、冷读、五份报告与归局入账。
`verify-comparison` 另查材料对照回执、篡改拒绝与重放。`verify-supply` 用夹具复现缺件受阻，核对严格准入拒绝及配发、拾取和替代取证路径。
五关排除王道 R05、征战 R07、混沌及集团。仅供本机开发，不改正式入口或池、手工剧情、价格、平衡及真实存档。

### 本机逐案审计

在根目录用 Node 24 执行。沿用上面的两个只读目录，保留候选目录的同级来源说明及参考树的 Git 历史。`SOURCE_BUILD` 指向该参考树用 `c50b6732` 的 `dist`、`docs`、`test/fixtures/trace-camera.json` 无开关复建的输出根目录。

```sh
node tools/field/audit-cases.mjs "$CANDIDATE_DATA" "$REFERENCE_TREE" "$SOURCE_BUILD"
```

stdout 每个原表行一条 JSON，stderr 给汇总或输入错误。130 行中暂停 2、局部 2、未映射 20 只核来源。106 个原包按原绑定严格尝试，两份互动变体另列。每次用不同剧本配成共享背包两关，固定抽样输入为 7，核对目标首抽、主路线、本人同意、手动送还、归局及冷读。失败步从 1 起，准入前后尚未行动记 0。拒绝时仅诊断，未验证无损转换的包不计通过。输入异常或任一验收失败均返回非零。
