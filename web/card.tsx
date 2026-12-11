import React from "react";
import { createRoot } from "react-dom/client";
import { A2uiSurface } from "@a2ui/react";
import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog, injectBasicCatalogStyles, setMarkdownRenderer } from "@a2ui/web_core/catalogs/basic/v1";

type Card = {
  el: HTMLElement;
  tool: {
    args?: { messages?: unknown[]; fallbackText?: string };
    status: "running" | "done" | "error";
    result?: { details?: { messages?: unknown[]; status?: string; action?: unknown }; content?: unknown };
  };
  waiting: boolean;
  done(value: unknown): boolean;
  cancel(): boolean;
};

const escapeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export default function a2uiCard(initial: Card) {
  let card = initial;
  let submitted = false;
  let errorMessage = "";
  const details = initial.tool.result?.details;
  const messages = details?.messages ?? initial.tool.args?.messages;
  if (!Array.isArray(messages)) throw new Error("Missing A2UI messages");
  setMarkdownRenderer(async (text) => escapeText(text));
  injectBasicCatalogStyles();
  const processor = new MessageProcessor([basicCatalog], (action) => {
    if (!card.waiting || submitted) return;
    if (card.done({ version: "1.0", action })) {
      submitted = true;
    } else {
      errorMessage = "The A2UI action could not be submitted. Please retry or cancel.";
    }
    render();
  });
  const errors = processor.processMessagesWithErrors(messages);
  if (errors.length) {
    processor.dispose();
    throw new Error(`A2UI rendering error: ${JSON.stringify(errors[0])}`);
  }
  const surfaces = Array.from(processor.getSurfaces().values());
  if (surfaces.length !== 1) {
    processor.dispose();
    throw new Error("Expected one A2UI surface");
  }
  const errorSubscription = surfaces[0].onError.subscribe((error) => {
    errorMessage = `${error.code}: ${error.message}`;
    render();
  });
  const root = createRoot(card.el);
  function render() {
    const result = card.tool.result?.details;
    root.render(
      <div>
        <div inert={!card.waiting || submitted}>
          <A2uiSurface surface={surfaces[0]} />
        </div>
        {errorMessage && <p role="alert">{errorMessage}</p>}
        {card.waiting && !submitted
          ? <button type="button" onClick={() => card.cancel()} style={{ marginTop: 12 }}>Cancel</button>
          : <p role="status">{result?.status === "submitted" ? "Submitted" : card.tool.status === "error" ? "This interaction failed." : result?.status === "cancelled" ? "Cancelled" : result?.status === "interrupted" ? "Interrupted" : result?.status === "unavailable" ? "Interactive UI unavailable." : submitted ? "Submitting..." : "Waiting for the interaction to open..."}</p>}
        {result?.status === "submitted" && <details><summary>Submitted action</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(result.action, null, 2)}</pre></details>}
      </div>,
    );
  }
  render();
  return {
    update(next: Card) {
      card = next;
      render();
    },
    dispose() {
      root.unmount();
      errorSubscription.unsubscribe();
      processor.dispose();
    },
  };
}
