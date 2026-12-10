# 异类 R10 的隔离自愿线

异类 R10 对应原表 `S10:Y10`（第 72 行）。按固定原表和台账，将 `outsider-r10-s1 / v04-outsider-r10-s1` 的 12 个动作、6 条边和 10 个原短拍编译到 `outsider-r10-comparison-1`。候选的固定交班窗口由三份现场事实共同支持。动态换班、巡逻周期与封岸切换未纳入此轮实施。

| 固定对象 | SHA-256 |
| --- | --- |
| 原包 | `a21c4daaeec9e7db3e92fc2bbc67ae91e0eb77e842153a540122d2d9b2a03807` |
| 隔离 world 包 | `9759c66611f50ffdf257e584ef6bc97092c3ac7bfa3921b1776b8ee11a71c843` |
| 案包与源映射绑定 | `c1d674846fb5dbbddedb76c90d2209eca608e35f7cd7577c3e7406672bfaf022` |

```sh
node tools/story-migration/outsider-r10-comparison.mjs "$SOURCE" "$QA/build-a"
node tools/story-migration/outsider-r10-comparison.mjs "$SOURCE" "$QA/build-b"
diff -r "$QA/build-a" "$QA/build-b"
```

`SOURCE` 指向只读的 `story-drafts/candidate-data`，输出放在独立临时目录。两次编译逐字节一致，摘要与 Astra 的固定样本相符。正常运行的目录未登记此包。隔离 Chromium 仅在临时发布树加入生成的目录条目，以 `/?case=outsider-r10-comparison` 开启独立档。

## 正线与反例

固定消费器 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 分别以原 reader 和新 world reader 运行，种子为 7。正线按源动作 ID 如下。

```text
do-id-a → go-0-1 → do-id-b → go-1-2 → identify → open
→ do-cross → go-2-0 → do-meet → go-0-2 → do-backup → do-window → agree → send
```

- `cross` 来自南岸出口（`site2/point-site2-3`），`meet` 来自城下区渡口（`site0/point-site0-3`），`backup` 来自南岸暗渠（`site2/point-site2-4`）。接应人和信物是原调查记录，格箱仍为空。本人现场比较才记录 `window`，之后另行取得绑定 `subject` 的本人同意，再手动执行零耗时送还。
- 漏查暗渠时，缺件阻止现场核对。另线实际取得通行证及三份真材料，将比较命令的第一项替换为 `paper`，返回 `unavailable`。原档字节不变，改回真材料后才取得 `window`，历史里改用通行证的伪造档无法冷读。
- 只带通行证硬劝的复跑顺序为 `do-id-a → go-0-1 → do-paper → do-id-b → go-1-2 → identify → open → do-refusal0`。两套 reader 均在 8 时保留拒绝陈述，冷读仍在探索，无法同意或送还。
- 新建 reader 原字节冷读同意档后，错误对象在旧、新会话分别返回 `invalidArgs` 和 `unavailable`，不消耗回执。向本人送还后，旧、新结案均为修订 14、13／32 时、96 分，结案键 `agree`。结案档也通过原字节冷读，视图和现场回顾各自与冷读前一致。

本机隔离 Chromium 实际点击走完全线。核对后、取得同意后各刷新冷续一次，取消最终送还保持原字节，再次手动确认才进入修订 14、13 时、96 分的结果页。

本轮只纳入异类 R10 的一条固定正线，交独审后再计入完整分子。异类 R06 保留为 Astra 的只读到场链对照，本轮未生成该包，解誓与完整迁移不在本次验收中。
