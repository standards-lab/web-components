import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { launch, SETTLED, until } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { served } from "./support/served.ts";

interface Row {
  key: string;
  legend: string;
  options: string[];
  checked: string | null;
}

interface Change {
  target: string;
  bubbles: boolean;
  composed: boolean;
}

const FIXTURE = "/test/fixtures/settings.html";
const SHADOW = `document.querySelector("sl-settings").shadowRoot`;
const SETTINGS = `document.querySelector("#settings")`;
const HELP = `document.querySelector("#help")`;
const PREFERENCES = "web-foundation.preferences";
const KEYS_STORAGE = "web-foundation.keys";
const SWITCH_LABEL = "Character-key shortcuts (combinations with Control, Alt, or Meta stay on)";

const KEYS = {
  h: { key: "h", code: "KeyH", windowsVirtualKeyCode: 72, text: "h" },
  j: { key: "j", code: "KeyJ", windowsVirtualKeyCode: 74, text: "j" },
  k: { key: "k", code: "KeyK", windowsVirtualKeyCode: 75, text: "k" },
  l: { key: "l", code: "KeyL", windowsVirtualKeyCode: 76, text: "l" },
  p: { key: "p", code: "KeyP", windowsVirtualKeyCode: 80, text: "p" },
  s: { key: "s", code: "KeyS", windowsVirtualKeyCode: 83, text: "s" },
  "?": { key: "?", code: "Slash", windowsVirtualKeyCode: 191, modifiers: 8, text: "?" },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  "Control+k": { key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 },
  "Alt+l": { key: "l", code: "KeyL", windowsVirtualKeyCode: 76, modifiers: 1 },
};

async function press(page: Page, name: keyof typeof KEYS): Promise<void> {
  const { text, ...key } = { text: undefined, ...KEYS[name] };
  await page.cdp("Input.dispatchKeyEvent", {
    type: text === undefined ? "rawKeyDown" : "keyDown",
    ...key,
    ...(text === undefined ? {} : { text, unmodifiedText: text }),
  });
  await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...key });
}

const rows = (page: Page): Promise<Row[]> =>
  page.evaluate(`[...${SHADOW}.querySelectorAll(".theme-menu-row")].map((row) => ({
    key: row.dataset.section,
    legend: row.querySelector("legend").textContent.trim(),
    options: [...row.querySelectorAll("input")].map((radio) => radio.value),
    checked: row.querySelector(":checked")?.value ?? null,
  }))`);

const checked = async (page: Page): Promise<Record<string, string | null>> =>
  Object.fromEntries((await rows(page)).map((row) => [row.key, row.checked]));

const root = (page: Page): Promise<Record<string, string | null>> =>
  page.evaluate(`(() => {
    const el = document.documentElement;
    return {
      color: el.getAttribute("data-palette"),
      scheme: el.getAttribute("data-scheme"),
      space: el.getAttribute("data-space"),
      type: el.getAttribute("data-type"),
      codeLines: el.getAttribute("data-code-lines"),
    };
  })()`);

const stored = (page: Page): Promise<Record<string, string> | null> =>
  page.evaluate(`window.preferences.read()`);

const keySettings = (page: Page): Promise<{ enabled: boolean; wait: number }> =>
  page.evaluate(`window.keys.settings()`);

const storedKeys = (page: Page): Promise<Record<string, unknown> | null> =>
  page.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(KEYS_STORAGE)}) ?? "null")`);

const rendered = (page: Page): Promise<unknown> =>
  page.evaluate(`document.querySelector("sl-settings").updateComplete`);

const focusedRow = (page: Page): Promise<{ key: string; value: string } | null> =>
  page.evaluate(`(() => {
    const el = ${SHADOW}.activeElement;
    const row = el?.closest(".theme-menu-row");
    return row ? { key: row.dataset.section, value: el.value } : null;
  })()`);

const listen = (page: Page): Promise<void> =>
  page.evaluate(`document.addEventListener("change", (event) =>
    (window.changes ??= []).push({
      target: event.target.localName,
      bubbles: event.bubbles,
      composed: event.composed,
    }))`);

const changes = (page: Page): Promise<Change[]> => page.evaluate(`window.changes ?? []`);

interface Placed {
  host: number;
  rows: { left: number; right: number; top: number; bottom: number };
  preview: { left: number; right: number; top: number; bottom: number };
  outside: string[];
  overflowing: string[];
}

const place = (page: Page, inlineSize: string): Promise<Placed> =>
  page.evaluate(`(async () => {
    const host = document.querySelector("sl-settings");
    const box = document.createElement("div");
    box.style.inlineSize = ${JSON.stringify(inlineSize)};
    document.body.append(box);
    box.append(host);
    await host.updateComplete;
    const bounds = host.getBoundingClientRect();
    const rect = (el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const name = (el) => el.localName + (el.className ? "." + el.className : "");
    const drawn = [...${SHADOW}.querySelectorAll("*")].filter((el) => el.checkVisibility() &&
      el.getBoundingClientRect().width > 1);
    return {
      host: bounds.width,
      rows: rect(${SHADOW}.querySelector(".theme-menu-rows")),
      preview: rect(${SHADOW}.querySelector(".theme-menu-preview")),
      outside: drawn.filter((el) => {
        const { left, right } = el.getBoundingClientRect();
        return left < bounds.left - 0.5 || right > bounds.right + 0.5;
      }).map(name),
      overflowing: [host, ...drawn].filter((el) => el.scrollWidth > el.clientWidth + 1 &&
        getComputedStyle(el).display !== "inline").map(name),
    };
  })()`);

const intersect = ({ rows, preview }: Placed): boolean =>
  rows.left < preview.right &&
  preview.left < rows.right &&
  rows.top < preview.bottom &&
  preview.top < rows.bottom;

const HOST: Change = { target: "sl-settings", bubbles: true, composed: true };

async function openSettings(page: Page): Promise<void> {
  await page.evaluate(
    `document.querySelector('[commandfor="settings"][command="show-modal"]').click()`,
  );
  await until(page, `${SETTINGS}.open`);
  await until(
    page,
    `${SHADOW}.activeElement?.closest(".theme-menu-row")?.dataset.section === "color"`,
  );
}

async function arrow(page: Page, key: string, delta: number): Promise<void> {
  await page.evaluate(
    `${SHADOW}.querySelector('[data-section="${key}"] [data-step="${delta}"]').click()`,
  );
  await rendered(page);
}

describe("sl-settings", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open("about:blank");
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await page.goto(`${server.origin}${FIXTURE}`);
    await page.evaluate(`localStorage.clear()`);
    await page.goto(`${server.origin}${FIXTURE}`);
    await page.evaluate(`window.ready.then(() => ${SETTLED})`);
  });

  test("the rows list the registry's names and SCHEMES, checked at what applies", async () => {
    const registry: { profiles: Record<string, string[]>; defaults: Record<string, string> } =
      await page.evaluate(`(async () => {
        const registry = await import("@standards-lab/web-foundation/registry.js");
        return {
          profiles: Object.fromEntries(registry.FACETS.map((facet) => [facet, registry.profiles(facet)])),
          defaults: registry.DEFAULTS,
        };
      })()`);
    const { profiles, defaults } = registry;
    assert.deepEqual(await rows(page), [
      { key: "color", legend: "Color", options: profiles.color, checked: defaults.color },
      { key: "scheme", legend: "Scheme", options: ["system", "light", "dark"], checked: "system" },
      { key: "space", legend: "Space", options: profiles.space, checked: defaults.space },
      { key: "type", legend: "Type", options: profiles.type, checked: defaults.type },
      {
        key: "codeLines",
        legend: "Code lines",
        options: ["wrap", "scroll"],
        checked: "wrap",
      },
    ]);
    assert.ok(profiles.color.length > 2, "the full entry registers several palettes");
    assert.deepEqual(await page.evaluate(`window.errors`), []);
  });

  test("each row's arrows step it, wrapping, applied and stored at once, each step a change at the host", async () => {
    const before = await checked(page);
    await listen(page);
    const all = await rows(page);
    for (const row of all) {
      const at = row.options.indexOf(row.checked!);
      await arrow(page, row.key, 1);
      const next = row.options[(at + 1) % row.options.length];
      assert.equal((await checked(page))[row.key], next, `${row.key}: ▶ checks the next`);
      assert.equal((await root(page))[row.key], next, `${row.key}: applied to the root`);
      assert.equal((await stored(page))?.[row.key], next, `${row.key}: stored at once`);
      await arrow(page, row.key, -1);
      await arrow(page, row.key, -1);
      const previous = row.options[(at - 1 + row.options.length) % row.options.length];
      assert.equal((await checked(page))[row.key], previous, `${row.key}: ◀ wraps to the last`);
      assert.equal((await stored(page))?.[row.key], previous, `${row.key}: stored at once`);
      await arrow(page, row.key, 1);
    }
    assert.deepEqual(await stored(page), before);
    assert.deepEqual(
      await root(page),
      { ...before, scheme: null, codeLines: null },
      "system leaves data-scheme off, and wrap data-code-lines",
    );
    assert.deepEqual(await changes(page), Array(all.length * 4).fill(HOST));
  });

  test("a row at a name the page didn't register steps to the last option with H's arrow, the first with L's", async () => {
    const [{ options }] = await rows(page);
    for (const [delta, value] of [
      [-1, options.at(-1)],
      [1, options[0]],
    ] as const) {
      await page.evaluate(`document.documentElement.setAttribute("data-palette", "elsewhere");
        document.dispatchEvent(new Event("change"))`);
      await rendered(page);
      assert.equal((await rows(page))[0].checked, null);
      await arrow(page, "color", delta);
      assert.equal((await rows(page))[0].checked, value);
    }
  });

  test("the code-lines row shows wrap by default; scroll is applied to the root and stored at once, the stored theme kept", async () => {
    const theme = { color: "another-page-only", scheme: "dark", space: "compact", type: "sans" };
    await page.evaluate(
      `localStorage.setItem(${JSON.stringify(PREFERENCES)}, ${JSON.stringify(JSON.stringify(theme))})`,
    );
    await page.goto(`${server.origin}${FIXTURE}`);
    await page.evaluate(`window.ready.then(() => ${SETTLED})`);
    assert.equal((await checked(page)).codeLines, "wrap", "wrap by default");
    assert.equal((await root(page)).codeLines, null, "wrap leaves data-code-lines off");
    await listen(page);

    await arrow(page, "codeLines", 1);
    assert.equal((await checked(page)).codeLines, "scroll");
    assert.equal((await root(page)).codeLines, "scroll", "applied to the root at once");
    assert.deepEqual(
      await stored(page),
      { ...theme, codeLines: "scroll" },
      "stored, the theme kept",
    );

    await arrow(page, "codeLines", -1);
    assert.equal((await root(page)).codeLines, null, "wrap again");
    assert.deepEqual(await stored(page), { ...theme, codeLines: "wrap" });
    assert.deepEqual(await changes(page), [HOST, HOST]);
  });

  test("the arrows are hidden from assistive technology, take no focus, and are no buttons", async () => {
    const arrows: { glyph: string; hidden: string | null; tag: string; tabIndex: number }[] =
      await page.evaluate(`[...${SHADOW}.querySelectorAll("[data-step]")].map((el) => ({
        glyph: el.textContent, hidden: el.getAttribute("aria-hidden"), tag: el.localName,
        tabIndex: el.tabIndex,
      }))`);
    assert.equal(arrows.length, 10, "two arrows a row");
    for (const [i, el] of arrows.entries()) {
      assert.deepEqual(el, { glyph: i % 2 ? "▶" : "◀", hidden: "true", tag: "span", tabIndex: -1 });
    }
    const buttons: number = await page.evaluate(
      `${SHADOW}.querySelectorAll(".theme-menu-rows button").length`,
    );
    assert.equal(buttons, 0, "no button among the rows");
  });

  test("the dialog's opening focuses the first row's checked radio", async () => {
    await openSettings(page);
    const colors = (await rows(page))[0];
    assert.deepEqual(await focusedRow(page), { key: "color", value: colors.checked });
  });

  test("H and L step a row and J and K move between rows, stopping at the ends, none reaching the page", async () => {
    await openSettings(page);
    await listen(page);
    const colors = (await rows(page))[0].options;
    await press(page, "l");
    await rendered(page);
    assert.deepEqual(await focusedRow(page), { key: "color", value: colors[1] });
    assert.equal((await stored(page))?.color, colors[1], "stored at once");
    assert.equal((await root(page)).color, colors[1], "applied at once");
    await press(page, "k");
    assert.equal((await focusedRow(page))?.key, "color", "K stops at the first row");
    await press(page, "j");
    assert.deepEqual(await focusedRow(page), { key: "scheme", value: "system" });
    await press(page, "l");
    await rendered(page);
    assert.deepEqual(await focusedRow(page), { key: "scheme", value: "light" });
    assert.equal((await root(page)).scheme, "light");
    await press(page, "j");
    await press(page, "j");
    await press(page, "j");
    await press(page, "j");
    assert.equal((await focusedRow(page))?.key, "codeLines", "J stops at the last row");
    await press(page, "k");
    await press(page, "k");
    await press(page, "k");
    await press(page, "k");
    await press(page, "h");
    await rendered(page);
    assert.deepEqual(await focusedRow(page), { key: "color", value: colors[0] });
    assert.equal((await stored(page))?.color, colors[0]);
    assert.deepEqual(await changes(page), [HOST, HOST, HOST]);
    await page.evaluate(`document.querySelector("#settings-close").focus()`);
    await press(page, "j");
    await page.evaluate(SETTLED);
    assert.equal(await page.evaluate(`window.ran`), 0, "no press ran the page's J or K");
    assert.equal(await page.evaluate(`${SETTINGS}.open`), true);
    assert.deepEqual(await page.evaluate(`window.errors`), []);
  });

  test("the down and up arrows move between rows and the left and right arrows step one, each applied and stored", async () => {
    await openSettings(page);
    await listen(page);
    const colors = (await rows(page))[0].options;
    await press(page, "ArrowUp");
    assert.equal((await focusedRow(page))?.key, "color", "up stops at the first row");
    await press(page, "ArrowDown");
    assert.deepEqual(await focusedRow(page), { key: "scheme", value: "system" });
    await press(page, "ArrowRight");
    await rendered(page);
    assert.deepEqual(await focusedRow(page), { key: "scheme", value: "light" });
    assert.equal((await root(page)).scheme, "light", "applied at once");
    assert.equal((await stored(page))?.scheme, "light", "stored at once");
    await press(page, "ArrowUp");
    await press(page, "ArrowLeft");
    await rendered(page);
    const last = colors[colors.length - 1];
    assert.deepEqual(await focusedRow(page), { key: "color", value: last });
    assert.equal((await root(page)).color, last);
    assert.equal((await stored(page))?.color, last);
    assert.deepEqual(await changes(page), [HOST, HOST]);
    assert.equal(await page.evaluate(`window.ran`), 0);
  });

  test("Escape closes the dialog natively and keeps every change: no Save, no Cancel", async () => {
    await openSettings(page);
    const colors = (await rows(page))[0].options;
    await press(page, "l");
    await rendered(page);
    await press(page, "Escape");
    await until(page, `!${SETTINGS}.open`);
    assert.equal((await root(page)).color, colors[1], "the root keeps the change");
    assert.equal((await stored(page))?.color, colors[1], "the store keeps the change");
    const controls: string[] = await page.evaluate(
      `[...${SHADOW}.querySelectorAll("button")].filter((button) =>
        !button.closest(".theme-menu-preview")).map((button) => button.textContent)`,
    );
    assert.deepEqual(controls, [], "no Save and no Cancel");
  });

  test("the preview card renders, drawn by the foundation's sheets, and takes no focus", async () => {
    await openSettings(page);
    const preview: Record<string, unknown> = await page.evaluate(`(() => {
      const card = ${SHADOW}.querySelector(".theme-menu-preview");
      const deploy = card.querySelector("button.button-blue");
      const style = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();
      const probe = document.createElement("span");
      probe.style.color = "var(--blue)";
      card.append(probe);
      const blue = getComputedStyle(probe).color;
      probe.remove();
      const focusable = [...card.querySelectorAll("a, button, input")];
      for (const el of focusable) el.focus();
      return {
        inert: card.inert,
        focused: focusable.some((el) => ${SHADOW}.activeElement === el),
        heading: card.querySelector("h3").textContent,
        link: card.querySelector("a").textContent,
        code: card.querySelector("code").textContent,
        kbd: [...card.querySelectorAll("kbd")].map((kbd) => kbd.textContent),
        buttons: [...card.querySelectorAll("button")].map((button) => button.textContent),
        field: card.querySelector(".field input").value,
        label: card.querySelector(".field input").labels[0].textContent,
        rows: card.querySelectorAll("table.table-striped tbody tr").length,
        display: style(card, "display"),
        border: style(card, "border-top-style"),
        rowsDisplay: style(${SHADOW}.querySelector(".theme-menu-row"), "display"),
        fieldDisplay: style(card.querySelector(".field"), "display"),
        deployBlue: style(deploy, "border-top-color") === blue,
        striped: style(card.querySelector("tbody tr:nth-child(2)"), "background-color")
          !== style(card.querySelector("tbody tr:nth-child(1)"), "background-color"),
        valueFont: style(${SHADOW}.querySelector(".theme-menu-row > label:has(:checked)"),
          "font-family") === style(card.querySelector("code"), "font-family"),
      };
    })()`);
    assert.deepEqual(preview, {
      inert: true,
      focused: false,
      heading: "Nightly build",
      link: "release notes",
      code: "mise run check",
      kbd: ["Ctrl", "K"],
      buttons: ["Retry", "Deploy"],
      field: "main",
      label: "Branch",
      rows: 3,
      display: "grid",
      border: "solid",
      rowsDisplay: "flex",
      fieldDisplay: "grid",
      deployBlue: true,
      striped: true,
      valueFont: true,
    });
  });

  test("nothing in the element animates or transitions", async () => {
    await openSettings(page);
    const moving: string[] = await page.evaluate(`[...${SHADOW}.querySelectorAll("*")]
      .filter((el) => {
        const style = getComputedStyle(el);
        return style.animationName !== "none" ||
          style.transitionDuration.split(",").some((d) => parseFloat(d) > 0);
      })
      .map((el) => el.localName)`);
    assert.deepEqual(moving, []);
  });

  test("the element reads both settings again as its dialog opens", async () => {
    const choice = {
      color: "github",
      scheme: "dark",
      space: "compact",
      type: "sans",
      codeLines: "scroll",
    };
    await page.evaluate(`(() => {
      window.preferences.apply(${JSON.stringify(choice)});
      window.keys.changeSettings({ enabled: false, wait: 3000 });
    })()`);
    await rendered(page);
    assert.notDeepEqual(await checked(page), choice, "no event yet");
    await openSettings(page);
    assert.deepEqual(await checked(page), choice, "the rows follow the root");
    const keys: { enabled: boolean; wait: string } = await page.evaluate(`({
      enabled: ${SHADOW}.querySelector("input[type=checkbox]").checked,
      wait: ${SHADOW}.querySelector("select").value,
    })`);
    assert.deepEqual(keys, { enabled: false, wait: "3000" }, "the keyboard settings follow");
  });

  test("a change in the document reads both settings again", async () => {
    const choice = {
      color: "github",
      scheme: "light",
      space: "compact",
      type: "sans",
      codeLines: "scroll",
    };
    await page.evaluate(`(() => {
      window.preferences.apply(${JSON.stringify(choice)});
      window.keys.changeSettings({ enabled: false, wait: 1000 });
      document.body.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await rendered(page);
    assert.deepEqual(await checked(page), choice);
    const keys: { enabled: boolean; wait: string } = await page.evaluate(`({
      enabled: ${SHADOW}.querySelector("input[type=checkbox]").checked,
      wait: ${SHADOW}.querySelector("select").value,
    })`);
    assert.deepEqual(keys, { enabled: false, wait: "1000" });
  });

  test("another tab's change updates the root, the rows, and the keyboard settings", async () => {
    const choice = {
      color: "github",
      scheme: "dark",
      space: "compact",
      type: "sans",
      codeLines: "scroll",
    };
    await openSettings(page);
    await page.evaluate(`(() => {
      localStorage.setItem(${JSON.stringify(PREFERENCES)}, ${JSON.stringify(JSON.stringify(choice))});
      dispatchEvent(new StorageEvent("storage", { key: ${JSON.stringify(PREFERENCES)} }));
      localStorage.setItem(${JSON.stringify(KEYS_STORAGE)}, JSON.stringify({ enabled: false, wait: 3000 }));
      dispatchEvent(new StorageEvent("storage", { key: ${JSON.stringify(KEYS_STORAGE)} }));
    })()`);
    await rendered(page);
    assert.deepEqual(
      await focusedRow(page),
      { key: "color", value: "github" },
      "the focus follows",
    );
    assert.deepEqual(await root(page), choice, "the root follows");
    assert.deepEqual(await checked(page), choice, "the rows follow");
    const keys: { enabled: boolean; wait: string } = await page.evaluate(`({
      enabled: ${SHADOW}.querySelector("input[type=checkbox]").checked,
      wait: ${SHADOW}.querySelector("select").value,
    })`);
    assert.deepEqual(keys, { enabled: false, wait: "3000" }, "the keyboard settings follow");
  });

  test("the switch and the wait are stored at once through the keys module, each a change at the host", async () => {
    const labels: { switch: string; wait: string; options: string[] } = await page.evaluate(`({
      switch: ${SHADOW}.querySelector("input[type=checkbox]").labels[0].textContent
        .replace(/\\s+/g, " ").trim(),
      wait: [...${SHADOW}.querySelector("select").labels[0].childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent).join("").trim(),
      options: [...${SHADOW}.querySelectorAll("select option")].map((o) => o.textContent.trim()),
    })`);
    assert.deepEqual(labels, {
      switch: SWITCH_LABEL,
      wait: "Wait between presses",
      options: ["1 s", "1.5 s", "3 s", "5 s"],
    });
    assert.equal(await page.evaluate(`${SHADOW}.querySelector("select").value`), "1500");

    await openSettings(page);
    await listen(page);
    await page.evaluate(`${SHADOW}.querySelector("input[type=checkbox]").click()`);
    assert.deepEqual(await keySettings(page), { enabled: false, wait: 1500 }, "the switch stored");
    await page.evaluate(`(() => {
      const select = ${SHADOW}.querySelector("select");
      select.value = "3000";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    assert.deepEqual(await keySettings(page), { enabled: false, wait: 3000 }, "the wait stored");
    assert.deepEqual(await changes(page), [HOST, HOST]);
    await page.evaluate(`${SETTINGS}.close()`);
    await until(page, `!${SETTINGS}.open`);

    await page.evaluate(`document.activeElement?.blur()`);
    await press(page, "p");
    await press(page, "?");
    await press(page, "s");
    await press(page, "j");
    await press(page, "k");
    await page.evaluate(SETTLED);
    const off: Record<string, unknown> = await page.evaluate(`({
      pages: window.pages, ran: window.ran, help: ${HELP}.open, settings: ${SETTINGS}.open,
    })`);
    assert.deepEqual(off, { pages: 0, ran: 0, help: false, settings: false });
    await page.evaluate(`document.querySelector("#search").addEventListener("click",
      () => (window.searched = true))`);
    await press(page, "Control+k");
    assert.equal(await page.evaluate(`window.searched`), true, "Control+K still fires");

    await openSettings(page);
    await page.evaluate(`${SHADOW}.querySelector("input[type=checkbox]").click()`);
    await page.evaluate(`(() => {
      const select = ${SHADOW}.querySelector("select");
      select.value = "1500";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    assert.equal(await storedKeys(page), null, "the defaults store nothing");
    await page.evaluate(`${SETTINGS}.close()`);
    await until(page, `!${SETTINGS}.open`);
    await page.evaluate(`document.activeElement?.blur()`);
    await press(page, "s");
    await until(page, `${SETTINGS}.open`);
  });

  test("the switch updates, in the same tab, aria-keyshortcuts and an open shortcuts list", async () => {
    const declared = (): Promise<Record<string, string | null>> =>
      page.evaluate(`(() => {
        const of = (el) => el.getAttribute("aria-keyshortcuts");
        return {
          pages: of(document.querySelector("#pages")),
          help: of(document.querySelector('[commandfor="help"][command="show-modal"]')),
          settings: of(document.querySelector('[commandfor="settings"][command="show-modal"]')),
          search: of(document.querySelector("#search")),
        };
      })()`);
    const listed = (): Promise<{ keys: string; off: boolean }[]> =>
      page.evaluate(`[...document.querySelector("sl-shortcuts").shadowRoot
        .querySelectorAll("tbody tr")].map((tr) => ({
          keys: tr.cells[0].querySelector("kbd").textContent,
          off: tr.classList.contains("off"),
        }))`);
    assert.deepEqual(await declared(), {
      pages: "P",
      help: "Shift+/",
      settings: "S",
      search: "Control+K",
    });

    await page.evaluate(
      `document.querySelector('[commandfor="help"][command="show-modal"]').click()`,
    );
    await until(page, `${HELP}.open`);
    assert.ok(
      (await listed()).every((row) => !row.off),
      "every row on",
    );
    await listen(page);
    await page.evaluate(`${SHADOW}.querySelector("input[type=checkbox]").click()`);
    await page.evaluate(`document.querySelector("sl-shortcuts").updateComplete`);
    assert.deepEqual(await changes(page), [HOST], "the document sees the host's change alone");
    assert.deepEqual(await declared(), {
      pages: null,
      help: null,
      settings: null,
      search: "Control+K",
    });
    assert.deepEqual(await listed(), [
      { keys: "P", off: true },
      { keys: "?", off: true },
      { keys: "S", off: true },
      { keys: "Control", off: false },
      { keys: "J", off: true },
      { keys: "K", off: true },
    ]);

    await page.evaluate(`${SHADOW}.querySelector("input[type=checkbox]").click()`);
    await page.evaluate(`document.querySelector("sl-shortcuts").updateComplete`);
    assert.equal((await declared()).settings, "S");
    assert.ok(
      (await listed()).every((row) => !row.off),
      "every row on again",
    );
  });

  describe("an app's rows", () => {
    const LAYOUT = {
      name: "layout",
      label: "Layout",
      options: [{ value: "standard", label: "Standard" }, { value: "places" }],
      value: "standard",
    };
    const DENSITY = {
      name: "density",
      label: "Density",
      options: [{ value: "tight" }, { value: "loose" }, { value: "open" }],
      value: "loose",
    };

    const give = async (given: unknown[]): Promise<void> => {
      await page.evaluate(
        `document.querySelector("sl-settings").rows = ${JSON.stringify(given)}; undefined`,
      );
      await rendered(page);
    };
    const shows = (): Promise<string[]> =>
      page.evaluate(`[...${SHADOW}.querySelectorAll(".theme-menu-row")].slice(5).map((row) =>
        [...row.children].filter((el) => getComputedStyle(el).position !== "absolute")
          .map((el) => el.textContent.trim()).join(" "))`);
    const listenChoices = (): Promise<void> =>
      page.evaluate(`document.addEventListener("row-choose", (event) =>
        (window.choices ??= []).push([event.target.localName, event.bubbles, event.composed,
          event.detail.name, event.detail.value].join(" ")))`);
    const choices = (): Promise<string[]> => page.evaluate(`window.choices ?? []`);
    const sent = (name: string, value: string): string => `sl-settings true true ${name} ${value}`;
    const focused = async (): Promise<string> => {
      const at = await focusedRow(page);
      return `${at?.key} ${at?.value}`;
    };

    test("they stand after Code lines in the order given, each at its value, by its label", async () => {
      const own = await rows(page);
      await give([LAYOUT, DENSITY]);
      const all = await rows(page);
      assert.deepEqual(all.slice(0, 5), own);
      assert.deepEqual(
        all.slice(5).map(({ legend, options, checked }) => ({ legend, options, checked })),
        [
          { legend: "Layout", options: ["standard", "places"], checked: "standard" },
          { legend: "Density", options: ["tight", "loose", "open"], checked: "loose" },
        ],
      );
      assert.deepEqual(await shows(), ["Layout ◀ Standard ▶", "Density ◀ loose ▶"]);
      await give([]);
      assert.deepEqual(await rows(page), own);
    });

    test("they look as the element's own row does", async () => {
      await give([{ ...LAYOUT, label: "Code lines", options: [{ value: "wrap" }], value: "wrap" }]);
      await openSettings(page);
      const looks: string[] = await page.evaluate(
        `[...${SHADOW}.querySelectorAll(".theme-menu-row")].slice(4).map((row) => {
          const { top, left } = row.getBoundingClientRect();
          return JSON.stringify([row, ...row.children]
            .filter((el) => el === row || getComputedStyle(el).position !== "absolute")
            .map((el) => {
              const box = el.getBoundingClientRect();
              const { color, font, padding } = getComputedStyle(el);
              return [Math.round(box.left - left), Math.round(box.top - top),
                Math.round(box.width), Math.round(box.height), color, font, padding];
            }));
        })`,
      );
      assert.equal(looks.length, 2);
      assert.equal(looks[1], looks[0]);
    });

    test("J, K, and the arrows cross from the element's rows to the app's, stopping at the last", async () => {
      await give([LAYOUT, DENSITY]);
      await openSettings(page);
      for (let i = 0; i < 5; i++) await press(page, "j");
      assert.equal(await focused(), "row-0 standard");
      await press(page, "ArrowDown");
      assert.equal(await focused(), "row-1 loose");
      await press(page, "j");
      await press(page, "ArrowDown");
      assert.equal(await focused(), "row-1 loose", "stops at the last row");
      await press(page, "ArrowUp");
      await press(page, "k");
      assert.equal(await focused(), "codeLines wrap");
      assert.equal(await page.evaluate(`window.ran`), 0);
    });

    test("H and L, the arrows' clicks, and the left and right arrows each choose, shown at once, sent as row-choose, neither applied nor stored", async () => {
      await give([LAYOUT, DENSITY]);
      await openSettings(page);
      await listen(page);
      await listenChoices();
      const before = [await root(page), await page.evaluate(`JSON.stringify(localStorage)`)];
      for (let i = 0; i < 6; i++) await press(page, "j");
      const expected: string[] = [];
      for (const [key, value] of [
        ["l", "open"],
        ["l", "tight"],
        ["h", "open"],
        ["ArrowRight", "tight"],
        ["ArrowLeft", "open"],
      ] as const) {
        await press(page, key);
        await rendered(page);
        assert.equal(await focused(), `row-1 ${value}`, key);
        expected.push(sent("density", value));
      }
      await arrow(page, "row-0", 1);
      assert.equal(await focused(), "row-0 places", "a click's row takes the focus");
      await arrow(page, "row-0", -1);
      expected.push(sent("layout", "places"), sent("layout", "standard"));
      assert.deepEqual(await choices(), expected);
      assert.deepEqual(await shows(), ["Layout ◀ Standard ▶", "Density ◀ open ▶"]);
      assert.deepEqual(await changes(page), [], "no change for an app's row");
      assert.deepEqual(
        [await root(page), await page.evaluate(`JSON.stringify(localStorage)`)],
        before,
      );
      await press(page, "k");
      await press(page, "l");
      assert.deepEqual(await changes(page), [HOST], "the element's own row fires change");
      assert.equal((await choices()).length, expected.length, "and no row-choose");
      assert.deepEqual(await page.evaluate(`window.errors`), []);
    });

    test("with the character-key switch off, the rows' keys still work, and a combination neither steps nor moves", async () => {
      await give([LAYOUT, DENSITY]);
      await page.evaluate(`window.keys.changeSettings({ enabled: false }); undefined`);
      await openSettings(page);
      for (let i = 0; i < 6; i++) await press(page, "j");
      await press(page, "l");
      await rendered(page);
      assert.equal(await focused(), "row-1 open");
      await press(page, "Alt+l");
      await press(page, "Control+k");
      await rendered(page);
      assert.equal(await focused(), "row-1 open");
      await press(page, "k");
      assert.equal(await focused(), "row-0 standard");
    });

    test("a choice stays through a change elsewhere, another tab's, and the dialog's closing and opening, and rows set again show their values, the focus with them", async () => {
      await give([LAYOUT, DENSITY]);
      await openSettings(page);
      for (let i = 0; i < 6; i++) await press(page, "j");
      await press(page, "ArrowRight");
      await page.evaluate(`document.body.dispatchEvent(new Event("change", { bubbles: true }));
        dispatchEvent(new StorageEvent("storage", { key: "layout" }))`);
      await rendered(page);
      assert.deepEqual(await shows(), ["Layout ◀ Standard ▶", "Density ◀ open ▶"]);
      await page.evaluate(`${SETTINGS}.close()`);
      await until(page, `!${SETTINGS}.open`);
      await openSettings(page);
      assert.deepEqual(await shows(), ["Layout ◀ Standard ▶", "Density ◀ open ▶"]);
      for (let i = 0; i < 6; i++) await press(page, "j");
      await listenChoices();
      await give([
        { ...LAYOUT, value: "places" },
        { ...DENSITY, value: "tight" },
      ]);
      assert.deepEqual(await shows(), ["Layout ◀ places ▶", "Density ◀ tight ▶"]);
      assert.equal(await focused(), "row-1 tight");
      assert.deepEqual(await choices(), [], "the app's own setting sends nothing");
    });

    test("an app takes a choice back by setting rows as it answers, the same list too", async () => {
      await give([LAYOUT]);
      await page.evaluate(`document.querySelector("sl-settings").addEventListener("row-choose",
        (event) => { event.target.rows = event.target.rows; })`);
      await openSettings(page);
      for (let i = 0; i < 5; i++) await press(page, "j");
      for (const key of ["l", "ArrowRight"] as const) {
        await press(page, key);
        await rendered(page);
        assert.deepEqual(await shows(), ["Layout ◀ Standard ▶"], key);
        assert.equal(await focused(), "row-0 standard", key);
      }
    });

    test("rows set before the module defines the element are taken", async () => {
      const text: string = await page.evaluate(`(async () => {
        const { Settings } = await import("/dist/settings.js");
        const element = document.createElement("sl-later");
        element.rows = [${JSON.stringify(LAYOUT)}];
        document.body.append(element);
        customElements.define("sl-later", class extends Settings {});
        await element.updateComplete;
        return [...element.shadowRoot.querySelectorAll("legend")].at(-1).textContent;
      })()`);
      assert.equal(text, "Layout");
    });

    test("a row named as one of the element's own shows and steps apart from it", async () => {
      await give([{ ...LAYOUT, name: "color" }]);
      await listen(page);
      await listenChoices();
      const [color] = await rows(page);
      await arrow(page, "row-0", 1);
      assert.equal((await rows(page))[0].checked, color.checked, "the element's Color stays");
      assert.deepEqual(await choices(), [sent("color", "places")]);
      assert.deepEqual(await changes(page), []);
      await arrow(page, "color", 1);
      assert.equal((await rows(page))[0].checked, color.options[1]);
      assert.deepEqual(await shows(), ["Layout ◀ places ▶"]);
    });

    test("a value not among the options shows as it is until one is chosen, L the first, H the last", async () => {
      await give([DENSITY]);
      await openSettings(page);
      for (let i = 0; i < 5; i++) await press(page, "j");
      for (const [key, value] of [
        ["l", "tight"],
        ["h", "open"],
        ["ArrowRight", "tight"],
        ["ArrowLeft", "open"],
      ] as const) {
        await give([{ ...DENSITY, value: "snug" }]);
        assert.deepEqual(await shows(), ["Density ◀ snug ▶"]);
        assert.equal(await focused(), "row-0 snug");
        await press(page, key);
        await rendered(page);
        assert.equal(await focused(), `row-0 ${value}`, key);
        assert.deepEqual((await rows(page))[5].options, ["tight", "loose", "open"]);
      }
      await give([{ ...DENSITY, value: "" }]);
      assert.deepEqual(await shows(), ["Density ◀ not set ▶"]);
    });

    test("no options, and a name used twice, each say so in the row, and the keys pass over it", async () => {
      await give([
        { ...DENSITY, options: [], value: "" },
        { ...DENSITY, name: "size", options: [] },
        LAYOUT,
        { ...LAYOUT, label: "Page layout" },
      ]);
      assert.deepEqual(await shows(), [
        "Density No options",
        "Density loose, no options",
        "Layout ◀ Standard ▶",
        "Page layout Another row is named layout",
      ]);
      await openSettings(page);
      for (let i = 0; i < 5; i++) await press(page, "j");
      assert.equal(await focused(), "row-2 standard");
      await press(page, "j");
      assert.equal(await focused(), "row-2 standard");
      await press(page, "k");
      assert.equal(await focused(), "codeLines wrap");
    });

    for (const width of [390, 768, 1280]) {
      test(`at ${width}px, in every profile, light and dark, a row lines up with the element's, nothing scrolls sideways, and the preview stays beside or below`, async () => {
        await page.cdp("Emulation.setDeviceMetricsOverride", {
          width,
          height: 2000,
          deviceScaleFactor: 1,
          mobile: false,
        });
        try {
          await openSettings(page);
          const seen: { count: number; wrong: string[] } = await page.evaluate(`(async () => {
            const { profiles } = await import("@standards-lab/web-foundation/registry.js");
            const host = document.querySelector("sl-settings");
            const [colors, spaces, types] = ["color", "space", "type"].map(profiles);
            const wide = (el) => el.scrollWidth > el.clientWidth;
            const read = async (rows) => {
              host.rows = rows;
              await host.updateComplete;
              const { left, right, height } =
                ${SHADOW}.querySelector(".theme-menu-preview").getBoundingClientRect();
              return JSON.stringify([left, right, height]);
            };
            const wrong = [];
            let count = 0;
            for (const color of colors) for (const space of spaces) for (const type of types)
              for (const scheme of ["light", "dark"]) {
                window.preferences.apply({ color, space, type, scheme });
                const alone = await read([]);
                const beside = await read([${JSON.stringify(LAYOUT)}]);
                const [own, app] = [...${SHADOW}.querySelectorAll(".theme-menu-row")].slice(-2)
                  .map((row) => [...row.querySelectorAll("[data-step]")]
                    .map((el) => el.getBoundingClientRect().left).join());
                count++;
                if (alone !== beside || own !== app || wide(host) || wide(document.documentElement)
                  || wide(${SETTINGS})) wrong.push([color, space, type, scheme].join(" "));
              }
            return { count, wrong };
          })()`);
          assert.ok(seen.count >= 32, String(seen.count));
          assert.deepEqual(seen.wrong, []);
        } finally {
          await page.cdp("Emulation.clearDeviceMetricsOverride");
        }
      });
    }
  });

  describe("in a wide viewport", () => {
    before(async () => {
      await page.cdp("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
    });
    after(async () => {
      await page.cdp("Emulation.clearDeviceMetricsOverride");
    });

    test("at 20rem the preview goes below the rows, nothing overlapping or overflowing the host", async () => {
      const placed = await place(page, "20rem");
      assert.ok(placed.preview.top >= placed.rows.bottom, JSON.stringify(placed));
      assert.ok(!intersect(placed), JSON.stringify(placed));
      assert.deepEqual(placed.outside, []);
      assert.deepEqual(placed.overflowing, []);
    });

    test("at 60rem the preview stands beside the rows, nothing overlapping or overflowing the host", async () => {
      const placed = await place(page, "60rem");
      assert.ok(placed.preview.left >= placed.rows.right, JSON.stringify(placed));
      assert.ok(placed.preview.top < placed.rows.bottom, JSON.stringify(placed));
      assert.ok(!intersect(placed), JSON.stringify(placed));
      assert.deepEqual(placed.outside, []);
      assert.deepEqual(placed.overflowing, []);
    });

    test("an app's long words neither move the preview nor overflow the host at any width", async () => {
      const long = "Unbreakable".repeat(8);
      for (const width of ["20rem", "36rem", "48rem", "60rem"]) {
        await page.evaluate(`document.querySelector("sl-settings").rows = []; undefined`);
        const alone = await place(page, width);
        await page.evaluate(`document.querySelector("sl-settings").rows = [
          { name: "a", label: "${long}", options: [{ value: "${long}" }], value: "${long}" },
          { name: "a", label: "Short", options: [], value: "" },
          { name: "${long}", label: "Short", options: [], value: "${long}" },
        ]; undefined`);
        const placed = await place(page, width);
        assert.equal(placed.preview.left, alone.preview.left, width);
        assert.equal(placed.preview.right, alone.preview.right, width);
        assert.deepEqual(placed.outside, [], width);
        assert.deepEqual(placed.overflowing, [], width);
      }
    });

    test("in a shrink-to-fit parent the element is as wide as its content, nothing overlapping or overflowing it", async () => {
      const placed = await place(page, "max-content");
      const rows = placed.rows.right - placed.rows.left;
      assert.ok(placed.host >= rows && placed.host <= 1280, JSON.stringify(placed));
      assert.ok(!intersect(placed), JSON.stringify(placed));
      assert.deepEqual(placed.outside, []);
      assert.deepEqual(placed.overflowing, []);
    });
  });
});
