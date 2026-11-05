# Yehack · Play / Make / Write

基于原生 HTML、CSS 和 JavaScript 的多页面个人博客，部署目标为 GitHub Pages。无需 Node、打包器或后端服务。

## 项目结构

```text
.
├── index.html               # 首页
├── articles/index.html      # 文章归档、搜索、标签、分类和分页
├── articles/<slug>/         # 构建生成的独立文章 HTML 页面
├── article.html             # 旧文章链接兼容跳转
├── games/index.html         # 游戏档案与推荐
├── tools/index.html         # 工具目录和本地交互工具
├── about/index.html         # 关于页
├── 404.html                 # GitHub Pages 404 页面
├── assets/brand/            # 品牌图片
├── css/                     # 全站与逐页样式
├── data/                    # 文章、游戏、工具 JSON 数据
├── js/                      # 全站与逐页交互
├── feed.xml                 # RSS 订阅
└── sitemap.xml              # 搜索引擎站点地图
```

每个目录页都是真正独立的 HTML 页面，点击导航会进行常规页面跳转，不使用整页替换式 SPA。`css/site.css` 与 `js/site.js` 仅负责共享主题、导航等外壳；每个页面有独立的页面脚本和样式。

## 发布文章

编辑 `data/articles.json` 的 `articles` 数组并更新 `updatedAt`：

```json
{
  "slug": "my-new-note",
  "title": "文章标题",
  "date": "2026-10-05",
  "category": "开发",
  "summary": "文章摘要",
  "tags": ["Web", "随笔"],
  "content": ["正文第一段。", "正文第二段。"]
}
```

`slug` 使用唯一的小写英文字母、数字和连字符。正文数组兼容纯文本段落，也可用对象添加结构化内容：`{"type":"heading","text":"小标题","level":2}`、`{"type":"paragraph","text":"正文"}`、`{"type":"quote","text":"引用"}`、`{"type":"list","ordered":true,"items":["步骤一","步骤二"]}`、`{"type":"image","src":"/assets/data-meta/example.webp","alt":"图片说明","caption":"可选图注"}` 和 `{"type":"video","src":"/assets/data-meta/demo.mp4","poster":"/assets/data-meta/demo-poster.webp","caption":"可选图注"}`。所有文章封面、图片、视频和视频海报都必须放在 `assets/data-meta/`；图片建议使用压缩 WebP/AVIF 且不超过 350 KB，短视频不超过 12 MB。构建脚本会拒绝目录外、缺失或超限的媒体文件。正文图片点击后在适配屏幕的预览窗中查看；视频仅在点击后加载并打开独立播放器，关闭时释放播放资源。文章可选 `cover`、`coverAlt` 用于首页和归档封面。正文不解释 HTML，媒体说明文字会作为纯文本转义。`date` 是发布日期；文章内容有实质修改时设置可选的 `updatedAt`（YYYY-MM-DD），详情页会显示最后修改日期。阅读时长由正文中的中日韩字符和拉丁单词自动估算，无需手填。静态站点不提供真实阅读人数，因此不显示虚构浏览量。首页最新文章、文章归档、独立阅读页和上一篇/下一篇导航都使用同一份文章数据。更新文章后运行 `node scripts/build-articles.mjs`，它会重新生成文章索引、详情页、RSS 和站点地图；再运行 `node scripts/validate-site.mjs` 检查数据和页面。将源数据及生成结果提交、推送，GitHub Pages 完成部署后，访客刷新即可看到更新。

## 编辑游戏和工具目录

- `data/games.json`：游戏名称、平台、简介、标签和商店链接。
- `data/tools.json`：工具名称、分类、简介和标签。已有 JSON 整理器、UTF-8 Base64 编解码和 HEX/RGB/HSL 颜色转换工具。
- 修改条目即可更新对应列表。游戏条目的外链会在新标签页打开；工具数据留在浏览器内处理。

## 页面能力

- 响应式首页、文章归档、文章详情、游戏档案、工具箱、个人介绍和 404 页面。
- 文章标题/摘要/标签搜索、分类筛选、热门标签和分页；`/` 可聚焦搜索框。
- 阅读进度指示、上一篇/下一篇、复制链接、打印/保存 PDF、结构化文章元数据和 GitHub Discussions 讨论入口。
- 全站明暗主题切换、移动端导航、RSS 订阅和站点地图。
- 五套可切换的字体/配色风格，以及 AI 生成的背景图；每次载入新页面自动随机换图，手动切换壁纸时也会同步轮换卡片样式。背景使用宽度不超过 1600 px、建议小于 350 KB 的 WebP；保留原始 PNG，并在浏览器确认图片加载后再切换，避免加载时背景闪空。
- 隐藏式正文跳转入口替换为像素宠物 GIF：容器背景、边框和阴影完全透明，碰撞范围与横向宠物外框一致，具有重力、屏幕边缘反弹和鼠标碰撞/点击弹飞效果；鼠标碰撞时计数并闪烁附近文字，计数每到 10 的倍数会换色闪烁，触碰屏幕边缘时清零。在边缘停留 10 秒会自动弹跳；进入角落后在角落范围内来回碰撞累计 30 次会播放动画爆炸 GIF 并复生，鼠标弹飞会解除角落约束，防止宠物在未触边时困在角落内侧反复弹跳。爆炸后文本显示 4 秒，逐次加倍，超过 128 字后改为“魂归来兮”，字体从 2px 逐次增加到 64px 后冷却 5 秒并重新计数；长文本以滚动字幕显示，并根据屏幕边缘调整到宠物上方、下方或侧面，避开计数器。碰撞、弹跳、角落计数和爆炸文字会跨页面导航与刷新保留。浏览器不允许网页移动系统鼠标，页面用冲击光环模拟被弹开的效果。

## 本地预览与部署

直接双击 HTML 无法读取 JSON 数据。可使用 Python 标准库启动静态 HTTP 服务：

```bash
python3 -m http.server 8000
```

访问 `http://localhost:8000/`。编辑文章后运行 `node scripts/build-articles.mjs`，自动生成轻量文章索引、独立静态详情页、RSS 和站点地图。生成页面后再提交到 `main`，由 GitHub Pages 发布，仓库域名配置保留在 `CNAME`。
