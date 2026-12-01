import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { launch, SETTLED, until } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { served } from "./support/served.ts";

interface Opened {
  dialog: string;
  open: boolean;
  modal: boolean;
  expected: string;
  heading: boolean;
  tabindex: string | null;
  active: string;
  same: boolean;
  close: boolean;
}

const NARROW = { width: 390, height: 800 };

const pages = readdirSync(join(import.meta.dirname, "../../examples"))
  .filter((file) => file.endsWith(".html"))
  .map((file) => file.slice(0, -".html".length))
  .sort();

const DIALOGS = `[...document.querySelectorAll("dialog, sl-drawer")]`;

const SURFACE = `(host) => host.localName === "sl-drawer"
  ? host.shadowRoot.querySelector("dialog")
  : host`;

const OPEN = `(host) => {
  const opener = host.id === ""
    ? null
    : document.querySelector(host.localName === "sl-drawer"
      ? \`[aria-controls="\${host.id}"]\`
      : \`[commandfor="\${host.id}"][command="show-modal"]\`);
  if (opener) opener.click();
  else if (host.localName === "sl-drawer") host.show();
  else host.showModal();
}`;

const READ = `(host) => {
  const surface = (${SURFACE})(host);
  const kids = (node) => {
    if (node.shadowRoot) return [...node.shadowRoot.children];
    if (node instanceof HTMLSlotElement) {
      const assigned = node.assignedElements({ flatten: true });
      return assigned.length > 0 ? assigned : [...node.children];
    }
    return [...node.children];
  };
  const walk = function* (node) {
    for (const child of kids(node)) {
      yield child;
      yield* walk(child);
    }
  };
  const CONTROL = [
    "input:not([type=hidden], [type=button], [type=submit], [type=reset], [type=image])",
    "select",
    "textarea",
    "[contenteditable=''], [contenteditable=true], [contenteditable=plaintext-only]",
    "[role=textbox], [role=searchbox], [role=combobox], [role=radio], [role=treeitem]",
  ].join(", ");
  const usable = (el) => el.matches(CONTROL) && !el.matches(":disabled") && el.checkVisibility();
  const first = [...walk(surface)].find(usable);
  const chosen = (el) => {
    if (el instanceof HTMLInputElement && el.type === "radio" && el.name !== "") {
      const group = [...el.getRootNode().querySelectorAll("input[type=radio]")]
        .filter((radio) => radio.name === el.name && radio.form === el.form);
      return group.find((radio) => radio.checked) ?? el;
    }
    if (el.matches("[role=treeitem]")) {
      const tree = el.closest("[role=tree]");
      return tree?.querySelector("[role=treeitem][tabindex='0']") ?? el;
    }
    return el;
  };
  const root = surface.getRootNode();
  const labelled = surface.getAttribute("aria-labelledby");
  const heading = (labelled && root.getElementById(labelled.split(" ")[0]))
    || [...walk(surface)].find((el) => el.matches("h1, h2, h3, h4, h5, h6"));
  const expected = first ? chosen(first) : heading;
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  const name = (el) => {
    if (!el) return "nothing";
    const host = el.getRootNode().host;
    const own = el.localName + (el.id ? "#" + el.id : "")
      + (el.getAttribute("name") ? "[name=" + el.getAttribute("name") + "]" : "")
      + (el.value && el.type === "radio" ? "[value=" + el.value + "]" : "");
    return host ? host.localName + " " + own : own;
  };
  const text = (el) => (el?.getAttribute("aria-label") ?? el?.textContent ?? "").trim();
  return {
    dialog: name(host),
    open: surface.open,
    modal: surface.matches(":modal"),
    expected: name(expected),
    heading: !first,
    tabindex: heading?.getAttribute("tabindex") ?? null,
    active: name(active),
    same: active === expected,
    close: active?.getAttribute("command") === "close" || /^Close\\b/.test(text(active)),
  };
}`;

const found: string[] = [];

describe(
  "every example dialog opens its focus where the dialog's purpose starts",
  { timeout: 60_000 },
  () => {
    let server: Server;
    let browser: Browser;
    before(async () => {
      server = await serve(served);
      browser = await launch();
    });
    after(async () => {
      await browser?.close();
      await server?.stop();
    });

    async function load(name: string): Promise<Page> {
      const page = await browser.open(`${server.origin}/examples/${name}.html`);
      await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
      await page.cdp("Emulation.setDeviceMetricsOverride", {
        ...NARROW,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await until(page, `innerWidth === ${NARROW.width}`);
      await page.evaluate(`Promise.all([...new Set([...document.querySelectorAll("*")]
      .map((el) => el.localName).filter((tag) => tag.includes("-")))]
      .map((tag) => customElements.whenDefined(tag)))`);
      await page.evaluate(SETTLED);
      return page;
    }

    for (const name of pages) {
      test(`on the ${name} page, each dialog, opened as the page opens it, focuses its first control that edits or chooses, or else its heading, held out of the Tab order, and never Close`, async () => {
        const page = await load(name);
        try {
          const count: number = await page.evaluate(`${DIALOGS}.length`);
          for (let index = 0; index < count; index++) {
            const host = `${DIALOGS}[${index}]`;
            await page.evaluate(`(${OPEN})(${host})`);
            await until(page, `(${SURFACE})(${host})?.open`);
            await page.evaluate(SETTLED);
            const opened: Opened = await page.evaluate(`(${READ})(${host})`);
            found.push(`${name} ${opened.dialog}`);
            assert.equal(opened.open && opened.modal, true, `${opened.dialog} opens as a modal`);
            assert.equal(
              opened.close,
              false,
              `${opened.dialog} opens on ${opened.active}, a Close`,
            );
            assert.equal(
              opened.same,
              true,
              `${opened.dialog} opens on ${opened.active}, not ${opened.expected}`,
            );
            if (opened.heading) {
              assert.equal(opened.tabindex, "-1", `${opened.dialog}'s heading takes tabindex="-1"`);
            }
            await page.evaluate(`${host}.close()`);
            await until(page, `!(${SURFACE})(${host}).open`);
          }
        } finally {
          await page.close();
        }
      });
    }

    test("the pages hold native dialogs and drawers, so the cases above check some of each", () => {
      assert.ok(
        found.some((dialog) => / dialog#/.test(dialog)),
        `native dialogs found: ${found.join(", ")}`,
      );
      assert.ok(
        found.some((dialog) => / sl-drawer#/.test(dialog)),
        `drawers found: ${found.join(", ")}`,
      );
    });
  },
);
