# 堕落 R08《假令真印》隔离验收

从 `69ab76cb632c4777bf44ed944e220d9232caf542` 增加一行 `fall.r08`。候选目录 102 完整、2 局部，新增行待独审。入口 `/unified/?row=fall.r08`，种子 7，读器 `unified-31`。

## 固定来源与边界

原表 CM8:CS8（节点大纲第 215 行），候选原包 `fall-r08-pack.json`，`v04-fall-r08-s1`。草案 `fall-r7-8-9-draft.md` 第 15–23 行仅作对照。原包 12 个动作、6 条边、10 个短拍。下标从 0 开始。

- /4、/5 在庭审处分别查权限和移交链，/6 在账房查非公开细节。主轨实查修订依次为 6、7、4。调查顺序可变，/7 向已认明并开谈的本人按 `power, chain, secret` 原序提交三项。修订 10 取得私验记录。
- /8 在同一 `site2/subject` 执行出庭，修订 11 写入 `subject-testified` 与 `testimonyReceipt`。回执引用实查来源及修订、核身、开谈、私验、原动作与包绑定。/evidence/6 是本人出庭结果，短拍沿用原调查员叙述。
- /10 另取本人同意，修订 12 的事件和回执绑定私验及出庭修订。/11 玩家确认手动移送，重验同一链条，修订 13 归档。取消确认零写入，确认耗时 0。只记录原作证及自愿移送，不增加裁判、处罚、公开登记或强制结案。

## 专项结果

旧 `legacy-v03/1` 与候选逐步换新消费者比对存档字节、视图和现场回顾。Chrome 158 从隔离目录操作实际热点，私验、出庭、同意和归档分别关页续读。主轨 Chrome 与 Node 归档摘要相同。

| 路线 | 修订 | 时 | 分 |
| --- | ---: | ---: | ---: |
| 先查非公开细节，再查权限和移交链 | 13 | 12 | 98 |
| 先开谈，反序核查后补非公开细节 | 15 | 14 | 94 |
| 私验后离开庭审处再返回 | 15 | 14 | 94 |
| 30 时同意，31 时手动移送 | 32 | 31 | 60 |

- 三种缺件均可补办。私验前、私验后选公开身份分别在第 7、11 时拒绝，冷读往返仍不能继续。出庭后关闭原拒绝。31 时分别提交私验、出庭、公开身份或同意，均在第 32 时耗尽，仅保留此前结果。
- 固定普通询问对照同为 98 分，只有 `researched` 取得同名 `court`。替换出庭事件或换绑该档均失败。另验少件、重件、乱序、错主体、异地、重复、错来源修订、错包和篡档。
- 四条成功路线与欲望 R04 办理对照验证真实 D3 画布。更改内部基准后结果不变，页面和无障碍文本不显示基准。主轨显示 98 分、12/32 时、余 20 时。
- 两次构建逐文件相同。父构建 101＋2 包和映射原字节、固定绑定、槽键均保留。异类 R04、潮流 R08、迷途 R09、堕落 R06/R10、欲望 R08 各取五处父档冷续，归档字节一致。

## SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `ae1ca998e6dcd3e0b59f95ec934ff905011026808115b252aea00d0f09854708` |
| 普通询问对照包 | `7f8c58509ddf2c9576709ef00cb87bea3355ee0b72e754cbfbd59b354ca8784f` |
| 候选包 | `cd5fe42733346fa7e2a2356f5f27617d75d9588fb1c7ae0e527bb8b07647a2e3` |
| 来源映射 | `d15a5436b8d5404074fa68ba4f452f3c1c55d837bd21a46dc21bad7382c9d2ef` |
| bundle | `5576f7a3b0ea96d724f6c8164f56bc7469486a3597d241d053ada716fcc03112` |
| 完整目录 manifest | `f524b65acd92acb03701e513e7a49df70267567c207148520fa4b0bc1619da0d` |
| 运行时 | `fd400d6e0aea98f6bfb76f4cc513d1d82535a1c3989eb8e493b9bec246834269` |
| 模块指纹清单 | `c858efbb31bf8c5704d0b3e74093d082379e59171c2ef47981d805fe9fce8656` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别为本机 Playwright 模块与 Chrome 可执行文件的绝对路径。子 shell 退出时清理本次临时产物。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/subject-testimony.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 69ab76cb632c4777bf44ed944e220d9232caf542 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-subject-testimony.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" fall.r08 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"

)
```
