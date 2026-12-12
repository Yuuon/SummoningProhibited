# 统一目录增量：追杀 R10、潮流 R10

本页记录已审的 40 行提交 `a5a05a09fa6926214c8b8e8f25597df763549339`。以下命令以该版本的树为准。[43 行目录增量与专项复跑](unified-reuse-three.md)

基线为已审的 `b7d301fbefa048b5008aeb7491a77891c5256428`。按原表行键核对为 38→40，只新增 `pursuit.r10` 与 `trend.r10`。逐一比对既有 38 行的绑定、案包和来源映射，字节一致。两案在同一隔离运行时复用 `world.localPassage`，可在 `/unified/` 选择。正式池增量为 0。

| 原表行 | 原包 SHA-256 | 隔离案包 SHA-256 | 来源映射 SHA-256 |
| --- | --- | --- | --- |
| 追杀 R10 · DC10:DI10 | `5c65743f365497f9b65feac7cfc070ab371b61a72263d75e861a94b01d2cad30` | `4e3ef1f4516f2e691e632cc3cea9763e864d0842a7d028cf12b5ec69d0fc256b` | `811a2cfe91bf24bb7133e5c1f016a7e169295ff34a712b1aff2a460672006572` |
| 潮流 R10 · CU10:DA10 | `03b415579878eb483c9b004ced4a09b06b5f7d86ccb5fdbc72dac6ada75c5372` | `094239aae9db58de6b65a67086ebcaadc81924c08dee601277a9dcded41e84eb` | `7d2f849703639844d2b65b7f713ddb60c5209e99ad5fac5914ee3f47c3ab5bce` |

固定台账和原表摘要沿用 [rows.mjs](../../tools/unified/rows.mjs)。每行核对 11 个原动作、6 条移动边、9 个短拍及原 `agree` 协议。两次 40 案构建逐字节一致，manifest SHA-256 为 `6ad1f62d954c3068a7c0766d37490e0c0ac370c71a56264a1398336b75c3af96`，运行时清单 SHA-256 为 `ecaee039bfc70f2eed45130fd314ba60713dd248960e9752662e2243c69b7536`。Chrome 实际核对 52 个模块响应，通行模块 `dist/world-local-passage.mjs` 在 38 案、40 案构建及浏览器响应的 SHA-256 均为 `7f4cbb5f245f9460960ecb8d6f4bfc98b49543993d5a3071505f961b47794826`。

## 定向验收

本批两行均已生产、在统一入口可调用，并在 Chrome 完成正路和关页冷续，与固定旧 reader 的结果同为修订 12、11 时、100 分。修订 10 发生通行，修订 11 单独取得本人同意并绑定通行记录，修订 12 由玩家手动送还。

- 追杀 R10 的通行依据为三条指定事实的实查修订 `[4,6,9]`。缺一项、未开谈、错对象和强行选择被拒方案均不能通行。拒绝档在修订 9 按原绑定冷读。仅播放通行对白、替换勘验修订和通行后提前送还均未通过校验。
- 潮流 R10 的本人核对为修订 9，`anon` 已有时阻碍仍为 `blocking`。修订 10 执行 `do-leave` 后才变为 `passed`。缺材料、材料重复、没有本人核对与错对象均被拒。开谈后及已有 `anon` 后仍可按原分支触发拒绝，均冷读并核对送还受阻。
- 两案以种子 7 按固定 `legacy-v03/1` 绑定复跑并冷读，新档走 `system-exploration/unified-1`。原档与新档交叉绑定均拒读。40 案入口对既有 38 行沿用原案包绑定，存档槽仍按各自的 manifest 分开。同一临时 Chrome 回环地址切换 38→40→38 时，40 案目录不接管凯旋 R10 的 38 案旧槽，回到 38 案构建后，原修订 1 可冷续且存档字节一致。

## 复建和验收

`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`。使用本机 Node，并提供 `PLAYWRIGHT_MODULE` 与 `CHROME` 的绝对路径。旧 38 案建议继续使用原来的回环端口与浏览器配置来读取其相应槽。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-passage.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs |
  tar -xf - -C "$qa_root/reference"
git archive b7d301fbefa048b5008aeb7491a77891c5256428 dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-38" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-40" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-passage-r10.mjs "$qa_root/build-40" "$qa_root/build-38" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-40" "$qa_root/node.json" pursuit.r10 trend.r10
node tools/unified/verify-browser.mjs "$qa_root/build-40" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```

手动打开目录用 `node tools/unified/serve.mjs "$qa_root/build-40" PORT`。用同一端口重新服务 `"$qa_root/build-38"` 可恢复旧目录。生成物与运行报告留在临时目录，结束即清。
