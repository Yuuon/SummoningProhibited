# 异类 R13 与迷途 R13 的固定现场观察

输入取固定父提交 `856df90058feb33eceac18013d6f4c0d341e4d79` 的 `docs/节点大纲.md`，文件 SHA-256 为 `fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8`。生产器对两行分别校验台账、行键、坐标、表头、行摘要和第 6 列单元格摘要，再拆取地点、载体与所见三段原文。源映射逐字段回指原格。

| 原表行 | 源位置 | 案包 SHA-256 | 来源映射 SHA-256 | Bundle SHA-256 |
| --- | --- | --- | --- | --- |
| `outsider.r13` | `S13:Y13`，75 行 | `8098f5ccb510f25665f1099704f5f200172e59a04e38f4e1af0f91e2d6fef8cd` | `aaeb4bb3b801f148865c1b0dbb5699a3e7d0db0d05ca767c8a499f85751354fb` | `733a274d5f96aa3f4eaf9e440af29e9a1761c07b384e80e8cc0d75056843c11c` |
| `lost.r13` | `BG13:BM13`，160 行 | `5bdeb5ed869ddbd9337d71e6439b78e86426ccbca420cc517ebfd3b3d78ca80c` | `8543f6ce9a3b6d281c76f51d210348bd005b9fb10f6bec8174629391bfeacaa8` | `2b5f78e4f4fcf06d105f39ac7d311bf45ded257f06c9d372451eb80bf31ebfcb` |

清单 SHA-256 为 `21717d3c4c5417d3026e529fe0c5f4442264e74b9e73fdb1fdf6b99b09fef168`。隔离入口 `/source-observation/?row=…` 只列两行。固定消费者使用 `source-observation/1`，与普通 world 的 `observe` 共用 `observeFieldObject`。档案从初始状态重放公开观察命令，核对完整状态和绑定。首次观察提升修订至 1，生成一条 `observed`，只获得 `notice`。

## 复跑

使用 Node 24，并将 Chromium 和 Playwright Core 设为本机绝对路径。构建与浏览器使用独立临时目录。

```sh
observation_tmp=$(mktemp -d "${TMPDIR%/}/source-observation.XXXXXX")
trap 'rm -rf -- "$observation_tmp"' EXIT
node --test test/source-observation.test.mjs
node tools/source-observation/build.mjs "$observation_tmp/site" > "$observation_tmp/build.json"
node tools/source-observation/build.mjs "$observation_tmp/second" > "$observation_tmp/second.json"
cmp "$observation_tmp/build.json" "$observation_tmp/second.json"
diff -qr "$observation_tmp/site/source-observation" "$observation_tmp/second/source-observation"
node test/source-observation-browser.mjs "$observation_tmp/site" \
  /absolute/path/to/playwright-core/index.mjs /absolute/path/to/chromium
```

Chromium 156.0.8078.4 从隔离书签各进入一行。入场和刷新后案卷为空，取消重开保持原档。点击画布热点并执行观察，每案由 rev 0 到 rev 1，写入一次。关闭页面再开，案卷只列本行记录，保留地点、热点及修订。从案卷或原热点回顾均零写入。Node 验收拒绝错坐标、错表头、互换正文、增设效果、越权命令、陈旧命令、重复提交、伪造记录或串槽。普通 world 王道 R05 的原物件观察档和 B1 旧版夜渡口档均由冻结父提交生成，候选按原绑定冷读。

旧隔离目录重建仍有 106 行，原目录、清单和来源索引摘要一致。

| 待定行 | 本次追加的实证 | 完整案状态 |
| --- | --- | --- |
| `outsider.r13` | 告示栏观察已执行并冷续 | `forced-pending`，`packBinding:null` |
| `lost.r13` | 公示板观察已执行并冷续 | `forced-pending`，`packBinding:null` |

两项仅提供观察，无时钟、处置权限或报告。17 行待定账的真实非自愿结案数为 0。
