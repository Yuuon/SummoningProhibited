# 异类 R04《护属拒征》隔离验收

父提交 `aa7158c369af2e18723e64d07705c44e3d0c5ca0`。仅新增 `outsider.r04`，原表 S4:Y4（节点大纲第 66 行），入口 `/unified/?row=outsider.r04`，种子 7。候选目录 101 完整、2 局部，新增一行待独审。

## 来源与回执

固定原包 `outsider-r04-pack.json`（`v04-outsider-r04-s1`）有 17 个动作。下表采用原动作的零基下标。主轨的扣押册 /5、门防调令 /3 分别在修订 6、4 实查。三个现场动作各花 1 时，均可先于认人和开谈。

| 原动作 | 现场热点 | 证据来源 | 发言短拍下标 | 主轨结果 |
| --- | --- | --- | ---: | --- |
| /6 | hs_detention_guards | muster-detention-guards | 1 | 修订 8 凭原册解除扣押 |
| /7 | hs_safe_exit_post | muster-safe-exit-post | 0 | 修订 9 凭原册和修订 8 确认全员安全撤离，仅记录集体结果 |
| /9 | hs_minister | muster-minister-confront | 2 | 修订 10 引用修订 9，凭原册和独立调令对质 |

本人同意 /15 要求两项实查、三项结果及其对应回执，修订 13 写入三次办理修订号。玩家另行向本人送还 /16，重验回执后在修订 14 归档，耗时 0。取消确认零写入。

保留原包四个可恢复拒绝。/8 可早于认人，/12、/13、/14 按原材料条件在认人后开谈前也可选。即使三步已经办完，仍可能选到与进展不符的原拒绝台词。拒绝仅增加原陈述，既有办理结果保留，可继续取得同意。

## 定向实测

旧 `legacy-v03/1`、新 `unified-30` 逐步冷读，Chrome 从隔离目录进入，分别在办理、拒绝、同意和归档节点关页续读。路线见 `tools/unified/routes.mjs`。

| 路线 | 归档修订 | 时 | 分 |
| --- | ---: | ---: | ---: |
| 三步先于核身 | 14 | 13 | 96 |
| 先确认安全，仅凭原册被拒后回查调令 | 17 | 16 | 90 |
| 四拒后恢复，分别在开谈后办理前、开谈前、办理后触发 | 各 18 | 17 | 88 |
| 按原数组顺序执行全部 17 个动作 | 20 | 19 | 84 |
| 34 时同意，35 时手动送还 | 36 | 35 | 52 |

- 合法移动至 35 时分别执行 /6、/7、/9、/8、/12、/15，均在第 36 时耗尽，保留此前状态，无当步结果或授权。
- 将三步均降为普通询问的对照也得 96 分，只有 `researched`。替换阶段历史或换绑该档均不能取得新版授权。另验缺证、错人、倒序、重复、错来源、篡改回执和同意修订。
- Chrome 七条路线及欲望 R04 真办理对照通过 D3 画布检查。改变内部基准后结果画面一致，页面和无障碍文本不露基准。
- 与父构建逐项比对原 100＋2 的包、来源映射、绑定与槽键。凯旋 R04、潮流 R08、绝望 R08、异类 R06、改革 R06、欲望 R11 各取五处父档冷续至归档，核对原字节。

## 固定 SHA-256

| 对象 | 摘要 |
| --- | --- |
| 原包 | `7a9aef07ebdd8b431c261df0f23bb1548615f55bf574d6299b4724447ece7d67` |
| 隔离包 | `3c0e3dacac9ea4b8ee40f7b6255df457db687743062f3763d95a92f9f08a413e` |
| 来源映射 | `e16bcda2f459cf6c5cc446f48b5cf7fa4ee807a8175340c97db0273c1ebeacfe` |
| bundle | `632c320264fb6a5d0aabb69fc22111c0187ec8e02395ef4500875ee158de6bb6` |
| 完整目录 manifest | `1901758d5a8a2b162154b517f2b82ab66cff37b09c45d85c1fb0fef406a9915e` |
| 运行时 | `29e9318b6d60e661791a4f501bb5cb8fa27140d8723c561c617d72781b1e8e04` |
| 模块指纹清单 | `c83a8d7c2d6abc9f4f8ec56a2973ea7601279a1a42061a26bcc3d8b45ab93136` |

## 复跑

从仓库根目录运行。用 `CANDIDATE_DATA` 指向获准读取的原包目录，`PLAYWRIGHT_MODULE` 和 `CHROME` 分别为 Playwright 模块和 Chrome 可执行文件的绝对路径。以下命令在独立子 shell 中运行，退出时只清本次临时目录。

```sh
(
set -eo pipefail
qa=$(mktemp -d "${TMPDIR:-/private/tmp}/protected-review.XXXXXXXX")
trap '/bin/rm -rf "$qa"' EXIT
export TMPDIR="$qa"
mkdir "$qa/reference" "$qa/baseline" "$qa/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa/reference"
git archive aa7158c369af2e18723e64d07705c44e3d0c5ca0 dist tools docs | tar -xf - -C "$qa/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa/legacy"
node "$qa/baseline/tools/unified/build.mjs" "$qa/old" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/new" "$CANDIDATE_DATA" "$qa/reference"
node tools/unified/build.mjs "$qa/repeat" "$CANDIDATE_DATA" "$qa/reference"
diff -qr "$qa/new" "$qa/repeat"
node tools/unified/verify-protected-review.mjs "$qa/new" "$qa/old" "$qa/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa/new" "$qa/node.json" outsider.r04 desire.r04
node tools/unified/verify-browser.mjs "$qa/new" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa/node.json" "$qa/chrome.json"

)
```
