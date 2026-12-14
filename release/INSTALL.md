# Transmission Web Control Plus 安装与回退

## 2.0.1-rc.2 本地试用版

同一份网页包提供经典版和新版，首次访问默认打开经典版。桌面端点右上角「新版界面」，手机端打开右上角菜单再点「新版界面」。新版点顶部「经典界面」返回。浏览器允许保存偏好时，再次访问同一站点的 `/transmission/web/` 会自动打开上次选择的界面。新版加载异常时可直接访问 `/transmission/web/index.html`。

建议把 `/transmission/web/` 加入书签。直接打开 `modern.html` 或 `index.html` 会进入指定界面并更新选择。首次读到任务列表时，有「下载中」任务就显示该分类，否则显示「全部任务」。后续自动刷新会保留当前筛选。

这是本地试用版。升级前请保留当前网页目录或备份。当前公开正式版为 [2.0.0](https://github.com/InphinitiZ/transmission-web-control-plus/releases/tag/v2.0.0)。两个界面操作同一个 Transmission 服务。切换界面或回退网页包不会撤销对下载任务或服务端设置的修改。新版偏好设置中可以选择简体中文、繁體中文或 English。

从本地构建目录 `artifacts/` 取出 `twc-plus-2.0.1-rc.2-SHA256SUMS` 和任选的一个压缩包，放在同一目录。首次安装或从旧版升级时，先记下原界面的位置和挂载配置。下列命令适用于 macOS 或 Linux。Linux 也可将 `shasum -a 256` 换成 `sha256sum`。

从旧版升级时，使用本次的安装脚本和校验文件，保持原来的安装目标。升级后强制刷新浏览器，确认页面版本为 **2.0.1-rc.2**。原有浏览器标签不会自动迁移到服务端。界面会根据服务端版本自动选择 RPC 协议，无需修改 Transmission 设置。升级过程不会改动任务的 Tracker 或服务端网络设置。

## 核对下载

在放置安装包和校验文件的目录中运行。默认检查完整工具包。只下载了纯网页包时，把第一行的文件名改成 `twc-plus-2.0.1-rc.2-web.tar.gz`。

```sh
file=twc-plus-2.0.1-rc.2-kit.zip
awk -v name="$file" '$2 == name {print}' twc-plus-2.0.1-rc.2-SHA256SUMS | shasum -a 256 -c -
```

确认所选文件显示 `OK` 后再继续。如果缺少对应条目或校验失败，请停止并检查版本和文件名。两种安装方式任选其一。

## 方式一 · 使用完整工具包

脚本需要 Python 3.9+ 和目标父目录的写权限。把 ZIP 解压到新目录，进入含 `release/` 和 `artifacts/` 的目录。也可以在运行过 `npm run package:web` 的源码根目录执行。脚本只读取本地包，不下载文件、修改 Transmission 设置或重启服务。

```sh
mkdir -p "$HOME/twc-ui"
target="$HOME/twc-ui/current"
sh release/install-tr-control.sh install --target "$target" \
  --package artifacts/twc-plus-2.0.1-rc.2-web.tar.gz \
  --sha256-file artifacts/twc-plus-2.0.1-rc.2-SHA256SUMS
```

工具包内的校验文件只列出网页包，本地构建目录的校验文件同时列出 ZIP 和网页包。`--sha256-file` 按文件名查找唯一的匹配项，两种校验文件都能使用。已有可信的 64 位十六进制摘要时也可改用 `--sha256`。请使用本次工具包内的安装脚本。

## 方式二 · 手动部署纯网页包

在下载目录执行以下命令。直接解压不会创建自动备份，请使用新目录并保留旧目录。

```sh
mkdir -p "$HOME/twc-ui"
mkdir "$HOME/twc-ui/2.0.1-rc.2" && tar -xzf twc-plus-2.0.1-rc.2-web.tar.gz -C "$HOME/twc-ui/2.0.1-rc.2"
target="$HOME/twc-ui/2.0.1-rc.2/web"
```

## 启用新界面

将 Transmission 服务的 `TRANSMISSION_WEB_HOME` 设置为上面 `target` 对应的绝对路径，确认运行用户有读取权限，再重启该服务。浏览器打开该实例的 `/transmission/web/`，核对版本、任务和目录。静态网页通过同源 RPC 连接服务端。若需切回原界面，恢复原环境变量和挂载配置，再重启服务。

## Docker Compose 示例

将以下配置并入现有 Transmission 服务。假设 Compose 文件旁的 `./twc-ui` 就是上面的 `$HOME/twc-ui`，路径不同时请调整挂载源。手动解压时将下方 `/twc-ui/current` 换为 `/twc-ui/2.0.1-rc.2/web`。挂载父目录能让容器看到升级时更换的新目录。仅将选定的网页目录用作 Web 根目录，备份留在它的外面。

```yaml
services:
  transmission:
    environment:
      TRANSMISSION_WEB_HOME: /twc-ui/current
    volumes:
      - ./twc-ui:/twc-ui:ro
```

保留已有的下载和配置卷。环境变量或挂载点变化后重建该服务的容器。若容器已直接挂载原 Web 目录，在宿主机替换目录后应重新挂载，避免容器继续读取旧目录。

## 升级已有界面

- `--target` 接受绝对路径，可以是新目录、空目录或含 `index.html` 的 Web 目录。父目录必须存在。省略目标时使用当前进程的 `TRANSMISSION_WEB_HOME`。
- `--root /path/to/transmission` 只检查下一层的 `web/` 和 `public_html/`。两者同时存在或均不存在时停止，请改用 `--target`。不要把下载目录、配置目录、仓库或挂载点本身设为目标。
- 使用对应版本的包和摘要重复运行安装命令。工具先校验摘要和包内路径，在同一文件系统中准备新目录，保留已有的 `tr-web-control/config.js`。其他自定义资源在原始备份和历史快照中，升级后自行检查兼容性。含链接或特殊文件的旧目录会被拒绝。
- 初始备份位于目标旁的 `.<目录名>.twc-backups/`，后续安装不会覆盖它。每次切换前的目录另存于其中的 `before-*/web/`。请为备份留出空间，不要并行运行安装或回退。两个目录改名之间可能短暂无法加载新页面，若第二次改名失败，脚本会尝试将旧目录移回。

## 回退

若最初使用的是独立新目录，先恢复守护进程原有的环境变量和挂载配置，重启并验证原界面。手动解压到此即可。使用脚本安装时，以下命令恢复**第一次安装前**的状态，首次安装前不存在的目标会移入历史目录。

```sh
sh release/install-tr-control.sh rollback --target "$HOME/twc-ui/current"
```

若替换了原 Web 目录，使用相同的 `--target` 或 `--root` 回退。恢复前会核对初始备份的文件摘要，异常时停止。回退后强制刷新浏览器，核对原版本和任务。若操作系统意外中断，先检查目标和备份中的 `before-*/web/`，勿覆盖仍需保留的现场。网页回退不会撤销已通过 RPC 提交的设置和任务变更。
