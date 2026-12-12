# 邪教 R08、征战 R04 现场热点通行隔离验收

直接父提交 `af3b91f8cc1a9abf87581f7dbc35fb031d291c40`。统一目录从 67 行增至 69 行，独立局部参照仍为 2 行。两条新增正线使用 `system-exploration/unified-10`，仅供隔离复验，待原独审。正式池增量为 0。

| 入口与原表 | 原动作／短拍／地图边／协议 | 种子 7 的实际事件与修订 | 新旧归档 |
| --- | --- | --- | --- |
| `/unified/?row=cult.r08`，`BW8:CC8` | 12／10／6／1 | 10 本人核对 `[watch,sign]`，11 暗门通行引用 10，12 本人同意引用 11，13 主动送还 | 12 时、98 分 |
| `/unified/?row=war.r04`，`K4:Q4` | 11／9／6／1 | 5 实查换防，8 带离引用 5，9 塔外通行引用 8 和 5，10 本人同意引用 9，11 主动送还 | 10 时、102 分 |

两个最终动作均保留原 `inspect`，在 `site2` 认人前已有锁项。核对或带离后，阻碍仍为 `blocking`。只有原热点的 `passage-cleared` 将其改为 `passed`。同意与零时送还分别核验本次通行。怀表仅供核验，带离只改变本案现场状态。未增物品、地图、额外剧情或奖励。

## 定向结果

- Chrome 158 在独立临时档实跑旧 `/legacy/` 和新 `/unified/` 两条正线，关键动作、同意和归档均关页续读。新入口另跑邪教开谈后回查（15 时、92 分）、征战带离与通行后分别回访（14 时、94 分）。送还确认取消零写入。实绘结算和欲望 R04 对照均通过 D3，基准变化不影响结果画面。实际响应校验覆盖 58 个模块。
- 邪教缺巡逻记录不能取得暗记，任缺一份材料不能核对。开谈后 7 时、核对后 11 时都能触发拒绝，通行后窗口关闭。核对、通行后分别回访仍能结案（16 时、90 分）。
- 征战只读秘录仍可结案（11 时、100 分）。出示秘录在 8 时或 9 时可遭拒。即使持有秘录，带离后也无法再出示。Chrome 分别核验两案 11 时、9 时拒绝档。其余拒绝时点由 Node 对照。
- Node 用原 reader 和候选逐步冷读，核对档案字节、视图、现场回顾。两份普通调查对照能复现分数，但缺通行状态及回执引用。匹配身份后仍拒读。错目标、错来源、同名事实、伪造修订或同行者、重复办理均拒绝。合法移动到第 31 时后再办核对、带离、热点通行或同意，只保存耗尽失败。第 31 时已经同意可零时送还。
- 两次构建逐字节一致。旧 67+2 的包、来源映射、绑定及槽键逐条一致。仅定向续读追杀 R10、潮流 R10、王道 R09、征战 R09 的旧通行、同意与归档，并检查通行修订篡改。

## 固定摘要

| SHA-256 | 邪教 R08 | 征战 R04 |
| --- | --- | --- |
| 原包 | `0614c1f9467f46a5288b7602d410107633dc7fbf9abbc8bf1721682be0f09ad5` | `2cca9cc1416b2f65c2bd0a7d7ac1f93aa3074a95f0192b5cce6437b69956e4d9` |
| 隔离包 | `27a922986a7fadd9e72e3bd6531c7eb3340eb3658bcf145f721f86ca9e56db83` | `e799a0c0bed2ede50e67eb5e5ef0159bb7ccd06cde8fce038725426c73d31a70` |
| 来源映射 | `ae9503b85539fda07df865dd87c1e60adeb5381b7a6776a8fc452179da5f1407` | `44277db7509498370d049b37a89d06fe0829838af6619ca904421aac91e647b8` |
| 组合绑定 | `f9694b8b0a11eb16999647cf96ebdd513462f1c3c82b1162b42d0030d718736b` | `5cc74a756f8d2062d2aa1bc1f5af3d27b2fbbf05ab8d0fb5ebd3ed494350fb29` |

完整清单 `ac0e502cff6666d9865190292b932e6b2b350417e2becd49e516891acbc195fe`。运行时清单 `d134bc1935a095a413fe84501fe2ee0e991946939f87d6eff7670c9e4ebfed9a`。

## 复跑

使用 Node 24，`CANDIDATE_DATA` 指向只读 `candidate-data`，`CHROME`、`PLAYWRIGHT_MODULE` 取本机绝对路径。以下命令覆盖两版 Node 和新版 Chrome。旧版 Chrome 使用固定 `856df90058feb33eceac18013d6f4c0d341e4d79` 的 `tools/isolated-legacy/build.mjs` 和 `serve.mjs`，从旧目录按 [正线向量](../../tools/unified/routes.mjs) 操作，仅使用上述两行。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/scene-passage.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive af3b91f8cc1a9abf87581f7dbc35fb031d291c40 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/verify-scene-passage.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" cult.r08 war.r04 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
