# 邪教 R06 和 R11 的本局召唤源状态

基线为 `460d625dc6d9aab9958ce18ac0080d4aad4360d0`。统一隔离目录从 49 行增至 51 行，两条新行使用 `system-exploration/unified-3`。原 49 行固定绑定、案包和来源映射逐字节一致。正式池增量为 0。

共有的 `world.summoningSource` 规则用固定包绑定、地点和原热点定位一局的召唤源。断开在一个修订内记录状态、原动作和依据。邪教 R06 的两次现场核验分别引用这次断开。邪教 R11 在原待祭者热点记录保护，断开时同时验证该次保护和可中止条件。保护只记录现场确认，不引入伤害、迁移、身份变化或保护期限。可中止条件只是一项核实结果。两案均另行取得本人同意，最后由调查员手动送还。

| 原表行与坐标 | 固定原包 SHA-256 | 隔离案包 SHA-256 | 来源映射 SHA-256 |
| --- | --- | --- | --- |
| `cult.r06` · BW6:CC6 | `5a2d463d8cd3ff530574a61e7fb56bb8a49ca8bb2cc08434af4585692b27ef87` | `fbcbc2d8a9661a53c1c2e6ec156fa598defa3e8298ab77cc4e6736eaf3e1dd54` | `f67e9a12d38676fab3a1595bf2ced4c9024c433181a301402e052c7e232c78f0` |
| `cult.r11` · BW11:CC11 | `f8359b42bd67c8cd5e619ddb2ef020fcb98721f4478321f252544e32cf1d4d6e` | `462858098aba0d160332707af9979f083fb8a41b38bbf7c16e77608231fa752d` | `b29260c64f7870f02d42a135fd8e4e8f3c99502da0074a0559598cc1f3df86fa` |

每包映射 12 个原动作、6 条边、10 个短拍。原台账和原表摘要见 [rows.mjs](../../tools/unified/rows.mjs)。两次隔离构建逐字节一致。51 行 manifest SHA-256 为 `90e1b3f12d91bd6700203740bb573f544ec42ae6149427ddb9e6c228d40a2a44`，运行时清单 SHA-256 为 `f7ec9d0d8b6d2a137a667589234f584e8210176fc4ba5edddadcdeb3acf3b867`。召唤源执行模块 SHA-256 为 `7dad974b02c17fff8e7b8a64f349eff84f2a6d15bfe36a07b78333ae9c31cf3c`。

## 正线与换序

从本机 Chromium 的 `/unified/` 入口分别走完两案的正线和换序。两种顺序都在断开前后、保护或核验后及归档后关页续读，核对原档字节。正线另在本人同意后关页续读。用种子 7 在固定 `legacy-v03/1` 复跑同样的两种顺序，对照各步位置、证据、时数和结案。

| 案件 | 正线修订 | 换序修订 | 旧、新结案 |
| --- | --- | --- | --- |
| 邪教 R06 | 9 断开，10 独立勘验，12 查停祭，14 同意，15 手动送还 | 9 断开，11 查停祭，13 独立勘验，14 同意，15 手动送还 | 14 时，94 分 |
| 邪教 R11 | 9 核实可中止条件，10 确认保护，11 断开，12 同意，13 手动送还 | 7 确认保护，8 核实可中止条件，9 断开，10 认人，11 开谈，12 同意，13 手动送还 | 12 时，98 分 |

## 定向反例和旧档

- R06 在 `site1/point-site1-3` 查停祭，在 `site2/point-site2-4` 独立勘验。任缺一项均无本人同意。把失联当断源的拒绝档在修订 9 冷续，断开、同意与送还均不可用。
- R11 的保护目标为 `site2/point-site2-4`，与召唤源及送还当事人分别绑定。缺 `command` 拒绝保护，缺 `safe` 或有效保护记录拒绝断源。修订 10 保护后，离场返回在修订 12 冷读仍可继续。另行拒绝的修订 15 同时保留保护和拒绝历史，断开、同意和送还均不可用。
- 两案共享同名源热点 `site2/point-site2-3`，实例键不同。另一案的实例键、错误地点或对象、过期动作修订、重复提交、变造来源或同意修订均有拒绝对照。把保护、断开和核验映成普通调查的探针仍可拿到旧轨分数。它只生成同名证据，无法作为新能力的有效记录载入。新包也拒绝把这些结果同时配置为普通调查产出。
- 两案的每项专用操作都用实际移动验到 30→31 时成功，31→32 时进入失败，冷读后保持此前的源状态，缺少本次操作的新证据和回执。固定旧轨的末时结果一致。
- 改革 R08 的原 `unified-1` 修订 2 设备档按原绑定冷读。设备仍为 `isolated`，事件检查结果仍为 `maintenance-code`，获得的证据为 `condition`。在新构建重跑两步，档字节一致。改革 R11 的原 `unified-2` 公示活动档也按原绑定冷读，视图、现场回顾和可用动作一致。

## 复跑

`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`。使用本机 Node 并为 `PLAYWRIGHT_MODULE` 和 `CHROME` 指定绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-source.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs |
  tar -xf - -C "$qa_root/reference"
git archive 460d625dc6d9aab9958ce18ac0080d4aad4360d0 dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-49" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-51" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-summoning-source.mjs "$qa_root/build-51" "$qa_root/build-49" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-51" "$qa_root/node.json" cult.r06 cult.r11
node tools/unified/verify-browser.mjs "$qa_root/build-51" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```

手动复跑时可运行 `node tools/unified/serve.mjs "$qa_root/build-51" PORT`，再访问该命令输出的本机地址。
