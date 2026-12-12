# 叫停后的独立办理

隔离基线 `6959ee2167df8838ea0740fc3a3442acc5c8c6ab` 保留 79 条完整案与 2 条局部参照。新增包采用 `unified-18`，从[固定映射](../../tools/story-migration/staged-prevention-comparison.mjs)生成。每案 11 项动作、9 个短拍、6 条边，种子 7。

## 潮流 R04

[原表 CU4:DA4](../节点大纲.md#L228)。在 `site2/subject` 核明本人并开谈，按原顺序出示隐患与巡防凭据。源动作 6 的叫停记录引用两次实查和本人核身、开谈的修订。凭据来自 `site2/point-site2-3`，须返回该热点另执行源动作 7 办理接管。接管仅引用该次叫停，允许离开再回访。

| 路线 | 叫停 | 接管 | 本人同意 | 手动归档 | 耗时 | 分数 |
|---|---:|---:|---:|---:|---:|---:|
| 原顺序 | 9 | 10 | 11 | 12 | 11 | 100 |
| 开谈后补材料 | 11 | 12 | 13 | 14 | 13 | 96 |
| 凭据在先，叫停后回访 | 11 | 14 | 15 | 16 | 15 | 92 |

叫停后仍可选原拒绝。正轨改在修订 10 拒绝时，保留第 9 次叫停，接管、同意与送还均不可用。接管耗尽最后 1 时也保留叫停，不写接管。手续完成才关闭原拒绝。本人同意回执引用叫停和接管两次修订，手动送还重验。

## 以下犯上 R11

[原表 AY11:BE11](../节点大纲.md#L141)。源动作 6 直接在 `site1/point-site1-3` 叫停，不要求先核身、开谈或取材料。源动作 7 在 `site2/point-site2-3` 由原独立见证人公开。公开记录按原顺序引用原档实查、该见证人的保护凭证实查及叫停事件，保留三项修订。身份保护只采用原结果，无额外核查步骤。原本人仍须认明、开谈、另行同意，最后由玩家送还。

| 路线 | 叫停 | 公开 | 本人同意 | 手动归档 | 耗时 | 分数 |
|---|---:|---:|---:|---:|---:|---:|
| 原顺序 | 5 | 8 | 11 | 12 | 11 | 100 |
| 先叫停，开谈后公开 | 2 | 11 | 12 | 13 | 12 | 98 |
| 先公开再收集身份证据 | 3 | 6 | 16 | 17 | 16 | 90 |

第二条路线在修订 10 已有全部依据，此时选原拒绝仍可中断。冷读保留此前叫停，公开、同意与送还均被拒。末时耗尽也不写公开结果。

## 验收范围

本地目录为 81 条完整候选、2 条独立局部参照。普通调查对照可达同分，缺实际事件不能在新绑定中授权。专项逐步核对旧轨和新轨的公开提交、原档字节冷读、案卷与现场视图。基线全量比对包、来源映射、绑定与槽键，选原互校制止、热点交接、现场见证、材料公开及本人声明档冷读续走。Chrome 通过本地 `/unified/` 选择新行，关闭页面后继续，核对拒绝、取消、末时和 D3 画布。构建、浏览器配置和报告仅在临时目录。

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留正轨、换序及回访。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/prevention.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 6959ee2167df8838ea0740fc3a3442acc5c8c6ab dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify.mjs "$qa/new" "$qa/selected.json" trend.r04 uprising.r11
node tools/unified/verify-staged-prevention.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" trend.r04 uprising.r11 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
