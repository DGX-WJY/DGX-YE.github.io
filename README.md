# Yehack · Play / Make / Write

Yehack 是一个基于原生 HTML、CSS 与 JavaScript 的纯静态多页面个人站点（博客 / 游戏档案 / 工具箱），部署目标为 GitHub Pages（站点地址 <https://www.yehack.com>）。没有后端、没有打包器、没有第三方运行时依赖。

文章采用「每篇一个目录 + ESM 模块」的方式维护：唯一内容源是 `articles/<slug>/article.js`，本地 Node 脚本负责校验文章、生成轻量索引 / RSS / 站点地图，并把静态卡片注入首页与归档页。浏览器端只加载静态产物。

## 技术形态

- **纯静态**：HTML + CSS + 原生 ESM JavaScript，GitHub Pages 直接托管仓库文件。
- **多页面**：每个目录页都是独立的 HTML 文件，导航为常规页面跳转，不使用整页替换式 SPA。
- **零依赖工具链**：`scripts/` 下 4 个 Node 脚本（共享库 + 构建 + 校验 + 本地服务）仅使用 Node 内置模块，无需 `npm install`，只在开发与发布前运行。
- **缓存版本号**：本地 CSS/JS 引用统一带 `?v=` 查询参数（如 `?v=20261228-1`）；修改样式或脚本后请同步递增该版本号，避免浏览器 / CDN 复用旧文件。

## 目录结构

```text
.
├── index.html                 # 首页（<!-- HOME_ARTICLES_START/END --> 之间为构建注入卡片，勿手改）
├── article.html               # 文章阅读页外壳（js/reader.js 按 ?slug= 动态加载文章）
├── articles/
│   ├── index.html             # 文章归档（<!-- ARTICLE_CARDS_START/END --> 之间为构建注入卡片，勿手改）
│   └── <slug>/                # 每篇文章一个目录
│       ├── article.js         # 文章模块（default export，内容唯一来源）
│       ├── cover.webp         # 可选封面（≤ 350 KB）
│       └── cover-480.webp     # 可选封面缩略图（480px 宽，供卡片 srcset 使用）
├── games/index.html           # 游戏档案与推荐
├── tools/index.html           # 工具目录与本地交互工具
├── about/index.html           # 关于页
├── 404.html                   # GitHub Pages 404（含旧式 /articles/<slug>/ 链接跳转逻辑）
├── data/
│   ├── articles-index.json    # [构建生成] 文章元数据索引（勿手改）
│   ├── games.json             # 游戏目录数据（手动维护）
│   └── tools.json             # 工具目录数据（手动维护）
├── feed.xml                   # [构建生成] RSS 订阅（勿手改）
├── sitemap.xml                # [构建生成] 站点地图（勿手改）
├── assets/
│   ├── backgrounds/           # 10 张站点背景图（webp）
│   ├── brand/                 # 品牌资源：Yehack.svg / yehack.png
│   └── pet/                   # 像素宠物素材：pixel-pet.gif / explosion.gif
├── css/                       # site.css（全站外壳）+ 各页面独立样式
├── js/                        # site.js + pet.js + utils.js + 各页面模块（articles/reader/catalog/toolbox）
├── scripts/
│   ├── lib.mjs                # 共享常量、文章加载校验、内容渲染（build 与 validate 共用）
│   ├── build-articles.mjs     # 构建：索引 / RSS / sitemap / 首页与归档卡片注入
│   ├── validate-site.mjs      # 全站一致性校验
│   └── serve.mjs              # 零依赖本地静态服务器
├── package.json               # npm scripts（dev / build / validate）
├── robots.txt                 # 爬虫规则
└── CNAME                      # GitHub Pages 自定义域名
```

> 标记为 `[构建生成]` 的文件，以及 `index.html`、`articles/index.html` 两处注入标记之间的内容，均由 `npm run build` 自动覆盖生成，**不要手动编辑**；请通过修改 `articles/<slug>/article.js` 或媒体文件来更新内容。

## 常用命令

需要 Node.js（建议 20.11 及以上版本；无需安装依赖）。

```powershell
npm run dev       # 启动本地预览 http://localhost:8000
npm run build     # 构建：更新索引、RSS、sitemap、首页与归档静态卡片
npm run validate  # 全站校验：文章、生成物、HTML、JS、CSS、资源、package.json
```

- 若 PowerShell 因执行策略阻止 `npm.ps1`，请改用 `npm.cmd run build`（或 `npm.cmd run dev`、`npm.cmd run validate`）。
- 也可直接用 node 调用：`node scripts/build-articles.mjs`、`node scripts/validate-site.mjs`、`node scripts/serve.mjs`。
- 本地服务端口默认 `8000`，可用 `node scripts/serve.mjs 8080` 或环境变量 `PORT` 覆盖。
- 不要用 `file://` 直接双击打开 HTML：页面通过 `fetch` 读取 JSON、通过 ESM 动态 `import()` 加载文章模块，必须经由 HTTP 访问。

## 文章管理（新增 / 修改 / 删除）

文章唯一内容源是 `articles/<slug>/article.js`。`<slug>` 必须为小写 kebab-case（正则 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，只允许小写字母、数字和连字符，例如 `writing-useful-code-comments`）。`articles/` 下每个子目录都会被当作一篇文章扫描校验；子目录里不允许残留 `index.html` 等 HTML 文件。

### 新增文章

1. 新建目录 `articles/<slug>/`（例如 `articles/my-new-note/`）。
2. 在该目录新建 `article.js`，默认导出一个文章对象（完整字段与 8 种正文块见下方示例）。
3. 把封面与正文媒体放进该文章目录（可建子目录，如 `./media/example.webp`、`./media/demo.mp4`），在 `article.js` 中一律用 `./` 相对路径引用。
4. （可选但强烈建议）生成 480px 宽的封面缩略图：封面为 `cover.webp` 时命名为同目录 `cover-480.webp`；其它文件名则用 `<文件名去扩展名>-480.webp`。
5. 运行 `npm run build`：自动重新生成 `data/articles-index.json`、`feed.xml`、`sitemap.xml`，并更新 `index.html` 首页最新 4 篇卡片与 `articles/index.html` 按日期倒序前 5 篇归档卡片。
6. 运行 `npm run validate`，确认全站校验通过。
7. 提交变更并推送到 `main` 分支，等待 GitHub Pages 发布。

### 字段与正文块示例

```js
// articles/my-new-note/article.js
export default {
  title: '文章标题',                // 必填，非空字符串
  summary: '一两句话的文章摘要',     // 必填，非空字符串
  date: '2026-10-05',               // 必填，YYYY-MM-DD 格式的真实日期
  // updatedAt: '2026-10-08',       // 可选；内容实质修改时填写，须 ≥ date
  category: '开发',                 // 必填，非空字符串
  tags: ['Web', '随笔'],            // 必填，非空字符串数组

  cover: './cover.webp',            // 可选；图片白名单、≤350KB、解析后必须位于本文章目录内
  coverAlt: '封面替代文字',          // 设置了 cover 时必填，非空字符串

  content: [
    // 1) 纯字符串：普通段落
    '这是第一段纯文本段落。',

    // 2) paragraph：显式段落
    { type: 'paragraph', text: '显式写法的段落。' },

    // 3) heading：小标题，level 仅支持 2 或 3（缺省按 2 处理）
    { type: 'heading', text: '二级小标题', level: 2 },

    // 4) quote：引用块
    { type: 'quote', text: '被引用的一段话。' },

    // 5) list：列表，ordered 可选布尔（true 为有序列表，缺省为无序）
    { type: 'list', ordered: true, items: ['步骤一', '步骤二'] },
    { type: 'list', items: ['无序项 A', '无序项 B'] },

    // 6) image：正文图片，src 相对路径，alt 必填，caption 可选
    {
      type: 'image',
      src: './media/example.webp',
      alt: '图片说明（无障碍文本）',
      caption: '可选图注'
    },

    // 7) video：正文视频，poster 可选（同目录图片 ≤350KB），caption 可选
    {
      type: 'video',
      src: './media/demo.mp4',
      poster: './media/demo-poster.webp',
      caption: '可选图注'
    },

    // 8) code：代码块，code 必填，lang 可选
    {
      type: 'code',
      lang: 'js',
      code: 'console.log("hello");'
    }
  ]
};
```

- 正文文本一律按纯文本转义，不解析 HTML。
- 媒体路径必须以 `./` 开头，禁止 `../`、反斜杠、控制字符、绝对路径与 URL 编码路径穿越；解析后不得跳出文章目录。
- 未知的 `content` 块类型、缺失文件或超限文件都会让 `build` / `validate` 报 `ERROR: …` 并失败。
- 阅读时长（`readingTimeMinutes`：中日韩字符数 ÷ 300 + 英文词数 ÷ 200 向上取整，最少 1 分钟）与媒体数量（`mediaCounts`）由脚本按正文自动计算，无需手填。

### 修改文章

直接编辑对应 `articles/<slug>/article.js`，或替换同目录的封面 / 图片 / 视频 → 运行 `npm run build` → 运行 `npm run validate`。若内容有实质修改，请把 `updatedAt` 更新为修改当天（不得早于 `date`）。

### 删除文章

删除整个 `articles/<slug>/` 目录 → 运行 `npm run build` → 运行 `npm run validate`。索引、RSS、站点地图以及首页 / 归档注入卡片会自动清理，无需手动改动其它文件。

### 资源限制

| 资源类型 | 允许的扩展名 | 大小上限 |
| --- | --- | --- |
| 图片（封面 / 正文图片 / 视频海报） | `.avif` `.gif` `.jpg` `.jpeg` `.png` `.webp` | 350 KB |
| 视频 | `.mp4` `.webm` `.ogg` | 12 MB |

- 缩略图 `cover-480.webp` 为可选项，但建议提供：存在时卡片会输出 `srcset` / `sizes`，小屏设备加载更快也更省流量。
- 用 Pillow 生成 480px 宽 WebP 缩略图的示例（按需替换 `<slug>`）：

```bash
python -c "from PIL import Image; im=Image.open('articles/<slug>/cover.webp'); w=480; h=round(im.height*w/im.width); im.resize((w,h), Image.LANCZOS).save('articles/<slug>/cover-480.webp','WEBP',quality=80,method=6)"
```

## 编辑游戏和工具目录

- `data/games.json`：游戏名称、平台、简介、标签和商店链接（必须是非空数组）。
- `data/tools.json`：工具名称、分类、简介和标签（必须是非空数组）；本地交互工具（JSON 整理、UTF-8 Base64、HEX/RGB/HSL 颜色转换等）的实现位于 `js/toolbox.js`。
- 修改后运行 `npm run validate`（会校验两个 JSON 可解析且为非空数组）。游戏外链在新标签页打开；工具数据全程留在浏览器本地处理。

## 校验内容概览（`npm run validate`）

`scripts/validate-site.mjs` 零依赖、系统性检查以下内容，发现任何问题都会汇总打印 `ERROR: …` 并以退出码 1 失败；全部通过则输出 `validate-site: OK …`：

- **文章模块**：slug 规则、必填字段与日期合法性、媒体相对路径 / 扩展名 / 大小限制、缩略图规则、8 种正文块结构；`articles/` 下不允许残留 `<slug>/index.html` 等 HTML。
- **生成物一致性**：`data/articles-index.json` 与源码重算结果逐项一致且不含 `content` 字段；`feed.xml`、`sitemap.xml` 的文章链接均为 `https://www.yehack.com/article.html?slug=<slug>` 形式且不含旧式 `/articles/<slug>/` 链接。
- **HTML 页面**（7 个）：公共外壳（header/footer/背景/像素宠物/主题色/RSS/图标）、`data-nav` 与 header/footer 在页面间逐字一致、本地 css/js 引用带 `?v=` 且文件存在、根相对链接指向的文件存在、各页脚本加载规则（经典 `defer` 的 `/js/site.js`，各页 module 脚本）、首页与归档注入标记及卡片数量。
- **JS / CSS / 资源**：必需脚本齐全且不含被弃用模式、CSS 媒体查询断点仅 1024/760/480 且无 `100vw`、`assets/backgrounds/` 恰为 10 张指定 webp、品牌与宠物资源存在。
- **`package.json`**：可解析且包含 `build` / `validate` / `dev` 脚本。

## 本地预览与部署

- `npm run dev` 启动零依赖静态服务器（默认 `http://localhost:8000`）：目录请求自动回退到 `index.html`，未命中返回 `404.html`（HTTP 状态码 404），内置路径穿越防护，仅支持 `GET` / `HEAD`，提供常见静态资源 MIME 类型。
- 部署：将改动（**包含重新生成的产物**）提交并推送到 `main` 分支，GitHub Pages 自动发布；自定义域名配置保留在 `CNAME`。
- 本地流程：修改 → `npm run build` → `npm run validate` → `npm run dev` 预览 → 提交推送。
