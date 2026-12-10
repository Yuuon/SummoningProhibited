# 剧本迁移第 2 批

本批以 `1d73b0faece363220fdfbd498a0e16cc2de4c433` 为运行时基线。现有《王道》R05 和《夜渡口》自由探索案是两份本机编译对照。对照许可只绑定这两份现用 JSON 的字节、映射和本机入口。权威卷的定稿和正式接入须有各自的人工决定。

## 生产接口

`compileExploration({sourceBytes, request, approvals})` 接收 UTF-8 字符串或 Buffer，以及两份独立的 JSON 记录。输入为当前探索契约的结构化数据。经人工指定的卷可交付同一形状的结构化摘录，保留卷名、版本和节点身份。生产者只处理已有系统能表达的内容。

- **来源**由请求的 `source` 记录。填写 `kind`、`volume`、`version`、原始字节的 `sha256`，有版本库出处时可并记提交。原表对应行填 `origin.row` 和 `origin.cells`，表外对照填 `null`。案包、配置及存档版本分别沿用源包 ID、`configId` 和 `version`。
- **范围**由 `selection.rootNode` 和 `selection.branches` 指定。根节点是本次世界数据与开场内容的来源。每个剧情节点、现场反馈和结局各绑定一个 `{id, node, path}`。路径是所选版本的 JSON Pointer，`node` 是经审来源节点，`id` 是由编制者维护的稳定案内分支 ID。重排时更新路径并复审新版本，保留同一分支的 ID。两份技术对照中的 `runtime:` 节点仅指现用运行数据。
- **审核**由单独的许可文件记录 `id`、`kind`、决定出处 `decision`、目标 `route` 和 `scopeSha256`。审核人应核对 `digest({source,origin,route,selection})` 后登记。工具核对指定记录与输入的范围。人工决定的真实性由许可文件的保管和审查负责。已提交的许可均为 `comparison`；`human-approved` 仅适用于另行批准并交付的 `reviewed-volume`。
- **路由**独立填写 `{mode:"local-preview",selector:"case=<案包 ID>"}`。现有运行对照须能由本机目录解析。输出是独立案包，入口登记和关池变更属于后续授权。

成功输出拆分的 `world.json`、`story.json`、`layout.json` 及可直接交给现有消费者的 `cases/<案包 ID>.json`。地点描述随只读剧情输出，坐标、图像和呈现种类在布局文件。旧版读档资料随世界案包配置保留。故事条件数组与其它数组保留原序。对象成员排序后用 UTF-8 JSON 写入。`source-map.json` 保存源摘要、绑定、案包版本及审核范围。`diagnostics.json` 标记结构、来源、审核许可和路由问题，并给出源节点、分支与路径。阻塞时只写诊断、来源和摘要清单，案包产物留空。

结构检查覆盖当前世界 ID 引用、事实条件和第一匹配顺序。`reading`、`offer`、`bearing` 和评分配置只接受消费者使用的字段，多出的条件按完整路径报告。广条件完全遮蔽后续分支时报告两条路径，交谈对白优先于现场反馈的遮蔽也会检查。现阶段针对指定移动边的剧情条件仍由结构诊断报告。静态检查不能替代分支可达性实玩、内容审核或正式入池验收。

以仓库根目录运行。输出目录使用本轮隔离位置的一个新目录。

```sh
node tools/story-migration/cli.mjs compile \
  dist/cases/royal-mandate-r05-exploration.json \
  docs/story-migration/royal-r05-reference.json \
  docs/story-migration/comparison-approvals.json \
  "${TMPDIR}/royal-compile"
```

《夜渡口》用 `dist/cases/timed-evacuation-exploration.json` 和 `docs/story-migration/ferry-reference.json`。在另一个新目录重复运行时，`manifest.json` 的各文件摘要及 `bundleSha256` 可直接比较。

## 原表台账

`ledger.json` 将原表的 132 个组合逐行登记。坐标由模板列区间和原表行号计算。

| 统计口径 | 原表行数 |
| --- | ---: |
| 隔离旧候选 | 106 |
| 既有运行对照 | 7 |
| 仅强制路线待定 | 17 |
| 非集团小计 | 130 |
| 集团，仅文案 | 2 |
| 原表合计 | 132 |

混沌另列，基线可调用剧本为 0。《夜渡口》是表外对照。《王道》R05 的探索和推进试点挂在同一个原表行，征战 R07 的旧连关只作为该行附注。征战 R07 的原表、候选和既有连关差异单独登记。106 个候选记录了旧包身份、版本、完整摘要和旧协议键，共 111 个协议键。这是隔离核对信息，不能据此推导全分支已迁移或已获入池许可。

```sh
node tools/story-migration/cli.mjs audit-ledger \
  docs/story-migration/ledger.json docs/节点大纲.md > "${TMPDIR}/migration-ledger.json"
node --test test/story-migration.test.mjs test/system-exploration.test.mjs
```

可将旧工作树的 `docs/story-drafts` 目录作为第三个参数传给 `audit-ledger`。此时会从独立资料核对原表行与候选文件的绑定，92 行用 `COVERAGE.md` 的同一行链接，余 14 行用 `candidate-data/README.md` 中的原表行验收记录。错配报告资料路径、行号、应有文件和实际文件。该模式也核对来源说明、旧入口依据和全部 106 个候选文件的摘要。省略该目录时只做台账与原表快照的结构核对。候选仅用于隔离审计。

## 106 个旧包的隔离回放

固定读取 B1 的 `legacy-v03` reader 1（`e6e1a54b9553ea341e80f2969c397cb11b488cdc`）。清单的路径相对于候选材料的 `story-drafts` 目录。该目录作为只读输入，可用临时符号链接访问。

```sh
batch_root=$(mktemp -d)
trap 'rm -rf -- "$batch_root"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts "$batch_root/story-drafts"
batch_cli=tools/legacy-batch/cli.mjs

node "$batch_cli" build docs/story-migration/ledger.json docs/节点大纲.md \
  "$batch_root/story-drafts" "$batch_root/bindings"
for stage in calibration representatives all; do
  node "$batch_cli" discover "$batch_root/story-drafts" "$batch_root/bindings" \
    "$stage" "$batch_root/$stage.witnesses.jsonl" || exit
  node "$batch_cli" replay "$batch_root/story-drafts" "$batch_root/bindings/manifest.json" \
    "$batch_root/$stage.witnesses.jsonl" "$batch_root/$stage.coverage.json" || exit
done
LEGACY_BATCH_STORY_DRAFTS="$batch_root/story-drafts" node --test test/legacy-batch.test.mjs
```

- `manifest.json` 可直接交给 B1。原表、材料记录和 106 个原包的 SHA-256 校验成功后才生成清单。外部绑定出处为覆盖表 92 行、逐案验收记录 14 行。
- `source-index.json` 保存行号、坐标、绑定出处、reader 提交和源 JSON Pointer。每项覆盖键由原表行标识、Pointer、稳定 ID 组成。
- `witnesses.jsonl` 保存固定绑定、种子、公开命令、发起位置、预期结果和冷读检查。92/14 的出处绑定与 90 案有顺序栏是两个统计。94 条历史顺序可执行，其中省略的移动逐条标为本次补出。另有 16 案只有叙述，90 条拒绝栏没有命令顺序。报告保留材料文件及行号，本次搜索得到的见证留有独立来源标记。
- `coverage.json` 由独立进程生成。它只读取固定清单、原包和见证，重新枚举每行分母并重放命令。地点以初始抵达、实际移动或结算为依据。动作须实际生效。同意键须完整验证前档、具名回执、中档冷续、零耗时现场送还、结案冷续及重复送还被拒。热点、调查短拍、证据卡、连线逐项核对公开投影，短拍核对对应 revision 的回看。报告还记录源存在、绑定通过、B1 调用、world 对照、浏览器实玩和正式入口授权。

### 本地独立实测

| 能力 | 案数 | 地点 | 边 | 动作 | 同意 | 热点 | 短拍 | 卡 | 连线 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 单同意，无排除条件 | 14 | 63/63 | 104/104 | 200/200 | 14/14 | 228/228 | 200/200 | 144/144 | 44/44 |
| 单同意，有排除条件 | 81 | 299/299 | 386/386 | 911/911 | 81/81 | 849/849 | 749/749 | 587/587 | 350/350 |
| 双同意 | 4 | 18/18 | 32/32 | 57/57 | 8/8 | 57/57 | 51/51 | 37/37 | 16/16 |
| 人物移动 | 3 | 12/12 | 20/20 | 45/45 | 3/3 | 42/42 | 41/41 | 33/33 | 13/13 |
| 物品实例 | 3 | 12/12 | 18/18 | 35/35 | 3/3 | 34/34 | 29/29 | 23/23 | 12/12 |
| 双同意及人物与物品 | 1 | 4/4 | 6/6 | 15/15 | 2/2 | 13/13 | 12/12 | 9/9 | 4/4 |
| 合计 | 106 | 408/408 | 566/566 | 1263/1263 | 111/111 | 1223/1223 | 1082/1082 | 833/833 | 439/439 |

两案校准分别为迷途 R05 11 时／100 分和改革 R05 13 时／96 分。六案阶段覆盖 74 个现场动作、32 条有向边和 8 个同意键。全量独立回放 515 条命令轨迹，其中 94 条来自历史顺序，421 条来自本次公开命令搜索。报告保留命令实际拒绝码及当时缺失的前置事实。四个移动动作核对六处人物目的地，五个物品动作核对实例、目标及余次。四个原包的实例均为不限次数。

征战 R07 的候选 `war-r07` 对应 `K7:Q7`。它有两条本人同意路线，私下自决 11 时／100 分，中立医官 8 时／86 分。角色移位及回执实物测试使用该候选自己的数据。原表与 Z06B／T08 差异随绑定保留。既有 `?expedition=indecisive` 另按 B1 基线的 `v03-expedition.json`、`v03-stage2.json`、`v03-stage3.json`、`v03-stage4.json` 和 `v03-adapter.mjs` 实跑，20 时以 `choose-return` 归档，经 `transition-direct` 进入 `pump-handoff`，冷读后完成其 `file-handoff`。这条参照使用原有存档接口。

删除迷途拒绝轨迹会准确缺失该动作、短拍和卡。删除改革反向边轨迹会准确缺失 `go-1-0`。删除一条王道同意后的冷读会留下对应同意键缺项。真实耗尽时钟的操作不会得到动作、卡或短拍覆盖。变更一字节、未知 reader 及重复绑定均按行阻断。四个生成文件在同一来源上重复生成时逐字节相同。

本报告的验收范围是 B1 公开接口中的源条目。历史浏览器过程、新 `world` 规则、原稿缺项及正式入口审批各有独立验收依据。

## P1 新 world 能力预检

复用 B1 的原表、摘要校验和节点枚举。预检从 `story-drafts` 读取固定的 106 个旧包，在 81 个单同意且带排除条件的包上生成 `preflight.json` 和 `review.md`。直接按原表行查找可复核原包、JSON Pointer、现有材料及出处、条件、回执接收人与待确认字段。

```sh
p1_root=$(mktemp -d "${TMPDIR%/}/summoning-p1.XXXXXX")
trap 'rm -rf -- "$p1_root"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts "$p1_root/story-drafts"
node tools/bulk-preflight/cli.mjs docs/story-migration/ledger.json docs/节点大纲.md \
  "$p1_root/story-drafts" "$p1_root/report"
LEGACY_BATCH_STORY_DRAFTS="$p1_root/story-drafts" node --test test/bulk-preflight.test.mjs
```

`bulk-preflight-design.json` 固定 Astra P1 的逐行分流、五个自然表达行的材料指针和能力基线 `c0984b8`。五行可用设计中的现场核对表达，其中四行标作 P2，潮流 R09 的核对与说明后果各保留一项。待核 52 行按首个待证后果分为权益或交接 20、到场或撤离 15、公示问责或执行结果 17，另有 24 行暂缓。机器单独核对 299 个地点、386 条边、911 个动作、81 个同意键、849 个热点、749 组短拍、587 张卡、350 条连线，以及 80 条显式拒绝排除和王道 R11 的恢复例外。其它 25 个候选、7 个既有参照、17 个强制待定及集团行均列在预检范围外。

报告将旧动作的记录、拟用消费者和待核的语义条款并列。一般事实前置保留原条件，实际出示材料只在显式绑定处列出。权益交割、在场到岗、公示执行及本人同意需要各自的消费者依据。未知字段、丢失条件、错配、未绑定的效果和故事赋权均会阻断，诊断带原表行及指针。Astra 的 B1 定向实测挂接其固定设计报告。历史路序需要定向复跑时明确标记。若保留了 B1 的固定 `witnesses.jsonl`，可作为最后一个参数传入，以摘要校验后挂接按行的命令轨迹。

此命令生成审查清单及摘要，world 包、world 通过及正式接入计数均为零。复核时可比较两次输出的 SHA-256，或运行专项测试验证同形异义、拒绝冷续后恢复、删条件阻断及故事无权发放结果。

## 七个运行参照与十七个待定行

使用 Node 24 运行下列命令。

```sh
gap_tmp=$(mktemp -d "${TMPDIR%/}/summoning-gap.XXXXXX")
trap 'rm -rf -- "$gap_tmp"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts "$gap_tmp/story-drafts"
export GAP_STORY_DRAFTS="$gap_tmp/story-drafts"
export GAP_WORLD_TREE=/Volumes/Expand/Project/SummoningProhibited-system-explore-1210
export GAP_ROOM_TREE=/Volumes/Expand/Project/SummoningProhibited-fixed-consumer-1210
node tools/gap-acceptance/cli.mjs "$GAP_STORY_DRAFTS" "$GAP_WORLD_TREE" "$GAP_ROOM_TREE" > "$gap_tmp/report.json"
node --test test/gap-acceptance.test.mjs
```

运行参照以 `c50b673` 的登记入口执行。每行记录 profile、配置、公开命令、冷读校验以及序列化存档和视图的 SHA-256。三个隔离包在内存中以 `8ea8dccc` 的原生产器重建，摘要核对后交给 `e6e1a54` 固定消费者与该 world 运行快照。模块从 Git 对象读取，两个外树只用作模块及其绑定输入的路径。报告分列 7 个旧入口、3 个生产及消费对照、4 个待转换参照。

征战 R08 核对 23 条既有命令及直行进入 `G01`。改革两行共用 8 步，分别核实公开复验与停机复核权、离线回路与不留去向的归档叙述，并验证交叉读档失败。旧视图提供叙述和证据，工约修订、停机权限及禁记去向的系统裁决仍待独立验证。欲望 R04 两条旧路线分别取得有效回执，冷读后现场送还。直接序列化旧包得到 `invalid-pack`，报告列出丢失回调的源指针。迷途 R04 实跑抽数 1 的试玩入口，固定四案与绣带只核对第四关登记。

十七行校验原表七个剧情字段、行 SHA-256、候选索引和候选稿文件 SHA-256，确认无执行包绑定，并由同一个生产选择检查逐行拒绝。以 `c8d3250` 的已有房间测试实际重跑王道 R06、绝望 R13，两行共用一个场景，控制前后和冷续后共拒绝八次。真实强制结案为 0。106 个旧候选仅做来源摘要核验，本轮不重跑其路线。

## 106 个旧包的浏览器隔离目录

用 Node 24 生成独立目录。服务仅绑定 `127.0.0.1`。保持同一个端口，以便后续续读此 origin 下的隔离档案。

```sh
browser_tmp=$(mktemp -d "${TMPDIR%/}/summoning-legacy-browser.XXXXXX")
trap 'rm -rf -- "$browser_tmp"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts "$browser_tmp/story-drafts"
node tools/isolated-legacy/build.mjs docs/story-migration/ledger.json docs/节点大纲.md \
  "$browser_tmp/story-drafts" "$browser_tmp/legacy-site"
node tools/isolated-legacy/serve.mjs "$browser_tmp/legacy-site"
```

入口为 `http://127.0.0.1:42871/legacy/`，也可书签至 `/legacy/?row=pursuit.r08`。目录副本含 106 个逐字节原包、固定 manifest、来源索引和简目录。选择原表行、查看摘要以及回顾都不写档。主动开始或继续后校验固定目录与索引，只请求当前行的原包，再由 B1 的同一份核心代码核验原字节、绑定位和重放。Node 适配使用 `node:crypto`，浏览器适配使用 Web Crypto。现场画布复用已有场景与热点渲染，命令和确认提示沿用公开视图。每个存档槽按目录、原表行和完整绑定区分，提交时在独立槽锁内重验旧字节并写盘成功后发布视图。

另在独立 Chromium 档案复验。将最后一个参数设为本机 `playwright-core` 模块的绝对路径。脚本从临时端口提供同一构建，退出时清理自己的浏览器档案。

```sh
node test/isolated-legacy-browser.mjs "$browser_tmp/legacy-site" "$browser_tmp/story-drafts" \
  /Volumes/Expand/Project/AtlierSekaijuu/node_modules/playwright-core/index.mjs > "$browser_tmp/browser-report.json"
```

报告分别列出可选、实际进入、刷新冷续及完整结案线路数。每行只重建并提交一条旧 CLI 见证的首条命令。追杀 R08、王道 R10 与征战 R07 候选原包另走画布热点的完整线路。既有 B1 `b086b9a` 的 515 条 CLI 轨迹保留为旧契约证据，本目录对已审 `world` 19/130 的增量为 0。

本地 Chromium 156.0.8078.4 实测可选、进入、提交首条命令后冷续均为 106/106，选案前原包请求 0 次。三个代表案实走五条画布热点结案线路。

| 行 | 现场送还结果（行动时／分） |
| --- | --- |
| 追杀 R08 | 9／104。同意前后及结案冷读，取消送还和回顾对白均保持原档 |
| 王道 R10 | 12／98、10／82。两条本人同意各自归档 |
| 征战 R07 候选 | 15／92、8／86。私下自决线加验教官和接应人移至 `site0`、拾取并实际使用回执原件 |

坏包摘要、缺包、坏索引、跨行档案、未知 reader、旧标签页及写盘失败均保留原档。manifest、来源索引和简目录两次生成逐字节一致。隔离浏览器报告 SHA-256 为 `590b44aedb50c24058fc1936c18b0e8e5ccf953aa85d97c5b07172538b07724d`。

有档槽确认重开时，在同一把槽锁内先按当前行核对绑定，再由固定消费者冷读原档。冷读通过后才创建新调查，写入前再次核对槽内原始字节。空槽可直接开始。

在上述浏览器测试命令末尾追加 `--save-protection`（置于输出重定向前）可只测 `lost.r05` 的存档保护。专项包括两项单独的信封绑定篡改、重放状态损坏、原包字节损坏、两页间过期确认，以及空槽开档和有效档确认重开。
