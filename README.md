# 异世界召唤？禁止！（原生像素 WebGL 前端 v0.2）

时空管理局外勤调查游戏。全新从零编写的**单 WebGL 画布**原生像素前端，采用「黄铜暮色像素侦探」视觉语言；保留原有状态机与存档规范（`dist/game.mjs`、`dist/reform.mjs`、`dist/case-data.mjs` 未修改），完整覆盖 v0.2《改革：泵站的新规》（正义感／多疑双性格）、v0.1《钟楼借来的客人》（标准版／证物换位版）以及次案《渡口的误召》（含旧货梯旁通标尺路线）。

## 快速启动与原生 PNG 导出

无需安装任何第三方依赖，直接用 Node 生成 1× 原生像素 PNG（用于 1× 审阅）并通过本地静态服务器打开 `dist/`：

```sh
# 1. 可选：从同一套像素源数据导出全部 1× 原生 PNG 到 dist/assets/pixel/
node scripts/generate-pixel-pngs.mjs

# 2. 启动本地静态服务（支持 WebGL 的现代浏览器访问）
python3 -m http.server 8091 --bind 127.0.0.1 --directory dist
```

浏览器打开 <http://127.0.0.1:8091/> 即可游玩。运行时 WebGL 纹理与上述脚本导出 PNG 均由 `dist/pixel/assets.mjs` 同一份整数格 RGBA 原生像素数据生成，严格以 `gl.NEAREST` 最近邻采样渲染；UI 界面文字通过离屏 2D 画布栅格化为独立清晰纹理，全页仅一张可见 `<canvas id="game">`（无 DOM 游戏层，无 2D 画布回退）。

## 原生像素规格与可编辑源

所有场景、立绘、NPC、物件、道具与 HUD 图标均在固定整数低分辨率网格上从零绘制，绝无高清图缩采样、滤镜或后置马赛克：

| 类别 | 原生网格 | 覆盖资产 |
| --- | --- | --- |
| 场景底图 | `320 × 180` | `scene_works`（泵站前庭）、`scene_control`（调压机房）、`scene_square` / `scene_square_dusk`（钟楼广场日间／黄昏）、`scene_office`（文书房）、`scene_tower`（钟楼内侧）、`scene_pier`（渡口）、`scene_store`（仓房） |
| 主角全身立绘 | `64 × 128` | `protagonist_healthy`（无碍）、`protagonist_injured`（受伤）、`protagonist_critical`（重伤），底部裁去脚与部分小腿 |
| 场景 NPC | `28 × 40` | 伊芙、埃达、弥娅、伊诺、执政官、修船人、货主、守卫（共 8 名，均带 1px 深色轮廓） |
| 交互物件 | `28 × 28` | 门扉、告示板、账簿、结案文书台、石台、手推车、暗线索铜纹钥、旧货梯吊篮、接收环残响 |
| 道具与雨伞 | `32×16` / `16×16` / `48×18` | 回声夹（2×1 格）、铜纹钥、制式开锁器、旁通标尺、万用雨伞 |

可编辑源目录：
- `dist/pixel/palettes.mjs`：分材质固定调色板（石材、黄铜、铁器、木料、纸张、布料、肤色、天色、光效）
- `dist/pixel/canvas-grid.mjs`：纯整数像素网格、Bayer 4×4 抖动渐变、Bresenham 线段、ASCII 索引色矩阵印章与 1px 外轮廓生成
- `dist/pixel/sprites.mjs`：主角、NPC、物件、道具与万用雨伞手绘像素矩阵／构图
- `dist/pixel/scenes.mjs`：全部 7 区域（含广场黄昏差分）的分层 320×180 场景构图
- `dist/pixel/assets.mjs`：统一资产清单与 `buildAllPixelAssets()`

## 界面布局与操作

- **左侧**：全身主角立绘（底部裁去脚与部分小腿），随健康状态（无碍／受伤／重伤）切换像素差分，不显示数字血条。
- **中央**：满屏原生像素场景与无遮挡交互舞台。直接热点带金色名牌与悬停反馈；**暗线索**（如文书房桌角的铜纹钥、换位版广场公示架）无高亮、无名牌、无手形光标，但仍可直接点击；**道具显形目标**（接收环残响、钟楼召唤台残响、仓房手推车残响）需在行李箱选中「回声夹」后显形。
- **右侧黄铜框架**：右上固定「主菜单 [M]」、黄铜行动钟、案卷／等候按钮、区域小地图、位于行李箱正上方的**万用雨伞**（点开查看致命／非致命／技能／魔法占位分类），以及 **3×3 网格行李箱**（回声夹占 2×1，其余道具占 1×1）。
- **快捷键**：
  - `H`：隐藏／恢复立绘与界面叠层（纯快捷键，无屏幕按钮，不耗时间）
  - `M`：打开／关闭主菜单（继续调查、存返主菜单、减少动画设置、二次确认放弃本轮）
  - `D`：快速打开调查案卷（分列核实事实与人物说法、提交身份；收尾行动在主区域场景中执行）
  - `1`–`3`：快速选中／取消行李箱道具
  - `Tab` / 方向键 + `Enter` / `Space`、`Esc`：键盘导航与安全取消

## 可复现测试与自动化调试导出

```sh
# 引擎既有规则回归测试
node --test test/engine.test.mjs

# 原生像素资产、PNG 编码、多分辨率无遮挡布局与全路线 UI 集成测试
node --test test/pixel-frontend.test.mjs
```

页面同时提供只读、无存档泄露、无序列化的调试导出 `window.__SP_DEBUG__`（由纯模块 `dist/layout.mjs` 的 `exportDebugRegions` 驱动），供浏览器坐标自动化使用：
- `window.__SP_DEBUG__.getLayout()`：当前视口尺寸、舞台区域、立绘、HUD 控件、所有热点及弹层精确矩形
- `window.__SP_DEBUG__.getHitRegions()`：当前可交互命中区清单（含 `mode`、`revealed`、`clickable`、`cursor`）
- `window.__SP_DEBUG__.getViewSummary()`：不含个人存档的当前阶段／区域／时钟／道具／证据摘要
- `window.__SP_DEBUG__.getCanvasMetrics()`：单画布 WebGL 尺寸、DPR 与页面可见 `<canvas>` 计数

## 项目结构

- `dist/game.mjs`、`dist/reform.mjs`、`dist/case-data.mjs`：原始游戏状态机与案件数据（保持未改动）
- `dist/index.html`：仅挂载单张全屏 `<canvas id="game">`
- `dist/app.mjs`：WebGL 启动、指针／触屏／键盘输入与 `window.__SP_DEBUG__`
- `dist/gl-renderer.mjs`：纯 WebGL 1.0 渲染器（`NEAREST` 原生像素纹理 + 离屏文字纹理缓存）
- `dist/layout.mjs`：无 DOM 纯布局、命中框与 `exportDebugRegions`
- `dist/ui-state.mjs`：纯 UI 状态机与沿用原保存键的安全存档适配
- `dist/pixel/*`：原生像素调色板、网格引擎、精灵与全区域场景源
- `scripts/generate-pixel-pngs.mjs`：无依赖 1× 原生 PNG 导出脚本
- `test/engine.test.mjs`、`test/pixel-frontend.test.mjs`：引擎与原生像素前端自动化测试
