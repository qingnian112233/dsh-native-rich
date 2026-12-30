# DSH Native Rich Messages

**让大模型不只回文字，而是直接交付可阅读、可点击、会把结果带回来的原生富消息。**

这是一个基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `dsh-v0.3.0-rc.5` 的独立定制分支。它把富消息做成 DSH 的原生能力，而不是要求模型背诵几十种前端组件，也不是只把回答包装得漂亮。

> 当前状态：**可运行的原生原型（pre-release）**。桌面端真实模型闭环已跑通，完整持久化状态投影仍在开发中。旧独立插件 [`dsh-rich-media`](https://github.com/qingnian112233/dsh-rich-media) 保持原样，本仓库是另一条核心原生路线。

![真实 DSH Web 中的原生富消息卡片](docs/assets/native-tail-verified.png)

*真实源码实例 + `DeepSeek-V4.1-Flash`：模型只调用一次 `present_rich`，最终回答下方直接出现完整卡片。*

## 为什么做这个

大多数“富文本回答”仍有两个问题：

- **模型负担太重。** 让模型手写组件树 JSON，意味着它要记住几十种 `type`、字段和嵌套规则，内容一复杂就容易写错，更别说把版式排好。
- **看起来能交互，其实只是摆设。** 按钮如果只在前端换个颜色，没有 Host 校验，没有把用户决定带回会话，那只是装饰。

这个分支换了一个方向：

> **模型说“要表达什么”，运行时决定“长什么样”，用户操作经 Host 校验后回到模型。**

## 它是怎么工作的

```mermaid
flowchart LR
    U[用户提问] --> M[LLM]
    M -->|"present_rich：summary / metrics / tasks / choice"| H[Host 工具层]
    H -->|校验、归一化、稳定 viewId| L[(会话与工具结果)]
    L --> C[Client 原生 turn-tail 视图]
    C -->|"点击：/rich-select"| H
    H -->|校验归属、选项与重复提交| F[普通用户反馈消息]
    F --> M
```

### 模型只认识四个业务语义

| 语义块 | 用来表达 | 运行时负责 |
|---|---|---|
| `summary` | 一句结论、提示或判断 | 原生强调块、语义色调 |
| `metrics` | 关键数字、单位、增减 | 自适应指标卡、数字格式、正负方向 |
| `tasks` | 任务标题、状态、说明 | 进度图标、状态文案、别名归一化 |
| `choice` | 问题与 2–8 个选项 | 原生按钮、提交态、失败重试、已选态 |

模型不传 HTML、CSS、布局或低层组件树。工具返回给模型的也只有一行短摘要，例如：

```text
Presented rich view: 3 metrics, 3 tasks, 1 choice
```

整份富内容留在会话日志供原生客户端渲染，不反复占用模型上下文。

## 不只是“更好看”

实机已经跑通下面这条闭环：

1. 用户用普通自然语言提问。
2. 模型只调用一次 `present_rich`，提交业务语义。
3. Host 校验参数并归一化常见状态别名，例如 `in_progress → running`、`completed → done`。
4. 成功后，Client 把卡片渲染在**最终回答下方的原生 turn-tail**，不塞进可折叠工具过程区，不会被过程区的 `max-height` 裁切。
5. 用户点击选项。请求经 `remote.commands` 进入 Host `/rich-select`。
6. Host 检查视图、Session 归属、选项存在性和重复提交；成功后把选择作为**普通用户反馈**送入当前 Agent。
7. 按钮原地显示已选并禁用重复提交，Agent 在下一轮确认收到反馈。

反馈只代表用户意愿，不是工具授权，也不能绕过 DSH 正常权限流程。

## 原生实现在哪里

| 包 | 角色 |
|---|---|
| [`packages/util/rich-view`](packages/util/rich-view) | 浏览器安全的纯语义协议、边界校验、状态归一化与不可变输出 |
| [`packages/interaction/rich-messages`](packages/interaction/rich-messages) | `present_rich` Host 工具与 `/rich-select` 受控反馈命令 |
| [`packages/client/ui-rich-messages`](packages/client/ui-rich-messages) | 官方 CSS Modules / `--dsw-*` 令牌的原生 Client 视图与 turn-tail 注册 |

接入方式是 DSH 的正式扩展点：`ctx.tools.register`、`conversation.chat.turnTail`、Session 工具结果与 `remote.commands`。第一版没有改 Agent 循环或会话格式版本，因此与原版 `rc.5` 的会话日志兼容。

## 已验证，不是概念图

- 相关语义、Host 工具、Client 组件测试 **25 个通过**。
- 官方 `pnpm run build:artifacts` **8 / 8 门禁通过**：native addon、Host Typert、Host 编译与打包、Desktop、Client 编译与打包、Web 构建。
- 真实 `DeepSeek-V4.1-Flash` 隔离源码实例验证：模型只调用一次工具，`in_progress`、`completed`、`pending` 正确显示为进行中、已完成、待处理。
- 最终回答下方完整显示标题、摘要、指标、任务与选项；无需展开任何过程区，没有高度裁切。
- 默认视图直接点击选项后，Host 记录成功、按钮变已选、普通反馈消息进入会话，Agent 第二轮确认收到。

更多实现记录见 [NATIVE-RICH.md](NATIVE-RICH.md)。

## 本地启动

环境要求以根 [`package.json`](package.json) 为准：Node `^24.22.3 || >=26.13.1`，pnpm `11.28.5`。

```sh
pnpm install --frozen-lockfile
pnpm run build:artifacts
pnpm dsh --profile web --no-open --port 0
```

Windows 上建议给定制分支单独的 `DSH_HOME`，避免覆盖日常使用的 DSH profile。打开日志里带 token 的本地 URL，选择工作区和模型，然后可以直接问：

> 用 `present_rich` 给我一张项目周报：包含一个 summary、三个指标、三个任务状态和两个可选项。

## 当前边界与下一步

这是一个诚实的原型，不是“生产级平台”：

- **已完成**：四类语义块、原生 turn-tail 卡片、别名归一化、真实模型调用、Host 校验的选项反馈、桌面端实测。
- **未完成**：选择结果的持久化投影。决定已作为用户消息进入会话，但 Host 的视图登记与重复提交判断目前在进程内存；刷新后按钮选中态不会自动恢复，重启后旧视图动作会返回不可用。这是下一步的首要任务。
- **暂未包含**：旧插件的 16 种图表、Bento、媒体、代码展示等全部视觉组件。这个分支先证明“语义生成 + 原生交互”这条路，而不是复刻组件数量。
- **仅验证**：Windows 桌面端、DSH `0.3.0-rc.5`。不是可直接上游合入的最终 PR。

## 与旧项目的关系

- 本文介绍的是**新核心原生分支**：<https://github.com/qingnian112233/dsh-native-rich>
- 旧的独立富媒体插件继续保留在：<https://github.com/qingnian112233/dsh-rich-media>

旧插件不改 DSH 核心，组件丰富、适合作为回退与渲染原型；新分支探索的是把富消息生成、状态与交互真正纳入 DSH。

---

上游原始 README 保存在 [UPSTREAM-README.md](UPSTREAM-README.md)。本仓库保留上游 `upstream-rc5` 分支与 `upstream-dsh-v0.3.0-rc.5` 标签，便于对照和跟进官方更新。
