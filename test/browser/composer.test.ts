import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import commandPalette from "@standards-lab/web-icons/octicon/command-palette-16";
import paperclip from "@standards-lab/web-icons/octicon/paperclip-16";

import { glyphButton } from "./support/glyph-button.ts";
import { served } from "./support/served.ts";

interface Shown {
  value: string;
  field: string;
  fieldDisabled: boolean;
  action: "send" | "stop";
  name: string[];
  actionDisabled: boolean;
  busy: boolean;
  disabled: boolean;
  focused: string | null;
  sent: string[];
  heard: { type: string; detail: unknown; bubbles: boolean; composed: boolean }[];
}

interface AXNode {
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  description?: { value: string };
  backendDOMNodeId?: number;
  properties?: { name: string; value: { relatedNodes?: { backendDOMNodeId: number }[] } }[];
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

describe("composer", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/composer.js");
      window.heard = [];
      for (const type of ["send", "stop"]) {
        document.addEventListener(type, (event) => window.heard.push({
          type, detail: event.detail, bubbles: event.bubbles, composed: event.composed,
        }));
      }
      window.mount = async (fields) => {
        const composer = Object.assign(document.createElement("sl-composer"), fields);
        window.sent = [];
        window.heard.length = 0;
        const original = composer.dispatchEvent.bind(composer);
        composer.dispatchEvent = (event) => (window.sent.push(event.type), original(event));
        document.querySelector("main").replaceChildren(composer);
        await composer.updateComplete;
        return composer;
      };
      window.read = async () => {
        const composer = document.querySelector("sl-composer");
        await composer.updateComplete;
        const root = composer.shadowRoot;
        const field = root.querySelector("textarea");
        const action = root.querySelector(".action");
        return {
          value: composer.value,
          field: field.value,
          fieldDisabled: field.disabled,
          action: action.classList.contains("stop") ? "stop" : "send",
          name: [...action.children]
            .filter((label) => getComputedStyle(label).visibility === "visible")
            .map((label) => label.textContent),
          actionDisabled: action.disabled,
          busy: composer.hasAttribute("busy"),
          disabled: composer.hasAttribute("disabled"),
          focused: root.activeElement?.localName ?? null,
          sent: window.sent,
          heard: window.heard,
        };
      };
      window.focusField = () =>
        document.querySelector("sl-composer").shadowRoot.querySelector("textarea").focus();
      window.clickAction = async () => {
        const action = document.querySelector("sl-composer").shadowRoot.querySelector(".action");
        action.focus();
        action.click();
        return window.read();
      };
      window.file = (name, type, size = 8) => new File([new Uint8Array(size)], name, { type });
      window.files = (specs) => specs.map(([name, type, size]) => window.file(name, type, size));
      window.pick = async (specs) => {
        const composer = document.querySelector("sl-composer");
        const picker = composer.shadowRoot.querySelector("input[type=file]");
        const transfer = new DataTransfer();
        for (const file of window.files(specs)) transfer.items.add(file);
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
        return window.attachments();
      };
      window.paste = async (specs, text) => {
        const composer = document.querySelector("sl-composer");
        const field = composer.shadowRoot.querySelector("textarea");
        const transfer = new DataTransfer();
        for (const file of window.files(specs)) transfer.items.add(file);
        if (text !== undefined) transfer.setData("text/plain", text);
        const event = new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true, composed: true });
        field.dispatchEvent(event);
        return { prevented: event.defaultPrevented, ...(await window.attachments()) };
      };
      window.attachments = async () => {
        const composer = document.querySelector("sl-composer");
        await composer.updateComplete;
        const root = composer.shadowRoot;
        const text = (element) => element.textContent.replace(/\\s+/g, " ").trim();
        const strip = root.querySelector(".attachments");
        return {
          files: (composer.files ?? []).map((file) => file.name),
          attach: root.querySelector(".attach")?.getAttribute("aria-label") ?? null,
          picker: root.querySelector("input[type=file]")?.accept ?? null,
          strip: strip?.getAttribute("aria-label") ?? null,
          chips: [...root.querySelectorAll(".attachment")].map((chip) => ({
            name: text(chip.querySelector(".name")),
            title: chip.querySelector(".name").title,
            remove: chip.querySelector(".remove").getAttribute("aria-label"),
            disabled: chip.querySelector(".remove").disabled,
          })),
          refusals: [...root.querySelectorAll(".refusal")].map(text),
          status: root.querySelector(".refusals")?.getAttribute("role") ?? null,
          shown: [...root.querySelectorAll(".refusal")].every((refusal) => refusal.getBoundingClientRect().height > 0),
          focused: root.activeElement?.getAttribute("aria-label") ?? root.activeElement?.localName ?? null,
        };
      };
      window.callSend = async () => {
        document.querySelector("sl-composer").send();
        return window.read();
      };
    })`);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  const mount = (fields: Record<string, unknown> = {}) =>
    page.evaluate(`window.mount(${JSON.stringify(fields)}).then(() => {})`);
  const read = (): Promise<Shown> => page.evaluate("window.read()");
  const clickAction = (): Promise<Shown> => page.evaluate("window.clickAction()");
  const callSend = (): Promise<Shown> => page.evaluate("window.callSend()");
  const focusField = () => page.evaluate("window.focusField()");
  const type = (text: string) => page.cdp("Input.insertText", { text });
  const press = async (
    key: string,
    {
      code = key,
      keyCode,
      text,
      modifiers = 0,
    }: { code?: string; keyCode?: number; text?: string; modifiers?: number } = {},
  ) => {
    await page.cdp("Input.dispatchKeyEvent", {
      type: "keyDown",
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      modifiers,
      ...(text === undefined ? {} : { text, unmodifiedText: text }),
    });
    await page.cdp("Input.dispatchKeyEvent", {
      type: "keyUp",
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      modifiers,
    });
  };

  beforeEach(() => mount());

  test("activating send sends the text, bubbling and composed, clears the field, and returns focus to it", async () => {
    await focusField();
    await type("Which stages ran?");
    const typed = await read();
    assert.deepEqual(
      [typed.value, typed.field, typed.action, typed.name, typed.actionDisabled],
      ["Which stages ran?", "Which stages ran?", "send", ["Send"], false],
    );
    assert.deepEqual(typed.sent, [], "typing sends no event");
    const after = await clickAction();
    assert.deepEqual(after.sent, ["send"]);
    assert.deepEqual(after.heard, [
      {
        type: "send",
        detail: { text: "Which stages ran?", files: [], chosen: [] },
        bubbles: true,
        composed: true,
      },
    ]);
    assert.deepEqual(
      [after.value, after.field, after.actionDisabled, after.focused],
      ["", "", true, "textarea"],
    );
  });

  test("the text is sent as typed, its line breaks and surrounding spaces kept", async () => {
    await mount({ value: "  first line\nsecond line  " });
    const after = await clickAction();
    assert.deepEqual(
      after.heard.map(({ detail }) => detail),
      [{ text: "  first line\nsecond line  ", files: [], chosen: [] }],
    );
  });

  test("a listener that restores the text on send keeps it", async () => {
    await mount({ value: "draft" });
    const after: Shown = await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      composer.addEventListener("send", (event) => (composer.value = event.detail.text), { once: true });
      return window.clickAction();
    })()`);
    assert.deepEqual([after.value, after.field, after.actionDisabled], ["draft", "draft", false]);
  });

  for (const [what, value] of [
    ["empty", ""],
    ["whitespace-only", " \n\t  \n"],
  ]) {
    test(`${what} text can't be sent: send is disabled and activating it sends nothing`, async () => {
      await mount({ value });
      const shown = await read();
      assert.deepEqual([shown.action, shown.actionDisabled], ["send", true]);
      const after = await clickAction();
      assert.deepEqual([after.sent, after.heard, after.field], [[], [], value]);
    });
  }

  test("send() sends the text once, bubbling and composed, clears the field, and focuses it", async () => {
    await mount({ value: "  Which stages ran?\n" });
    const before = await read();
    assert.equal(before.focused, null, "the field starts unfocused");
    const after = await callSend();
    assert.deepEqual(after.sent, ["send"]);
    assert.deepEqual(after.heard, [
      {
        type: "send",
        detail: { text: "  Which stages ran?\n", files: [], chosen: [] },
        bubbles: true,
        composed: true,
      },
    ]);
    assert.deepEqual(
      [after.value, after.field, after.actionDisabled, after.focused],
      ["", "", true, "textarea"],
    );
  });

  test("send() clears the field before send goes out, so a listener that restores the text keeps it", async () => {
    await mount({ value: "draft" });
    const after: Shown = await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      composer.addEventListener("send", (event) => (composer.value = event.detail.text), { once: true });
      return window.callSend();
    })()`);
    assert.deepEqual([after.value, after.field, after.actionDisabled], ["draft", "draft", false]);
  });

  for (const [what, fields] of [
    ["the text is empty", { value: "" }],
    ["the text is whitespace-only", { value: " \n\t  \n" }],
    ["busy", { busy: true, value: "next question" }],
    ["disabled", { disabled: true, value: "kept" }],
    ["busy and disabled", { busy: true, disabled: true, value: "kept" }],
  ] as const) {
    test(`send() does nothing while ${what}, leaving the text`, async () => {
      await mount(fields);
      const after = await callSend();
      assert.deepEqual(
        [after.sent, after.heard, after.value, after.field, after.focused],
        [[], [], fields.value, fields.value, null],
      );
    });
  }

  test("busy puts stop in send's place, which sends stop with {} and leaves the text", async () => {
    await mount({ busy: true, value: "next question" });
    const shown = await read();
    assert.deepEqual(
      [shown.action, shown.name, shown.actionDisabled, shown.busy],
      ["stop", ["Stop"], false, true],
    );
    const after = await clickAction();
    assert.deepEqual(after.heard, [{ type: "stop", detail: {}, bubbles: true, composed: true }]);
    assert.deepEqual([after.value, after.field], ["next question", "next question"]);
  });

  test("stop activated by the keyboard with the field empty moves focus to the field, never leaving it on a disabled send", async () => {
    await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      composer.busy = true;
      composer.addEventListener("stop", () => (composer.busy = false), { once: true });
    })()`);
    await focusField();
    await press("Tab", { keyCode: 9 });
    const before = await read();
    assert.deepEqual([before.action, before.focused], ["stop", "button"], "Tab reaches stop");
    await press(" ", { code: "Space", keyCode: 32, text: " " });
    const after = await read();
    const focus: { active: string | null; disabled: boolean } = await page.evaluate(`(() => {
      const inner = document.querySelector("sl-composer").shadowRoot.activeElement;
      return { active: document.activeElement?.localName ?? null, disabled: inner?.disabled ?? false };
    })()`);
    assert.deepEqual(
      after.heard.map(({ type }) => type),
      ["stop"],
    );
    assert.deepEqual(
      [after.action, after.actionDisabled, after.busy, after.focused],
      ["send", true, false, "textarea"],
    );
    assert.deepEqual(focus, { active: "sl-composer", disabled: false });
  });

  test("stop activated by the keyboard with a draft in the field leaves focus on the button, an enabled send", async () => {
    await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      composer.busy = true;
      composer.value = "next question";
      composer.addEventListener("stop", () => (composer.busy = false), { once: true });
    })()`);
    await focusField();
    await press("Tab", { keyCode: 9 });
    await press("Enter", { keyCode: 13, text: "\r" });
    const after = await read();
    assert.deepEqual(
      after.heard.map(({ type }) => type),
      ["stop"],
    );
    assert.deepEqual(
      [after.action, after.actionDisabled, after.focused, after.value],
      ["send", false, "button", "next question"],
    );
  });

  test("the app emptying the field under a focused send moves focus to the field", async () => {
    await mount({ value: "a draft" });
    const focused: string | null = await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      composer.shadowRoot.querySelector(".action").focus();
      composer.value = "";
      await composer.updateComplete;
      return composer.shadowRoot.activeElement?.localName ?? null;
    })()`);
    assert.equal(focused, "textarea");
  });

  test("the button turning disabled while focus is outside the composer leaves focus there", async () => {
    await mount({ value: "a draft" });
    const focused: string | null = await page.evaluate(`(async () => {
      const outside = document.querySelector("main").appendChild(document.createElement("button"));
      outside.focus();
      const composer = document.querySelector("sl-composer");
      composer.value = "";
      await composer.updateComplete;
      const active = document.activeElement?.localName ?? null;
      outside.remove();
      return active;
    })()`);
    assert.equal(focused, "button");
  });

  test("while busy the field takes typing, and nothing is sent", async () => {
    await mount({ busy: true });
    await focusField();
    await type("drafted while busy");
    await press("Enter", { keyCode: 13, text: "\r" });
    const shown = await read();
    assert.deepEqual(
      [shown.value, shown.fieldDisabled, shown.action, shown.sent],
      ["drafted while busy\n", false, "stop", []],
    );
    const after: Shown = await page.evaluate(`(() => {
      document.querySelector("sl-composer").busy = false;
      return window.read();
    })()`);
    assert.deepEqual(
      [after.action, after.actionDisabled, after.busy, after.value],
      ["send", false, false, "drafted while busy\n"],
    );
  });

  test("disabled blocks typing, sending, and stopping, and reflects", async () => {
    await mount({ disabled: true, value: "kept" });
    await focusField();
    await type("typed");
    const shown = await read();
    assert.deepEqual(
      [shown.disabled, shown.fieldDisabled, shown.focused, shown.value, shown.field],
      [true, true, null, "kept", "kept"],
    );
    assert.equal(shown.actionDisabled, true, "send is disabled, though the field holds text");
    const sent = await clickAction();
    assert.deepEqual(sent.heard, []);
    const busy: Shown = await page.evaluate(`(() => {
      document.querySelector("sl-composer").busy = true;
      return window.clickAction();
    })()`);
    assert.deepEqual([busy.action, busy.actionDisabled, busy.heard], ["stop", true, []]);
    const enabled: Shown = await page.evaluate(`(() => {
      document.querySelector("sl-composer").removeAttribute("disabled");
      return window.read();
    })()`);
    assert.deepEqual([enabled.disabled, enabled.fieldDisabled], [false, false]);
  });

  test("focus() puts the cursor in the field, also before the first render, and takes the browser's options", async () => {
    const places: { focused: string | null; typed: boolean; scrolled: boolean }[] =
      await page.evaluate(`(async () => {
        const pane = document.createElement("div");
        pane.style.cssText = "block-size: 4rem; overflow: auto";
        const space = document.createElement("div");
        space.style.blockSize = "40rem";
        document.querySelector("main").replaceChildren(pane);
        const places = [];
        for (const options of [undefined, { preventScroll: true }]) {
          const composer = document.createElement("sl-composer");
          composer.value = "Draft";
          pane.replaceChildren(space, composer);
          pane.scrollTop = 0;
          composer.focus(options);
          const field = composer.shadowRoot.activeElement;
          places.push({
            focused: field?.localName ?? null,
            typed: document.execCommand("insertText", false, "x") && composer.value.includes("x"),
            scrolled: pane.scrollTop > 0,
          });
          await composer.updateComplete;
          field.blur();
          pane.scrollTop = 0;
          composer.focus(options);
          places.push({
            focused: composer.shadowRoot.activeElement?.localName ?? null,
            typed: document.execCommand("insertText", false, "y") && composer.value.includes("y"),
            scrolled: pane.scrollTop > 0,
          });
        }
        return places;
      })()`);
    const inField = { focused: "textarea", typed: true };
    assert.deepEqual(places, [
      { ...inField, scrolled: true },
      { ...inField, scrolled: true },
      { ...inField, scrolled: false },
      { ...inField, scrolled: false },
    ]);
  });

  test("focus() on a disabled composer, before its first render or after, or on one outside the document, moves no focus; once enabled it takes it", async () => {
    const focused: string[] = await page.evaluate(`(async () => {
      const button = document.createElement("button");
      const composer = document.createElement("sl-composer");
      composer.focus();
      document.querySelector("main").replaceChildren(button, composer);
      button.focus();
      const focused = [];
      const read = () => focused.push(document.activeElement.localName);
      composer.disabled = true;
      composer.focus();
      read();
      await composer.updateComplete;
      composer.focus();
      read();
      composer.disabled = false;
      composer.focus();
      read();
      return focused;
    })()`);
    assert.deepEqual(focused, ["button", "button", "sl-composer"]);
  });

  test("Enter and Shift+Enter insert a newline, Escape does nothing, and none sends an event", async () => {
    await focusField();
    await type("one");
    await press("Enter", { keyCode: 13, text: "\r" });
    await type("two");
    await press("Enter", { keyCode: 13, text: "\r", modifiers: 8 });
    await type("three");
    await press("Escape", { keyCode: 27 });
    const shown = await read();
    assert.deepEqual(
      [shown.value, shown.field, shown.focused],
      ["one\ntwo\nthree", "one\ntwo\nthree", "textarea"],
    );
    assert.deepEqual([shown.sent, shown.heard], [[], []]);
  });

  test("the field starts at one line, the control's height, grows with its text to eight lines, then scrolls", async () => {
    const sizes: {
      lines: number;
      height: number;
      scrolls: boolean;
      bottoms: number;
      button: number;
    }[] = await page.evaluate(`(async () => {
      const composer = await window.mount({});
      composer.style.inlineSize = "20rem";
      const field = composer.shadowRoot.querySelector("textarea");
      const action = composer.shadowRoot.querySelector(".action");
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const sizes = [];
      for (let lines = 1; lines <= 12; lines++) {
        composer.value = Array.from({ length: lines }, (_, i) => "line " + (i + 1)).join("\\n");
        await composer.updateComplete;
        await frame();
        const rect = field.getBoundingClientRect();
        const button = action.getBoundingClientRect();
        sizes.push({
          lines,
          height: rect.height,
          scrolls: field.scrollHeight > field.clientHeight,
          bottoms: Math.abs(rect.bottom - button.bottom),
          button: button.height,
        });
      }
      return sizes;
    })()`);
    const [one, two] = sizes;
    const line = two.height - one.height;
    assert.ok(line > 0, `a second line grows the field by ${line}`);
    assert.ok(Math.abs(one.height - one.button) < 0.5, `one line: ${one.height} by ${one.button}`);
    for (const { lines, height, scrolls, bottoms } of sizes) {
      const expected = one.height + line * (Math.min(lines, 8) - 1);
      assert.ok(Math.abs(height - expected) < 1, `${lines} lines: ${height} tall, not ${expected}`);
      assert.equal(scrolls, lines > 8, `${lines} lines: scrolls ${scrolls}`);
      assert.ok(bottoms < 0.5, `${lines} lines: the control sits at the field's block end`);
    }
  });

  test("min-rows holds the field at its lines: empty it is as tall as with one short line typed, and it still grows to eight", async () => {
    const heights: Record<string, number> = await page.evaluate(`(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const host = document.createElement("div");
      host.style.inlineSize = "20rem";
      host.innerHTML = '<sl-composer min-rows="2"></sl-composer>' +
        '<sl-composer min-rows="2"></sl-composer>' +
        '<sl-composer></sl-composer><sl-composer min-rows="0"></sl-composer>' +
        '<sl-composer min-rows="20"></sl-composer>';
      document.querySelector("main").replaceChildren(host);
      const [two, placeholder, one, zero, many] = host.querySelectorAll("sl-composer");
      placeholder.placeholder = "Ask\\nanything";
      const height = async (composer, value) => {
        composer.value = value;
        await composer.updateComplete;
        await frame();
        return composer.shadowRoot.querySelector("textarea").getBoundingClientRect().height;
      };
      return {
        twoEmpty: await height(two, ""),
        twoTyped: await height(two, "hi"),
        twoGrown: await height(two, "1\\n2\\n3"),
        twoFull: await height(two, Array.from({ length: 12 }, (_, i) => i).join("\\n")),
        placeholderEmpty: await height(placeholder, ""),
        placeholderTyped: await height(placeholder, "hi"),
        oneEmpty: await height(one, ""),
        oneTyped: await height(one, "hi"),
        oneTwoLines: await height(one, "1\\n2"),
        oneThreeLines: await height(one, "1\\n2\\n3"),
        oneFull: await height(one, Array.from({ length: 12 }, (_, i) => i).join("\\n")),
        zeroEmpty: await height(zero, ""),
        manyEmpty: await height(many, ""),
      };
    })()`);
    const near = (a: number, b: number, what: string) =>
      assert.ok(Math.abs(a - b) < 0.5, `${what}: ${a}, not ${b}`);
    near(heights.twoEmpty, heights.oneTwoLines, "min-rows 2, empty: two lines tall");
    near(heights.twoTyped, heights.twoEmpty, "min-rows 2: one short line typed moves nothing");
    near(heights.placeholderEmpty, heights.twoEmpty, "a two-line placeholder: two lines tall");
    near(heights.placeholderTyped, heights.placeholderEmpty, "typing under the placeholder");
    near(heights.twoGrown, heights.oneThreeLines, "min-rows 2 grows with a third line");
    near(heights.twoFull, heights.oneFull, "min-rows 2 still stops at eight lines");
    near(heights.oneEmpty, heights.oneTyped, "the default: one line, empty or typed");
    assert.ok(heights.oneTwoLines > heights.oneEmpty, "the default grows from one line");
    near(heights.zeroEmpty, heights.oneEmpty, "min-rows 0 counts as one");
    near(heights.manyEmpty, heights.oneFull, "min-rows 20 counts as eight");
  });

  test("value sets the field and typing sets value; the attributes set value, placeholder, and label", async () => {
    const shown: { first: string } = await page.evaluate(`(async () => {
      const composer = await window.mount({ value: "restored draft" });
      const root = composer.shadowRoot;
      const field = root.querySelector("textarea");
      const first = field.value;
      field.focus();
      return { first };
    })()`);
    assert.equal(shown.first, "restored draft");
    await type(" plus more");
    const typed = await read();
    assert.deepEqual(
      [typed.value, typed.field],
      ["restored draft plus more", "restored draft plus more"],
    );
    const replaced: {
      set: string;
      markup: string[];
      label: { text: string; area: number };
      defaultLabel: { text: string; area: number };
    } = await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      composer.value = "set again";
      await composer.updateComplete;
      const field = composer.shadowRoot.querySelector("textarea");
      const set = field.value;
      const host = document.createElement("div");
      host.innerHTML = '<sl-composer value="from markup" placeholder="Ask" label="Prompt"></sl-composer>';
      document.querySelector("main").append(host);
      const marked = host.firstElementChild;
      await marked.updateComplete;
      const markedField = marked.shadowRoot.querySelector("textarea");
      const label = (element) => {
        const [named] = element.shadowRoot.querySelector("textarea").labels;
        const rect = named.getBoundingClientRect();
        return { text: named.textContent, area: rect.width * rect.height };
      };
      return {
        set,
        markup: [markedField.value, markedField.placeholder, marked.value],
        label: label(marked),
        defaultLabel: label(composer),
      };
    })()`);
    assert.equal(replaced.set, "set again");
    assert.deepEqual(replaced.markup, ["from markup", "Ask", "from markup"]);
    assert.equal(replaced.label.text, "Prompt");
    assert.equal(replaced.defaultLabel.text, "Message");
    assert.ok(replaced.label.area <= 1, `the label is visually hidden: ${replaced.label.area}px²`);
  });

  const fields = async (): Promise<{ name: string; description: string }[]> => {
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    return nodes
      .filter((node) => !node.ignored && node.role?.value === "textbox")
      .map((node) => ({
        name: node.name?.value ?? "",
        description: node.description?.value ?? "",
      }));
  };

  test("description is the field's accessible description, none while empty, and visually hidden", async () => {
    const glyphs = "↵ to send · ⇧↵ for a newline";
    const spoken = "Enter to send, Shift+Enter for a newline";
    await page.evaluate(`window.mount({ placeholder: ${JSON.stringify(glyphs)} }).then(() => {})`);
    assert.deepEqual(
      await fields(),
      [{ name: "Message", description: "" }],
      "absent: no description",
    );
    const bare: { describedBy: string | null } = await page.evaluate(`(() => {
      const field = document.querySelector("sl-composer").shadowRoot.querySelector("textarea");
      return { describedBy: field.getAttribute("aria-describedby") };
    })()`);
    assert.equal(bare.describedBy, null, "absent: no aria-describedby");

    const heights: number[] = await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      const bare = composer.getBoundingClientRect().height;
      composer.description = ${JSON.stringify(spoken)};
      await composer.updateComplete;
      return [bare, composer.getBoundingClientRect().height];
    })()`);
    assert.deepEqual(
      await fields(),
      [{ name: "Message", description: spoken }],
      "set by the property",
    );
    const area: number = await page.evaluate(`(() => {
      const root = document.querySelector("sl-composer").shadowRoot;
      const described = root.getElementById(root.querySelector("textarea").getAttribute("aria-describedby"));
      const rect = described.getBoundingClientRect();
      return rect.width * rect.height;
    })()`);
    assert.ok(area <= 1, `the description is visually hidden: ${area}px²`);
    assert.equal(heights[1], heights[0], "the description changes nothing visible");

    await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      composer.description = "Enter sends";
      await composer.updateComplete;
    })()`);
    assert.deepEqual(await fields(), [{ name: "Message", description: "Enter sends" }], "changed");

    await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      composer.description = "";
      await composer.updateComplete;
    })()`);
    assert.deepEqual(
      await fields(),
      [{ name: "Message", description: "" }],
      "emptied: no description",
    );

    await page.evaluate(`(async () => {
      const host = document.createElement("div");
      host.innerHTML = '<sl-composer label="Prompt" description="From markup"></sl-composer>';
      document.querySelector("main").replaceChildren(host);
      await host.firstElementChild.updateComplete;
    })()`);
    assert.deepEqual(
      await fields(),
      [{ name: "Prompt", description: "From markup" }],
      "set by the attribute",
    );
  });

  test("send and stop share one footprint: the swap moves nothing, in a font where their labels differ", async () => {
    const result: {
      send: Record<string, Box>;
      stop: Record<string, Box>;
      labels: number[];
    } = await page.evaluate(`(async () => {
      const composer = await window.mount({ value: "a draft" });
      composer.style.setProperty("--font-ui", "serif");
      composer.style.inlineSize = "24rem";
      const root = composer.shadowRoot;
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const measure = () => {
        const box = (element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return { x, y, width, height };
        };
        return {
          host: box(composer),
          field: box(root.querySelector("textarea")),
          action: box(root.querySelector(".action")),
        };
      };
      await frame();
      const send = measure();
      const labels = [...root.querySelectorAll(".action > span")].map((span) => span.getBoundingClientRect().width);
      composer.busy = true;
      await composer.updateComplete;
      await frame();
      const stop = measure();
      return { send, stop, labels };
    })()`);
    assert.notEqual(result.labels[0], result.labels[1], `labels ${result.labels} differ`);
    assert.deepEqual(result.stop, result.send);
  });

  test("the composer sends no event as its properties change", async () => {
    const sent: string[] = await page.evaluate(`(async () => {
      const composer = await window.mount({});
      for (const fields of [
        { value: "draft" },
        { placeholder: "Ask" },
        { label: "Prompt" },
        { description: "Enter to send" },
        { busy: true },
        { disabled: true },
        { busy: false, disabled: false, value: "" },
      ]) {
        Object.assign(composer, fields);
        await composer.updateComplete;
      }
      return window.sent;
    })()`);
    assert.deepEqual(sent, []);
  });

  interface Attachments {
    files: string[];
    attach: string | null;
    picker: string | null;
    strip: string | null;
    chips: { name: string; title: string; remove: string; disabled: boolean }[];
    refusals: string[];
    status: string | null;
    shown: boolean;
    focused: string | null;
    prevented?: boolean;
  }

  const IMAGES = "image/png, image/jpeg, image/gif, image/webp";
  const pick = (specs: [string, string, number?][]): Promise<Attachments> =>
    page.evaluate(`window.pick(${JSON.stringify(specs)})`);
  const paste = (specs: [string, string, number?][], text?: string): Promise<Attachments> =>
    page.evaluate(`window.paste(${JSON.stringify(specs)}, ${JSON.stringify(text)})`);
  const attachments = (): Promise<Attachments> => page.evaluate("window.attachments()");

  test("with no accept the composer offers no attachments: no attach control, no strip, and a pasted file attaches nothing", async () => {
    await mount({});
    const shown = await attachments();
    assert.deepEqual(
      [shown.attach, shown.picker, shown.strip, shown.status],
      [null, null, null, null],
    );
    const pasted = await paste([["a.png", "image/png"]]);
    assert.deepEqual([pasted.files, pasted.prevented], [[], false]);
    const buttons: number = await page.evaluate(
      `document.querySelector("sl-composer").shadowRoot.querySelectorAll("button").length`,
    );
    assert.equal(buttons, 1, "send alone");
  });

  test("the attach control is a paperclip glyph button named Attach files, before the field, opening the picker limited to the accepted types", async () => {
    await mount({ accept: IMAGES });
    const shown = await attachments();
    assert.deepEqual(
      [shown.attach, shown.picker, shown.chips, shown.refusals, shown.status],
      ["Attach files", "image/png,image/jpeg,image/gif,image/webp", [], [], "status"],
    );
    const glyph = await glyphButton(
      page,
      `document.querySelector("sl-composer").shadowRoot.querySelector(".attach")`,
      paperclip,
    );
    assert.deepEqual(
      [glyph.classed, glyph.glyphs, glyph.matches, glyph.hidden, glyph.drawn, glyph.hint],
      [true, 1, true, "true", true, "Attach files"],
    );
    const order: { clicked: number; order: string[] } = await page.evaluate(`(() => {
      const root = document.querySelector("sl-composer").shadowRoot;
      const picker = root.querySelector("input[type=file]");
      let clicked = 0;
      picker.click = () => clicked++;
      root.querySelector(".attach").click();
      const order = [...root.querySelectorAll(".attach, textarea, .action")].map((el) =>
        el.matches(".attach") ? "attach" : el.matches(".action") ? "send" : el.localName);
      return { clicked, order };
    })()`);
    assert.equal(order.clicked, 1);
    assert.deepEqual(order.order, ["attach", "textarea", "send"]);
  });

  test("picked files show as named chips in order, each with a remove control named for its file", async () => {
    await mount({ accept: IMAGES });
    const shown = await pick([
      ["chart.png", "image/png"],
      ["photo.jpeg", "image/jpeg"],
      ["loop.gif", "image/gif"],
      ["still.webp", "image/webp"],
    ]);
    assert.deepEqual(shown.files, ["chart.png", "photo.jpeg", "loop.gif", "still.webp"]);
    assert.equal(shown.strip, "Attachments");
    assert.deepEqual(
      shown.chips.map(({ name, title, remove }) => [name, title, remove]),
      shown.files.map((name) => [name, name, `Remove ${name}`]),
    );
    const more = await pick([["more.png", "image/png"]]);
    assert.deepEqual(more.files, [...shown.files, "more.png"], "a second pick adds to the strip");
    const picker: string = await page.evaluate(
      `document.querySelector("sl-composer").shadowRoot.querySelector("input[type=file]").value`,
    );
    assert.equal(picker, "", "the picker is emptied, so the same file can be picked again");
  });

  test("image files pasted into the field attach; with no text pasted alongside, the paste inserts nothing", async () => {
    await mount({ accept: IMAGES, value: "draft" });
    const pasted = await paste([["Screenshot.png", "image/png"]]);
    assert.deepEqual([pasted.files, pasted.prevented], [["Screenshot.png"], true]);
    const both = await paste([["cell.png", "image/png"]], "a cell's text");
    assert.deepEqual([both.files, both.prevented], [["Screenshot.png", "cell.png"], false]);
    const text = await paste([], "only text");
    assert.deepEqual([text.files.length, text.prevented], [2, false]);
    const shown = await read();
    assert.equal(shown.value, "draft", "the composer's text is left to the field");
  });

  test("removing a chip drops its file and moves focus to the next remove control, the previous for the last, and the field for the only one", async () => {
    await mount({ accept: IMAGES });
    await pick([
      ["one.png", "image/png"],
      ["two.png", "image/png"],
      ["three.png", "image/png"],
    ]);
    const remove = (index: number): Promise<Attachments> =>
      page.evaluate(`(async () => {
        const composer = document.querySelector("sl-composer");
        composer.shadowRoot.querySelectorAll(".remove")[${index}].click();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        return window.attachments();
      })()`);
    const middle = await remove(1);
    assert.deepEqual(
      [middle.files, middle.focused],
      [["one.png", "three.png"], "Remove three.png"],
    );
    const last = await remove(1);
    assert.deepEqual([last.files, last.focused], [["one.png"], "Remove one.png"]);
    const only = await remove(0);
    assert.deepEqual([only.files, only.strip, only.focused], [[], null, "textarea"]);
  });

  test("a file of another type is refused, by the picker or by paste, with its reason shown beside the strip, and isn't attached", async () => {
    await mount({ accept: IMAGES });
    const shown = await pick([
      ["notes.txt", "text/plain"],
      ["chart.png", "image/png"],
      ["logo.svg", "image/svg+xml"],
    ]);
    assert.deepEqual(shown.files, ["chart.png"]);
    assert.deepEqual(shown.refusals, [
      "notes.txt isn't an accepted type: image/png, image/jpeg, image/gif, image/webp",
      "logo.svg isn't an accepted type: image/png, image/jpeg, image/gif, image/webp",
    ]);
    assert.ok(shown.shown, "the refusals are visible");
    const placed: { strip: number; refusals: number; field: number } = await page.evaluate(`(() => {
      const root = document.querySelector("sl-composer").shadowRoot;
      const top = (selector) => root.querySelector(selector).getBoundingClientRect().top;
      return { strip: top(".attachments"), refusals: top(".refusals"), field: top("textarea") };
    })()`);
    assert.ok(
      placed.strip < placed.refusals && placed.refusals < placed.field,
      `the refusals sit under the strip, above the field: ${JSON.stringify(placed)}`,
    );
    const pasted = await paste([["page.bmp", "image/bmp"]]);
    assert.deepEqual(pasted.files, ["chart.png"]);
    assert.deepEqual(pasted.refusals, [
      "page.bmp isn't an accepted type: image/png, image/jpeg, image/gif, image/webp",
    ]);
    const next = await pick([["more.png", "image/png"]]);
    assert.deepEqual([next.files, next.refusals], [["chart.png", "more.png"], []]);
  });

  test("the refusals' status is in the accessibility tree before any refusal, takes no room while empty, and a repeated refusal empties it before filling it again, moving nothing", async () => {
    await mount({ accept: IMAGES });
    const statuses = async (): Promise<number> => {
      const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
      return nodes.filter((node) => !node.ignored && node.role?.value === "status").length;
    };
    assert.equal(await statuses(), 1, "the empty region is a status in the tree");
    const empty: { region: number; field: number; host: number } = await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      const root = composer.shadowRoot;
      window.told = [];
      new MutationObserver(() => window.told.push({
        text: root.querySelector(".refusals").textContent.replace(/\\s+/g, " ").trim(),
        field: root.querySelector("textarea").getBoundingClientRect().top,
      })).observe(root.querySelector(".refusals"), { childList: true, subtree: true, characterData: true });
      return {
        region: root.querySelector(".refusals").getBoundingClientRect().height,
        field: root.querySelector("textarea").getBoundingClientRect().top,
        host: composer.getBoundingClientRect().top,
      };
    })()`);
    assert.deepEqual([empty.region, empty.field], [0, empty.host], "no room taken while empty");
    const refusal =
      "notes.txt isn't an accepted type: image/png, image/jpeg, image/gif, image/webp";
    await pick([["notes.txt", "text/plain"]]);
    await pick([["notes.txt", "text/plain"]]);
    const told: { text: string; field: number }[] = await page.evaluate("window.told");
    assert.deepEqual(
      told.map(({ text }) => text),
      [refusal, "", refusal],
      "the repeat empties the region, then fills it",
    );
    assert.ok(told[0].field > empty.field, "the first refusal takes its room");
    assert.deepEqual(
      told.map(({ field }) => field),
      [told[0].field, told[0].field, told[0].field],
      "the field holds still through the repeat",
    );
    assert.equal(await statuses(), 1);
  });

  test("a file larger than max-file-size, or past max-files, is refused with its reason, and the rest attach", async () => {
    await page.evaluate(`(async () => {
      const host = document.createElement("div");
      host.innerHTML = '<sl-composer accept="image/png,image/jpeg" max-files="2" max-file-size="5242880"></sl-composer>';
      document.querySelector("main").replaceChildren(host);
      await host.firstElementChild.updateComplete;
    })()`);
    const shown = await pick([
      ["huge.png", "image/png", 5242881],
      ["exact.png", "image/png", 5242880],
      ["small.jpeg", "image/jpeg", 10],
      ["third.png", "image/png", 10],
    ]);
    assert.deepEqual(shown.files, ["exact.png", "small.jpeg"]);
    assert.deepEqual(shown.refusals, [
      "huge.png is larger than 5.2 MB",
      "third.png is past the limit of 2 files",
    ]);
    const limits: unknown[] = await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      return [composer.accept, composer.maxFiles, composer.maxFileSize];
    })()`);
    assert.deepEqual(limits, ["image/png,image/jpeg", 2, 5242880]);
  });

  test("a limit that isn't a positive number is none, and a type/* in accept takes its subtypes", async () => {
    await mount({ accept: "image/*", maxFiles: 0, maxFileSize: -1 });
    const shown = await pick([
      ["a.png", "image/png", 9_000_000],
      ["b.avif", "image/avif"],
      ["c.txt", "text/plain"],
    ]);
    assert.deepEqual(shown.files, ["a.png", "b.avif"]);
    assert.equal(shown.refusals.length, 1);
  });

  test("maxFileSizes limits each media type apart: an exact type wins over a type/*, whatever their order and case, maxFileSize limits a type no entry matches, and each refusal names its file's limit", async () => {
    const specs: [string, string, number][] = [
      ["clip.wav", "audio/wav", 3001],
      ["exact.wav", "audio/wav", 3000],
      ["clip.mp3", "audio/mpeg", 2001],
      ["exact.mp3", "audio/mpeg", 2000],
      ["photo.png", "image/png", 1001],
      ["exact.png", "image/png", 1000],
    ];
    const sizes = [
      { "audio/*": 2000, "audio/wav": 3000 },
      { " Audio/WAV ": 3000, "AUDIO/*": 2000 },
    ];
    for (const maxFileSizes of sizes) {
      const where = JSON.stringify(maxFileSizes);
      await mount({ accept: "image/*, audio/*", maxFileSize: 1000, maxFileSizes });
      const shown = await pick(specs);
      assert.deepEqual(shown.files, ["exact.wav", "exact.mp3", "exact.png"], where);
      assert.deepEqual(
        shown.refusals,
        [
          "clip.wav is larger than 3 kB",
          "clip.mp3 is larger than 2 kB",
          "photo.png is larger than 1 kB",
        ],
        where,
      );
    }
    const after: Attachments = await page.evaluate(`(() => {
      Object.assign(document.querySelector("sl-composer"), { maxFileSize: 5000, maxFileSizes: { "audio/*": 9000 } });
      return window.attachments();
    })()`);
    assert.deepEqual(
      after.refusals,
      [
        "clip.wav is larger than 3 kB",
        "clip.mp3 is larger than 2 kB",
        "photo.png is larger than 1 kB",
      ],
      "a limit changed later leaves a refusal's own",
    );
  });

  test("a maxFileSizes entry that isn't a positive number is no limit for the types it matches, and a value that isn't an object sets none", async () => {
    for (const entry of [0, -1, null, "10"]) {
      await mount({
        accept: "image/*, audio/*",
        maxFileSize: 10,
        maxFileSizes: { "audio/*": 20, "audio/wav": entry },
      });
      const shown = await pick([
        ["long.wav", "audio/wav", 9000],
        ["long.mp3", "audio/mpeg", 9000],
        ["photo.png", "image/png", 9000],
      ]);
      assert.deepEqual(shown.files, ["long.wav"], JSON.stringify(entry));
      assert.deepEqual(
        shown.refusals,
        ["long.mp3 is larger than 20 bytes", "photo.png is larger than 10 bytes"],
        JSON.stringify(entry),
      );
    }
    for (const maxFileSizes of [null, 7, "audio/wav", []]) {
      await mount({ accept: "audio/*", maxFileSize: 10, maxFileSizes });
      const shown = await pick([["long.wav", "audio/wav", 9000]]);
      assert.deepEqual(
        [shown.files, shown.refusals],
        [[], ["long.wav is larger than 10 bytes"]],
        JSON.stringify(maxFileSizes),
      );
    }
    await mount({ accept: "image/*, audio/*", maxFileSizes: { "audio/*": 20 } });
    const unmatched = await pick([["photo.png", "image/png", 9000]]);
    assert.deepEqual(unmatched.files, ["photo.png"], "no entry and no maxFileSize is no limit");
    const attribute: boolean = await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      composer.setAttribute("maxfilesizes", "1");
      composer.setAttribute("max-file-sizes", "1");
      await composer.updateComplete;
      return typeof composer.maxFileSizes === "object";
    })()`);
    assert.ok(attribute, "maxFileSizes is a property alone");
  });

  test("send carries the attached files with the text, then clears the strip and its refusals; files alone don't make it sendable", async () => {
    await mount({ accept: IMAGES });
    await pick([
      ["chart.png", "image/png"],
      ["notes.txt", "text/plain"],
    ]);
    const blank = await callSend();
    assert.deepEqual(blank.sent, [], "files with no text send nothing");
    assert.deepEqual((await attachments()).files, ["chart.png"]);
    const sent: { names: string[][]; texts: string[]; files: boolean } =
      await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      const names = [];
      const texts = [];
      let files = false;
      composer.addEventListener("send", (event) => {
        names.push(event.detail.files.map((file) => file.name));
        texts.push(event.detail.text);
        files = event.detail.files.every((file) => file instanceof File);
      });
      composer.value = "What does this show?";
      await composer.updateComplete;
      composer.shadowRoot.querySelector(".action").click();
      return { names, texts, files };
    })()`);
    assert.deepEqual(sent, {
      names: [["chart.png"]],
      texts: ["What does this show?"],
      files: true,
    });
    const after = await attachments();
    assert.deepEqual([after.files, after.chips, after.refusals, after.strip], [[], [], [], null]);
  });

  test("send clears the files before send goes out, so a listener that restores them keeps them", async () => {
    await mount({ accept: IMAGES, value: "draft" });
    await pick([["kept.png", "image/png"]]);
    const after: Attachments = await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      composer.addEventListener("send", (event) => (composer.files = event.detail.files), { once: true });
      composer.send();
      return window.attachments();
    })()`);
    assert.deepEqual(
      [after.files, after.chips.map(({ name }) => name)],
      [["kept.png"], ["kept.png"]],
    );
  });

  test("while disabled, the attach and remove controls are disabled, and neither a pick nor a paste attaches", async () => {
    await mount({ accept: IMAGES });
    await pick([["kept.png", "image/png"]]);
    const shown: { attach: boolean } = await page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      composer.disabled = true;
      await composer.updateComplete;
      return { attach: composer.shadowRoot.querySelector(".attach").disabled };
    })()`);
    const picked = await pick([["more.png", "image/png"]]);
    const pasted = await paste([["pasted.png", "image/png"]]);
    assert.equal(shown.attach, true);
    assert.deepEqual(
      [picked.files, picked.chips.map(({ disabled }) => disabled), pasted.files],
      [["kept.png"], [true], ["kept.png"]],
    );
  });

  test("busy, the composer still takes attachments for the next message", async () => {
    await mount({ accept: IMAGES, busy: true });
    const shown = await pick([["next.png", "image/png"]]);
    assert.deepEqual(shown.files, ["next.png"]);
  });

  test("ten attachments with 200-character names wrap as a strip, each chip cut with an ellipsis inside the composer's width, at 390px and 1280px, nothing scrolling sideways", async () => {
    for (const width of ["390px", "1280px"]) {
      const shown: {
        sideways: number;
        rows: number;
        outside: number;
        cut: boolean[];
        ellipsis: boolean;
      } = await page.evaluate(`(async () => {
        const composer = await window.mount({ accept: ${JSON.stringify(IMAGES)} });
        composer.style.inlineSize = "${width}";
        const specs = Array.from({ length: 10 }, (_, i) =>
          [String(i) + "-" + "W".repeat(194) + ".png", "image/png"]);
        await window.pick(specs);
        const root = composer.shadowRoot;
        const strip = root.querySelector(".attachments").getBoundingClientRect();
        const chips = [...root.querySelectorAll(".attachment")];
        const tops = new Set(chips.map((chip) => Math.round(chip.getBoundingClientRect().top)));
        const names = chips.map((chip) => chip.querySelector(".name"));
        return {
          sideways: Math.max(composer.scrollWidth - composer.clientWidth,
            document.documentElement.scrollWidth - document.documentElement.clientWidth),
          rows: tops.size,
          outside: chips.filter((chip) => {
            const rect = chip.getBoundingClientRect();
            return rect.left < strip.left - 0.5 || rect.right > strip.right + 0.5;
          }).length,
          cut: names.map((name) => name.scrollWidth > name.clientWidth),
          ellipsis: names.every((name) => getComputedStyle(name).textOverflow === "ellipsis"),
        };
      })()`);
      assert.ok(shown.sideways <= 0, `${width}: scrolls sideways by ${shown.sideways}`);
      assert.equal(shown.rows, 10, `${width}: each long chip takes a row of the strip`);
      assert.equal(shown.outside, 0, `${width}: chips outside the strip`);
      assert.deepEqual(shown.cut, Array(10).fill(true), `${width}: each name cut`);
      assert.ok(shown.ellipsis, `${width}: cut with an ellipsis`);
    }
  });

  test("short names share the strip's rows, wrapping between chips", async () => {
    const rows: number = await page.evaluate(`(async () => {
      const composer = await window.mount({ accept: ${JSON.stringify(IMAGES)} });
      composer.style.inlineSize = "390px";
      await window.pick(Array.from({ length: 10 }, (_, i) => ["shot-" + i + ".png", "image/png"]));
      const chips = [...composer.shadowRoot.querySelectorAll(".attachment")];
      return new Set(chips.map((chip) => Math.round(chip.getBoundingClientRect().top))).size;
    })()`);
    assert.ok(rows > 1 && rows < 10, `ten short chips in ${rows} rows`);
  });

  interface Command {
    id: string;
    name: string;
    source?: string;
    description?: string;
  }

  interface Listed {
    open: boolean;
    rows: string[];
    current: string | null;
    active: string | null;
    activeId: string | null;
    told: string | null;
    value: string;
    chosen: string[];
    chips: string[];
    focused: string | null;
    expanded: string | null;
    heard: string[];
  }

  const COMMANDS: Command[] = [
    { id: "a", name: "Audit", source: "checks", description: "Looks for a leak, then reports" },
    { id: "b", name: "release", description: "Tags the version" },
    { id: "c", name: "report", source: "writing", description: "Writes the week's summary" },
    { id: "d", name: "pre-release", source: "checks" },
  ];
  const many = (count: number): Command[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `id ${i}`,
      name: `command-${i}`,
      source: "examples",
      description: `Does thing ${i}`,
    }));
  const listed = (): Promise<Listed> =>
    page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      await composer.updateComplete;
      await composer.updateComplete;
      const root = composer.shadowRoot;
      const field = root.querySelector("textarea");
      const list = root.querySelector("[role=listbox]");
      const id = field.getAttribute("aria-activedescendant");
      const name = (row) => row?.querySelector(".name").textContent ?? null;
      return {
        open: list?.matches(":popover-open") ?? false,
        rows: [...(list?.querySelectorAll("[role=option]") ?? [])].map(name),
        current: name(list?.querySelector("[aria-selected=true]")),
        active: id === null ? null : name(root.getElementById(id)),
        activeId: id,
        told: root.querySelector(".announced")?.textContent ?? null,
        value: composer.value,
        chosen: composer.chosen.map(({ id }) => id),
        chips: [...root.querySelectorAll(".attachment")].map((chip) => chip.querySelector(".name").textContent),
        focused: root.activeElement?.getAttribute("aria-label") ?? root.activeElement?.localName ?? null,
        expanded: root.querySelector(".offer")?.getAttribute("aria-expanded") ?? null,
        heard: window.pressed ?? [],
      };
    })()`);
  const listen = () =>
    page.evaluate(`(() => {
      window.pressed = [];
      const composer = document.querySelector("sl-composer");
      for (const capture of [true, false]) {
        composer.addEventListener("keydown", (event) => window.pressed.push(event.key), { capture });
      }
      composer.addEventListener("keydown", (event) => {
        if (event.isComposing || event.keyCode === 229) return;
        if (!(event.composedPath()[0] instanceof HTMLTextAreaElement)) return;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key !== "Enter") return;
        event.preventDefault();
        composer.send();
      });
    })()`);
  const enter = () => press("Enter", { keyCode: 13, text: "\r" });
  const tab = () => press("Tab", { keyCode: 9 });
  const escape = () => press("Escape", { keyCode: 27 });
  const down = () => press("ArrowDown", { keyCode: 40 });
  const up = () => press("ArrowUp", { keyCode: 38 });
  const backspace = () => press("Backspace", { keyCode: 8 });
  const command = (
    name: "cut" | "paste" | "undo" | "redo" | "deleteWordBackward" | "deleteWordForward",
  ) => page.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", commands: [name] });
  const keys = async (text: string) => {
    for (const key of text) await press(key, { code: "", text: key });
  };
  const left = async (times: number, modifiers = 0) => {
    for (let i = 0; i < times; i++) await press("ArrowLeft", { keyCode: 37, modifiers });
  };
  const right = async (times: number, modifiers = 0) => {
    for (let i = 0; i < times; i++) await press("ArrowRight", { keyCode: 39, modifiers });
  };
  const home = () => press("Home", { keyCode: 36 });
  const end = () => press("End", { keyCode: 35 });
  const remove = () => press("Delete", { keyCode: 46 });
  const SHIFT = 8;
  const hold = (key: string, keyCode: number) =>
    page.cdp("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      key,
      code: key,
      windowsVirtualKeyCode: keyCode,
      autoRepeat: true,
    });
  const click = async (selector: string) => {
    const { x, y }: { x: number; y: number } = await page.evaluate(`(() => {
      const { left, top, width, height } = document.querySelector("sl-composer").shadowRoot
        .querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    })()`);
    for (const event of ["mousePressed", "mouseReleased"]) {
      await page.cdp("Input.dispatchMouseEvent", {
        type: event,
        x,
        y,
        button: "left",
        clickCount: 1,
      });
    }
  };
  const low = () =>
    page.evaluate(`void (document.querySelector("sl-composer").style.marginBlockStart = "24rem")`);
  const offer = async (fields: Record<string, unknown> = {}) => {
    await mount({ commands: COMMANDS, ...fields });
    await low();
    await listen();
    await focusField();
  };

  test("with no commands, or only malformed ones, the composer has no command control, list, status, or ARIA for one, and / is text", async () => {
    for (const commands of [
      undefined,
      [],
      null,
      "x",
      [null, {}, { id: "a" }, { id: "", name: "x" }],
    ]) {
      await mount(commands === undefined ? {} : { commands });
      await focusField();
      await type("/");
      const shown: { parts: string[]; attributes: string[]; value: string } =
        await page.evaluate(`(() => {
          const composer = document.querySelector("sl-composer");
          const root = composer.shadowRoot;
          return {
            parts: [...root.querySelectorAll("*")].map((el) => el.localName),
            attributes: root.querySelector("textarea").getAttributeNames(),
            value: composer.value,
          };
        })()`);
      assert.deepEqual(shown, {
        parts: ["label", "div", "textarea", "button", "span", "span"],
        attributes: ["id", "rows", "style", "placeholder"],
        value: "/",
      });
    }
  });

  test("a / typed as the first character opens the list, its first row current, and sends commands-open once", async () => {
    await offer();
    await page.evaluate(`(() => {
      window.opens = [];
      document.addEventListener("commands-open", (event) =>
        window.opens.push([event.detail, event.bubbles, event.composed]), { once: true });
    })()`);
    assert.equal((await listed()).open, false);
    await type("/");
    const shown = await listed();
    assert.deepEqual(
      [shown.open, shown.rows, shown.current, shown.active, shown.focused, shown.told],
      [
        true,
        ["Audit", "release", "report", "pre-release"],
        "Audit",
        "Audit",
        "textarea",
        "4 commands",
      ],
    );
    await type("re");
    assert.deepEqual((await read()).sent, ["commands-open"]);
    assert.deepEqual(await page.evaluate("window.opens"), [[{}, true, true]]);
  });

  test("a / that isn't typed first, or a text set or pasted, opens nothing", async () => {
    await offer();
    await type("a");
    assert.equal((await listed()).open, false);
    await type("/");
    assert.equal((await listed()).open, false);
    await mount({ commands: COMMANDS, value: "/re" });
    await focusField();
    await type("l");
    assert.equal((await listed()).open, false, "a text the app set");
    await mount({ commands: COMMANDS });
    await focusField();
    await type("x/re");
    await page.evaluate(
      `document.querySelector("sl-composer").shadowRoot.querySelector("textarea").setSelectionRange(1, 4)`,
    );
    await command("cut");
    await backspace();
    assert.equal((await listed()).value, "");
    await command("paste");
    const pasted = await listed();
    assert.deepEqual([pasted.open, pasted.value], [false, "/re"]);
  });

  test("what follows / matches names before descriptions, ignoring case; with no match the list closes, the text stays, and a match opens it again", async () => {
    await offer();
    await type("/RE");
    const wide = await listed();
    assert.deepEqual(wide.rows, ["release", "report", "pre-release", "Audit"]);
    await type("p");
    const narrowed = await listed();
    assert.notEqual(narrowed.activeId, wide.activeId, "the new first row is another descendant");
    assert.deepEqual([narrowed.rows, narrowed.told], [["report", "Audit"], "2 commands"]);
    await type("ort");
    await type("s");
    assert.deepEqual((await listed()).rows, ["Audit"]);
    assert.equal((await listed()).told, "1 command");
    await type("x");
    const none = await listed();
    assert.deepEqual(
      [none.open, none.active, none.told, none.value],
      [false, null, "", "/REportsx"],
    );
    await backspace();
    assert.equal((await listed()).open, true);
  });

  test("a message that starts with a path is sent as text", async () => {
    await offer();
    for (const letter of "/etc/hosts") await type(letter);
    assert.equal((await listed()).open, false);
    await enter();
    const { heard } = await read();
    assert.deepEqual(heard.at(-1)?.detail, { text: "/etc/hosts", files: [], chosen: [] });
  });

  test("the arrows move the current row, round both ends, and no listener on the composer hears them", async () => {
    await offer();
    await type("/");
    const seen = [];
    for (const move of [down, down, up, up, up, down]) {
      await move();
      const { current, active } = await listed();
      assert.equal(active, current);
      seen.push(current);
    }
    assert.deepEqual(seen, ["release", "report", "release", "Audit", "pre-release", "Audit"]);
    assert.deepEqual((await listed()).heard, []);
  });

  for (const [key, act] of [
    ["Enter", enter],
    ["Tab", tab],
  ] as const) {
    test(`${key} picks the current row: the typed text clears, the chip shows, focus stays, and the app's keys hear nothing until the next press`, async () => {
      await offer();
      await type("/rel");
      await act();
      await hold(key, key === "Enter" ? 13 : 9);
      const shown = await listed();
      assert.deepEqual(
        [shown.open, shown.value, shown.chosen, shown.chips, shown.focused, shown.told],
        [false, "", ["b"], ["/release"], "textarea", "release chosen"],
      );
      assert.deepEqual(shown.heard, []);
      assert.ok(!(await read()).sent.includes("send"));
      await enter();
      assert.deepEqual((await listed()).heard, ["Enter", "Enter"]);
      assert.ok((await read()).sent.includes("send"));
    });
  }

  test("Escape closes the list alone, a held one included, the text stays, and typing on doesn't open it", async () => {
    await offer({ busy: true });
    await type("/re");
    await escape();
    await hold("Escape", 27);
    const shown = await listed();
    assert.deepEqual([shown.open, shown.value, shown.heard], [false, "/re", []]);
    await type("l");
    assert.equal((await listed()).open, false);
    await escape();
    assert.deepEqual((await listed()).heard, ["Escape", "Escape"], "the next is the app's");
  });

  test("Escape with the list open leaves a dialog around the composer open", async () => {
    await offer();
    await page.evaluate(`(() => {
      const dialog = document.createElement("dialog");
      dialog.append(document.querySelector("sl-composer"));
      document.querySelector("main").append(dialog);
      dialog.showModal();
      window.focusField();
    })()`);
    await type("/");
    assert.equal((await listed()).open, true);
    await escape();
    assert.equal((await listed()).open, false);
    assert.equal(await page.evaluate(`document.querySelector("dialog").open`), true);
  });

  test("a key pressed with a modifier, or while an input method composes, is left to the field and the app", async () => {
    await offer();
    await type("/");
    for (const modifiers of [1, 2, 4]) {
      await press("Enter", { keyCode: 13, modifiers });
    }
    assert.deepEqual((await listed()).chosen, []);
    await page.evaluate("void (window.pressed.length = 0)");
    for (const init of ["isComposing: true", "keyCode: 229"]) {
      for (const key of ["Enter", "Tab", "Escape", "ArrowDown"]) {
        const prevented: boolean = await page.evaluate(`(() => {
          const event = new KeyboardEvent("keydown", {
            key: "${key}", ${init}, bubbles: true, composed: true, cancelable: true });
          document.querySelector("sl-composer").shadowRoot.querySelector("textarea").dispatchEvent(event);
          return event.defaultPrevented;
        })()`);
        assert.equal(prevented, false, `${key}, ${init}`);
      }
    }
    const shown = await listed();
    assert.deepEqual([shown.open, shown.current, shown.chosen], [true, "Audit", []]);
    assert.equal(shown.heard.length, 16);
    await page.cdp("Input.imeSetComposition", { text: "rep", selectionStart: 3, selectionEnd: 3 });
    const composing = await listed();
    assert.deepEqual([composing.rows, composing.value], [["report", "Audit"], "/rep"]);
    await type("rep");
    await enter();
    const picked = await listed();
    assert.deepEqual([picked.value, picked.chosen], ["", ["c"]]);
  });

  test("with the list closed the composer leaves every key to the app and the field", async () => {
    await offer();
    const acts = [down, up, escape, enter, tab];
    for (const act of acts) {
      await focusField();
      await act();
    }
    assert.deepEqual(
      (await listed()).heard,
      ["ArrowDown", "ArrowUp", "Escape", "Enter", "Tab"].flatMap((key) => [key, key]),
    );
  });

  test("the command control is a glyph button named Choose a command, after Attach files, that opens every command and closes the list", async () => {
    await offer({ accept: IMAGES });
    const glyph = await glyphButton(
      page,
      `document.querySelector("sl-composer").shadowRoot.querySelector(".offer")`,
      commandPalette,
    );
    assert.deepEqual(
      [glyph.classed, glyph.matches, glyph.hidden, glyph.drawn, glyph.hint],
      [true, true, "true", true, "Choose a command"],
    );
    const order: string[] = await page.evaluate(
      `[...document.querySelector("sl-composer").shadowRoot.querySelectorAll(".composer > :is(button, textarea)")].map((el) => el.getAttribute("aria-label") ?? el.localName)`,
    );
    assert.deepEqual(order, ["Attach files", "Choose a command", "textarea", "button"]);
    await click(".offer");
    const open = await listed();
    assert.deepEqual(
      [open.open, open.rows.length, open.focused, open.expanded],
      [true, 4, "textarea", "true"],
    );
    await click(".offer");
    const closed = await listed();
    assert.deepEqual([closed.open, closed.focused, closed.expanded], [false, "textarea", "false"]);
  });

  test("pressed by Enter, the command control opens the list, and that Enter held picks and types nothing", async () => {
    await offer();
    await press("Tab", { keyCode: 9, modifiers: 8 });
    assert.equal((await listed()).focused, "Choose a command");
    await enter();
    await hold("Enter", 13);
    const shown = await listed();
    assert.deepEqual(
      [shown.open, shown.focused, shown.value, shown.chosen],
      [true, "textarea", "", []],
    );
  });

  test("opened by the control over a draft, a pick leaves the draft, and typing goes on with it and closes the list", async () => {
    await offer({ value: "to the team" });
    await click(".offer");
    await enter();
    const picked = await listed();
    assert.deepEqual([picked.value, picked.chosen], ["to the team", ["a"]]);
    await page.evaluate(
      `document.querySelector("sl-composer").shadowRoot.querySelector("textarea").setSelectionRange(11, 11)`,
    );
    await click(".offer");
    assert.equal((await listed()).open, true);
    await type("!");
    const typed = await listed();
    assert.deepEqual([typed.open, typed.value], [false, "to the team!"]);
  });

  const typedBefore = async (draft: string, typed: string) => {
    await offer({ value: draft });
    await home();
    await keys(typed);
  };
  const shownList = async () => {
    const { open, rows, value } = await listed();
    return { open, rows, value };
  };
  const pickCurrent = async () => {
    await enter();
    const { value, chosen } = await listed();
    return { value, chosen };
  };

  test("the whole typed /… is matched with the caret inside it, and a pick clears all of it", async () => {
    await offer();
    await keys("/reprt");
    assert.equal((await listed()).open, false);
    await left(2);
    await keys("o");
    assert.deepEqual(await shownList(), {
      open: true,
      rows: ["report", "Audit"],
      value: "/report",
    });
    assert.deepEqual(await pickCurrent(), { value: "", chosen: ["c"] });

    await keys("/relxease");
    await left(4);
    await backspace();
    assert.deepEqual(await shownList(), {
      open: true,
      rows: ["release", "pre-release"],
      value: "/release",
    });
    assert.deepEqual(await pickCurrent(), { value: "", chosen: ["b"] });

    await keys("/repot");
    await left(2);
    await backspace();
    assert.deepEqual(
      await shownList(),
      { open: false, rows: [], value: "/reot" },
      "not up to the caret",
    );
  });

  test("a / typed before a draft leaves the draft whole: it isn't matched, and a pick keeps it, wherever the caret is in the /…", async () => {
    await typedBefore("the week", "/rep");
    assert.deepEqual(await shownList(), {
      open: true,
      rows: ["report", "Audit"],
      value: "/repthe week",
    });
    assert.deepEqual(await pickCurrent(), { value: "the week", chosen: ["c"] });

    await typedBefore("the week", "/rprt");
    await left(3);
    await keys("e");
    assert.equal((await shownList()).open, false);
    await right(1);
    await keys("o");
    assert.deepEqual((await shownList()).rows, ["report", "Audit"]);
    assert.deepEqual(await pickCurrent(), { value: "the week", chosen: ["c"] });
  });

  test("typing or deleting in the draft after a /… closes the list and stays in the draft, and typing in the /… again opens it", async () => {
    for (const edit of [() => keys("!"), backspace]) {
      await typedBefore("the week", "/re");
      await end();
      await edit();
      const { open, value } = await shownList();
      assert.equal(open, false);
      await home();
      await right(3);
      await keys("p");
      assert.deepEqual((await shownList()).rows, ["report", "Audit"]);
      assert.equal((await pickCurrent()).value, value.slice(3));
    }
  });

  test("commands that arrive while the caret is in the draft after a /… open nothing", async () => {
    await typedBefore("the week", "/re");
    await end();
    await keys("!");
    await page.evaluate(
      `void (document.querySelector("sl-composer").commands = ${JSON.stringify(COMMANDS.slice(1))})`,
    );
    assert.equal((await listed()).open, false);
  });

  test("an edit from the /… into the draft leaves the rest of the draft, and what it inserts is matched", async () => {
    await typedBefore("the week", "/re");
    await remove();
    assert.equal((await shownList()).value, "/rehe week");
    assert.equal((await shownList()).open, true);
    assert.deepEqual(await pickCurrent(), { value: "he week", chosen: ["b"] });

    await typedBefore("the week", "/rex");
    await left(1);
    await right(5, SHIFT);
    await type("port");
    assert.deepEqual(await shownList(), {
      open: true,
      rows: ["report", "Audit"],
      value: "/reportweek",
    });
    assert.deepEqual(await pickCurrent(), { value: "week", chosen: ["c"] });
  });

  test("an undo or redo ends the /…: the list closes, typing on opens nothing, and the command control lists every command and clears nothing", async () => {
    await typedBefore("port 3", "/re");
    await right(1);
    await command("deleteWordForward");
    assert.equal((await shownList()).value, "/rep 3");
    await command("undo");
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/report 3" });
    await click(".offer");
    assert.equal((await shownList()).rows.length, 4);
    assert.deepEqual(await pickCurrent(), { value: "/report 3", chosen: ["a"] });

    await typedBefore("port", "/re");
    await left(1);
    await right(3, SHIFT);
    await backspace();
    assert.equal((await shownList()).open, true);
    await command("undo");
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/report" });
    await command("redo");
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/rrt" });

    await typedBefore("the week", "/rep");
    await left(1);
    await backspace();
    await command("undo");
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/repthe week" });
    await keys("o");
    assert.equal((await shownList()).open, false, "an undo wholly inside the /…");
    await home();
    await keys("/");
    assert.equal((await shownList()).rows.length, 4, "a / typed first opens it again");
    assert.equal((await pickCurrent()).value, "/reopthe week");
  });

  const keepsAll = async (value: string, what?: string) => {
    assert.deepEqual(await shownList(), { open: false, rows: [], value }, what);
    await click(".offer");
    assert.deepEqual(await pickCurrent(), { value, chosen: ["a"] }, what);
  };

  const compose = (text: string, caret: number, replaced?: [number, number]) =>
    page.cdp("Input.imeSetComposition", {
      text,
      selectionStart: caret,
      selectionEnd: caret,
      ...(replaced ? { replacementStart: replaced[0], replacementEnd: replaced[1] } : {}),
    });

  test("composing in the draft after a /… closes the list and takes none of the draft, wherever the input method's caret is", async () => {
    await typedBefore("the week", "/re");
    await page.evaluate(
      `void (document.querySelector("sl-composer").commands = [{ id: "r", name: "rethink" }])`,
    );
    await listed();
    await right(1);
    await compose("hink", 0);
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/rethinkhe week" });
    await type("hink");
    assert.equal((await shownList()).open, false);
    await click(".offer");
    assert.equal((await pickCurrent()).value, "/rethinkhe week");

    await typedBefore("rest", "/");
    await right(2);
    await compose("re", 2);
    await type("re");
    await keepsAll("/rerest", "a repeat of the draft's start");

    await typedBefore("port", "/re");
    await compose("repor", 1, [1, 5]);
    assert.deepEqual(
      await shownList(),
      { open: false, rows: [], value: "/reporrt" },
      "a word that spans both",
    );

    await offer({ value: "/x" });
    await home();
    await right(1);
    await compose("re/", 2);
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/re/x" }, "a / set");
  });

  test("composing before the / ends the /…", async () => {
    await offer();
    await keys("/re");
    await home();
    await compose("x", 1);
    await type("x");
    await remove();
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "xre" });
  });

  test("an edit the field's events don't place ends the /…, such as one a script makes", async () => {
    const write = (value: string, told: boolean, inputType = "insertReplacementText") =>
      page.evaluate(`(() => {
        const field = document.querySelector("sl-composer").shadowRoot.querySelector("textarea");
        const event = { inputType: "${inputType}", bubbles: true, composed: true };
        if (${told}) field.dispatchEvent(new InputEvent("beforeinput", event));
        field.value = ${JSON.stringify(value)};
        field.dispatchEvent(new InputEvent("input", event));
      })()`);
    await typedBefore("port 3", "/re");
    await write("/reweek 3", true);
    await keepsAll("/reweek 3");

    await offer({ value: "rest", commands: [...COMMANDS, { id: "r", name: "rerere" }] });
    await home();
    await keys("/re");
    await write("/rererest", false);
    await keepsAll("/rererest");

    await typedBefore("port", "/re");
    await write("/reporrt", true, "insertCompositionText");
    await keepsAll("/reporrt", "a composed word that spans both");

    await typedBefore("the week", "/re");
    await write("/repthe week", true, "insertFromDrop");
    await keepsAll("/repthe week", "a drop");

    await typedBefore("the week", "/rep");
    await left(1, SHIFT);
    await write("/rethe week", true, "deleteByDrag");
    await keepsAll("/rethe week", "a drag");
  });

  test("composing in the /… matches the whole of it, wherever the input method's caret is, and a pick keeps the draft", async () => {
    await typedBefore("the week", "/r");
    await compose("epo", 0);
    assert.deepEqual((await shownList()).rows, ["report", "Audit"]);
    await compose("epor", 1);
    await type("epor");
    assert.deepEqual(await shownList(), {
      open: true,
      rows: ["report", "Audit"],
      value: "/reporthe week",
    });
    assert.deepEqual(await pickCurrent(), { value: "the week", chosen: ["c"] });
  });

  test("whatever edits come before it, a pick keeps all of a draft that isn't pasted after the /", async () => {
    const SEED = 1;
    const ROUNDS = 100;
    let state = SEED;
    const below = (n: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor((state / 2 ** 32) * n);
    };
    const drafted = (text: string) => text.replace(/[^A-Z ]/g, "");
    const everyWord = [{ id: "w", name: "rrrrreeeeerrreerreererererrer" }];
    let cleared = 0;
    for (let round = 0; round < ROUNDS; round++) {
      await offer({ value: ["REER", "RE REE"][below(2)], commands: everyWord });
      await home();
      await keys("/r");
      const done: string[] = [];
      let clip = "";
      for (let steps = 2 + below(8); steps > 0; steps--) {
        const at: { left: string; taken: string } = await page.evaluate(`(() => {
          const { value, selectionStart, selectionEnd } =
            document.querySelector("sl-composer").shadowRoot.querySelector("textarea");
          return { left: value.slice(0, selectionStart), taken: value.slice(selectionStart, selectionEnd) };
        })()`);
        const inDraft = drafted(at.left) !== "";
        const typed = ["r", "e", "re", "er"][below(4)];
        const text = inDraft ? typed.toUpperCase() : typed;
        const edits: [string, () => Promise<unknown>][] = [
          [`type ${text}`, () => keys(text)],
          [`compose ${text}`, () => compose(text, below(2)).then(() => type(text))],
          ["Backspace", backspace],
          ["Delete", remove],
          ["delete word back", () => command("deleteWordBackward")],
          ["delete word on", () => command("deleteWordForward")],
          ["Left", () => left(1 + below(3))],
          ["Right", () => right(1 + below(3))],
          ["select left", () => left(1 + below(4), SHIFT)],
          ["select right", () => right(1 + below(4), SHIFT)],
          ["Home /", () => home().then(() => keys("/"))],
          ["undo", () => command("undo")],
          ["redo", () => command("redo")],
        ];
        if (at.taken) {
          edits.push(["cut", () => command("cut").then(() => (clip = at.taken))]);
        }
        if (clip && (inDraft || drafted(clip) === "")) {
          edits.push(["paste", () => command("paste")]);
        }
        const [name, edit] = edits[below(edits.length)];
        await edit();
        done.push(name);
      }
      if (!(await listed()).open) await click(".offer");
      const { value } = await listed();
      const after = (await pickCurrent()).value;
      const trail = `seed ${SEED}, round ${round}: ${done.join(", ")}: ${value} left ${after}`;
      assert.deepEqual((await listed()).chosen, ["w"], trail);
      assert.equal(drafted(after), drafted(value), trail);
      if (after !== value) cleared++;
    }
    assert.ok(cleared > ROUNDS / 4, `${cleared} picks cleared a /…`);
  });

  test("deleting the typed / ends it, though the draft after it starts with one, as pasting over it and setting the text do", async () => {
    await typedBefore("/re", "/");
    assert.equal((await shownList()).open, true);
    await backspace();
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/re" });
    await click(".offer");
    assert.equal((await shownList()).rows.length, 4);
    assert.equal((await pickCurrent()).value, "/re", "the control leaves text it wasn't told of");

    await offer();
    await keys("/re");
    await left(3, SHIFT);
    await command("cut");
    await keys("/");
    assert.equal((await shownList()).open, true);
    await left(1, SHIFT);
    await command("paste");
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/re" });

    await typedBefore("the week", "/re");
    await page.evaluate(`void (document.querySelector("sl-composer").value = "/report")`);
    await listed();
    await end();
    await backspace();
    assert.deepEqual(await shownList(), { open: false, rows: [], value: "/repor" });
  });

  test("after Escape, the command control still leaves the draft a / was typed before", async () => {
    await typedBefore("report", "/");
    await escape();
    await click(".offer");
    assert.equal((await shownList()).rows.length, 4);
    assert.deepEqual(await pickCurrent(), { value: "report", chosen: ["a"] });

    await typedBefore("report", "/zz");
    await click(".offer");
    assert.equal((await shownList()).rows.length, 4, "no match lists every command");
    assert.deepEqual(await pickCurrent(), { value: "/zzreport", chosen: ["a"] });
  });

  test("a click on a row picks it, and focus never leaves the field", async () => {
    await offer();
    await page.evaluate(`(() => {
      window.blurs = 0;
      document.querySelector("sl-composer").shadowRoot.querySelector("textarea")
        .addEventListener("blur", () => window.blurs++);
    })()`);
    await type("/");
    await listed();
    await click("[role=option]:nth-child(3)");
    const shown = await listed();
    assert.deepEqual([shown.open, shown.value, shown.chosen], [false, "", ["c"]]);
    assert.equal(await page.evaluate("window.blurs"), 0);
  });

  test("the list closes when focus leaves the field, the composer is disabled or moved, its text is set, or its commands go", async () => {
    for (const change of [
      `composer.shadowRoot.querySelector("textarea").blur()`,
      `composer.disabled = true`,
      `composer.value = "set"`,
      `composer.commands = []`,
      `composer.remove(), document.querySelector("main").append(composer)`,
    ]) {
      await offer();
      await type("/");
      assert.equal((await listed()).open, true);
      await page.evaluate(
        `(() => { const composer = document.querySelector("sl-composer"); ${change}; })()`,
      );
      const { open, active, told } = await listed();
      assert.deepEqual([open, active, told || null], [false, null, null], change);
    }
  });

  test("commands replaced while the list is open keep the current row while its command is there, else the first", async () => {
    await offer();
    await type("/");
    await down();
    await down();
    const replace = (commands: Command[]) =>
      page.evaluate(
        `void (document.querySelector("sl-composer").commands = ${JSON.stringify(commands)})`,
      );
    await replace([{ id: "z", name: "zip" }, ...COMMANDS].reverse());
    const kept = await listed();
    assert.deepEqual([kept.open, kept.current, kept.active], [true, "report", "report"]);
    assert.equal(kept.rows.length, 5);
    await replace([COMMANDS[3], COMMANDS[0]]);
    assert.equal((await listed()).current, "pre-release");
    await type("new");
    assert.equal((await listed()).open, false);
    await replace([{ id: "n", name: "newest" }]);
    assert.deepEqual((await listed()).rows, ["newest"], "a match that arrives opens the list");
  });

  test("a command whose id an earlier one has, with no id or name, or with a source or description that isn't text, isn't offered", async () => {
    await offer({
      commands: [
        COMMANDS[0],
        { id: "a", name: "again" },
        { name: "x" },
        { id: "y" },
        { id: "s", name: "s", source: null },
        { id: "d", name: "d", description: 7 },
        COMMANDS[1],
      ],
    });
    await type("/");
    assert.deepEqual((await listed()).rows, ["Audit", "release"]);
  });

  test("a second pick replaces the chip, which stands before the files', and removing it returns focus to the field", async () => {
    await offer({ accept: IMAGES });
    await pick([["chart.png", "image/png"]]);
    for (const name of ["/audit", "/release"]) {
      await type(name);
      await tab();
    }
    const shown = await listed();
    assert.deepEqual([shown.chosen, shown.chips], [["b"], ["/release", "chart.png"]]);
    const strip = await attachments();
    assert.equal(strip.strip, "Command and attachments");
    assert.deepEqual(
      strip.chips.map(({ remove }) => remove),
      ["Remove release", "Remove chart.png"],
    );
    await page.evaluate(
      `document.querySelector("sl-composer").shadowRoot.querySelector(".command .remove").click()`,
    );
    const removed = await listed();
    assert.deepEqual(
      [removed.chosen, removed.chips, removed.focused],
      [[], ["chart.png"], "textarea"],
    );
  });

  test("the app sets the choice, held to one, with no commands offered, and reads it", async () => {
    await mount({ chosen: COMMANDS.slice(0, 2) });
    const shown = await listed();
    assert.deepEqual([shown.chosen, shown.chips], [["a"], ["/Audit"]]);
    assert.equal((await attachments()).strip, "Command");
    for (const value of ["null", "[]", "[{}]"]) {
      await page.evaluate(`void (document.querySelector("sl-composer").chosen = ${value})`);
      const none = await listed();
      assert.deepEqual([none.chosen, none.chips], [[], []], value);
    }
  });

  test("a chosen command is sent with no text, and send clears it first, so a listener that restores it keeps it", async () => {
    await mount({ chosen: [COMMANDS[1]] });
    assert.equal((await read()).actionDisabled, false);
    const sent = await clickAction();
    assert.deepEqual(
      sent.heard.map(({ detail }) => detail),
      [{ text: "", files: [], chosen: [COMMANDS[1]] }],
    );
    const after = await listed();
    assert.deepEqual([after.chosen, after.chips, sent.actionDisabled], [[], [], true]);
    await mount({ chosen: [COMMANDS[1]], value: "now" });
    await page.evaluate(`(() => {
      const composer = document.querySelector("sl-composer");
      composer.addEventListener("send", (event) => (composer.chosen = event.detail.chosen), { once: true });
      composer.send();
    })()`);
    assert.deepEqual((await listed()).chips, ["/release"]);
  });

  test("busy, a command is picked for the next message and nothing is sent; disabled, the control and the chip's remove are disabled", async () => {
    await offer({ busy: true });
    await type("/rel");
    await enter();
    assert.deepEqual((await listed()).chosen, ["b"]);
    await callSend();
    assert.ok(!(await read()).sent.includes("send"));
    await mount({ commands: COMMANDS, chosen: [COMMANDS[0]], disabled: true });
    const off: boolean[] = await page.evaluate(
      `[...document.querySelector("sl-composer").shadowRoot.querySelectorAll("button")].map((button) => button.disabled)`,
    );
    assert.deepEqual(off, [true, true, true]);
    assert.deepEqual((await callSend()).sent, []);
  });

  test("the accessibility tree gives the field its list and current row, and each row its name, source, and description", async () => {
    await offer();
    await type("/");
    await down();
    await down();
    assert.equal((await listed()).active, "report");
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const seen = nodes.filter(({ ignored }) => !ignored);
    const field = seen.find(({ role }) => role?.value === "textbox");
    const related = (property: string) => {
      const value = field?.properties?.find(({ name }) => name === property)?.value;
      const ids = value?.relatedNodes?.map(({ backendDOMNodeId }) => backendDOMNodeId) ?? [];
      return seen
        .filter(({ backendDOMNodeId }) => backendDOMNodeId && ids.includes(backendDOMNodeId))
        .map(({ role, name }) => [role?.value, name?.value]);
    };
    assert.deepEqual(related("controls"), [["listbox", "Commands"]]);
    assert.deepEqual(related("activedescendant"), [["option", "report, writing"]]);
    assert.deepEqual(
      seen
        .filter(({ role }) => role?.value === "option")
        .map(({ name, description }) => [name?.value, description?.value]),
      [
        ["Audit, checks", "Looks for a leak, then reports"],
        ["release", "Tags the version"],
        ["report, writing", "Writes the week's summary"],
        ["pre-release, checks", undefined],
      ],
    );
    assert.deepEqual(
      seen.filter(({ role }) => role?.value === "listbox").map(({ name }) => name?.value),
      ["Commands"],
    );
    assert.equal(seen.filter(({ role }) => role?.value === "status").length, 1);
  });

  interface Geometry {
    moved: boolean;
    sides: number[];
    gap: number;
    top: number;
    rows: number;
    scrolls: boolean;
    currentInside: boolean;
    sideways: number;
    overlaps: number;
    cut: boolean[];
    oneLine: boolean;
  }
  const geometry = (): Promise<Geometry> =>
    page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const root = composer.shadowRoot;
      const host = composer.getBoundingClientRect();
      const row = root.querySelector(".composer").getBoundingClientRect();
      const list = root.querySelector(".commands");
      const box = list.getBoundingClientRect();
      const current = list.querySelector("[aria-selected=true]").getBoundingClientRect();
      const first = list.querySelector("[role=option]");
      const name = first.querySelector(".name");
      const texts = [...first.querySelectorAll(".text-truncate")];
      return {
        moved: JSON.stringify(host) !== window.before,
        sides: [box.left - host.left, host.right - box.right],
        gap: row.top - box.bottom,
        top: box.top - visualViewport.offsetTop,
        rows: box.height / current.height,
        scrolls: list.scrollHeight > list.clientHeight,
        currentInside: current.top >= box.top - 0.5 && current.bottom <= box.bottom + 0.5,
        sideways: Math.max(list.scrollWidth - list.clientWidth, composer.scrollWidth - composer.clientWidth,
          document.documentElement.scrollWidth - document.documentElement.clientWidth),
        overlaps: name.getBoundingClientRect().right - (first.querySelector(".source")?.getBoundingClientRect().left ?? Infinity),
        cut: texts.map((text) => text.scrollWidth > text.clientWidth),
        oneLine: texts.every((text) => {
          const range = document.createRange();
          range.selectNodeContents(text);
          return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size === 1;
        }),
      };
    })()`);
  const LONG: Command[] = [
    {
      id: "long",
      name: "n".repeat(64),
      source: "s".repeat(64),
      description: "word ".repeat(205).slice(0, 1024),
    },
    ...many(99),
  ];
  const viewport = (width: number, height: number) =>
    page.cdp("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  const atFoot = () =>
    page.evaluate(`(async () => {
      const composer = document.querySelector("sl-composer");
      composer.style.cssText = "position: fixed; inset-inline: 8px; inset-block-end: 8px";
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      window.before = JSON.stringify(composer.getBoundingClientRect());
    })()`);

  for (const [width, height, short] of [
    [390, 844, false],
    [1280, 800, false],
    [390, 260, true],
    [390, 150, true],
  ] as const) {
    test(`at ${width} by ${height}, the list is as wide as the composer, over what is above the field, moving nothing, ${short ? "capped by the room there" : "about five rows tall"}, and keeps the current row in view`, async () => {
      try {
        await viewport(width, height);
        await offer({ commands: LONG });
        await atFoot();
        await type("/");
        await listed();
        const first = await geometry();
        assert.equal(first.moved, false);
        assert.ok(
          first.sides.every((side) => Math.abs(side) < 0.5),
          `sides ${first.sides}`,
        );
        assert.ok(first.gap > 0 && first.gap < 10, `gap ${first.gap}`);
        assert.ok(first.top >= 0, `top ${first.top}`);
        assert.ok(short ? first.rows < 5 : first.rows > 5 && first.rows < 6, `rows ${first.rows}`);
        assert.ok(first.scrolls);
        assert.ok(first.sideways <= 0, `sideways ${first.sideways}`);
        assert.ok(first.overlaps <= 0, `the name runs ${first.overlaps} into the source`);
        assert.equal(first.cut.at(-1), true, "the description is cut");
        assert.ok(first.oneLine);
        for (const [move, times] of [
          [down, 8],
          [up, 3],
          [up, 6],
          [down, 1],
        ] as const) {
          for (let i = 0; i < times; i++) await move();
          await listed();
          assert.ok((await geometry()).currentInside, "the current row is in view");
        }
      } finally {
        await page.cdp("Emulation.clearDeviceMetricsOverride");
      }
    });
  }

  test("the list stays where a reader scrolled it while the page around it scrolls", async () => {
    await offer({ commands: many(100) });
    await atFoot();
    await type("/");
    await listed();
    const at: number = await page.evaluate(`(async () => {
      const list = document.querySelector("sl-composer").shadowRoot.querySelector(".commands");
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      list.scrollTop = 900;
      await frame();
      const thread = document.querySelector("main").appendChild(document.createElement("div"));
      thread.style.cssText = "block-size: 100px; overflow: auto";
      thread.innerHTML = "<p style='block-size: 400px'></p>";
      thread.scrollTop = 200;
      await frame();
      return list.scrollTop;
    })()`);
    assert.equal(at, 900);
  });

  test("a viewport that shrinks under an open list, as a keyboard rising does, shrinks the list to the room left", async () => {
    try {
      await viewport(390, 844);
      await offer({ commands: many(100) });
      await atFoot();
      await type("/");
      await listed();
      const tall = await geometry();
      await viewport(390, 200);
      const small = await geometry();
      assert.ok(small.rows < tall.rows && small.top >= 0, `${small.rows} rows, top ${small.top}`);
      assert.ok(small.currentInside);
    } finally {
      await page.cdp("Emulation.clearDeviceMetricsOverride");
    }
  });

  test("the list is capped by the visual viewport where the layout viewport reaches above it", async () => {
    await offer({ commands: many(100) });
    await atFoot();
    await page.evaluate(`(() => {
      const { top } = document.querySelector("sl-composer").getBoundingClientRect();
      window.shift = top - 120;
      Object.defineProperty(visualViewport, "offsetTop", { configurable: true, get: () => window.shift });
    })()`);
    try {
      await type("/");
      await listed();
      const capped = await geometry();
      assert.ok(capped.top >= 0 && capped.rows < 5, `${capped.rows} rows, top ${capped.top}`);
      await page.evaluate(
        `window.shift = 0, visualViewport.dispatchEvent(new Event("resize")), undefined`,
      );
      assert.ok((await geometry()).rows > 5, "its resize fits the list again");
    } finally {
      await page.evaluate("void delete visualViewport.offsetTop");
    }
  });
});
