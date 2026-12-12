# 固定责任来源及办理记录

统一隔离目录以 `62b5ae41674c7b0221b6352dbd16bb0d26718f2f` 的 95 条完整线和 2 条局部参照为基线。新声明使用 `unified-26`。原始材料、原行动、办理热点、结果证据与调查短拍指针见每份来源图的 `accountability`。候选文案的审批状态不变。

## 异类 R11

原表 S11:Y11，旧包 SHA-256 `951a88850c9c63e16dbda0ac592ab689987eeae2774245ea99da108566541bd2`。

- 主轨修订 4、6 取得假调令证据及已有的问责附署。修订 7 在独立方公示，同一次办理撤销指挥权并使召唤命令失效。本人于 10 收到回执，11 同意，玩家在 12 送还。全程 11 时，100 分。
- 先取附署为 13 时 96 分。先开谈、公示后回访为 15 时 92 分。公示前和公示后交回执前，两种原拒绝均可选。选择后封住成功路线，保留已办记录。
- 缺任一原材料不能公示。仅有普通公示的旧版对照也能得 100 分，缺撤权状态，不能换绑重放。

## 定向复跑

从任务树根目录运行，使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE`、`CHROME` 指向本机模块和浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/accountability.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 62b5ae41674c7b0221b6352dbd16bb0d26718f2f dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-accountability.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" outsider.r11 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```

用种子 7 比较固定旧新消费者的路线。每次提交后重建消费者，比较档字节、现场回顾及视图。Chrome 从统一隔离目录进入，在关键步骤关页续玩，先取消再手动送还，检查 D3 实际结算画布。末时只走原地图边。另逐项比较原 95＋2 的绑定、包、来源图及档槽，对旧公示、解除、核验共八条代表线各选五个断点冷续。
