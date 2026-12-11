export function enableModalTriggers(root: HTMLElement): () => void {
  function refreshTriggers(): void {
    for (const trigger of root.querySelectorAll<HTMLElement>("a2ui-modal .a2ui-modal-trigger")) {
      const buttons = trigger.querySelectorAll<HTMLButtonElement>("button");
      if (!buttons.length) {
        trigger.tabIndex = 0;
        trigger.setAttribute("role", "button");
      } else {
        trigger.removeAttribute("tabindex");
        trigger.removeAttribute("role");
      }
      const open = Boolean(trigger.closest("a2ui-modal")?.querySelector("dialog[open]"));
      for (const control of buttons.length ? buttons : [trigger]) {
        control.setAttribute("aria-haspopup", "dialog");
        control.setAttribute("aria-expanded", String(open));
      }
    }
  }

  function onClick(event: MouseEvent): void {
    if (!(event.target instanceof Element)) return;
    const trigger = event.target.closest<HTMLElement>("a2ui-modal .a2ui-modal-trigger");
    if (!trigger || event.target === trigger || !root.contains(trigger)) return;
    event.preventDefault();
    event.stopPropagation();
    trigger.click();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!(event.target instanceof HTMLElement) || !event.target.matches("a2ui-modal .a2ui-modal-trigger[role=button]")) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.target.click();
  }

  root.addEventListener("click", onClick, true);
  root.addEventListener("keydown", onKeyDown);
  const observer = new MutationObserver(refreshTriggers);
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  refreshTriggers();
  return () => {
    observer.disconnect();
    root.removeEventListener("click", onClick, true);
    root.removeEventListener("keydown", onKeyDown);
  };
}
