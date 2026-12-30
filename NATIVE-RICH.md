# DSH Native Rich Messages (custom fork)

基于官方 `dsh-v0.3.0-rc.5` 的桌面端定制分支。旧独立插件 [`qingnian112233/dsh-rich-media`](https://github.com/qingnian112233/dsh-rich-media) 保持原样，本仓库是新的核心原生实现。

## 模型看到什么

新增一个原生工具 `present_rich`。模型只提交业务语义，不写低层组件树、CSS 或 `dsh-ui` JSON：

- `summary`：结论
- `metrics`：关键指标
- `tasks`：任务进度（`in_progress`、`completed` 等常见别名会归一为 `running`、`done`）
- `choice`：问题与 2–8 个可选项

模型可见的工具结果只有短摘要。运行时负责标准状态、校验、排版和原生渲染。

## 原生包

- `packages/util/rich-view`：浏览器安全的纯语义编译、边界校验和不可变输出。
- `packages/interaction/rich-messages`：`present_rich` 工具与 `/rich-select` 受控反馈命令。
- `packages/client/ui-rich-messages`：原生 Client 视图；成功卡片通过 `conversation.chat.turnTail` 显示在最终回答下方，不再放进折叠工具过程区。
- Web 组装：standard / ptc / cordis 预设挂载 Host 工具；`dsh-web-app` 注册原生 Client 视图。

## 交互

`choice` 是原生按钮。点击后经 `remote.commands` 调用 Host `/rich-select`，Host 检查视图、Session 归属、选项存在性与重复提交，成功后将用户选择作为普通反馈送入当前 Agent 的下一轮。Agent 不应把反馈当作工具授权。

## 已验证

- 新增/相关测试 25 个通过。
- 官方 `pnpm run build:artifacts` 8 / 8 门禁通过。
- 真实 `DeepSeek-V4.1-Flash` 在隔离源码实例里只调用一次 `present_rich`；`in_progress` 与 `completed` 正确显示为进行中/已完成，没有“富内容暂时无法显示”。
- 最终回答下方的完整原生卡片无需展开任何过程区即可看到全部指标、任务与可点击选项；点击选项后按钮变为已选，`/rich-select` 记录成功，Agent 第二轮回答确认收到反馈。

## 本地运行

需要 Node `^24.22.3 || >=26.13.1` 与 pnpm `11.28.5`（仓库根 `package.json` 为准）：

```sh
pnpm install --frozen-lockfile
pnpm run build:artifacts
pnpm dsh --profile web --no-open --port 0
```

Windows 上建议使用独立 `DSH_HOME` 测试定制构建，避免覆盖你日常使用的 DSH profile 和会话。

## 当前原型边界

- `present_rich` 的成功视图登记在 Host 进程内存；选择结果已作为用户消息持久进入会话，但刷新后按钮选中态尚未从 Session 投影恢复，重启后旧视图动作会返回不可用。重复提交的持久投影是下一步。
- 当前只支持四类语义块，不包含旧独立插件的 16 种图表、媒体、Bento 等全部视觉组件。
- 这是一份定制原型分支，未完成上游全部多语言文档、SDK、快照和发布检查；不是可直接合入 `deepseek-ai/deepseek-harness` 的最终 PR。
- 仅在 Windows 桌面端与当前 rc.5 上验证。
