export const messages = [
  {
    version: "1.0",
    createSurface: { surfaceId: "main", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" },
  },
  {
    version: "1.0",
    updateComponents: {
      surfaceId: "main",
      components: [
        { id: "root", component: "Column", children: ["title", "name", "language", "agree", "submit"] },
        { id: "title", component: "Text", text: "Create a project" },
        { id: "name", component: "TextField", label: "Project name", value: { "@path": "/name" } },
        {
          id: "language", component: "ChoicePicker", label: "Language", variant: "mutuallyExclusive",
          options: [{ label: "TypeScript", value: "ts" }, { label: "Python", value: "py" }],
          value: { "@path": "/language" },
        },
        { id: "agree", component: "CheckBox", label: "Include tests", value: { "@path": "/tests" } },
        { id: "submit", component: "Button", child: "submitLabel", variant: "primary",
          action: { event: { name: "submit", context: { name: { "@path": "/name" }, language: { "@path": "/language" }, tests: { "@path": "/tests" } } } } },
        { id: "submitLabel", component: "Text", text: "Submit" },
      ],
    },
  },
  { version: "1.0", updateDataModel: { surfaceId: "main", path: "/", value: { name: "", language: [], tests: false } } },
];

export const action = {
  version: "1.0",
  action: {
    name: "submit", surfaceId: "main", sourceComponentId: "submit",
    timestamp: "2026-01-01T00:00:00.000Z",
    context: { name: "Example", language: ["ts"], tests: true },
  },
};
