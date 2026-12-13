# 现场整轮试点

本机候选仅在构建时指定 `--field-round` 才登记两关。该开关包含现场单案和隔离调查入口。只给 `--field-interactions` 仍为原单案试点。默认菜单、正式随机池和数据稿不变。

## 复建和操作

`DATA` 与 `REF` 沿用 [现场交互生产试点](topic-interactions.md) 的候选数据及固定快照，`OUT` 为新的空缺路径。用临时浏览器资料打开本机测试服。

```sh
node tools/unified/build.mjs "$OUT" "$DATA" "$REF" --field-round
node tools/unified/serve.mjs "$OUT" 42871
```

从 `http://127.0.0.1:42871/` 选“现场整轮试点”，或直达 `/?trial=field-round`。选择“开始新一轮”。完成首案后可读报告，选择“前往下一关”再确认进入。不确认时刷新仍在关间。调查失败直接进入待确认结算。结算后确认返回房间，沿用原规则按已完成的报告结算一次。

## 契约和边界

- 构建器在既有 R10、R12 绑定旁登记原表行标识、等权和试点普通类别。分类仅用于本次去重验证。试点用原 `script-pool` 预定两个不同的普通剧本，两关均无混沌概率。没有改抽取器，也没有引入主动道具事务、剧情替换或正式池分类。
- `runtime-entries.mjs` 限定本机入口。`run-session.mjs` 通过原目录读取并验证相同案包。`run-field-case.mjs` 让 `createSystemExploration` 处理调查、交互、旗标、结算和反馈。原案包分别保持 unified-6 与 unified-1。调度器只接收已完成的结案结果，不推算新的时间或分数。
- 使用原房间命令、存档回放和关间状态。整轮版本绑定配置与全部固定绑定。浏览器试点槽为 `summoning-prohibited:field-round:1`，与原单案、隔离槽、正式房间和五关试玩隔离。每关保留独立的子案修订号，外层命令和回顾使用整轮修订号。重载检查整轮历史，当前案回顾仅取本轮本关。
- 两份世界包没有声明可转入旧背包的跨关物品及健康状态，也没有跨关剧情事件。试点不提供旧补给、携带或兑换。登记含跨关装备或事件时拒绝启动。R12 的共鸣石由本案配备。进入下一关保留调度计划、已完成报告及原房间进度，重新生成本关物品、证据、锁定、身份、旗标、同意与计时。未声明哪些局内事实应跨关保留，未作推定。

## 验证

```sh
PREVIOUS_ROOM_TREE="$PARENT_TREE" node tools/unified/verify-field-round.mjs "$OUT" "$PLAYWRIGHT_MODULE" "$CHROME"
PREVIOUS_UNIFIED_BUILD="$PARENT_BUILD" node tools/unified/verify-topic-interactions.mjs "$OUT" "$PLAYWRIGHT_MODULE" "$CHROME"
node tools/unified/verify.mjs "$OUT" "$REPORT"
```

父版为 640f2b2c57c4597813c4c3f445044ad254791f0b。`PARENT_TREE` 为其源码快照，`PARENT_BUILD` 为其单案试点构建。省略浏览器参数只运行 Node 部分。专项将真实画布的每步子状态与相同种子、相同绑定的隔离消费者比对。另在内存换包标识、配置标识、权重、类别和登记顺序，验证同一调度及读档边界。正式整轮仍需独立验证跨关物品协议与主动使用的道具事务。
