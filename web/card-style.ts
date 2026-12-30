import iconFont from "material-icons/iconfont/material-icons.woff2";

const darkFallback = `
  --a2ui-fallback-bg: #1b1d22;
  --a2ui-fallback-surface: #272a31;
  --a2ui-fallback-input: #1b1d22;
  --a2ui-fallback-text: #eceef2;
  --a2ui-fallback-muted: #b6bdc8;
  --a2ui-fallback-border: #545d6a;
  --a2ui-fallback-accent: #83b3ff;
  --a2ui-fallback-on-accent: #13233e;
`;

export const cardStyles = `
  @font-face {
    font-family: "A2UI Material Icons";
    font-style: normal;
    font-weight: 400;
    font-display: block;
    src: url("${iconFont}") format("woff2");
  }
  .a2ui-shell {
    --a2ui-fallback-bg: #ffffff;
    --a2ui-fallback-surface: #f5f6f8;
    --a2ui-fallback-input: #ffffff;
    --a2ui-fallback-text: #20242b;
    --a2ui-fallback-muted: #596575;
    --a2ui-fallback-border: #cbd2da;
    --a2ui-fallback-accent: #1b65cf;
    --a2ui-fallback-on-accent: #ffffff;
    --a2ui-color-background: var(--bg, var(--a2ui-fallback-bg));
    --a2ui-color-on-background: var(--text, var(--a2ui-fallback-text));
    --a2ui-color-surface: var(--bg-panel, var(--a2ui-fallback-surface));
    --a2ui-color-on-surface: var(--text, var(--a2ui-fallback-text));
    --a2ui-color-input: var(--bg, var(--a2ui-fallback-input));
    --a2ui-color-on-input: var(--text, var(--a2ui-fallback-text));
    --a2ui-color-border: var(--border, var(--a2ui-fallback-border));
    --a2ui-color-primary: var(--accent, var(--a2ui-fallback-accent));
    --a2ui-color-on-primary: var(--accent-contrast, var(--a2ui-fallback-on-accent));
    --a2ui-color-primary-hover: var(--accent-hover, var(--a2ui-color-primary));
    --a2ui-color-on-secondary: var(--a2ui-color-on-surface);
    --a2ui-color-secondary-hover: var(--bg-hover, var(--a2ui-color-surface));
    --a2ui-border: var(--a2ui-border-width, 1px) solid var(--a2ui-color-border);
    --a2ui-text-caption-color: var(--text-muted, var(--a2ui-fallback-muted));
    --a2ui-icon-font-family: "A2UI Material Icons";
    --a2ui-textfield-color-error: var(--danger, #d64545);
    --a2ui-font-size: 14px;
    --a2ui-font-size-m: var(--a2ui-font-size);
    --a2ui-font-size-s: calc(var(--a2ui-font-size-m) / var(--a2ui-font-scale));
    --a2ui-font-size-xs: calc(var(--a2ui-font-size-s) / var(--a2ui-font-scale));
    --a2ui-font-size-l: calc(var(--a2ui-font-size-m) * var(--a2ui-font-scale));
    --a2ui-font-size-xl: calc(var(--a2ui-font-size-l) * var(--a2ui-font-scale));
    --a2ui-font-size-2xl: calc(var(--a2ui-font-size-xl) * var(--a2ui-font-scale));
    color: var(--a2ui-color-on-background);
    overflow-wrap: anywhere;
  }
  .a2ui-shell[data-color-scheme="dark"] {
    ${darkFallback}
  }
  @media (prefers-color-scheme: dark) {
    .a2ui-shell:not([data-color-scheme]) {
      ${darkFallback}
    }
  }
  .a2ui-shell:has(a2ui-modal dialog[open]) {
    min-height: 420px;
  }
  .a2ui-shell a2ui-modal .a2ui-modal-content {
    box-sizing: border-box;
    width: min(90%, 560px);
    min-width: 0;
    max-width: 90%;
    max-height: calc(100% - 32px);
    color: var(--a2ui-color-on-surface);
  }
  .a2ui-shell a2ui-modal .a2ui-modal-trigger[role="button"] {
    cursor: pointer;
    padding: 6px 12px;
    border: 1px solid var(--a2ui-color-border);
    border-radius: 6px;
  }
  /* ---- Card container ---- */
  .a2ui-shell {
    --a2ui-radius-card: 12px;
    --a2ui-radius-control: 8px;
    --a2ui-gap: 12px;
    --a2ui-column-gap: var(--a2ui-gap);
    --a2ui-row-gap: var(--a2ui-gap);
    display: block;
    font-family: var(--font-ui, system-ui, -apple-system, "Segoe UI", sans-serif);
    height: auto;
    max-height: none;
    overflow: visible;
  }
  .a2ui-shell > div {
    display: flex;
    flex-direction: column;
    gap: var(--a2ui-gap);
    height: auto;
    max-height: none;
    overflow: visible;
    padding: 16px;
    border: 1px solid var(--a2ui-color-border);
    border-radius: var(--a2ui-radius-card);
    background: var(--a2ui-color-background);
    box-shadow: 0 1px 2px rgb(0 0 0 / 4%), 0 4px 16px rgb(0 0 0 / 6%);
  }
  /* Headings: a short first text followed by other content reads as a title */
  .a2ui-shell > div > a2ui-basic-text:first-child:not(:last-child) .a2ui-text-body p:only-child,
  .a2ui-shell > div > a2ui-basic-column > a2ui-basic-text:first-child:not(:last-child) .a2ui-text-body p:only-child {
    font-size: 1.08rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  /* ---- Markdown blocks ---- */
  .a2ui-shell .a2ui-text-body table {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
  }
  .a2ui-shell .a2ui-text-body :is(th, td) {
    padding: 6px 10px;
    border: 1px solid var(--a2ui-color-border);
    text-align: left;
  }
  .a2ui-shell .a2ui-text-body th {
    background: var(--a2ui-color-surface);
  }
  .a2ui-shell .a2ui-text-body pre {
    overflow-x: auto;
    padding: 10px;
    border: 1px solid var(--a2ui-color-border);
    border-radius: var(--a2ui-radius-control);
    background: var(--a2ui-color-surface);
  }
  .a2ui-shell .a2ui-text-body blockquote {
    margin: 0;
    padding-left: 10px;
    border-left: 3px solid var(--a2ui-color-border);
  }
  /* ---- Inputs ---- */
  .a2ui-shell a2ui-basic-textfield,
  .a2ui-shell a2ui-choicepicker,
  .a2ui-shell a2ui-checkbox {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .a2ui-shell a2ui-basic-textfield label,
  .a2ui-shell a2ui-choicepicker > label,
  .a2ui-shell a2ui-checkbox label {
    font-size: 0.85em;
    font-weight: 500;
    color: var(--a2ui-text-caption-color);
  }
  .a2ui-shell input[type="text"],
  .a2ui-shell input[type="number"],
  .a2ui-shell input[type="date"],
  .a2ui-shell input[type="time"],
  .a2ui-shell input[type="datetime-local"],
  .a2ui-shell input:not([type]),
  .a2ui-shell textarea,
  .a2ui-shell select {
    width: 100%;
    box-sizing: border-box;
    padding: 9px 11px;
    border: 1px solid var(--a2ui-color-border);
    border-radius: var(--a2ui-radius-control);
    background: var(--a2ui-color-input);
    color: var(--a2ui-color-on-input);
    font: inherit;
    transition: border-color 120ms ease, box-shadow 120ms ease;
  }
  .a2ui-shell input:is([type="text"], [type="number"], [type="date"], [type="time"], [type="datetime-local"], :not([type])):is(:hover, :focus),
  .a2ui-shell textarea:is(:hover, :focus) {
    border-color: var(--a2ui-color-primary);
  }
  .a2ui-shell input:is([type="text"], [type="number"], [type="date"], [type="time"], [type="datetime-local"], :not([type])):focus,
  .a2ui-shell textarea:focus {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--a2ui-color-primary) 18%, transparent);
  }
  /* Choice options as selectable pills */
  .a2ui-shell a2ui-choicepicker [role="radiogroup"],
  .a2ui-shell a2ui-choicepicker [role="group"] {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 8px;
  }
  .a2ui-shell a2ui-choicepicker label:has(input) {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 13px;
    border: 1px solid var(--a2ui-color-border);
    border-radius: 999px;
    background: var(--a2ui-color-input);
    font-size: 0.92em;
    font-weight: 400;
    color: var(--a2ui-color-on-input);
    cursor: pointer;
    transition: border-color 120ms ease, background 120ms ease;
  }
  .a2ui-shell a2ui-choicepicker label:has(input:hover) {
    border-color: var(--a2ui-color-primary);
  }
  .a2ui-shell a2ui-choicepicker label:has(input:checked) {
    border-color: var(--a2ui-color-primary);
    background: color-mix(in srgb, var(--a2ui-color-primary) 12%, var(--a2ui-color-input));
    color: var(--a2ui-color-primary);
    font-weight: 500;
  }
  .a2ui-shell a2ui-choicepicker input[type="radio"],
  .a2ui-shell a2ui-choicepicker input[type="checkbox"] {
    accent-color: var(--a2ui-color-primary);
    margin: 0;
  }
  .a2ui-shell a2ui-checkbox input {
    accent-color: var(--a2ui-color-primary);
  }
  /* ---- Buttons ---- */
  .a2ui-shell a2ui-basic-button .a2ui-button-primary {
    align-self: flex-start;
    padding: 9px 18px;
    border: 1px solid transparent;
    border-radius: var(--a2ui-radius-control);
    background: var(--a2ui-color-primary);
    color: var(--a2ui-color-on-primary);
    font: inherit;
    font-weight: 550;
    cursor: pointer;
    transition: background 120ms ease, transform 60ms ease;
  }
  .a2ui-shell a2ui-basic-button .a2ui-button-primary:hover {
    background: var(--a2ui-color-primary-hover);
  }
  .a2ui-shell a2ui-basic-button .a2ui-button-primary:active {
    transform: translateY(1px);
  }
  .a2ui-shell button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  /* ---- Status / errors ---- */
  .a2ui-shell p[role="status"] {
    margin: 0;
    font-size: 0.85em;
    color: var(--a2ui-text-caption-color);
  }
  .a2ui-shell p[role="alert"] {
    margin: 0;
    padding: 8px 11px;
    border: 1px solid var(--danger, #d64545);
    border-radius: var(--a2ui-radius-control);
    color: var(--danger, #d64545);
    font-size: 0.88em;
  }
  .a2ui-shell details {
    font-size: 0.85em;
    color: var(--a2ui-text-caption-color);
  }
  .a2ui-shell details pre {
    margin: 6px 0 0;
    padding: 10px;
    border: 1px solid var(--a2ui-color-border);
    border-radius: var(--a2ui-radius-control);
    background: var(--a2ui-color-surface);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.9em;
  }
  /* ---- Tabs (must not inherit the primary-button look) ---- */
  .a2ui-shell a2ui-tabs .a2ui-tab-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    border-bottom: 1px solid var(--a2ui-color-border);
  }
  .a2ui-shell a2ui-tabs .a2ui-tab-button {
    align-self: auto;
    min-height: 36px;
    padding: 8px 12px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: transparent;
    color: var(--a2ui-text-caption-color);
    font-weight: 500;
    transform: none;
  }
  .a2ui-shell a2ui-tabs .a2ui-tab-button:hover {
    background: var(--a2ui-color-secondary-hover);
    color: var(--a2ui-color-on-background);
  }
  .a2ui-shell a2ui-tabs .a2ui-tab-button:active {
    transform: none;
  }
  .a2ui-shell a2ui-tabs .a2ui-tab-button-active {
    color: var(--a2ui-color-primary);
    border-bottom-color: var(--a2ui-color-primary);
  }
  .a2ui-shell a2ui-tabs .a2ui-tab-button-active:hover {
    background: transparent;
    color: var(--a2ui-color-primary);
  }
  .a2ui-shell:has(> .a2ui-cancel) {
    position: relative;
  }
  .a2ui-shell > .a2ui-cancel + div {
    padding-top: 40px;
  }
  .a2ui-shell > .a2ui-cancel {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--a2ui-text-caption-color);
    font: 20px/1 var(--font-ui, system-ui, sans-serif);
    cursor: pointer;
  }
  .a2ui-shell > .a2ui-cancel:hover {
    background: var(--a2ui-color-secondary-hover);
    color: var(--a2ui-color-on-surface);
  }
  .a2ui-shell :is(button, input, textarea, [role="button"]):focus-visible {
    outline: 2px solid var(--a2ui-color-primary);
    outline-offset: 2px;
  }
`;
