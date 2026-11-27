# 异世界召唤？禁止！

时空管理局外勤调查游戏。主菜单新增《改革：泵站的新规》的两种试玩版本，结案后衔接《渡口的误召》。原型 0.1 的《钟楼借来的客人》及原存档仍可使用。

## 启动

游戏画面、探索、发现提示、案卷、信息弹窗和动作确认完全绘制在一张 WebGL 画布上。无需安装依赖；请用支持 WebGL 的浏览器通过本地 HTTP 打开。

```sh
python3 -m http.server 8091 --bind 127.0.0.1 --directory dist
```

在浏览器访问 <http://127.0.0.1:8091/>。进度保存在该浏览器与该地址的本地存储中。切换浏览器或端口不会带过去。

## 路径路由与存档隔离

所有模式共用同一入口路径（`/`）与单张 WebGL 画布，通过互斥查询参数选择案件、后端引擎与独立本地存储命名空间：

| URL 选择参数 | 模式与引擎 | 主存档键（`:home` 同前缀） |
| --- | --- | --- |
| 裸 URL（无查询参数，如 `/`） | 原型 0.1（`dist/game.mjs`） | `summoning-prototype-v01` |
| `?reform=justice` / `?reform=wary` | v0.2《改革》试玩（`dist/game.mjs`） | `summoning-prototype-v01:reform:<profile>` |
| `?expedition=wary` / `?expedition=indecisive` | v0.3《征战》连关试玩（`dist/v03-engine.mjs`） | `summoning-prototype-v03:expedition:<profile>` |
| `?desire=self-interested` | v0.4《欲望》利己线试玩（`dist/v04-desire.mjs`） | `summoning-prototype-v04:desire:self-interested` |

- **严格防串写（fail closed）**：任何未识别的 selector 键／值，或多种 selector 同时出现、同一 selector 重复出现（如 `?desire=self-interested&expedition=wary`、`?expedition=wary&expedition=indecisive`、`?case=desire`），都会作为歧义／无效路由拒绝进入，停留在主菜单提示错误且**不写入默认存档键或任何既有存档**。
- **跨标签页锁与只读保护**：v0.3《征战》与 v0.4《欲望》共用按当前选定 `SAVE_KEY` 隔离的 Web Locks 协调器（`dist/v03-storage.mjs`）与显式陈旧冲突恢复流程；浏览器不支持或禁用 Web Locks 时进入只读保护，不得绕过锁覆盖本地存档。
- **公共设置键**：仅减少光效动画设置共享 `summoning-prototype-v01:settings`，各案件存档键与 `:home` 标记互不混写。

## 试玩 v0.2

- 在主菜单选择「试办改革 · 正义感」或「试办改革 · 多疑」。两版的案底相同，但被召唤者的顾虑、可核实的材料和最佳收尾不同。
- 该案须有两处独立来源支持身份判断。案卷显示材料类型与来历，转述不作证，原件和同源副印只计一次。
- 送返之外的一部分处理会影响下一案的工具选择。若想比较两种性格，结案后可返回主菜单切换。
- 若正在调查原型 0.1，先存返主菜单，再选试玩即可。原存档和两种试玩分别保存；三个模式的案件进度和局外货币互不覆盖。

## 操作

- 点发光的人物、物件或出口，浮窗里确认行动。直接热点有金色提示，暗线索没有高亮或划过提示但可以点击。选中回声夹可显形部分线索。
- 在调查案卷提交被召唤者及相关证据，再决定如何收尾。
- 首案结案后可回局补给或携物直行。点选后需确认。
- 开局的「证物换位版」改变首案登记簿的位置，不改案底。
- 按 `H` 显示或隐藏角色立绘和现场功能叠层，不消耗行动时间。按 `M` 或点右上角「主菜单」，可存档返回、调整减少光效动画设置，或确认放弃本轮。已结算的局外货币会保留。
- 点箱子上方的万用雨伞查看致命／非致命武器攻击、技能和魔法分类。条目是暂不能使用的占位，不影响现有战斗。

## 项目结构

- `dist/game.mjs`、`dist/case-data.mjs`、`dist/reform.mjs`：案件数据、数据校验与状态转移。
- `dist/index.html`：只挂载一张游戏画布。
- `dist/app.mjs`、`dist/webgl.mjs`、`dist/hud-gl.mjs`、`dist/scene-gl.mjs`、`dist/ui-logic.mjs`：画布交互、WebGL 渲染器、主题 HUD、场景热点和弹层几何。
- `dist/assets/`：占位插画。
- `test/engine.test.mjs`：身份查证、评分、战斗、补给、时钟、奖励和旧存档验证。
- `docs/PROTOTYPE.md`：第一版原型设计；`docs/REFORM.md`：v0.2 第一关的规则、玩法与测试口径；`docs/CASE-AUTHORING.md` 记录现有数据接口与待定挑战规范。

```sh
node --test test/*.test.mjs
```

可用项目已有的 Playwright 与 Chromium 环境运行 `node test/browser-smoke.cjs`，覆盖单画布、命中区域和显形前后的表现。

此版未包含完整五关、混沌局、正式结局或局外成长树。
