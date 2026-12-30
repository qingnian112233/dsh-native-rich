# DSH Native Rich Messages

**让大模型不只回文字，而是直接交付可阅读、可点击、会把结果带回来的原生富消息。**

这是一个基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `dsh-v0.3.0-rc.5` 的独立定制分支。它把富消息做成 DSH 的原生能力，而不是要求模型背诵几十种前端组件，也不是只把回答包装得漂亮。

> 当前状态：**可运行的原生预发布版**。桌面端真实模型闭环、刷新恢复、Host 重启后继续操作均已跑通；八类语义块、默认主动使用策略与三平台 CI 验证完成。旧独立插件 [`dsh-rich-media`](https://github.com/qingnian112233/dsh-rich-media) 保持原样，本仓库是另一条核心原生路线。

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
| `progress` | 单个目标的 0–100 完成度 | 原生 `<progress>`、语义色调、带单位读法 |
| `code` | 只读代码或配置片段 | 等宽排版、语言标签、纯文本转义 |
| `table` | 小规模结构化明细 | `<caption>`/`<th scope>`、可键盘滚动区域 |
| `timeline` | 有序阶段、里程碑或变化 | 原生有序列表、完成标记、时间与说明 |
| `choice` | 问题与 2–8 个选项 | 原生按钮、提交态、失败重试、已选态 |

模型不传 HTML、CSS、布局或低层组件树。工具返回给模型的也只有一行短摘要，例如：

```text
Presented rich view: 3 metrics, 3 tasks, 1 choice
```

整份富内容留在会话日志供原生客户端渲染，不反复占用模型上下文。

## 不只是“更好看”

工具不是摆设：插件加载时会注册常驻系统提示 `tool:present_rich`，明确采用**用户偏好富消息**的默认：回复里只要有两个以上相关信息点，能整理成指标、任务、对比、表格、时间线、进度、短代码或选择，就优先主动使用，拿不准且结构化更清楚时也优先用；不用等用户说出工具名或“卡片”。只有寒暄、单个短事实、短澄清、纯代码修改、原始日志等确实不适合的场景才退回普通文字。实机已经跑通下面这条闭环：

1. 用户用普通自然语言提问。
2. 模型只调用一次 `present_rich`，提交业务语义。
3. Host 校验参数并归一化常见状态别名，例如 `in_progress → running`、`completed → done`。
4. 成功后，Client 把卡片渲染在**最终回答下方的原生 turn-tail**，不塞进可折叠工具过程区，不会被过程区的 `max-height` 裁切。
5. 用户点击选项。请求经 `remote.commands` 进入 Host `/rich-select`。
6. Host 不再查进程内表，而是从持久 Session 事件与 `richMessages` 投影恢复视图、归属和已选决定；校验选项与重复提交后，追加 `rich-messages/decision` 并把选择作为**普通用户反馈**送入当前 Agent。
7. 按钮原地显示已选；刷新页面后从投影恢复已选并禁用该题；重启 Host 后旧卡片剩余问题仍可继续操作，Agent 在下一轮确认收到反馈。

反馈只代表用户意愿，不是工具授权，也不能绕过 DSH 正常权限流程。

## 原生实现在哪里

| 包 | 角色 |
|---|---|
| [`packages/util/rich-view`](packages/util/rich-view) | 浏览器安全的纯语义协议、边界校验、状态归一化与不可变输出 |
| [`packages/interaction/rich-messages`](packages/interaction/rich-messages) | `present_rich` Host 工具与 `/rich-select` 受控反馈命令 |
| [`packages/client/ui-rich-messages`](packages/client/ui-rich-messages) | 官方 CSS Modules / `--dsw-*` 令牌的原生 Client 视图与 turn-tail 注册 |

接入方式是 DSH 的正式扩展点：`ctx.tools.register`、`conversation.chat.turnTail`、Session 工具结果与 `remote.commands`。第一版没有改 Agent 循环或会话格式版本，因此与原版 `rc.5` 的会话日志兼容。

## 已验证，不是概念图

- 相关语义、Host 工具/投影/动作、Client 组件测试 **66 个通过**；Windows 上 Node `24.24.0` 与 `26.15.1` 双运行时目标测试均通过。
- 官方 `pnpm run build:artifacts` **8 / 8 门禁通过**：native addon、Host Typert、Host 编译与打包、Desktop、Client 编译与打包、Web 构建。
- 真实 `DeepSeek-V4.1-Flash` 全局构建验证：一次调用同时渲染 summary、metrics、tasks、progress、code、table、timeline、choice 八类语义块。
- 实机点击“第一题 alpha”后刷新页面：alpha 自动恢复为已选并禁用，第二题仍可操作；重启 Host 进程重开同一会话后 alpha 仍恢复，点击第二题 yes 成功记录并收到 Agent 回复。
- **不点名工具的真实触发验证**：普通提问“帮我跟老板汇报项目进展……下午开会要用”，全文不含工具名或卡片字样，模型主动生成含指标与任务的原生卡片；普通提问“这一版和上一版对比……一眼看清楚”，模型主动生成带结论列的结构化对比表；普通寒暄“今天有点累，陪我聊两句”没有调用富消息，只自然回复文字。

![不点名工具时模型主动生成的版本对比表](docs/assets/native-auto-policy.png)

![刷新与 Host 重启后的持久选择状态](docs/assets/native-persistence-restart.png)

跨平台与上游版本差距见 [COMPATIBILITY.md](COMPATIBILITY.md)：GitHub Actions 最新完整运行 6/6 通过——Ubuntu Node 24/26、Windows Node 24、macOS Node 24 目标测试全部通过，Ubuntu/Windows 官方产物构建也通过。DSH Web/Desktop 实机模型冒烟仍只在 Windows 做过；基线仍是 `rc.5`，不宣称支持 `0.4.x`。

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

- **已完成**：八类业务语义块、原生 turn-tail 卡片、状态别名归一化、Session 事件与投影持久化、刷新/Host 重启恢复、Host 权威选项反馈。
- **暂未包含**：旧插件的 16 种图表、Bento、媒体等全部视觉组件；当前是语义优先的精选高频集合，不追求组件数量。
- **兼容边界**：Windows 桌面端 + DSH `0.3.0-rc.5` 已真机验证；Windows Node 24.24 / 26.15 本地测试通过；GitHub Actions 6/6 通过（Ubuntu Node24/26、Windows Node24、macOS Node24 测试，Ubuntu/Windows 构建）。Linux/macOS 的 DSH 桌面应用与真实模型冒烟尚未运行，其他上游版本未迁移。

## 与旧项目的关系

- 本文介绍的是**新核心原生分支**：<https://github.com/qingnian112233/dsh-native-rich>
- 旧的独立富媒体插件继续保留在：<https://github.com/qingnian112233/dsh-rich-media>

旧插件不改 DSH 核心，组件丰富、适合作为回退与渲染原型；新分支探索的是把富消息生成、状态与交互真正纳入 DSH。

---

上游原始 README 保存在 [UPSTREAM-README.md](UPSTREAM-README.md)。本仓库保留上游 `upstream-rc5` 分支与 `upstream-dsh-v0.3.0-rc.5` 标签，便于对照和跟进官方更新。


偏富消息默认实测：普通提问“我最近在学英语、健身和编程……帮我总结下现状”没有要求汇报格式，模型也主动生成了三行现状对比表。证据：[docs/assets/native-prefer-rich.png](docs/assets/native-prefer-rich.png)。
