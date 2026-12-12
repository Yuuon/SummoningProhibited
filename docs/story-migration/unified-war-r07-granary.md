# 征战 R07 粮仓改稿的统一隔离验收

基线为 `e90f662af260aa0d0edc6f0cc6d867a60261fe93`。统一隔离目录由 51 条完整案增至 52 条，独立局部参照仍为 2 条。新增案键 `war-r07-granary-choice`，使用 `system-exploration/unified-4`，可由本机 `/unified/?row=war.r07` 进入。

本案从固定旧源 `c50b6732462859b19f5c7b1242f884dbd458be6c` 的 `dist/v03-stage2.json#/profiles/indecisive` 生成。该源文件 SHA-256 为 `2c89d87327d76756b8f1756c891e173c2fee7fbbc85d05d85158440cfa4f026f`。来源映射逐项对应 K7:Q7、Z06B 和 T08，保留两份原顾虑的陈述性质、主门登记和货道等候成本，以及医官说明、双人退场与各自的本人回执。原件和四项事实照片沿用已有交互。两项传闻照片保留在旧入口，来源映射已标出。训练场候选仅用于历史档的独立复验。

隔离包 SHA-256 为 `298d9846dcef6a1c33c13f87f6d09f313ace5b60fe1c468eba468caa6dfa0a6a`，来源映射 SHA-256 为 `160841961a336bee105439a5aa2a4c6e65aea8886b23bbd46eaa9916c55a4b17`，bundle SHA-256 为 `f839a9f246c8ca82e3597c59727e64be85f4045e4d7881a884fcc40827307663`。两次隔离构建逐字节一致。

## 路线、回执和末时

普通同意实际扣 2 时，自决同意实际扣 1 时。两份回执分别引用同局医官说明和双人迁移的修订。请两人退场须先核身并听齐双方顾虑，成功时一次更新教官、接应人到粮仓门外，地图未新增可走目的地。准备动作各 1 时。完成两项准备仍可在两线间选择，最后由玩家主动执行 0 时送还。

| 路线 | 旧、新普通时数／分 | 旧、新自决时数／分 |
| --- | --- | --- |
| 主门 | 13／70 | 20／76 |
| 货道 | 16／64 | 19／78 |
| 主门核身后两项准备都做 | 22／52 | 21／74 |

Chromium 实际走完主门普通和货道自决。在准备动作、本人同意和归档后关页续读，确认回执分别引用修订 11 和 17。取消送还后保留同一回执，再手动送还。结算只公开结果和行动时数。Node 按固定校准路线复跑全部四条基础线与两种准备先后各选普通、自决的四个组合，并在旧粮仓入口和固定 stage-two reader 对照。

Node 拦截未核身、缺一方顾虑、只退一人、普通调查发出同名事实、错送还目标与改写回执修订。原件加信使核封也无法代替两人退场。时限为 36。普通确认从 33 时、自决从 34 时开始，均可在 35 时取得回执并用 0 时送还。各晚一时的动作在 36 时失败，未产生回执。两项测试均以真实路线移动调节时钟。

旧 51 条完整案和两项局部参照的固定绑定、案包、来源映射和档槽键逐项一致。复验了原 `unified-1/2/3` 的活动档和两项局部参照早期档。训练场历史组合用原 `system-exploration/1` 固定读者冷读，粮仓旧路线按各自旧读取契约冷读。新入口拒绝跨绑定。

## 复跑

`STORY_DRAFTS` 指向只读的 `story-drafts`，`CANDIDATE_DATA` 指向其 `candidate-data`。仅最后的历史复验读取训练场候选。使用本机 Node，并为 `PLAYWRIGHT_MODULE`、`CHROME` 指定绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/war-choice.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy" "$qa_root/training"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive e90f662af260aa0d0edc6f0cc6d867a60261fe93 dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"
git archive 578ba51cffe8a86df432d95c3ce8bd2fdd76ec5a dist tools docs test |
  tar -xf - -C "$qa_root/training"
mkdir -p "$qa_root/training/tools/fixed-case"
cp "$qa_root/legacy/tools/fixed-case/consumer.mjs" "$qa_root/training/tools/fixed-case/"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-51" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-52" "$CANDIDATE_DATA" "$qa_root/reference"
node "$qa_root/training/tools/story-migration/war-r07-combination.mjs" "$STORY_DRAFTS" "$qa_root/training-build"
node tools/unified/verify-expedition-choice.mjs "$qa_root/build-52" "$qa_root/build-51" "$qa_root/reference" \
  "$qa_root/legacy" "$qa_root/training" "$qa_root/training-build"
node tools/unified/verify.mjs "$qa_root/build-52" "$qa_root/node.json" war.r07
node tools/unified/verify-browser.mjs "$qa_root/build-52" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```
