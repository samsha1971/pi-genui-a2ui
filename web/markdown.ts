import { renderMarkdown } from "@a2ui/markdown-it";

export async function renderSafeMarkdown(text: string): Promise<string> {
  const document = new DOMParser().parseFromString(await renderMarkdown(text), "text/html");
  for (const link of document.querySelectorAll("a")) {
    link.replaceWith(...link.childNodes);
  }
  for (const image of document.querySelectorAll("img")) {
    image.replaceWith(document.createTextNode(image.alt));
  }
  return document.body.innerHTML;
}
