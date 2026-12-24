import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { demoMessages } from "../demo.ts";
import { translateArguments } from "../translate.ts";
import { blockEdgeMessages, blockMessages, looseMessages } from "./example.mjs";

const paths = new Map([
  ["/", ["test/browser-fixture.html", "text/html"]],
  ["/example.mjs", ["test/example.mjs", "text/javascript"]],
  ["/card.js", ["web/card.js", "text/javascript"]],
]);
export function createFixtureServer() {
  return createServer(async (req, res) => {
  if (req.url === "/demo.json") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(demoMessages));
    return;
  }
  if (req.url === "/loose.json") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(translateArguments({ messages: looseMessages }, true).messages));
    return;
  }
  if (req.url === "/blocks.json") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(translateArguments({ messages: blockMessages }, false).messages));
    return;
  }
  if (req.url === "/blocks-edge.json") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(translateArguments({ messages: blockEdgeMessages }, false).messages));
    return;
  }
  if (req.url === "/fallback-question.json") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(translateArguments({ fallbackText: "What should we call the project?" }, true).messages));
    return;
  }
  const entry = paths.get(req.url);
  if (!entry) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(`../${entry[0]}`, import.meta.url));
    res.writeHead(200, { "content-type": entry[1] }).end(body);
  } catch (error) {
    console.error(error);
    res.writeHead(500).end();
  }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createFixtureServer().listen(0, "127.0.0.1", function () {
    console.log(`http://127.0.0.1:${this.address().port}/`);
  });
}
