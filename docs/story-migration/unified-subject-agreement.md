# 以下犯上 R05、追杀 R05 的本人现场约定

基线为 `f6c41e98edad94366470186e51c3f1170a508c27`。按原表行键去重，隔离目录从 45 行增至 47 行。原 45 行的固定绑定、案包与来源映射逐字节一致。本批正式池增量为 0。

两案在 `site1/subject` 由核明身份、已开谈的本人当面签实约定。新包选用 `world.undertaking.kind="subject-agreement"`，签约事件和回执绑定本人、现场及每项原前置的动作和取得修订。约定生效后，调查员通过独立动作取得本人同意，回执绑定签约修订，最后手动送还。签约时库存、人员位置和本人同意状态保持原值。固定来源未声明财物兑付、强制遣返或第三方签发。

| 行与坐标 | 固定原包 SHA-256 | 隔离案包 SHA-256 | 来源映射 SHA-256 | 动作／边／短拍 |
| --- | --- | --- | --- | --- |
| `uprising.r05` · AY5:BE5 | `fee92f182e2b6a12ced10be2e55803c161d1d9bbd8987efdfa3fa7fb8c9cd521` | `67ef13908ff3fa29f85f8ea649e1656a5bea0200305357ddded0daae73234062` | `2e072190af795db45ea03e01c307ed5b62e23f726f1935288236b9f48f927e9f` | 12／2／10 |
| `pursuit.r05` · DC5:DI5 | `2c05469ca043acc82f0df7c9fb0fd3fa7e07bd36944010d6f7a1100bdd6c422e` | `b4b2b5d73bf95664fc009948c91b38379172853224cbbe813b4d03970aa542d5` | `ca9555da64bb2012273cc80adf68234e66c35d6df93052faf2bf45868ef779b4` | 11／2／9 |

两次隔离构建的目录、案包、来源映射及模块逐字节一致。原台账与原表摘要在 [rows.mjs](../../tools/unified/rows.mjs)。47 行 manifest SHA-256 为 `591ce62587a499c5f450e932fa76e296db7b69b7880172f1e505c3fff9c6032a`，运行时清单 SHA-256 为 `5642846f5fd96ed241679b9b276d77eb111913d0fe76b8c541207307ea363ad9`。Node 加载和 Chrome 响应的本人签约模块 SHA-256 同为 `5e6e5679d40715997b8717fb358531dc455528202f27f0f6443fa68ae71030d4`。

## 定向验收

两案均从本机 `/unified/` 目录选择开局，用原热点执行签约、本人同意和手动送还。种子 7 的旧、新固定消费器在正路每一步的现场、时数、阶段和证据一致。Chrome 在签约、同意和归档处分别关页重开续读，核对原始存档字节。旧 reader 另核签前冷续。

| 原表行 | 签约依据及现场修订 | 签约／同意／归档修订 | 结案 |
| --- | --- | --- | --- |
| 以下犯上 R05 | 原动作 6 `do-deal`，与本人用 `list,account` 谈妥替代约定，修订 8。只查齐这两份材料时不能签约 | 9／10／11 | `agree`，10 时，102 分 |
| 追杀 R05 | 原动作 5 `do-empty`，修订 7 的本人说明。原动作 6 `do-guarantee`，修订 8 在 `site1/point-site1-3` 独立取得的现场验据 | 9／10／11 | `agree`，10 时，102 分 |

Node 分别核对缺件、未开谈、错地点、错本人、错约定、重复签约、未同意送还、向错误对象送还，以及改写签约来源或同意修订的篡档。以下犯上两种拒绝在修订 8 冷读，追杀拒绝在修订 7 冷读，三份档均不能继续签约、同意或送还。将原签约动作映成普通核对的隔离反例，两案都得到同名 `sign` 事实和 102 分。它们只有 `compared` 事件，缺少实际签约回执。混入本人签约规则的案包及把反例改绑到正确案包的存档均被拒。

末时用原地图往返到 30/32 时。旧、新两轨均可在 31 时签实，下一步尝试取得同意时到达 32 时并失败，新档没有同意回执。另用独立的 31 时合成预算，把签约本身置于最后一时，失败档冷读后无签约事实和回执。

凯旋 R06、R07、R08 的第三方签收存档在 45 行构建中实际生成。47 行构建按原绑定读入签收后的原档，回执仍为原四字段，继续结案后的字节与 45 行构建相同。旧浏览器槽仍由原构建和原端口读取，本批没有加入自动迁移。

## 复跑

`CANDIDATE_DATA` 指向只读 `story-drafts/candidate-data`。本机 `PLAYWRIGHT_MODULE` 与 `CHROME` 使用绝对路径。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/summoning-agreement.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs |
  tar -xf - -C "$qa_root/reference"
git archive f6c41e98edad94366470186e51c3f1170a508c27 dist tools docs |
  tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case |
  tar -xf - -C "$qa_root/legacy"

node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-45" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-47" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-subject-agreement.mjs "$qa_root/build-47" "$qa_root/build-45" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-47" "$qa_root/node.json" uprising.r05 pursuit.r05
node tools/unified/verify-browser.mjs "$qa_root/build-47" "$PLAYWRIGHT_MODULE" "$CHROME" \
  "$qa_root/node.json" "$qa_root/chrome.json"
```

手动服务用 `node tools/unified/serve.mjs "$qa_root/build-47" PORT`，正式与旧隔离目录使用各自原入口。构建产物和执行报告留在本轮临时目录，用后清理。
