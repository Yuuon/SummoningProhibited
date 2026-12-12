# 38 行统一隔离验收

本页记录固定于已审提交 `b7d301fbefa048b5008aeb7491a77891c5256428`，以下命令以该版本的树为准。[40 行目录增量与旧版复建](unified-passage-r10.md)

基线为 `6ff64d4838c5b2954a65d71eef71e1dbb2810fb4`。余下来源为 `71cd952` 四案、`2c8f19f` 两案和 `3fad497` 两案。固定行键、来源提交和原始输入摘要见 [rows.mjs](../../tools/unified/rows.mjs)。王道 R05 按原试点字节导入，保留空 bundle。征战 R07、局部参照和观察片段不计入。正式池增量为 0。

原独审已确认同一隔离入口的 38 行首次操作和冷读、Node 38 条完整路线，以及 Chrome 的王道 R05、王道 R12、凯旋 R10、欲望 R04 四条完整路线。本修订专项复验欲望 R04 的真实送还和结算画布。

## 复跑入口

需要支持 `node:module.registerHooks` 的 Node、本机 Chrome 和已安装的 Playwright Core。`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`。`PLAYWRIGHT_MODULE` 和 `CHROME` 使用绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-unified.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs |
  tar -xf - -C "$qa_root/reference"

node tools/unified/build.mjs "$qa_root/a" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/b" "$CANDIDATE_DATA" "$qa_root/reference"
diff -qr "$qa_root/a" "$qa_root/b"
node tools/unified/verify.mjs "$qa_root/a" "$qa_root/node.json" desire.r04
node tools/unified/verify-browser.mjs "$qa_root/a" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```

去掉 `verify.mjs` 最后的行键可复跑原 38 行范围。另可运行 `node tools/unified/verify-boundaries.mjs "$qa_root/a" "$qa_root/boundaries.json"` 和 `node tools/unified/verify-history.mjs "$qa_root/a" "$CANDIDATE_DATA" "$qa_root/history.json"` 核对规则边界与历史绑定。构建、运行记录和浏览器配置均在临时目录。手动复验可通过 `node tools/unified/serve.mjs "$qa_root/a"` 打开本机 `/unified/?row=desire.r04`。

## 固定摘要

本修订的两次隔离构建逐字节一致。Chrome 从本机入口实际加载并核对了 52 个模块响应。

| 对象 | SHA-256 |
| --- | --- |
| 导入 manifest | `f778a2bfafb36916035b5d9e8402f2b66c20bbc014f3e2332b21143088be1bb5` |
| 构建目录索引 | `1f1446c61c75d686758c26dd5287e2e17a935348f7281abbb4fbc227a7aaa094` |
| 构建文件指纹 | `339a997bd757daded1934d97f58dcf7b1f5b387739e90dbe9a6a8ac7554e5694` |
| 候选运行时 | `71f996823697b6bdc902f18bc5386617ae16b2bfddc44df8202dc6ee1d3521d4` |
| 结算绘制模块 `dist/v04-ui.mjs` | `9941987b2be16341d1c28211afad2a0b2e8f6072784741664e0c4c15043a5334` |
| 欲望 R04 种子 7 结案存档 | `d9bd6e5294dc004e2d8142a7f225cdf3f877e74d4890cbe91528a27bf147078e` |

## 验收边界

- 欲望 R04 在修订 15 办理生效，修订 17 本人同意，修订 18 手动送还。Chrome 关页冷续后显示 70 分、19／32 时、剩余 13 时。真实 WebGL 绘制及页面文本、画布无障碍标签均不公开基准。内部基准取空、18 或 40 时，结果模式的绘制调用与原记录完全相同。详细模式四组绘制调用与修复前一致，仍有原基准文字和标记。结案存档摘要与修复前一致。
- 王道 R12 的真物检验产生 `used` 和 `id-b`，错地、错靶、同协议假物和重复使用均拒绝。王道 R12、征战 R10 在 30／32 时仍可检验，31／32 时指定检验返回 `insufficientTime` 且零写盘。
- 凯旋 R10 的正序、换序勘验来源分别绑定 `[9,7]` 和 `[8,4]`。通行、本人同意和手动送还是三个独立提交。缺一项可补，取消送还零写盘，伪造勘验修订的档案拒读。
- B1、旧四案和早期末时失败档须用原绑定冷读。统一槽拒绝跨绑定、缺包、错摘要及篡改后的历史。
