# 绝望 R05「配给栈道」C · 统一隔离目录

从本机 `/unified/` 选取「配给栈道」，或打开 `/unified/?row=despair.r05`。两个协议共用一个原表行和一个 `despair-r05-comparison` 包。候选共 **108 完整＋2 局部**。[A](allocation.md)、[B](allocation-delivery.md) 仍为显式启用的技术样本，各用原 `unified-40`、`unified-41` 绑定。完整行使用 `unified-42` 和独立槽，三者不迁档。

[原表第 101 行](../节点大纲.md#L101) `AI5:AO5` 对应 `despair-r05-pack.json`，版本 `v04-despair-r05-s1`。专项逐项核对 19 个动作及对白组、5 个现场、14 条移动边、案卷卡片和关系。沿用 B 的交割规则，完整包另将原 `/actions/18` 和 `/fieldNegotiation/returnRule` 绑定到栈道本人。

## 协议与验收

种子 7。表中办理步骤列出实际修订号。交割用 1 时，同一修订分别写实收与本人同意两份回执。送还前复核两份回执及前序记录，由玩家另行确认，耗时 0。

| 协议 | 办理步骤 | 实收与同意 | 送还 | 时／分 |
|---|---|---:|---:|---:|
| /16 保全 · optimal | 调拨 5、核封 7、验货 11 | 12 | 13 | 12／92 |
| /17 改拨 · other | 批准 6、改挂 10 | 11 | 12 | 11／74 |

- 先验货后核封、先核封后调拨均为 13 时 90 分。改拨获批后，开谈时可见禁用项「条件不足」，实际改挂才可交割。原席滞留在送还、耗尽、冷读后均保留。
- 两次拒绝后补办、改挂后拒绝再办、保全材料齐备后拒绝再办，依次为 16 时 84 分、12 时 72 分、13 时 90 分。
- 从完整目录实走以上七条及四条近限路线。两协议从 30 时开始均可在 31 时手动送还，从 31 时开始均在 32 时耗尽，无实收和同意。逐步重建消费器，Chrome 关键节点关页续读，取消交割和送还均零写入。核对实际加载模块、D3 结算绘制和无障碍文本。
- 同分问话对照缺少真实处置记录。交换办理顺序伪造前序、串用两协议回执、删除滞留、替换技术档绑定均被拒绝。
- 与 B 提交逐项比对原 107 完整、2 局部及 5 份技术样本的包、来源映射、绑定和槽键。另验 A、B 两路及异类 R05、欲望 R10 等代表旧档。

## 固定 SHA-256

| 对象 | 摘要 |
|---|---|
| 原包 | `a2356a8feab891bee020ec9acd4ad952fba4465cb28b70045bacd5105984ba70` |
| 完整包 | `e5cdbf17f0395737f075c2a95750c911a461591454e9c5e5ba48c4595ef9241b` |
| 来源映射 | `79031261a7be045802c50a0f9936ed52ca63ffefa8e88e070cc4e9227d04e83a` |
| bundle | `d01f7d94907c042ff74361128367be442391d053d949189b55d73bba2f1e3509` |
| 完整目录 manifest | `959783c146cc6f147f6d9727a73c5d55a388d6637b336377cb02731c7b114b1b` |
| 运行时 | `e5a1e6783ae5a5cc91645b512617878527df27105f188ff5f12d5b1aab728224` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向固定原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 为本机模块入口和浏览器可执行文件的绝对路径。[专项](../../tools/unified/verify-allocation-delivery.mjs) 的 `--catalog` 从默认构建打开完整目录，另建含样本的构建比对旧档。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/allocation-return.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive 2cd51845e3eee9eba57469aaf62132a2f50a2d54 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
for build in normal repeat; do
  node tools/unified/build.mjs "$qa/$build" "$CANDIDATE_DATA" "$qa/reference"
done
diff -rq "$qa/normal" "$qa/repeat"
set -- --protection-witness --pledge-witness --site-trial-witness --allocation-witness --allocation-delivery
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" "$@"
node tools/unified/build.mjs "$qa/samples" "$CANDIDATE_DATA" "$qa/reference" "$@"
cmp "$qa/normal/unified/manifest.json" "$qa/samples/unified/manifest.json"
node tools/unified/verify.mjs "$qa/normal" "$qa/selected.json" despair.r05
node tools/unified/verify-allocation-delivery.mjs --catalog "$qa/samples" "$qa/normal" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
)
```
