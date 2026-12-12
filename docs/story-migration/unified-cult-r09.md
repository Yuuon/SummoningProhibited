# 邪教 R09 的统一隔离验收

直接父提交 `9f682bed9ef035fff4f8ca78f17fb9a181f60c86`。统一隔离目录由 58 条完整线增至 59 条，独立局部参照仍为 2 条。入口为 `/unified/?row=cult.r09`，使用既有 `system-exploration/unified-1`。

固定原表 `BW9:CC9`，原包 `cult-r09-pack.json` 的 SHA-256 为 `072908f2420ba2d4ec712a23ed4da3b46f9690f52fabaac810c6b570abd61e78`。保留 11 个源动作、2 条移动边、9 个短拍、7 项证据及 1 个本人协议。

## 去伪、核对与同意

共用生产器读取 `/actions/5/afterIdentity`，校验原值为布尔类型。真值投影为采购原簿 `site0/point-site0-2` 的 `requiresIdentity`。去伪可在认人后、开谈前异地执行；独立守门目击可在认人前取得。问询的原本人现场约束仍有效。

开谈后的 `compare:subject:period` 在 `site1` 提交 `['purge','witness']`。两项材料分别回指 `/actions/7/requires/0`、`/actions/7/requires/1`，开谈条件和核对结果回指同一源动作。核对后另取本人同意，再由玩家零时手动送还。

| Chrome 实跑顺序 | 去伪／核对／同意／归档修订 | 耗时／分 |
| --- | --- | --- |
| 先开谈，再回采购原簿去伪并查目击 | 7／10／11／12 | 11／100 |
| 先查目击，认人后去伪，再回来开谈 | 7／10／11／12 | 11／100 |

两线在去伪、核对、同意和归档后关页续读。先核查同源转述只取得 `hearsay:claim`，固定 Node 实跑仍可结案。实际向本人提交该转述，Chrome 在修订 7 冷读停在拒绝档。Node 另验两份正确信息齐备但未完成核对时仍可选错，拒绝后无法恢复。完成真实核对后，该拒绝操作关闭。

固定旧 `legacy-v03/1` 与候选 Node 对照验证单身份加目击仍不可认人，两份身份材料齐备但没实际认人仍不可去伪，双材料齐备但没开谈仍不可核对。缺任一材料和五种错误参数均被拒。普通阅读发放同名 `period` 的夹具在载包时被拒。直接错目标送还、提前送还和重复送还均被拒。末时实跑从 30 时开始的同意可在 31 时成功并以 60 分归档；从 31 时开始则在 32 时失败，冷读无同意回执。篡改核对材料、删去历史行动、清空回执和替换固定包摘要均未通过冷读。

## 固定产物和兼容

| 产物 | SHA-256 |
| --- | --- |
| 案包 | `a837f256f70c13c175465dfa54b8d83cafb99a9feef4b2c67f97e8ecb914e6fc` |
| 来源映射 | `cabc80cd5e974c445c61d50f29414a5c4906dd84d6513571e7061fa53b554fd9` |
| Bundle | `97dd11a9427818b3b7a2f79d51b102bf6edbcc48c3e89d6b96d70af856450bf1` |
| 统一清单 | `6e1ed5fd7d5786540906acf8976484093d908fb735966d4c6794005f51d7f8be` |
| 运行时清单 | `1313bee40869c1bb25cfbf8b9f7262f28000826ddd36a61d72d524c913b57bc9` |

两次隔离构建逐字节一致。原 58 案及 2 个局部参照的案包、来源映射、固定绑定和槽键逐项一致，`dist/` 执行文件与固定消费核心字节相同。潮流 R05、欲望 R04 及两项局部合成档用原绑定定向冷读。Chrome 的 D3 回归使用欲望 R04 安置线的真实报告，评分基准不参与可见输出。正式目录增量为 0。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向只读候选目录，为 `PLAYWRIGHT_MODULE` 和 `CHROME` 指定绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/cult-r09.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive 9f682bed9ef035fff4f8ca78f17fb9a181f60c86 dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-58" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-59" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-cult-r09.mjs "$qa_root/build-59" "$qa_root/build-58" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-59" "$qa_root/node.json" cult.r09 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-59" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
