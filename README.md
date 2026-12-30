# Yehack · Play / Make / Write

Yehack 是一个基于原生 HTML、CSS 与 JavaScript 的纯静态多页面个人站点（博客 / 游戏档案 / 工具箱），部署在 GitHub Pages 并绑定自定义域名 <https://www.yehack.com>（见 `CNAME`）。没有后端、没有打包器、没有第三方运行时依赖。

站点由「页面清单 + 模块化内容」驱动：

- `scripts/pages.mjs` 是唯一页面清单与站点共享常量，构建时据此向各页 HTML 注入 `<head>`、header 与 footer，并生成 `sitemap.xml` 中的固定路由。
- 每篇文章是一个自包含目录 `articles/<slug>/`（`article.js` + 同目录封面/媒体），统一阅读页 `/article/?slug=<slug>` 在运行时按需 `import()` 对应模块。
- 每个工具是一个自包含目录 `tools/<slug>/tool.js`，工具箱页按 `tools/data/tools.json` 逐个动态加载并挂载。
- 页面文案与目录数据放在各自目录的 `data/` 下：`page.js` 为手写 ESM 文案模块，`articles.json`、`tools.json`、`feed.xml`、`sitemap.xml` 由构建生成。

## 技术形态

- **纯静态**：HTML + CSS + 原生 ESM JavaScript，GitHub Pages 直接托管仓库文件。
- **多页面**：每个页面是独立 HTML 骨架，导航为常规页面跳转，不使用整页替换式 SPA。
- **零依赖工具链**：`scripts/` 下的 Node 脚本仅使用 Node 内置模块，无需 `npm install`，只在开发与发布前运行。
- **页面清单驱动**：`scripts/pages.mjs` 的 `PAGES` 统一管理路由、标题、描述、样式、脚本与导航；页面 HTML 只保留固定骨架与三对注入标记。
- **缓存版本号**：构建注入的所有本地 CSS/JS 引用统一带 `?v=ASSET_VERSION`（当前 `20261229-1`）；升级版本只需修改 `scripts/pages.mjs` 的 `ASSET_VERSION` 并重新构建。`js/site.js` 会从自身脚本的 `v` 派生 `/js/pet.js?v=`，无需单独配置。

## 环境要求与常用命令

需要 Node.js（建议 20.11 及以上版本；无需安装依赖；当前环境可用绝对路径 `C:\Program Files\nodejs\node.exe`）。不要用 `file://` 直接双击打开 HTML：页面通过 `fetch` 读取 JSON、通过 ESM 动态 `import()` 加载页面文案、文章与工具模块，必须经由 HTTP 访问。

```powershell
npm run dev       # 启动本地预览 http://localhost:8000
npm run build     # 构建：注入页面头尾、生成文章与工具索引、RSS 与站点地图
npm run validate  # 全站一致性校验
```

- 若 PowerShell 因执行策略阻止 `npm.ps1`，请改用 `npm.cmd run build`（或 `npm.cmd run dev`、`npm.cmd run validate`）。
- 也可直接用 node 调用脚本：`node scripts/build-site.mjs`、`node scripts/validate-site.mjs`、`node scripts/serve.mjs`。若当前终端 PATH 未刷新，可使用绝对路径：
  ```powershell
  & "C:\Program Files\nodejs\node.exe" scripts\build-site.mjs
  ```
- 本地服务端口默认 `8000`，可用 `node scripts/serve.mjs 8080` 或环境变量 `PORT` 覆盖。

## 目录结构

```text
.
├── index.html                 # 首页主路由（固定骨架：hero / collections 静态 + JS 渲染最近文章）
├── 404.html                   # GitHub Pages 404 + 旧链接跳转脚本
├── article/
│   └── index.html             # 统一文章阅读页（/article/?slug=<slug>）
├── articles/
│   ├── index.html             # 文章归档页（.article-grid 由 JS 渲染）
│   ├── data/
│   │   ├── page.js            # 归档页文案（手写）
│   │   └── articles.json      # [构建生成] 文章索引（勿手改）
│   └── <slug>/                # 每篇文章一个自包含目录
│       ├── article.js         # 文章模块（default export，内容唯一来源）
│       ├── cover.webp         # 可选封面（≤ 350 KB）
│       └── cover-480.webp     # 可选封面缩略图（480px 宽，供卡片 srcset）
├── about/
│   ├── index.html             # 关于页壳
│   └── data/page.js           # 关于页全部内容（手写）
├── games/
│   ├── index.html             # 游戏档案页壳
│   └── data/
│       ├── page.js            # 游戏页文案 / note（手写）
│       └── games.json         # 游戏清单（含封面图 URL，手写）
├── tools/
│   ├── index.html             # 工具箱页壳
│   ├── data/
│   │   ├── page.js            # 工具箱页文案（手写）
│   │   └── tools.json         # [构建生成] 工具索引（勿手改）
│   └── <slug>/tool.js         # 每个工具自包含模块
├── assets/
│   ├── backgrounds/           # 10 张站点背景图（webp，清单固定在 js/site.js 与 scripts/lib.mjs）
│   ├── brand/                 # 品牌资源：Yehack.svg / yehack.png
│   └── pet/                   # 像素宠物素材：pixel-pet.gif / explosion.gif
├── css/                       # site.css（全站外壳）+ 各页面独立样式
├── js/                        # site.js、pet.js、utils.js 与各页面模块
├── scripts/
│   ├── pages.mjs              # 唯一页面清单与共享常量、注入块渲染（纯 ESM）
│   ├── lib.mjs                # 共享加载 / 校验 / 渲染（文章、工具、页面数据）
│   ├── build-site.mjs         # 构建：页面注入 + 生成文章/工具索引、RSS、sitemap
│   ├── validate-site.mjs      # 全站一致性校验
│   └── serve.mjs              # 零依赖本地静态服务器
├── feed.xml                   # [构建生成] RSS（勿手改）
├── sitemap.xml                # [构建生成] 站点地图（勿手改）
├── robots.txt                 # 爬虫规则
├── CNAME                      # GitHub Pages 自定义域名：www.yehack.com
└── package.json               # npm scripts（dev / build / validate）
```

> 标记为 `[构建生成]` 的文件不需要手改；各页面 HTML 的三对注入标记之间也是构建生成区域，**不要手动编辑**。内容更新请改 `articles/<slug>/article.js`、`tools/<slug>/tool.js`、`*/data/page.js`、`games/data/games.json` 或 `scripts/pages.mjs`，然后运行 `npm run build`。

## 页面清单与注入机制

`scripts/pages.mjs` 导出：

| 导出 | 说明 |
| --- | --- |
| `SITE_URL` | 站点根地址 `https://www.yehack.com` |
| `ASSET_VERSION` | 本地 CSS/JS 的统一缓存版本号（当前 `20261229-1`） |
| `PAGES` | 页面清单数组，每项字段：`id`、`file`、`route`、`dataPage`、`nav`、`navLabel`（可选，存在即进入主导航）、`title`、`description`、`canonical`、`robots`（可选，仅 `'noindex'`）、`sitemap`、`styles`、`modules` |
| `NAV_ITEMS` | 由 `PAGES` 中带 `navLabel` 的条目生成主导航 |
| `SITEMAP_ROUTES` | 由 `PAGES` 中 `sitemap: true` 的条目生成 sitemap 固定路由 |
| `renderHeadBlock` / `renderHeaderBlock` / `renderFooterBlock` / `injectRegions` | 注入块渲染函数 |

每个页面的 HTML 是固定骨架，必须包含三对标记，且每对只能出现一次：

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <!-- SITE_HEAD_START -->
  <!-- SITE_HEAD_END -->
</head>
<body data-page="about">
  <!-- SITE_HEADER_START -->
  <!-- SITE_HEADER_END -->
  <main id="main">…</main>
  <!-- SITE_FOOTER_START -->
  <!-- SITE_FOOTER_END -->
</body>
</html>
```

`npm run build` 向三对标记注入：

- `SITE_HEAD`：内联预绘脚本（添加 `html.js` 类并按 `sessionStorage['yehack:bg']` 恢复背景）、`theme-color`、`description`、icon、`canonical`（`canonical: true` 时）、`noindex`（`robots: 'noindex'` 时）、RSS、`title`、按 `styles` 输出的 `/css/<name>.css?v=ASSET_VERSION`、经典 `defer` 的 `/js/site.js?v=ASSET_VERSION`、按 `modules` 输出的 `<script type="module" src="/js/<name>.js?v=ASSET_VERSION">`。
- `SITE_HEADER`：背景层、像素宠物容器、`site-header`（品牌、基于 `NAV_ITEMS` 的 `data-nav` 导航、背景/风格/明暗切换按钮与菜单按钮）以及风格切换提示。
- `SITE_FOOTER`：`site-footer`（品牌、标语、RSS、GitHub 链接）。

> `scripts/pages.mjs` 是纯 ESM 模块，不得从 `lib.mjs` 导入（`lib.mjs` 依赖 `pages.mjs` 的 `SITE_URL`），以免出现循环依赖。

### 新增 / 删除页面

1. 新建或删除页面目录与 `index.html` 骨架：保留 `charset`、`viewport`、三对注入标记、`<body data-page="...">`、`main` 容器与 `<noscript>` 说明；若为数据页，在 `data/page.js` 写文案，并在 `js/` 添加对应的页面模块。
2. 在 `scripts/pages.mjs` 的 `PAGES` 中增删条目：`file` 为仓库相对路径，`route` 以 `/` 开头且唯一，`dataPage` 对应页面 `<body data-page="...">`；填写 `navLabel` 才会进入主导航（`nav` 需指向带 `navLabel` 的页面 `id` 或为 `null`）；`sitemap: true` 才会写入 `sitemap.xml` 固定路由；`styles`、`modules` 分别对应 `/css/<name>.css` 与 `/js/<name>.js`。
3. 运行 `npm run build`，再运行 `npm run validate`。
4. 运行 `npm run dev` 本地预览。

## 数据与渲染约定

- **手写页面文案模块**：`about/data/page.js`、`articles/data/page.js`、`games/data/page.js`、`tools/data/page.js` 均为 ESM `default export` 的纯数据对象（不访问 DOM），且必须包含：

  ```js
  export default {
    intro: {
      eyebrow: '…',                     // 小眉标
      titleLines: ['第一行', '第二行'], // 标题行（字符串数组）
      intro: '…'                        // 简介段落
    },
    // 其余字段按页面需要添加，如 searchPlaceholder、filterAllLabel、loadingText、note 等
  };
  ```

- **DOM 读取数据路径**：页面模块通过容器上的 `data-page-content`（页面文案模块路径）与 `data-source`（JSON 数据路径）读取数据：
  - 首页：`[data-home-articles][data-source="/articles/data/articles.json"]`（`js/home.js` 渲染最近 4 篇）
  - 归档页：`[data-article-list][data-source="/articles/data/articles.json"]`（`js/articles.js` 负责筛选、搜索、分页，每页 5 篇）
  - 关于页：`<main data-page-content="/about/data/page.js">`（`js/about.js`）
  - 游戏 / 工具页：`[data-catalog]` + `data-source`（`js/catalog.js`）；工具工作区 `[data-tool-workspace][data-source="/tools/data/tools.json"]`（`js/toolbox.js`）
  - 阅读页：`[data-reader-root]`（`js/reader.js` 按 `?slug=` 动态 `import('/articles/<slug>/article.js')`）
- **构建生成，勿手改**：`articles/data/articles.json`、`tools/data/tools.json`、`feed.xml`、`sitemap.xml` 以及各页 HTML 的三对注入区。
- **浏览器端 JS 约束**：`js/*.js` 统一用 `js/utils.js` 的 `el`（写入 `textContent`）构建 DOM，禁止使用 `innerHTML`；不使用 `setInterval` 轮询；`fetch` 不使用 `no-store` / `no-cache` 绕过缓存。
- **`js/` 模块职责**：
  - `site.js`：站点外壳（导航高亮、明暗主题、5 套风格与卡片样式切换、随机背景会话复用，空闲时注入 `pet.js`）。
  - `pet.js`：像素宠物交互（碰撞、点击弹飞，支持 `prefers-reduced-motion` 与页面可见性处理）。
  - `utils.js`：`el`、`$`、`$$`、`fetchJson`、`importData`、`renderPageIntro`。
  - `home.js`、`about.js`、`articles.js`、`catalog.js`、`toolbox.js`、`reader.js`：各页面模块。

## 文章管理（新增 / 修改 / 删除）

文章唯一内容源是 `articles/<slug>/article.js`。`<slug>` 即目录名，必须为小写 kebab-case（正则 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，只允许小写字母、数字和连字符，例如 `writing-useful-code-comments`）。`articles/` 下每个子目录都会被当作一篇文章扫描校验；除 `articles/index.html` 外，`articles/` 下不允许残留其它 HTML 文件（如 `<slug>/index.html`）。

文章阅读地址为 `/article/?slug=<slug>`。

### 新增文章

1. 新建目录 `articles/<slug>/`（例如 `articles/my-new-note/`）。
2. 在该目录新建 `article.js`，默认导出文章对象（完整字段与 8 种正文块见下方示例）。
3. 把封面与正文媒体放进该文章目录（可建子目录，如 `./media/example.webp`、`./media/demo.mp4`），在 `article.js` 中一律用 `./` 相对路径引用。
4. （可选但强烈建议）生成 480px 宽的封面缩略图：封面为 `cover.webp` 时命名为同目录 `cover-480.webp`；其它文件名则用 `<文件名去扩展名>-480.webp`。存在时卡片会输出 `srcset` / `sizes`。
5. 运行 `npm run build`：自动重新生成 `articles/data/articles.json`、`tools/data/tools.json`、`feed.xml`、`sitemap.xml` 并刷新各页注入区。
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
- 阅读时长（`readingTimeMinutes`：中日韩字符数 ÷ 300 + 英文词数 ÷ 200 向上取整，最少 1 分钟）与媒体数量（`mediaCounts`：图片 / 视频数量）由脚本按正文自动计算，无需手填。
- 索引顶层的 `updatedAt` 取所有文章 `updatedAt || date` 的最大值，由构建自动重算；`feed.xml`、`sitemap.xml` 与 `articles/data/articles.json` 同样由构建生成，勿手改。

### 修改文章

直接编辑对应 `articles/<slug>/article.js`，或替换同目录的封面 / 图片 / 视频 → 运行 `npm run build` → 运行 `npm run validate`。若内容有实质修改，请把 `updatedAt` 更新为修改当天（不得早于 `date`）。

### 删除文章

删除整个 `articles/<slug>/` 目录 → 运行 `npm run build` → 运行 `npm run validate`。索引、RSS 与站点地图会自动清理，无需手动改动其它文件。

### 资源限制

| 资源类型 | 允许的扩展名 | 大小上限 |
| --- | --- | --- |
| 图片（封面 / 正文图片 / 视频海报） | `.avif` `.gif` `.jpg` `.jpeg` `.png` `.webp` | 350 KB |
| 视频 | `.mp4` `.webm` `.ogg` | 12 MB |

- 缩略图 `cover-480.webp` 为可选项，存在时同样受 350 KB 限制；建议提供，卡片会输出 `srcset` / `sizes`，小屏设备加载更快也更省流量。
- 用 Pillow 生成 480px 宽 WebP 缩略图的示例（按需替换 `<slug>`；环境可用 Python 3.13 + Pillow）：

```bash
python -c "from PIL import Image; im=Image.open('articles/<slug>/cover.webp'); w=480; h=round(im.height*w/im.width); im.resize((w,h), Image.LANCZOS).save('articles/<slug>/cover-480.webp','WEBP',quality=80,method=6)"
```

## 工具箱管理（新增 / 修改 / 删除）

每个工具是 `tools/<slug>/tool.js` 自包含模块，slug 目录名规则与文章相同（小写 kebab-case）；`tools/data/` 为数据目录，不会被当作工具扫描。

### 工具模块契约

```js
// tools/my-tool/tool.js
export default {
  title: '工具名称',           // 必填，非空字符串
  category: '文本与数据',       // 必填，非空字符串
  description: '一句话说明。',  // 必填，非空字符串
  tags: ['关键词'],            // 必填，非空字符串数组
  order: 15,                   // 可选，有限数字，控制展示顺序（越小越靠前）
  mount(panel, api) {          // 必填，函数；构建与校验会在 Node 直接 import 本文件
    const input = api.el('textarea');
    input.setAttribute('aria-label', '输入内容');
    const actions = api.el('div', 'tool-panel-actions');
    const button = api.el('button', '', '复制内容');
    button.type = 'button';
    button.addEventListener('click', async () => {
      await api.copyText(input.value);
      api.flashButtonLabel(button, '已复制'); // 默认 1500ms 后恢复原文字
    });
    actions.append(button);
    panel.append(input, actions);
  },
};
```

- **顶层限制**：`tool.js` 顶层不得访问 DOM、不得有 `import` 语句——构建与校验会在 Node 环境直接 `import()` 该模块，DOM 与浏览器 API 只能在 `mount` 内使用。
- **`panel` 外壳由 `js/toolbox.js` 生成**：形如 `<section class="tool-panel" id="tool-<slug>" data-tool="<slug>">`，已包含 `.eyebrow`（分类）、`h2`（标题）与描述段落，因此 `mount` 只需把控件追加到 `panel`。
- **可用 `api`**：
  - `api.el(tag, className, text)`：创建元素（用 `textContent` 写入文本，类名可选）。
  - `api.flashButtonLabel(button, label, timeout = 1500)`：临时替换按钮文字并在超时后恢复原文字。
  - `api.copyText(text)`：异步写入剪贴板（失败时由工具自行提示）。
- **类名契约**：保持现有工具使用的类名，如 `.tool-panel-actions`、`.tool-output`（用 `textContent` 输出结果，错误时加 `.tool-error` 并设置 `data-state="error"` / `data-state="result"`），样式位于 `css/tools.css`。
- **排序**：声明了 `order` 的工具按 `order` 升序排在前面，未声明 `order` 的排在后面并按 slug 字典序；`tools/index.html` 的目录卡片按同一顺序展示，可通过 `#tool-<slug>` 锚点跳到对应面板。
- **新增**：新建 `tools/<slug>/tool.js` → 运行 `npm run build`（自动扫描生成 `tools/data/tools.json`）→ 运行 `npm run validate`。
- **修改**：直接编辑 `tools/<slug>/tool.js` → 运行 `npm run build` → 运行 `npm run validate`。
- **删除**：删除 `tools/<slug>/` 整个目录 → 运行 `npm run build` → 运行 `npm run validate`。
- `tools/data/tools.json` 由构建扫描生成，勿手改。

## 游戏与页面内容

- `games/data/games.json`：手写游戏清单（非空 JSON 数组），每项包含 `title`、`platform`、`description`、`tags`、`url` 及必填 `cover`（HTTPS 图片 URL，通过外部 URL 加载；卡片顶部展示封面，加载失败时显示首字母占位）；游戏外链在新标签页打开。工具卡片没有 `cover` 字段，不展示媒体区。
- `games/data/page.js`：游戏页文案（`intro`、`searchPlaceholder`、`filterAllLabel`、`loadingText`、`note` 等）。
- `about/data/page.js`：关于页全部内容（`intro`、`copy`、`aside`、`contact`）。
- `articles/data/page.js`、`tools/data/page.js`：归档页与工具箱页文案。
- 修改手写数据或文案后运行 `npm run validate`；若涉及构建生成的索引与站点地图，请先运行 `npm run build`。所有工具数据只在浏览器本地处理，不会上传。

## 校验概览（`npm run validate`）

`scripts/validate-site.mjs` 零依赖、系统性检查以下维度，发现任何问题都会汇总打印 `ERROR: …` 并以退出码 1 失败；全部通过则输出 `validate-site: OK …`：

- **文章模块**：slug 规则、必填字段与日期合法性、媒体相对路径 / 扩展名 / 大小限制、可选 480px 缩略图、8 种正文块结构；`articles/` 下不允许残留 `<slug>/index.html` 等 HTML（`articles/index.html` 除外）。
- **工具模块**：`tools/<slug>/tool.js` 可被 Node 直接导入，默认导出对象字段（`title` / `category` / `description` / `tags` / `mount` / `order`）合法、slug 规则；顶层不得依赖 DOM 或 `import`。
- **页面数据**：`about/data/page.js`、`articles/data/page.js`、`games/data/page.js`、`tools/data/page.js` 存在且默认导出对象含合法 `intro`（`eyebrow` 字符串、`titleLines` 为 1–2 行非空字符串数组、`intro` 字符串）；`games/data/games.json` 为合法非空数组，且每项 `cover` 必须为合法 HTTPS URL。
- **生成物一致性**：`articles/data/articles.json`、`tools/data/tools.json` 与源码重算结果逐项一致（文章索引不含 `content` 字段）；`feed.xml`、`sitemap.xml` 的文章链接均为 `https://www.yehack.com/article/?slug=<slug>` 形式且不含旧式 `/articles/<slug>/` 链接，条目数与文章数一致；`feed.xml` 逐 `<item>` 校验恰好包含一个 `<guid>` 与一个 `<link>`，且全部 guid / link 与文章 URL 集合（含重复次数）精确匹配。
- **页面与清单 / 注入区一致**：`scripts/pages.mjs` 清单合法（`id` / `file` / `route` 唯一、必填字段完整、`nav` 指向有效页面）；各 HTML 的三对注入区唯一且与清单渲染结果一致；本地 CSS/JS 带统一 `?v=`、文件存在且各页脚本加载规则正确；根相对链接指向的文件存在；并对 `404.html` 的旧链接跳转脚本做行为级测试（各旧路径的 `location.replace` 结果符合预期）。
- **JS 约束**：必需脚本存在；`js/site.js` 动态加载 `/js/pet.js` 且版本一致并包含背景清单；全部 `js/*.js` 统一校验不使用 `innerHTML`、`setInterval`、`no-store` / `no-cache` 等被弃用模式；`js/reader.js` 动态 import 文章模块并包含媒体预览、复制链接、打印等钩子。
- **资源与 CSS**：`assets/backgrounds/` 恰为 10 张指定 `.webp`，文件名与 `js/site.js` / 校验清单大小写精确匹配；品牌与宠物资源存在且非空；CSS 媒体查询断点仅允许 `1024` / `760` / `480`，禁止 `100vw`。
- **`package.json`**：可解析且包含 `build` / `validate` / `dev` 脚本。

## 旧链接兼容与部署

`404.html` 内置脚本负责把旧地址跳转到新地址：

- `/articles/<slug>`、`/articles/<slug>/`、`/articles/<slug>/index.html` → `/article/?slug=<slug>`
- `/article.html?slug=<slug>` → `/article/?slug=<slug>`；无 `slug` 的 `/article.html` → `/article/`

本地预览与部署：

- `npm run dev` 启动零依赖静态服务器（默认 `http://localhost:8000`）：目录请求自动回退到 `index.html`，未命中返回 `404.html`（HTTP 状态码 404），内置路径穿越防护，仅支持 `GET` / `HEAD`，提供常见静态资源 MIME 类型。
- 部署：将改动（**包含重新生成的产物**：各页注入区、`articles/data/articles.json`、`tools/data/tools.json`、`feed.xml`、`sitemap.xml`）提交并推送到 `main` 分支，GitHub Pages 自动发布；自定义域名配置保留在 `CNAME`（`www.yehack.com`）。
- 本地流程：修改 → `npm run build` → `npm run validate` → `npm run dev` 预览 → 提交推送。
