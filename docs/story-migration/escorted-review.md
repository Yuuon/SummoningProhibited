# 绝望 R08《两头暗记》隔离验收

原表 `AI8:AO8`，大纲第 104 行。固定旧包 `despair-r08-pack.json` 的 SHA-256 为 `05c5df54ec8f0efa35538ffb61ac1afda964319e66133080865402d9c7f8f6dc`。原候选稿 `despair-r7-8-9-draft.md` 的「第 8 行」一节只作交叉核对。原审批状态不变。

候选包 SHA-256 为 `0c799eee6ee6fd500215ab10150ead38351672c3043ec914dd8d8376e828dd02`，含来源映射的 `bundleSha256` 为 `4ee3b6f0eb7fb176b8e4e91124995ca4bf2b3b9d293a6fee6ea83773b692de50`。

## 执行依据

- `unified-27` 只用于声明了同行核验的新包。邀请回指 `/actions/6`、`/hotspots/site0/2`、`/evidence/3` 和 `/actions/7/requires/0`。原回程者沿原六条边与玩家同地出发，移动不额外收费。核验或拒绝后停止同行。
- 主轨修订 2 邀请，3、5 同行，4 取拓片，6 在入口核验。此时官图拒绝已关闭。8、9 才认人开谈，10 办理撤离，11 本人同意，12 玩家主动送还。核验、撤离、同意及归档均须冷读一致。
- `view().groupEvacuation` 从有效的 `localHandoffState.complete` 和核验历史推导，记录办理与核验修订。没有有效办理时返回 `null`。未增加人群名单、人数、目的地、物品或强制处置。
- `unified-19` 的无同行对照同样能得 100 分，却没有同行记录。另在内存删掉 `go-1-2` 的同行规则，地图边保留。玩家带着两份线索到达入口，回程者仍在彼岸，核验应可见而禁用。直接提交核验、撤离、同意或送还均不得写档。

## 定向复跑

使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 指向本机模块和可执行文件。固定 Git 参照只在临时目录展开。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/escorted-review.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 55639a7db9c9d5513fb8be652809b2d852050750 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-escorted-review.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" despair.r08 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```

种子 7。固定旧新消费者逐步对照，Chrome 从隔离目录开局，关键节点关页续读。主轨、先取拓片、先开谈再核验并回访、六条边同行的时间与分数依次为 11／100、13／96、14／94、17／88。两条官图拒绝分别在 7、10 时发生，往返不恢复。31 时提交邀请、同行移动、核验、撤离、拒绝或同意，均只产生耗尽结果。30 时发起确认，31 时手动送还得 60 分。欲望 R04 只用于 D3 真实结算基准检查。

另可从 `/unified/?row=despair.r08` 复跑补请。按源动作走 `3 → 5 → 4 → 1 → 2`，跨地点用原直达边。在入口检查禁用提示，回渡口办 `6`，回入口关页续读，走 `7 → 8`。往返彼岸再走 `10 → 11`。应保留修订 11 的核验和 12 的撤离记录，16 结案，15 时 92 分。
