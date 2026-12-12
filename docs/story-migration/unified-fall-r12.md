# 堕落 R12 卷宗双路线的统一隔离验收

直接父提交 `2d1a2e87fc880000a3aa182606e303493b057fcd`。统一隔离目录由 56 条完整线增至 57 条，独立局部参照仍为 2 条。入口为 `/unified/?row=fall.r12`，新增行使用 `system-exploration/unified-7`。

固定原表坐标 `CM12:CS12`。原包 `fall-r12-pack.json` 的 SHA-256 为 `64fd25af204f1ba71a7b6d3cc18ab35f8c4b0146a0f0c1c7736a229101aa88be`。保留 14 个动作、6 条移动边和 12 个短拍。两份协议按原 ID 连接来源、同意与原结案文案，均使用原最优分级。

## 卷宗与实际路线

种子 7 的公共前段在本人开谈修订 7 之后取得现场陈述（修订 8），独立证物为修订 9。调查员在 `site2/point-site2-5` 执行入卷，修订 10 写入同一卷宗并引用两项据源。独立证物可在认人及开谈前查取。

| 办理 | 现场结果 | 本人同意／手动移送修订 | 耗时／分 |
| --- | --- | --- | --- |
| 公开 | `site0/point-site0-2` 在修订 12 公开修订 10 的卷宗 | `agree` 14／15 | 14／94 |
| 独立监理听证 | `site2/point-site2-5` 在修订 11 核验同一卷宗 | `accept` 12／13 | 12／98 |

Chrome 实际走通两路，在入卷、办理、同意和归档分别关页续读。取消手动移送保留同一回执。两路结算画布中，改变内部基准不影响可见输出。入卷后先选择原拒绝动作，修订 11 冷读仍保留修订 10 的卷宗，两种办理、本人同意及移送均被关闭。

固定旧 reader `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 与候选 Node 对照逐步核对状态、证据与时数。先认人开谈再回查草稿，公开为 16 时／90 分、听证为 14 时／94 分。先核证物后查草稿及认人开谈，听证为 14 时／94 分。缺其中一项、错热点或开谈前的同名陈述无法入卷。普通调查直接发放卷宗的夹具在载包时被拒，用普通调查得到同分的档案也无法改绑。冷读拒绝替换协议、卷宗修订、办理方式、办理修订和包绑定。

入卷、公开、听证和两份同意均实测 30→31 正常完成、31→32 失败且无本步回执。两份末时同意均可用 0 时手动移送并得到 60 分。办理及授权状态止于本案依法移送，原案没有额外判决或处罚。

## 旧档及构建

原 56 个完整案与 2 个局部参照的案包、来源映射、绑定和槽键逐项相同。Chrome 回归异类 R12、邪教 R12、凯旋 R11、王道 R10 双线及欲望 R04 安置线的 D3。固定 Node 冷读了这三案的原公开记录、王道两份行动依据、欲望两份原手续、迷途 R04 的 `best.facts` 结局及两个局部参照。正式目录增量为 0。

| 本轮产物 | SHA-256 |
| --- | --- |
| 案包 | `0152514fef7cd6783afa4f187bbb8d22d4b48759a487d7566d966a8bd553125f` |
| 来源映射 | `18aaf046417a88b565e62841a12f3447776bbc9f6d7be61a85883d5c0a840f55` |
| Bundle | `3ab37d0ea59091b0a5631e8e14889ee3463cbd1d6b37bcbaed3249e40e31b252` |
| 统一清单 | `81de7aa4b867672bf1939e5b83a05c20e3c57e6a9ca53656cf86b19d52f686d8` |
| 运行时清单 | `37e9cb23de5d6a1bfccefed6fb82c401d7dcf564434befde5318aadda0eafaa2` |

两份隔离构建逐字节一致。Chrome 核对实际请求文件，`dist/world-public-disclosure.mjs` 的响应 SHA-256 为 `1fb64e3b2061fe4ab7e5826d31edaaf4863927a8bee4807a0d10ce008df9e954`。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向只读候选源，为 `PLAYWRIGHT_MODULE` 和 `CHROME` 指定绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/fall-r12.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive 2d1a2e87fc880000a3aa182606e303493b057fcd dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-56" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-57" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-fall-r12.mjs "$qa_root/build-57" "$qa_root/build-56" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-57" "$qa_root/node.json" fall.r12 outsider.r12 cult.r12 triumph.r11 royal-mandate.r10 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-57" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
