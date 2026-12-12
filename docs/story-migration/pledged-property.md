# 迷途 R05「旧摊押物」切片 A 验收

直接父 `8904cb5db13658f72e09beb8d90b0b85f928485c`。默认目录仍为 **105 完整＋2 局部，完整新增 0**。本切片只在带 `--pledge-witness` 的构建中通过 `/unified/partial/?case=lost-r05-pledge-witness` 进入。种子 7，固定读器 `unified-36`。

## 固定来源与范围

原表 BG5:BM5（节点大纲第 152 行），原包 `lost-r05-pack.json`、`v04-lost-r05-s1`。按原动作下标保留 10 个可执行动作、9 组短拍、2 条移动边。下列办理每项 1 时。

| 节点 | 原现场 | 效果与边界 |
|---|---|---|
| /3 → /7 | 旧摊 `point-site0-2` | 抵押原物以固定包、原争议 ID、赎回动作标识。核实抵押来源后赎回，保存来源修订。已赎待交时不指定持有人。 |
| /8 | 账房 `subject` | 已核身、开谈且有本次赎回回执，交还同一原物，记录本人持有及前序修订。 |
| /5 → /6 | 账房雇主 `point-site1-2` → 结清单 `point-site1-3` | 由原发言锚点确定签署人，签认入口保留在结清单。签认引用问明条件的修订，仅使约定可执行结清。 |
| /9 | 账房本人 | 认人开谈后且既未签认也未交还时可拒绝。拒绝后保留已发生的事务，回访无法恢复成功线。 |

`/10 agree`、`/11 send` 仅在来源映射中登记为未开放。无自动履约、付款、额外物品、没收或强制处置。两项办齐后仍无本人同意、携物离场、结案或评分。完整路线与结算画布留给 B。

## 专项结果

Node 24.3.0 与固定旧读器 `legacy-v03/1` 每步重建消费者、冷读各自原档和视图，逐步比对位置、时数、事实与阶段。Chrome 158.0.8127.108 通过局部入口跑 8 条路径，20 次关页续读，逐步比对同构建 Node 档摘要。

| 路径 | 赎回／本人收回／雇主签认修订 | 停止时数 | 实测 |
|---|---|---:|---|
| 先交还再问条件签认 | 3／8／10 | 10 | Node、Chrome |
| 先签认再交还 | 3／10／9 | 10 | Node、Chrome |
| 签认后回旧摊赎回 | 10／12／5 | 12 | Node |
| 开局赴账房先签 | 7／12／3 | 12 | Node、Chrome |
| 交还后往返再签 | 3／8／12 | 12 | Node、Chrome |
| 未赎回催走、已赎问明条件后催走 | 未赎／已赎待交 | 7、9 | Node、Chrome |

- Node 沿原边往返至 31 时，分别提交赎回、签认、交还、拒绝、签后交还、交还后签认。均在 32 时耗尽，无当步结果，保留先前记录。后两项通过 Chrome 冷续复验。另验两项办齐后往返耗尽。
- 身份双证与签认条件分别核验。普通调查对照能取得同名事实，但不能替换任一事务。伪造签署人、办理热点、持有人、原物标识、历史和回执修订，跨包、跨版本或跨顺序替换均被拒绝。
- 旧 105＋2 与既有堕落 R04 安置技术样本逐项核对包、来源映射、绑定和槽键。以凯旋 R06、绝望 R07、凯旋 R04、邪教 R05、堕落 R04 的父版档冷续至原归档，另核两份局部档及安置样本。原物单独启用及与安置样本并存时的原物包与映射字节一致。

## SHA-256

| 对象 | 摘要 |
|---|---|
| 固定原包 | `a4ea3cd77a942382aec4c99a167572ead6065ca269a23d00166c43fbed1bb4a0` |
| A 技术包 | `98d1fd2e0c3ba4c9426943b69379fac1be8f579259643636fb4f93b972d30ea8` |
| 来源映射 | `976979f514529ff74699be27e1e47e90b8476e3ff05b928d2fe701b3c4fcb61e` |
| bundle | `4aeaa13517ba5da46d3a800e6ea0c56b890670456485944efd7df87801398790` |
| 完整目录 manifest | `c128d1d14c867cc51bf94a72c828347d4fa12882143ff555045b86a58378b240` |
| 运行时 | `b43e7396dfb890a9bf595c20b598ee84011fe6dfd77f7d8cdee260b2a93f1a71` |
| 主轨修订 10 存档 | `65c56d401b272e86018b695da993b4d6a8198ecebb12a46b7b05fe79f149d757` |

## 复跑


从仓库根目录运行。`CANDIDATE_DATA` 指向原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别为本机 Playwright 模块与 Chrome 可执行文件的绝对路径。子 shell 退出时清理本轮临时产物。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/pledged-property.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 8904cb5db13658f72e09beb8d90b0b85f928485c dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" --protection-witness
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/technical" "$CANDIDATE_DATA" "$qa/reference" --pledge-witness --protection-witness
node tools/unified/verify-pledged-property.mjs "$qa/technical" "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
)
```
