# 追杀 R12 预填类别解除与本人核对

直接父提交 `b805f8df8cf660aee82732570be45f6d699ae4da`。候选新增 `/unified/?row=pursuit.r12` 一行，统一目录 72 行，独立局部参照 2 行。新包使用 `system-exploration/unified-12`，待原独审。正式池增量 0。

## 来源和授权边界

原表 `DC12:DI12`，大纲第 253 行。保留 10 个源动作、8 个短拍、2 条边及 1 份自愿协议。[映射](../../tools/story-migration/initial-association-comparison.mjs)核对原争议 `/fieldNegotiation/dispute/id` 与原热点，限定在本次离场材料的预填误关联。没有签署、款项、物品、人物迁移、司法处理或外部登记变更。

- `/actions/4 do-clean` 可作为第一步。在 `site0/point-site0-2` 把 `pursuit-r12-dispute` 从 `active` 改为 `released`。本次 `obligation-released` 事件是解除回执，含原关系、地点、对象、修订和结果 `clean`。
- `/actions/5 do-neutral` 在 `site1/point-site1-3` 独立实查。两项办理不限定先后。认人并开谈后，`/actions/6 do-check` 在 `site1/subject` 按原顺序出示 `[clean,neutral]`。核对事件回指两项真实修订。
- `/actions/8 agree` 另取本人同意，回执引用原关系、解除、实查及核对修订。此时仍在现场。玩家另行对本人执行 `/actions/9 send`，送还时再核验，成本 0。

## 种子 7 定向验收

固定旧 `legacy-v03/1` 与新 reader 逐命令换消费者冷读，核对各自原档字节、视图及现场回顾。Chrome 158 从统一目录进入，办理、实查、核对、同意和归档后关页续读。三条路线在两版 Node 和候选 Chrome 的结果一致。

| 顺序 | 撤类修订 | 凭证修订 | 核对修订 | 同意修订 | 归档修订 | 耗时／分数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 先查划改页再撤类 | 2 | 5 | 8 | 9 | 10 | 9／104 |
| 先撤类再查划改页 | 1 | 7 | 8 | 9 | 10 | 9／104 |
| 开谈、查凭证后回记录摊办理 | 8 | 6 | 10 | 11 | 12 | 11／100 |

- 两项材料齐备、未核对时仍可走 `/actions/7`。Chrome 续读修订 8 拒绝档，保留解除结果，核对、同意、送还均不可用。Node 另验未撤类的修订 7 拒绝档，回记录摊也不能补办。核对成功后原拒绝窗口关闭。
- 缺任一材料、未开谈、重复、错目标、错关系、调换或重复出示材料、删改事件修订均被拒。内存普通调查对照三条路线同分，但没有解除回执，换绑读回失败。
- 自然移动每次往返增加 2 时。第 30 时可发起撤类，第 31 时发起撤类或本人核对则在 32 时耗尽，无新增结果或同意。本人核对前只可到奇数时，同意前只可到偶数时。实跑 29 时核对、30 时确认、31 时零耗送还。
- 正轨取消送还确认零写入。实绘 D3 与欲望 R04 对照均通过，改动基准不改变结果画面。核对了 58 个模块的浏览器响应。
- 两次构建逐字节一致。父版 71＋2 的包、来源映射、绑定和槽键均保持。定向续读欲望 R06／R09／R12、潮流 R05 两线、邪教 R08、征战 R04、追杀 R06 和绝望 R12，续到归档与父版字节一致。欲望 R09 仍须先核对再解除。

## 固定 SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `f352d85f103caa4cfe8ad2cb8b4c8d85faadf0913e902d24c6a72e5ad3f77091` |
| 新隔离包 | `4a7966e5d1aae5c88625812c59aa48d42be197080a2898c3bb0d1a2f838819b1` |
| 来源映射 | `66a436a248b7d9d4538969129fef880e426071019985cae30e8940897565d76a` |
| 组合绑定 | `2f3460560c26cde1964b84883f34d01277baa092a722971c19877fd7f8ff9ec0` |
| 完整清单 | `b5de0b47accb4d87d2672d9ed10214036fac99e661cab84576d359628afd2a15` |
| 运行时 | `4c3dc097bd8c2182ff75da96617b789db551334bc4a3f0540689d3b88218ed32` |

## 复跑

用 Node 24 从仓库根目录执行。`CANDIDATE_DATA` 指向只读 `candidate-data`，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机绝对路径。旧包走 Node，新包走 Node 与 Chrome。[路线向量](../../tools/unified/routes.mjs)保留原顺序和回访顺序。

```sh
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/initial-association.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive b805f8df8cf660aee82732570be45f6d699ae4da dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-initial-association.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" pursuit.r12 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
```
