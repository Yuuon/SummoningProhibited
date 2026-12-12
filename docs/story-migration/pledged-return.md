# 迷途 R05「旧摊押物」整案 B 验收

直接父 `225cd3679468af0234335097d7a8a9036564967e`。统一隔离目录增加 `lost.r05` 一行，候选为 **106 完整＋2 局部**。在 `/unified/?row=lost.r05` 选择种子 7。整案的 caseId 与 configId 均为 `lost-r05-comparison`，版本 `lost-r05-comparison-1`，读器 `unified-37`。

## 来源和事务

原表 BG5:BM5 第 152 行，原包 `lost-r05-pack.json`，版本 `v04-lost-r05-s1`。保留 12 个动作、2 条移动边、10 组短拍。原物及签署依据见 [切片 A](pledged-property.md)。

- 雇主 `point-site1-2` 说明条件后，在结清单 `point-site1-3` 办理签认。签认与赎回、交还可交叉进行。赎回后须先由已核身、已开谈的本人实际收回原物。
- `/actions/10` 依原 `/fieldNegotiation/agreements/agree/receipt/summary` 在账房一次结清并取得本人同意，共 1 时。核验签署人、办理点、条件、原物、持有人和各次事件。签单或交还单独完成均不履约。
- `/actions/11` 由玩家确认，0 时。重验同一约定与持有关系，仅一件原物随本人离场。无玩家库存、金额、付款人、没收、强制或额外动作。

## 专项证据

Node 24.3.0 用固定 `legacy-v03/1` 与 B 逐命令新建消费者冷读，比较各自原档字节、视图与现场回顾，并对照位置、证据、耗时及终局。Chrome 158.0.8127.108 通过隔离目录完成下表全部路线。每条在赎回、交还、签认、同意及归档后关页续读，终档与 Node 字节一致。

| 路线 | 赎回／交还／签认修订 | 履约同意／送还修订 | 耗时／分 |
|---|---|---|---|
| 先交还再签认 | 3／8／10 | 11／12 | 11／100 |
| 先签认再交还 | 3／10／9 | 11／12 | 11／100 |
| 签后回旧摊 | 10／12／5 | 13／14 | 13／96 |
| 先赴账房签单 | 7／12／3 | 13／14 | 13／96 |
| 交还后往返再签 | 3／8／12 | 13／14 | 13／96 |
| 办齐后沿原边往返至 30 时 | 3／8／10 | 31／32 | 31／60 |

- 开谈后未赎催走、已赎且问过条件再催走，分别于 7、9 时拒绝。Chrome 冷读仍保留相应状态。Node 验证回访不能恢复。签认、交还任一完成即关闭拒绝窗口。
- Node 验证 31 时开始赎回、签署、交还、拒绝、已签后交还、已交还后签署均耗尽且不写当步结果。另验两项办齐后 30 时改走往返耗尽。Chrome 复跑最后三种。办齐后只能在偶数时开始同意，未改档构造 31 时同意。
- 普通调查对照也能得到 100 分。将其历史代入 B，或伪造签署人、来源、同意依据、持有人、原物标识、交叉修订，均无法授权。重复原物离场的冷档拒读。
- Chrome 主轨取消送还零写入，随后仍可确认。真实 D3 画布显示最终评价、实耗和预算，改变内部基准不改变绘制。专项 JSON 取 `completed[].settlement`，顶层 `d3` 另属欲望 R04 的专测。
- 父版 105＋2 包、来源映射、绑定、槽键逐项一致。冷续五条代表整案、两份局部及既有技术样本。A 的 `--pledge-witness` 继续用 `unified-36` 和独立槽，Chrome 重走 8 条技术路径均无结案授权。无自动迁档。

## SHA-256

| 项目 | 摘要 |
|---|---|
| 原包 | `a4ea3cd77a942382aec4c99a167572ead6065ca269a23d00166c43fbed1bb4a0` |
| B 包 | `c48c540dd56b281a1d70a7ac64c573d0488113de3f41ffefcdb0b655bcca4624` |
| 来源映射 | `dc4c84b2560590555700a2e2bd67d0edd1bf444da8d067c02ad9ba7bea82e94a` |
| bundle | `74c7920745f81d7c6561c4b1ec00f6b1786af11f3bca0a39ab83ff6c202fca3a` |
| 完整目录 manifest | `98a8d0e507cdcc522cbd7e7fc6ea7486824cf38cfbc17d11fc17e8a86d8a4cf4` |
| 运行时 | `32e36b1fc0d30015d49840ae3314243a1750c8df7a476c3d8e7329cd1b59944f` |
| 主轨终档 | `e437a7c62f7112bbab37f50c837fe96605c0eaad1555d0e00162676292c066a3` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向获准只读的原包目录，`PLAYWRIGHT_MODULE` 与 `CHROME` 为本机模块和应用可执行文件的绝对路径。原物专项同时调用 B 的旧读器对照。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/pledged-return.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 225cd3679468af0234335097d7a8a9036564967e dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" --protection-witness --pledge-witness
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/technical" "$CANDIDATE_DATA" "$qa/reference" --pledge-witness --protection-witness
node tools/unified/verify-pledged-property.mjs "$qa/technical" "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" lost.r05
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"
)
```
