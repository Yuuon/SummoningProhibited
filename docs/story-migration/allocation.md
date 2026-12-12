# 绝望 R05「配给栈道」A · 现场备交与名额处置

本切片完整新增 **0**。默认隔离目录仍为 **107 完整＋2 局部**。构建时显式传入 `--allocation-witness` 后，从本机 `/unified/partial/` 选择本案。书签为 `/unified/partial/?case=despair-r05-allocation-witness`，独立槽绑定 `system-exploration / unified-40`。

固定[原表第 101 行](../节点大纲.md#L101)「剧情节点」`AI5:AO5`，旧包 `despair-r05-pack.json`，版本 `v04-despair-r05-s1`。按原动作 ID 生产 16 项可执行动作、16 组原对白及 14 条移动边。原 /16、/17 两份协议和 /18 送返仅保留来源指针。本人实收、同意、手动送还及结算留待后续。没有新建容量、背包、金额或人员。

## 现场记录

原序修订取种子 7。每笔耗时 1，回执分别记录办理热点、原发言人、事实来源、动作和固定包绑定。提交和冷读均核对现场与前序记录。

| 原动作 | 热点 | 原序修订 | 本次改变 |
|---|---|---:|---|
| /6 调拨 | 备付库司库官 | 5 | 现货已调拨，未验货 |
| /8 核封 | 席位调配官 | 7 | 原册全额民席独立核封保全 |
| /10 验货 | 栈道核验交割台 | 11 | 引用调拨 5，现货验讫备交，未实收 |
| /9 批准改拨 | 席位调配官 | 6 | 另一条路线，仅批准，未改挂 |
| /11 实际改挂 | 栈道核验交割台 | 10 | 引用批准 6，改配席位与随席补给，同时写入原席平民滞留记录 |

调拨或核封任一完成，改拨即不可批准。先批准则无法调拨、核封或验货。核封可早于调拨或晚于验货，验货不改变民席状态。两条路线均允许先办理再核身。认人后即可选择 /14 空头许诺，/15 另需调拨且排除改拨。两种拒绝都可继续补办，即使核封和验货已齐，原 /15 仍可选。

## 定向验收

- Node 逐命令与固定旧消费者比对，重建消费者后核实档字节、视图和现场回顾。Chrome 158 实跑保全原序、验货后核封、先核封、改拨原序、两次拒绝后补办、改挂后空头遭拒，关键办理和拒绝后关页续读。所有档均无本人实收、同意或送还。
- Chrome 和 Node 均沿原边补时。31 时分别启动五项办理，32 时均只记耗尽。改挂后再拒绝耗尽，以及 30 时开始改挂、31 时完成后移动耗尽，两种档冷读均保留滞留记录。
- 普通问话对照只在内存转换 /17 的可见条件，五项办理全部降成问话。旧读器与对照包可分别得到 92、90、90、74、84、72 分。对照缺少处置状态，替换同名事件均被拒。另验错源、错人、混用两路回执、伪造核封、删除滞留、重复办理及跨版本拒读。
- 两次技术构建逐文件相同。对直接父逐项比对原 107＋2 和三份旧技术样本的包、来源映射、固定绑定及槽键。另验异类 R05 原交割和欲望 R10 旧档冷续至归档，以及旧局部与技术样本活动档。

## 固定 SHA-256

| 对象 | 摘要 |
|---|---|
| 旧包 | `a2356a8feab891bee020ec9acd4ad952fba4465cb28b70045bacd5105984ba70` |
| A 技术包 | `a63c66d37a9938ad9bd982ec952ef4ec05d5ed960ca666fee6dff04a8b36c9e1` |
| 来源映射 | `e3cd14a6ddde9484962acc1ff73e7ea4cbb3cf806bad783e264cba98ccc0d774` |
| bundle | `02940bcf77b78483e72d02eb3e2dbb56574c354d0348905a51a2cc58d252b234` |
| 完整目录 manifest | `56f19307acd1fc2e48850857831c06c193e6e8b4bcf3fb0fec0764c98b34cfb8` |
| 运行时 | `0633d93936d894db657c67067a2df4ebe8a348043dce63384b3f2391a7f64304` |

## 复跑

从仓库根目录运行。`CANDIDATE_DATA` 指向固定原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别指向本机 Playwright 模块和 Chrome 可执行文件。路线见 [verify-allocation.mjs](../../tools/unified/verify-allocation.mjs)。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/allocation.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive d01c80189c3c22bfe57f104a8fe779ea79d93a9d dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" --protection-witness --pledge-witness --site-trial-witness
node tools/unified/build.mjs "$qa/normal" "$CANDIDATE_DATA" "$qa/reference"
for build in new repeat; do
  node tools/unified/build.mjs "$qa/$build" "$CANDIDATE_DATA" "$qa/reference" --site-trial-witness --pledge-witness --protection-witness --allocation-witness
done
diff -rq "$qa/new" "$qa/repeat"
cmp "$qa/normal/unified/manifest.json" "$qa/old/unified/manifest.json"
node tools/unified/verify-allocation.mjs "$qa/new" "$qa/normal" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
)
```
