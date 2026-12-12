# 凯旋 R12《空椅子》隔离验收

直接父 `6aec5b0be4fcaf79c05ea641a7c0d5d603f21bc2` 已审 103 完整、2 局部。新增候选 `triumph.r12` 一行，待独审。入口 `/unified/?row=triumph.r12`，种子 7，读器 `unified-33`。

## 固定来源和边界

原表 AA12:AG12（节点大纲第 91 行），原包 `triumph-r12-pack.json`（`v04-triumph-r12-s1`），同期草案 `11-triumph-r10-r12-draft.md` 第 25–33 行。原包 12 个动作、10 个调查短拍、6 条移动边。下标从 0 开始。

本模式只存证原包的发表事件。原稿没有演说全文，不生成逐字稿、正文指纹或新的社会结果。书记官沿用原热点。留档只核实同一见证契与实际发表，不追加签约、人员移动或结案权限。

| 源动作 | site2 现场 | 主轨修订 | 实际记录 |
| --- | --- | ---: | --- |
| /4 外场准许 | point-site2-3 | 5 | disclosure-permitted |
| /5 独立见证契 | point-site2-4 | 6 | witness-contract-signed |
| /0、/1 认人开谈 | subject | 7、8 | identified、opened |
| /6 本人公开拒赏 | subject | 9 | statement-published，引用两项前置回执与核身、开谈修订 |
| /7 原书记官留档 | point-site2-4 | 10 | statement-archived，引用签契 6 和发表 9 |
| /10 本人同意 | subject | 11 | agreed，事件及回执均引用 5、6、9、10 |
| /11 玩家手动送还 | subject | 12 | returned，取消零写入，确认耗时 0 |

## 定向结果

固定旧 `legacy-v03/1` 与候选逐命令重建消费者，比对各自原档、视图和现场回顾。Chrome 158 从隔离目录进入并在原热点操作，准许、签契、核身、开谈、发表、留档、同意和归档分别关页续读。

| 路线 | 归档修订 | 时 | 分 |
| --- | ---: | ---: | ---: |
| 准许后签契 | 12 | 11 | 100 |
| 签契后准许 | 12 | 11 | 100 |
| 先办两项手续，再补身份证据 | 14 | 13 | 96 |
| 先开谈，反序办理，发表后离场再回访留档 | 14 | 13 | 96 |
| 留档后离场再回访同意 | 14 | 13 | 96 |
| 30 时同意，31 时手动送还 | 32 | 31 | 60 |

- 缺准许、缺契约、未认人或未开谈均不能发表。缺件可补。发表前不能留档，留档前不能取得同意。错主体、重复、错地点及篡改来源修订均未授权。
- /8 闯花车和 /9 劝默退分别在第 7 时、第 10 时实测。迟拒保留此前的发表，往返和冷读仍不能留档、同意或送还。留档后两项拒绝均关闭。
- 原地图移动到 31 时，分别提交准许、签契、发表、留档、两种拒绝或同意，均在 32 时耗尽，原有记录保留，无当步效果。
- 普通调查对照同得 100 分，只有同名事实。移除身份和开谈限制的旧公开手续内存对照也能得 100 分，甚至能先发表留档再核身得 96 分。两类对照均未登记，伪造绑定后均拒读。新包本身拒绝移除发表门槛。
- 六条成功路线和欲望 R04 办理对照的真实 D3 画布均通过基准变化检查。页面和无障碍标签不泄露基准。主轨显示 100 分、11/32 时、余 21 时。
- 初次旧档对比发现新增动词导致旧动作显示顺序编号偏移。改为表尾追加后复验通过。两次最终构建逐文件一致，父版 103＋2 的包及映射字节、绑定与槽键不变。迷途 R08、邪教 R04/R12、异类 R11/R12、凯旋 R11、堕落 R12、以下犯上 R11/R12 各取五处父档续读，归档字节一致。

## SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `6aadf6d9a571c41cd65298ce77e99438e0a60e3d67afd19fd067f871214f136b` |
| 候选包 | `b13c0fc9c48093004c69a21b05591f3fa709259519e41486624d18d8d283db5f` |
| 来源映射 | `aa7191addab6f2f8a9f7a046a9bfea6785a97c7c30ac940803b620e6fe076cb0` |
| bundle | `eeefa358a5b3533eecda8e7e4a382843f5d079eab1c239fd5b5876979bb51ac7` |
| 完整目录 manifest | `97d33385373f577469baf9fff53b6879dfe391363f059d2097f4d7a78549156c` |
| 运行时 | `e95abdcb016c7e952d666327d5482eae1cc2204fdbde3b311a8b0f9d7742e68c` |
| 模块指纹清单 | `81ca6c99bb66e49ea28e16235610cd4af7ec676cf873048f4823a7f4ed195784` |
| 主轨 Node 和 Chrome 归档 | `91bf16ca386e44c1a8fb6c66f0717f7c3a76caebf4fed39aee5667b15c65be30` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别为本机 Playwright 模块与 Chrome 可执行文件的绝对路径。子 shell 退出时清理本轮临时产物。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/witnessed-statement.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 6aec5b0be4fcaf79c05ea641a7c0d5d603f21bc2 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-witnessed-statement.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" triumph.r12 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"

)
```
