# 统一隔离目录的两项局部参照

基线为 `460c05702f795925fca10e61d818ee49acc7a6f7`。本批新增 **local partial 2，full +0**，完整案仍为 51 条。局部入口为本机 `/unified/partial/`，书签以 `?case=` 选择清单中的固定 `caseId`。局部和完整案各自使用固定清单与存档槽，共用同一构建的执行器和 `createFixedCaseConsumer`。

| 局部参照 | 原表坐标 | 编译范围 | 包 SHA-256 | 来源映射 SHA-256 |
| --- | --- | --- | --- | --- |
| 改革 R04，`reform-r04-worker-review` | AQ4:AW4 | `worker-recheck-only` | `a2be65c7604d2aef4b333c17f4842ce17d5ecc3e4a3a549c4f98323e0321eed7` | `e6934e6f302290e992bff6b78dcef33f8ce3523017e1fd5668123ca8df4d1c4e` |
| 征战 R08，`war-r08-witness` | K8:Q8 | `witness-readings-only` | `062d1af880c0045fd66dc612d7307984dde73a4245b53e9818807a543f6444a4` | `40fd4747932809ec9ef2580ba94cf66beb76dae76a5809e65a67a90b67b25e4d` |

两个包的固定旧源为 `c50b6732462859b19f5c7b1242f884dbd458be6c`，沿用既有编译器和 `unified-1` 读取契约。包、来源映射及 bundle 摘要与逐包复编一致。独立局部清单以 `caseId` 为键，固定 `rowId`、`compiledScope`、来源映射摘要和最后一项范围内的事件。

## 实际入口与边界

| 局部参照 | 被拒与冷读 | 达到范围终点与冷读 | 仍待确定 |
| --- | --- | --- | --- |
| 改革 R04，种子 7 | 修订 4、6 时，已开谈但缺试纸，公开复验不可执行 | 修订 6 获得试纸。修订 8、11 时由伊芙复验，`shift-workers` 核阅该次读数，`priorRevision=6`。设备仍为 `active` | 工约生效事件、首次行权和设备变化 |
| 征战 R08，种子 0 | 修订 13、13 时，照片只辨编号与日期，核验原件火漆和两项消息链核阅均不可执行 | 从同一照片档回驿站由信使核封，修订 15 留下核阅。回粮仓后修订 17、20 时，`warehouse-guest` 核阅医官引介与信使核封，取得 `chains` | 身份与送还能力验真阈值，以及私密地点和保密条件 |

两案均在 Chromium 的局部入口走完上述路线。失败点检查实际按钮不可执行，并用固定消费者直接提交验证拒绝。失败点和范围终点均关页续读，原始存档字节一致。两案保持探索状态、送还地点为空，亦无本人同意、结案或下一关。征战的旧章接续留在原档。

完整目录的 51 个包及来源映射逐字节一致，所有固定绑定和槽键相同。用 51 条基线构建生成一份邪教 R06 活动档，在新构建中续读，浏览器访问两个局部参照前后核对了该档字节。两个消费者相互拒读对方档案，书签也各自限制在对应清单内。

两次隔离构建逐字节一致。完整 manifest SHA-256 仍为 `90e1b3f12d91bd6700203740bb573f544ec42ae6149427ddb9e6c228d40a2a44`，局部清单 SHA-256 为 `a15b7d015e181ddf54a76a233100f0df50b329fa7a5b2091243e1805dfa3bce1`。两份清单使用同一构建运行时指纹 `1350c41203435cf8f6e894d73f5edebaabbbc5a68d8078b951d717ac885693d7`。与基线相比，`dist/` 下纳入指纹的执行模块字节相同。

## 复跑

`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`，`PLAYWRIGHT_MODULE` 和 `CHROME` 使用本机绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-partial.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json |
  tar -xf - -C "$qa_root/reference"
git archive 460c05702f795925fca10e61d818ee49acc7a6f7 dist tools docs |
  tar -xf - -C "$qa_root/baseline"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-51" "$CANDIDATE_DATA" "$qa_root/reference"
node "$qa_root/baseline/tools/story-migration/reform-system-comparison.mjs" "$qa_root/reference" "$qa_root/reform" --worker-review
node "$qa_root/baseline/tools/story-migration/expedition-witness-comparison.mjs" "$qa_root/reference" "$qa_root/war"
node tools/unified/build.mjs "$qa_root/build-current" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-partial-references.mjs "$qa_root/build-current" "$qa_root/build-51" \
  "$qa_root/reform" "$qa_root/war" "$PLAYWRIGHT_MODULE" "$CHROME"
```

手动复跑可运行 `node tools/unified/serve.mjs "$qa_root/build-current" PORT`，在本机浏览器用同端口访问 `/unified/partial/`。构建产物和独立浏览器配置均放在本轮临时目录。
