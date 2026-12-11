import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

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
        detail: { text: "Which stages ran?", files: [] },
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
      [{ text: "  first line\nsecond line  ", files: [] }],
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
        detail: { text: "  Which stages ran?\n", files: [] },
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
});
