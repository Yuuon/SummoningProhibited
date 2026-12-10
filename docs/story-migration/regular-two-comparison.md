# 以下犯上 R08、凯旋 R05 隔离对照

两条原表标准案通过既有生产器生成隔离自愿线。台账固定于 `856df90058feb33eceac18013d6f4c0d341e4d79`，原表 `docs/节点大纲.md` 的 SHA-256 为 `fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8`。生产器与 world 执行器固定于 `db953467f2d030345b399afd16d6c56321f871ea`。两轨使用 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 的同一固定消费者，分别绑定 `legacy-v03/1` 与 `system-exploration/1`。

| 原表行 | 固定原包版本／配置 | 原包 SHA-256 |
| --- | --- | --- |
| `uprising.r08`，`AY8:BE8` | `v04-uprising-r08-s1`／`uprising-r08-s1` | `0c29112afad2d8d70c929c231440a322019c36a5ff711c35b1299c45f70ab5d3` |
| `triumph.r05`，`AA5:AG5` | `v04-triumph-r05-s1`／`triumph-r05-s1` | `2ee19d866b14f48d5e3ec6d15be5a36a011fae27a27737de0cd93eeb512ecb68` |

两次生成的产物逐字节一致。manifest SHA-256 为 `fad547232ec473253f762827401d98c9138a83429e05d204bcbb743f7adf97e6`。

| 产物 | world 包 SHA-256 | 源映射 SHA-256 |
| --- | --- | --- |
| `uprising-r08-comparison` | `be6c6bb07552fa452a06e8f2c014793a8c2108664928ccc079ad17760a66438a` | `1194647b8daf1f4d556d0da37e2156aaab77560e4588da49f2f4f25ec7ce6e58` |
| `triumph-r05-comparison` | `5cb3c46b54f263c8d07a1314c713b831f6601f97bff30bba44ebe5bba69aa825` | `a7a4f79f7c556f38aa16b84da52b09765391f4380b739004c638193100923165` |

## 实测

以下犯上先在旧通勤线和修鞋摊取得独立身份双证，到 `site2/subject` 认人、开谈，再折返取得 `chip` 和 `trap`。回到 `site2/point-site2-3` 查得原现场已断网，`compare:subject:verify` 才写本人来源的 `verify`。缺 `quiet` 和双交 `chip` 均被拒绝。选择公开终端后，7 时冷续仍在探索，案卷只增拒绝陈述，核对、同意及送还均未成立。

凯旋按原顺序在当铺询价并核对赏契编号，在军务清册署查战利品登记与携物条规，在商契公所查封地禁转告示和公允折价表，回当铺认人并开谈。掌柜 `hs_exchange_master` 在 `reg-pawnshop` 为现场的勇者 `hs_target_hero` 办结兑付，留下勇者名下的 `rec_redeemed_spoils_receipt` 和 `transferred` 记录。玩家格箱无新增，档内无钱包入账。封存单为可选旁证。缺价表、错受领人、冷续后重复兑付及篡改受领人的存档均被拒绝。两次错误劝说冷读后仍可按原条件兑付并重新询问，实际归档 16／15／84。材料齐备时也实证可在认人与开谈前成交，此时仍无送还资格。

| 原表行 | 核对或兑付冷续修订 | 同意冷续修订 | 归档修订／行动时／分 | 源声明动作／边／短拍 | 双 reader 专项实得动作／边／短拍 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 以下犯上 R08 | 14 | 15 | 16／15／92 | 11／6／9 | 11／5／9 |
| 凯旋 R05 | 12 | 13 | 14／13／88 | 14／6／14 | 13／3／13 |

固定双 reader 用种子 7，经公开命令核对地点、耗时、材料出处、短拍、回执和结果。核对或兑付后仍须独立取得本人同意。同意前及同意后错目标均拒送，正确现场送还耗时 0，归档后拒绝重复送还。原档和新档各按自己的绑定冷读，交叉绑定拒绝。

Chromium `156.0.8078.4` 用两个新浏览器上下文从临时站点的 `?case=uprising-r08-comparison` 与 `?case=triumph-r05-comparison` 书签进入，采用入口默认种子 0。按上表两条正线点击，核对或兑付后及同意后分别刷新，取消送还零写入，手动送还后归档冷读。两案分别显示并核对 8、11 组正线短拍的首拍。专项报告 SHA-256 为 `eac0c647a51183c96e9863387a395e23a1b819e8796c1cae9d766c7a1a46cd50`。两条本地隔离正线待独立签收，正式入口及池增量为 **0**。

## 复跑

将 `REGULAR_NODE` 和 `PLAYWRIGHT_MODULE` 设为 Node 24 与 `playwright-core/index.mjs` 的绝对路径。

```sh
regular_tmp=$(mktemp -d "${TMPDIR%/}/regular-two.XXXXXX")
trap 'rm -rf -- "$regular_tmp"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts/candidate-data "$regular_tmp/source"
TMPDIR="$regular_tmp" "$REGULAR_NODE" test/regular-two-qa.mjs "$regular_tmp/source" "$PLAYWRIGHT_MODULE"
```

专项只在临时目录复编、提取固定 Git 对象并启动回环站点。退出时清理构建与浏览器档案。
