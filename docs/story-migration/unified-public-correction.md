# 凯旋 R09 和改革 R11 的公开更正

基线为 `ad8f1edfb74a4a16e1e8803211f0f6d5586dba0a`。统一隔离目录从 47 行增至 49 行。两条新行绑定 `system-exploration/unified-2`，原 47 行保留 `unified-1` 的固定绑定、案包与来源映射字节。正式池增量为 0。

共享的 `world.publicCorrection` 分别记录核定和公开更正的经办目标、地点、依据事实、来源动作和修订。公开事件引用同一记录的核定修订，本人同意另行绑定公开修订，最后仍由调查员手动送还。

| 原表行与坐标 | 固定原包 SHA-256 | 隔离案包 SHA-256 | 来源映射 SHA-256 | 动作／边／短拍 |
| --- | --- | --- | --- | --- |
| `triumph.r09` · AA9:AG9 | `ce5fb2f2e4fbc1a5afee52e8acf30dbe0894c58c2951466eb08e7ffe2146abf5` | `cd3ed2cdfc77a77dc61212d6cdbdc3eca80dd0a1a47848747e4042b67eff8c80` | `0649801be8d9abcef5e32ecbf8d52f15da7a13097a02f250951d58720bcfab1b` | 16／8／16 |
| `reform.r11` · AQ11:AW11 | `6b9985274d76d88575fc9a965e696bafc2b7dffd79cc54195404789ab94f92f9` | `3595a5eafb48f34ccd7b68414a8f8d05405a072b613313c8f8bed00036dc55e5` | `970f77da72f0bcd5c98f9d31db884be8ac735e660e3efded2a4dd37213b2902f` | 11／6／9 |

原台账与原表摘要见 [rows.mjs](../../tools/unified/rows.mjs)。两次独立隔离构建逐字节一致。49 行 manifest SHA-256 为 `aa0270d62fd5959e207c5eaf2767476bb8289044e2613f0937393bed2f0862d1`，运行时清单 SHA-256 为 `f9df4f51d05b3f714b0d859c89432bdffc01c67b8f769065cd6e0e50b6348b9f`。公开更正模块 SHA-256 为 `b4a486cd35d7ceb0c35adfa54ef0a625bdac20d2350b16c6f1b5576859b31195`。

## 正线与相反顺序

两案各从本机 Chrome 的 `/unified/` 目录走完正线和先公示后认人的路线。正线在核定、公示、本人同意和归档后分别关页续读。换序在尚未认人的核定、公示点各续读一次，归档再续读。两种顺序的最终耗时、评分均与 `legacy-v03/1` 的同一路线一致。结果画面和页面文字只公开评价结果及行动时数，改变验收探针中的内部基准不影响结果画面。

| 案件 | 核定／公示的经办和出处 | 正线修订（核定／公示／同意／归档） | 换序核定／公示 | 结案 |
| --- | --- | --- | --- | --- |
| 凯旋 R09 | `reg-scribe` 的录事 `hs_scribe_clerk` 核定四册，榜官 `hs_notice_officer` 发布。交互目标与榜凭来源 `public-notice-board` 分别记录 | 13／14／15／16 | 11／12 | 15 时，92 分 |
| 改革 R11 | `site2/point-site2-3` 班组听证处凭打卡与维修票核定交接时间，再在原受理点公开改正 | 9／10／11／12 | 7／8 | 11 时，100 分 |

## 分支与边界

- 凯旋查齐四册但尚未核定时，榜官不能发布，录事也不能代发。取得清稿后走持单催离，修订 14 冷读后仍可补办公示，最终在修订 17 归档。材料残缺时强劝离场，修订 10 冷读后仍无同意或送还，但补齐四册可在修订 21 回到自愿线。本批沿用可执行原包，以自愿送还结案。
- 改革单持维修票不能听证。听证后提出私下赔礼，修订 10 冷读仍保留听证记录，公示、同意和送还均被拦截。归档保留原供泵表述，验收仅计交接时间记录的公开更正。
- 普通调查的对照案能生成同名事实和同分归档，但历史只有 `researched`。把该档改绑到正式验收的隔离案包，或在包内同时声明普通调查和公开更正产生同一事实，均被拒绝。变造依据修订、核定引用或同意引用也不能冷读。重复提交、缺经办配置、错经办方、错记录、未同意送还和错送还人都有拒绝对照。
- 两案的核定与公示均通过实际行动消耗时间到 30 或 31 时。30→31 时正常记录，31→32 时进入失败，冷续后缺少此次操作的成功事实、回执和结案报告。旧轨结果一致。
- 以下犯上 R05 在 47 行构建中生成的修订 9 签约活动档，以原 `unified-1` 绑定在 49 行构建中读入。原档、视图、可用动作和现场回顾一致，继续同意并送还的归档字节也一致。凯旋与改革的原包均用固定 `legacy-v03/1` 另行复跑和冷读。旧浏览器槽仍按原构建访问。

## 复跑

`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`。使用本机 Node，并为 `PLAYWRIGHT_MODULE` 与 `CHROME` 提供绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-correction.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs |
  tar -xf - -C "$qa_root/reference"
git archive ad8f1edfb74a4a16e1e8803211f0f6d5586dba0a dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-47" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-49" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-public-correction.mjs "$qa_root/build-49" "$qa_root/build-47" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-49" "$qa_root/node.json" triumph.r09 reform.r11
node tools/unified/verify-browser.mjs "$qa_root/build-49" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```

手动复跑可用 `node tools/unified/serve.mjs "$qa_root/build-49" PORT`，浏览器访问该命令输出的本机地址。构建和执行报告均放在临时目录。
