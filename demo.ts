const CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAA8CAIAAAAiz+n/AAAAmUlEQVR4nO3QMQ2AABAEwbeCFArc0BIMYQIqtOCBHhc8OSZZAZupYT70QtV+8JNAg84KNOisQIPOCjTorECDzgo06KxAg84KNOisQIPOqpbzamnc1pbufWoJNGjQoEGDBg0aNGjQoEGDBg0aNGjQoEGDBg0aNGjQoEGDBg0aNGjQoEGDBg0aNGjQoEGDBg0aNGjQoEGD/iD0A8uEucRHZxFmAAAAAElFTkSuQmCC";
const audio = "data:audio/wav;base64,UklGRv////9XQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgATElTVBoAAABJTkZPSVNGVA0AAABMYXZmNjEuNy4xMDAAAGRhdGH/////gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
const video = "data:video/mp4;base64,AAAAJGZ0eXBpc29tAAACAGlzb21pc282aXNvMmF2YzFtcDQxAAAC5G1vb3YAAABsbXZoZAAAAAAAAAAAAAAAAAAAA+gAAAAAAAEAAAEAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAHndHJhawAAAFx0a2hkAAAAAwAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAQAAAAEAAAAAABg21kaWEAAAAgbWRoZAAAAAAAAAAAAAAAAAAAQAAAAAAAVcQAAAAAAC1oZGxyAAAAAAAAAAB2aWRlAAAAAAAAAAAAAAAAVmlkZW9IYW5kbGVyAAAAAS5taW5mAAAAFHZtaGQAAAABAAAAAAAAAAAAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAADuc3RibAAAAKJzdHNkAAAAAAAAAAEAAACSYXZjMQAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAQABAASAAAAEgAAAAAAAAAARVMYXZjNjEuMTkuMTAxIGxpYngyNjQAAAAAAAAAAAAAABj//wAAACxhdmNDAULACv/hABVnQsAK2nsBEAAAAwAQAAADACjxImoBAARozg/IAAAAEHBhc3AAAAABAAAAAQAAABBzdHRzAAAAAAAAAAAAAAAQc3RzYwAAAAAAAAAAAAAAFHN0c3oAAAAAAAAAAAAAAAAAAAAQc3RjbwAAAAAAAAAAAAAAKG12ZXgAAAAgdHJleAAAAAAAAAABAAAAAQAAAAAAAAAAAAAAAAAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjEuNy4xMDAAAABwbW9vZgAAABBtZmhkAAAAAAAAAAEAAABYdHJhZgAAACR0ZmhkAAAAOQAAAAEAAAAAAAADCAAAQAAAAAAOAQEAAAAAABR0ZmR0AQAAAAAAAAAAAAAAAAAAGHRydW4AAAAFAAAAAQAAAHgCAAAAAAAAFm1kYXQAAAAKZYiEOiYoAAkC4AAAAENtZnJhAAAAK3RmcmEBAAAAAAAAAQAAAAAAAAABAAAAAAAAAAAAAAAAAAADCAEBAQAAABBtZnJvAAAAAAAAAEM=";

export const demoMessages = [{
  version: "1.0",
  createSurface: {
    surfaceId: "demo",
    catalogId: CATALOG,
    components: [
      { id: "root", component: "Column", children: ["heading", "tabs"] },
      { id: "heading", component: "Text", text: "A2UI 组件演示：切换标签查看全部支持的组件。" },
      { id: "tabs", component: "Tabs", tabs: [
        { title: "布局与文本", child: "layout" },
        { title: "图片与媒体", child: "media" },
        { title: "输入与提交", child: "form" },
      ] },
      { id: "layout", component: "Column", children: ["row", "card", "divider", "list", "modal"] },
      { id: "row", component: "Row", children: ["icon", "rowText"] },
      { id: "icon", component: "Icon", name: "check" },
      { id: "rowText", component: "Text", text: "Row、Column、Icon 和 Text" },
      { id: "card", component: "Card", child: "cardText" },
      { id: "cardText", component: "Text", text: "Card：这是一个**卡片**，支持基础 Markdown。" },
      { id: "divider", component: "Divider" },
      { id: "list", component: "List", children: ["listOne", "listTwo"] },
      { id: "listOne", component: "Text", text: "List：第一项" },
      { id: "listTwo", component: "Text", text: "List：第二项" },
      { id: "modal", component: "Modal", trigger: "modalButton", content: "modalContent",
        "@accessibility": { label: "Modal 演示" } },
      { id: "modalButton", component: "Button", child: "modalLabel", action: { event: { name: "openModal", context: {} } } },
      { id: "modalLabel", component: "Text", text: "Modal：打开弹窗" },
      { id: "modalContent", component: "Text", text: "这是 Modal 弹窗。按 Esc 或点击右上角关闭。" },
      { id: "media", component: "Column", children: ["mediaText", "image", "audio", "video"] },
      { id: "mediaText", component: "Text", text: "Image、AudioPlayer 和 Video：离线示例，音频无声，视频只有一帧。" },
      { id: "image", component: "Image", description: "彩色示例图片", url: image },
      { id: "audio", component: "AudioPlayer", description: "无声示例音频", url: audio },
      { id: "video", component: "Video", posterUrl: image, url: video },
      { id: "form", component: "Column", children: ["formText", "name", "agree", "choice", "slider", "date", "submit"] },
      { id: "formText", component: "Text", text: "试试输入组件，提交后关闭演示。" },
      { id: "name", component: "TextField", label: "TextField：名称", value: { "@path": "/name" },
        "@checks": [{ condition: { "@call": "required", args: { value: { "@path": "/name" } } }, message: "请输入名称" }] },
      { id: "agree", component: "CheckBox", label: "CheckBox：启用选项", value: { "@path": "/agree" } },
      { id: "choice", component: "ChoicePicker", label: "ChoicePicker：选择语言", variant: "mutuallyExclusive",
        filterable: true, options: [{ label: "TypeScript", value: "ts" }, { label: "Python", value: "py" }], value: { "@path": "/choice" } },
      { id: "slider", component: "Slider", label: "Slider：级别", min: 0, max: 10, steps: 10, value: { "@path": "/slider" } },
      { id: "date", component: "DateTimeInput", label: "DateTimeInput：日期", enableDate: true, value: { "@path": "/date" } },
      { id: "submit", component: "Button", variant: "primary", child: "submitLabel", action: { event: { name: "submit", context: {
        name: { "@path": "/name" }, agree: { "@path": "/agree" }, choice: { "@path": "/choice" },
        slider: { "@path": "/slider" }, date: { "@path": "/date" },
      } } } },
      { id: "submitLabel", component: "Text", text: "Button：提交并关闭" },
    ],
    dataModel: { name: "Demo", agree: false, choice: ["ts"], slider: 5, date: "2030-06-15" },
  },
}];
