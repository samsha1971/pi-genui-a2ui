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

安装后新建会话，或在原会话执行 `/reload`，然后输入 `/a2ui-demo`。命令会在对话中发起请求，由模型调用 `a2ui_demo` 工具；组件演示作为工具卡片显示在对话消息流中，而不是右侧面板。切换“布局与文本”“图片与媒体”“输入与提交”标签可查看全部 18 个受支持组件。音频是无声片段，视频只有一帧；表单可编辑并提交关闭。也可以直接告诉模型：“用交互卡片询问我项目名称和开发语言”。选择启用了扩展工具的会话；Chat only、某些侧边会话或未信任的项目不会加载卡片。

卡片自动跟随 Pi Web 的颜色主题；样式和内置图标字体随卡片离线打包，不依赖外部网络。

`a2ui_show` 和 `a2ui_render` 是提供给模型的工具。模型需要支持工具调用，并且不保证每次都会选择这些工具。`a2ui_show` 等待用户提交 action（可选 `timeoutMs` 等待上限），`a2ui_render` 显示信息卡片并立即返回；后者不接受输入或提交按钮，但允许用于打开 `Modal` 的触发按钮。信息卡片完成后，在 Pi Web 中点击工具调用行可展开卡片。两者都接受 A2UI 1.0 JSON 消息，不是 DSH 的 Express 语法。

`a2ui_show` 和 `a2ui_render` 的工具说明分别提供滑块和展示卡片示例及常用组件提示，供模型直接使用，无需为普通卡片请求搜索安装文件；实际耗时仍取决于模型及其工具调用行为。

## 支持范围

- 一次工具调用创建一个 surface；1–8 条 `version: "1.0"` 消息，支持 `createSurface`、`updateComponents`、`updateDataModel`。`createSurface` 可直接包含 `components` 和 `dataModel`，也可通过后续消息提供。
- catalog 固定为 `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`。
- 组件 ID 使用不含连字符的标识符，例如 `submitLabel`。
- `a2ui_show` 的按钮必须使用 `action.event`，并在 `context` 中显式声明需要交给模型的输入值；不需要传递数据时可省略 `context`。首次提交后卡片变为只读；取消后可在聊天中回答。可传入 `timeoutMs`（1000–3600000 毫秒）设置等待上限；超时后卡片变为只读，工具结果状态为 `timedOut`，模型可在聊天中继续询问。
- `Icon` 只支持内置名称；图像和音视频只支持指定格式的内联 base64 data URI，单个字符串最多 8000 字符，不支持外部 URL。`Slider` 使用数字及固定数值范围：`max` 必填、`min` 默认为 0，不支持 `minValue`/`maxValue`；`steps` 表示区间的分段数，例如 0–100 取整数可设置 `steps: 100`。`DateTimeInput` 使用本地日期/时间字符串及固定边界。
- 文本支持基础 Markdown 格式；链接和嵌入图片仅显示文本。支持 `formatString`、`formatNumber`、`formatCurrency`、`formatDate`、`pluralize` 用于显示；`formatString` 插值支持绝对路径和相对数据路径，action context 不支持函数。
- 组件可使用 `@accessibility` 设置无障碍属性；具体属性效果取决于官方渲染器及组件。
- 输入组件支持受限 `@checks` 校验；暂不支持其他函数、按钮校验、自定义 catalog、嵌套模板、`sendDataModel` 或密码输入。
- 消息和 action 分别最多 48 KiB，最多 32 个组件；Pi Web 自身对卡片消息另有 64 KiB 限制。默认不超时：未设置 `timeoutMs` 时会一直等待，可通过 Pi Web 的 Stop 结束。

### Google A2UI 1.0 基础组件

| 状态 | 组件 | 限制 |
| --- | --- | --- |
| 支持 | `Text` | `variant` 仅支持 `body`、`caption`；支持基础 Markdown，链接和嵌入图片仅显示文本 |
| 支持 | `Image` | 仅支持 PNG、JPEG、GIF、WebP 的内联 base64 data URI |
| 支持 | `Icon` | 仅支持内置图标名称 |
| 支持 | `AudioPlayer`、`Video` | 仅支持内联 base64 data URI，不支持外部 URL |
| 支持 | `Row`、`Column`、`List` | 子组件可使用固定 ID 数组或下述受限模板 |
| 支持 | `Card`、`Tabs`、`Divider` | 可用于展示或交互卡片 |
| 支持 | `Button` | 使用 `action.event`；`a2ui_render` 中仅限 `Modal` 触发按钮 |
| 支持 | `TextField`、`CheckBox`、`ChoicePicker`、`Slider`、`DateTimeInput` | 仅限 `a2ui_show`，值必须绑定绝对路径；`ChoicePicker` 支持 `filterable`；不支持密码输入 |
| 支持 | `Modal` | 在卡片内弹出；触发按钮只打开弹窗，不提交 action。详见下方限制 |

上述“支持”均受本节列出的协议和属性限制约束，不代表完整实现。`Chart`、`Table`、`Mermaid` 等 DSH 扩展组件不属于 Google 基础组件目录，当前也不支持。

### 弹窗

`Modal` 的 `trigger` 和 `content` 引用组件 ID。触发区域可以包含静态展示、布局组件或按钮；按钮仍需声明符合规范的 `action.event`，例如 `{"event":{"name":"open"}}`，但点击时只打开弹窗，不向模型发送该 action。事件不需要传递数据时可省略 `context`。触发区域不能复用组件，不能包含输入、媒体控件、`Tabs`、嵌套 `Modal` 或模板。弹窗内容可包含展示组件；在 `a2ui_show` 中也可包含输入和提交按钮。弹窗支持 Esc、关闭按钮和点击遮罩关闭。

由于 Pi Web 的 iframe 沙箱限制，弹窗只能覆盖当前卡片，不能覆盖宿主界面；较长内容在弹窗内滚动。

### 列表模板

`Row`、`Column` 和 `List` 可使用 `{"componentId":"item","path":"/items"}` 引用数组，并在模板组件中用 `{"@path":"name"}` 绑定当前项的字段。模板可包含布局和展示组件，但不能包含按钮、输入组件或嵌套模板；模板数组路径必须为绝对路径，且不能与任何输入绑定路径重叠。每个 surface 最多 4 个模板，每个数组最多 32 项；使用模板时组件之间不能重复引用。

例如，设置 `List` 的 `children` 为 `{"componentId":"item","path":"/items"}`，定义 `item` 为 `{"id":"item","component":"Text","text":{"@path":"name"}}`，并在数据模型中设置 `{"items":[{"name":"Alpha"},{"name":"Beta"}]}`，即可显示两行。

### 输入校验

输入组件可使用 `@checks` 的 `required`、`length`、`regex`、`numeric` 和 `email` 函数。每项校验必须引用该组件自身的绝对值路径，最多 8 条；每个按钮的 action context 必须恰好包含一次该路径，且不能包含与其重叠的路径。正则表达式须符合 A2UI 的安全子集。浏览器会提示错误并阻止提交，扩展也会使用官方校验函数重新验证提交值。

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

`ChoicePicker` 的值始终是字符串数组，单选最多一个值。模型应在 action context 中包含需要提交的值；没有包含的数据不会自动发送。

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
