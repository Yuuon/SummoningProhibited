# 凯旋 R04《城下医馆后院》隔离验收

原表 `AA4:AG4`，大纲第 83 行。原包 `triumph-r04-pack.json` 版本 `v04-triumph-r04-s1`，SHA-256 为 `825ea97502a074aa40cb2452ca0543740251e992681cd2fa4359f4a928bc9994`。

`unified-28` 仅用于关联前签的两级签认。候选包 SHA-256 为 `c224239acc2b080b634e4640380c32db9ae9f7c4f6ff9acc9012b4c516412885`，连同来源映射的 `bundleSha256` 为 `14a6789d912e3a615194e5b1460ad93dc54096d70bc7d1a4b2ee9a8f704012ec`。

## 主轨见证

| 原动作 | 主轨修订 | 可重放结果 |
|---|---:|---|
| `/actions/2`、`/actions/4` | 2、5 | 医馆欠药清单和清册署分配簿各自实查 |
| `/actions/5` | 7 | 抚恤署遗属代表 `hs_bereaved_rep` 凭修订 5 签收，保留 `priorSignatureReceipt` |
| `/actions/7` | 9 | 医正 `hs_clinic_receiver` 在医馆凭修订 2、5、7 点收、锁定份额、独立落印，保留 `undertakingReceipt` |
| `/actions/8`、`/actions/9` | 10、11 | 本人核身、开谈 |
| `/actions/12` | 12 | 本人核对清单、分配簿及两份回执后同意，记录两次签认修订 |
| `/actions/13` | 13 | 玩家手动送还，耗时 0。取消确认不写档 |

两张回执分别追溯到 `/evidence/5` 和 `/evidence/7`。点收、锁定与落印取自 `/investigation/investigationBeats/act_execute_clinic_handover/1`，在同一原动作内完成。无新增背包物品、金额、办理人或收费步骤。

## 验收边界

- 原正序及先签后查欠药清单均为 12 时 92 分。认人后、开谈前两次拒绝再补办为 17 时 82 分。全部原动作 16 时 84 分，落印后回访 14 时 88 分。
- 原拒绝可恢复。缺材料时提交不写档。普通调查、仅前签、仅医正落印的固定内存对照均可得 92 分，均不能替代本案双回执。交换签认人、修订、变更来源绑定或伪造同名事实均应拒绝。
- 第 27 时分别提交前签、医正交割、两条拒绝、本人同意，均在 28 时耗尽，保留此前已生效记录。第 26 时同意后可在第 27 时手动送还，得 62 分。
- 原 98 完整及 2 局部逐项比对包、来源映射、绑定和槽键。六案旧档分段续读。欲望 R04 仅作 D3 结算画布的办理正例。

## 定向复跑

Node 24，种子 7。设置 `CANDIDATE_DATA` 指向原候选只读目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 指向本机模块及可执行文件。浏览器从统一隔离目录选案，分别在签认、拒绝、同意与归档后关页续读。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/linked-signatures.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive e2f6796960e8aae285375cf03a5257a2c383d43d dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-linked-signatures.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" triumph.r04 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
