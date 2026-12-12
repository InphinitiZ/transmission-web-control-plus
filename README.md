# Transmission Web Control Plus

这是基于 [栽培者的 Transmission Web Control](https://github.com/ronggang/transmission-web-control) 的社区维护分支。当前为本地候选版 **v1.7.0-rc.1**。已在隔离的 Transmission 4.0.5 和 4.1.5 上测试桌面 Chrome、Firefox 和移动视口 WebKit。

**[安装与回退说明](release/INSTALL.md)** · 推荐使用独立目录和 `TRANSMISSION_WEB_HOME`。Plus 使用本地校验包，已停用上游自动更新检查。原菜单式安装脚本改为本地命令，旧参数不再生效。

本版修复空列表或断线后停止刷新的问题。登录失败时，在检查权限后点击「重新读取」。批量限速只提交改动的字段，未改动的混合设置保持原值。群晖上长期运行后上传限速失效的反馈仍待实机复现。

在左侧「数据目录」选择目录，默认会列出其子目录中的任务。若只想看直属任务，可在「服务器参数设置」→「额外设置」开启隐藏子目录的选项。目录旁的任务数和容量会随之更新。升级后若原来选中的是旧版目录节点，页面会回到「全部」，请重新选择一次。

打开「扩展功能/插件」→「替换 Tracker」，输入新旧完整地址。先预览匹配的任务，再确认替换。**匹配范围是全部任务**，包括当前筛选条件下看不到的任务。结果会列出跳过和失败的原因。试用步骤及限制见[开发说明](DEVELOPMENT.md#本地试用)。

开发环境推荐使用 Node.js 24。在仓库根目录运行以下命令。

```sh
npm ci
npm run check
```

检查通过后，桌面端入口为 `dist/index.html`，移动端入口为 `dist/index.mobile.html`。静态包使用同源的 `../rpc`。运行 `npm run lab:up` 可重建两套隔离的 Docker 测试实例，详见[开发说明](DEVELOPMENT.md)和[开发计划](DEVELOPMENT_PLAN.md)。

**以下为原作者的归档说明与历史文档。** 原有安装脚本、下载链接和版本徽章均指向上游项目，请勿用于安装 Plus。

## 上游项目归档说明
> 因项目时间久远，所涉及的技术已过于陈旧，加上本人已没有精力在本项目上进行更新，现决定归档本项目，大家可以使用其他替代项目。
>
> 如您还需要继续使用本项目，目前最好的方式是在 Docker 里使用 2.94 版本，然后设定环境变量指定WebUI，具体可参考（https://www.cnblogs.com/ronggang/p/18788723 ）；或者使用其他已集成的项目。
>
> 感谢大家长期以来的支持。
> 
> 2025.06.01 栽培者 

----

<p align="center">
<img src="https://github.com/ronggang/transmission-web-control/raw/master/src/tr-web-control/logo.png"><br/>
<a href="https://github.com/ronggang/transmission-web-control/releases" title="GitHub Releases"><img src="https://img.shields.io/github/release/ronggang/transmission-web-control.svg"></a>
<img src="https://img.shields.io/badge/transmission-%3E=2.40%20(RPC%20%3E14)-green.svg" title="Support Transmission Version">
<a href="https://github.com/ronggang/transmission-web-control/LICENSE" title="GitHub license"><img src="https://img.shields.io/github/license/ronggang/transmission-web-control.svg"></a>
<a href="https://t.me/transmission_web_control"><img src="https://img.shields.io/badge/Telegram-Chat-blue.svg?logo=telegram" alt="Telegram"/></a>
</p>

----
## [English Introduction](https://github.com/ronggang/transmission-web-control/wiki)

## 国内镜像源
- https://gitee.com/culturist/transmission-web-control

## 关于
本项目主要目的是想加强[Transmission](https://www.transmissionbt.com/) Web的操作能力，本项目原本在[Google Code](https://code.google.com/p/transmission-control/)托管，现迁移至GitHub。
本项目设计之初仅针对PT站，因此增加了 Tracker 服务器分组及状态，但这不并适用于普通BT种子。

另外，本项目仅为一套自定义的WebUI，不能代替 Transmission 工作，用户需要自行安装 Transmission 后才可正常使，Transmission 安装方法请移步至官网：https://www.transmissionbt.com/

## 界面预览
![screenshots](https://user-images.githubusercontent.com/8065899/38598199-0d2e684c-3d8e-11e8-8b21-3cd1f3c7580a.png)

## 安装方法及更多内容，请参考：[中文帮助](https://github.com/ronggang/transmission-web-control/wiki/Home-CN) 
### DSM7.0
在这个版本中，需要额外修改权限以实现自动更新的功能
在 `root` 权限下执行以下命令，其中：
 - `YOUR_USERNAME` 替换为你登录和更新脚本时候选择的用户
 - `/var/packages/transmission/target/share/transmission/web/` 这串路径为 transmission 的安装路径（默认应该是这个）
```shell
sed -i '/sc-transmission/s/$/YOUR_USERNAME/' /etc/group
chown sc-transmission:sc-transmission /var/packages/transmission/target/share/transmission/web/* -R
chmod 774 /var/packages/transmission/target/share/transmission/web/* -R
```

## 更新日志 [查看](https://github.com/ronggang/transmission-web-control/blob/master/CHANGELOG.md)

## 项目日常维护
* 栽培者
* DarkAlexWang
