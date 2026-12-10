# 固定 world 案包整轮验收

隔离房间 `room-field-3` 显式使用 `system-exploration` reader `world-9e490e8`。验收从 Git 提交 `9e490e804e51eddba51768071e4f08c94aab2ce9` 提取生产器、数据和 reader，检查 reader SHA-256 为 `30921644469903b16dc6b5924bf426ef9ad6a4f40e8cd289352ebaae5ea17168`。五案保留各自生产器的 `bundleSha256`，校验生成包与动作映射。征战和迷途路线取自固定提交 `af1a20e2a2e67a0dac75037826882e1761050104`。

在 B2 树根使用 Node 24、Playwright Core 和 Chromium 运行。第一个参数指向获审候选源目录，生产器会核对输入摘要。三个 Git 快照、案包和浏览器 profile 存放在本轮 `TMPDIR` 下，脚本退出时清理。Chromium 使用独立 profile，通过测试页调用公共槽，用 Web Crypto 校验取得的包字节。

```sh
node tools/fixed-case/verify-world-round.mjs \
  ../SummoningProhibited-story-completion/docs/story-drafts/candidate-data \
  /absolute/path/to/playwright-core/index.mjs \
  /absolute/path/to/chromium
```

## Seed 7

| 实际关序 | 关种子 | 行动时／分 |
| --- | ---: | ---: |
| 征战 R05 | 266108690 | 16／86 |
| 凯旋 R06 | 3002305430 | 13／88 |
| 王道 R04 | 1741702388 | 10／90 |
| 迷途 R04 | 1030470827 | 17／90 |
| 绝望 R04 | 3134562008 | 13／92 |

每关空箱、关内时钟从零开始。核对已认定对象的本人签收，在手动送还前后分别冷读并逐项比对状态和公开视图。第五关进入结算时钱包为 0，确认回房一次入账 15，得到 rev 79 和下一轮种子 31。重放原回房提交和用当前修订再次提交均不写档。

兼容对照从冻结的 B2 父提交 `ad6ccbdb73b3f59aa25f6d0154fb669754713aec` 创建独立 v1、v2 夜渡口 seed 9 活动档。各从真实现场操作用掉回声夹一次，得到 rev 2、余量 1、关种子 3655922532。新版入口冷读各自档版，只请求原包，只用原 reader `1`，零写入、零抽签。五包活动档及两版旧活动档都验证了选中包缺失或字节变动时拒绝，保留存档正文与主页标记。

## 覆盖范围

五个普通剧本恰好占满隔离五槽，基础混沌概率使用 `[0,0,.16,.24,.32]`，混沌池、剧情替换表为空。五关均为普通关，实际混沌、道具替关、剧情替换、真结局和 WebGL 交互无本轮见证。原表覆盖仍为 20/130。五个 world 包只验证空箱过关。房间选择 `camera-1` 后尝试带入 world，得到 `arrivalCarryUnsupported`，保留整备档。装备跨关仍待实现。
