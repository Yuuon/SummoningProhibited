# 潮流 R05 合同结清与退出的统一隔离验收

直接父提交 `fdca0497a59c5d352881c00ccbcf47cfedb1617c`。统一隔离目录由 57 条完整线增至 58 条，独立局部参照仍为 2 条。入口为 `/unified/?row=trend.r05`，绑定 `system-exploration/unified-8`。

原表 `CU5:DA5`，该行 SHA-256 `57ed4a81d96285e7ec364c33e01985fdb6c5857309c4cbd8e419a3afc9238e83`。原包 `trend-r05-pack.json` 的 SHA-256 为 `41d717619a8fe27bf05628f54ca74387a042a53a27c0b4061ec7ec1f5d72a3e4`。原稿仅作只读来源对照。生产保留 13 个动作、6 条边和 11 个短拍，两份原最优协议按 ID 绑定各自办理。

## 现场记录与实跑

共用同一笔分成关系，初态为 `active`。交易在分账处 `site2/subject` 办理。定性结清只记录本人收妥及关系 `settled`，退出复用关系解除事件，记录 `released` 和未领取。回执限于本局关系、原动作、现场本人、材料修订及办理修订。

| 线路 | 实际办理依据与结果 | 本人同意／手动送还修订 | 旧、新耗时／分 |
| --- | --- | --- | --- |
| 结清 | 合同核查修订 2、可兑现核验修订 8，修订 9 执行 `obligation-settled` | `agree` 10／11 | 10／102 |
| 退出 | 合同核查修订 2、空头核算修订 3，修订 9 执行 `obligation-released` | `accept` 10／11 | 10／102 |

Chrome 实际跑完两条短线及候选 README 的两条原顺序。原顺序均为 13 时、96 分。办理前、办理后、本人同意后和归档均关页续读，取消送还后用原回执继续。画布中更改内部评分基准不影响结算输出。已核现钱后选择公开颁奖，在修订 9 冷读仍为 `active`，无办理回执。

固定旧 `legacy-v03/1` 与候选 Node 逐步对照。先开谈、因缺材料被拒后回查合同，仍可在 12 时得到 98 分。先核现钱再认人与开谈可得 11 时、100 分。办理后离场再返回同意，两路均为 12 时、98 分。实际选择公开颁奖的三种时点为 7、9、9 时，冷读和往返复查后均无法再办。

错误热点的同名合同、现钱核验或空头核算无法当依据。普通调查及按回执引用问询的对照可得同分，缺实际关系办理的档案改绑失败。错本人、错现场、错关系、重复办理、错协议和篡改办理或同意修订均拒绝。两项办理和两份同意均可从 30 时开始并在 31 时成功，从 31 时开始则在 32 时失败且不发本步回执。两份末时同意均可零时手动送还并得 60 分。

## 兼容与产物

原 57 个完整案及 2 个局部参照的包字节、来源映射、固定绑定和槽键逐项相同。欲望 R05 的原报价和合同转回、异类 R05 的原核拨、欲望 R06 的原解除、堕落 R12 的双最优及两个局部参照按旧绑定定向冷读。Chrome 另复验堕落两线和欲望 R04 安置线的 D3。本批只登记潮流 R05，正式目录增量为 0。

| 产物 | SHA-256 |
| --- | --- |
| 案包 | `8a5003e1dac4de6c723b45836e839540ea50b912f4505a0a1eb31170e103439a` |
| 来源映射 | `09767ed9d2140cbb11794a8a9c3dc9ff4c1024a01b374adbf182d141e94c48bf` |
| Bundle | `ec742b7e283965de815ac43eef4a51a716acdaa1e5855b2ef33e5a2cf511f663` |
| 统一清单 | `5c16e65b987e95ed3e063df5a907f92ec53cfcad0599b77bb4a860b17d40843f` |
| 运行时清单 | `0012f7cfdff4e7e0ab6059c919c73d661b49bf9787d389f64ac3a2acba5b71f8` |

两份隔离构建逐字节一致。Chrome 实际请求的 `dist/world-obligations.mjs` SHA-256 为 `471dd68e026935bcab7b19e0bc783beaf77acd4cd15822d50b822af916b03c12`。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向只读候选目录，为 `PLAYWRIGHT_MODULE` 和 `CHROME` 指定绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/trend-r05.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive fdca0497a59c5d352881c00ccbcf47cfedb1617c dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-57" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-58" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-trend-r05.mjs "$qa_root/build-58" "$qa_root/build-57" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-58" "$qa_root/node.json" trend.r05 desire.r05 outsider.r05 desire.r06 fall.r12 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-58" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
