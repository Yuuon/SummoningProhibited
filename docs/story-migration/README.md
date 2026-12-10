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
