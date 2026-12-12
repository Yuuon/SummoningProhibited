# 堕落 R04 安置与独立取证专项

> 以下为切片 A 在 `268aba2ffba4bb09cf73f79594ffa8e0bf18b228` 的历史验收。切片 B 的完整线与 A 并存时，请按[独立审理专项](independent-review.md)复跑。

父提交 `e66bd1a57dccbf7f29bdfd780078fe117106db2a`。默认目录保持 **104 完整＋2 局部**，完整新增 0。只有显式传入 `--protection-witness` 的临时构建在现有局部参照入口提供这份技术样本。选择 `/unified/partial/?case=fall-r04-protection-witness`，种子 7，固定读器 `unified-34`。完整目录没有 `fall.r04`。

## 切片边界

固定原表 CM4:CS4（节点大纲第 211 行），原包 `fall-r04-pack.json`、版本 `v04-fall-r04-s1`。保留原身份双证、开谈、六条移动边及原拒绝。下标从 0 开始。

| 原动作 | 现场 | 可核验结果 |
|---|---|---|
| /4 do-safe | site0 / point-site0-3 难民棚 | 1 时完成安置。无需资源、身份、开谈、勘验或取证承诺。回执含原动作、来源热点、地点、固定包与来源绑定、安置修订。 |
| /5 do-voice | site0 / point-site0-4 | 1 时独立取证。核验本局安置事件和回执，口供记录含取证来源、地点、安置修订和本次取证修订。安置可单独完成，取证后仍有效。 |
| /6 do-scene | site2 / point-site2-3 | 1 时独立勘验，保留原现场来源和地点，可先于安置。 |
| /8 do-refusal0 | site2 / subject | 认人开谈后、安置前可选。选后保留已有勘验，关闭安置、取证与后续勘验。安置后立即关闭拒绝窗口。 |

三处实查分别绑定原证据 /2、/3、/4 和各自原短拍。安置与口供来源分开，不推断同一身份或人员移动。独立审理 /7 留待后续，/9 本人同意和 /10 手动移送同列未实施。切片没有协议、送还地点或结局，无法在此验证结算画布或最终得分。

## 实测

Node 24.3.0、Chrome 158.0.8127.108。固定旧读器 `legacy-v03/1` 与新读器逐命令冷读各自原档，比对位置、时数、证据和阶段。Chrome 经隔离目录操作，六条路径共 16 次关页续读，逐步核对同一新构建的 Node 存档字节。

| Chrome 路径（跨地点按原边移动） | 冷续修订 |
|---|---|
| 2 → 4 → 5 → 3 → 6 → 0 → 1 | 2、3、9 |
| 2 → 3 → 0 → 1 → 6 → 回难民棚 → 4 → 5 | 7、9、10 |
| 4 → 6 → 5 | 1、3、5 |
| 开谈后回棚安置，未取口供即回本人处 | 8、9 |
| 开谈后勘验、拒绝，再回棚 | 8、9 |
| 先安置，原地图往返到 31 时再取证 | 1、31、32 |

Node 另验第 7 时早拒、第 8 时勘验后拒绝，以及安置、口供、勘验、拒绝四项从 31 到 32 时耗尽，均无当步结果。普通调查同名事实、重复、错地点、错来源、缺失记录、倒置修订、换绑均不能通过。对照父版 104＋2 的包和来源字节、绑定及槽键，复读凯旋 R12、堕落 R08、邪教 R11 送还前旧档并手动归档，另读两份原局部活动档。

| 对象 | SHA-256 |
|---|---|
| 固定原包 | `2e76a25e1255f8807cdfe6bcc64cc4e6ccd4835781a850424e1c58fb487362e5` |
| 技术包 | `ac01506d4fdc19c2a30a01e809929c480f03373e121559f62a9acbaf801f45eb` |
| 来源映射 | `8b2f9f4b0d71806f79df73ad6165ced23795594ac38ed7f6be51b676b163da65` |
| bundle | `a3379c7fd4801db89e0d8844304a1dbeeff560c050b500aa777267ff327d590d` |
| 完整目录 manifest | `97d33385373f577469baf9fff53b6879dfe391363f059d2097f4d7a78549156c` |
| 两种构建共用运行时 | `c6866d2454831f527ecfed49a405711f2736fe377a99d4823b9a7bdea798ad24` |
| 正序取证后修订 3 存档 | `9a8c4969aa2cd8daa6b0df09b20cbe342340ddf4708efa75a516600ae5599a95` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别为本机 Playwright 模块与 Chrome 可执行文件的绝对路径。子 shell 退出时清理本轮临时产物。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/witness-protection.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive e66bd1a57dccbf7f29bdfd780078fe117106db2a dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/technical" "$CANDIDATE_DATA" "$qa/reference" --protection-witness
node tools/unified/verify-witness-protection.mjs "$qa/technical" "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
)
```
