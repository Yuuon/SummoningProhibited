# 绝望 R05「配给栈道」B · 现场实收与本人同意

本切片完整新增 **0**。默认隔离目录仍为 **107 完整＋2 局部**。构建时显式传入 `--allocation-delivery`，从本机 `/unified/partial/?case=despair-r05-allocation-delivery` 进入，固定 `system-exploration / unified-41`。[A 技术样本](allocation.md) 仍用独立的 `unified-40` 槽，仅可办理到备交与名额处置。B 的手动送返用于技术复验，正式隔离目录登记与整案终验留给 C。

固定[原表第 101 行](../节点大纲.md#L101)「剧情节点」`AI5:AO5`，原包 `despair-r05-pack.json`，版本 `v04-despair-r05-s1`。两个协议均在 `reg-walkway` 办理。交割哨官 `walkway-warden` 锚定 `hs_walkway_handover_post`，受领本人为 `hs_target_hero`。每份协议的短拍、资产描述及回执各自回指原节点。交割只记录原有资产种类，无金额、背包或新增人员。

## 两条协议

种子 7。本人已核身、开谈后，原协议动作耗时 1，同一修订写入独立的 `transaction` 与 `consentReceipt`。/18 复核协议、办理人、受领人、原席状态与全部前序记录，由玩家手动送返，耗时 0。

| 协议 | 原序依据修订 | 实收与同意 | 手动送返 | 耗时／分 |
|---|---|---:|---:|---:|
| /16 保全 | 调拨 5、核封 7、验讫备交 11 | 12 | 13 | 12／92 |
| /17 改拨 | 批准 6、实际改挂及原席滞留 10 | 11 | 12 | 11／74 |

- 保全时本人实收便携补给、足额酬金现银与可即时兑现契书，腾出栈道席位。验货和核封互相独立。验货后核封、核封后调拨均为 13 时 90 分。
- 改拨获批后，/17 列入可见动作，现场按原交谈规则显示禁用的“条件不足”。实际改挂后才能交付撤离席位号牌和随席口粮包。滞留记录在交付、送返、耗尽和冷读后均保留。
- /14 可早于开谈。/15 在验讫和核封均齐备时仍可选。两次拒绝后补办为 16 时 84 分，改挂后遭拒再交割为 12 时 72 分，保全齐备后遭拒再交割为 13 时 90 分。

## 定向验收

- 固定旧读器和 B 每步均用新消费者冷读，核对字节、视图与现场回顾。Chrome 从局部入口执行上述七条及四条近限路线，核对关键步骤关页续读、取消交割或送返零写入、确认一次写入、结算画布及实际加载模块摘要。
- 沿原地图补时。两协议 30 时启动、31 时送返分别为 54 和 34 分。31 时启动均在 32 时耗尽，无实收和同意，保留原处置。
- 同分问话对照没有处置与实收回执。错源、伪造核封、批准代改挂、删除滞留、交换协议、删回执后重复发放均被拒绝。
- 两次技术构建逐文件一致。对父版本逐项核对原 107＋2 和四份技术样本的包、来源映射、固定绑定与槽键。另核 A 两路存档，旧局部和技术样本活动档，异类 R05、欲望 R10 续读至归档。

## 固定 SHA-256

| 对象 | 摘要 |
|---|---|
| 旧包 | `a2356a8feab891bee020ec9acd4ad952fba4465cb28b70045bacd5105984ba70` |
| B 技术包 | `e741026e3d7ebbd858a983574f5c7d735a23b03e3d256415a312c2c6e42435a5` |
| 来源映射 | `f713f6a5bb39be949eef0c4b2d6db2f2f0e5aa20af52312f9bff41e1168b0b3d` |
| bundle | `57acd708c1379f7583c1dbdbd5f803350d368a8496cb4a92187264a7fa7b531b` |
| 运行时 | `2dcf8b691b7f2dcb21cf1446465bb49a450edf7f8f2f9b7db1b498e9a30f8589` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向固定原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别指向本机 Playwright 模块和 Chrome 可执行文件。路线见 [verify-allocation-delivery.mjs](../../tools/unified/verify-allocation-delivery.mjs)。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/allocation-delivery.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive f1ff681a31d2537663434c6137d3eba6ab91d673 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" --protection-witness --pledge-witness --site-trial-witness --allocation-witness
node tools/unified/build.mjs "$qa/normal" "$CANDIDATE_DATA" "$qa/reference"
for build in new repeat; do
  node tools/unified/build.mjs "$qa/$build" "$CANDIDATE_DATA" "$qa/reference" --site-trial-witness --pledge-witness --protection-witness --allocation-witness --allocation-delivery
done
diff -rq "$qa/new" "$qa/repeat"
cmp "$qa/normal/unified/manifest.json" "$qa/old/unified/manifest.json"
node tools/unified/verify-allocation-delivery.mjs "$qa/new" "$qa/normal" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
)
```
