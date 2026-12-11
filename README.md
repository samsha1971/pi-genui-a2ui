# pi-genui-a2ui

在 Pi Web 的对话中显示 A2UI 1.0 交互卡片的独立 pi 扩展，不修改 Pi Web 源码。卡片使用 Google A2UI 官方 `@a2ui/web_core` 和 `@a2ui/react` 0.17.0；这是一个受限子集，**不是完整 A2UI 实现**。

## 安装和试用

要求 Node.js 22.19 或更高版本，以及支持 Web Card 的 Pi Web；开发时对照的本地版本为 0.22.0。

在本项目目录执行：

```powershell
npm install
npm run build
```

在 Pi Web 的 **Settings → Plugins → Add plugin** 中选择 local folder，填写本项目的绝对路径，例如：

```text
C:\Projects\pi-web-a2ui\pi-genui-a2ui
```

安装后新建会话，或在原会话执行 `/reload`，然后输入 `/a2ui-demo`。也可以直接告诉模型：“用交互卡片询问我项目名称和开发语言”。选择启用了扩展工具的会话；Chat only、某些侧边会话或未信任的项目不会加载卡片。

`a2ui_show` 是提供给模型的工具。模型需要支持工具调用，并且不保证每次都会选择该工具。工具把用户提交的 action 作为工具结果返回给模型，然后模型继续对话。

## 支持范围

- 一次工具调用创建一个 surface；2–8 条 `version: "1.0"` 消息，支持 `createSurface`、`updateComponents`、`updateDataModel`。
- catalog 固定为 `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`。
- 组件：`Column`、`Row`、`Text`、`TextField`、`CheckBox`、`ChoicePicker`、`Button`。布局只支持固定子组件 ID 数组，输入组件的 `value` 必须绑定绝对路径。
- 按钮必须使用 `action.event`，并在 `context` 中显式声明需要交给模型的输入值。首次提交后卡片变为只读；取消后可在聊天中回答。
- 文本按纯文本安全显示；不支持 Markdown 格式、链接、媒体、函数、表达式、校验函数、自定义 catalog、模板、`sendDataModel` 或密码输入。
- 消息和 action 分别最多 48 KiB，最多 32 个组件；Pi Web 自身对卡片消息另有 64 KiB 限制。未实现自动超时，可通过 Pi Web 的 Stop 结束等待。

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
            "child": "submit-label",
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
          { "id": "submit-label", "component": "Text", "text": "提交" }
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
