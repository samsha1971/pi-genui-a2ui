import type { Component } from "@earendil-works/pi-tui";

export class Fallback implements Component {
  private readonly text: string;
  private readonly done: () => void;

  constructor(text: string, done: () => void) {
    this.text = text;
    this.done = done;
  }

  render(width: number): string[] {
    const text = this.text.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
    const lineWidth = Math.max(10, width - 2);
    const lines: string[] = [];
    for (let i = 0; i < text.length; i += lineWidth) lines.push(text.slice(i, i + lineWidth));
    return [
      "A2UI card is unavailable in this interface.",
      ...lines,
      "Press Enter or Esc to close and answer in the chat.",
    ];
  }

  handleInput(data: string): void {
    if (data === "\r" || data === "\n" || data === "\x1b") this.done();
  }

  invalidate(): void {}
}
