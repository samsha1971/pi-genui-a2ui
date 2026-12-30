import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { A2uiSurface } from "@a2ui/react";
import { MessageProcessor } from "@a2ui/web_core";
import { injectBasicCatalogStyles, setMarkdownRenderer } from "@a2ui/web_core/catalogs/basic/v1";
import { checkInput, parseInputChecks, validateRegexCalls, type InputCheck } from "../checks.ts";
import { demoMessages } from "../demo.ts";
import { safeCatalog } from "../expressions.ts";
import { translateArguments } from "../translate.ts";
import { withoutBlockSpecs } from "../blocks.ts";
import { blockComponent, blockStyles } from "./blocks.tsx";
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
  locale?: string;
  waiting: boolean;
  done(value: unknown): boolean;
  cancel(): boolean;
};

function cancelLabel(card: Card): string {
  const locale = card.locale || card.el.ownerDocument.documentElement.lang;
  switch (locale.toLowerCase().split("-")[0]) {
    case "zh": return "取消";
    case "ko": return "취소";
    case "ru": return "Отмена";
    case "ar": return "إلغاء";
    default: return "Cancel";
  }
}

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

function mountCard(initial: Card) {
  let card = initial;
  let submitted = false;
  let errorMessage = "";
  let validationError = "";
  const details = initial.tool?.result?.details;
  // While a call is waiting the card only has the raw arguments, so translate them as the extension did.
  const args = initial.tool?.name === "a2ui_show" || initial.tool?.name === "a2ui_render" ? initial.tool.args : undefined;
  const messages = details?.messages
    ?? (args ? translateArguments(args, initial.tool?.name === "a2ui_show").messages : initial.tool?.args?.messages)
    ?? (initial.tool?.name === "a2ui_demo" ? demoMessages : undefined)
    ?? initial.props?.messages;
  if (!Array.isArray(messages) || !messages.length) throw new Error("Missing A2UI messages");
  const shown = JSON.stringify(messages);
  validateRegexCalls(messages.map(withoutBlockSpecs));
  const { fields, buttons } = inputChecks(messages);
  setMarkdownRenderer(renderSafeMarkdown);
  injectBasicCatalogStyles();
  const catalog = safeCatalog.copyWith({
    components: [...[...safeCatalog.components.values()].filter((component) => component.name !== "Block"), blockComponent as never],
  });
  const processor = new MessageProcessor([catalog], (action) => {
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
  card.el.style.height = "auto";
  card.el.style.maxHeight = "none";
  card.el.style.overflow = "visible";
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
    const cancel = card.waiting && !submitted ? cancelLabel(card) : undefined;
    const dialogContents = card.el.querySelectorAll("a2ui-modal dialog[open] .a2ui-modal-content");
    const dialogContent = dialogContents.item(dialogContents.length - 1);
    const alerts = <>{errorMessage && <p role="alert">{errorMessage}</p>}{validationError && <p role="alert">{validationError}</p>}</>;
    root.render(
      <div className="a2ui-shell" data-color-scheme={card.colorScheme}>
        <style>{cardStyles + blockStyles}</style>
        {cancel && <button type="button" className="a2ui-cancel" aria-label={cancel} title={cancel} onClick={() => card.cancel()}>×</button>}
        <div inert={!displayOnly && (!card.waiting || submitted)} onInput={() => {
          if (validationError) {
            validationError = "";
            render();
          }
        }}>
          <A2uiSurface surface={surfaces[0]} />
        </div>
        {dialogContent ? createPortal(alerts, dialogContent) : alerts}
        {!cancel && !displayOnly && <p role="status">{statusMessage(card, submitted)}</p>}
        {result?.status === "submitted" && <details><summary>Submitted action</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(result.action, null, 2)}</pre></details>}
      </div>,
    );
  }
  render();
  return {
    shown,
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

export default function a2uiCard(initial: Card) {
  let mounted: ReturnType<typeof mountCard> | undefined;
  // A display call completes at once, so wait for the server's (possibly repaired) messages
  // rather than preview raw arguments that may not render.
  const show = (card: Card) => {
    if (card.tool?.name === "a2ui_render" && !card.tool.result) {
      // An aborted call ends without a result.
      card.el.textContent = card.tool.status === "running" ? "Rendering…" : "This card was not rendered.";
      return;
    }
    card.el.textContent = "";
    mounted = mountCard(card);
  };
  show(initial);
  return {
    update(next: Card) {
      if (!mounted) {
        show(next);
        return;
      }
      // The server's result wins if it differs from what was drawn from the raw arguments.
      const final = next.tool?.result?.details?.messages;
      if (final && JSON.stringify(final) !== mounted.shown) {
        mounted.dispose();
        mounted = mountCard(next);
      } else mounted.update(next);
    },
    dispose() {
      mounted?.dispose();
    },
  };
}
