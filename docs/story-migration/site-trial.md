# 欲望 R10「登记区之外」A · 现场环境核验和试转

本轮只交付技术见证，完整新增 **0**。默认目录保持 **106 完整＋2 局部**。构建时显式传入 `--site-trial-witness` 后，从本机 `/unified/partial/` 选择「欲望 · 登记区之外」，书签为 `/unified/partial/?case=desire-r10-site-trial`。技术包绑定 `system-exploration / unified-38`，使用独立的局部槽。

固定原表为「剧情节点」`BO10:BU10`，见 [节点大纲第 174 行](../节点大纲.md#L174)。原包 `desire-r10-pack.json`，版本 `v04-desire-r10-s1`。源动作按 ID 对应，保留 9 项可执行动作、8 组短拍和 6 条移动边。原 `/9 agree` 与 `/10 send` 仅留来源指针。试转使用原自愿送还规则中的本人和地点，技术包的同意方案、送还地点、回执和结局均为空。整案接入、同意后取消与送还、结算画布留给 B。未实现拒绝后的强制处置。

## 现场裁决

下表修订取种子 7 的原序。每步各 1 时，最后一步一次完成试转及停止。

| 原动作 | 现场 | 事件 | 修订与依据 |
|---|---|---|---|
| /4 撤追踪 | site1 / point-site1-3 | `tracking-released` | 8，退路追踪已撤 |
| /5 实测范围 | site1 / point-site1-3 | `contract-range-checked` | 9，引用 8 |
| /6 核实中立地点 | site2 / point-site2-3 | `return-site-checked` | 11，引用 9 |
| /7 试转并停下 | site2 / subject | `field-trial` | 12，引用 8、9、11 和核身 5、开谈 6 |

前三步仅按原顺序依次办理，均可早于收集身份材料。试转要求现场本人已核身、已开谈，核对原地点与绑定包的前序事件，结果为 `stopped=true`、`returned=false`。没有另加本人出示材料、设备、收费或新地图。原拒绝仅在开谈后、试转前可选。实际拒绝保留已取得的环境记录，离场再回也不能继续。

## 定向复验

- Node 和 Chrome 都从公开动作进入，覆盖原序、环境先于认人、环境先于两项身份材料、试转后回访，分别在 12、10、13、12 时停留探索。早拒为 7 时，核实地点后迟拒为 10 时。逐步比对存档，Chrome 在关键修订关页后从同槽续读并核实响应模块摘要。
- Chrome 另跑两条近限路线。30 时试转在 31 时停下，31 时试转在 32 时耗尽。Node 逐项检查从 31 时开始执行 /4 至 /8 均只记耗尽，既有记录保持。29 时试转可在 30 时停下。
- 旧固定消费器与普通调查对照才继续执行原同意与送还。四线分别为 13 时 96 分、11 时 100 分、14 时 94 分、13 时 96 分。对照包仅产生同名调查结果，替换技术包任一阶段的事件均被拒。另测同一修订错源、同步伪改事件及回执、缺前置、重复和跨绑定拒读。
- 对直接父逐项比较默认 106＋2 及两份旧技术样本的案包、来源映射、固定绑定、槽键。冷读旧档并续完迷途 R06、R09、R05，另验两份默认局部和两份旧技术样本的活动档。

## 固定 SHA-256

| 对象 | 摘要 |
|---|---|
| 原案包 | `70e2339dc1127edf462859dc090ca80b7961031f69f9bc30047678975756c612` |
| A 技术包 | `3f4e386c7de72286d1d24714c60fb6229352cc63bd3983ebe650878976694a3b` |
| 来源映射 | `c6bbf23e4eddd7a83eefa7739ae2d4ea402901fdc638fda69f4a0dc6839b3271` |
| bundle | `69a1b34dea2319e0e045afc05d87cedfa1191d5425769d481b055e777922e725` |
| 完整目录 manifest | `98a8d0e507cdcc522cbd7e7fc6ea7486824cf38cfbc17d11fc17e8a86d8a4cf4` |
| 运行时 | `5dd6790299a809d963cf51efcdf83c4aff2ff668f58f22a623959a4cc2bad9bf` |
| 原序试转后存档 | `7924239e38072e98f0f8173acc11feb283eb3062ad86fd95fc759bb59b04ff5f` |

## 复跑

在仓库根目录运行。将 `CANDIDATE_DATA` 指向固定原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别指向本机 Playwright 模块和 Chrome 可执行文件。回归构建另开两个旧技术样本开关。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/site-trial.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive dbc17b02a7b448d87fcdd4bbb59bab452a312fa8 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference" --protection-witness --pledge-witness
node tools/unified/build.mjs "$qa/normal" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference" --site-trial-witness --pledge-witness --protection-witness
node tools/unified/verify-site-trial.mjs "$qa/new" "$qa/normal" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME"
)
```
