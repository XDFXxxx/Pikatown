# 皮卡堂家具图鉴

纯静态的皮卡堂家具图鉴，收录官方家具库的 15,743 条数据与本地缩略图。无需服务器、无需构建工具，双击 `index.html` 就能离线浏览。

## 功能

- 官方家具数据：名称、描述、分类、价格、交易/互动/动画标签、占地尺寸、互动动作
- 本地缩略图：15,744 张官方像素图，`file://` 下直接加载
- 搜索：中文、全拼、首字母，例如「灯笼」「denglong」「dl」；中文走二元组倒排索引
- 分类与标签：20 个分类、3 类属性、只看收藏
- 虚拟滚动：1.5 万条数据只渲染视口内的卡片
- 移动端 4 列 / 2 列切换；PC 端全宽工作台、侧栏筛选、6–10 列自适应、双栏详情
- 收藏使用 `localStorage` 持久化
- 检查 GitHub Release 更新：静默检查、红点提醒、更新日志与下载入口

## 快速开始

1. 下载或克隆整个目录，确保 `assets/` 与 `index.html` 在同一层。
2. 双击 `index.html`，或执行：

   ```bash
   open index.html
   ```

3. Chrome、Edge、Safari 都可以直接打开；不需要启动本地服务器。

整个目录约 66 MB，其中 `assets/furni/` 是 62 MB 的缩略图。移动目录、压缩、上传 GitHub 时都要把 `assets/` 一起带上。

## 文件结构

```text
.
├─ index.html                 页面结构
├─ styles.css                 样式与响应式布局
├─ app.js                     列表、搜索、筛选、收藏、更新检查
├─ data.js                    15,743 条官方家具数据（由脚本生成）
├─ version.js                 版本号与 GitHub 仓库配置
├─ assets/furni/              官方缩略图，按代码前缀分目录
├─ tools/build_catalog.py     官方数据抓取与 data.js 生成脚本
├─ .github/workflows/release.yml  推送 v* 标签时自动打包 Release
└─ README.md
```

## 数据替换

`data.js` 由 `tools/build_catalog.py` 生成，不建议手改。

- 单张图片替换：直接覆盖 `assets/furni/<前缀>/<代码>.png`，保持透明底、正方形即可。
- 重新抓取官方数据：

  ```bash
  python3 -m pip install requests pillow pypinyin
  python3 tools/build_catalog.py
  ```

  脚本会读取官方资源站 `web.picatown.com` 的配置与缩略图，已存在的图片会自动跳过。脚本里的 `RESLIST_NAME` 是官方资源清单文件名，官方更新后需要同步修改。

- 数据来源：皮卡堂官方 `furniConfig.json`、`decoConfig.json`、`propConfig.json` 与资源包。分类由官方代码前缀归并，并对少量经典家具做了语义修正。

## 版本与更新检查

编辑 `version.js`：

```js
window.APP_CONFIG = {
  version: "1.0.0",
  repo: "XDFXxxx/Pikatown"
};
```

需要修改的地方：

- `repo`：当前已配置为 `"XDFXxxx/Pikatown"`。如果你 fork、重命名或迁移仓库，把这里改成新的 `"用户名/仓库名"`。必须是**公开仓库**，否则未登录的浏览器读不到 Release。
- `version`：发布新版本前改成和标签一致。标签 `v1.1.0` 对应 `version: "1.1.0"`。

更新检查逻辑：

- 页面启动约 2 秒后静默请求 `https://api.github.com/repos/{repo}/releases/latest`
- 读取 `tag_name`，去掉 `v` 前缀后与本地 `version` 做语义化比较
- 6 小时内只检查一次，结果缓存在 `localStorage`
- 有新版本时，右上角「图鉴」胶囊出现红点；打开图鉴档案可以看到版本号、状态和「检查更新」按钮
- 更新弹窗展示版本号、Release 说明与下载按钮；优先使用 `assets[0].browser_download_url`，没有附件时回退到 `main.zip`
- 仓库没有 Release、接口 404、限流 403、断网或跨域失败都会给出提示，不影响本地浏览
- 未填写 `repo` 时不会发起请求，只提示去配置

注意：

- GitHub 未登录接口限流是每小时 60 次，6 小时缓存足够日常使用。
- `file://` 下 Chrome 可以正常请求 GitHub API；部分浏览器会拦截跨域请求，失败时更新检查不可用，但图鉴本身不受影响。需要稳定检查时，建议用 GitHub Pages 以 HTTPS 打开。
- 私有仓库无法在浏览器中匿名读取 Release，更新检查会失败。

## 发布到 GitHub

### 第一次推送

在项目目录执行：

```bash
git init
git add .
git commit -m "feat: 皮卡堂家具图鉴 v1.0.0"
git branch -M main
git remote add origin https://github.com/XDFXxxx/Pikatown.git
git push -u origin main
```

首次推送包含 15,744 张图片，体积约 62 MB，网络慢时需要等一会儿。单张图片都很小，不需要 Git LFS。

如果仓库已经存在，把 `git remote add` 换成（当前项目对应的是这个地址）：

```bash
git remote set-url origin https://github.com/XDFXxxx/Pikatown.git
```

### 可选：GitHub Pages

仓库页面进入 **Settings → Pages**，选择 **Deploy from a branch**，分支选 `main`、目录选 `/ (root)`，保存后即可通过 `https://xdfxxxx.github.io/Pikatown/` 访问。

Pages 有 1 GB 站点限制，当前 66 MB 在范围内。首次部署 1.5 万个文件可能需要几分钟。

### 发布第一个版本

先把 `version.js` 的 `version` 保持为 `1.0.0`，然后：

```bash
git add version.js
git commit -m "chore: release v1.0.0"
git tag v1.0.0
git push origin v1.0.0
```

推送标签后，`.github/workflows/release.yml` 会：

1. 检查 `version.js` 是否与标签一致（不一致会给出警告）
2. 把 `index.html`、`styles.css`、`data.js`、`app.js`、`version.js`、`README.md`、`assets/` 打成 `pikatown-furniture-v1.0.0.zip`
3. 创建对应的 GitHub Release，并上传这个 zip

之后每次发版：改 `version.js` → 提交 → 打新标签 → 推送标签。

如果默认分支不是 `main`，需要把 `app.js` 中更新检查的回退地址 `archive/refs/heads/main.zip` 改成实际分支。

## 常见问题

**图片不显示？**  
确认 `assets/` 与 `index.html` 在同一目录，文件名大小写一致。

**检查更新一直失败？**  
检查 `version.js` 的 `repo` 是否填写、仓库是否公开、是否已有 Release；GitHub 接口限流时可以稍后再试。离线状态下不会影响图鉴浏览。

**全屏按钮没反应？**  
全屏使用浏览器 Fullscreen API，部分浏览器会拦截；可以用 F11（Windows/Linux）或 `⌃⌘F`（macOS）。

**为什么 Release 包这么大？**  
因为包含了 15,744 张官方缩略图；这是离线可用的前提。

## 版权说明

家具名称、描述、数据与缩略图的版权归皮卡堂官方所有。本项目仅用于本地学习、展示与个人整理，请勿用于商业用途。

把仓库设为公开或发布 Release 意味着重新分发官方素材，请先确认你有相应授权；如果只是个人使用，建议把仓库设为 **Private**。
