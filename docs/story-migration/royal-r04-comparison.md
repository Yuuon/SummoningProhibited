# 王道 R04 隔离对照

原表 `royal-mandate.r04`，`C4:I4`。固定输入 `royal-mandate-pack.json` 的 SHA-256 为 `72a8e7d809541af21020bdc86eb94fa44fa8ca25383e1a73446642f0ca089deb`。本批沿用固定 JSON 对照，候选稿的开谈前置与送还耗时差异记录在源指针文件中。

`node tools/story-migration/royal-r04-comparison.mjs CANDIDATE_DATA NEW_OUTPUT_DIR` 校验原表、台账和原包，生成纯 JSON、源指针、B1 绑定清单与本机登记。清单摘要为 `8a7c0c56cf6beb9727f53ecd4942400c164bacbdd50767b86a2ac427f1a72a73`。两次输出逐字节一致。共用的转换代码来自凯旋对照，凯旋两案的原有产物逐字节一致。

王道复用直接双证核身，扣饰和档案账册用于当面认人，车行材料与勘界稿用于本人说服。两项说服材料齐备才会取得同意，随后可在本人处主动零耗时送还。原包的茶摊传言和外廷哨岗仍可单独执行，哨岗回应不封锁通路。

B1 独立对照执行 4 个地点（含结算）、4 条有向边、10 个动作、10 组短拍及一份本人回执。种子 7 基准为 **10 时／90 分**。第 21 时取得同意后仍可零时送还，第 22 时才提交说服则落失败，冷续无回执或报告。说服四种材料组合、错人和单源核身分别复验。

引擎对照命令为 `node --test test/royal-r04-comparison.test.mjs`。提供 `ROYAL_R04_OUTPUT` 指向 CLI 产物，`WORLD_COMPARISON_SOURCE` 指向只读候选目录，`WORLD_FIXED_CONSUMER` 指向包含当前运行时的隔离树中的 B1 消费者。本机目录仅在临时发布树登记，从 `/?case=royal-mandate-justice-comparison` 进入。
