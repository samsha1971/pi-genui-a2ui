# pi-genui-a2ui

在 Pi Web 的对话中显示 A2UI 1.0 交互卡片的独立 pi 扩展，不修改 Pi Web 源码。卡片使用 Google A2UI 官方 `@a2ui/web_core` 和 `@a2ui/react` 0.17.0；这是一个受限子集，**不是完整 A2UI 实现**。

## 安装和试用

要求 Node.js 22.19 或更高版本，以及支持 Web Card 的 Pi Web；开发时对照的本地版本为 0.22.0。

在本项目目录执行：

```powershell
npm install
npm run build
```

在 Pi Web 的 **Settings → Plugins → Add plugin** 中，直接在插件来源输入框填写本项目的绝对路径（不需要选择 local folder 选项），例如：

```text
C:\projects\pi-web-ui\pi-genui-a2ui
```

路径需要存在于运行 Pi Web 的机器上；如果项目放在其他位置，可在项目目录中运行 PowerShell 的 `Get-Location` 查看实际路径。选择 global 或 project 后安装。

安装后新建会话，或在原会话执行 `/reload`，然后输入 `/a2ui-demo`。命令会在对话中发起请求，由模型调用 `a2ui_demo` 工具；组件演示作为工具卡片显示在对话消息流中，而不是右侧面板。“布局与文本”“图片与媒体”“输入与提交”标签包含全部 18 个基础组件，“数据与图表”“扩展组件”标签包含全部扩展组件。音频是无声片段，视频只有一帧；表单可编辑并提交关闭。也可以直接告诉模型：“用交互卡片询问我项目名称和开发语言”。选择启用了扩展工具的会话；Chat only、某些侧边会话或未信任的项目不会加载卡片。

卡片自动跟随 Pi Web 的颜色主题。点交互卡片右上角的 `×` 可取消，按钮提示跟随界面语言。样式和内置图标字体随卡片离线打包，不依赖外部网络。

`a2ui_show` 和 `a2ui_render` 是提供给模型的工具。模型需要支持工具调用，并且不保证每次都会选择这些工具。`a2ui_show` 等待用户提交 action（可选 `timeoutMs` 等待上限），`a2ui_render` 显示信息卡片并立即返回；后者不接受输入或提交按钮，但允许用于打开 `Modal` 的触发按钮。信息卡片完成后，在 Pi Web 中点击工具调用行可展开卡片。两者都接受 A2UI 1.0 JSON 消息，不是 DSH 的 Express 语法。

`a2ui_show` 和 `a2ui_render` 的工具说明分别提供滑块和展示卡片示例及常用组件提示，供模型直接使用，无需为普通卡片请求搜索安装文件；实际耗时仍取决于模型及其工具调用行为。模板、`@checks` 校验、显示函数、弹窗、媒体和日期边界等高级语法放在随扩展提供的 `a2ui-cards` skill（`skills/a2ui-cards/SKILL.md`）中，仅在需要时读取；会话没有 `read` 或 `bash` 工具时 pi 不会列出 skill。

## 看不到卡片时

Pi Web 默认把已完成的工具调用折叠，长回合结束后还会收进“处理详情”，扩展无法让卡片默认展开。请展开工具调用行查看卡片；如已收进“处理详情”，先展开处理详情。

卡片工具设为 `model-only`，不能在 `codemode` 脚本里调用（脚本内的调用不会在页面上画出卡片）。

## 对话文字与宽松输入

模型不必手写完整的 A2UI JSON：

- `a2ui_render` 的 `text` 参数接受 Markdown（标题、列表、表格、代码块），直接生成卡片。
- `a2ui_show` 的 `text` 参数接受一个问题加 Markdown 列表，生成选择题（`- [ ]` 表示多选）；没有列表时生成文本框。

写得不规范的 `messages` 会在校验前自动翻译，例如：JSON 字符串、代码围栏、尾随或全角逗号、未转义引号、缺失括号；`{items}`、`{spec}`、`{arguments}` 等外层包装；缺少 `createSurface`、`version` 或 `root`；旧版 A2UI 写法（`{"path":...}`、`surfaceUpdate`、`literalString`）；`type`、`input`、`select` 等别名；直接嵌套的子组件和文字；缺少提交按钮或输入初始值。无法修复的 JSON 会报错让模型重发，不会把源码显示给用户。`a2ui_show` 的 `text` 中只有明显用于回答问题的列表才会变成选项。外部媒体地址显示为说明文字。

翻译后仍由校验器检查。显式指定不同 `surfaceId` 的消息不会合并；A2UI 1.0 提交上下文中的 `{"path":"…"}` 是字面对象，绑定请写 `{"@path":"…"}`。展示卡片中的提交按钮会降级为静态内容并报告诊断；密码输入等限制不会因翻译放宽。扩展只处理工具调用：Pi Web 没有正文渲染扩展点，模型写在回复正文里的内容不会自动变成卡片。

## 扩展组件

`messages` 中可直接写 `{type, ...}` 节点（参考 dsh-genui），由本扩展的 `Block` 组件显示：

- **数据**：`table`（点表头排序、过滤、合计）、`chart`（柱状、折线、环形）、`stat`、`hero`、`progress`、`keyvalue`、`json`
- **过程与说明**：`steps`、`timeline`、`callout`、`badge`、`list`、`code`、`diff`、`file-tree`、`popover`、`breadcrumb`
- **布局与图示**：`accordion`、`carousel`、`compare`、`image-group`、`blocks`、`arrow`、`avatar`、`spacer`、`svg`（以图片方式加载，不执行脚本）
- **其他**：`quiz`（仅卡片内判题，不回传模型）、`entity-card`、`x-post`、`linkedin-post`、`link`（不可点击）、`copy`（可选中，无复制按钮）

`grid` 和布局、表单类名称映射到 A2UI 基础组件。`mermaid`、`echart`、`plot`、`diagram`、`schedule`、`gantt`、`scene3d`、`map`、`visual`、`qrcode` 目前只显示源码。这些是简化实现，不支持 dsh-genui 的全部字段；被忽略的字段会写入诊断。

## 预检与诊断

- `a2ui_validate` 检查 `text` 或 `messages`（`interactive: true` 表示按 `a2ui_show` 检查），返回 `valid`、`valid_with_changes` 或 `invalid` 及原因，不向用户显示任何内容。
- `a2ui_render` 和 `a2ui_show` 的结果会附带诊断：修复了 JSON、截断了内容、忽略了字段或只能显示源码；重复诊断会合并计数，条数过多时报告省略了多少类。
- `a2ui_show` 未提供 `text` 或 `messages` 时，会用 `fallbackText` 生成自由回答问题卡。
- 展示卡中某个组件校验失败时只替换该组件；超限内容会截断文字、合并相邻文字，并把过大的内联媒体（含 Block 图片以及绑定在 `dataModel` 或 `updateDataModel` 中的媒体）降级为说明文字，全部记录在诊断中。

## 支持范围

- 一次工具调用创建一个 surface；1–8 条 `version: "1.0"` 消息，支持 `createSurface`、`updateComponents`、`updateDataModel`。`createSurface` 可直接包含 `components` 和 `dataModel`，也可通过后续消息提供。
- catalog 固定为 `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`。
- 组件 ID 使用不含连字符的标识符，例如 `submitLabel`。
- `a2ui_show` 的按钮必须使用 `action.event`，并在 `context` 中显式声明需要交给模型的输入值；不需要传递数据时可省略 `context`。首次提交后卡片变为只读；取消后可在聊天中回答。可传入 `timeoutMs`（1000–3600000 毫秒）设置等待上限；超时后卡片变为只读，工具结果状态为 `timedOut`，模型可在聊天中继续询问。
- `Icon` 支持内置名称、绑定名称和自定义 SVG 路径（包括绑定路径）；图像和音视频只支持指定格式的内联 base64 data URI，单个字符串最多 8000 字符，不支持外部 URL。媒体地址和视频封面可绑定不与输入路径重叠的绝对数据路径。`Slider` 使用数字及固定数值范围：`max` 必填、`min` 默认为 0，不支持 `minValue`/`maxValue`；`steps` 表示区间的分段数，例如 0–100 取整数可设置 `steps: 100`。`DateTimeInput` 使用本地日期/时间字符串，边界可为固定值或绝对数据路径；绑定其他输入时须在每个按钮 context 中直接包含该输入。
- 文本支持基础 Markdown 格式；链接和嵌入图片仅显示文本。支持 `formatString`、`formatNumber`、`formatCurrency`、`formatDate`、`pluralize` 用于显示；`formatString` 插值支持绝对路径、相对路径及安全的嵌套函数。action context 和 `userMessage` 也支持安全函数表达式；此时 context 必须恰好直接绑定每个输入一次，输入绑定之间不得重叠，服务端会重新计算表达式。`userMessage` 也可为字符串或直接绑定到 context 中恰好出现一次的路径；绑定必须指向输入本身或不与输入重叠的只读数据。
- 组件可使用 `@accessibility` 设置无障碍属性；具体属性效果取决于官方渲染器及组件。
- 布尔表达式支持 `and`、`or`、`not` 及 `required`、`regex`、`length`、`numeric`、`email` 校验函数；输入组件和提交按钮支持受限 `@checks` 校验及逻辑组合。暂不支持 `openUrl`、自定义 catalog、`sendDataModel` 或密码输入。Pi Web 的沙箱禁止外部弹窗和外部资源网络访问。
- 消息和 action 分别最多 48 KiB，最多 96 个组件；Pi Web 自身对卡片消息另有 64 KiB 限制。默认不超时：未设置 `timeoutMs` 时会一直等待，可通过 Pi Web 的 Stop 结束。

### A2UI 1.0 支持清单

✅ 表示支持或受限支持，❌ 表示不支持。✅ **不代表完整实现**，具体限制见表格及下文。

#### 基础组件（18/18 受限支持）

| 状态 | 组件 | 主要限制 |
| --- | --- | --- |
| ✅ | `Row` | 支持固定子组件及受限模板 |
| ✅ | `Column` | 支持固定子组件及受限模板 |
| ✅ | `List` | 支持固定子组件及受限模板 |
| ✅ | `Divider` | 支持展示或交互卡片 |
| ✅ | `Card` | 支持展示或交互卡片 |
| ✅ | `Tabs` | 支持展示或交互卡片 |
| ✅ | `Modal` | 仅在卡片内弹出，触发按钮不提交 action |
| ✅ | `Text` | `variant` 仅支持 `body`、`caption`；Markdown 链接和嵌入图片仅显示文本 |
| ✅ | `Image` | 仅支持 PNG、JPEG、GIF、WebP 内联 base64 data URI |
| ✅ | `Icon` | 支持内置名称、绑定名称和自定义 SVG 路径 |
| ✅ | `AudioPlayer` | 仅支持内联 base64 data URI |
| ✅ | `Video` | 仅支持内联 base64 data URI |
| ✅ | `TextField` | 仅限交互卡片，值绑定绝对路径；不支持密码输入 |
| ✅ | `CheckBox` | 仅限交互卡片，值绑定绝对路径 |
| ✅ | `ChoicePicker` | 仅限交互卡片，值绑定绝对路径；支持 `filterable` |
| ✅ | `Slider` | 仅限交互卡片，值绑定绝对路径；范围为固定数值 |
| ✅ | `DateTimeInput` | 仅限交互卡片，值绑定绝对路径；支持受限的动态边界 |
| ✅ | `Button` | 使用 `action.event`；`a2ui_render` 中仅限 `Modal` 触发按钮 |

#### 基础函数（13/14 受限支持）

| 状态 | 函数 | 用途或限制 |
| --- | --- | --- |
| ✅ | `required` | 必填校验 |
| ✅ | `regex` | 正则校验，正则须符合安全子集 |
| ✅ | `length` | 长度校验 |
| ✅ | `numeric` | 数值校验 |
| ✅ | `email` | 邮箱校验 |
| ✅ | `formatString` | 字符串格式化，支持受限的嵌套表达式 |
| ✅ | `formatNumber` | 数字格式化 |
| ✅ | `formatCurrency` | 货币格式化 |
| ✅ | `formatDate` | 日期格式化 |
| ✅ | `pluralize` | 复数形式 |
| ✅ | `and` | 逻辑与 |
| ✅ | `or` | 逻辑或 |
| ✅ | `not` | 逻辑非 |
| ❌ | `openUrl` | Pi Web 沙箱不允许外部弹窗 |

另支持模板系统函数 `@index`；它不计入上述 14 个基础目录函数。

#### 协议和其他能力

| 状态 | 能力 | 主要限制 |
| --- | --- | --- |
| ✅ | `createSurface`、`updateComponents`、`updateDataModel` | 每次调用仅一个 surface、最多 8 条消息 |
| ✅ | 数据绑定、嵌套模板 | 模板仅支持只读展示，有路径、数量和展开项限制 |
| ✅ | 输入及按钮 `@checks` | 支持受限的跨字段校验，服务端重新验证 |
| ✅ | `action.event`、`userMessage` | 支持受限的数据绑定及安全函数表达式 |
| ❌ | `deleteSurface` | 当前不接受此消息 |
| ❌ | `sendDataModel` | 当前不支持 |
| ❌ | 自定义 catalog | 仅支持官方基础 catalog |
| ❌ | 外部媒体 URL | Pi Web 沙箱禁止外部资源网络访问 |
| ❌ | 模板内输入和按钮 | 模板仅支持只读展示 |
| ❌ | 密码输入 | 不应通过卡片收集密码或其他秘密 |
| ✅ | `Block` 扩展组件 | 本扩展自定义，**不属于 A2UI 基础目录**；见“扩展组件” |
| ❌ | `Mermaid`、`ECharts`、3D、地图等 | 所需引擎放不进卡片限制，显示源码 |

### 弹窗

`Modal` 的 `trigger` 和 `content` 引用组件 ID。触发区域可以包含静态展示、布局组件或按钮；按钮仍需声明符合规范的 `action.event`，例如 `{"event":{"name":"open"}}`，但点击时只打开弹窗，不向模型发送该 action。事件不需要传递数据时可省略 `context`。触发区域不能复用组件，不能包含输入、媒体控件、`Tabs`、嵌套 `Modal` 或模板。弹窗内容可包含展示组件；在 `a2ui_show` 中也可包含输入和提交按钮。弹窗支持 Esc、关闭按钮和点击遮罩关闭。

由于 Pi Web 的 iframe 沙箱限制，弹窗只能覆盖当前卡片，不能覆盖宿主界面；较长内容在弹窗内滚动。

### 列表模板

`Row`、`Column` 和 `List` 可使用 `{"componentId":"item","path":"/items"}` 引用数组，并在模板组件中用 `{"@path":"name"}` 绑定当前项的字段。系统函数 `{"@call":"@index"}` 返回从零开始的当前项索引，可通过 `args.offset` 设置偏移量。模板可嵌套布局和展示组件，但不能包含按钮或输入组件；外层模板数组路径必须为绝对路径，嵌套模板可相对于当前项，解析后的路径不能与任何输入绑定路径重叠。每个 surface 最多 4 个模板，每个数组最多 32 项，累计展开最多 128 项；使用模板时组件之间不能重复引用。

例如，设置 `List` 的 `children` 为 `{"componentId":"item","path":"/items"}`，定义 `item` 为 `{"id":"item","component":"Text","text":{"@path":"name"}}`，并在数据模型中设置 `{"items":[{"name":"Alpha"},{"name":"Beta"}]}`，即可显示两行。

### 输入校验

输入组件和提交按钮可使用 `@checks` 的 `required`、`length`、`regex`、`numeric` 和 `email` 函数，也可用 `and`、`or`、`not` 组合。每个组件最多 8 条；输入校验必须引用自身的绝对绑定路径，也可引用其他输入或不与输入路径重叠的只读数据。每个按钮的 action context 必须恰好直接包含一次它需要验证的每个输入路径，且不能包含与这些路径重叠的绑定。正则表达式须符合 A2UI 的安全子集。浏览器会提示错误或禁用按钮；扩展会使用已验证的输入和初始只读数据重新验证。

例如，将以下属性添加到绑定 `/name` 的 `TextField`，并在按钮 context 中包含 `{"name":{"@path":"/name"}}`：

```json
"@checks": [
  {
    "condition": {"@call": "required", "args": {"value": {"@path": "/name"}}},
    "message": "请输入名称"
  }
]
```

### 单消息展示示例

以下是 `a2ui_render` 的参数：

```json
{
  "fallbackText": "欢迎使用 A2UI",
  "messages": [
    {
      "version": "1.0",
      "createSurface": {
        "surfaceId": "welcome",
        "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
        "components": [
          {"id": "root", "component": "Text", "text": {"@path": "/greeting"}}
        ],
        "dataModel": {"greeting": "欢迎使用 A2UI"}
      }
    }
  ]
}
```

### 示例工具参数

```json
{
  "fallbackText": "项目名称是什么？开发语言选择 TypeScript 还是 Python？",
  "messages": [
    {
      "version": "1.0",
      "createSurface": {
        "surfaceId": "project-form",
        "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
      }
    },
    {
      "version": "1.0",
      "updateComponents": {
        "surfaceId": "project-form",
        "components": [
          { "id": "root", "component": "Column", "children": ["name", "language", "submit"] },
          { "id": "name", "component": "TextField", "label": "项目名称", "value": { "@path": "/name" } },
          {
            "id": "language",
            "component": "ChoicePicker",
            "label": "开发语言",
            "variant": "mutuallyExclusive",
            "options": [
              { "label": "TypeScript", "value": "typescript" },
              { "label": "Python", "value": "python" }
            ],
            "value": { "@path": "/language" }
          },
          {
            "id": "submit",
            "component": "Button",
            "child": "submitLabel",
            "action": {
              "event": {
                "name": "submit",
                "context": {
                  "name": { "@path": "/name" },
                  "language": { "@path": "/language" }
                }
              }
            }
          },
          { "id": "submitLabel", "component": "Text", "text": "提交" }
        ]
      }
    },
    {
      "version": "1.0",
      "updateDataModel": {
        "surfaceId": "project-form",
        "path": "/",
        "value": { "name": "", "language": [] }
      }
    }
  ]
}
```

`ChoicePicker` 的值始终是字符串数组，单选最多一个值。模型应在 action context 中包含需要提交的值；没有包含的数据不会自动发送。例外：表单只有一个提交按钮且完全省略 `context` 时，翻译层会带上全部输入；带 `@checks` 的输入缺失时也会补入。显式写 `"context": {}` 则不发送数据。

## 生命周期与隐私

- 用户输入及提交的 action 会进入工具结果、模型上下文和会话记录；**不要在卡片中输入密码、令牌或其他秘密**。服务端会校验 action 来源、字段和输入类型，但仍将内容视为不可信用户输入。
- Pi Web iframe 禁止网络访问。扩展服务器本身是本机 pi 插件，仍具有与其他受信任插件相同的本机权限。
- 等待中的页面刷新由 Pi Web 的待处理请求机制处理；尚未提交的本地输入不保证保留。服务端重启或会话被终止后，未完成交互不保证恢复。
- 已提交的历史卡片会重放原始表单并显示提交 action，不能重新提交。Pi Web 重启后，需要先在对应目录加载一次扩展，历史记录才可能重新显示卡片，否则会显示默认工具卡片。
- 在 pi CLI 或卡片加载失败时会显示 `fallbackText`；按 Enter 或 Esc 关闭后，请在聊天中回答。它不是可填写的终端表单。
- 当前没有逐 token 渲染、持久双向卡片或侧边面板；模型需要再次调用工具才能创建下一张卡片。

## 开发与验证

```powershell
npm test
npm run check
npm run build
npm run test:browser
```

浏览器测试使用已安装的 Edge/Chrome/Chromium；未自动发现时，设置 `PI_A2UI_BROWSER` 为浏览器可执行文件路径。测试通过临时本地 HTTP 服务加载带 Pi Web 同等关键 CSP 的沙箱 iframe，不访问外网。Web 卡片是单文件构建产物 `web/card.js`；改动其源码或官方依赖后需要重新构建。构建会检查 Pi Web 的 2 MiB 模块上限并生成第三方许可证文件。

## 发布到 npm

先确认 `package.json` 中的版本尚未发布，并使用 `npm login --registry=https://registry.npmjs.org/` 登录有发布权限的账号。按 npm 要求启用双因素认证。

```powershell
# 仅执行类型检查、单元测试、构建、浏览器测试和打包预览，不发布
npm run release:check

# 重新执行上述检查，通过后发布到 npm 官方仓库
npm run release:npm
```

发布命令不会自动修改版本号或创建 Git 提交；任一步检查失败时不会发布。浏览器测试需要已安装的浏览器，可通过 `PI_A2UI_BROWSER` 指定路径。
