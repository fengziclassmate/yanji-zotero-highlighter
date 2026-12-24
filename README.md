# 研迹 · Zotero 网页标注

在 Edge 里选中论文原文或中文译文，用颜色分类，写下批注。点击 **更新笔记**，研迹会把摘录按分类整理到 Zotero 对应文献下的同一份笔记里。

**Edge 0.25.0** · **适用于 Zotero 10** · **配套插件 0.11.0**

[**下载课题组安装包（ZIP）**](https://github.com/fengziclassmate/yanji-zotero-highlighter/raw/refs/heads/main/dist/yanji-0.25.0.zip)　[安装与使用指南](docs/GUIDE.md)　[新版变化](docs/CHANGELOG-0.25.0.md)　[常见问题](docs/GUIDE.md#常见问题)

> 第一次使用，下载上面的 **一个 ZIP** 即可。完整解压到长期保留的目录，打开包内的 **先读我.html**。不需要安装 Node.js、Python，也不需要把 Zotero 账号密码交给研迹。

![选中论文里的中文译文后，直接点选颜色分类或添加批注](docs/ux-025-toolbar.png)

## 先选需要的功能

| 我想做什么 | 需要安装或开启什么 |
| --- | --- |
| 网页划线、写批注、收藏稍后读、专注计时 | 加载 Edge 扩展 |
| 按 DOI 或 arXiv 编号关联文献，创建和更新分类笔记 | 再打开 Zotero 10，启用本机通信，首次写入时授权 |
| 将 PDF 和补充材料归档、自动入库、写入 PDF 原生高亮、编辑条目和比较文献 | 再安装包内的 Zotero 配套插件 |
| 使用自己的文献笔记模板 | 装好配套插件，并在 Zotero 启用 Better Notes 的 `[item]» 模板 |
| 翻译当前标题、参考文献、推荐文章或 Cited by | 在研迹的「偏好设置 → 翻译」选择服务，按需勾选范围 |
| 边看双语正文边标注 | 可配合沉浸式翻译。PDF 的双语阅读方式见[使用指南](docs/GUIDE.md#双语阅读与-pdf-标注) |

## 安装与第一次使用

1. **加载到 Edge。** 在地址栏打开 `edge://extensions/»，开启「开发人员模式」，点击「加载解压缩的扩展」，选中解压后的 **`yanji-edge» 文件夹**。进入该文件夹应能直接看到 `manifest.json»。固定研迹图标，刷新已打开的论文页。
2. **连接 Zotero。** 在 Zotero 10 打开「设置 → 高级」，勾选「允许此计算机上的其他应用程序与 Zotero 通信」。保持 Zotero 运行。在研迹侧栏点击 Zotero 右侧的刷新图标，如有提示，允许访问 `127.0.0.1»。
3. **按需安装配套插件。** 在 Zotero 打开「工具 → 插件」，把 `yanji-zotero-0.11.0.xpi» 拖到插件窗口安装。首次保存 PDF 时，点击「保存 PDF」中的文件夹图标，选择自己的文献库根目录。
4. **试一次完整流程。** 打开一篇「我的文库」里已有的、有 DOI 的论文正文。选一句话，点 `Content»，再点「更新笔记」。在 Zotero 弹窗中允许写入。再标一句、再更新一次，确认原来的研迹笔记里出现了第二条摘录。

如果文献还没入库，可以先标注。等 PDF 已识别为带 DOI 的上级条目，再打开文章或点击「更新笔记」。匹配到多条时，由你选择正确的一条。

[微软的本地扩展安装说明](https://learn.microsoft.com/zh-cn/microsoft-edge/extensions/getting-started/extension-sideloading) · [Zotero 本机通信设置](https://www.zotero.org/support/dev/web_api/v3/local_api) · [Zotero 插件安装说明](https://www.zotero.org/support/plugins)

## 看看实际界面

以下为 0.25.0 在独立 Edge 中的实机截图。论文、目录和笔记均为演示数据。点击截图可查看原图。

| 阅读与分类 | 查找和编辑批注 | PDF 保存与日期核对 |
| :---: | :---: | :---: |
| [![文章标题、DOI、翻译、Zotero 与九色标注侧栏](docs/ux-025-sidebar.png)](docs/ux-025-sidebar.png) | [![搜索工作日并在侧栏修改批注](docs/ux-025-edit.png)](docs/ux-025-edit.png) | [![选择保存位置并比较锁定的发表日与网页接收日](docs/ux-025-save-pdf.png)](docs/ux-025-save-pdf.png) |

### 读一篇论文

- **九色分类。** 可以改颜色、名称、含义和顺序。搜索摘录、批注、英文句对和章节，或只看有批注的内容。侧栏可放在右侧、顶部或底部。
- **中英句对。** 点击「对齐」，核对本地规则给出的英文候选。确认后可定位到 Zotero 的 PDF 附件，选择匹配位置并写入高亮。
- **规范归档。** 手动填写中文关键词，检查目录、日期与简称。确认的接收日优先，文件名用 `a» 标记。手动日期锁定后不会被自动覆盖。补充材料可以随正文一起保存。
- **专注阅读。** 设定本轮目标，默认专注 25 分钟、休息 5 分钟。可暂停、继续或提前结束。[查看计时窗口](docs/ux-025-focus.png)

### 比较多篇论文

从 Zotero 选择文献，按笔记中的栏目对照研究问题、数据、方法和结果。点击「来源」可以回看原笔记。表内补写独立保存，可导出 Markdown 或 CSV。

![文献比较表，三篇模拟论文按研究问题、数据、方法和结果排列](docs/ux-025-comparison.png)

### 把标注习惯带给同门

「偏好设置 → 配置与备份 → 导入配置」可载入安装包中的 [课题组配置](config/课题组配置.json)。不导入也能使用默认九色。每人自行授权 Zotero、设定本机目录和[翻译服务](docs/ux-025-translation.png)。

![阅读与浮窗设置，可选择摘录行数、调整按钮大小、预览划词工具栏](docs/ux-025-preferences.png)

## 升级与数据安全

- **更新已有扩展** 请先在「配置与备份 → 个人数据备份」导出备份。把新版 `yanji-edge» 内的文件复制到原安装目录，保留路径。到 `edge://extensions/» 重新加载研迹，再刷新论文页。不要先卸载。
- **分享给同门** 请发安装包或确认过的「导出配置」。个人备份包含阅读数据，不要发到群里。比较表请单独导出。翻译密钥和 Zotero 写入授权不随课题组配置分发。
- **隐私与访问** 研迹在匹配的网页中加载划词脚本。标注先留在当前浏览器。启用标题翻译后，相应标题会发往你选择的翻译服务。下载论文仍需具备网站访问权限。阅读器自动另存为功能面向 Windows。[了解各项权限](docs/GUIDE.md#权限与本机数据)

[单独下载 Zotero 配套插件](https://github.com/fengziclassmate/yanji-zotero-highlighter/raw/refs/heads/main/dist/yanji-zotero-0.11.0.xpi) · [文件校验值](dist/SHA256SUMS-0.25.0.txt) · [开发与测试](docs/DEVELOPMENT.md) · [反馈问题](https://github.com/fengziclassmate/yanji-zotero-highlighter/issues)

界面沿用 Radix Colors。PDF 阅读器随包提供 PDF.js。第三方许可见 [Radix Colors 声明](yanji-edge/Radix-Colors-LICENSE.txt) 和 [PDF.js 来源及许可](yanji-edge/vendor/pdfjs/SOURCE.txt)。
