import React, { useState } from "react";
import { createComponentImplementation } from "@a2ui/react";
import { BlockApi, blockName, isDrawable } from "../blocks.ts";

type Node = Record<string, any>;

const isObj = (value: unknown): value is Node => !!value && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown): any[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
const str = (value: unknown): string =>
  value === undefined || value === null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
const num = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number.parseFloat(str(value).replace(/[,%¥$￥\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};
const palette = ["var(--a2ui-color-primary)", "#2f9e73", "#d9822b", "#9b59b6", "#d64545", "#2b95a8"];
const toneColor: Record<string, string> = {
  success: "#2f9e73", warn: "#d9822b", warning: "#d9822b", danger: "#d64545", error: "#d64545", info: "var(--a2ui-color-primary)", accent: "var(--a2ui-color-primary)",
};
const imageSrc = (value: unknown): string | undefined => (/^data:image\//.test(str(value)) ? str(value) : undefined);

const Title = ({ children }: { children: unknown }) => (children ? <div className="gx-title">{str(children)}</div> : null);
const Source = ({ node }: { node: Node }) => (
  <figure className="gx-source">
    <figcaption>{str(node.title ?? node.type)}</figcaption>
    <pre>{typeof node.code === "string" ? node.code : typeof node.html === "string" ? node.html : JSON.stringify(node, null, 2)}</pre>
  </figure>
);

function Delta({ value }: { value: unknown }) {
  if (value === undefined) return null;
  const text = str(value);
  return <span className="gx-delta" style={{ color: text.trim().startsWith("-") ? toneColor.danger : toneColor.success }}>{text}</span>;
}

function Spark({ values }: { values: unknown }) {
  const points = list(values).map(num);
  if (points.length < 2) return null;
  const min = Math.min(...points), span = Math.max(...points) - min || 1;
  const path = points.map((value, i) => `${(i / (points.length - 1)) * 100},${22 - ((value - min) / span) * 20}`).join(" ");
  return <svg className="gx-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points={path} /></svg>;
}

function Table({ node }: { node: Node }) {
  const rows = list(node.rows ?? node.data);
  const declared = list(node.columns ?? node.headers);
  const keys = declared.length
    ? declared.map((column, i) => (isObj(column) ? str(column.key ?? column.name ?? column.label ?? column.title) : i))
    : isObj(rows[0]) ? Object.keys(rows[0]) : list(rows[0]).map((_, i) => i);
  const headers = declared.length
    ? declared.map((column) => (isObj(column) ? str(column.label ?? column.title ?? column.name ?? column.key) : str(column)))
    : keys.map((key) => str(key));
  const cellsOf = (row: unknown): unknown[] => {
    if (Array.isArray(row)) return row;
    if (!isObj(row)) return [row];
    return keys.map((key, i) => row[typeof key === "number" ? headers[i] : key]);
  };
  const [sort, setSort] = useState<{ column: number; dir: 1 | -1 }>();
  const [query, setQuery] = useState("");
  let body = rows.map(cellsOf);
  if (query) body = body.filter((row) => row.some((cell) => str(cell).toLowerCase().includes(query.toLowerCase())));
  if (sort) {
    const numeric = body.every((row) => /^[\s¥$￥+-]*[\d,.]+\s*%?$/.test(str(row[sort.column]) || "0"));
    body = [...body].sort((a, b) => sort.dir * (numeric
      ? num(a[sort.column]) - num(b[sort.column])
      : str(a[sort.column]).localeCompare(str(b[sort.column]))));
  }
  return (
    <div>
      <Title>{node.title}</Title>
      {(rows.length > 8 || node.filter) && <input type="text" aria-label="Filter rows" placeholder="Filter…" value={query} onChange={(event) => setQuery(event.target.value)} />}
      <div className="gx-scroll">
        <table>
          <thead><tr>{headers.map((header, i) => (
            <th key={i} aria-sort={sort?.column === i ? (sort.dir > 0 ? "ascending" : "descending") : "none"}>
              <button type="button" onClick={() => setSort({ column: i, dir: sort?.column === i && sort.dir > 0 ? -1 : 1 })}>
                {header}{sort?.column === i ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
              </button>
            </th>
          ))}</tr></thead>
          <tbody>{body.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}>{str(isObj(cell) ? cell.text ?? cell.value ?? cell : cell)}</td>)}</tr>)}</tbody>
          {node.total && <tfoot><tr>{headers.map((_, c) => {
            const values = body.map((row) => row[c]);
            const summable = values.every((value) => /^-?[\d,.]+$/.test(str(value)));
            return <td key={c}>{c === 0 ? "合计" : summable ? Number(values.reduce<number>((sum, value) => sum + num(value), 0).toFixed(4)) : ""}</td>;
          })}</tr></tfoot>}
        </table>
      </div>
    </div>
  );
}

function Chart({ node }: { node: Node }) {
  const series = list(node.series).filter(isObj);
  const groups = series.length
    ? series.map((item, i) => ({ label: str(item.label ?? item.name ?? i + 1), data: list(item.data) }))
    : [{ label: "", data: list(node.data) }];
  const point = (item: unknown, i: number) => (isObj(item)
    ? { label: str(item.label ?? item.name ?? i + 1), value: num(item.value), color: item.color as string | undefined }
    : { label: String(i + 1), value: num(item), color: undefined });
  const data = groups.map((group) => group.data.map(point));
  // A single series keeps every point, even with repeated labels; several series share rows by label.
  const single = data.length === 1;
  const labels = single ? data[0].map((item) => item.label) : [...new Set(data.flat().map((item) => item.label))];
  const max = Math.max(...data.flat().map((item) => Math.abs(item.value)), 0) || 1;
  const kind = str(node.kind ?? node.preset ?? "bars");
  const donut = kind === "donut" || kind === "pie";
  const legend = !donut && groups.length > 1 && (
    <div className="gx-legend">{groups.map((group, i) => <span key={i}><i style={{ background: palette[i % palette.length] }} />{group.label}</span>)}</div>
  );
  let body: React.ReactNode;
  if (donut) {
    body = data.map((items, series) => {
      const total = items.reduce((sum, item) => sum + Math.abs(item.value), 0) || 1;
      let offset = 25;
      return (
        <div key={series}>
          {!single && <div className="gx-muted">{groups[series].label}</div>}
          <div className="gx-donut">
            <svg viewBox="0 0 42 42" role="img" aria-label={str(node.title ?? "Donut chart")}>{items.map((item, i) => {
              const share = (Math.abs(item.value) / total) * 100;
              const circle = <circle key={i} cx="21" cy="21" r="15.915" style={{ stroke: item.color ?? palette[i % palette.length] }} strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={offset} />;
              offset -= share;
              return circle;
            })}</svg>
            <ul>{items.map((item, i) => <li key={i}><i style={{ background: item.color ?? palette[i % palette.length] }} />{item.label}: {item.value}</li>)}</ul>
          </div>
        </div>
      );
    });
  } else if (kind === "line" || kind === "area") {
    const min = Math.min(0, ...data.flat().map((item) => item.value));
    const x = (label: string, index: number) => (labels.length < 2 ? 150 : 6 + ((single ? index : labels.indexOf(label)) / (labels.length - 1)) * 288);
    const y = (value: number) => 112 - ((value - min) / (max - min || 1)) * 104;
    body = (
      <>
        <div className="gx-plot">
          <svg className="gx-line" viewBox="0 0 300 120" role="img" aria-label={str(node.title ?? "Line chart")}>
            {data.map((items, i) => (
              <g key={i} style={{ color: palette[i % palette.length] }}>
                <polyline points={items.map((item, j) => `${x(item.label, j)},${y(item.value)}`).join(" ")} />
                {items.map((item, j) => <circle key={j} cx={x(item.label, j)} cy={y(item.value)} r="2.5"><title>{`${item.label}: ${item.value}`}</title></circle>)}
              </g>
            ))}
          </svg>
          <div className="gx-axis">{labels.map((label, i) => <span key={i}>{label}</span>)}</div>
        </div>
      </>
    );
  } else {
    body = labels.map((label, row) => (
      <div className="gx-bar-row" key={row}>
        <span>{label}</span>
        <div>{data.map((items, i) => {
          const item = single ? items[row] : items.find((entry) => entry.label === label);
          return item && (
            <div className="gx-bar" key={i}>
              <i style={{ width: `${(Math.abs(item.value) / max) * 80}%`, background: item.color ?? palette[i % palette.length] }} />
              <b>{item.value}{str(node.unit)}</b>
            </div>
          );
        })}</div>
      </div>
    ));
  }
  return <div><Title>{node.title}</Title>{legend}{body}</div>;
}

function Quiz({ node }: { node: Node }) {
  const [picked, setPicked] = useState<number>();
  const options = list(node.options).map((option) => (isObj(option) ? option : { label: str(option) }));
  const right = (i: number) => options[i].correct === true || node.answer === i || node.answer === options[i].label;
  const gradable = options.some((_, i) => right(i));
  return (
    <div>
      <Title>{node.title}</Title>
      <p>{str(node.question)}</p>
      {options.map((option, i) => (
        <button type="button" className="gx-option" key={i} aria-pressed={picked === i} onClick={() => setPicked(i)}>
          {str(option.label)}{picked === i && gradable ? (right(i) ? " ✓" : " ✗") : ""}
        </button>
      ))}
      {picked !== undefined && (options[picked].feedback || node.explanation) && <p className="gx-muted">{str(options[picked].feedback ?? node.explanation)}</p>}
    </div>
  );
}

const Tree = ({ items }: { items: unknown }) => (
  <ul className="gx-tree">{list(items).map((item, i) => {
    if (!isObj(item)) return <li key={i}>{str(item)}</li>;
    const name = str(item.name ?? item.label ?? item.title);
    const children = item.children ?? item.items;
    return <li key={i}>{children ? <details open><summary>{name}/</summary><Tree items={children} /></details> : name}</li>;
  })}</ul>
);

function Nodes({ items }: { items: unknown }) {
  return <>{list(items).map((item, i) => {
    if (!isObj(item)) return <p key={i}>{str(item)}</p>;
    const type = blockName(str(item.type));
    if (type) return <Block key={i} node={{ ...item, type }} />;
    const children = item.items ?? item.children;
    if (children) return <div key={i} className={item.type === "row" ? "gx-row" : "gx-stack"}><Title>{item.title}</Title><Nodes items={children} /></div>;
    const text = item.content ?? item.text ?? item.label;
    return text === undefined ? <Source key={i} node={item} /> : <p key={i}>{str(text)}</p>;
  })}</>;
}

function Post({ author, text, images, meta }: { author: unknown; text: unknown; images?: unknown; meta?: React.ReactNode }) {
  const person = isObj(author) ? author : { name: author };
  return (
    <article className="gx-post">
      <header><b>{str(person.name)}</b> <span className="gx-muted">{person.handle ? `@${str(person.handle).replace(/^@/, "")}` : str(person.headline)} {meta}</span></header>
      <p>{str(text)}</p>
      {list(images).map((image, i) => (imageSrc(image) ? <img key={i} src={imageSrc(image)} alt="" /> : <p key={i} className="gx-muted">[image] {str(image)}</p>))}
    </article>
  );
}

const Picture = ({ value }: { value: unknown }) => {
  const item = isObj(value) ? value : { src: value };
  return (
    <figure>
      {imageSrc(item.src) ? <img src={imageSrc(item.src)} alt={str(item.alt ?? item.label)} /> : <p className="gx-muted">{str(item.alt ?? item.src)}</p>}
      <figcaption>{[item.label, item.caption].filter(Boolean).map(str).join(" · ")}</figcaption>
    </figure>
  );
};

function Block({ node }: { node: Node }): React.ReactElement {
  if (!isDrawable(node)) return <Source node={node} />;
  switch (node.type) {
    case "table": return <Table node={node} />;
    case "chart": return <Chart node={node} />;
    case "quiz": return <Quiz node={node} />;
    case "stat": return (
      <div className={node.size === "hero" ? "gx-stat gx-large" : "gx-stat"}>
        <div className="gx-muted">{str(node.label ?? node.title)}</div><b>{str(node.value)}</b> <Delta value={node.delta} /><Spark values={node.spark} />
      </div>
    );
    case "hero": return (
      <div className="gx-hero">
        {node.label && <div className="gx-muted">{str(node.label)}</div>}
        {node.value !== undefined && <b>{str(node.value)}</b>} <Delta value={node.delta} />
        <Title>{node.title}</Title>{node.subtitle && <p>{str(node.subtitle)}</p>}<Spark values={node.spark} />
      </div>
    );
    case "progress": {
      const value = Math.max(0, Math.min(100, num(node.value)));
      return (
        <div>
          <div className="gx-between"><span>{str(node.label ?? node.title)}</span><span>{str(node.valueLabel ?? `${value}%`)}</span></div>
          <div className="gx-track" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${value}%` }} />{node.target !== undefined && <s style={{ left: `${num(node.target)}%` }} />}
          </div>
        </div>
      );
    }
    case "badge": return <span className="gx-badge" style={{ color: toneColor[node.tone] }}>{node.icon !== undefined && <i aria-hidden="true" className="gx-icon">{str(node.icon)}</i>} {str(node.label ?? node.text)}</span>;
    case "callout": return (
      <div className="gx-callout" role="note" style={{ borderLeftColor: toneColor[node.tone] ?? toneColor.info }}>
        <Title>{node.title}</Title><p>{str(node.content ?? node.text)}</p>
      </div>
    );
    case "steps":
    case "timeline": return (
      <div><Title>{node.title}</Title><ol className="gx-steps">{list(node.steps ?? node.items).map((item, i) => {
        const step = isObj(item) ? item : { title: item };
        const done = typeof node.current === "number" && i < node.current;
        return (
          <li key={i} aria-current={node.current === i ? "step" : undefined} data-done={done || undefined}>
            {step.time && <small className="gx-muted">{str(step.time)} </small>}<b>{str(step.title ?? step.label)}</b>
            {(step.desc ?? step.description ?? step.content) && <p>{str(step.desc ?? step.description ?? step.content)}</p>}
          </li>
        );
      })}</ol></div>
    );
    case "keyvalue": {
      const pairs = node.pairs ?? node.items;
      const entries = isObj(pairs) ? Object.entries(pairs).map(([key, value]) => ({ key, value })) : list(pairs);
      return (
        <div><Title>{node.title}</Title><dl>{entries.map((pair, i) => (
          <div key={i}><dt>{str(isObj(pair) ? pair.key ?? pair.label : i + 1)}</dt><dd>{str(isObj(pair) ? pair.value : pair)}</dd></div>
        ))}</dl></div>
      );
    }
    case "list": return (
      <div><Title>{node.title}</Title><ul>{list(node.items).map((item, i) => (
        <li key={i}>{isObj(item) && !item.type
          ? <><b>{str(item.title ?? item.label ?? item.name)}</b> {str(item.desc ?? item.description ?? item.content ?? item.value)}</>
          : isObj(item) ? <Nodes items={[item]} /> : str(item)}</li>
      ))}</ul></div>
    );
    case "code": return (
      <figure className="gx-source"><figcaption>{str(node.title ?? node.lang ?? node.language)}</figcaption><pre>{str(node.code ?? node.content ?? node.text)}</pre></figure>
    );
    case "json": return <figure className="gx-source"><figcaption>{str(node.title ?? "JSON")}</figcaption><pre>{str(node.value ?? node.data)}</pre></figure>;
    case "diff": return (
      <div><Title>{node.title}</Title>{list(node.diffs ?? node).filter(isObj).map((diff, i) => (
        <figure className="gx-source" key={i}><figcaption>{str(diff.path)}</figcaption><pre>
          {diff.oldText ? <del>{str(diff.oldText).replace(/^/gm, "- ")}{"\n"}</del> : null}
          {diff.newText ? <ins>{str(diff.newText).replace(/^/gm, "+ ")}</ins> : null}
        </pre></figure>
      ))}</div>
    );
    case "file-tree": return <div><Title>{node.title}</Title><Tree items={node.items} /></div>;
    case "accordion": return (
      <div><Title>{node.title}</Title>{list(node.items).map((item, i) => (
        <details key={i}><summary>{str(isObj(item) ? item.title ?? item.label : item)}</summary>
          {isObj(item) && <Nodes items={item.items ?? item.content ?? item.children} />}
        </details>
      ))}</div>
    );
    case "compare": return (
      <div><Title>{node.title}</Title><div className="gx-compare"><Picture value={node.before} /><Picture value={node.after} /></div></div>
    );
    case "carousel": return <div><Title>{node.title}</Title><div className="gx-carousel">{list(node.items).map((item, i) => <div key={i}><Nodes items={[item]} /></div>)}</div></div>;
    case "image-group": return <div><Title>{node.title}</Title><div className="gx-carousel">{list(node.items).map((item, i) => <Picture key={i} value={item} />)}</div></div>;
    case "avatar": return <span className="gx-avatar"><i style={{ background: node.color ?? palette[0] }}>{str(node.name).slice(0, 1)}</i>{str(node.name)}</span>;
    case "arrow": return <div className="gx-muted gx-center">{node.dir === "right" ? "→" : "↓"} {str(node.label)}</div>;
    case "spacer": return <div className="gx-spacer" />;
    case "blocks": return (
      <div><Title>{node.title}</Title>{list(node.rows).map((row, r) => (
        <div className="gx-blocks" key={r}>
          {isObj(row) && row.label && <span>{str(row.label)}</span>}
          {list(isObj(row) ? row.cells : row).map((cell, c) => (
            <b key={c} style={isObj(cell) ? { background: cell.color, color: toneColor[cell.tone] } : undefined}>
              {str(isObj(cell) ? cell.text : cell)}{isObj(cell) && cell.sub && <small>{str(cell.sub)}</small>}
            </b>
          ))}
        </div>
      ))}{node.caption && <p className="gx-muted">{str(node.caption)}</p>}</div>
    );
    case "link": return <p>{str(node.label)} {node.href && <code className="gx-select">{str(node.href)}</code>}</p>;
    case "copy": return <figure className="gx-source"><figcaption>{str(node.label)}</figcaption><pre className="gx-select">{str(node.text)}</pre></figure>;
    // An SVG loaded as an image cannot run scripts or load anything external.
    case "svg": return <figure><img alt={str(node.title ?? "diagram")} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(str(node.code).replace(/\p{Surrogate}/gu, "\uFFFD"))}`} /><figcaption>{str(node.title)}</figcaption></figure>;
    case "entity-card": return (
      <article className="gx-post">
        {imageSrc(node.image) && <img src={imageSrc(node.image)} alt={str(node.imageAlt)} />}
        <Title>{node.name}</Title>{node.description && <p>{str(node.description)}</p>}
        <dl>{list(node.metadata).filter(isObj).map((item, i) => <div key={i}><dt>{str(item.label)}</dt><dd>{str(item.value)}</dd></div>)}</dl>
        {node.href && <p className="gx-muted">{str(node.sourceLabel)} <code className="gx-select">{str(node.href)}</code></p>}
      </article>
    );
    case "x-post": return <>{list(node.posts).map((post, i) => {
      const item = isObj(post) ? post : { text: post };
      return <Post key={i} author={node.author} text={item.text} images={item.images} meta={`${str(node.timestamp)} ${str(item.text).length}/${num(node.limit) || 280}`} />;
    })}</>;
    case "linkedin-post": return <Post author={node.author} text={node.text} meta={str(node.timestamp)} />;
    case "popover": return <details><summary>{str(node.label ?? "说明")}</summary><p>{str(node.content)}</p></details>;
    case "breadcrumb": return <div className="gx-muted">{list(node.items).map((item) => str(isObj(item) ? item.label ?? item.title : item)).join(" / ")}</div>;
    default: return <Source node={node} />;
  }
}

/** One block that fails to draw shows its source instead of blanking the whole card. */
class BlockBoundary extends React.Component<{ node: Node }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Source node={this.props.node} /> : <Block node={this.props.node} />;
  }
}

export const blockComponent = createComponentImplementation(BlockApi, ({ props }) => (
  <div className="gx" style={props.weight ? { flex: props.weight } : undefined}><BlockBoundary node={props.spec as Node} /></div>
));

export const blockStyles = `
  .gx { min-width: 0; }
  .gx p, .gx ul, .gx ol, .gx dl, .gx figure { margin: 4px 0; }
  .gx-title { font-weight: 600; margin-bottom: 4px; }
  .gx-muted, .gx figcaption { color: var(--a2ui-text-caption-color); font-size: 0.85em; }
  .gx-center { text-align: center; }
  .gx-scroll { overflow-x: auto; }
  .gx table { border-collapse: collapse; width: 100%; }
  .gx th, .gx td { border: 1px solid var(--a2ui-color-border); padding: 5px 9px; text-align: left; }
  .gx tfoot td { font-weight: 600; }
  .gx th button { all: unset; cursor: pointer; font-weight: 600; }
  .gx th button:focus-visible { outline: 2px solid var(--a2ui-color-primary); }
  .gx pre { margin: 0; padding: 10px; overflow: auto; max-height: 320px; border: 1px solid var(--a2ui-color-border); border-radius: 8px; background: var(--a2ui-color-surface); font: 0.9em var(--font-mono, ui-monospace, monospace); white-space: pre-wrap; overflow-wrap: anywhere; }
  .gx del { color: #d64545; text-decoration: none; }
  .gx ins { color: #2f9e73; text-decoration: none; }
  .gx-select { user-select: all; }
  .gx-stat > b, .gx-hero > b { font-size: 1.6em; }
  .gx-large > b, .gx-hero > b { font-size: 2.2em; }
  .gx-delta { font-weight: 600; font-size: 0.9em; }
  .gx-spark { display: block; width: 100%; height: 24px; }
  .gx-spark polyline, .gx-line polyline { fill: none; stroke-width: 2; }
  .gx-spark polyline { stroke: var(--a2ui-color-primary); vector-effect: non-scaling-stroke; }
  .gx-plot { max-width: 400px; }
  .gx-line { display: block; width: 100%; height: auto; }
  .gx-line polyline { stroke: currentColor; }
  .gx-line circle { fill: currentColor; }
  .gx-axis, .gx-between { display: flex; justify-content: space-between; gap: 8px; }
  .gx-axis { font-size: 0.8em; color: var(--a2ui-text-caption-color); }
  .gx-legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 0.85em; }
  .gx i { display: inline-block; }
  .gx-legend i, .gx-donut li i { width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; }
  .gx-bar-row { display: grid; grid-template-columns: minmax(48px, 25%) 1fr; gap: 8px; align-items: center; margin: 3px 0; }
  .gx-bar { display: flex; align-items: center; gap: 6px; }
  .gx-bar i { height: 12px; min-width: 2px; border-radius: 3px; }
  .gx-bar b { font-size: 0.85em; font-weight: 500; }
  .gx-donut { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  .gx-donut svg { width: 120px; height: 120px; }
  .gx-donut circle { fill: none; stroke-width: 7; }
  .gx-donut ul { list-style: none; padding: 0; }
  .gx-track { position: relative; height: 8px; border-radius: 4px; background: var(--a2ui-color-border); }
  .gx-track i { display: block; height: 100%; border-radius: 4px; background: var(--a2ui-color-primary); }
  .gx-track s { position: absolute; top: -3px; width: 2px; height: 14px; background: currentColor; }
  .gx-badge { display: inline-block; padding: 1px 9px; border: 1px solid currentColor; border-radius: 999px; font-size: 0.85em; }
  .gx-badge .gx-icon { font-family: var(--a2ui-icon-font-family); font-style: normal; font-weight: normal; font-feature-settings: "liga"; line-height: 1; font-size: 1.05em; margin-right: 1px; vertical-align: -0.15em; }
  .gx-callout { border-left: 3px solid; padding: 6px 12px; background: var(--a2ui-color-surface); border-radius: 6px; white-space: pre-wrap; }
  .gx-steps li[aria-current] { color: var(--a2ui-color-primary); }
  .gx-steps li[data-done] > b::after { content: " ✓"; color: #2f9e73; }
  .gx dl > div { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--a2ui-color-border); padding: 3px 0; }
  .gx dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
  .gx-tree { list-style: none; padding-left: 14px; font-family: var(--font-mono, ui-monospace, monospace); }
  .gx-option { display: block; width: 100%; margin: 4px 0; padding: 7px 10px; text-align: left; font: inherit; cursor: pointer; color: inherit; background: transparent; border: 1px solid var(--a2ui-color-border); border-radius: 8px; }
  .gx-option[aria-pressed="true"] { border-color: var(--a2ui-color-primary); }
  .gx-compare, .gx-row { display: flex; flex-wrap: wrap; gap: 12px; }
  .gx-compare > *, .gx-row > * { flex: 1 1 180px; }
  .gx-carousel { display: flex; gap: 12px; overflow-x: auto; }
  .gx-carousel > * { flex: 0 0 min(260px, 85%); }
  .gx img { max-width: 100%; border-radius: 8px; }
  .gx-post { border: 1px solid var(--a2ui-color-border); border-radius: 10px; padding: 10px 12px; margin: 6px 0; }
  .gx-post p { white-space: pre-wrap; }
  .gx-avatar { display: inline-flex; align-items: center; gap: 6px; }
  .gx-avatar i { width: 24px; height: 24px; line-height: 24px; text-align: center; border-radius: 50%; color: #fff; font-style: normal; }
  .gx-spacer { height: 12px; }
  .gx-blocks { display: flex; gap: 4px; margin: 4px 0; align-items: stretch; }
  .gx-blocks b { flex: 1; text-align: center; border: 1px solid var(--a2ui-color-border); border-radius: 4px; padding: 4px; font-weight: 500; }
  .gx-blocks small { display: block; font-size: 0.75em; }
  .gx-hero { padding: 12px; border-radius: 10px; background: var(--a2ui-color-surface); }
`;
