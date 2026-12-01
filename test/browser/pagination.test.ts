import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { assertHeld, measureHeld } from "./support/held.ts";
import { served } from "./support/served.ts";

describe("pagination", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/pagination.js");
      await import("/dist/entry.js");
      window.mount = async (fields, slotted) => {
        const pagination = Object.assign(document.createElement("sl-pagination"), fields);
        for (const name of ["terms.md", "retainer.docx", "interview-notes.txt", "brief.pdf"]) {
          const entry = document.createElement("sl-entry");
          entry.item = { id: name, name, status: "available", updated_at: "2026-10-27T11:12:44Z", size: 3120, content_type: "text/plain" };
          pagination.append(entry);
        }
        if (slotted) {
          const before = Object.assign(document.createElement("p"), { slot: "before" });
          before.textContent = "Before the entries.";
          pagination.append(before);
        }
        document.querySelector("main").replaceChildren(pagination);
        await pagination.updateComplete;
        await Promise.all([...pagination.children].map((child) => child.updateComplete));
      };
    })`);
  });
  after(async () => {
    await browser?.close();
    await server?.stop();
  });

  const paging = { page: 1, size: 4, total: 9, pageSizes: [4, 8] };

  test("held shorter than its content, the entries scroll between the summary and the controls, which stay in view; unheld, it is as tall as its content", async () => {
    await page.evaluate(`window.mount(${JSON.stringify(paging)}, false)`);
    const held = await measureHeld(
      page,
      "sl-pagination",
      ".page",
      [".summary", ".pagination"],
      "sl-entry",
    );
    assertHeld(held, "the pagination");
  });

  test("a child in the before slot sits between the summary and the entries, outside the scrolled page, and stays in view", async () => {
    await page.evaluate(`window.mount(${JSON.stringify(paging)}, true)`);
    const fixed = [".summary", ".before", ".pagination"];
    const held = await measureHeld(page, "sl-pagination", ".page", fixed, "sl-entry");
    assertHeld(held, "the pagination with a before child");
    const [summary, slot] = held.held.fixed.map(([, box]) => box);
    assert.ok(summary[1] <= slot[0] && slot[1] <= held.held.region[0], "summary, before, page");
    const scrolled: { before: number[]; after: number[]; summary: number; page: number } =
      await page.evaluate(`(() => {
        const pagination = document.querySelector("sl-pagination");
        pagination.style.blockSize = "${(held.held.host[1] - held.held.host[0]).toString()}px";
        const child = pagination.querySelector("[slot=before]");
        const region = pagination.shadowRoot.querySelector(".page");
        const box = () => [child.getBoundingClientRect().top, child.getBoundingClientRect().bottom];
        const before = box();
        region.scrollTop = region.scrollHeight;
        return {
          before,
          after: box(),
          summary: pagination.shadowRoot.querySelector(".summary").getBoundingClientRect().bottom,
          page: region.getBoundingClientRect().top,
        };
      })()`);
    const [top, bottom] = scrolled.before;
    assert.ok(top >= scrolled.summary && bottom <= scrolled.page, "summary, the child, the page");
    assert.deepEqual(scrolled.after, scrolled.before, "the child stays put as the entries scroll");
  });
});
