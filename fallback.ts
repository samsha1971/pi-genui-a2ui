import { type Component, wrapTextWithAnsi } from "@earendil-works/pi-tui";

export class Fallback implements Component {
  private readonly text: string;
  private readonly done: () => void;
  private readonly instructions: string;

  constructor(text: string, done: () => void, instructions = "Press Enter or Esc to close and answer in the chat.") {
    this.text = text;
    this.done = done;
    this.instructions = instructions;
  }

  render(width: number): string[] {
    const text = this.text.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
    const lineWidth = Math.max(1, width - 2);
    return [
      ...wrapTextWithAnsi("A2UI card is unavailable in this interface.", lineWidth),
      ...wrapTextWithAnsi(text, lineWidth),
      ...wrapTextWithAnsi(this.instructions, lineWidth),
    ];
  }

  handleInput(data: string): void {
    if (data === "\r" || data === "\n" || data === "\x1b") this.done();
  }

  invalidate(): void {}
}
