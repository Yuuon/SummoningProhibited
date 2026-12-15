# 两案外勤框架专项

只在本机独立浏览器上下文使用。默认发行目录的案包、目录、出征配置及存档版本保持原样。浏览器脚本在随机回环端口提供临时数据，使用主菜单的房间按钮出征，沿用原房间存档键。不要把临时目录登记写回发行数据，也不要在已有玩家进度的同源地址运行。

## 复测

在仓库根目录执行。需要支持 JSON 模块和 Web Crypto 的 Node（实测 v23.11）、Playwright 模块与本机 Chrome。CANDIDATE_DATA 指向原项目只读的 docs/story-drafts/candidate-data。PREVIOUS_TREE 是基线 4b106c71 的独立检出目录，可省略，省略时跳过跨版本旧档对照。

```sh
node tools/field/verify.mjs "$CANDIDATE_DATA"
node tools/field/browser.mjs "$CANDIDATE_DATA" "$PLAYWRIGHT_MODULE" "$CHROME" "$PREVIOUS_TREE"
```

- fixtures 保存固定框架源 349f64174051bdd04a3b2cc57083fa6608c671bf 的两份原生产器输出和对应来源映射。王道 C10:I10 来自 royal-r10-comparison，C12:I12 来自 four-regular-comparison。原表两项均属 standard。
- build.mjs 校验原包、映射和外部原件摘要。topic-interactions.mjs 按原动作和前置关系生成旗标，仅转换有可追溯来源的依赖。再次校验产物摘要、故事相等、登记和读取合同。paths.mjs 只给测试选按钮，游戏不读取。
- verify.mjs 对照互斥选择、改变调查顺序、拒绝退出、重放、未知条件和未公开结果。换 ID、移动旗标写入点及共享事实双来源均为内存对照，不登记入池。
- browser.mjs 通过画布点击验证两轮出征、送还和跨关确认、取消、刷新、真实旧案操作及默认房间和随机五关的存档边界。它只读取本轮浏览器产生的存档作断言，不注入成功状态。

## 范围

本切片支持静态地点、可移动的玩家、调查与交互、身份核实、本人同意和送还。行动和确认由运行时决定。故事条件可读取行动前后状态，不能直接改变身份、同意和结案权限。两关间保留本轮报告和计划，各案独立配备。未纳入共享背包、主动换关、剧情强制替换或新正式入口。
