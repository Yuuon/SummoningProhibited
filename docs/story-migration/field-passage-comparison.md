# 现场勘验支持的通行对照

`world.localPassage.fieldChecks` 按原带行动作的 `requires` 顺序绑定公开动作、地点、热点和事实。编译会把每一项回指到原 `/actions/i`、`/evidence/j` 和 `/requires/k`。执行器要求在该地点实际运行登记的 `read` 主题，并从重放历史取得事实与修订。新通行记录使用 `fieldCheckRevisions`，既有 `compared` 仍使用原 `comparedRevision` 与可选的 `cooperationRevision`。

| 隔离行 | 固定旧配置／版本 | 原包 SHA-256 |
| --- | --- | --- |
| 凯旋 R10 `AA10:AG10` | `triumph-r10-s1`／`v04-triumph-r10-s1` | `aa5c32defed56eba300958a3f2f94d7ee3e1f414e82172248366ccc714b46336` |
| 以下犯上 R10 `AY10:BE10` | `uprising-r10-s1`／`v04-uprising-r10-s1` | `fd8fdbeb1f5c476a8800c5552d9253c7d94d3ce9d9a68d75cdc8e7a90710f1eb` |

台账取 `856df90058feb33eceac18013d6f4c0d341e4d79` 的固定字节，原表摘要为 `fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8`。旧 B1 绑定为 `e6e1a54b9553ea341e80f2969c397cb11b488cdc` 的 `legacy-v03/1`，旧 world 对照取 `db953467f2d030345b399afd16d6c56321f871ea`，新案和旧 world 都通过同一 B1 外层消费者的 `system-exploration/1` 接入。

| 新案包 | 包 SHA-256 | 源映射 SHA-256 |
| --- | --- | --- |
| `triumph-r10-field-passage-comparison` | `2c7a698a9d2942a17361a681328bf94afabd5b84027cd761931ce064f2b6bce4` | `e33da248998ea33d2004d678dd1f0cd28686176b8f0d537a80f5ee11db2a42b7` |
| `uprising-r10-field-passage-comparison` | `6c0ab3bc44a46292222ca78fbb0da22ab5645907d234a6c7f09f3d757a300a79` | `9ede816cc8c0c5294a24e6d3fed35805ca2df3da8aec37007895e765a173a7a7` |

两次复编的全部产物逐字节一致。manifest SHA-256 为 `e784d9d7d95d1f5a612be8610203db399aed1479e0fd9fb6a2c61b4eec8ed952`。

## 固定消费和冷读

| 固定双 reader，种子 7 | 正线修订／时／分 | 换序修订／时／分 | 勘验修订，正线／换序 |
| --- | ---: | ---: | --- |
| 凯旋 R10 | 12／11／100 | 11／10／102 | `[9,7]`／`[8,4]`，顺序为 `side, window` |
| 以下犯上 R10 | 16／15／92 | 12／11／100 | `[9,11,13]`／`[2,5,9]`，顺序为 `main, backup, sign` |

凯旋的通行材料对应 `/actions/5` 的 `site2/point-site2-3` 与 `/actions/4` 的 `site1/point-site1-2`。以下犯上的三项材料依次对应 `/actions/4–6` 的 `site0/point-site0-3`、`site1/point-site1-3` 和 `site2/point-site2-3`。`sign` 的效果是证据，格箱仍空。两案各自按原行动留下 `passage-cleared`，通行花 1 时并保留地图位置 `site2`。其后单独取得带 `passageRevision` 的本人回执，最后向本人零时送还。

未开谈时无法带行。缺一项时拒绝写档，冷读并补做后分别在第 9、10 时获得通行，当步仍无同意。拒绝陈述冷读后分别停在第 6、8 时，带行、同意、送还均被拒绝。用另一条真实修订替代勘验记录、只向证据列表补写通行结果、同意后指定错对象、跨绑定读档均被拒绝。删除短拍后，实际通行状态仍由原动作与勘验记录取得。

另从旧执行器实际生成王道 R09 单次核对档，以及征战 R09 核对和协作中途档。新执行器按原包绑定冷读，复现原字节、公开视图与回顾，两案继续到 13／12／98。旧 `compared` 包和源映射重新生成后逐字节一致。

## 隔离浏览器

Chromium `156.0.8078.4` 使用本机临时目录的两个 `?case=…-field-passage-comparison` 书签，各实走一条正线，采用入口默认种子 0。凯旋在 rev10 通行后及 rev11 同意后刷新，以下犯上在 rev14 及 rev15 刷新。两案均验证取消送还零写入、实际送还和归档后冷读，分别核对 7、8 组正线短拍的首拍。新隔离正线本地实证为 2，正式入口和池的增量为 0。

## 复跑

将 `PASSAGE_NODE` 和 `PLAYWRIGHT_MODULE` 设为 Node 24 与 `playwright-core/index.mjs` 的绝对路径。

```sh
passage_tmp=$(mktemp -d "${TMPDIR%/}/field-passage.XXXXXX")
trap 'rm -rf -- "$passage_tmp"' EXIT
ln -s /Volumes/Expand/Project/SummoningProhibited-story-completion/docs/story-drafts/candidate-data "$passage_tmp/source"
PASSAGE_WORLD_COMMIT=$(/usr/bin/git rev-parse HEAD)
TMPDIR="$passage_tmp" PASSAGE_WORLD_COMMIT="$PASSAGE_WORLD_COMMIT" \
  "$PASSAGE_NODE" test/field-passage-qa.mjs "$passage_tmp/source" "$PLAYWRIGHT_MODULE"
```

浏览器专项复用 `2c8f19f93c604f56bf0d7e86a1ba54ac1ef319e3` 的验收脚本 Git 对象。运行模块、浏览器和源匹配均在本回合临时目录执行与清理。
