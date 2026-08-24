# DSH 插件改造说明

本次改造在 DeepSeek Harness（rc.7）Web 界面上新增了 4 个功能，对应 6 个新插件包
+ 1 个既有包的修改。本目录即全部改造内容的**源码快照**，可整体搬回 harness 源码树
重建。

## 功能 → 包映射

| 功能 | 包 | 类型 |
| --- | --- | --- |
| 对话实时代码变更统计（composer dock 条） | `packages/client/ui-code-stats` | client 插件 |
| 每轮产物行显示 +X −Y 行数 | `packages/client/ui-deliverables`（修改） | client 插件 |
| 会话头部 git 分支 chip | `packages/client/ui-git-status` + `packages/host/git-status` | client + host |
| AI 切换主题/背景（`set_appearance` 工具） | `packages/tool/tool-appearance` + `packages/client/ui-appearance` | tool + client |
| 桌面宠物通知桥 | `packages/client/ui-desktop-pet` | client 插件 |

## 涉及的其他文件（在 patches/ 下）

- `packages/bundle/web-app/cordis.patch.yml` — 注册 4 个 client 行 + 1 个 host 行（git-status）
- `apps/cli/config/agent-presets/standard|code/agent.cordis.yml` — 注册 `tool-appearance` 工具行
- `packages/client/ui-deliverables/src/client/{turn-deliverables.ts,ProducedFiles.tsx,index.ts}` —
  产物数据带行数、chips 显示 `+X −Y`

## 运行时装配（绿色版）

这些插件不是前端静态编译产物，而是运行时从 `dsh-runtime/node_modules/@deepseek-ai/`
动态加载（`/plugins/<id>/client.js`）。因此装配 = 复制包目录 + 更新两个配置文件：

```
dsh-runtime/node_modules/@deepseek-ai/<新包>/        ← lib/ + package.json
dsh-runtime/node_modules/@deepseek-ai/dsh-web-app/cordis.patch.yml
dsh-runtime/node_modules/@deepseek-ai/dsh/config/agent-presets/{standard,code}/agent.cordis.yml
```

## 重新构建插件的命令（在 harness 源码树）

每个新包：`npx tsc -b <包>/tsconfig.json && cd <包> && npx tsdown`
（client 包产出 `lib/client.js`，host/tool 包产出 `lib/index.js`；新包需要先在
`packages/*/node_modules` 建立工作区链接，`pnpm install` 一次即可）。
