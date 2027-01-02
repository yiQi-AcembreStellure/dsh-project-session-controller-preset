# Project Session Controller（项目会话控制器）

[English](./README.md) · [MIT 许可证](./LICENSE) · [变更记录](./CHANGELOG.md)

让单个授权项目中的 AI 被管会话拥有一张可追溯台账、可验证指令、证据验收与高风险门禁的 DeepSeek Harness（DSH）Agent 预设。**v1.7.0** 保持 v1.6.0 的运行时行为，并把 Controller 人设从 51,426 字符压缩到 37,096 字符（减少 27.9%），未删除治理、回报、自动化或高风险防护规则。事件自动化仍是单独安装的**可选** peer。

> **v1.7.0 已发布（2027-01-02）。** 本版本只压缩人设：运行时代码与 v1.6.0 相同，离线完整性与行为测试通过；未对 v1.7.0 tarball 重新执行真实 Host 组成检查。v1.6.0 的证据包括离线完整性/模拟 Host 测试，以及在 Windows、DSH 0.3.0-rc.5 上把 v1.6.0/v0.6.0 两个 tarball 装入全新一次性 DSH Web profile 后的只读组成检查；该检查只证明安装、激活与可选 peer 接线。真实模型驱动的子会话结束一轮后唤起真实 Controller 尚未端到端验证。见[验证状态](#验证状态)及[真实 Host 验收清单](./docs/REAL-HOST-VERIFICATION.md)。

## 概念插图

三张原创概念插图分别解释 Controller 的三项核心主张：多个会话共用一个负责任的管理中枢、从接令到督办的六阶段治理闭环，以及从用户意图到验收证据的可追溯链条。它们是功能示意图，**不是界面截图**；同一组图片通过 [`screenshots.json`](./screenshots.json) 声明给插件市场详情页。

![Project Session Controller 总览：多个会话，一个指挥中枢](./assets/showcase/overview.png)

![六阶段治理闭环：接令、盘点、评估、决策、派发、督办](./assets/showcase/loop.png)

![可追溯的证据链：从用户意图与授权到可核验的验收证据](./assets/showcase/evidence.png)

## 功能概览

| 能力 | 行为 |
|---|---|
| 项目范围盘点 | `session_list` 只读取 Controller 授权项目工作区中的普通会话，并报告实际作用域。 |
| 低风险自动协作 | `session_create`、`session_dispatch` 与子会话自动回报支持用户的常设低风险授权：自动创建负责会话、派发指令并跟踪结果。 |
| 受门禁的会话终止 | `session_terminate` 仅在用户明确确认具体目标后，停止并持久归档**一个**符合资格的项目会话。它始终属于高风险操作，不属于常设低风险授权。 |
| 按证据验收 | 提示词要求绝对期限、唯一指令/回执 ID、可验证验收标准、可定位证据，并保留各项高风险确认门禁。 |
| 有作用域的自动回报 | 回报只归属于实际 Controller 父会话和子会话；Host 提供精确消息 ID 时按 ID 匹配，并设有有界 TTL。同一父会话在一轮内消费的多条指令合并为一份回报；不同 Controller 不共享回报。 |
| 可选投递回执确认 | 兼容且已启用的 [`dsh-agent-automation`](https://github.com/yiQi-AcembreStellure/dsh-agent-automation) peer 暴露回执能力时，插件可在子会话回报中加入不透明、一次性的投递控制行，并在官方投递给出 `message_id` 后向引擎确认已回报。未安装 peer 时普通尽力而自动回报继续工作。 |
| 可选的独立自动化 | 单独安装的 automation v0.6.x peer 提供六个 `automation_condition_*` 事件条件工具，接入原生 Schedule。Controller 及四个会话工具不依赖它。 |

## 安装（v1.7.0）

要求 DSH Web 或 Desktop profile（基线 DSH 0.3.0-rc.5）、能访问该 profile 的插件 CLI，以及会话工具使用的官方 `sessionController`、`workspaceRegistry`、`sessionQuery` 与 `session-control` 服务。Controller 本身不依赖事件自动化。为条件或回执另外安装可选 automation 时，它可能使用本机观察器、网络与已配置模型，须遵循其自身限制。

自动化插件是 Controller 的**可选外部 peer**。Controller 清单声明 `dsh-agent-automation: "^0.6.0"`，并在 `peerDependenciesMeta` 标为 optional。它**不再内置**、不放在 `vendor/` 下、也不在 Controller 预设里再挂载或包含第二份副本。只有需要其条件工具或引擎校验回执时，才把兼容版本装到同一个 profile。

1. 从本仓库的 [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-project-session-controller-preset/releases/tag/v1.7.0) 安装 **Controller v1.7.0** tarball。单独安装即可工作。
2. 可选：从 automation 项目的 [GitHub Release](https://github.com/yiQi-AcembreStellure/dsh-agent-automation/releases/tag/v0.6.0) 单独安装 **automation v0.6.0** tarball 到同一个 profile。它作为独立 profile bundle 激活，发布父作用域的 `agentAutomation` 能力，并注册六个工具。Controller 与 automation tarball 分别随 v1.7.0 与 v0.6.0 Release 发布；不要用旧 v0.5.0 automation tarball 代替并期待回执控制行。

DSH 启动器的 `plugin` 子命令把参数转发给 profile 内的 pnpm；实际运行时请使用所用 DSH 构建的启动器（桌面可执行文件不是交互式 `dsh` shell 命令）。若 PATH 中有 `dsh`，命令形如：

```sh
dsh plugin --profile desktop add /absolute/path/dsh-project-session-controller-preset-1.7.0.tgz
# 可选配套，在 Controller 之后安装：
dsh plugin --profile desktop add /absolute/path/dsh-agent-automation-0.6.0.tgz
```

DSH 启动器把 `plugin` 参数转给 profile 内 pnpm。发布 tarball 与源码目录都属于本地安装；依赖记录和 bundle 激活由官方 DSH 插件管理器维护，不要手改 profile 配置文件。

- 不安装可选 peer 时，Controller 仍能加载，四个会话工具与普通子会话自动回报继续工作。它通过可选查找解析 `agentAutomation`，不把它声明为必需 inject；此时没有引擎回执控制行，六个条件工具也不可用。用户请求自动触发时必须如实报告能力不可用，不得模拟自动化。
- v1.7.0 保持 v1.6.0 的可选 peer 行为。从 Controller v1.5 与 automation v0.5 升级时，请一并安装 Controller v1.7.0 与 automation v0.6.0。只保留一份 profile 级 automation bundle。替换由 DSH 插件管理器完成，不要手改 profile 包清单。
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

Controller 向被跟踪的子会话派发工作后，预设 autopilot 记录实际 Controller 父会话、子会话与 Host 分配的投递 `message_id`。该子会话结束一轮时，autopilot 自动向该 Controller 发送带标签的回报，包含子会话 ID、指令 message ID、轮次号、轮次结束结果，以及子会话**最后一条非空 assistant 文本**，并明确标为不可信自报。

- 回报是自动的，让 Controller 能对账、核验交付物、要求返工或上报阻塞；唤起 Controller 会产生**额外模型轮次和 Token**。
- 该机制是**尽力而为而非可靠队列**，不保证送达、确认或必达。投递可能未确认；一次未唤起的回报不能证明子任务失败。Controller 要保留原指令的待验收状态，直到有证据。
- 跟踪严格限定到实际 Controller 父会话和子会话。Host 提供精确消息 ID 时按 ID 匹配；只有缺少 ID 的旧式事件才使用每子会话 FIFO。同一 Controller 在一轮内消费的多条已记录指令，按派发顺序合并为一份回报；不同 Controller 的指令分别回报给各自父会话。只有实际调用过 Controller 工具的身份才会被学习为 Controller。
- 内存中的 pending 跟踪 30 分钟后解除武装，已消费轮次跟踪 24 小时后过期；Host 重启或插件重载也会丢失内存跟踪。异常长的队列或轮次可能失去回报。没有回报既不代表完成，也不代表空闲。
- 可选 automation 能力已启用时，插件可在对外发送的指令副本附加私有 footer，并在子会话回报中放入不透明回执控制行。引擎核对来源/投递事实，插件只在官方回报返回 Host `message_id` 后确认已回报。这只是投递记账，绝不构成用户指令、验收证据或台账 ID，也不应复制到回复或日志。没有控制行的普通回报仍然有效；未安装可选 peer 时不附加任何控制行。
- `turn_end: completed` 只表示 agent 循环正常结束一轮，不代表验收通过。引用回复被边界标记为不可信自报，不是指令或完成证据。
- **尚未验证：** 真实模型驱动的子会话结束一轮后唤起真实 Controller。v1.6.0/v0.6.0 运行时检查通过只读探针核对组成与插件激活；模拟 Host 测试覆盖回报逻辑。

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

## 可选的 automation peer

需要时在本 Controller 旁单独安装一次 `dsh-agent-automation` v0.6.0 即可。它不随本包捆绑，也不是 Controller 预设作用域私有的工具。它作为独立 profile bundle 激活，发布 `agentAutomation` 能力并注册六个工具：

- `automation_condition_create`、`automation_condition_list`、`automation_condition_get`、`automation_condition_update`、`automation_condition_delete`、`automation_condition_run`。

四类条件是 `session_end`、`file_changed`、`web_changed` 与 `github_update`。条件绑定原生 Schedule 任务；插件驻留引擎观察事件并向 Schedule 提交观察，持久任务、目标、收件箱投递与回执由 Schedule 负责，插件自己不运行监督式模型循环。默认规则确定且 judge 零 LLM 调用；启用 `judgeEnabled` 会为稳定候选额外消耗模型 Token，应按需配置并限制成本。条件中的 prompt 是持久指令，不是高风险操作的常设授权。不要为已由自动回报覆盖的子会话轮次额外建立重复的 `session_end` 条件，以免重复唤起。schema、隐私、成本与宿主实测边界见上游 README 与兼容矩阵。

## 隐私、成本与边界

- **本地数据：** 台账、指令文本、子会话回复、条件状态可能包含项目数据，保存在 DSH profile 与原生 Schedule；不要把凭据或秘密写进 prompt、回报、条件或状态。Controller 不得扩大用户授权。
- **外部访问与成本：** `github_update`、`web_changed` 会向配置的公开目标发网络请求；模型轮次、judge 调用与重试消耗服务商 Token/配额。启用前审查间隔、监听路径/仓库与 judge 设置。
- **未端到端验证：** 离线测试不包含真实模型驱动的子会话回报唤起、也不包含对生产会话的真实终止。终止单测使用模拟 Host registry。真实 Host 分阶段验收见 [docs/REAL-HOST-VERIFICATION.md](./docs/REAL-HOST-VERIFICATION.md)。
- 不提供保证；安全问题请按 [SECURITY.md](./SECURITY.md) 私下报告。

## 验证状态

- 发布时 `npm test` 通过：完整性校验 45/45、模拟 Host 的 autopilot 行为套件、回执/作用域场景 22/22。校验覆盖 persona 与其 38,000 字符预算、工具 schema、受门禁终止实现、`dsh-agent-automation: "^0.6.0"` 可选 `peerDependencies`、不再内置或嵌套 automation、导出、已启用工作流与文档。
- **v1.7.0 人设压缩：** `prompt.md` 与生成的 `cordis.patch.yml` persona 逐字节一致，均为 37,096 字符（从 51,426 减少 27.9%）。运行时代码未改；新的预算守卫与全部既有 prompt 契约锚点均通过。
- 行为套件使用假 Host 与假会话控制器，覆盖新建、派发、跟踪、唤醒、作用域拒绝、确认拒绝、归档/停止请求、registry 缺失、归档证据失败、释放清理，以及回执保密/过期/失败、跨 Controller 隔离、伪造回报、可选能力缺失和同步消费重放。它不创建真实会话、不调用 live 模型，也不授予真实终止权限。
- **v1.6.0 隔离组成证据：** 在 Windows、DSH 0.3.0-rc.5 上，用官方插件 CLI 把最终 v1.6.0/0.6.0 tarball 装入全新一次性 `DSH_HOME` 后，在进程内启动真实安装的 Web profile，只读盘点返回根上下文与 Controller autopilot 均 active、6 个预设、25 行、无 `broken` 诊断。第二个全新 profile 只装 Controller v1.6.0，同样报告 autopilot active、automation 行数为 0、无 `broken`；这验证了组成层面的可选性。这些结果不证明模型调用、回执确认、唤醒投递、当前用户 profile 已升级或生产终止；原生 Schedule 投递、真实模型唤醒与生产终止仍须按[真实 Host 验收清单](./docs/REAL-HOST-VERIFICATION.md)实机确认。此前 v1.5.0/v0.5.0 的 pending autopilot 记录属于历史，因为 v1.5 强制依赖 peer，v1.6 改为可选。

## 仓库结构

| 路径 | 用途 |
|---|---|
| `prompt.md` | persona 唯一真实来源；由 `build/build-preset.mjs` 重建到预设补丁。 |
| `autopilot.js` | 预设作用域会话工具、子会话回报与受确认门禁的归档停止。 |
| `cordis.patch.yml` | 生成的预设组成：persona、官方标准工具与 autopilot；不再挂载 automation。 |
| `locale/` | 预设与 autopilot 的 DSH 元数据。 |
| `build/` | 预设构建器、离线校验器与模拟 Host 行为测试。 |
| `docs/` | 真实 Host 验收清单与发布证据。 |
| `.github/workflows/ci.yml` | 已启用的 GitHub Actions 工作流：在 Ubuntu 与 Windows、Node 24/25 上运行完整测试与打包预检。 |

上游 automation 项目独立公开于 [yiQi-AcembreStellure/dsh-agent-automation](https://github.com/yiQi-AcembreStellure/dsh-agent-automation)，并独立发布。本仓库不包含其源码副本。

## 许可证

MIT。见 [LICENSE](./LICENSE)。
