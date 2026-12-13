# 现场交互生产试点

本机候选开关为 `--field-interactions`。不加开关时，统一构建只提供原有入口。试点不改正式目录、随机池或整轮。

## 复建

`DATA` 指向冻结的 candidate-data 目录，`REF` 指向 c50b6732462859b19f5c7b1242f884dbd458be6c 的项目快照，`OUT` 是不存在的新目录。用临时浏览器资料和本机独立端口。

```sh
node tools/unified/build.mjs "$OUT" "$DATA" "$REF" --field-interactions
node tools/unified/serve.mjs "$OUT" 42871
```

在 `http://127.0.0.1:42871` 下，`/` 进入单案试点菜单，`/unified/` 仍是原有 108 案。两个入口分别按下表读取同一份试点案包。

| 原表行 | 单案画布 | 隔离调查 |
| --- | --- | --- |
| 王道 · 城下退路 | `/?case=royal-mandate-r10-comparison-field` | `/unified/interactions/?row=royal-mandate.r10` |
| 王道 · 巷市旅人 | `/?case=royal-mandate-r12-comparison-field` | `/unified/interactions/?row=royal-mandate.r12` |

## 生产和读取

1. 原有 royal-r10 和 four-regular 生产器产出各自的比较包及来源映射。`tools/unified/build-interactions.mjs` 只登记原表行和父包摘要。父包、来源映射或候选数据不匹配时终止构建。
2. `tools/story-migration/topic-interactions.mjs` 核对原动作、位置、对象、授予事实、成本和条件。对单一来源、永久记录、非身份凭证的调查项，把可证明的依赖从现场主题移到 `interactions.topics`，避免重复设门槛。每次成功调查仍由原动作取得事实，并同时写入局内旗标。源动作路径与每条迁移条件见 `unified/interactions/source-maps` 的 `interactions.origins` 和 `edges`。
3. R10 的 truth 和 fake 写入各自旗标，互相排除可见性。R12 的 front、truth、fake 分别解锁 truth、fake、abandon。未满足前置时沿用原来的材料提示。话题只约束对应的调查操作。移动、锁定、证据不足时尝试和补核仍由系统提供。
4. `unified/interactions/manifest.json` 固定试点绑定和单案目录摘要。`tools/unified/directory.mjs` 核对原目录和试点绑定。隔离页使用原固定消费者，单案由 `runtime-entries.mjs` 经 `catalogSession` 传入同一固定绑定。两者共用 `createSystemExploration` 及原读器版本。
5. 单案用 `summoning-prohibited:field-preview:1`，关闭旧档导入，设置另存。隔离槽按行与完整绑定区分。单案存储中的状态与隔离档信封不能直接互读。原 108 案仍在原槽冷续，试点不迁档。

## 保留的语义

旗标不能替代证据来源、道具实例、核验对象、开启交涉、拒绝、交易凭据、同意及送还。R10 的两种接受条件仍核对实际动作和取得记录的位置，拒绝仍能封闭原协议。R12 的共鸣石检验仍按道具及目标判定。重复、临时持有、附加授予和多来源记录未证明可以无损转换，试点拒绝编译这些形状。原剧情、成本、结算和行动顺序未改。当前仅迁移两份案包的五条依赖，未把旧生产器整体替换。

## 验证

```sh
node tools/unified/verify-topic-interactions.mjs "$OUT"
PREVIOUS_UNIFIED_BUILD="$PARENT" node tools/unified/verify-topic-interactions.mjs "$OUT" "$PLAYWRIGHT_MODULE" "$CHROME"
PREVIOUS_UNIFIED_BUILD="$BEFORE_IDENTITY_FIX" node tools/unified/verify-interactions.mjs "$OUT" "$PLAYWRIGHT_MODULE" "$CHROME"
```

`PARENT` 是 2ad92d510d252839e6b4c54da90f844c2a3ae0e9 的默认构建，用于回读首步、主路线和备选路线档。`BEFORE_IDENTITY_FIX` 是 64186136122ef4170785e77bd2ff689599231760 的默认构建，旧身份测试需要用它生成修复前的历史操作。浏览器参数分别为 Playwright 模块路径与 Chrome 可执行文件路径。

Node 对照只在内存把 R12 的 record-front 写入者从 front 改为 id-a，检查两个动作对 truth 可执行性的作用反转，并检查身份和同意没有随之产生。浏览器使用未改动的生产输出，实际操作画布及隔离页，按步骤对照存档、重载、确认及取消退出。
