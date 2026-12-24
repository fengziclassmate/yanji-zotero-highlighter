# 开发与测试

当前源码对应 **研迹 Edge 0.25.0** 和 **Zotero 0.11.0**，支持 Zotero 10。最终用户请看[安装与使用](GUIDE.md)，加载已解压的扩展无需开发环境。

## 项目结构

| 目录 | 用途 |
| --- | --- |
| `yanji-edge/» | 原生 Manifest V3 扩展，含随包分发的 PDF.js |
| `zotero/» | 配套插件源码及 Zotero 更新清单 |
| `config/» | 可选的课题组配置 |
| `docs/» | 用户指南、界面截图和变更记录 |
| `tests/» | 核心测试、浏览器测试和本地模拟数据 |
| `scripts/» | 核心检查与本地打包 |
| `dist/» | 版本化安装包、配套 XPI 和校验值 |
| `dist/dev/»、`work/» | 本地构建与测试输出，不提交 |

## 运行测试

在仓库根目录使用 Node.js、npm、Python 3 和已安装的桌面 Edge。浏览器测试沿用项目的 Playwright 开发依赖。先创建临时输出目录。

```sh
npm install --ignore-scripts
node -e "require('node:fs').mkdirSync('work',{recursive:true})"
npm test
```

`npm test» 运行核心检查。浏览器测试需另外执行。以下示例覆盖本次更新的高频场景。

```sh
node tests/workspace-ui.test.cjs
node tests/workspace-recovery.test.cjs
node tests/settings-workflow.test.cjs
node tests/sidebar-layout.test.cjs
node tests/sidebar-dock.test.cjs
node tests/pdf-draft-ui.test.cjs
node tests/pdf-date-lock-ui.test.cjs
node tests/pdf-reader-ui.test.cjs
node tests/pdf-supplements-ui.test.cjs
node tests/comparison-ui.test.cjs
node tests/focus-ui.test.cjs
node tests/journal-history.test.cjs
npm run test:references
npm run test:sage
```

全部测试按文件单独执行时，可以在 PowerShell 使用以下命令。个别与 Windows 阅读器有关的场景需要 Windows。

```powershell
Get-ChildItem -LiteralPath tests -Filter '*.test.cjs' -File | Sort-Object Name | ForEach-Object {
    node $_.FullName
    if ($LASTEXITCODE -ne 0) { throw $_.Name }
}
```

请使用隔离的浏览器配置和模拟数据。不要把个人数据库、授权、真实下载签名地址、浏览器配置或演示时产生的完整标注备份放进仓库。模拟网页回归无法替代真实期刊的登录、站点验证和下载权限检查。

## 从源码打包

```sh
python scripts/package.py
```

脚本从两个 `manifest.json» 读取版本，生成 `dist/dev/» 下的开发 ZIP、配套 XPI 与校验清单。它不会发布到 GitHub，也不会修改正式更新源。开发 ZIP 面向开发者。给使用者分发的安装包另外包含离线指南、示例配置和界面截图。

以版本号、插件 ID 和校验值确认发布文件。XPI 根目录须直接包含 `manifest.json» 和 `bootstrap.js»。仓库中的 `zotero/updates.json» 对应独立 XPI，`update_hash» 使用该文件的 SHA-256。更新源不打入 XPI。

## 维护要点

- `view.js» 为侧栏、设置、专注和比较表分别保存缩放值。`annotation-list.js» 只索引当前文章。`annotationLines» 支持 2、3、5 和 0，0 表示全文。旧配置默认 3 行。
- `background.js» 按文献关联与标注版本提交笔记状态。写入时有新编辑就保留待更新状态。默认笔记的“我的总结”和模板笔记的“研迹网页标注”是分隔标题，修改渲染逻辑前请运行 `template-sync.test.cjs»。
- `pdf-document.js» 区分网页接收和发表日期。`pdf-download-ui.js» 管理按论文保存的草稿、独立日期锁和手动文件名。元数据仍使用完整年份，缩写只用于文件名、会议目录与来源标签。
- `pdf-reader.js» 和 `pdf-files.js» 提供本机 PDF 能力。Windows 的阅读器保存助手仅在需要时运行。配套插件新增的本机接口需要继续校验文库身份与写入授权。
- PDF.js 的版本与来源见 [SOURCE.txt](../yanji-edge/vendor/pdfjs/SOURCE.txt)。分发时保留其目录下各类许可文件及 [Radix Colors 声明](../yanji-edge/Radix-Colors-LICENSE.txt)。
