// mise run examples: serves the repository through web-tooling's static server and prints the
// example pages' URLs, the components page and each component's specimen page, which load dist/,
// until Ctrl-C.

import { serve } from "@standards-lab/web-tooling/server.js";

import { served } from "../test/browser/support/served.ts";

const server = await serve(served);
for (const page of [
  "components",
  "status-badge",
  "entry",
  "pagination",
  "artifact-viewer",
  "chat-thread",
  "composer",
  "call-decisions",
  "upload-dropzone",
  "stage-timeline",
  "event-log",
  "search-results",
  "document-list",
  "drawer",
  "settings",
  "shortcuts",
]) {
  console.log(`${server.origin}/examples/${page}.html`);
}
process.once("SIGINT", async () => {
  await server.stop();
  process.exit(0);
});
