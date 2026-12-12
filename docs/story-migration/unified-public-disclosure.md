# 异类 R12、邪教 R12、凯旋 R11 统一隔离验收

直接父提交为 `98ddd527f3a22716eef1cb85cc5348800a3736ec`。候选统一目录由 52 条完整线增至 55 条，另有 2 条独立局部参照。三案使用 `system-exploration/unified-5`，逐项记录 34 个原动作、18 条移动边和 28 个短拍。两次隔离构建的产物逐字节一致。

| 本机入口 | 原表坐标 | 固定旧源 SHA-256 | 隔离包 SHA-256 |
| --- | --- | --- | --- |
| `/unified/?row=outsider.r12` | `S12:Y12` | `022ee3fffc9dfebc9b3524d5fd59ef3bbebd289eb6c64717618ca632901a82af` | `c212aad541d0c11598ee07d30380fce548e8d4a4327c9e48643f1543cdfe3f6c` |
| `/unified/?row=cult.r12` | `BW12:CC12` | `27d870c5009f098334eb89f1d0748de3e9372a0f97430732b4b6018aab5bea4b` | `9c4f884fbefc70ade9cd366f531482657010db64f5c9c1b3b307ac5ec9e7d5e6` |
| `/unified/?row=triumph.r11` | `AA11:AG11` | `e07982a1769bcf16171e237622f3812888dafe6ba08b6c21e2f432d9cac7f409` | `af1b4c469dae051d5af77fac3afe83062cd00aff228bf7010c0e6d566f595be2` |

统一清单 SHA-256 为 `1c64727ec3d772e3604f7512b93ac672b354bb23b0076810846300cd2eeda043`，运行时清单 SHA-256 为 `25b5ab1671b2cc48d5bb48b781ee21e6dbe9f33aeb5b3f499ba4554a0890f877`。Chrome 响应中的公开模块 SHA-256 为 `f8984e0e32d2fb645018b559e885892309676cf0f5f980f72853486a7d7baa8e`，与 Node 消费同一构建。

## 实测

| 案例 | 正线事件与关联修订 | 拒绝窗口 |
| --- | --- | --- |
| 异类 R12 | 集结处 `site2/point-site2-3` 在修订 9 公开两份密约，引用 `first` 修订 2 和 `second` 修订 3。修订 10 在 `site2/subject` 记录本人选择，并引用修订 9。 | 开谈后可只揭一派。已公开、本人尚未选择时仍可提出空口止战。两档冷读后均关闭自愿送还。 |
| 邪教 R12 | 幸存者热点 `site1/point-site1-2` 在修订 6 公开，引用证词修订 4 和公开渠道修订 5。修订 8 在 `site2/point-site2-3` 核查出口，引用修订 6，人物位置和库存均相同。 | 已公开、尚未核查出口时仍可走拒绝。冷读保留公开记录，出口核查、同意与送还均受阻。 |
| 凯旋 R11 | 卷宗受理点 `site2/point-site2-4` 在修订 9 核定原令与独立目击，分别引用修订 8、2。修订 10 在同处提交卷宗，`hearing-dossier-submitted` 引用修订 9。 | 两证已核定、卷宗尚未提交时仍可凭传言发难。冷读保留核定，后续听证与本人同意受阻。 |

Chrome 从实际隔离目录进入，三案分别走通正线和先公开或提交再认人的换序线。正线均为 11 时、100 分，修订 11 另取本人同意，修订 12 手动送还。换序线均为 13 时、96 分。办理各阶段、正线本人同意、晚拒绝与归档均关页续读。改变内部评分基准不影响结算画布。

固定旧 `legacy-v03/1` 与候选 Node 消费器逐步对照，时数、证据与结局一致。专项验错地点、错目标、错记录、材料缺项、同源充作两证、重复提交、错送还对象及篡改依据修订。普通调查和套用旧更正的对照能得到相同分数，改绑档案无法通过严格重放。六项办理动作从 30 时提交皆可在 31 时成功，从 31 时提交皆在 32 时失败且不发放本步回执。

原 52 案和 2 个局部参照的固定绑定、案包、来源映射及槽键逐项相同。原构建生成的公开更正、第三方签收、本人约定、断源、粮仓同意和两项局部参照活动档均可原槽无写入续读。改革 R11 保留原 `public-record-reconciled` 和 `public-record-corrected`，Node 固定对照为 12 时、98 分，Chrome 正线为 11 时、100 分。

本批只记录材料公开、听证卷宗受理和后续现场核查。正式目录增量为 0。浏览器验收覆盖新增三案及改革 R11。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向只读候选目录。为 `PLAYWRIGHT_MODULE` 和 `CHROME` 指定绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/unified-disclosure.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive 98ddd527f3a22716eef1cb85cc5348800a3736ec dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-52" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-55" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-public-disclosure.mjs "$qa_root/build-55" "$qa_root/build-52" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-55" "$qa_root/node.json" outsider.r12 cult.r12 triumph.r11 reform.r11
node tools/unified/verify-browser.mjs "$qa_root/build-55" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
