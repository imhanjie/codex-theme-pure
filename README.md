# codex-theme-pure

macOS 上的 Codex 排版主题。通过本机 CDP 加载样式，不修改应用安装包、签名或官方偏好设置。

默认字重从 430 调到 400，保留加粗效果。会话正文、列表和表格为 15px，正文行高 27px，三级标题 16px，行内代码 13.5px。独立代码块、侧栏和输入框沿用原有字号。

## 首次安装

需要 Git、Node.js 20 或更新版本、npm，以及安装在 `/Applications` 或 `~/Applications` 下的 Codex 桌面应用（`Codex.app` 或 `ChatGPT.app`，应用标识为 `com.openai.codex`）。安装时需要能访问 GitHub 和 npm 仓库。

先保存工作，按 **⌘Q 完全退出桌面应用**，再打开 macOS 终端执行：

```sh
mkdir -p ~/my-projects
cd ~/my-projects
git clone https://github.com/imhanjie/codex-theme-pure.git
cd codex-theme-pure
npm ci
npm run install:agent
npm run launch
```

等窗口打开几秒后，在同一个终端运行 `npm run status`。看到「后台服务：已加载」，且窗口表中显示 `enabled: true`、字重 `400` 和 `antialiased`，就可以关闭终端了。

**保留项目目录。** 后台服务直接使用安装时的项目路径和 Node 路径。移动项目或删除旧版 Node 前，请先卸载服务，再到新环境重新执行 `npm run install:agent`。

## 日常使用

后台服务随当前用户登录自动启动，不会主动打开 Codex。平时从 Dock 正常打开即可。首次窗口可能会在初始化完成后自动退出并重开一次，这是为了启用 CDP。刷新或新建窗口后，服务会在几秒内重新应用样式。

如果主题没生效，或想跳过二次启动，先按 **⌘Q** 完全退出应用，再运行：

```sh
cd ~/my-projects/codex-theme-pure
npm run launch
```

若 `npm run status` 显示后台服务未加载，先执行 `npm run install:agent`。为避免在初始化中途退出，服务只处理新启动的普通窗口；若 12 秒内未从主进程日志确认启动完成，会跳过本次自动重开。

**调试端口**：启动命令使用 `127.0.0.1` 上的随机端口。CDP 能控制应用窗口，其他本机进程也可能访问该端口。仅在可信环境中使用，不要转发端口。关闭主题或停止监听不会关闭端口，需完全退出应用。

## 可选设置

以下是四条独立的示例命令，将 `off` 换为 `on` 即可重新打开。四项默认均开启。

```sh
npm run set -- enabled off
npm run set -- weight off
npm run set -- smoothing off
npm run set -- autoReopen off
```

`enabled` 关闭时移除整张样式表，并暂停自动重开；`weight` 关闭时使用原始字重；`smoothing` 关闭时显式使用 `auto`。开关保存到 `~/Library/Application Support/codex-theme-pure/config.json`。服务错误日志在同目录的 `agent.log`。

## 更新

```sh
cd ~/my-projects/codex-theme-pure
git pull --ff-only
npm ci
npm run install:agent
```

## 卸载

```sh
cd ~/my-projects/codex-theme-pure
npm run uninstall:agent
```

按 **⌘Q** 完全退出应用，再从 Dock 正常打开即可。卸载会移除后台服务，保留开关配置。
