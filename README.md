# 书签体检

书签体检是一个 Chrome / Edge 扩展，用来找出书签里已经打不开的页面。

它只判断 HTTP 层面还能不能拿到响应：逐条请求书签的网址，拿到状态码就断开，不下载页面内容。404、410、域名解析失败、连接被拒直接算失效；401、403、429 和 5xx 说明站点还活着，只是拒绝自动请求，单独列成可疑，由你自己判断。

清理不直接删。选中的书签会被移进「其他书签 / 失效书签备份 / 时间」，原来的文件夹和位置一并记下来，点撤销就能放回去。确认没用的也可以彻底删除，会要求再确认一次。

![主界面](store/screenshots/01-overview.png)

## 功能

- 扫描全部书签，结果分正常、失效、可疑、跳过
- 按文件夹组织成可折叠的树，文件夹行直接显示子树里的失效数
- 判定口径有严格、标准、宽松三档，也可以逐项调整
- 备份文件夹可撤销，删除前可导出 HTML
- 深色和浅色跟随系统

## 安装

从源码构建：

```bash
pnpm install
pnpm build
```

打开 `chrome://extensions`，开启开发者模式，点「加载已解压的扩展程序」，选项目下的 `dist` 目录。Edge 在 `edge://extensions` 里操作相同。

目前不准备提交 Chrome 或 Edge 应用商店，只能按上面的方式从源码安装。

## 使用

点工具栏图标打开面板，右上角「开始检测」。

扫描可以随时暂停。关掉页面不会丢已经测过的结果，下次打开点「继续」只测剩下的。

顶部标签按结果筛选，也可以按标题或地址搜索。文件夹行左边的复选框选中整个子树。

选中之后点「删除」，弹窗里选择移入备份还是彻底删除。

## 判定规则

默认使用「标准」口径：

| 情况                           | 严格 | 标准 | 宽松 |
| ------------------------------ | ---- | ---- | ---- |
| 404 / 410                      | 失效 | 失效 | 失效 |
| DNS 失败 / 连接被拒 / 证书错误 | 失效 | 失效 | 失效 |
| 超时（默认 10 秒）             | 可疑 | 失效 | 失效 |
| 401 / 403 / 429                | 可疑 | 可疑 | 失效 |
| 5xx                            | 可疑 | 可疑 | 失效 |
| 跳转到其他域名                 | 可疑 | 可疑 | 可疑 |

设置里可以脱离预设，逐项改这六类，也可以调超时、并发数和是否跳过内网地址。

## 权限

| 权限            | 用途                                     |
| --------------- | ---------------------------------------- |
| `bookmarks`     | 读取书签树，移入备份，还原，彻底删除     |
| `storage`       | 保存检测结果、设置和备份记录，只存在本机 |
| `favicon`       | 从浏览器本地图标缓存取书签图标           |
| `http://*/*` 等 | 检测任意书签地址，只读响应头，不读内容   |

扩展不连接自己的服务器，没有统计和上报。检测请求发往书签指向的站点，不带 Cookie 和 Referer，拿到响应头就断开。

完整说明见 [store/privacy-policy.html](store/privacy-policy.html)。

## 开发

需要 Node 22 或更高，以及 pnpm 12。用 corepack 安装对应版本的 pnpm：

```bash
corepack enable
pnpm install
```

| 命令            | 作用                                                           |
| --------------- | -------------------------------------------------------------- |
| `pnpm dev`      | 开发服务器，打开 http://localhost:5173/dev.html 可以直接看界面 |
| `pnpm build`    | 类型检查并打包到 `dist`                                        |
| `pnpm watch`    | 监听构建，改完在扩展管理页点刷新                               |
| `pnpm lint`     | Biome 检查格式和 lint                                          |
| `pnpm lint:fix` | 自动修复可修的问题                                             |
| `pnpm format`   | 只做格式化                                                     |
| `pnpm test`     | 单元测试                                                       |
| `pnpm validate` | lint、类型检查和单测一起跑，提交前用它                         |
| `pnpm package`  | 打包成可以上传商店的 zip                                       |

`dev.html` 用 `src/dev/mock.ts` 模拟 `chrome.bookmarks` 和 `chrome.storage`，没有扩展环境也能开发和截图，构建时不会打进 `dist`。

`manifest.json` 放在项目根目录，构建时由 `vite.config.ts` 里的插件写进 `dist`，版本号取自 `package.json`，只需要改这一处。

## 扫描是怎么实现的

- 每条书签只发一次 `GET`，拿到响应头就 `body.cancel()`，不下载正文
- 不用 `HEAD`：一部分服务器对 HEAD 支持不好，会把正常页面误判成失效
- 全局并发默认 6，同一个域名同时只跑一个，避免把某个站打挂
- 跟随重定向并记录最终地址，域名变了标成可疑
- 扫描跑在扩展自己的标签页里。service worker 空闲 30 秒会被浏览器杀掉，放不下几万条书签的扫描
- 结果每 200ms 批量更新一次界面，每 1.5 秒写一次存储

## 测试

单元测试覆盖判定规则、书签树摊平、筛选后的行、扫描调度和备份还原。备份部分用内存版的 `chrome.bookmarks` 跑，不碰真实数据。

e2e 在真实 Chrome 里跑 `dev.html`，覆盖扫描、筛选、折叠、选择、移入备份、刷新、撤销和彻底删除。先在一个终端起 `pnpm dev`，再跑：

```bash
node tools/e2e.mjs
```

截图：

```bash
node tools/shot.mjs <url> <out.png> --click=开始检测 --wait=重新检测 --dark=1
```

这些脚本默认使用系统里安装的 Chrome。换成 Chrome for Testing 或 Chromium 的话，用 `CHROME_PATH` 指向可执行文件。

## 打包

```bash
pnpm package
```

产物在 `release/bookmark-doctor-<版本>.zip`，`manifest.json` 在压缩包根目录。这个包在 Chrome 和 Edge 里都能加载，也是提交商店时用的格式。

Windows 自带的 `Compress-Archive` 会把条目路径写成反斜杠，Chrome 不认，所以打包脚本自己生成 zip。

如果以后打算提交商店，素材和文案可以这样重新生成：

```bash
node tools/icons.mjs        # 扩展图标和商店 logo
node tools/promo.mjs        # 440×280 宣传图
node tools/store-shots.mjs  # 1280×800 截图，需要先 pnpm dev
```

商店表单要填的文案、权限理由和提交清单整理在 [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md)，目前只是留档。

打 `v*` 标签会触发 Release 工作流：先跑 lint、单测和构建，再打包，然后用 `CHANGELOG.md` 里对应版本的段落作为发布说明，把 zip 传到 GitHub Release。打标签前记得先改 `package.json` 的版本，工作流会校验两者一致。

## 目录

```
src/
├─ background.ts          点图标打开面板
├─ app/                   React 界面
│  ├─ App.tsx             布局，把下面几个 hook 接起来
│  ├─ components/         书签树、确认弹窗、设置抽屉、favicon、图标
│  ├─ hooks/              useScanSession、useSelection、useBookmarkActions、useFocusTrap
│  └─ styles.css          设计令牌和亮暗色
├─ lib/
│  ├─ classify.ts         状态码到判定的纯函数
│  ├─ checker.ts          单条检测
│  ├─ scanner.ts          按域名分组的并发调度
│  ├─ bookmarks.ts        书签树拍平成层级结构
│  ├─ tree.ts             层级加筛选，生成可渲染的行
│  ├─ trash.ts            备份、还原、彻底删除、导出
│  ├─ settings.ts         预设和校验
│  ├─ store.ts            chrome.storage 读写
│  ├─ urls.ts             地址与内网判断
│  ├─ format.ts           时间与耗时格式化
│  ├─ constants.ts        共享常量
│  └─ types.ts            公共类型
└─ dev/                   开发用的 chrome.* 模拟
public/icons/             扩展图标 16 / 32 / 48 / 128
store/                    商店素材：logo、宣传图、截图、隐私政策
tools/                    图标、截图、e2e、打包脚本
manifest.json             扩展清单，构建时写进 dist
LICENSE                   MIT
CHANGELOG.md              版本记录
```

## 已知限制

- 判断不了软 404：页面删了但站点还返回 200 的情况测不出来
- 需要登录的页面返回 401/403，默认只算可疑，不会进删除列表
- 反爬拦截（Cloudflare 等）同样只能标成可疑
- `fetch` 失败时浏览器不给具体原因，DNS 失败、证书错误和连接被拒都显示成「无法连接」
- favicon 来自浏览器本地缓存，没缓存过的站点显示域名首字母
- 书签树是 div 加 grid 模拟的表格，没有 treegrid 语义。要补得同时实现方向键导航，暂时没做
- Chrome 137 起正式版不再支持 `--load-extension`，`tools/verify.mjs` 需要把 `CHROME_PATH` 指向 Chrome for Testing 或 Chromium

## 许可证

[MIT](LICENSE)，版权归 [hmilyld.com](https://hmilyld.com) 所有，作者 GitHub [@hmilyld](https://github.com/hmilyld)。

版本变更见 [CHANGELOG.md](CHANGELOG.md)。
