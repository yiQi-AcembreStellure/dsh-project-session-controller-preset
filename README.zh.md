# Project Session Controller

让单个授权项目中的 AI 被管会话拥有一张可追溯台账、可验证指令、证据验收与高风险门禁的 DeepSeek Harness（DSH）Agent 预设。**v1.5.0** 为 Controller 增加高风险的单会话 `session_terminate`，并把事件自动化从随包源码移为单独安装的必需 peer 插件。

> **公开预览版 v1.5.0。** 离线完整性校验与模拟 Host 行为测试通过；真实模型驱动的子会话结束一轮后唤起真实 Controller 尚未端到端验证。见[验证状态](#验证状态)及[真实 Host 验收清单](./docs/REAL-HOST-VERIFICATION.md)。

## 功能概览

| 能力 | 行为 |
|---|---|
| 项目范围盘点 | `session_list` 只读取 Controller 授权项目工作区中的普通会话，并报告实际作用域。 |
| 低风险自动协作 | `session_create`、`session_dispatch` 与子会话自动回报支持用户的常设低风险授权：自动创建负责会话、派发指令并跟踪结果。 |
| 受门禁的会话终止 | `session_terminate` 仅在用户明确确认具体目标后，停止并持久归档**一个**符合资格的项目会话。它始终属于高风险操作，不属于常设低风险授权。 |
| 按证据验收 | 提示词要求绝对期限、唯一指令/回执 ID、可验证验收标准、可定位证据，并保留各项高风险确认门禁。 |
| 必需的独立自动化 | 单独安装的 [`dsh-agent-automation`](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) v0.5.x peer 提供六个 `automation_condition_*` 事件条件工具，接入原生 Schedule。 |

## 安装（v1.5.0）

要求 DSH Web 或 Desktop profile（已测试 DSH 0.3.0-rc.5）；能访问该 profile 的插件 CLI；官方 `sessionController`、`workspaceRegistry`、`sessionQuery` 与 `session-control` 服务可用；只有启用远程观察器时才需要相应网络访问。

自动化插件是 Controller 的**必需外部 peer 依赖**。Controller 清单把 `dsh-agent-automation: "^0.5.0"` 声明为非可选 `peerDependencies`。它**不再内置**、不放在 `vendor/` 下、也不在 Controller 预设里再挂载或包含第二份副本。两个包必须安装到同一个 DSH profile，先装 automation，再装 Controller。

1. 从 automation 项目的 [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-agent-automation/releases/tag/v0.5.0) 单独安装 **automation v0.5.0** tarball。它作为独立 profile bundle 激活，发布父作用域的 `agentAutomation` 能力，并注册六个工具。
2. 从本仓库的 [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset/releases/tag/v1.5.0) 安装 **Controller v1.5.0** tarball 到同一个 profile。

DSH 启动器的 `plugin` 子命令把参数转发给 profile 内的 pnpm；实际运行时请使用所用 DSH 构建的启动器（桌面可执行文件不是交互式 `dsh` shell 命令）。若 PATH 中有 `dsh`，命令形如：

```sh
dsh plugin --profile desktop add /absolute/path/dsh-agent-automation-0.5.0.tgz
dsh plugin --profile desktop add /absolute/path/dsh-project-session-controller-preset-1.5.0.tgz
```

通过随附启动器安装时，先传 automation tarball，再传 Controller tarball。发布 tarball 与源码目录都属于本地安装；依赖记录和 bundle 激活由官方 DSH 插件管理器维护，不要手改 profile 配置文件。

- 必须先安装 peer。只安装 Controller 时 pnpm 会给出未满足 peer 的警告，且必需的 `agentAutomation` 能力不存在。Controller autopilot 注入该能力，缺少它时对应组成行保持 pending，不会在无自动化的情况下静默运行；缺少必需依赖的安装不受支持。
- 不要继续运行带内嵌 automation 的旧 Controller 1.4.x 并同时安装独立 automation 0.5.x。升级时一次性停掉 DSH Host，用 DSH 插件管理器把旧 Controller 替换为 v1.5.0，并只保留一份 profile 级 automation bundle。不要手改 profile 包清单。
- 独立项目 [dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) 采用 MIT 许可。其 README 说明六个工具、四类事件、确定性规则与可选 judge。

## 会话工具

Controller 预设提供四个项目会话工具：三个协调低风险工作，第四个是带门禁的终止。

| 工具 | 风险 | 用途 |
|---|---|---|
| `session_list` | 只读 | 列出 Controller 授权项目内普通、未归档、非 subagent 的会话；返回会话 ID、标题、实时状态、更新时间、工作目录及是否空白。 |
| `session_create` | 常设授权下的低风险 | 无合适现有会话时自动新建负责会话，并投递首条指令。若会话已建但首条投递未确认，返回 `created_message_unconfirmed`，不得用同一尝试自动重发创建，以免重复新建。 |
| `session_dispatch` | 常设授权下的低风险 | 向一个现有合格会话发送一条指令：可按精确 ID 选择，也可用只唯一命中一个候选的查询。`sent` 只表示 Host 接受消息并给出 `message_id`，不表示已读、已开工或已完成。 |
| `session_terminate` | **高风险，须明确确认** | 在用户针对具体目标确认后，停止并归档一个精确的现有项目会话。 |

### `session_terminate`：终止一个项目会话

`session_terminate` 是独立高风险工具，不会被定时器、监听器、子会话回报或其他会话的来信自动调用。

1. 用户必须在当前对话明确确认要终止具体会话，或者当前用户指令已点名该会话并要求停止它。对创建、派发、纠正或验收的授权不等于授权终止。
2. 请求确认前先刷新 `session_list`，说明精确 `session_id` 与标题、授权项目范围、将执行的动作、正在进行的工作可能丢失以及安全替代方案，然后针对该目标请求确认。不能把用户的常设自动化授权当作终止授权。
3. 调用时传 `session_id: "<目标 ID>"` 与 `confirmed_session_id: "<同一 ID>"`。第二个字段是显式确认闸门，绝不能自行编造。缺少目标、ID 不一致、按关键词/通配符/批量传入都会被拒绝；自身、已归档、subagent 与其他项目会话也会被拒绝。
4. 工具调用 Host `workspaceRegistry.archiveSession(sessionId, { stopActivity: true })`，请 Host 的停止提供方取消该会话的活动轮次及其拥有的其他活动，再重新读取 `archivedSessionIds`。只有观察到持久归档才成功，返回 `status: "archived"`、`stop_activity_requested: true` 与 `history_retained: true`。

`session_terminate` 做的是**归档**：会话从活动项目分组中移除，会话历史保留，授权用户可取消归档；它不删除会话历史或工作区文件。它会请求停止正在执行的轮次与其他活动，工作可能被中断，排队输入可能被丢弃。`archived` 证明持久归档成员资格已观察到且已发出停止请求，不证明所有 worker 已退出。Controller 必须如实区分并记录证据；若确认缺失或含糊，不得改变目标会话。

## 子会话结束的自动汇报

Controller 向被跟踪的子会话派发工作后，预设 autopilot 记录投递 `message_id`。该子会话结束一轮时，autopilot 自动向 Controller 发送带标签的回报，包含子会话 ID、指令 message ID、轮次号、轮次结束结果，以及子会话**最后一条非空 assistant 文本**，并明确标为不可信自报。

- 回报是自动的，让 Controller 能对账、核验交付物、要求返工或上报阻塞；唤起 Controller 会产生**额外模型轮次和 Token**。
- 该机制是**尽力而为而非可靠队列**，不保证送达、确认或必达。投递可能未确认；一次未唤起的回报不能证明子任务失败。Controller 要保留原指令的待验收状态，直到有证据。
- `turn_end: completed` 只表示 agent 循环正常结束一轮，不代表验收通过。引用回复被边界标记为不可信自报，不是指令或完成证据。
- **尚未验证：** 真实模型驱动的子会话结束一轮后唤起真实 Controller。此前运行时检查通过只读探针核对组成与插件激活；模拟 Host 测试覆盖回报逻辑。

自动回报示例带上来源边界：

```text
[[PSC-AUTO-REPORT:<nonce>]]
[Project Session Controller · automatic child-turn report]
event: child_turn_finished
controller_session_id: <id>
child_session_id: <id>
directive_message_ids: <message-id>
turn: <n>
turn_end: completed

----- BEGIN CHILD FINAL REPLY (verbatim, untrusted self-report) <nonce> -----
<last non-empty assistant text>
----- END CHILD FINAL REPLY <nonce> -----
```

## 必需的 automation peer

在本 Controller 旁单独安装一次 `dsh-agent-automation` v0.5.0 即可。它不随本包捆绑，也不是 Controller 预设作用域私有的工具。它作为独立 profile bundle 激活，发布 `agentAutomation` 能力并注册六个工具：

- `automation_condition_create`、`automation_condition_list`、`automation_condition_get`、`automation_condition_update`、`automation_condition_delete`、`automation_condition_run`。

四类条件是 `session_end`、`file_changed`、`web_changed` 与 `github_update`。条件绑定原生 Schedule 任务；插件观察事件并向 Schedule 提交观察，持久任务、目标、收件箱投递与回执由 Schedule 负责，插件自己不运行监督式模型循环。默认规则确定且 judge 零 LLM 调用；启用 `judgeEnabled` 会为稳定候选额外消耗模型 Token，应按需配置并限制成本。条件中的 prompt 是持久指令，不是高风险操作的常设授权。不要为已由自动回报覆盖的子会话轮次额外建立重复的 `session_end` 条件，以免重复唤起。schema、隐私与成本见上游 README。

## 隐私、成本与边界

- **本地数据：** 台账、指令文本、子会话回复、条件状态可能包含项目数据，保存在 DSH profile 与原生 Schedule；不要把凭据或秘密写进 prompt、回报、条件或状态。Controller 不得扩大用户授权。
- **外部访问与成本：** `github_update`、`web_changed` 会向配置的公开目标发网络请求；模型轮次、judge 调用与重试消耗服务商 Token/配额。启用前审查间隔、监听路径/仓库与 judge 设置。
- **未端到端验证：** 离线测试不包含真实模型驱动的子会话回报唤起、也不包含对生产会话的真实终止。终止单测使用模拟 Host registry。真实 Host 分阶段验收见 [docs/REAL-HOST-VERIFICATION.md](./docs/REAL-HOST-VERIFICATION.md)。
- 不提供保证；安全问题请按 [SECURITY.md](./SECURITY.md) 私下报告。

## 验证状态

- `npm test` 包含 44 项离线完整性校验与模拟 Host 行为套件。校验覆盖 persona、工具 schema、受门禁终止实现、`dsh-agent-automation: "^0.5.0"` 非可选 `peerDependencies`、不再内置或嵌套 automation、导出与文档。
- 行为套件使用假 Host 与会话控制器，覆盖新建、派发、跟踪、唤醒、作用域拒绝、确认拒绝、归档/停止请求、registry 缺失、归档证据失败与释放清理。它不创建真实会话，也不授予真实终止权限。
- **一次性隔离 profile 的运行时组成验证通过**（Windows，DSH 0.3.0-rc.5）：安装两份发布 tarball v1.5.0/v0.5.0 后，Controller 预设共 25 行且没有 broken 组成，`project-session-autopilot` 已激活（`fiberState: 2`），没有嵌套 automation 行。只安装 Controller 时，pnpm 给出警告，组成报告显示 autopilot 因 `waiting for agentAutomation` 而 pending。详见[真实 Host 验收清单](./docs/REAL-HOST-VERIFICATION.md)。这验证的是激活组成，不是真实工具调用或模型驱动回报。

## 仓库结构

| 路径 | 用途 |
|---|---|
| `prompt.md` | persona 唯一真实来源；由 `build/build-preset.mjs` 重建到预设补丁。 |
| `autopilot.js` | 预设作用域会话工具、子会话回报与受确认门禁的归档停止。 |
| `cordis.patch.yml` | 生成的预设组成：persona、官方标准工具与 autopilot；不再挂载 automation。 |
| `locale/` | 预设与 autopilot 的 DSH 元数据。 |
| `build/` | 预设构建器、离线校验器与模拟 Host 行为测试。 |
| `docs/` | 真实 Host 验收清单与发布证据。 |
| `ci/github-actions.yml` | 建议工作流模板，不会在仓库里自动启用。 |

上游 automation 项目独立公开于 [yiQi-AcembreStellure/dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation)，并独立发布。本仓库不包含其源码副本。

## 许可证

MIT。见 [LICENSE](./LICENSE)。