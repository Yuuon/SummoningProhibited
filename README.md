# 异世界召唤？禁止！

时空管理局外勤调查游戏。这个 Web 原型包含《钟楼借来的客人》和《渡口的误召》两案。

## 启动

游戏画面、探索、发现提示、案卷、信息弹窗和动作确认完全绘制在一张 WebGL 画布上。无需安装依赖；请用支持 WebGL 的浏览器通过本地 HTTP 打开。

```sh
python3 -m http.server 8091 --bind 127.0.0.1 --directory dist
```

在浏览器访问 <http://127.0.0.1:8091/>。进度保存在该浏览器与该地址的本地存储中。切换浏览器或端口不会带过去。

## 操作

- 点发光的人物、物件或出口，浮窗里确认行动。直接热点有金色提示，暗线索没有高亮或划过提示但可以点击。选中回声夹可显形部分线索。
- 在调查案卷提交被召唤者及相关证据，再决定如何收尾。
- 首案结案后可回局补给或携物直行。点选后需确认。
- 开局的「证物换位版」改变首案登记簿的位置，不改案底。

## 项目结构

- `dist/game.mjs`：案件内容、规则与状态转移。
- `dist/index.html`：只挂载一张游戏画布。
- `dist/app.mjs`、`dist/webgl.mjs`、`dist/hud-gl.mjs`、`dist/scene-gl.mjs`：画布交互、WebGL 渲染器、HUD 和场景热点。
- `dist/assets/`：占位插画。
- `test/engine.test.mjs`：两案、评分、战斗、补给、时钟与奖励验证。
- `docs/PROTOTYPE.md`：第一版原型设计。

```sh
node --test test/engine.test.mjs
```

可用项目已有的 Playwright 与 Chromium 环境运行 `node test/browser-smoke.cjs`，覆盖单画布、命中区域和显形前后的表现。

此版未包含完整五关、混沌局、正式结局或局外成长树。
