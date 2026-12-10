# 王道 R08、征战 R10 与王道 R11 的隔离自愿线

从固定父 `db953467f2d030345b399afd16d6c56321f871ea` 复用案包编译器和共享现场动作。三行均使用既有原包字节，按固定台账、原表摘要和逐动作源映射生成纯 JSON。跑法使用种子 7 和固定消费者 `e6e1a54b9553ea341e80f2969c397cb11b488cdc`，同一公共会话接口分别调用原 reader 与 world reader。

```sh
node tools/story-migration/instance-and-recovery-comparison.mjs "$SOURCE" "$QA/build-a"
node tools/story-migration/instance-and-recovery-comparison.mjs "$SOURCE" "$QA/build-b"
diff -r "$QA/build-a" "$QA/build-b"
```

`SOURCE` 指向只读 `story-drafts/candidate-data`，产物落独立目录。隔离 Chrome 在临时发布树登记生成的三项书签，独立存储用于新开、冷续和送还确认。原包由既有 `legacy-v03` 绑定读取。王道 R11 的案包和源映射摘要分别为 `22bc36170b191f4c29b2ec23b326c17e729ebbd833cb32ccfe32d678de01a95d` 和 `a0c6fbad2870c1a99b6a17ff2438bce969c9fdab1696b8304afb5e1c340c5bd7`，与 Astra 固定样本一致。

| 原表行 | 原包 SHA-256 | 源动作／边／有短拍 | 原、新结案实测 |
| --- | --- | --- | --- |
| 王道 R08，`C8:I8` | `272d94c99ea75c516e7960cb05cd82826552a973d9dcd8ad21d8299ff138f36b` | 11／6／9 | 修订 15、14 时、94 分 |
| 征战 R10，`K10:Q10` | `6ec7b9037719c2fa88ab72b4344fa95ada1a4e40592063eed3cfc36db43dd209` | 13／6／11 | 修订 14、13 时、96 分 |
| 王道 R11，`C11:I11` | `a42668400835a6915769b9a71173fda0fb3be23fff1c07d30d6f9947f6d0d533` | 11／6／9 | 直接说服修订 13、12 时、98 分；拒绝后重谈修订 14、13 时、96 分 |

## 原动作、事实与拒绝

- 王道 R08 的 `/actions/6` 要求在城下区隐蔽点持有实际的 `foreign` 并已取得 `private`。检验花 1 时，记录一次 `used` 和 `origin`，物件仍可持有。原拒绝在已取得 `private` 后仍会排除检验。取得物件验真及战况两项事实后，本人对照才会给 `trust`。冷读验证两项分别缺失时均不能对照，另实走先查材料后开谈。
- 征战 R10 的 `/actions/5` 只接受城下区原地点的 `verify`。强问的拒绝和仅呈军情的拒绝都会排除继续检验。军情抄本不能替代夺体阴谋证据。`/actions/8` 沿用 `clearPassage`，依据前一笔本人核对修订使王国、首席法师两项障碍实际通过。通过修订仍须另行绑定本人同意与手动送还。
- 王道 R11 的原拒绝保留在事件和案卷中。候选的 `recoveryEvent` 见证为 `/actions/7 do-release` 的当面回应，依赖 `/actions/6 do-reason` 核对得出的缘由。`renewedConsentConditions` 见证为真实取得侍从及旧寓材料、本人核对并实际回应，再单独执行 `/actions/9 agree`。拒绝后、核对后、回应后分别冷读。伪造 `reason`、`release` 或删掉原拒绝会使整档被拒。正式规则的人审状态与本见证分开。

七项固定消费者专项、十项共享探索回归通过。同协议假物、错地、错靶、过期命令、重复和取消都未写入新检验结果。用父执行器实际生成的旧协议档仍可按原包冷读，新指定实例包不能接收该档。王道 R11 原包和编译包可在同一 manifest 按各自绑定冷读，交叉代读被拒。

隔离 Chrome 实际点击完成表中四条路线，共冷续九次。四条路线均取消过一次最终送还确认，存档原字节未变，随后再次确认才产生报告。

## 拒绝与假物复跑

- 王道 R08 按原动作名走 `go-0-1 → do-id-a → go-1-0 → do-id-b → go-0-2 → identify → open → do-private → do-refusal0`。冷读后向 `point-site2-3` 提交 `use:point-site2-3:foreign`，应保持原档且无 `origin`。
- 征战 R10 走 `do-id-a → go-0-1 → do-id-b → go-1-2 → identify → open → do-refusal0`。第二个分叉在兵营插入 `do-intelligence`，最后改为 `do-refusal1`。两档冷读后向 `point-site2-3` 提交 `use:point-site2-3:verify`，均不产生 `cloak`。
- 隔离技术包可在箱格 `(1,0)` 增放同 `medium` 的 `fake-verify` 实例。用两个正线的检验现场初态，分别篡改动作 ID、参数及已成档的历史实例。候选不列出假物动作，直接提交与篡改历史也应被拒。

本批交三条可送独审的隔离自愿线。正式入口、正式池和独审通过数均无增量。征战 R07、非致命压制及其后续处置不在本批。
