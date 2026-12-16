# 更新日志
## [English](CHANGELOG-EN.md)

## 2026-12-16 · Plus v2.0.1

[下载 v2.0.1](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.1) · [安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.1/release/INSTALL.md) · [新版操作指南](prototype/README.md)

- 新版和经典版打开时，有「下载中」任务就显示该分类，即使速度暂时为零。其余情况显示全部。连接期间的手动选择和搜索优先，后续刷新保留当前筛选。
- 浏览器按站点和网页目录记住上次使用的界面。通过前进、后退恢复页面也会更新记录。禁用本地存储时仍可手动切换。
- 修复跳转到经典手机版时偶发的初始化错误，以及 WebKit 在经典版语言包尚未加载完时切换界面的报错。
- 新版侧栏恢复「活动中」，显示当前有上传或下载速度的任务。任务名称下方显示 [Tracker 警告](docs/modern-alerts.png)，同时保留传输状态。两套界面都会跟进尚未完成的 Tracker 汇报，减少漏报。
- 新版[排序菜单](docs/modern-sort.png)支持 19 个字段，可按第二个条件排序并将警告和错误置顶。桌面端新增 11 个可选列，浏览器会记住设置。

建议收藏 `/transmission/web/`。直接打开 `index.html` 或 `modern.html` 会进入对应界面并更新浏览器记录。

## 2026-12-13 · Plus v2.0.1-rc.1 候选版

[下载候选版](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.1-rc.1) · [安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.1-rc.1/release/INSTALL.md)

- 新版侧栏恢复「活动中」，按当前上传或下载速度统计。筛选中的「正在传输」使用相同判断。
- Tracker 警告在任务名称下直接显示原因，同时保留传输状态。侧栏可单独查找警告。两套界面都会补查排队中或正在汇报的 Tracker，避免漏掉刚启动任务的首次汇报失败。
- 新版支持 19 个排序字段，可设置第二排序条件并将警告和错误置顶。新增 11 个可选列，支持保存个人设置。参见[列表与详情](prototype/README.md#列表与详情)。

## 2026-12-13 · Plus v2.0.0

[下载 v2.0.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.0) · [安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v2.0.0/release/INSTALL.md) · [新版操作指南](prototype/README.md)

- 同一个包保留经典桌面和手机入口，新增响应式界面。首次访问默认打开经典版。浏览器记住上次选择，可双向切换。
- 新版支持连续滚动、分页、多条件筛选、列宽和顺序、速度图、深色模式。修复 WebKit 在带焦点的首行滚出列表后跳回顶部的问题。对比数据见[性能报告](PERFORMANCE.md)。
- 在详情中选择文件、调整优先级、查看节点与分片、管理 Tracker 和修改下载位置。新版批量替换 Tracker 只影响选中任务。经典版保留原全库插件。
- 支持批量添加本地种子、磁力链接、哈希和网址。本地种子可预选文件。新版移除任务保留磁盘文件。
- 新版增加下载、限速、做种、网络设置和带宽分组，支持简中、繁中与英文。检查设置冲突，并在写入后回读验证。顺序下载和分协议端口测试需 Transmission 4.1 或更新版本。

从 1.x 升级后请强制刷新。新版从经典版的「新版界面」进入，直接打开 `index.html` 可恢复经典入口。本地标签迁移和原有插件仍通过经典版使用。

## 2026-12-13 · Plus v1.10.0

[下载正式版](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.10.0) · [安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.10.0/release/INSTALL.md) · [性能测试](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.10.0/PERFORMANCE.md)

- 桌面端保留内容未变的任务行，没有任务变化时跳过索引重建。桌面和移动端连接 RPC 16 及以上的服务时，以表格形式读取列表，减少重复传输的字段名。
- 自动刷新时复用已有的 Tracker 统计，按需补查新任务和发生变化的任务。列表约每分钟核对一次，完整统计约每两分钟更新一次。需要立即查看站点人数或警告时，点击桌面工具栏的刷新按钮。
- Transmission 4.1 起优先使用 JSON-RPC 2.0，旧版继续使用原协议。自动处理字段名、加密选项和文件选择标记的差异。
- 核对每条 JSON-RPC 响应的请求编号。超时、连接中断或编号不符时不会自动重发写入。收到带会话凭据的 HTTP 409 时，使用原请求正文最多重试一次。

升级后请强制刷新浏览器，确认页面版本为 1.10.0。无需手动配置 RPC 协议。

## 2026-12-13 · Plus v1.9.0

[下载正式版](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.9.0) · [安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.9.0/release/INSTALL.md)

- 桌面和移动端单选任务后可查看「分片来源」。Transmission 4.0 起可筛选当前缺少来源的分片，4.1 起还能查看对应文件，包括跨文件的分片和未选下载的文件。
- Transmission 4.0 起可在桌面和移动端编辑单个任务的 Tracker 分组，调整组序、移动地址、撤销编辑和预览差异。保存前复核任务，保存后回读。分组列表和预览隐藏路径及密钥。
- 私有种子新增或批量替换 Tracker 地址时需要额外确认。4.x 上会检查服务端默认列表，防止把其中的公共地址写入私有种子。清空分组也需确认。
- 修复桌面端测试端口时自动保存输入值的问题。4.1 起可以分别或同时测试 IPv4 和 IPv6，设置 TCP、µTP 的优先顺序或只使用一种协议。4.0 保留单次端口测试和 µTP 开关。

测试使用服务端当前监听端口，会联系外部检测服务。连接中断或服务无响应时显示结果未知。升级后请强制刷新，回退网页会保留已提交到服务端的修改。

## 2026-12-13 · Plus v1.8.0

[下载正式版](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.8.0) · [安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.8.0/release/INSTALL.md)

- 新增服务端标签。桌面端可筛选、统计容量、批量增减和预览迁移，浏览器本地标签继续保留。Transmission 4.x 支持在桌面端和移动端加种时指定标签。
- 桌面端支持 Transmission 4.x 带宽分组。组内任务共用上传和下载限额，保留各自的单任务设置。
- 连接 Transmission 4.1 时，可在桌面端和移动端为新任务或已有任务开启顺序下载。桌面端还能调整新任务默认值。
- 勾选后可在左下角核对跨页清单，直接操作选中任务。修复切换分类可能误操作、末页变空、搜索结果过期和部分名称显示不完整的问题。批量改标签可查看进度和停止后续操作。

在隔离的 Transmission 4.0.5 和 4.1.5 上验证。升级后请强制刷新。回退网页会保留已提交到服务端的修改。

## 2026-12-12 · Plus v1.7.0

[下载正式版](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v1.7.0) · [安装与回退](https://github.com/InphinitiZ/transmission-web-control-plus/blob/v1.7.0/release/INSTALL.md)

首个 Plus 正式版。基于上游归档代码，保留原有桌面和移动入口。在 Transmission 4.0.5、4.1.5 上测试。

- 批量替换 Tracker 会预览所有匹配任务，写入前核对分组，写入后回读。修复同一地址在不同任务中位置不同时替换错误的问题。
- 修复同名子目录与路径层级冲突。隐藏子目录后，任务数和容量按当前筛选范围统计。
- 修复首次列表为空和断线后停止刷新的问题。多选任务时只提交改动的限速字段。
- 提供独立网页包及离线安装工具。首次安装保留原始备份，重复升级后仍可恢复。停用上游自动更新检查。
- 从 rc.1 升级时请使用新脚本。新增 `--sha256-file` 按网页包文件名查找摘要，解决发布页校验文件首行为 ZIP 时的安装失败。原有 `--sha256` 参数继续可用。

群晖长期上传限速问题 [#649](https://github.com/ronggang/transmission-web-control/issues/649) 尚未复现。回退只恢复网页文件，已提交的任务变更会保留。

## 上游历史记录

### 2018.03.30 v1.5.1-update2
* 修复
	* 修复种子列表字段顺序调整后，格式显示错位的BUG; Fixed #169 #170
	* 修复种子属性中的文件列表及服务器列表按钮的提示文本；
	* 修复在种子列表中右键“复制保存目录到剪切板”功能；#171

* 增加
	* 增加 “恢复界面默认设置” 功能；
	* 种子属性页面增加 “复制下载路径” 功能；#171

* 调整
	* 更新几个图标

### 2018.03.29 v1.5.1-update1
* Fixed #165 #166 #167 #168

### 2018.03.28 v1.5.1
#### 注意：从该版本起将启用新的更新地址，请重新下载安装脚本。 

https://github.com/ronggang/transmission-web-control/blob/master/release/install-tr-control.sh

* [-] 删除 master 下的 src.tar.gz 文件，以后本仓库下不再保存打包文件；

* [!] 修复剩余时间排序错误的BUG；Fixed #161；
* [!] 修复在其他语言中，参数窗口内容显示错位的BUG；Fixed #158
* [!] 修复参数配置“启用时间段限制”点击时，时间输入框状态没有更新的BUG；

* [*] 更新安装脚本，包文件地址指向新的仓库；
* [*] 恢复显示BT服务器列表，增加参数可以设置；Close #161

* [+] 增加界面状态记忆功能，取消“自动显示种子属性”功能；
* [+] 增加额外参数设置选项，用于配置一些Tr本身功能之外的参数；
* [+] 增加“复制保存目录到剪切板”功能，用于复制当前已选中的种子保存目录；

### 2018.03.12 v1.5.0-Beta
* 修复
	* 修复几个对话框在暗色主题下标题看不清楚的BUG
	* 修复切换导航后未能清除之前的选择，导致误删除的BUG；Fixed #48 #152
	* 修复多个Tracker显示不正常的问题；Fixed #146
	* 修复移动设备上翻页按钮无法显示的BUG
	* 修复删除种子后没有清除已选中内容状态的BUG
	* 批量添加Tracker时，限制重复的内容；Close #146

* 删除
	* 删除老版本的安装脚本及安装包

* 更新
	* 更换新Logo，同时在暗色主题下使用白色Logo。
	* 更新安装说明Wiki链接
	* 更新导航栏所有图标，以更好的适配其他主题；

* 新增
	* 重新整理关于页面，增加相关链接；
	* 在config.js中增加是否显示BT服务器参数（没有界面配置）；
	* 关于页面增加 [PT助手](https://github.com/ronggang/PT-Plugin) 链接；
	* 安装脚本添加目录参数
	* 种子列表增加列“最近活动时间”；Close #148

### 2018.02.08 v1.4.1
- [+] 增加允许一次增加多个Tracker； #105 #116
- [+] 增加几个EasyUI官方主题样式；

### 2017.11.08
- [+] 增加分享率颜色显示； #14
- [+] 增加 `trackers` 栏，用于显示当前服务器列表； #86
- [+] 增加 `保存目录` 栏；
- [+] 恢复检测更新代码；
- [+] 增加 Changelog.md；

### 2017.10.14
- [!] 修复 #94 中移动UI文字内容显示问题；
- [!] 修复因Cookie引起的界面无法正常显示的问题； #83
- [-] 删除Cookie依赖；
- [+] 增加新的安装脚本及更新方式。

### 2016-2017
- 更新了源程序的tar文件
- 修复英文界面的一些笔误
- 添加了http的安装方法
- 更新了install.sh的英文注释
- 更新了easyui到1.5.1和jquery到1.12.4 By -- @balonik
- 修复问题 #20, #21, #23, #39, #40, #43, #44, #53 By -- @balonik
- 替换了一些中文注释为英文注释.
- 修复问题 #77, #81 （如果载入错误，请清空cookies。） By -- @balonik
- 种子列表数修改为最多300，同时也可修改config.js中的"pagination:true" 为"pagination:false"来显示所有种子。 By -- @balonik
