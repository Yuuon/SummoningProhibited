# 异类 R08 与堕落 R10 隔离验收

直接父提交为 `893bf0c28a089a2a665ee020f807bf0015cf4b31`。统一隔离目录新增 **2 条完整自愿线**，共 **64 条完整线、2 条独立局部参照**。两案各保留 11 个原动作、6 条地图边、9 个短拍、7 项证据及 1 个本人协议，均沿用 `system-exploration/unified-1`。两次构建逐字节一致。统一清单 SHA-256 为 `1e6295bd471775bddb65fb1ef48961e2551dc9976d1a1e658a277d86c06e63dc`，运行时清单 SHA-256 为 `c80b69ca76c7ad03c6a57c116661f409b0d4fa11c9c2c20a27af07df8ecb8e25`。原 62+2 的案包、来源映射、固定绑定和槽键逐项一致，正式池增量为 0。

| 隔离入口和原表 | 旧包 SHA-256 | 隔离包 SHA-256 | 来源映射 SHA-256 |
| --- | --- | --- | --- |
| `/unified/?row=outsider.r08`，`S8:Y8` | `d6340ec257c17dda897a54140b3ea4b8eb1ddb4442fb39d14d483a0c57bcffa4` | `52cfe917e99fbc426fc78ef8cfa2e93a3b3dc70dda4838c24aa8bd2d4677fa11` | `a7aa577e853132ff105b9ac05c53eaf9e4d9c9d2a0014447b1e747e2cc2a717e` |
| `/unified/?row=fall.r10`，`CM10:CS10` | `cf2d586b2be6a0e9595ef17642514832118000cbbcad6b5ccc51b4a1d648fdbb` | `2ce2baf318f1fac140bd546aad398e6d9ca3366b72a19ab8da841c8202d8190d` | `30abcaa19c9e5f52027b588eca964a76863522ce98ed77573bb5029d2b5fa0a1` |

- 异类 R08 两次在北道 `site2/subject` 核对。修订 9 按 `/actions/6` 核对 `[private,page]` 得 `secret`，修订 10 按 `/actions/7` 引用该次真实核对，再呈 `[id-b]` 得 `origin`。杂货铺实查 `/actions/3` 和 `/evidence/1` 及 `link-id-b-origin` 保留其来源。旧物由杂货铺收存，玩家库存为空。仍可在首轮核对后选择上交假讯，冷续不能完成第二次核对。
- 堕落 R10 先以 `/actions/4` 查巡哨，再按 `/actions/5` 到旧桥实查路线，`/actions/6` 在可退据点独立查印信。修订 10 按 `/actions/7` 由 `site2/subject` 核对 `[route,receive]`。两份材料齐备仍可在核对前选错误赦免点，拒绝档不能继续。验收范围是本人接受原有移送方案并现场执行，原包未提供独立裁决、机构收讫或目的地到达事件。
- 种子 7 的 Chrome 正线，两案均在修订 11 另取本人同意，取消确认零写档，实际手动送还在修订 12 完成，均 11 时、100 分。异类开谈后查北道仍为 11 时、100 分，堕落先取印信再回旧桥实查为 13 时、96 分。两案均在每次核对、同意、拒绝和归档后关页冷续，原字节相同。两案与欲望 R04 的实际结算绘制通过 D3，调整内部基准时结果模式的文字、刻度和颜色保持相同。
- 固定旧 reader 与新消费者逐步对照并冷读。查缺任一材料、错目标、错参数、重复、同名事实和篡改历史。异类把首轮降为普通问话、堕落把印信降为普通条件的弱化包均可同分，但缺真实核对记录或材料，改用正确绑定后重放拒绝。两案所有核对与本人同意均在 30→31 时成功，31→32 时只写耗尽失败，零时手动送还仍可用有效回执在第 31 时执行。邪教 R07 和异类 R09 的基线活动档通过定向冷续。

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向固定只读候选目录。`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/return-material-checks.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive 893bf0c28a089a2a665ee020f807bf0015cf4b31 dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-62" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-64" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-return-material-checks.mjs "$qa_root/build-64" "$qa_root/build-62" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-64" "$qa_root/node.json" outsider.r08 fall.r10 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-64" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
