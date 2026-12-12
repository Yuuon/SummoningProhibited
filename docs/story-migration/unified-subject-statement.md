# 以下犯上 R12 · 本人公开声明

统一隔离目录新增 `uprising.r12` 一行，完整候选 75 行，独立局部参照 2 行。原表 [AY12:BE12](../节点大纲.md#L142)，固定输入 `uprising-r12-pack.json`（`v04-uprising-r12-s1`，`uprising-r12-s1`）。[生产映射](../../tools/story-migration/subject-statement-comparison.mjs)覆盖 11 个动作、6 条边、9 个调查短拍及一个自愿方案。

## 准备、发表与同意

- 播出方 `site2/point-site2-3` 的 `/actions/4` 核实渠道独立性。凭这次 `wire` 实查即可办 `/actions/6` 接通频道，产生 `public-disclosure-prepared` 和 `connect`。此时可以尚未认人，尚未核实退出承诺。
- 承诺 `promise` 来自 `site1/point-site1-3` 的 `/actions/5`。在 `site2/subject` 核身、开谈后，`/actions/7` 才由本人发表。记录绑定这次开谈、接通和承诺实查修订，写入 `material-disclosed` 和 `public`。原包的 `/evidence/4–5` 和对应短拍分别说明接通与声明完成。没有新增声明全文、实体设备、人物或传播模拟。
- `subject-statement` 使用 `unified-15`。本人另行同意后，`disclosureRevision` 和 `disclosureBasisRevision` 均指向发表修订。现场手动送还前复核该记录，送还耗时 0。

## 复验预期

种子 7。旧包走 `legacy-v03/1`，新包从统一隔离目录进入 `/unified/?row=uprising.r12`。表中除最后一列外均为修订号。Chrome 分别在接通、核身、开谈、发表、同意和归档后关页续读。

| 顺序 | 接通 | 核身 | 开谈 | 承诺 | 发表 | 同意 | 归档 | 耗时 / 分数 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 正轨 | 7 | 8 | 9 | 4 | 10 | 11 | 12 | 11 / 100 |
| 先接通，开谈后补查承诺 | 3 | 9 | 10 | 12 | 14 | 15 | 16 | 15 / 92 |
| 先开谈，再接通和回查 | 8 | 5 | 6 | 10 | 12 | 13 | 14 | 13 / 96 |

[定向验收](../../tools/unified/verify-subject-statement.mjs)检查缺件、错点、错主体、同源替代、篡改修订与重复提交。开谈后、声明前选错渠道可遭拒，已接通的准备记录保留，不能再发表或送还。发表完成后拒绝项关闭。合法移动到 30 时可再执行 1 时操作，31 时才接通、发表或同意均耗尽，不能补发记录。31 时已有同意仍可手动送还。

反例保留在独立测试绑定中。旧材料公开映射将第 3 步误当作公开，并把第 14 步记作后续核查。它和普通调查对照都能得到 92 分，两者都不能作为新绑定读入。原 74＋2 逐项比对包、来源映射、绑定与槽键。凯旋 R11、邪教 R12、异类 R12、堕落 R12 和追杀 R04 各用 5 个父版存档节点复核续读。Chrome 另验既有听证、材料公开和欲望 R04 的结算画布。

## 固定 SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `cb74a6626bdc6e7c5cb842dae9fbc85d0b3b38aa43ef125059fde34c8e7ba1de` |
| 新隔离包 | `1f4f2eb35aef9fca7501fa72d5ca8501fd5ec4e6eccc4881760a5ac3eac80060` |
| 来源映射 | `7902c6edcb418615b93de2787b847a4c8e1cec505236904e0cc31448bb304a82` |
| 组合绑定 | `3bf58331515288e62c875b578606f5c04dfbc51af0299754f532861b18743195` |
| 完整清单 | `c8797a2165b0818b6ad7ec0d1b6d66c094a1e50c855a2b53cbdac22921a44726` |
| 运行时 | `5dbd1426742575a4aca6d78983482db8c545cb315a92e2dbf758823b5c73dbc3` |

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留正轨、先接通、先开谈三种顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/subject-statement.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive e87f2b9caecad668828e820c4ff92962faf56ffc dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify.mjs "$qa/new" "$qa/selected.json" uprising.r12
node tools/unified/verify-subject-statement.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" uprising.r12 desire.r04 triumph.r11 cult.r12
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
