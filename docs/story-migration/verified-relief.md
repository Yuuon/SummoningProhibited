# 调派、现场核验及履行

仅供统一隔离目录独审。直接基线 `bbdd3e31de1ddec768931c8c26fff9a7cca62f69` 的 93 条完整线与 2 条局部参照保持原绑定和档槽。新包使用 `unified-25`，原调派包仍按旧规则读取。

## 异类 R06

固定原表 S6:Y6，旧包 SHA-256 `c322d709988d123f736d93d38bffc988f4d76288965395bbbc8edcbc69afd85c`。参见 [映射](../../tools/story-migration/verified-relief-comparison.mjs) 和产物来源图的 `reliefVerification`。

- 种子 7 主轨在修订 8 据两份实查记录完成比对，9 调派原见证人，11 到场核验。两处接触点绑定同一参与者。此时尚未解除效忠，书面见证据也不能替代本人到场。
- 原动作 14 的第二拍由到场见证人解除效忠，第三拍由勇者同意。一次原动作耗时 1，修订 14 同时写入履行记录和同意回执。修订 15 由玩家手动送还，14 时 94 分。
- 三次拒绝后恢复、认人后开谈前三拒再恢复均为 18 时 86 分。核验后回访为 16 时 90 分。普通调查对照同分，缺少真实核验及履行记录。

## 改革 R06

固定原表 AQ6:AW6，旧包 SHA-256 `d5281d91a80e41380c96a6135cae5043718767450407c6af61bc921fd2c1b409`。本切片接在异类 `297cb19ffc027189febd00f27e44cd205e972baa` 之后，两案共用核验与履行记录。

- 主轨修订 7 记录指定技师到场，9 取得有效检验结果，10 才由该技师现场复核并签承接函。修订 13 写入伊芙委任与本人同意，14 手动归档，13 时 96 分。
- 同一游戏热点的两种检验各自引用原输入及其实查修订。失败记录可以先取得，也可以后取得，不能代替或覆盖有效记录。两者均在档时，承接函仍引用合格的那一次。
- 先取得有效结果再调派为 16 时 90 分。四次拒绝后恢复、开谈前四次拒绝后恢复均为 19 时 84 分。合格后另测、核验后回访为 17 时 88 分。

## 定向复跑

从任务树根目录运行，使用 Node 24。设置 `CANDIDATE_DATA` 指向只读候选目录，`PLAYWRIGHT_MODULE`、`CHROME` 指向本机模块和浏览器可执行文件。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/relief.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive bbdd3e31de1ddec768931c8c26fff9a7cca62f69 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-relief.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" outsider.r06 reform.r06 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```

旧新两轨逐步重建消费者，比较档字节、公开视图及现场回顾。检查缺依据、调派与到场错序、跨版本、替换参与者、篡改履行修订、同名调查。用原地图往返到 33 时再办理，34 时仅耗尽。32 时同意、33 时手动归档为 56 分。浏览器从隔离目录点击，关页续读，先取消再确认送还，检查 D3 画布不泄露基准。另对基线的绝望 R04／R06、潮流及绝望 R07、改革 R12、堕落 R05 各取五个旧存档断点冷续。
