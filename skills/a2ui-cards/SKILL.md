---
name: a2ui-cards
description: "A2UI card reference for the a2ui_render, a2ui_show and a2ui_validate tools: fields of every extended node type (table, chart, stat, steps, diff, quiz and more), list templates, input validation (@checks), formatting functions, Modal and media. Read before using any of these, or after a card tool reports an error or diagnostics."
---

# A2UI cards: advanced reference

Ordinary text cards and forms need only the tool instructions. This file covers the rest.

## Extended nodes

Put `{type, ...}` nodes in `messages`; they need no IDs and can be nested in row, column, card and tabs. A `?` marks an optional field.

- `table` columns?, rows (arrays or objects), title?, total?, filter?. Headers sort on click.
- `chart` kind? = bars|line|donut, data [{label,value,color?}] or series [{label,data}], unit?
- `stat` label, value, delta?, spark? [numbers], size? = hero. `hero` title, subtitle?, value?, label?, delta?
- `progress` value (0–100), label?, valueLabel?, target? (`variant` ring is drawn as a bar)
- `callout` content, title?, tone? = info|success|warning|error. `badge` label, tone?, icon? (Material icon name)
- `steps` steps [{title,desc?}], current? `timeline` items [{title,desc?,time?}]
- `keyvalue` pairs [{key,value}]. `list` items (strings or {title,desc})
- `code` code, lang? `diff` diffs [{path,oldText,newText}]. `json` value. `file-tree` items [{name,children?}]
- `grid` cols, items. `accordion` items [{title,items}]. `carousel` items
- `quiz` question, options [{label,correct?,feedback?}], explanation?; graded in the card only, the model gets no answer
- `compare` before {src,label}, after {src,label}. `image-group` items [{src,caption?}]. Images need base64 data URIs.
- `entity-card` name, description?, metadata?. `x-post` author, posts. `linkedin-post` author, text
- `avatar` name. `arrow` dir?, label? `spacer`. `breadcrumb` items. `popover` label, content. `link` label, href (shown, not clickable). `copy` text (selectable). `blocks` rows [{label?,cells}]. `svg` code

Shown as source, not drawn: `mermaid`, `echart`, `plot`, `diagram`, `schedule`, `gantt`, `scene3d`, `map`, `visual`, `qrcode`. Prefer `chart`, `steps`, `table` or `svg`.

Forms use `input`, `textarea`, `select`, `radio`, `choices`, `checkbox`, `switch`, `slider`, `datepicker` and `button` with `a2ui_show`.

## Diagnostics

Results and `a2ui_validate` report repairs, truncation, ignored fields and nodes shown as source. Resend when a note means content is missing or wrong.

## Limits

One surface; 1–8 messages; at most 96 components (a node of an extended type counts once), 100 rows or items per node and 48 KiB. Display cards are shortened to fit. Component IDs have no hyphens. `a2ui_render` takes no inputs and no buttons except Modal triggers.

## Component options

- Every component: `weight` (only for direct children of Row or Column) and `@accessibility` with `label`, `description`, `hidden`.
- Row, Column: `justify` = start|center|end|spaceBetween|spaceAround|spaceEvenly|stretch; `align` = start|center|end|stretch.
- List: `direction` = vertical|horizontal; `align`.
- Divider: `axis` = horizontal|vertical.
- Image: `description`, `fit` = contain|cover|fill|none|scaleDown, `variant` = icon|avatar|smallFeature|mediumFeature|largeFeature|header.
- Icon: `name` is a built-in name, `{"@path":...}` or `{"svgPath":"M0 0 L12 12"}`.
- Button: `variant` = default|primary|borderless.
- TextField: `placeholder`, `variant` = shortText|longText|number (the value is always a string; `obscured` is rejected).
- ChoicePicker: `displayStyle` = checkbox|chips, `filterable` = true.
- DateTimeInput: values are `YYYY-MM-DD`, `HH:mm` or `YYYY-MM-DDTHH:mm`; use `""` when unset. `min`/`max` are literals or `{"@path":"/bound"}`. If a bound is itself an input, every button context includes it exactly once.

## List templates

`children: {"componentId":"item","path":"/items"}` on Row, Column or List repeats a component per array entry. Inside it, `{"@path":"name"}` reads the current item and `{"@call":"@index","args":{"offset":1}}` gives its position. Templates may nest with relative paths. Limits: 4 templates, 32 items per array, 128 expanded in total. A template surface cannot reuse a component; template children cannot be inputs or buttons; template paths cannot overlap input paths.

```json
[{"version":"1.0","createSurface":{"surfaceId":"list","catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json","components":[
  {"id":"root","component":"List","children":{"componentId":"row","path":"/items"}},
  {"id":"row","component":"Row","children":["position","summary"]},
  {"id":"position","component":"Text","text":{"@call":"formatNumber","args":{"value":{"@call":"@index","args":{"offset":1}}}}},
  {"id":"summary","component":"Text","text":{"@call":"formatString","args":{"value":"${name}: ${formatNumber(value:${price}, decimals:2)}"}}}
],"dataModel":{"items":[{"name":"Alpha","price":1234.5},{"name":"Beta","price":8}]}}}]
```

## Display functions

- `formatString` `{value}`: interpolates `${/absolute}`, `${relative}` and nested calls.
- `formatNumber` `{value, decimals?, grouping?}`
- `formatCurrency` `{value, currency, decimals?, grouping?}`
- `formatDate` `{value, format}`, for example `"yyyy-MM-dd HH:mm"`
- `pluralize` `{value, zero?, one?, two?, few?, many?, other}`

`openUrl`, custom functions and `sendDataModel` are not supported. Links and images in Markdown show as text.

## Input validation

Inputs and submit buttons take up to 8 `@checks`, each `{"condition":..., "message":...}`. Functions: `required {value}`, `length {value,min?,max?}`, `numeric {value,min?,max?}`, `email {value}`, `regex {value,pattern}`, combined with `and {values}`, `or {values}`, `not {value}`. `value` must be an absolute `{"@path":...}`. An input's checks must reference its own path. Every button context binds each checked input exactly once, without overlapping paths. Regex patterns: no backreferences, lookbehind, named groups or `\p{}`.

```json
[{"version":"1.0","createSurface":{"surfaceId":"form","catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json","components":[
  {"id":"root","component":"Column","children":["name","start","submit"]},
  {"id":"name","component":"TextField","label":"Name","value":{"@path":"/name"},"@checks":[{"condition":{"@call":"required","args":{"value":{"@path":"/name"}}},"message":"Name required"}]},
  {"id":"start","component":"DateTimeInput","label":"Start","enableDate":true,"min":"2030-01-01","value":{"@path":"/start"}},
  {"id":"submit","component":"Button","variant":"primary","child":"submitLabel","action":{"event":{"name":"submit","context":{"name":{"@path":"/name"},"start":{"@path":"/start"}},"userMessage":{"@call":"formatString","args":{"value":"Create ${/name}"}}}}},
  {"id":"submitLabel","component":"Text","text":"Create"}
],"dataModel":{"name":"","start":""}}}]
```

## Action context and userMessage

Context values are bindings, literals or functions. `userMessage` is a string, a binding that also appears exactly once in context, or a function. When context or `userMessage` uses a function, context must bind every input exactly once.

## Modal

`trigger` and `content` are component IDs. The trigger holds only Text, Icon, Image, Divider, Row, Column, List, Card or Button, none reused elsewhere and no templates. A trigger Button uses `action: {"event":{"name":"open"}}`; it only opens the dialog and is never submitted. Content may hold inputs and submit buttons in `a2ui_show`.

```json
[{"version":"1.0","createSurface":{"surfaceId":"details","catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json","components":[
  {"id":"root","component":"Modal","trigger":"open","content":"body"},
  {"id":"open","component":"Button","child":"openLabel","action":{"event":{"name":"open"}}},
  {"id":"openLabel","component":"Text","text":"Details"},
  {"id":"body","component":"Text","text":"More information"}
]}}]
```

## Media

Image, AudioPlayer and Video (`url`, `posterUrl`) accept only inline base64 data URIs of at most 8000 characters: image png/jpeg/gif/webp, audio wav/mpeg/ogg/webm/mp4, video webm/mp4. A URL may bind an absolute data path that does not overlap an input. External URLs are blocked.
