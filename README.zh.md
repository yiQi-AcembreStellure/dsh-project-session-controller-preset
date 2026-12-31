# Project Session Controller — DSH Agent 预设

把单个项目的会话工作纳入统一治理的 DeepSeek Harness（DSH）Agent 预设。Controller 维护会话台账、签发可验证指令、跟踪回执、只按证据验收，并执行高风险门禁。随预设加载的运行时还能盘点项目会话、为独立的低风险工作新建负责会话、向现有会话派发指令，并在受跟踪的子会话结束一轮工作时收到尽力而为的自动汇报，从而被唤起。

[English](./README.md) · [MIT 许可证](./LICENSE) · [变更记录](./CHANGELOG.md)

> **公开预览版 v1.3.0。** 离线校验与模拟 Host 行为测试通过；真实模型子会话自动唤醒尚未端到端验证。见[验证状态](#验证状态)及[真实 Host 验收清单](./docs/REAL-HOST-VERIFICATION.md)。

## 它能做什么

| 能力 | 实现 |
|---|---|
| 单项目会话治理 | 完整人格提示词实现 Project Session Controller：一个任务只有一个负责会话、可判定的验收标准、回执与证据分级、升级路径，以及高风险操作须用户确认的门槛。 |
| 自主选择负责人 | `session_list` 只读盘点 Controller 已授权工作区内的普通会话，模型据标题与状态选负责人，无需用户提供会话 ID。 |
| 自主新开负责会话 | 没有现成负责人且属于独立低风险工作时，`session_create` 在当前项目已授权工作区内新建普通会话并发送完整首条指令；不会创建目录、任选 cwd 或复制 Controller 自己的预设。 |
| 自主下发 | `session_dispatch` 每次只向一个会话发送一条由模型撰写的完整指令。关键词仅在唯一命中时发送，多候选或零命中返回候选而不发送。 |
| 子会话结束汇报并唤起 | 插件跟踪 Controller 下发且被目标真正消费的指令；目标子会话该轮结束时，经官方会话消息通道回传轮次结束信息与最后一条非空 assistant 文本，空闲的 Controller 可因此启动新一轮推理。 |
| 保留常用工具 | 编码、文件、Shell、后台任务、计划任务、技能、Web、委派与提问等标准工具；官方 `session_send_message` 仍作为底层投递原语。 |

三个扩展工具只存在于这个预设实例中，不注册为全局工具。

## 环境要求

- DSH `^0.3.0-rc.5`（当前针对 DSH `0.3.0-rc.5` 开发与校验）。
- 能提供官方会话控制器、工作区注册表、会话查询与会话消息通道的 Web 或 Desktop profile。没有这些服务的裸 headless profile 不支持本预设。
- Windows 是当前已测试的开发平台。补丁在非 Windows 选择 `bash`，在 Windows 选择 `pwsh`；其他平台预期可用但尚无发布级实测。
- 运行时零第三方依赖；开发校验仅用 Node.js 内置模块。

## 安装

### GitHub Release 预构建包（推荐）

有 `dsh` CLI 时，将固定版本安装到你的 profile。以下 `desktop` 可按实际 profile 名替换：

```sh
dsh plugin --profile desktop add https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset/releases/download/v1.3.0/dsh-project-session-controller-preset-1.3.0.tgz
```

也可以下载该 `.tgz` 并解压，然后在 DSH 的 **Plugins > Add plugin** 中选择解压后的包目录。如安装后未生效，按你的安装方式重启或重新加载桌面应用。

安装只会把预设加入 profile，不会擅自将它设为默认。新建会话，在 Agent 预设列表选择 **Project Session Controller**，直接用自然语言说明项目目标；不需要提供目标会话 ID，也不需要代写指令。

### 本地源码

```sh
git clone https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset.git
cd dsh-project-session-controller-preset
npm test
```

在测试 profile 中用 DSH 插件管理器的 **Plugins > Add plugin** 添加该检出目录；开发者也可把本地目录或 `file:` 路径作为 `dsh plugin --profile <profile> add <spec>` 的包名规格。不要用复制到其他包 `node_modules` 或手改 DSH 生成补丁的方式安装；不要在日常/生产 profile 中做实验。

## 使用方式

1. 新建会话，选择 **Project Session Controller**。
2. 直接说明项目目标，例如「盘点本项目未完成工作，把下一个低风险改动交给合适会话；只有没有合适负责人时才新建」。
3. Controller 调用 `session_list` 判断现有负责人是否合适；不合适且属于独立新工作时调用 `session_create` 并写完整首条指令，否则用 `session_dispatch` 发给一个 `session_id`。
4. 受跟踪的子会话结束该轮时，插件通过官方 `session_send_message` 向 Controller 回传自动报告。实际到达时 Host 可能加上发送者前缀；正文结构以 `autopilot.js` 为准，包含 `[[PSC-AUTO-REPORT:<nonce>]]`、`event: child_turn_finished`、`controller_session_id`、`child_session_id`、`directive_message_ids`、`turn`、`turn_end`，以及由 `BEGIN/END CHILD FINAL REPLY` 边界包住的原样子会话文本。

`turn_end` 区分 `completed`、`error`、`aborted`、`blocked`、`max-tokens` 等。`completed` 只表示代理循环结束，是执行方自报，不代表交付正确或验收通过。Controller 仍需按 `message_id` 对账、核对交付物与证据，再决定 `Pending Acceptance`、`Completed` 或返工。

## 权限、隐私与成本

只要 Controller 会话使用该预设，自主派发与自动汇报就处于启用状态。

- **会转发真实内容：** 报告包含子会话该轮最后一条非空 assistant 文本，可能含子会话读过的文件内容、工具输出、个人数据或密钥。文本经 Host 会话消息通道进入 Controller 对话记录。除非你的数据政策允许这种流转，否则不要让 Controller 处理包含敏感内容的子会话。
- **额外模型轮次和 Token：** 报告本身是消息，可唤起空闲 Controller 并触发额外模型调用。每次派发可能消耗子会话推理 Token 加 Controller 唤醒 Token；自主链条更长时成本更高。插件没有成本上限或发送前审批框，请自行设置预算与监控。
- **在预设内始终开启：** v1.3.0 没有逐条报告审批或配置开关。不能接受自动转发时，请停用或移除本包。
- **尽力而为而非可靠队列：** 指令到子会话的跟踪保存在活动插件实例内存里；Host 重启、插件重载、订阅丢失或唤醒失败会丢失映射或报告。没有持久化、重试、死信队列或送达保证。报告未到不等于已完成，也不等于空闲。
- **防循环范围有限：** 报告携带不可预测 nonce，插件会忽略自己报告的 echo，避免两个协作的 Controller 预设互相自动回复；它不隔离其他会话、不限制其他发送者，也不能阻止模型通过官方通道发送无关消息。不可信工作请隔离到不同项目或 profile。
- **治理提示词不是安全边界：** 提示词要求不自行批准高风险操作、不把孩子报告当验收通过，但模型仍可能犯错。插件会强制工作区成员关系、普通会话资格、一次一个收件会话、歧义不发送；它不能证明任务真的低风险、也不能证明用户已授权。重要工作请自己验收。
- **会话状态变更：** 新建会话或投递消息会改变工作区状态；新会话是普通成员，会使用 Host 默认 Agent 预设、模型和额度，运行时消耗模型资源。这些工具不允许 Controller 任选其他预设、任意 cwd 或新工作区。

真实模型验收请按[真实 Host 验收清单](./docs/REAL-HOST-VERIFICATION.md)在一次性 profile 中进行。

## 工具

| 工具 | 参数 | 行为与限制 |
|---|---|---|
| `session_list` | 可选 `query`、`status`（`running` / `idle` / `offline`）、`include_blank`、`limit`（1–100，默认 30） | 只读盘点当前项目已授权工作区内的普通会话；排除自身、归档、subagent 子会话和其他项目。返回会话 ID、标题、实时状态、更新时间、cwd、空白标记与工作区范围。 |
| `session_dispatch` | `session_id` 或 `query`，以及非空 `message` | 经官方投递原语只向一个会话发送完整指令。关键词仅唯一命中才发送，零命中或多候选返回候选而不发。自身、归档、子代理及跨项目会话会被拒绝。 |
| `session_create` | 非空 `message`；授权范围有多个工作区时还需 `workspace_id` | 用 Host 默认预设新建一个普通会话、加入已授权工作区并投递首条指令。若创建成功但投递抛错，返回新 ID 与 `created_message_unconfirmed`；提示词要求先核实该会话，仍空闲且空白时只向此 ID 补发一次，避免重复创建。 |

`dispatched` 只证明 Host 已接收或排队，不代表已读、已开工或完成。现有官方 `session_send_message` 仍可用作底层通道。

### 自动汇报细节

- 插件从第一次调用任一预设工具时获知 Controller 的会话 ID；直接经低层 `session_send_message` 发送的指令，只要观察到发送者确为 Controller 且目标消费了该消息，也会跟踪。
- 仅发送成功不够；从观察到目标 `user/message` 消费事件并关联到指令 `message_id` 起才登记。
- 该子会话一轮消费的全部受跟踪指令合并为一份 `turn/end` 报告。
- 仅转发该轮最后一条非空 assistant 消息的文本块；不会把工具结果或非文本块编成文本。没有非空 assistant 文本时明确写明。
- 报告不持久化，靠 nonce 忽略自身回声。报告或唤醒失败只记录最佳努力告警，不打断子会话事件处理。

## 验证状态

v1.3.0 发布准备时，在 Windows、Node.js 25.2.1、已安装 DSH 0.3.0-rc.5 上：

- `npm run build` 从 `prompt.md` 重建 `cordis.patch.yml`（41,487 字符）。
- `node build/validate-preset.mjs` 校验生成人格逐字一致、公开包名与预设接线、授权边界和风险门禁条款、包清单/本地化/图标等资源。
- `node build/test-autopilot.mjs` 通过模拟 Host 行为套件：授权和工作区过滤、自身/排除会话拒绝、标题/状态/时间、空白会话、关键词、排序截断、派发接收与拒绝、新建与投递未确认分支、只响应已观察消费的自动汇报、报告字段/最终文本、重复事件去重、多指令合并、错误/超长/中止/阻断/无文本结果、回声抑制、唤醒失败隔离与恢复、卸载工具与监听器。

- `npm test` 通过 31 项离线完整性校验及模拟 Host 行为套件。
- v1.3.0 tarball 已用已安装的插件 CLI 和随附 pnpm 成功安装到全新的临时 profile（隔离 `DSH_HOME`，DSH 0.3.0-rc.5）。`--dump-config` 正确组合公开 bundle 行。在独立隔离的本地回环 Web 实例中，临时只读进程内探针读取 `agentPresets.compositionInventory()`：共 6 个预设，存在 `project-session-controller` 且无 `broken` 诊断，共 25 个组成行，`persona`、`tool-session-control`、`project-session-autopilot` 均为 `enabled: true`、`fiberState: 2`（激活）。探针退出码 0，stderr 为空。这验证了安装、公开子路径解析和插件激活；没有创建真实会话或发送消息。

**尚未验证：** 真实模型驱动的子会话完成一轮并真正唤醒 Controller。运行时探针只确认挂载和激活，不验证模型/工具调用行为或端到端投递。自动汇报测试使用 fake Host，不创建真实会话、不投递真实消息。请把 v1.3.0 当作可公开评审的预览版，而不是生产保证。

## 开发

```sh
npm run build   # 从 prompt.md 重新生成 cordis.patch.yml
npm test        # 校验器 + 模拟 Host 行为测试
npm pack --dry-run
```

`prompt.md` 是人格唯一真实来源；改完重建并重跑测试。`autopilot.js` 是预设作用域运行时，改变工具或 Host 事件处理时须同步改测试。`build/build-preset.mjs` 掌握预设组合和公开包名；不要手改生成的补丁。

### 目录

| 路径 | 作用 |
|---|---|
| `prompt.md` | Project Session Controller 完整人格，含自主会话工具规则与长期授权边界。 |
| `autopilot.js` | `session_list` / `session_dispatch` / `session_create` 及在内存中跟踪的子会话轮次结束汇报/唤醒。 |
| `cordis.patch.yml` | 自动生成的 bundle 补丁：预设、人格与工具组成。 |
| `build/validate-preset.mjs` | 离线校验生成结果、清单、元数据文件与关键条款。 |
| `build/test-autopilot.mjs` | 模拟 Host 行为测试，无网络、无真实模型调用。 |
| `locale/`、`icon.svg` | 中英双语元数据与原创矢量图标；`autopilot` 子路径有自己的本地化行。 |
| `docs/REAL-HOST-VERIFICATION.md` | 隔离环境与真实验收步骤。 |

贡献前请读 [CONTRIBUTING.md](./CONTRIBUTING.md)；安全问题请按 [SECURITY.md](./SECURITY.md) 私下报告。

## 卸载

在 DSH 的 Plugins 页面或 CLI 中用对应 profile 的 `remove` 操作停用/移除 `dsh-project-session-controller-preset`。移除后下一次 Host 加载不再提供该预设及其作用域工具。历史会话仍由 DSH 自己保存；本项目没有独立数据存储需要删除。

## 许可证

[MIT](./LICENSE) © 2026 yiQi-AcembreStellure。
