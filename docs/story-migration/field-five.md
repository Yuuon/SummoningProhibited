# 本机五关出征候选

基线 `dc6554a928f71247a95b5883cc5788e6fa94d321`。使用[现场交互生产试点](topic-interactions.md)的冻结数据目录和固定旧稿快照，输出到不存在的新目录。仅在本机显式构建时启用。

```sh
node tools/unified/build.mjs "$OUT" "$DATA" "$REF" --field-five
node tools/unified/verify-field-five.mjs "$OUT" "$PLAYWRIGHT_MODULE" "$CHROME"
node tools/unified/serve.mjs "$OUT" 42871
```

专项省略浏览器两参数时只跑 Node。Chrome 验证自动启动独立回环服务和临时浏览器资料。手动体验从 `http://127.0.0.1:42871/` 选“现场出征试点 · 5 关”，也可直达 `/?trial=field-round`。请使用单独浏览器资料。五关使用独立槽 `summoning-prohibited:field-swap-5:1`。

## 案包核对

六份来源均为原表独立行的冻结候选 JSON。构建复核父包摘要，专项读取绑定、来源映射和既有主路线。王道两行沿用已登记的交互生产器，其余四行由整轮直接从统一目录读取，不增加单案入口。

| 原表身份 | 单元格 | 既有生产器 | 本轮验证重点 |
| --- | --- | --- | --- |
| royal-mandate.r12 | C12:I12 | four-regular → topic-interactions | 先锁定、缺证尝试、共鸣石、对话旗标 |
| outsider.r11 | S11:Y11 | accountability | 公开说明、后续交涉 |
| desire.r11 | BO11:BU11 | accountability | 未预留的换入剧本、解除义务与追责 |
| royal-mandate.r10 | C10:I10 | royal-r10 → topic-interactions | 调查旗标、本案证据与同意 |
| war.r10 | K10:Q10 | instance-and-recovery | 勘验、对照、通行 |
| despair.r05 | AI5:AO5 | allocation-return | 配给与交接、手动送还 |

## 复跑与限制

- 沿用现有五关试玩的关次数组和连续混沌限制。沿用[换关试点](field-swap.md)的试用支给和等权登记，新增两行仅作本机抽选分类。实际候选只有普通剧本。正式序章、结局、混沌内容均未接入、未验证。
- 专项枚举抽签结果直至覆盖六取五的 720 种有序预定，检查各关间换入唯一空闲剧本。Chrome 只固定首次出征随机输入，当前种子为 482。每个动作按画布实际点击，逐步对照引擎与存档。两轮均检查新关局部状态清空、默认提示关闭、五份结案报告和归局入账。
- 直行依次为王道 R12、异类 R11、王道 R10、征战 R10、绝望 R05。另一路首关先锁定再调查，关间取消一次再确认换入欲望 R11，第三关结束后回程补给。两轮各有五个不同原表身份，合计覆盖六案。
- 本轮样本携带共鸣石、勘验道具和换关支给。征战 R07 的异界回执没有可核的兑换标识，本次未选用。真实异界物兑换不在本次五关实证内。跨关物品规则见[物品专项](field-inventory.md)。
- 报告按每页三份显示，为归局清单留出空间。默认菜单、两关试点和发布池未切换。
