import React from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { A2uiSurface } from "@a2ui/react";
import { MessageProcessor } from "@a2ui/web_core";
import { injectBasicCatalogStyles, setMarkdownRenderer } from "@a2ui/web_core/catalogs/basic/v1";
import { checkInput, parseInputChecks, validateRegexCalls, type InputCheck } from "../checks.ts";
import { demoMessages } from "../demo.ts";
import { safeCatalog } from "../expressions.ts";
import { cardStyles } from "./card-style.ts";
import { renderSafeMarkdown } from "./markdown.ts";
import { enableModalTriggers } from "./modal.ts";

type Card = {
  el: HTMLElement;
  tool?: {
    name?: string;
    args?: { messages?: unknown[]; fallbackText?: string };
    status: "running" | "done" | "error";
    result?: { details?: { messages?: unknown[]; status?: string; action?: unknown }; content?: unknown };
  };
  props?: { messages?: unknown[] };
  colorScheme?: "light" | "dark";
  waiting: boolean;
  done(value: unknown): boolean;
  cancel(): boolean;
};

function statusMessage(card: Card, submitted: boolean): string {
  const status = card.tool?.result?.details?.status;
  if (status === "submitted") return "Submitted";
  if (card.tool?.status === "error") return "This interaction failed.";
  if (status === "cancelled") return "Cancelled";
  if (status === "interrupted") return "Interrupted";
  if (status === "timedOut") return "Timed out";
  if (status === "unavailable") return "Interactive UI unavailable.";
  if (submitted) return "Submitting...";
  return "Waiting for the interaction to open...";
}

function inputChecks(messages: unknown[]): { fields: Map<string, InputCheck[]>; buttons: Map<string, InputCheck[]> } {
  const fields = new Map<string, InputCheck[]>();
  const buttons = new Map<string, InputCheck[]>();
  for (const message of messages) {
    if (!message || typeof message !== "object") continue;
    let update: unknown;
    if ("createSurface" in message) update = message.createSurface;
    else if ("updateComponents" in message) update = message.updateComponents;
    if (!update || typeof update !== "object" || !("components" in update) || !Array.isArray(update.components)) continue;
    for (const component of update.components) {
      if (!component || typeof component !== "object" || typeof component.id !== "string") continue;
      fields.delete(component.id);
      buttons.delete(component.id);
      if (component["@checks"] === undefined) continue;
      if ("component" in component && component.component === "Button") {
        buttons.set(component.id, parseInputChecks(component["@checks"]));
        continue;
      }
      if (!component.value || typeof component.value !== "object" || typeof component.value["@path"] !== "string") {
        throw new Error("Checked input requires a data binding");
      }
      const path = component.value["@path"];
      fields.set(component.id, parseInputChecks(component["@checks"], path));
    }
  }
  return { fields, buttons };
}

export default function a2uiCard(initial: Card) {
  let card = initial;
  let submitted = false;
  let errorMessage = "";
  let validationError = "";
  const details = initial.tool?.result?.details;
  const messages = details?.messages
    ?? initial.tool?.args?.messages
    ?? (initial.tool?.name === "a2ui_demo" ? demoMessages : undefined)
    ?? initial.props?.messages;
  if (!Array.isArray(messages)) throw new Error("Missing A2UI messages");
  validateRegexCalls(messages);
  const { fields, buttons } = inputChecks(messages);
  setMarkdownRenderer(renderSafeMarkdown);
  injectBasicCatalogStyles();
  const processor = new MessageProcessor([safeCatalog], (action) => {
    if (!card.waiting || submitted) return;
    for (const checks of [...fields.values(), buttons.get(action.sourceComponentId) ?? []]) {
      for (const check of checks) {
        const error = checkInput(check, (path) => surfaces[0].dataModel.get(path));
        if (error !== undefined) {
          validationError = error || "Invalid value.";
          render();
          return;
        }
      }
    }
    validationError = "";
    if (card.done({ version: "1.0", action })) {
      submitted = true;
      pauseMedia();
      closeModals();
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
  const disposeModalTriggers = enableModalTriggers(card.el);
  function pauseMedia() {
    card.el.querySelectorAll("audio, video").forEach((element) => (element as HTMLMediaElement).pause());
  }
  function closeModals() {
    card.el.querySelectorAll<HTMLDialogElement>("a2ui-modal dialog[open]").forEach((dialog) => dialog.close());
  }
  function render() {
    const result = card.tool?.result?.details;
    const displayOnly = result?.status === "rendered";
    const dialogContents = card.el.querySelectorAll("a2ui-modal dialog[open] .a2ui-modal-content");
    const dialogContent = dialogContents.item(dialogContents.length - 1);
    const alerts = <>{errorMessage && <p role="alert">{errorMessage}</p>}{validationError && <p role="alert">{validationError}</p>}</>;
    root.render(
      <div className="a2ui-shell" data-color-scheme={card.colorScheme}>
        <style>{cardStyles}</style>
        <div inert={!displayOnly && (!card.waiting || submitted)} onInput={() => {
          if (validationError) {
            validationError = "";
            render();
          }
        }}>
          <A2uiSurface surface={surfaces[0]} />
        </div>
        {dialogContent ? createPortal(alerts, dialogContent) : alerts}
        {card.waiting && !submitted
          ? <button type="button" className="a2ui-cancel" onClick={() => card.cancel()}>Cancel</button>
          : !displayOnly && <p role="status">{statusMessage(card, submitted)}</p>}
        {result?.status === "submitted" && <details><summary>Submitted action</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(result.action, null, 2)}</pre></details>}
      </div>,
    );
  }
  render();
  return {
    update(next: Card) {
      card = next;
      if (!card.waiting && card.tool?.result?.details?.status !== "rendered") {
        pauseMedia();
        closeModals();
      }
      render();
    },
    dispose() {
      pauseMedia();
      disposeModalTriggers();
      root.unmount();
      errorSubscription.unsubscribe();
      processor.dispose();
    },
  };
}
