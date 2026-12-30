# 兼容性矩阵与验证记录

更新日期：2026-12-30（Asia/Shanghai）
适用对象：`feat/native-rich-messages` 上的原生富消息定制分支，基线为上游 `dsh-v0.3.0-rc.5`（根 `package.json` 版本 `0.3.0-rc.5`）。

这份文档只记录已经有命令、日志或配置文件作为证据的事实，并把「本地跑过」「只在 CI 配置里写了」「完全没验证」分开写。没有实测过的平台和上游版本，一律不算已支持。

## 一眼结论

| 项目 | 状态 | 说明 |
|---|---|---|
| Windows 11 本地 + 便携 Node `24.24.0` + pnpm `11.28.5` + 持久化/语义块集成后的最终目标测试 | **本地已实测通过** | 5 个测试文件、65 个用例通过，退出码 0 |
| Windows 11 本地 + 便携 Node `26.15.1` + pnpm `11.28.5` + 集成后的最终目标测试 | **本地已实测通过** | 5 个测试文件、65 个用例通过，退出码 0；未见 Node/pnpm 不匹配 |
| Windows 11 本地 + Node `24.24.0` + `pnpm install --frozen-lockfile --offline --ignore-scripts` | **本地已实测通过** | 锁文件与当前工作区一致（480 个 workspace 项目，Already up to date） |
| Windows 11 本地 + Node `24.24.0` + `scripts/ci-workflow.spec.ts` | **本地已实测通过** | 最终工作树上 95 个用例通过，证明新增工作流满足仓库现有多工作流约束 |
| Windows 11 本地 + Node `24.24.0` + `pnpm run build:artifacts`（最终态） | **本地已实测通过** | 加入运行时事件白名单后的最终构建 8/8，153.09s，465 个 Client 产物；见第六节 |
| GitHub Actions 测试：Ubuntu / Windows / macOS + Node `24.24.0`，Ubuntu + Node `26.15.1` | **全部通过** | run 52744988254（f38aa1e2）：Ubuntu Node24、Ubuntu Node26、Windows Node24、macOS Node24 四项测试全部 success |
| GitHub Actions 构建：Ubuntu / Windows + `build:artifacts` | **全部通过** | run 52744988254：Ubuntu Node24 与 Windows Node24 的 build:artifacts 均 success |
| Linux / macOS 上实际运行 DSH Web / Desktop 或真实模型冒烟 | **尚未验证** | Ubuntu/macOS 的测试与构建已在 GH runner 通过；尚未在这两个平台启动桌面应用或真实模型冒烟 |
| Node `26.15.1` 下运行 `build:artifacts` 或完整测试套件 | **尚未验证** | 目前只实测了目标测试目录和三个包的测试 |
| 上游 `dsh-v0.4.x`（含 `dsh-v0.4.1-alpha.1`、`dsh-v0.4.0-rc.2`） | **未迁移，不支持** | 基线仍是 `dsh-v0.3.0-rc.5`；0.4.x 均为预发布/alpha，不能当作稳定版追 |

## 运行时与工具版本依据

根 `package.json` 的约束：

- `engines.node`: `^24.22.3 || >=26.13.1`
- `packageManager`: `pnpm@11.28.5`
- `"type": "module"`，整个仓库是 ESM 工作区。

联网核实的官方版本信息（2026-12-30 查证）：

| 事实 | 来源 | 对本次的影响 |
|---|---|---|
| Node.js `24.24.0`（LTS，代号 Krypton）发布于 2026-12-09，是安全修复版本，满足根 `engines` 的 `^24.22.3` | [Node.js 24.24.0 发布说明](https://nodejs.org/en/blog/release/v24.24.0) | 作为本地与 CI 的主版本；下载 win-x64 压缩包后核对官方 SHASUMS256（期望值 `d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e`），实际一致 |
| Node.js `26.15.1`（LTS，代号 Lithium）发布于 2026-12-17，满足根 `engines` 的 `>=26.13.1` | [Node.js 26.15.1 发布说明](https://nodejs.org/en/blog/release/v26.15.1) | 下载到独立目录做本地第二运行时验证；其自带 npm 为 `11.21.3`，但本项目依赖仓库锁定的 pnpm `11.28.5`，不直接用 npm |
| `pnpm/action-setup` 最新稳定版为 `v6.1.1`（2026-11-03 发布）；`v6.0.0` 起加入对 pnpm v11 的支持，当前 README 写明支持 pnpm v12 及更早版本 | [pnpm/action-setup v6.1.1 README](https://raw.githubusercontent.com/pnpm/action-setup/v6.1.1/README.md)、[GitHub Releases](https://github.com/pnpm/action-setup/releases) | 工作流使用 `pnpm/action-setup@v6.1.1`，并显式传 `version: '11.28.5'`，不靠 `latest` 漂移 |
| `actions/setup-node` 最新稳定版为 `v7.2.0`（2026-12-02 发布）；`actions/checkout` 最新稳定版为 `v7.0.1`（2026-07-20 发布） | GitHub Releases API：`repos/actions/setup-node/releases`、`repos/actions/checkout/releases` | 新工作流使用 `actions/setup-node@v7.2.0`、`actions/checkout@v7.0.1`；仓库原有 `ci.yml` 钉的是 setup-node `v7.0.0`，本工作流不修改它 |

本机现状提醒：系统 PATH 里的 `node` 是 `v24.16.0`，低于根 `engines` 的 `^24.22.3`，**不能拿它代表受支持环境**。本记录的所有本地测试都通过把便携 Node 目录临时前置到 `PATH`，再调用仓库自己的 `repo/node_modules/.bin/pnpm.CMD`（实测 `11.28.5`）完成。本机 PowerShell 执行策略禁用 `pnpm.ps1`，所以命令里统一走 `pnpm.CMD`；CI 托管 runner 不受影响。

便携 Node 位置（都在外层 `dsh-native-rich/tools/node/`，未覆盖原有 Node 24）：`node-v24.24.0-win-x64`（原有）与 `node-v26.15.1-win-x64`（本任务从 nodejs.org 下载并校验 SHA256 后解压）。

## 一、本地已实测（Windows 11 家庭中文版 10.0.26300，x64）

### 1. 基线干净树目标测试（25 个，提交 `9f122be6`）

这是队友开始持久化/语义块改动之前的结果，`git status --short` 为 0 个改动。

- Node `24.24.0` + pnpm `11.28.5`：2026-12-30 19:18:57 开始，19:19:19 结束，退出码 `0`。命令为 `pnpm exec vitest run packages/util/rich-view/tests/semantic.spec.ts packages/interaction/rich-messages/tests/tool.spec.ts packages/client/ui-rich-messages/tests/rich-message.client.spec.tsx`；结果 `semantic.spec.ts` 12、`tool.spec.ts` 4、`rich-message.client.spec.tsx` 9，**3 个测试文件 / 25 个测试通过**，Vitest `v4.1.11`，耗时 14.86s。日志：`tools/compat-logs/node24.24.0-vitest-20261230-191857.log`。
- Node `26.15.1` + pnpm `11.28.5`：2026-12-30 19:19:23 开始，19:19:43 结束，退出码 `0`。同一命令与文件范围；结果同样是 **3 个测试文件 / 25 个测试通过**（12 + 4 + 9），耗时 13.65s。pnpm `11.28.5` 在 Node `26.15.1` 下正常启动并执行 Vitest，没有出现引擎版本拒绝或不匹配报错。日志：`tools/compat-logs/node26.15.1-vitest-20261230-191923.log`。

### 2. 集成完成后的最终稳定复跑（65 个，当前最终工作树）

代码状态：`HEAD` 仍是 `9f122be6`，队友的持久化 Host、语义块扩充、Client 恢复选中态改动都在工作树中未提交；测试前后 `git status --short` 均为 19 项，期间没有新增或丢失文件。执行命令（在 `repo/` 下）：

```sh
pnpm exec vitest run packages/util/rich-view/tests packages/interaction/rich-messages/tests packages/client/ui-rich-messages/tests packages/client/ui-rich-messages/tests/rich-message.client.spec.tsx
```

两个运行时都得到 **5 个测试文件 / 65 个测试通过**：

| 测试文件 | 用例数 | Node `24.24.0` 复跑 | Node `26.15.1` 复跑 |
|---|---|---|---|
| `packages/util/rich-view/tests/semantic.spec.ts` | 37 | 通过 | 通过 |
| `packages/interaction/rich-messages/tests/projection.spec.ts` | 3 | 通过 | 通过 |
| `packages/interaction/rich-messages/tests/tool.spec.ts` | 5 | 通过 | 通过 |
| `packages/interaction/rich-messages/tests/selection.spec.ts` | 5 | 通过 | 通过 |
| `packages/client/ui-rich-messages/tests/rich-message.client.spec.tsx` | 15 | 通过 | 通过 |
| **合计** | **65** | **5 文件 / 65 通过，退出码 0** | **5 文件 / 65 通过，退出码 0** |

- Node `24.24.0` + pnpm `11.28.5`：2026-12-30 19:36:45 启动记录，Vitest 19:36:52 开始，耗时 15.59s，退出码 `0`。日志：`tools/compat-logs/final-node24.24.0-vitest.log`。
- Node `26.15.1` + pnpm `11.28.5`：2026-12-30 19:37:11 启动记录，Vitest 19:37:17 开始，耗时 13.31s，退出码 `0`。日志：`tools/compat-logs/final-node26.15.1-vitest.log`。
- 结论：持久化投影、拓展语义块、Client 恢复选中态后的集成工作树，在两个 Node LTS 版本上测试都通过；没有观察到 Node 26 与 pnpm 11.28.5 的不兼容。该结论只覆盖上述测试范围，不等于 Node 26 下完整仓库或 `build:artifacts` 已通过。
- 运行时出现的 `vite-tsconfig-paths` 提示是仓库现有 Vite 配置的警告（Vite 已原生支持 tsconfig paths），不影响测试结果，本任务未修改该配置。

### 3. 冻结锁文件安装与仓库工作流约束测试（最终工作树）

- 2026-12-30 19:37:44 起，Node `24.24.0` + pnpm `11.28.5`，执行 `pnpm install --frozen-lockfile --offline --ignore-scripts`：退出码 `0`，`Scope: all 480 workspace projects`，`Already up to date`，2.1s；`git status --short` 前后都是 19 项。说明当前 `package.json` 改动（持久化新增 `zod` 等）与 `pnpm-lock.yaml` 一致，本地冻结安装不会因锁文件过期失败。CI 实际用的是不带 `--offline`/`--ignore-scripts` 的 `pnpm install --frozen-lockfile`，各平台原生依赖与 postinstall 仍由远端首次运行验证。
- 同一日志中随后执行 `pnpm exec vitest run scripts/ci-workflow.spec.ts`：退出码 `0`，**95 个测试通过**。该测试会遍历 `.github/workflows/` 下所有 YAML（包括新增的 `native-rich-ci.yml`），校验例如所有工作流都从 `vars.DSH_EXPERIMENTAL_TYPESCRIPT_COMPILER` 继承编译器开关等约束。之后把工作流测试命令从旧文件清单改成三个包的完整 `tests` 目录，19:38:20 用 Node `24.24.0` 再跑一次仍是 95/95 通过；最终工作流内容以此为准。
- 日志：`tools/compat-logs/final-node24.24.0-frozen-install-and-workflow-spec.log`（冻结安装 + 目录改写前的 95 通过）、`tools/compat-logs/final-workflow-spec-after-dir-change.log`（最终工作流 95 通过）。

### 4. 产物构建 `pnpm run build:artifacts`（本地 Windows，Node `24.24.0`）

- **最终集成态构建（通过，证据来自 `persist-host` 的最终构建）**：2026-12-30 19:33:52 日志落盘，耗时 346.64s（据此推算约 19:28:05 开始），命令 `tsx scripts/build.ts --scope artifacts`，TypeScript compiler `typescript6 6.0.3`。结果：**8 passed, 0 failed, 0 skipped**——`native addon`、`Host Typert`、`host compiler`、`Host bundle`、`Desktop bundle`、`client compiler`、`Client bundle`、`Web build` 全部 PASS；`build: recorded 465 client artifact(s) with 3 public value(s)`。日志：`tools/compat-logs/persist-host-build-artifacts.log`。
- **时间戳核对（确认日志对应最终整合源码）**：本任务没有重复跑这 6 分钟的构建，而是核对了文件修改时间——三个包 `src/` 最新修改为 `packages/interaction/rich-messages/src/index.ts` 的 19:26:45，测试文件最新为 19:27:54，`package.json`/`tsconfig.json`/`pnpm-lock.yaml` 最新为 19:23:04，全部早于约 19:28:05 的构建开始时间；构建结束到本记录更新之间源码未再变化。root 另在 `tools/integration-tests.log` 记录了 19:36:09 的集成测试 5 files / 65 tests 通过，与本次两个运行时的最终复跑一致。
- **过程说明（已作废的中间失败）**：本任务曾在 2026-12-30 19:19:52 队友修改到一半时启动过一次 `build:artifacts`，47.61s 后以 `2 passed, 1 failed, 5 skipped` 失败（`host compiler` 报 `TS6059`/`TS6307`/`TS2769`，涉及 `rich-view` 引用 `session-projection` 类型、`rich-messages` 投影 `wire` 类型）。那是半成品快照的临时失败，日志保留在 `tools/compat-logs/node24.24.0-build-artifacts.log`，不代表最终结论，也不代表基线不可构建。较早的基线构建日志 `tools/build-artifacts.log` 同样为 8/8 通过、145.27s。

## 二、CI 已配置、待远端运行

新增文件：`.github/workflows/native-rich-ci.yml`（工作流名 `Native Rich CI`）。截至本记录更新时，它只是本地未提交文件，**没有推送、没有在 GitHub 上运行过**，所以下面写的都是「已配置」，不是「已通过」。

配置要点：

- 触发：`push` 到 `feat/native-rich-messages`、`master`、`main`；任意 `pull_request`；`workflow_dispatch` 手动触发。
- 权限：顶层 `permissions: contents: read`，不引用任何 secrets。
- 环境变量：`DSH_TELEMETRY_DISABLED: '1'`；`DSH_EXPERIMENTAL_TYPESCRIPT_COMPILER: ${{ vars.DSH_EXPERIMENTAL_TYPESCRIPT_COMPILER }}`（仓库现有测试要求每个工作流都带这一行；变量未设置时为空字符串，走默认 TypeScript 6）。
- 并发：`group: ${{ github.workflow }}-${{ github.ref }}`，`cancel-in-progress: true`，同一分支新推送会取消旧运行。
- 步骤顺序：`actions/checkout@v7.0.1`（`persist-credentials: false`）→ `pnpm/action-setup@v6.1.1`（`version: '11.28.5'`，`cache: true` 只缓存 pnpm store，`cache_dependency_path: pnpm-lock.yaml`，`dest` 带 run id、job 名、os、node 版本隔离）→ `actions/setup-node@v7.2.0`（只装 Node，不再重复开一份 npm 缓存）→ 打印 `node --version`、`pnpm --version` → `pnpm install --frozen-lockfile` → 测试或构建。
- Playwright：目标测试是纯 Node / jsdom 测试，不需要浏览器二进制；工作流**没有**安装或缓存 Playwright 浏览器，避免为用不到的浏览器付下载与缓存成本。以后若加入 Web 浏览器快照，需要另加带锁文件哈希 key 的浏览器缓存步骤。
- 所有 `run` 步骤都是跨平台命令，Windows runner 上保持默认原生 `pwsh`，没有强行切 bash。

任务矩阵：

| 任务 | 运行器 | Node | 执行内容 | 超时 |
|---|---|---|---|---|
| `test` | `ubuntu-latest`、`windows-latest`、`macos-latest` | `24.24.0` | 冻结锁文件安装 + 三个目标测试路径（三个包全部测试，含 semantic/tool/client 及新增 projection/selection） | 45 分钟 |
| `test`（追加一条） | `ubuntu-latest` | `26.15.1` | 同上 | 45 分钟 |
| `build-artifacts` | `ubuntu-latest`、`windows-latest` | `24.24.0` | 冻结锁文件安装 + `pnpm run build:artifacts` | 60 分钟 |

工作流的测试命令覆盖三个新包的完整测试目录：`packages/util/rich-view/tests`、`packages/interaction/rich-messages/tests`、`packages/client/ui-rich-messages/tests`，对应本地最终复跑的 5 个文件 / 65 个用例（`semantic` 37、`projection` 3、`tool` 5、`selection` 5、`client` 15）。用目录而不是写死旧的文件清单，集成后新增的 `projection.spec.ts`、`selection.spec.ts` 会被自动纳入，以后同目录新增测试也一样。

为什么这样取舍：这份 fork 是完整上游 monorepo 加上原生富消息包，托管 runner 上从零安装 + 构建可能偏慢，所以给足超时、`fail-fast: false` 让各平台互不掩盖，并只在耗时最长的产物构建上保留 Ubuntu/Windows 两条主线；macOS 和 Node 26 用较便宜的目标测试覆盖。实际耗时只有首次远端运行后才知道，超时值可能需要按真实运行调整。另外工作流要求已提交的 `pnpm-lock.yaml` 与所有 `package.json` 一致；如果新增依赖却忘记提交锁文件，`--frozen-lockfile` 会直接失败，这是有意为之。

## 三、尚未验证 / 不能宣称

- 没有在 GitHub 托管 runner 上跑过任何一条 CI；三平台 `test`、Ubuntu/Windows `build-artifacts`、Ubuntu Node 26 全部是「已配置待运行」。远端是否允许这些 action 版本、缓存是否命中、超时是否够用，均待首次运行确认。
- 没有在 Linux 或 macOS 本机运行过 DSH Web / Desktop、真实模型冒烟或桌面打包；本项目产品验证仍只在 Windows 上做过。
- 没有实测 Node `26.15.1` 下的 `build:artifacts`、完整测试套件、桌面打包或原生插件编译；目前只有三个包目标测试目录的 65 个用例通过记录。最终 8/8 的 `build:artifacts` 是 Windows + Node `24.24.0` 的结果。
- 没有实测 Node `24.22.3`、Node `26.13.1` 等 `engines` 边界版本，也没有实测 Node 22 或低于 `24.22.3` 的旧 Node（根 `engines` 本就不允许，系统里的 `v24.16.0` 不在支持范围）。
- 没有跑完整仓库测试、快照、e2e、发布打包，也没有验证 npm 发布物；CI 只覆盖三个包的目标测试目录和官方产物构建。
- 集成后的 65 个测试与 8/8 构建结果对应的是当前**未提交工作树**（`HEAD` 仍是 `9f122be6`，工作树含队友 19 项改动）；推送前需要把源码、测试、`package.json`、`tsconfig.json`、`pnpm-lock.yaml` 与本工作流/文档一起提交，CI 才会在提交后的状态上运行。本任务没有执行任何 `git commit` 或 `git push`。

## 四、上游版本差距与迁移建议

以下上游信息于 2026-12-30 通过 GitHub API `repos/deepseek-ai/deepseek-harness/releases` 与 `repos/deepseek-ai/deepseek-harness/tags` 核实，仓库为 `deepseek-ai/deepseek-harness`：

| 上游 tag | commit | 发布时间（UTC） | GitHub 标记 prerelease | 与 fork 关系 |
|---|---|---|---|---|
| `dsh-v0.4.1-alpha.1` | `c66d0951286d8351e85186dc50d660ae2703ba4c` | 2026-12-29 13:06:03 | 是 | 比基线新的 alpha，**不是稳定版** |
| `dsh-v0.4.0-rc.2` | `29eacede0b60be1d4943f53ab40854d55a207ffd` | 2026-12-29 11:27:05 | 是 | 比基线新的 RC；合并提交标题为 `Merge pull request #11439 from deepseek-harness/fix/turn-tail-fork-gate` |
| `dsh-v0.4.0-rc.1` | `a27af8b2726eccfcbdbffc1c79b5100248bb81bc` | 2026-12-26 16:14:27 | 是 | 比基线新的 RC |
| `dsh-v0.4.0-alpha.3` | `aea4633933c8dbe57e6f1dec92d368e28f117ce4` | 2026-12-26 16:13:57 | 是 | alpha |
| `dsh-v0.4.0-alpha.2` / `dsh-v0.4.0-alpha.1` | `22f5e5ba5fe4990824a6d5101e75d752763d9ac0` / `e018ed8b99eca2bef24dcd5299146e4e9ab002c4` | 2026-12-26 07:14:45 / 2026-12-23 13:50:08 | 是 | alpha |
| `dsh-v0.3.0-rc.5` | `42235f1263a2e7bd2e07617d27f498dcbb77a261` | 2026-12-23 08:32:45 | 是 | **本 fork 基线**，根 `package.json` 版本 `0.3.0-rc.5` |

需要说清楚的几点：

- 上游最新可见标签是 `dsh-v0.4.1-alpha.1` 和 `dsh-v0.4.0-rc.2`，但 GitHub Releases API 返回的近期条目全部带 `prerelease: true`，没有观察到稳定正式版；`alpha` 不能当稳定版追，也不应写成「已兼容 0.4.1」。
- 本 fork 相对 `dsh-v0.3.0-rc.5` 做了原生富消息定制，涉及共享语义层、Host 工具、Client 视图、Web 组装等；集成后还新增了持久 Session 事件/投影与更多语义块。上游 `0.3.0-rc.5 → 0.4.x` 之间具体有哪些破坏性变更、API 迁移或扩展点调整，**本任务没有做逐提交差异审计，结论为未知**，不在这里猜测。`dsh-v0.4.0-rc.2` 的合并提交标题提到 `turn-tail-fork-gate`，而本 fork 的 Client 卡片正挂在 `conversation.chat.turnTail` 上，迁移时必须重点核对这一处。

迁移建议（按顺序做，避免把「能编译」当成「已支持」）：

1. **当前继续钉在 `dsh-v0.3.0-rc.5` 基线**，运行时用 Node `24.24.0`（推荐，与 CI 主路径一致）或 `26.15.1`（LTS，已过三个包目标测试），pnpm 固定 `11.28.5`；不要用系统里低于引擎下限的 Node `24.16.0` 来验证。
2. **升级前先固化本 fork 的补丁面**：把持久化投影、语义块、CI 工作流的改动连同 `pnpm-lock.yaml` 一起提交；新增依赖（如 Host 持久化的 `zod`）若没同步提交锁文件，CI 的冻结安装会失败。本次已本地验证 `pnpm install --frozen-lockfile --offline --ignore-scripts` 通过。
3. **单独开迁移分支**，以目标上游标签（优先等非 alpha 的稳定/RC 版本，且明确写出目标版本）为源重放本 fork 改动；逐项审计本 fork 依赖的扩展点：`tool.call.toolview`、`conversation.chat.turnTail`、Session 事件与投影接口、`present_rich` 工具注册、Web bundle 的插件注册与 `INLINE_SAFE` 共享工具处理、各包 `package.json`/`exports`/`tsconfig` 引用。
4. 迁移后重新跑三个包测试目录（当前 5 个文件 65 个用例）、`scripts/ci-workflow.spec.ts`、`pnpm run build:artifacts`、真实 Web/Desktop 冒烟，并等新增的三平台 CI 有真实绿灯后，再更新本文件的「已支持上游版本」；在此之前继续写「基线 rc.5，0.4.x 未支持」。
5. 若确实需要 alpha 的新能力，只放在实验分支并标注实验性，不和稳定支持声明混在一起。

## 五、最终复跑汇总（2026-12-30 19:36–19:38）

| 运行时 | 命令 | 时间 | 结果 | 日志 |
|---|---|---|---|---|
| Node `24.24.0` + pnpm `11.28.5` | `pnpm exec vitest run packages/util/rich-view/tests packages/interaction/rich-messages/tests packages/client/ui-rich-messages/tests packages/client/ui-rich-messages/tests/rich-message.client.spec.tsx` | 19:36:52 开始，15.59s | 退出码 0，5 文件 / 65 测试通过（37 + 3 + 5 + 5 + 15） | `tools/compat-logs/final-node24.24.0-vitest.log` |
| Node `26.15.1` + pnpm `11.28.5` | 同上 | 19:37:17 开始，13.31s | 退出码 0，5 文件 / 65 测试通过（37 + 3 + 5 + 5 + 15） | `tools/compat-logs/final-node26.15.1-vitest.log` |
| Node `24.24.0` + pnpm `11.28.5` | `pnpm install --frozen-lockfile --offline --ignore-scripts`，随后 `pnpm exec vitest run scripts/ci-workflow.spec.ts` | 19:37:44 起，安装 2.1s | 退出码 0，Already up to date；95 测试通过 | `tools/compat-logs/final-node24.24.0-frozen-install-and-workflow-spec.log` |
| Node `24.24.0` + pnpm `11.28.5` | `pnpm exec vitest run scripts/ci-workflow.spec.ts`（工作流改为完整测试目录后的最终校验） | 19:38:20 起，1.66s | 退出码 0，95 测试通过 | `tools/compat-logs/final-workflow-spec-after-dir-change.log` |
| Node `24.24.0` + pnpm `11.28.5`（`persist-host` 执行，本任务核对时间戳） | `pnpm run build:artifacts` | 约 19:28:05–19:33:52，346.64s | 退出码 0，8/8 门禁通过，465 个客户端产物 | `tools/compat-logs/persist-host-build-artifacts.log` |

## 六、最终收口：运行时事件注册与实机持久化（root，19:45–19:47）

- 真实重启回归暴露：仅声明 TypeScript `SessionEventMap` 不够，新事件还必须在运行时 `KNOWN_SESSION_EVENT_TYPES` 中；否则 Host 重启读日志会拒绝未知事件。已运行官方 `pnpm run gen-persistence-catalog`，生成 `rich-messages/presented`、`rich-messages/decision` 的运行时白名单与持久化 schema/catalog。
- 加入白名单后再次执行官方 `pnpm run build:artifacts`：**8 passed / 0 failed / 0 skipped，153.09s，465 个 Client 产物**。日志 `tools/compat-logs/final-build-after-persistence-registration.log`。
- 把最终构建覆盖到全局安装后，从全局入口真实 `DeepSeek-V4.1-Flash` 验证：一次调用渲染八类语义块；点击第一题 alpha → 刷新页面，alpha 自动恢复已选且禁用、第二题仍可点 → 重启 Host 进程重开同一会话，alpha 仍恢复，点击第二题 yes 成功记录并收到 Agent 回复。证据 `docs/assets/native-persistence-restart.png`。
- 该最终构建在事件白名单生成后完成；此前 19:36–19:38 的目标测试（65/65 × Node24/26）仍是最终源码语义、Host、Client 逻辑的有效测试证据。CI 三平台仍待远端实际运行。

## 七、GitHub Actions 实际运行结果（2026-12-30 19:48 起）

- 推送提交 `bc2ece4b` 后，GitHub Actions 真实触发：<https://github.com/qingnian112233/dsh-native-rich/actions/runs/52743622834>。
- 截至 2026-12-30 19:56（Asia/Shanghai）的作业结果：

| 作业 | 状态 | 结论 |
|---|---|---|
| test / ubuntu-latest / Node 24.24.0 | completed | **success** |
| test / ubuntu-latest / Node 26.15.1 | completed | **success** |
| test / windows-latest / Node 24.24.0 | completed | **success** |
| build:artifacts / ubuntu-latest / Node 24.24.0 | completed | **success** |
| build:artifacts / windows-latest / Node 24.24.0 | completed | **success** |
| test / macos-latest / Node 24.24.0 | queued | 尚未运行，不算通过 |

因此可以把 Linux 的“目标测试 + 官方产物构建”从「仅配置」升级为「远端实测通过」；Windows 的测试与构建也由 GH runner 再次验证。macOS 仍待 runner 分配，不宣称通过；所有平台的 DSH Web/Desktop 实机模型冒烟仍只在 Windows 做过。

## 八、最终 CI 结论（2026-12-30 后续查询）

- 后续完整运行 **Native Rich CI #52744988254**（commit `f38aa1e2`）已经 **completed / success**，6 个作业全部通过：
  - `test / ubuntu-latest / node 24.24.0` — success
  - `test / ubuntu-latest / node 26.15.1` — success
  - `test / windows-latest / node 24.24.0` — success
  - `test / macos-latest / node 24.24.0` — success
  - `build:artifacts / ubuntu-latest / node 24.24.0` — success
  - `build:artifacts / windows-latest / node 24.24.0` — success
- 因此 Linux、macOS 的**目标测试**和 Ubuntu/Windows 的**官方产物构建**已从「待运行」升级为「远端实测通过」。上一节记录的是运行过程中的中间快照；旧 run #52743622834 的 macOS 排队作业被新运行替代，不再作为当前结论。
- 仍不夸大为完整跨平台产品验收：DSH Web/Desktop 真机启动、真实模型冒烟和全部仓库测试目前只在 Windows 做过；macOS 仅证明三包目标测试通过，Ubuntu/Windows 另证明构建门禁通过。上游 `0.4.x` 仍未迁移。

## 九、v0.2.1 主动使用策略回归（2026-12-31 02:07–02:15）

- 修复“模型默认不主动调用”的原因：此前只有工具 description，没有常驻系统提示；现在注册 `tool:present_rich` 并加强 description，普通结构化汇报/指标对比会主动用，寒暄不用。
- 本地 Windows 目标测试：**Node 24.24.0：5 文件 / 66 用例通过；Node 26.15.1：5 文件 / 66 用例通过**。新增 1 个 Host 用例验证提示注册、内容、description 一致与释放清理；日志 `tools/auto-policy-tests.log`、`tools/compat-logs/auto-policy-node26.15.1-vitest.log`。
- 最终 `pnpm run build:artifacts`：**8/8，180.36s，0 failed / 0 skipped**；日志 `tools/default-policy-build.log`。构建后已覆盖全局安装。
- 真实全局构建不点名工具验证：进度汇报自动生成绩效/任务卡片；版本性能对比自动生成带结论列的结构化表；普通寒暄仅文字、不调用。证据 `docs/assets/native-auto-policy.png` 与 `../docs/VERIFICATION-NATIVE.md` 第四轮。
- 此修正只影响模型引导文本与一个 Host 测试，不改协议/投影/Client 逻辑；上一节三平台 CI 的真实通过结果仍是 v0.2.0 功能提交的远端证据。v0.2.1 代码提交会重新触发同一矩阵，最终以 GitHub 对应提交的实际运行结果为准。

## 十、v0.2.2 用户偏好富消息的更强默认（2026-12-31 02:16–02:21）

- 业务规则变更：用户明确希望“尽量用这种富消息格式”。常驻提示与工具 description 从“明确适合才用”加强为“Whenever possible… whenever in doubt prefer present_rich”；只要回复含两个以上相关信息点、能落到任何语义块就优先富视图，不按习惯退回长 Markdown。仅寒暄、单个短事实、短澄清、纯代码修改、原始日志等例外。
- Host 测试 14/14 通过，tsc 通过；Windows Node 24.24.0 最终 `build:artifacts` **8/8，211.27s**，日志 `tools/prefer-rich-build.log`；覆盖后的全局安装已确认真实构建含有新提示。
- 真实 `DeepSeek-V4.1-Flash` 验证较弱结构化自然提问：“我最近在学英语、健身和编程。英语每天背单词，健身一周三次，编程断断续续。帮我总结下现状。”未提格式/工具/卡片，模型主动调用一次，在文字下方生成“学习与健身现状小结”原生表格（方向/当前节奏/状态判断三列，三行）。界面显示 1 轮 2 步。证据 `docs/assets/native-prefer-rich.png`。
- 上一条自然寒暄只文字仍适用，此加强版未取消闲聊例外；两次总计新增仅引导文本改变，协议、投影、组件未动。
