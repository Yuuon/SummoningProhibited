# 三案现场退场与陪同的统一隔离验收

直接父提交 `dc72bf2a87db03f09dce5d0b8972bfa562359bcb`。统一隔离目录由 59 条完整线增至 62 条，独立局部参照仍为 2 条。三案复用既有现场迁移、在场条件、材料核对和 `system-exploration/unified-4` 绑定。世界执行器和固定消费核心字节相同。

| 隔离入口 | 原表坐标及固定源 SHA-256 | 案包 SHA-256 |
| --- | --- | --- |
| `/unified/?row=cult.r07` | `BW7:CC7` · `cafae707fb0672ee4c7eb5172c9e6a539c07613db1684b95f8a0d2718b3044cf` | `7c11b15f9f5cbbce3874da09bbbc78c67eca86974c28122546fbe7c06d583e62` |
| `/unified/?row=fall.r07` | `CM7:CS7` · `7e4ba9dc361b95242da8bf21d3918276aae922ed7d6ce0180b1801ab59ecd0ab` | `d9c2f82ece4b8135b55a5c7148bb5eee1b755ba23592b3341c228c7d5125efbe` |
| `/unified/?row=desire.r07` | `BO7:BU7` · `903a29822bb919af879515dc2962ff4c6483df41a2070d3e15ec003d0ee60211` | `e124004e9f1ff978f459694a61a400fd1f05d6a8c82a057c3f199bd4430a7134` |

固定来源保留合计 34 个原动作、28 个短拍和 18 条原地图边。迁移规则记录同一地点的真实退场。两方以原群体或身份建模，内部退场位置没有地图边。欲望的担保信到邀请、邀请到真实同行、本人会面到同意各自有原据。

| 行 | 退场和本人前置 | 退场／同意／手动送还修订 | 两种顺序耗时／分 | 返回现场后的耗时／分 |
| --- | --- | --- | --- | --- |
| 邪教 R07 | 谈话祭司退出。本人核对 `message,map`，并要求 `alone`。 | 9／11／12 | 11／100 | 13／96 |
| 堕落 R07 | 追随者和复国派退出。本人核对 `notes,piece`，并要求 `clear`。 | 9／11／12 | 11／100 | 13／96 |
| 欲望 R07 | 房东和中介退出。接应人实际沿原边同行，会面及同意均再次核验其在场。 | 10／12／13 | 12／98 | 14／94 |

真实 Chrome 各走正常线、退场早于开谈、离场后返回和退场前拒绝。冷续后退场热点仍从现场移除，案卷可重播其原短拍，回看期间存档原字节保持相同。本人同意后试取消仍可执行原零成本送还。欲望 R04 的真实报告通过 D3，三案结算仍只公开评价及耗时预算。

固定旧 reader 与新 Node 消费器逐步对照。短拒绝路线分别在 6、7、7 时触发，冷续后无法继续正向办理。缺独立证据、担保信或矛盾口径均按原前置拒绝。有 `escort` 事实但删去原边同行规则时，接应人留在原处，无法会面。普通读点可同分，其历史没有真正退场，改绑被拒。篡改退场人员、当前位置、事件类型或同意依据修订的档案被拒。退场与本人同意分别在 30→31 时成功、31→32 时失败且无本步状态或回执。

## 产物和兼容

| 行 | 来源映射 SHA-256 | Bundle SHA-256 |
| --- | --- | --- |
| 邪教 R07 | `45e4d542737f49e1c1ad120dcd2cb2ce006437046ba9195920f4fdc47aa6e022` | `f187bc8b4b6a2b5079a3f72b45a78d33bd690466ed8bef4a3c77f371c775de87` |
| 堕落 R07 | `712a122801f03354ff33c644e33687dade9d5ad4bd4fdebf649a5e946bab8ebe` | `561025aac55556198e115bd65d3e02e55c88f504af848695861831236fe7a817` |
| 欲望 R07 | `4c397a4fe75e5d363e11b906c30b448a584bf0aa6c1984837eb13a6ec870a31a` | `ff757ac368912f0418fb2c57cffe8b5fd46fd4e60f0f4f0fd268ad0285150024` |

两次隔离构建逐字节一致。统一清单 SHA-256 为 `effc564bcd9e1b8a773b1065586611408393175116924d07cf67844ab2521e70`，运行时清单 SHA-256 为 `350f5dfa55aceb245ea93b1abf3a73b72888b53085ea88dd91e0e7f1f5b9b39a`。浏览器实际加载的既有现场执行模块 SHA-256 为 `c49a9d084b8b37824ac08e9c62a4a74ab58ab3676f69428153a12e4a8ede4703`。

原 59+2 的案包、来源映射、固定绑定与槽键逐项相同。旧王道及以下犯上迁移、征战 R07、邪教 R09 和两个局部参照的合成档通过定向续读。正式目录增量为 0。本批范围为表中三案。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向只读候选目录，为 `PLAYWRIGHT_MODULE` 和 `CHROME` 指定绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/field-departure.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive dc72bf2a87db03f09dce5d0b8972bfa562359bcb dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-59" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-62" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-field-departure.mjs "$qa_root/build-62" "$qa_root/build-59" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-62" "$qa_root/node.json" cult.r07 fall.r07 desire.r07 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-62" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
