# 征战 R07 固定候选组合验收

原表 `K7:Q7` 写的是救出后直接送还，以及战斗突破或潜行摆脱。`SOURCE-NOTES.md:23` 明载分歧。本地节点大纲 `Z06B/T08` 与固定候选写的是两方代答、医官说明和私下自决。源映射逐项保存原表记录、节点快照摘要、原 JSON 指针和台账 `sourceDifference`。旧 `?expedition=indecisive` 另列。产物 `comparison-entry.json` 为空，`K7:Q7` 原表完成数和正式入口增量均为 **0**。

## 复跑

将 `WAR_NODE` 和 `PLAYWRIGHT_MODULE` 设为 Node 24 和 `playwright-core/index.mjs` 的绝对路径。在四案独立工作树执行：

```sh
war_tmp=$(mktemp -d "${TMPDIR%/}/war-r07.XXXXXX")
trap 'rm -rf -- "$war_tmp"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts "$war_tmp/source"
"$WAR_NODE" tools/story-migration/war-r07-combination.mjs "$war_tmp/source" "$war_tmp/first"
"$WAR_NODE" tools/story-migration/war-r07-combination.mjs "$war_tmp/source" "$war_tmp/second"
diff -r "$war_tmp/first" "$war_tmp/second"
WAR_WORLD_COMMIT=$(/usr/bin/git rev-parse HEAD)
WAR_WORLD_COMMIT="$WAR_WORLD_COMMIT" WORLD_COMPARISON_SOURCE="$war_tmp/source/candidate-data" \
  WAR_COMBINATION_OUTPUT="$war_tmp/first" "$WAR_NODE" --test test/war-r07-combination.test.mjs
WAR_WORLD_COMMIT="$WAR_WORLD_COMMIT" TMPDIR="$war_tmp" \
  "$WAR_NODE" test/war-r07-browser.mjs "$war_tmp/first" "$PLAYWRIGHT_MODULE"
```

固定 B1 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 以 `legacy-v03/1` 冷读原候选。`system-exploration/1` 使用同一 B1 外层消费者和本次提交的新执行器。Astra 在 `178b0c8` 固定的是实现前探针。两次生成逐字节一致。

| 摘要 | SHA-256 |
| --- | --- |
| 原候选 | `bc14b0d47f93b04c6b999205a85c5c0fb83b817473d3ecc21dcdaaa29dbdd3c1` |
| 组合案包 | `0d01bd0ea97e473d53953efca5540c3607b8885e553fd2893d39bd27816a451c` |
| 包及来源绑定 | `ae515a3172eca591809ba925b649a96609e46024bef83a1452c9bf51e81cfa8b` |
| manifest | `c6911b5792b4d7f031626f4480459db42dbefea665ace3ebfa3485b9566c3e4d` |

## 实测

| 固定双 reader，种子 7 | 归档修订／行动时／分 |
| --- | ---: |
| 两方退场后本人自决 | 12／11／100 |
| 医官说明后本人确认 | 9／8／86 |
| 拒绝代选后改走医官线 | 10／9／84 |
| 带原件、拒绝代选后本人自决 | 15／14／94 |
| 中途折返拾取，退场后再去铁匠铺，回场手动送还 | 18／17／88 |

双 reader 实际执行 15 个原动作和 6 条有向边，抵达 4 地（含结案），取得 2 种本人回执并核对 12 组触发短拍。13 个热点、9 张卡和 4 条案卷关系另计。`go-1-0` 和 `go-2-0` 的落点均是 `site0`，原热点仍显示“城下铁匠铺”，节点名仍是“城下区”。

- 已有双方顾虑、尚未开谈时，迁移和医官说明均不可用。合法迁移用一次提交把教官和接应人一并移到 `site0`。训练场的公开人物列表撤去两人，到 `site0` 后冷读仍列出两人。医官说明用原热点和短拍，未新增常驻人物。
- `original` 初始不在格箱。调查后折返，以 1 时在原回执台拾取。冷读保留世界来源、实例、格位 `(0,0)`、旋转 `0` 和无限次。重复拾取、丢弃、未开谈出示、错误目标及同协议错实例均拒绝。实际出示只记录 `receipt`。
- 医官说明和退场相互排除，拒绝代选后仍可恢复。本人同意前拒送，同意后错人拒送，正确的手动送还耗时 0，重复送还拒绝。删开谈条件、删迁移人员、删互斥前置、换发放来源或协议档次时，生产校验定位到相应字段。旧、新档各自按固定绑定冷读，跨绑拒绝。

Chromium `156.0.8078.4` 用两个全新浏览器上下文从同一个临时书签实走两种协议。入口默认种子 0。医官线为 9／8／86，折返拾取与迁移线为 18／17／88。后者在拾取 rev5、迁移 rev13、到铁匠铺 rev14 刷新。两线均验本人同意后刷新、开谈回顾零写入、取消送还零写入及归档冷读。浏览器报告 SHA-256 为 `d9eebc4718f14b40999859f34b4b1b28e93920bc5010f413853fbfcbb723822a`。
