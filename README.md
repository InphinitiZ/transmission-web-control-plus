# Transmission Web Control Plus

> 当前开发分支为 **2.0.0-alpha.2**，仅供本地试用。[双界面试用说明](prototype/README.md) · [本地安装与回退](release/INSTALL.md)。下文的下载和兼容性信息均针对 1.10.0 正式版。

[下载 v1.10.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.10.0) · [正式版安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.10.0/release/INSTALL.md) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/InphinitiZ/transmission-web-control-plus/issues/new/choose)

Transmission 的社区维护版 Web 界面。保留桌面端的多列任务表格、站点分组和移动端入口，适合在浏览器里管理 NAS 或 Docker 上的下载任务。你需要已有的 Transmission 服务。安装 Plus 只更换 Web 资源，无需 Node.js 或额外后端。

**1.10.0 优化了大任务列表的刷新，并支持 JSON-RPC 2.0。** 桌面和移动端都会根据服务端版本自动选择协议，无需手动切换。

## 选择下载包

| 使用场景 | 下载 | 如何使用 |
| --- | --- | --- |
| 想用脚本安装、升级和回退 | [完整工具包 · kit.zip](https://github.com/InphinitiZ/transmission-web-control-plus/releases/download/v1.10.0/twc-plus-1.10.0-kit.zip) | 包含网页、离线脚本和说明，脚本需要 Python 3.9+。 |
| Docker、手动部署或设备没有 Python | [纯网页包 · web.tar.gz](https://github.com/InphinitiZ/transmission-web-control-plus/releases/download/v1.10.0/twc-plus-1.10.0-web.tar.gz) | 解压到新目录，将 `TRANSMISSION_WEB_HOME` 指向解压出的 `web/`。 |

先下载同版 [SHA256SUMS](https://github.com/InphinitiZ/transmission-web-control-plus/releases/download/v1.10.0/twc-plus-1.10.0-SHA256SUMS) 并[核对文件](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.10.0/release/INSTALL.md)。建议保留原界面，使用独立目录部署。环境变量生效后，访问原来的 `/transmission/web/`，确认页面版本为 **1.10.0**。Docker 用户可直接参考 [Compose 配置](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.10.0/release/INSTALL.md#docker-compose-示例)。

从 `1.7.0`、`1.8.0` 或 `1.9.0` 升级时，请使用新工具包中的脚本和同版校验文件。自动生成的 Source code 压缩包用于开发。旧版上游在线安装脚本会下载原项目的文件，请改用上面的 Plus 发布包。

## 1.10.0 有哪些变化

- **列表刷新**　任务没有变化时跳过索引重建，桌面列表保留内容未变的行。RPC 16 起按表格读取列表，减少重复传输的字段名。
- **Tracker 统计**　常规刷新复用已有统计，任务状态、编辑时间等变化时按需补查。自动刷新约每两分钟重新读取完整统计。若站点总人数或警告看起来过时，可在桌面工具栏手动刷新。详见[测试数据与更新时限](PERFORMANCE.md)。
- **协议兼容**　Transmission 4.1 起优先使用 JSON-RPC 2.0，旧版继续使用原协议。请求超时或响应编号不匹配时不会自动重发写入。详见[协议说明](RPC_COMPATIBILITY.md#plus-1100-正式版)。

## 常用功能

| 功能 | 使用方法 | 适用版本 |
| --- | --- | --- |
| [分片来源](DEVELOPMENT.md#分片来源) | 单选任务，查看本地已有、缺失但有来源、暂无来源的分片，筛选并定位文件。 | Transmission 4.0 起，文件定位需 4.1 |
| [Tracker 分组](DEVELOPMENT.md#tracker-分组) | 新建、删除或调整组序，在组间移动地址，预览前后差异再保存。私有种子添加地址需额外确认。 | Transmission 4.0 起 |
| [网络诊断](DEVELOPMENT.md#网络诊断) | 桌面端打开「参数」→「网络传输」。测试使用当前监听端口，保留未保存的输入。 | 4.0 保留单次测试，4.1 支持分协议测试和 TCP、µTP 偏好 |

「暂无来源」只反映当前连接。任务暂停时也可能出现该状态。端口测试会让 Transmission 联系外部检测服务，服务无响应时显示结果未知。

## 标签、限速和顺序下载

| 操作 | 使用方法 | 适用版本 |
| --- | --- | --- |
| [服务端标签](DEVELOPMENT.md#服务端标签) | 桌面端按标签筛选、统计容量或批量修改。原有本地标签继续保留，确认迁移后才同步到服务端。 | 已有任务需 RPC 16 及以上。桌面端和移动端加种时指定标签需 RPC 17 及以上。 |
| [带宽分组](DEVELOPMENT.md#带宽分组) | 桌面端给一组任务设置共用的上传和下载上限。 | Transmission 4.0 起 |
| [顺序下载](DEVELOPMENT.md#顺序下载) | 桌面端和移动端可在添加任务时选择，也能批量修改已有任务。桌面端可设新任务默认值。 | Transmission 4.1 起 |

[跨页勾选](DEVELOPMENT.md#跨页批量操作)在同一分类内保留。切换分类或更换搜索词会清空选择。右键点击未勾选的任务时，只操作这一项。批量修改标签时可以查看进度并停止后续操作，已经保存的修改会保留。

## 常用操作

- **按目录筛选**。在左侧「数据目录」选中父目录，默认包含子目录。在「服务器参数设置」→「额外设置」中开启隐藏子目录，数量和总容量会同步更新。升级后可能需要重新选择一次目录。
- **批量替换 Tracker**。在「扩展功能/插件」→「替换 Tracker」输入完整的新旧地址。预览会匹配**全部任务**，包括当前筛选结果以外的任务。匹配私有种子时需要单独确认。请核对替换范围及地址所属站点。成功、跳过和失败会分别列出，部分失败时已成功的修改仍会保留。
- **多选任务改限速**。只保存改动的字段，保留各任务其余设置。
- **断线恢复**。开启自动刷新时，网络恢复后会重新同步列表。遇到认证失败，请先检查权限，再点「重新读取」。

## 兼容性与反馈

在隔离的 Transmission 4.0.5 和 4.1.5 上测试了 Chrome、Linux Firefox 和 WebKit，覆盖桌面与移动视口。Transmission 3.00 及更早版本和 Windows 路径仅做过模拟测试。群晖 DSM、OpenWrt 和手机真机尚未完成系统验证。上游报告的[长期运行后上传限速失效](https://github.com/ronggang/transmission-web-control/issues/649)仍待复现。

[提交问题或建议](https://github.com/InphinitiZ/transmission-web-control-plus/issues/new/choose)时，请提供版本、安装方式和复现步骤，隐去账号、Tracker 密钥、私人路径和站点地址。

## 参与开发

建议使用 Node.js 24。在仓库根目录运行 `npm ci` 和 `npm run check`。构建结果在 `dist/`，新版与经典版使用同源 RPC。隔离测试环境、打包和跨版本升级测试见[开发说明](DEVELOPMENT.md)与[开发计划](DEVELOPMENT_PLAN.md)。

## 项目来源与许可

Plus 基于栽培者的 [Transmission Web Control](https://github.com/ronggang/transmission-web-control) 独立维护。感谢栽培者、DarkAlexWang 和所有上游贡献者。原项目已归档，[上游说明](https://github.com/ronggang/transmission-web-control/blob/054e2edf7ee1ec859cec3ee5661a550481321a27/README.md)保留了历史安装方式和项目背景。

沿用 [MIT 许可](LICENSE)，第三方资源保留各自的许可和声明。
