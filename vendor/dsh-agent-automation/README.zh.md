# 事件驱动的 DSH 自动条件 · dsh-agent-automation

版本 **0.4.0**。插件监听真实事件，把事件作为「观察数据」提交给 DeepSeek Harness 的原生 **Schedule**；Schedule 按任务的指令和目标会话唤醒 Agent，并保存投递回执。插件不再创建 `taskId` 轮询任务，也不提供 `automation_monitor` / `automation_report` 等旧工具。

[English](./README.md) · [MIT 许可证](./LICENSE) · [变更记录](./CHANGELOG.md)

> 首次公开发布。v0.3.0 是内部预览版本号；v0.4.0 将包名改为公开的 `dsh-agent-automation`，并支持嵌入 Agent 预设后以预设作用域注册工具。

> **不要同时启用两条接入路径。** 可以独立安装本插件，也可以使用已捆绑它的 Project Session Controller 预设；同一 profile 中两者同时启用会共享状态文件和工具名，可能造成重复注册或竞态。

## 安装与启用

### GitHub Release 预构建包（推荐）

需要可用的 `dsh` CLI。将 `desktop` 换成你的 profile 名；固定版本安装：

```sh
dsh plugin --profile desktop add https://github.com/yiQi-AcembreStellure/dsh-agent-automation/releases/download/v0.4.0/dsh-agent-automation-0.4.0.tgz
```

也可以下载 `.tgz` 并解压，在 DSH 的 **Plugins > Add plugin** 中选择解压后的包目录。是否立即生效取决于当前 DSH 的插件重载能力；如未生效，请重启 DSH。

独立安装会在 profile 中全局注册六个 `automation_condition_*` 工具和事件监听。启用后让 Agent 创建条件即可；删除插件则停止其监听与轮询，不会自动删除已创建的原生 Schedule 任务。

### 随 Controller 预设启用

`dsh-project-session-controller-preset` 自 v1.4.0 起内置本插件的同源副本。使用该预设时不需要再单独安装 `dsh-agent-automation`；六个工具只在 Controller 预设作用域内可见，不会成为全局工具。预设对子会话的自动汇报与这里的事件条件触发是两条独立链路。

### 源码验证

```sh
git clone https://github.com/yiQi-AcembreStellure/dsh-agent-automation.git
cd dsh-agent-automation
npm test
```

## 工作链路

```text
会话事件 ─┐
文件变化 ─┼─→ 条件插件（判断条件/去重/保留待投递事件）
网页变化 ─┤          │ schedule.submit(scheduleId, { text: 事件摘要 })
GitHub 动态 ┘        ▼
                  原生 Schedule ──→ 原生任务 prompt + 事件投递到 current / new_once / new 目标会话
```

- **原生任务负责**：保存标题和指令、目标会话、`active/paused/ended` 状态、调度时间、投递与回执。
- **插件负责**：观察、基线、规则过滤、游标、待投递队列和重试。默认只做确定性判断，**不调用任何 LLM**；条件可以单独开启可选的 LLM 判断，只对已经通过规则、去重和防抖的候选作决定。它不伪造 Schedule 的执行状态。
- **投递成功 ≠ 模型已处理完成**：`schedule.submit` 返回或工具报告 `submitted: true`，仅说明原生 Schedule 已把事件写入目标的会话收件箱。模型是否回复、是否成功，要看对应会话和原生任务的状态。

删除条件时，若该条件创建了**托管原生任务**，且没有其他条件引用它，插件会同时删除该原生任务。绑定已有 `scheduleId` 的条件只删除插件侧条件，不会删除用户的任务。删除最后一个引用条件时，共享的托管任务才会清理。

## 六种工具

| 工具 | 作用 |
| --- | --- |
| `automation_condition_create` | 新建事件条件；可新建托管原生任务，或用 `scheduleId` 绑定已有任务。 |
| `automation_condition_list` | 列出条件、原生任务实时状态、观察情况、待投递事件、最近错误。可按 `scheduleId`、`kind`、`enabled` 过滤。 |
| `automation_condition_get` | 查看一个条件的参数、游标、待投递事件和原生任务详情。 |
| `automation_condition_update` | 修改参数、启停条件；重新启用或修改轮询条件会重建观察基线。 |
| `automation_condition_delete` | 删除条件；仅在托管且无其他引用时联动删除原生任务。 |
| `automation_condition_run` | **手动测试**：立即通过 `schedule.submit` 投递一条测试观察，不修改轮询基线、不消耗真实待投递事件。 |

## 四种事件

### `session_end`：一轮会话结束后

监听 `session/event` 原生事件；当 `turn/end` 的 `reason.kind` 命中 `outcomes` 时，把结束原因与助手最后一条非空文本（最多 4000 字）提交给 Schedule。

```jsonc
{
  "name": "主任务完成后复查",
  "kind": "session_end",
  "prompt": "检查上一轮交付物并列出遗漏，不要再派发同一条指令。",
  "outcomes": ["completed"],
  "target": "current"
}
```

- `outcomes` 可选 `completed / aborted / blocked / error / max-tokens / interrupted`；省略表示所有结束原因。
- `target: "current"` 或省略 `target` 时，默认监控并投递到当前会话；也可用 `sessionId` 指定另一个已经存在的会话。
- `session_end` 使用当前或指定的已有会话；不要用 `new_once/new` 来观察发起创建的这个会话。
- 由本条件投递后启动的 Schedule 回合，其用户消息带条件标记，插件识别为投递回执，**不会再次自触发**。其他普通用户回合仍可继续触发。

### `file_changed`：本地文件变化

```jsonc
{ "name": "配置被改后验证", "kind": "file_changed", "path": "C:/work/app/config.json", "debounceSeconds": 3, "prompt": "读取配置，运行对应验证并报告。" }
```

首次扫描只建立 `size / mtimeMs / ctimeMs` 基线，之后检测到变化会等待防抖时间再投递；基线前已有内容不会补报。路径可为绝对路径或 `~/...`。

### `web_changed`：HTTP 页面内容变化

```jsonc
{ "name": "页面更新提醒", "kind": "web_changed", "url": "https://example.com/article", "intervalSeconds": 300, "prompt": "对比我关心的部分并概括变化。" }
```

首次请求只建基线和 ETag，`304 Not Modified` 不投递。非 304 响应按正文字节 SHA-256 比较，只有实际变化才提交；投递只附带网页标题、URL 和检测时间，**不自动抓取完整正文**，执行提示词的 Agent 可按指令自己读取。默认每 300 秒、最少 30 秒。网页需认证或强依赖 JS 渲染时，检测结果可能不符合预期。

### `github_update`：公开 GitHub 仓库动态

```jsonc
{ "name": "上游发布与推送", "kind": "github_update", "repo": "owner/repository", "events": ["push", "release"], "branch": "main", "intervalSeconds": 120, "prompt": "查看新动态，判断是否影响当前工作。" }
```

使用 GitHub REST `/repos/{owner}/{repo}/events?per_page=100`，首次只建基线，后续按事件类型、push 分支和事件去重筛选，再逐条交给 Schedule。默认只关注 `push` 与 `release`；`all` 表示该接口返回的全部类型。默认 120 秒、最少 30 秒。该接口是公开动态的近期事件流，不是 webhook，有延迟、分页/保留期和限流；私有仓库未支持。可用 `tokenEnv` 指定读取令牌的环境变量名（默认 `GITHUB_TOKEN`）；保存的是变量名，不是令牌。GitHub 返回的文本作为不可信数据投递给 Agent。

## 基本用法

直接让 Agent「创建一个自动条件」即可，它会调用上面的工具。例如：

> 本会话每轮完成后，把最后结果交给当前会话里的复查任务：检查有没有遗漏，但不要重复派发同一条指令。

> 当 `https://example.com/changelog` 内容变化时，用新会话查看变化并总结我关心的升级风险。先只创建，不要立即触发。

也可以绑定一个已有的原生 Schedule 任务：传 `scheduleId` 时不要再传 `prompt/title/target`，事件会进入该任务配置的目标会话，并使用该任务已保存的指令。

**目标含义**：`current`（默认，当前会话）；`new_once`（第一次投递时创建一个新会话，后续投递沿用）；`new`（每次投递新建会话）。触发后选择新会话可避免干扰当前对话，但消耗新会话的间隔限制仍由原生 Schedule 决定，事件可能等待重试，不能保证即时。

## 两档判断：默认零调用，可选 LLM 介入

### 默认：确定性规则，0 次 LLM 调用

不传 `judgeEnabled`（或设为 `false`）时，`session_end / file_changed / web_changed / github_update` 全部按规则工作：会话结束原因、文件指纹防抖、网页内容哈希、GitHub 事件筛选与去重。插件只调用原生 Schedule 投递，不调用模型；事件进入队列不等于一次 LLM 调用。主任务收到事件后是否启动模型，由原生 Schedule 决定，和这里的判断调用分开计算。

### 可选：只在稳定候选上调用轻量 LLM 判断

给某个条件的创建或更新参数加上以下字段（其余字段不变）：

| 字段 | 说明 |
| --- | --- |
| `judgeEnabled` | 布尔值。仅 `true` 开启；省略或 `false` 关闭。 |
| `judgeProvider` | DSH 已配置的 LLM Provider 路由，不是 API Key。 |
| `judgeModel` | 该路由下的模型 ID。 |
| `judgePrompt` | 可信的通知标准。例如「只有正式版本发布才通知，预发布、撤回和无关提交不通知」。 |
| `judgeMaxTokens` | 可选，单次判断回复上限，默认 `160`，范围 `32–2048`。 |

开启时必填 `judgeProvider / judgeModel / judgePrompt`；缺少任意一项或没有可用的原生 LLM 服务会直接拒绝创建/更新，不会悄悄退回规则判断。更新时只改其中一个 judge 字段会保留其余 judge 配置；`judgeEnabled:false` 会删除该条件的 judge 配置。

```jsonc
{
  "name": "只在正式发布时提醒",
  "kind": "github_update",
  "repo": "owner/repository",
  "events": ["release"],
  "judgeEnabled": true,
  "judgeProvider": "你已配置的 Provider 路由",
  "judgeModel": "你已配置的模型 ID",
  "judgePrompt": "只有正式版本发布才通知；预发布、撤回和无关提交一律不通知。",
  "prompt": "查看新发布，总结升级风险。"
}
```

**调用发生在哪一步**：

- 规则先决定「是否有值得看的新事件」。`web_changed` 需实际正文变化且防抖到期，`file_changed` 需防抖到期，GitHub 事件需通过事件类型/分支/去重筛选，`session_end` 需命中结束原因且不是插件投递回执。
- 同一稳定候选只判断一次。例如网页内容哈希没变，不会因为下一次轮询或进程重启再花一次调用。判断结果随条件状态保存；`notify:false` 清掉候选且不投递，只有 `notify:true` 才进入原生 Schedule 的 `submit`。
- 一旦接受，只要后续 `submit` 重试还是同一个已接受候选，就**不重复判断**；投递成功或最终失败都不再把已消耗的 token 花在同一个决定上。

**judge 能看到什么**：事件摘要 + 候选证据摘录。`web_changed` 用去除标签/脚本/样式后的正文前 6000 字符（这是启发式提取，不保证等于浏览器渲染文本，登录页/脚本渲染页可能不适合交给 judge）；`file_changed` 最多读取前 8192 字节，二进制或不可读文件只给占位说明；GitHub 给事件类型、仓库、标题/正文摘要等现有片段；`session_end` 给结束原因和助手最终文本片段。judge 不会自行继续抓网页或读更深的文件。事件正文被明确标为不可信数据，`judgePrompt` 才是你的可信标准；回复必须是带布尔 `notify` 和简短 `reason` 的 JSON。

**失败与开销**：

- 每次判断最多 3 次尝试。网络异常、超时（20 秒）、非正常结束、非法 JSON 都算失败；前两次按 10 秒、20 秒退避后重试，第三次失败就抑制该候选，**不会把例外事件默认投递**。该候选不再重复调用；之后真正的新变化/新事件仍可重新判断。
- 判断请求和原始回复按行追加到独立审计文件，默认与状态文件同目录的 `judge-audit.jsonl`，含 `request / response / error`，便于核对调用次数和判断依据。审计会保存 prompt 和摘录正文，可能敏感；没有自动轮转或清理，关闭 judge 后不再追加。
- 只有 judge 模式会在稳定候选上消耗模型 token；默认模式不产生这部分调用。即使 judge 返回 `notify:false`，主任务的 Agent 可能仍会因其他原生 Schedule 任务运行，这与本插件的判断调用是两笔独立开销。

## 时限、状态和排查

- 插件随 DSH 启动，停止/卸载时释放监听和定时器；DSH 没运行期间不会观察文件、网页或 GitHub，也不会凭插件发起检查。
- `session_end` 只处理插件运行后收到的会话事件，不追溯历史消息。
- `file_changed / web_changed / github_update` 是**宿主内的轮询观察**：文件每秒检查指纹，网页/GitHub 按各自间隔网络轮询，不是实时推送。网络失败保留待投递事件并逐步退避；基线前已有内容不会补报。
- 原生 `submit` 忙碌或临时失败时，事件留在条件队列中退避重试；若投递已经让 Agent 收到消息，但后续状态写入失败等极端情形，仍可能重复投递，提示词应设计为可重复执行、先核对事实。
- 条件状态默认保存在 `~/.dsh/automation-conditions/state.json`（或 `DSH_HOME/automation-conditions/state.json`）；包含观察游标、待投递事件摘要和原生 `scheduleId`，不保存 GitHub 令牌。浏览器磁盘位置随环境而定，可用 `automation_condition_get` 查看原生状态与 `lastError`。
- `automation_condition_run` 是实际投递给目标会话的测试，可能启动模型回合；不要拿来对正在工作的会话做无意义测试。它不会消耗轮询基线或真实待投递事件，不经过 judge，但生成的原生回执会保留。
- 旧版 0.1.x 的 `automation_create/monitor/report/run/pause` 已移除，旧自定义任务/监控状态不再读取；v0.2 不自动迁移旧脱钩任务。

## 开发检查

在插件目录运行 `npm test`；发布前再运行 `npm pack --dry-run` 检查包内容。测试用可控的原生 Schedule 替身验证真实插件入口注册、参数校验、托管/共享引用、原始 `session/event` 形状、防自触发、重试、防抖、ETag 和 GitHub 去重。judge 测试用假模型流验证默认零调用、稳定候选才调用、拒绝不投递、接受后投递重试不重判、异常三次抑制、重启恢复配置和独立审计；不访问真实会话、外部网络或真实模型。

## 许可与安全

本项目采用 [MIT 许可证](./LICENSE)。贡献前请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)；漏洞请按照 [SECURITY.md](./SECURITY.md) 私下报告，避免在公开 issue 中粘贴令牌、会话正文或个人路径。
