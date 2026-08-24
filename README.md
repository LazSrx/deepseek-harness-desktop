# DeepSeek Harness Desktop

把 DeepSeek Harness（`dsh web`）的 Web GUI 封装成原生桌面应用（Electron）。
双击即可打开独立窗口使用 DSH，不再需要浏览器地址栏。

本仓库是**源码仓库**，用于迭代维护。开箱即用的绿色版 zip 见下方「发布产物」。

## 仓库结构

```
deepseek-harness-desktop/
├── main.js                    # Electron 主进程：服务管理、窗口、托盘、宠物窗口、更新器
├── preload.js                 # 渲染进程安全桥（含 dshDesktop.notify → 宠物窗口）
├── config.js                  # 配置默认值与解析
├── app-files/                 # app.asar 打包源（main.js/preload.js/config.js/pet.*）
│   ├── main.js
│   ├── preload.js
│   ├── config.js
│   ├── pet.html / pet.css / pet.js   # 桌面宠物窗口（通知气泡，可缩略）
│   └── package.json
├── scripts/                   # 增量更新打包脚本（make-update.ps1 / finish-update.ps1）
├── packaging/                 # 绿色版发布目录（dist-green 等）
├── dsh-plugins/               # DSH 侧改造：新增/修改的 Web 插件源码
│   ├── packages/              # 6 个新插件包（完整源码，复制进 harness 源码树即可构建）
│   │   ├── client/ui-code-stats      # 对话实时代码变更统计（文件数 · +X −Y）
│   │   ├── client/ui-git-status      # 会话头部 git 分支 chip
│   │   ├── client/ui-appearance      # AI 切换主题/背景（ui-appearance 设置命名空间）
│   │   ├── client/ui-desktop-pet     # 宠物通知桥（回合完成/工具报错 → 宠物气泡）
│   │   ├── host/git-status           # /git.branch HTTP 路由（当前分支查询）
│   │   └── tool/tool-appearance      # set_appearance 模型工具（theme/background）
│   └── patches/               # 对既有文件的修改
│       ├── ui-deliverables/          # 产物行加 +X −Y 行数（3 个文件，覆盖到 harness 对应路径）
│       ├── web-app-cordis.patch.yml  # 覆盖 packages/bundle/web-app/cordis.patch.yml
│       ├── agent-preset-standard.yml # 覆盖 apps/cli/config/agent-presets/standard/agent.cordis.yml
│       └── agent-preset-code.yml     # 覆盖 apps/cli/config/agent-presets/code/agent.cordis.yml
└── 使用说明.md                # 面向最终用户的操作文档
```

## 功能

- 自动启动 `dsh web` 服务（默认端口 3080），窗口加载 `http://127.0.0.1:3080`
- 完全自包含：打包版内置 dsh CLI 运行时和独立的 Node 24，对方电脑无需安装 Node.js 或 dsh CLI
- 零 C 盘占用：所有数据（DSH_HOME、Electron userData、缓存、临时文件、日志）放在 exe 旁 `data\`
- 单实例锁、托盘图标、外部链接走系统浏览器
- 内置增量更新器（检查更新 → 下载 → sha256 校验 → 自动重启）
- **对话实时代码统计**（codex 风格）：输入框下方实时显示「N 个文件 · +X −Y」；每轮产出行显示每个文件的行数增减
- **git 分支显示**：会话头部显示当前分支 `⛓ main`（点击刷新）
- **AI 改外观**：模型可调用 `set_appearance` 工具切换主题（跟随系统/深色/浅色）与背景
- **桌面宠物**：通知以宠物气泡输出（回合完成、工具报错），内容可缩略，托盘可显示/隐藏

## 快速开始（开发模式）

```bash
npm install
npm start
```

从 DSH harness 源码运行时：

```bash
npm start -- --repo-dir E:\deepseek-harness
```

## DSH 插件安装（把 dsh-plugins 合入 harness 源码）

1. 复制新包目录到 harness 源码树：

```bash
# 在 harness 仓库根目录执行
cp -r <本仓库>/dsh-plugins/packages/client/ui-code-stats   packages/client/
cp -r <本仓库>/dsh-plugins/packages/client/ui-git-status   packages/client/
cp -r <本仓库>/dsh-plugins/packages/client/ui-appearance   packages/client/
cp -r <本仓库>/dsh-plugins/packages/client/ui-desktop-pet  packages/client/
cp -r <本仓库>/dsh-plugins/packages/host/git-status        packages/host/
cp -r <本仓库>/dsh-plugins/packages/tool/tool-appearance   packages/tool/
```

2. 覆盖既有文件：

```bash
cp <本仓库>/dsh-plugins/patches/ui-deliverables/turn-deliverables.ts packages/client/ui-deliverables/src/client/
cp <本仓库>/dsh-plugins/patches/ui-deliverables/ProducedFiles.tsx   packages/client/ui-deliverables/src/client/
cp <本仓库>/dsh-plugins/patches/ui-deliverables/index.ts            packages/client/ui-deliverables/src/client/
cp <本仓库>/dsh-plugins/patches/web-app-cordis.patch.yml            packages/bundle/web-app/cordis.patch.yml
cp <本仓库>/dsh-plugins/patches/agent-preset-standard.yml           apps/cli/config/agent-presets/standard/agent.cordis.yml
cp <本仓库>/dsh-plugins/patches/agent-preset-code.yml               apps/cli/config/agent-presets/code/agent.cordis.yml
```

3. 构建（每个新包需要 tsc -b + tsdown；依赖 pnpm 工作区已就绪）：

```bash
pnpm install          # 链接新工作区包（首次）
cd packages/client/ui-code-stats && npx tsc -b && npx tsdown
# ……其余新包同理
```

4. 把构建产物 `lib/` 复制进桌面运行时的 `dsh-runtime/node_modules/@deepseek-ai/<包名>/`，
   并更新 `dsh-web-app/cordis.patch.yml`（client 行）与 agent 预设（tool 行）——见「重建绿色版」。

## 打包成绿色版（可直接分发）

```bash
# 1. 构建 app.asar（app-files → app.asar）
cd app-files
npx asar pack . ..\app.asar

# 2. 同步 dsh-runtime（新插件构建产物 + cordis.patch.yml + agent 预设）到 packaging 目录

# 3. 压缩（注意 -x!data 只排除顶层 data 目录）
cd packaging
7za a -tzip -mx=5 -x!data "..\DeepSeek Harness Desktop 0.1.0 (绿色版).zip" "*"
```

产物：`DeepSeek Harness Desktop 0.1.0 (绿色版).zip`（约 285MB，32989 文件）。
对方解压后双击 `DeepSeek Harness Desktop.exe` 即可，无需任何前置条件。

## 发布产物

最新绿色版 zip 通常发布在仓库 Release 中；如无 Release，则从本仓库按上述步骤构建。
