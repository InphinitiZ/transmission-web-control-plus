# Transmission Web Control Plus

[下载 v2.0.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.0) · [正式版安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.0/release/INSTALL.md) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/InphinitiZ/transmission-web-control-plus/issues/new/choose)

Plus 是社区维护的 Transmission 网页界面，适合在浏览器里管理 NAS、Docker 或其他设备上的下载任务。安装包只有静态网页，使用已有的 Transmission 服务，无需额外后端。

**2.0.0 提供新版和经典版两套界面。** 首次打开仍进入经典版。桌面端点右上角「新版界面」，手机上打开菜单再点「新版界面」。新版顶部的「经典界面」可以随时切回。浏览器记住选择后，下次打开同一站点的 `/transmission/web/` 就能直接进入常用界面。

![新版桌面任务列表，示例任务和速度来自模拟数据](docs/modern-overview.png)

[任务详情截图](docs/modern-detail.png) · [手机深色模式截图](docs/modern-phone.png) · [新版操作指南](prototype/README.md) · [大列表测试结果](PERFORMANCE.md)

想试用新版列表的「活动中」、Tracker 警告和两级排序，可下载 [v2.0.1-rc.1 预发布版](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.1-rc.1)，按[候选版安装说明](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.1-rc.1/release/INSTALL.md)操作。

## 选择正式版下载包

| 使用场景 | 下载 | 如何使用 |
| --- | --- | --- |
| 想用脚本安装、升级和回退 | [完整工具包 · kit.zip](https://github.com/InphinitiZ/transmission-web-control-plus/releases/download/v2.0.0/twc-plus-2.0.0-kit.zip) | 包含网页、离线脚本和说明，脚本需要 Python 3.9+。 |
| Docker、手动部署或设备没有 Python | [纯网页包 · web.tar.gz](https://github.com/InphinitiZ/transmission-web-control-plus/releases/download/v2.0.0/twc-plus-2.0.0-web.tar.gz) | 解压到新目录，将 `TRANSMISSION_WEB_HOME` 指向解压出的 `web/`。 |

先下载同版 [SHA256SUMS](https://github.com/InphinitiZ/transmission-web-control-plus/releases/download/v2.0.0/twc-plus-2.0.0-SHA256SUMS) 并[核对文件](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.0/release/INSTALL.md)。建议保留原界面，使用独立目录部署。环境变量生效后，访问原来的 `/transmission/web/`，确认页面版本为 **2.0.0**。Docker 用户可直接参考 [Compose 配置](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.0/release/INSTALL.md#docker-compose-示例)。

从 Plus 1.x 或 2.0 试用版升级时，请使用新工具包中的脚本和同版校验文件。自动生成的 Source code 压缩包用于开发。旧版上游在线安装脚本会下载原项目的文件，请改用上面的 Plus 发布包。

## 新版怎么用

| 想做什么 | 从哪里开始 |
| --- | --- |
| 查找任务 | 搜索名称、标签或站点，按状态、目录和带宽分组组合筛选。默认连续滚动，可改成分页，桌面端可拖动列和调整列宽。 |
| 看详情和改文件 | 点击任务名，桌面右侧打开详情，手机上全屏显示。在「文件」选下载内容、调优先级或重命名。其他分页显示 Tracker、节点和分片。 |
| 批量添加 | 点「添加任务」，拖入多个 `.torrent` 文件，或每行输入一个磁力链接、哈希或种子网址。支持指定下载目录和标签。本地种子可预选文件，链接需等元数据就绪。 |
| 批量改任务 | 勾选后右键或点该行的「…」。可按服务端能力改标签、限速、顺序下载、分配带宽分组或替换 Tracker。**新版仅替换所选任务中完全匹配的地址**，提交前先核对预览。 |
| 修改偏好 | 点齿轮，选择简体中文、繁體中文或 English。界面偏好只保存在当前浏览器。下载、限速、做种、网络与分组设置会写到服务端，对其他客户端也生效。 |

两套界面连接同一服务。切换界面不会撤销对任务或服务端的修改。需要经典版的本地标签迁移、插件或全库 Tracker 替换时，可直接切回。新版加载失败时可手动打开 `/transmission/web/index.html`。两套界面的支持范围见[协议对照](RPC_COMPATIBILITY.md#plus-200-双界面)。

## 经典版常用功能

| 功能 | 使用方法 | 适用版本 |
| --- | --- | --- |
| [分片来源](DEVELOPMENT.md#分片来源) | 单选任务，查看本地已有、缺失但有来源、暂无来源的分片，筛选并定位文件。 | Transmission 4.0 起，文件定位需 4.1 |
| [Tracker 分组](DEVELOPMENT.md#tracker-分组) | 新建、删除或调整组序，在组间移动地址，预览前后差异再保存。私有种子添加地址需额外确认。 | Transmission 4.0 起 |
| [网络诊断](DEVELOPMENT.md#网络诊断) | 桌面端打开「参数」→「网络传输」。测试使用当前监听端口，保留未保存的输入。 | 4.0 保留单次测试，4.1 支持分协议测试和 TCP、µTP 偏好 |

「暂无来源」只反映当前连接。任务暂停时也可能出现该状态。端口测试会让 Transmission 联系外部检测服务，服务无响应时显示结果未知。

### 标签、限速和顺序下载

| 操作 | 使用方法 | 适用版本 |
| --- | --- | --- |
| [服务端标签](DEVELOPMENT.md#服务端标签) | 桌面端按标签筛选、统计容量或批量修改。原有本地标签继续保留，确认迁移后才同步到服务端。 | 已有任务需 RPC 16 及以上。桌面端和移动端加种时指定标签需 RPC 17 及以上。 |
| [带宽分组](DEVELOPMENT.md#带宽分组) | 桌面端给一组任务设置共用的上传和下载上限。 | Transmission 4.0 起 |
| [顺序下载](DEVELOPMENT.md#顺序下载) | 桌面端和移动端可在添加任务时选择，也能批量修改已有任务。桌面端可设新任务默认值。 | Transmission 4.1 起 |

[跨页勾选](DEVELOPMENT.md#跨页批量操作)在同一分类内保留。切换分类或更换搜索词会清空选择。右键点击未勾选的任务时，只操作这一项。批量修改标签时可以查看进度并停止后续操作，已经保存的修改会保留。

### 常用操作

- **按目录筛选**。在左侧「数据目录」选中父目录，默认包含子目录。在「服务器参数设置」→「额外设置」中开启隐藏子目录，数量和总容量会同步更新。升级后可能需要重新选择一次目录。
- **批量替换 Tracker**。在「扩展功能/插件」→「替换 Tracker」输入完整的新旧地址。预览会匹配**全部任务**，包括当前筛选结果以外的任务。匹配私有种子时需要单独确认。请核对替换范围及地址所属站点。成功、跳过和失败会分别列出，部分失败时已成功的修改仍会保留。
- **多选任务改限速**。只保存改动的字段，保留各任务其余设置。
- **断线恢复**。开启自动刷新时，网络恢复后会重新同步列表。遇到认证失败，请先检查权限，再点「重新读取」。

## 兼容性与反馈

推荐使用 Transmission 4.x。新版和经典版均在隔离的 Transmission 4.0.5 和 4.1.5 上用 Chrome、Linux Firefox 和 WebKit 测试，覆盖桌面与移动视口。4.1.5 使用 JSON-RPC 2.0，4.0.5 保留旧协议。Transmission 3.00 及更早版本和 Windows 路径仅做过模拟测试。群晖 DSM、OpenWrt 和手机真机尚未完成系统验证。上游报告的[长期运行后上传限速失效](https://github.com/ronggang/transmission-web-control/issues/649)仍待复现。

[提交问题或建议](https://github.com/InphinitiZ/transmission-web-control-plus/issues/new/choose)时，请提供版本、安装方式和复现步骤，隐去账号、Tracker 密钥、私人路径和站点地址。

## 参与开发

建议使用 Node.js 24。在仓库根目录运行 `npm ci` 和 `npm run check`。构建结果在 `dist/`，新版与经典版使用同源 RPC。隔离测试环境、打包和跨版本升级测试见[开发说明](DEVELOPMENT.md)与[开发计划](DEVELOPMENT_PLAN.md)。

## 项目来源与许可

Plus 基于栽培者的 [Transmission Web Control](https://github.com/ronggang/transmission-web-control) 独立维护。感谢栽培者、DarkAlexWang 和所有上游贡献者。原项目已归档，[上游说明](https://github.com/ronggang/transmission-web-control/blob/054e2edf7ee1ec859cec3ee5661a550481321a27/README.md)保留了历史安装方式和项目背景。

沿用 [MIT 许可](LICENSE)，第三方资源保留各自的许可和声明。
