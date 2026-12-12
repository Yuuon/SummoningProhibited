# 欲望 R10「登记区之外」B · 试转后的本人同意与手动送还

本地隔离入口 `/unified/?row=desire.r10`，整案 `desire-r10-comparison` 使用 `system-exploration / unified-39`。候选目录从 106 增至 **107 条完整线**，局部参照仍为 **2**。[A 技术入口](site-trial.md) 沿用 `unified-38` 及其独立槽，只能试转。本案沿用[原表第 174 行](../节点大纲.md#L174)「剧情节点」`BO10:BU10` 和 `desire-r10-pack.json` 的自愿路线。原包没有可执行的拒绝后强制处置，本次未增设。

## 原序与授权

种子 7，原序核身修订 5、开谈修订 6。前三项环境手续也可全部先于身份调查。

| 原动作 | 修订 | 核验结果 |
|---|---:|---|
| /4、/5、/6 | 8、9、11 | 在 site1 同一热点分两次撤追踪、实测范围，再在 site2 核实中立地点。每步引用上一笔记录 |
| /7 do-trial | 12 | 本人在 site2 试转并停下，共耗 1 时，仍在现场，尚未同意 |
| /9 agree | 13 | 本人独立同意。事件与回执均绑定试转修订、固定包和来源摘要、本人、地点、原动作及五次前序修订 |
| /10 send | 14 | 重验试转、前序记录和同意，玩家向同一本人才可手动送还，耗时 0 |

## 定向实测

固定旧消费者、整案 Node 和 Chrome 的四条路线一致。按原序、环境先于核身、环境先于两项身份调查、试转后回访，分别为 **13 时 96 分、11 时 100 分、14 时 94 分、13 时 96 分**。路线见 [routes.mjs](../../tools/unified/routes.mjs) 的 `primaryRoutes`、`alternateRoutes` 和 `siteReturnPaths`。

- Chrome 关页续读环境手续、试转、同意和归档。同意后取消送还，写入 0 次，原档字节不变，再确认才归档。D3 实画布显示最终评价、实际耗时、预算和余额，改变内部基准后画面不变。页面和无障碍标签无基准或内部回执字段。
- 开谈后立即拒绝为 7 时，核实地点后拒绝为 10 时。已有记录保留，拒绝后往返不能试转、同意或送还。试转后拒绝关闭。
- 只走原地图补时。31 时分别开始 /4 至 /9，32 时均耗尽，无当步成功记录。29 时开始试转，31 时同意后手动送还得 60 分。30 时开始则保留试转，同意耗尽。
- Chrome 普通调查对照同得 96 分，替换修订 8、9、11、12 均拒读。Node 另验错来源、同步修改事件与回执、跨用 A 记录以及迷途 R06 同修订的试验和同意，在提交或冷读时拦截。
- 两次开启技术样本的构建逐文件相同，默认构建与之共用完整目录和模块指纹。与直接父逐项比较原 106＋2 和三份技术样本的包、来源映射、绑定与槽键。另复跑 A 浏览器入口及迷途 R06、R09、R05 等旧档冷续。

## 固定 SHA-256

| 对象 | 摘要 |
|---|---|
| 旧包 | `70e2339dc1127edf462859dc090ca80b7961031f69f9bc30047678975756c612` |
| 整案包 | `59e71b106f389964c169940a3612d95053c9a411bd1e8b61f3654d1ba7c2b5f1` |
| 来源映射 | `a08ad730dae3d0a211f2a9e42c89c8c99d6fa707357c2d00cd5b4e0ea3fb04a7` |
| bundle | `d9fd0418685dfa4263e7121958a18f53599059e93a63f5d7ce08208f4d8c1362` |
| 完整目录 manifest | `56f19307acd1fc2e48850857831c06c193e6e8b4bcf3fb0fec0764c98b34cfb8` |
| 运行时 | `f8af683866cd65569da3d45c2b4e403012ac4d5f79fd45aadb8eac9f00d9e3d4` |
| 原序归档 | `fa57bc35a48baf7ff75a908eac7a7ffe1e0602510578f5dc7d73ca5596ce5d71` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向固定旧包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别指向本机 Playwright 模块和 Chrome 可执行文件。D3 结果见临时报告中的 `completed[0].settlement`。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/site-return.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 45e7dd22df3ba6f18e2eeefc67a0e75b095341c7 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" --protection-witness --pledge-witness --site-trial-witness
node tools/unified/build.mjs "$qa/normal" "$CANDIDATE_DATA" "$qa/reference"
for build in new repeat; do
  node tools/unified/build.mjs "$qa/$build" "$CANDIDATE_DATA" "$qa/reference" --protection-witness --pledge-witness --site-trial-witness
done
diff -rq "$qa/new" "$qa/repeat"
cmp "$qa/normal/unified/manifest.json" "$qa/new/unified/manifest.json"
cmp "$qa/normal/unified/fingerprints.json" "$qa/new/unified/fingerprints.json"
node tools/unified/verify-site-trial.mjs "$qa/new" "$qa/normal" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
node tools/unified/verify.mjs "$qa/normal" "$qa/node.json" desire.r10
node tools/unified/verify-browser.mjs "$qa/normal" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/browser.json" "$CANDIDATE_DATA"
)
```
