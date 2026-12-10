# 四行自愿送还的隔离对照

本批以 `9c0ef47bbee00953b2d9446d19332d66c7687fe8` 为开发基线。生成器核对原表、固定台账和四份候选的逐字节 SHA-256，再输出隔离案包、逐项源指针、绑定清单和本机书签登记。既有候选无 `publicTitle` 字段，用原 `title` 作为公开标题。保留原包身份和坐标的来源字段在每份 `source-map` 中。

| 原表行 | 坐标 | 固定双 reader 结案修订／行动时／分 |
| --- | --- | ---: |
| `triumph.r08` | `AA8:AG8` | 12／11／94 |
| `pursuit.r07` | `DC7:DI7` | 13／12／98 |
| `trend.r09` | `CU9:DA9` | 13／12／98 |
| `royal-mandate.r12` | `C12:I12` | 14／13／96 |

## 复跑

将 `FOUR_NODE` 设为 Node 24 的绝对路径，`PLAYWRIGHT_MODULE` 设为 `playwright-core/index.mjs` 的绝对路径。在四案工作树执行：

```sh
four_tmp=$(mktemp -d "${TMPDIR%/}/four-regular.XXXXXX")
trap 'rm -rf -- "$four_tmp"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts/candidate-data "$four_tmp/source"
"$FOUR_NODE" tools/story-migration/four-regular-comparison.mjs "$four_tmp/source" "$four_tmp/first"
"$FOUR_NODE" tools/story-migration/four-regular-comparison.mjs "$four_tmp/source" "$four_tmp/second"
diff -r "$four_tmp/first" "$four_tmp/second"
WORLD_COMPARISON_SOURCE="$four_tmp/source" FOUR_REGULAR_OUTPUT="$four_tmp/first" \
  "$FOUR_NODE" --test test/four-regular-comparison.test.mjs
TMPDIR="$four_tmp" "$FOUR_NODE" test/four-regular-browser.mjs "$four_tmp/first" "$PLAYWRIGHT_MODULE"
```

四份案包和源映射两次生成逐字节一致。manifest SHA-256 为 `4ecb8fed0ff2ffc12fbad35d9a92fd0e7a8f14a4bba191afe207a29dbc70513c`。Node 用原 B1 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 的固定消费者，旧侧为 `legacy-v03/1`，新侧为 `system-exploration/1`，其 world 执行器固定于 `760060930346bb62c7b172e67435ce65fb14bad8`。测试从同一仓库的 Git 对象读取模块，原包经只读路径供给。

## 分项验收

- **凯旋 R08**　在清册驿馆由真正知情人生成 rev7 的签接记录。缺材料时，开谈后三项路线选项同样禁用。核身后开谈前，两项错答可见，正答尚未出现。南街、北门两次错答后仍可重选西水门，送还结果 14／13／90。撤掉签接生产者或伪造历史中的签接都被拒绝。
- **追杀 R07**　中转登记簿和老周处材料是两个身份来源。老周的核身信息与口头担保同源。老周及独立中间人均按原热点和地点核验在场。错换排查单、错人提交和移走办理人均被拒绝。口头催离冷读到 6／6，未生成本人回执。正线沿用原包的持单判定，没有额外签字或端点记录。
- **潮流 R09**　初印本控制原指认入口。错字页作为同源复印的展示材料，与两份独立身份材料一同出示，身份来源仍为二。来源映射锁定 `/actions/6/grant`、`/actions/7` 和 `/actions/9/requires/0`。删说明、把同意改为直接要求 `cross`、重复提交错字页或伪造核对历史均被拒绝。错走流行说法冷读到 11／11，未生成本人回执。
- **王道 R12**　原管理局支给 `stone` 按原实例和现场协议执行，位置 `(0,0)`、1×1、不可旋转、无限次。错实例被拒。`fake` 仍是陈述，随后当面核问取得 `abandon`。口头催离在 7／7 冷读后仍能补查，再继续交涉，送还结果 15／14／94。

双 reader 用种子 7 实际到达 14 个地点，成功提交 47 个原动作和 16 条原有向边，取得 4 份本人回执，触发并核对 41 组短拍。39 个热点核对原指针。31 张案卷卡和 16 条案卷关系作只读投影对照。四案均验同意前拒送、同意后错人拒送、原档冷读和错契约拒读。

Chromium `156.0.8078.4` 使用临时发布树的四个 `?case=…-comparison` 书签，从原入口默认种子 0 实走四条对应正线。公开标题、本人同意后刷新、开谈回顾、取消送还零写入及归档后刷新均为 4/4，结果与表中一致。专项报告 SHA-256 为 `7699c67438dee2dc1af37f687b6cafa26b5cf4bb4795b0f869711974df50b520`。支线状态组合和全热点浏览器点击尚无穷举。

本批候选对照等待独立签收。正式入池增量为 0。
