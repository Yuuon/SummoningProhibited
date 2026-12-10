# 房间调度版本验收

`roomSession({version:'room-field-2'})` 在隔离调用中显式选择候选配置。普通入口 `roomSession()` 和既有池试玩入口继续选原配置。`room-field-2` 复用普通房间的三案池，将概率表设为 `[0,0,.16,.24,.32]`。该配置仍用普通有放回规划。严格调度由具备独立剧本标识的隔离 `script-pool` 验证。两种模式的新版五关校验均要求前两槽为零，后三槽严格递增且小于一。隔离构造器也接受一关和两关的零概率前缀。 [旧配置](../dist/run-config.json) · [候选配置](../dist/run-config-v2.json) · [校验和调度](../dist/run-itinerary.mjs)

旧 `room-field-1` 继续用 `[0,.08,.16,.24,.32]`、原抽取顺序及子案 reader。显式选择新版后，已有档按内层 `version` 路由，读档校验完整重放快照，后续命令沿用该档版本。只有空槽使用所选新配置。未知档版明确拒绝，原始存档和 `:home` 标记保留。隔离 B2 可以为同一测试槽注册 `previousConfigs`，旧档仍核对自己的 `caseBindings`。 [会话版本路由](../dist/run-session.mjs) · [B2 测试构造器](../tools/fixed-case/room.mjs)

## 复跑

从仓库根目录执行。`SUMMONING_SCHEDULER_CASES` 指向包含原候选 JSON 的只读目录。测试逐包验证台账中的摘要。本专项的协调器使用内存存储，B1 和 B2 回归生成的临时文件随测试清理。

```sh
SUMMONING_SCHEDULER_CASES=/Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts/candidate-data \
  node --test test/run-contract.test.mjs test/fixed-room-consumer.test.mjs \
  test/fixed-case-consumer.test.mjs
```

| 对照 | 可核对结果 |
| --- | --- |
| 旧普通房间，种子 7 | 整备档保留 `pendingSeed`。原五槽依次为征战、欲望利己、征战、征战、欲望利己，游标 `1703683426`。旧档通过原单活跃档 key 冷读整备、活动、暂停、五关结算、归房和升级记录，冷读阶段的熵源一调用即失败。归房钱包 10，升级后钱包 7 相机一级。活动 owner、归房记录及外层字节均核对。活动档和记录档中的未知版均拒绝且原文保留。 |
| 隔离固定房间，种子 9 | 真实完成王道 R04、绝望 R04，第二案手动送还后登记旗帜。第三槽由凯旋 R07 改为迷途 R05，子案种子 `2522371549`，入场时钟 0，游标由 `1135788955` 到 `503953285`，其余槽与子案种子一致。入场前后各重建协调器冷读。注入写盘失败时原计划、游标和存档保留，重试同案只写一次。旧 B2 档的持久旗帜和固定绑定也可冷读，篡改绑定后保原文拒绝。 |
| 非空技术池，种子 0 | 原预定 `b,c,d,e,a`。剧情锁时禁止主动替换，采用首条剧情匹配，游标只前进两次抽取。主动替换第三槽为 `f` 后跳过混沌，未进入的 `d` 可被第四槽再选。混沌替换同样释放未进案，已进案连同同一 `scriptId` 的别名继续占用。低难第 3–5 槽为 `z,e,z`，验证防连和纯混沌可重复。空池保留原槽和游标。 |

新版概率合规已验证。正式普通池有 3 个不同剧本，严格五关需要至少 5 个。真实混沌内容验收为 0，`z` 是技术调度标识。主动道具替换已经验证 Planner 接口，玩家命令与物品扣次尚未接入。挑战模式及其绕过剧情的入口尚未接入。 [专项测试](../test/run-contract.test.mjs)
