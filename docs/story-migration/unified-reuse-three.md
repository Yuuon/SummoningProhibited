# 统一目录增量：迷途 R08、欲望 R08、迷途 R10

本页记录已审的 43 行提交 `fbd148d72399ca08752d8a2281f260393ae46d0f`。以下命令以该版本的树为准。[45 行目录增量与同地人员交接验收](unified-local-handoff.md)

以已审的 `a5a05a09fa6926214c8b8e8f25597df763549339` 为基线。原表行键去重后 40→43，只新增三条台账分类为 `abnormal` 的自愿路线。原 40 行的绑定、案包和来源映射逐一比对一致。游戏运行时和存档槽代码保持原字节，正式池增量为 0。

| 原表行 | 原包 SHA-256 | 隔离案包 SHA-256 | 来源映射 SHA-256 | 动作／边／短拍 |
| --- | --- | --- | --- | --- |
| `lost.r08` · BG8:BM8 | `fb1fa158a4f23b649d4cb964af11ce49d21b84cb4898957c08e29aad80d2f601` | `06705ab0b5b05d8cc2caf2b7a72e4063afde0e51be1699b0743cb2d53550ee4e` | `880aca2d0d8767c55fc5e13621fff2d960dac99ebb6d70dbea4d4f71294c958f` | 9／2／7 |
| `desire.r08` · BO8:BU8 | `97deb71df4ba250c45d98a5de2be09b99219087056dc187a607a6259120a774a` | `e79c355d8fd1d644e021d64653b650bb080772ddc09146e92a7cad6fd59676a5` | `d6fdfd916fb5fc9f17428141c431c028177502cdddc43d401332c450359f1774` | 11／6／9 |
| `lost.r10` · BG10:BM10 | `e1cb28195cc1772985b3d0b90c6262352f039f0b21d1381129879d646e6584be` | `17e924b1c5a00788e5654e29f1bd1a73cfb1ba1869a39c4bff28be5a0a1e7229` | `6037ab31a61aea015ecb45af4f76f67a740f30c53605da7a3b4225da7664609f` | 11／6／9 |

三个产包摘要与 Astra 合同一致。43 行构建连续两次逐字节一致，manifest SHA-256 为 `1c8f4a655dc04e1a3ee8b987e09c2c1c753fe6617a7f1d0c8b886167c62550e0`，运行时清单 SHA-256 为 `24a8a17de49d71f7a7b9127cce5cc253ec287bbe70deffaaf8f278208f2e62c8`。Chrome 使用这一构建并核对 52 个模块响应。

## 定向验收

三案均通过固定旧 reader 和统一 reader 的种子 7 正路对照。Chrome 从统一目录选案，实际手动送还，关闭页面后续读并核对原档、耗时和结果页分数。另从开谈快照触发拒绝并关页续读，保留拒绝陈述，关键动作、同意和送还均不可执行。

| 原表行 | 核对或勘验 | Chrome 结案修订／耗时／分数 | 拒绝冷续 |
| --- | --- | --- | --- |
| 迷途 R08 | 修订 9，`site1/subject` 核对 `[sealed,id-a,id-b]` | 11／10／102 | `site1`，修订 6 |
| 欲望 R08 | 修订 10，`site2/subject` 核对 `[detail,resonance]`，`private` 为单独前置 | 12／11／100 | `site2`，修订 9 |
| 迷途 R10 | 修订 10，`site2/point-site2-4` 在取得 `[safe,window,abort]` 后勘验 `survey` | 12／11／100 | `site2`，修订 9 |

定向命令复验分别缺 `sealed`、`private`、`abort` 时拒绝。两项本人核对即使持有全部材料，删掉一项实际提交材料仍被拒。另验提前送还、错误目标和原、新 reader 交叉绑定均被拒。迷途 R08 在 `site0` 先取封缄，归档为修订 9、8 时、106 分。迷途 R10 可在修订 8 先完成 `survey`，再认人和开谈，仍为修订 12、11 时、100 分。两条换序路线均用旧、新固定 reader 验过。

40 案档仍按原 manifest SHA-256 `6ad1f62d954c3068a7c0766d37490e0c0ac370c71a56264a1398336b75c3af96`、原案包绑定以及原回环地址的浏览器配置复建续读。43 案入口使用自己的 manifest 槽。本次比对 40 行原字节和存档槽实现，旧版浏览器续档沿用上一轮实证。

## 复跑

`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`。使用本机 Node，`PLAYWRIGHT_MODULE` 和 `CHROME` 传入绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-reuse.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs |
  tar -xf - -C "$qa_root/reference"
git archive a5a05a09fa6926214c8b8e8f25597df763549339 dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-40" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-43" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-reuse-three.mjs "$qa_root/build-43" "$qa_root/build-40" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-43" "$qa_root/node.json" lost.r08 desire.r08 lost.r10
node tools/unified/verify-browser.mjs "$qa_root/build-43" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```

手动打开隔离目录用 `node tools/unified/serve.mjs "$qa_root/build-43" PORT`，复建旧入口时用 `"$qa_root/build-40"` 和原端口。生成物与运行报告留在临时目录。
