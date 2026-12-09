import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { DEFAULTS } from "./support/profiles.ts";
import { served } from "./support/served.ts";

interface Call {
  id: string;
  tool: string;
  owner: string | null;
  summary: string | null;
  arguments: string | null;
  options: { kind: string; label: string; checked: boolean; name: string }[];
  note: string | null;
}

interface Shown {
  calls: Call[];
  count: string | null;
  send: { label: string; disabled: boolean } | null;
  empty: boolean;
}

interface Heard {
  type: string;
  detail: unknown;
  bubbles: boolean;
  composed: boolean;
}

interface AXNode {
  nodeId: string;
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  properties?: { name: string; value: { value: unknown } }[];
}

const search = {
  id: "call_1",
  tool: "search_documents",
  arguments: '{"query":"report","limit":5}',
  always: "Always allow search_documents",
};
const shell = { id: "call_2", tool: "shell", arguments: "ls -la ./notes" };
const fetched = {
  id: "call_3",
  tool: "fetch_url",
  owner: "Sub-agent Tape survey",
  summary: "Read the changelog to compare the releases.",
  arguments: '{"url":"https://example.com/changelog"}',
  always: "Always allow fetch_url",
};

const approve = { decision: "approve", always: false, note: "" };
const always = { decision: "approve", always: true, note: "" };
const deny = (note: string) => ({ decision: "deny", always: false, note });

describe("call decisions", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/call-decisions.js");
      window.heard = [];
      for (const type of ["choose", "decide"]) {
        document.addEventListener(type, (event) => window.heard.push({
          type, detail: event.detail, bubbles: event.bubbles, composed: event.composed,
        }));
      }
      window.mount = async (fields, choices, host) => {
        const element = Object.assign(document.createElement("sl-call-decisions"), fields);
        if (choices !== undefined) element.choices = new Map(Object.entries(choices));
        if (host) {
          element.addEventListener("choose", ({ detail }) => {
            element.choices = new Map(element.choices).set(detail.id, detail.choice);
          });
        }
        window.heard.length = 0;
        document.querySelector("main").replaceChildren(element);
        await element.updateComplete;
        return element;
      };
      window.read = async () => {
        const element = document.querySelector("sl-call-decisions");
        await element.updateComplete;
        const root = element.shadowRoot;
        const text = (part) => part?.textContent.trim() ?? null;
        return {
          calls: [...root.querySelectorAll("li")].map((li) => ({
            id: li.dataset.call,
            tool: text(li.querySelector(".tool")),
            owner: text(li.querySelector(".owner")),
            summary: text(li.querySelector(".summary")),
            arguments: li.querySelector(".arguments")?.textContent ?? null,
            options: [...li.querySelectorAll("input[type=radio]")].map((input) => ({
              kind: input.className,
              label: text(input.closest("label")),
              checked: input.checked,
              name: input.name,
            })),
            note: li.querySelector("textarea")?.value ?? null,
          })),
          count: text(root.querySelector(".count")),
          send: root.querySelector(".send") && {
            label: text(root.querySelector(".send")),
            disabled: root.querySelector(".send").disabled,
          },
          empty: root.children.length === 0,
        };
      };
      window.pick = async (index, kind) => {
        const element = document.querySelector("sl-call-decisions");
        element.shadowRoot.querySelectorAll("li")[index].querySelector("input." + kind).click();
        await element.updateComplete;
      };
      window.send = async () => {
        const element = document.querySelector("sl-call-decisions");
        element.shadowRoot.querySelector(".send").click();
        await element.updateComplete;
      };
    })`);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  const mount = (
    fields: Record<string, unknown>,
    choices?: Record<string, unknown>,
    host = false,
  ) =>
    page.evaluate(
      `window.mount(${JSON.stringify(fields)}, ${JSON.stringify(choices)}, ${host}).then(() => {})`,
    );
  const read = (): Promise<Shown> => page.evaluate("window.read()");
  const heard = (): Promise<Heard[]> => page.evaluate("window.heard");
  const pick = (index: number, kind: string) =>
    page.evaluate(`window.pick(${index}, ${JSON.stringify(kind)})`);
  const send = () => page.evaluate("window.send()");

  beforeEach(() => mount({ calls: [] }));

  test("each call shows its tool, owner, summary, and arguments, JSON formatted from its own tokens and other text as it is, and its choices", async () => {
    await mount({ calls: [fetched, shell] });
    const shown = await read();
    assert.deepEqual(
      shown.calls.map(({ id, tool, owner, summary, arguments: args }) => ({
        id,
        tool,
        owner,
        summary,
        args,
      })),
      [
        {
          id: "call_3",
          tool: "fetch_url",
          owner: "Sub-agent Tape survey",
          summary: "Read the changelog to compare the releases.",
          args: '{\n  "url": "https://example.com/changelog"\n}',
        },
        { id: "call_2", tool: "shell", owner: null, summary: null, args: "ls -la ./notes" },
      ],
    );
    assert.deepEqual(
      shown.calls[0].options.map(({ kind, label, checked }) => ({ kind, label, checked })),
      [
        { kind: "once", label: "Allow once", checked: false },
        { kind: "always", label: "Always allow fetch_url", checked: false },
        { kind: "deny", label: "Deny", checked: false },
      ],
    );
    const names = shown.calls.map(({ options }) => new Set(options.map(({ name }) => name)));
    assert.ok(
      names.every((set) => set.size === 1),
      "one radio group per call",
    );
    assert.notDeepEqual(names[0], names[1], "each call its own group");
    assert.deepEqual(
      [shown.count, shown.send],
      ["0 of 2 chosen", { label: "Send decisions", disabled: true }],
    );
  });

  test("JSON arguments keep their own tokens: the big number, 1.0, 1e3, and the duplicate key", async () => {
    const args = '{"2":1,"1":9007199254740993,"a":1.0,"b":1e3,"a":2}';
    await mount({ calls: [{ id: "c", tool: "t", arguments: args }] });
    const [call] = (await read()).calls;
    assert.equal(
      call.arguments,
      '{\n  "2": 1,\n  "1": 9007199254740993,\n  "a": 1.0,\n  "b": 1e3,\n  "a": 2\n}',
    );
  });

  test("Always allow is offered only when the call gives an always label, which it says", async () => {
    await mount({
      calls: [
        search,
        shell,
        { ...shell, id: "blank", always: "   " },
        { ...shell, id: "number", always: 1 },
      ],
    });
    const kinds = (await read()).calls.map(({ options }) =>
      options.map(({ kind, label }) => `${kind}: ${label}`),
    );
    assert.deepEqual(kinds, [
      ["once: Allow once", "always: Always allow search_documents", "deny: Deny"],
      ["once: Allow once", "deny: Deny"],
      ["once: Allow once", "deny: Deny"],
      ["once: Allow once", "deny: Deny"],
    ]);
  });

  test("each choice sends choose, bubbling and composed, with the call's id and its whole choice, the note kept", async () => {
    await mount({ calls: [search, shell] }, { call_2: deny("Not here.") });
    await pick(0, "once");
    await pick(0, "always");
    await pick(0, "deny");
    await pick(1, "once");
    assert.deepEqual(await heard(), [
      { type: "choose", detail: { id: "call_1", choice: approve }, bubbles: true, composed: true },
      { type: "choose", detail: { id: "call_1", choice: always }, bubbles: true, composed: true },
      {
        type: "choose",
        detail: { id: "call_1", choice: deny("") },
        bubbles: true,
        composed: true,
      },
      {
        type: "choose",
        detail: { id: "call_2", choice: { ...approve, note: "Not here." } },
        bubbles: true,
        composed: true,
      },
    ]);
  });

  test("typing a denial's note sends choose with the note as typed", async () => {
    await mount({ calls: [shell] }, { call_2: deny("") }, true);
    await page.evaluate(`document.querySelector("sl-call-decisions").shadowRoot
      .querySelector("textarea").focus()`);
    await page.cdp("Input.insertText", { text: "Use notes/" });
    const events = await heard();
    assert.deepEqual(events.at(-1), {
      type: "choose",
      detail: { id: "call_2", choice: deny("Use notes/") },
      bubbles: true,
      composed: true,
    });
    assert.equal((await read()).calls[0].note, "Use notes/");
  });

  test("it holds no choice: a choice the host doesn't set back unchecks, and the count stays", async () => {
    await mount({ calls: [search] });
    await pick(0, "once");
    const shown = await read();
    assert.equal((await heard()).length, 1, "choose went out");
    assert.deepEqual(
      shown.calls[0].options.map(({ checked }) => checked),
      [false, false, false],
    );
    assert.deepEqual([shown.count, shown.send?.disabled], ["0 of 1 chosen", true]);
  });

  test("the choices the host sets show checked, a denial with its note field", async () => {
    await mount(
      { calls: [search, shell, fetched] },
      { call_1: always, call_2: deny("Use drafts/"), call_3: approve },
    );
    const shown = await read();
    assert.deepEqual(
      shown.calls.map(({ options, note }) => ({
        checked: options.filter(({ checked }) => checked).map(({ kind }) => kind),
        note,
      })),
      [
        { checked: ["always"], note: null },
        { checked: ["deny"], note: "Use drafts/" },
        { checked: ["once"], note: null },
      ],
    );
  });

  test("Send stays disabled and sends nothing until every call is chosen; then it sends decide", async () => {
    await mount({ calls: [search, shell] }, {}, true);
    await send();
    assert.deepEqual([(await read()).send?.disabled, await heard()], [true, []]);
    await pick(0, "always");
    let shown = await read();
    assert.deepEqual([shown.count, shown.send?.disabled], ["1 of 2 chosen", true]);
    await send();
    assert.ok(!(await heard()).some(({ type }) => type === "decide"), "one call unchosen");
    await pick(1, "deny");
    shown = await read();
    assert.deepEqual([shown.count, shown.send?.disabled], ["2 of 2 chosen", false]);
    await send();
    assert.deepEqual((await heard()).at(-1), {
      type: "decide",
      detail: {},
      bubbles: true,
      composed: true,
    });
  });

  test("while busy, every control is disabled and nothing is sent", async () => {
    await mount({ calls: [search], busy: true }, { call_1: approve });
    const state: { fieldsets: boolean[]; send: boolean; reflected: boolean } =
      await page.evaluate(`(() => {
      const element = document.querySelector("sl-call-decisions");
      const root = element.shadowRoot;
      return {
        fieldsets: [...root.querySelectorAll("fieldset")].map((set) => set.disabled),
        send: root.querySelector(".send").disabled,
        reflected: element.hasAttribute("busy"),
      };
    })()`);
    assert.deepEqual(state, { fieldsets: [true], send: true, reflected: true });
    await page.evaluate(`document.querySelector("sl-call-decisions").shadowRoot
      .querySelector("form").requestSubmit()`);
    await pick(0, "deny");
    assert.deepEqual(await heard(), []);
  });

  test("validation: a call without an id or a tool, or with an id shown already, shows nothing; blank parts show nothing", async () => {
    await mount({
      calls: [
        null,
        "call",
        { tool: "no_id", arguments: "{}" },
        { id: "", tool: "empty_id", arguments: "{}" },
        { id: "no_tool", arguments: "{}" },
        { id: "blank_tool", tool: "  ", arguments: "{}" },
        { id: 7, tool: "numeric_id", arguments: "{}" },
        { id: "kept", tool: "kept", owner: " ", summary: "", arguments: "  " },
        { id: "kept", tool: "duplicate", arguments: "{}" },
        { id: "no_args", tool: "no_args", arguments: 3, owner: 4, summary: 5 },
      ],
    });
    const shown = await read();
    assert.deepEqual(
      shown.calls.map(({ id, tool, owner, summary, arguments: args }) => ({
        id,
        tool,
        owner,
        summary,
        args,
      })),
      [
        { id: "kept", tool: "kept", owner: null, summary: null, args: null },
        { id: "no_args", tool: "no_args", owner: null, summary: null, args: null },
      ],
    );
    assert.equal(shown.count, "0 of 2 chosen");
  });

  test("validation: calls that aren't a list, or none valid, show nothing", async () => {
    for (const calls of [[], null, "calls", { id: "x", tool: "t" }, [{ id: "x" }]]) {
      await mount({ calls });
      assert.deepEqual(
        await read(),
        { calls: [], count: null, send: null, empty: true },
        String(calls),
      );
    }
  });

  test("validation: a choice the call can't take counts as none, and choices that aren't a map are none", async () => {
    await mount(
      { calls: [shell, search] },
      { call_2: always, call_1: { decision: "maybe", always: false, note: "" } },
    );
    let shown = await read();
    assert.deepEqual(
      shown.calls.map(({ options }) => options.some(({ checked }) => checked)),
      [false, false],
      "Always allow on a call with no always label, and an unknown decision",
    );
    assert.deepEqual([shown.count, shown.send?.disabled], ["0 of 2 chosen", true]);
    await page.evaluate(`(async () => {
      const element = document.querySelector("sl-call-decisions");
      element.choices = { call_2: ${JSON.stringify(approve)} };
      await element.updateComplete;
    })()`);
    shown = await read();
    assert.equal(shown.count, "0 of 2 chosen");
  });

  test("each call is a group named by its tool, its choices a radio group, and the count a polite status", async () => {
    await mount({ calls: [fetched, shell] }, { call_2: approve });
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const named = (role: string) =>
      nodes
        .filter((node) => !node.ignored && node.role?.value === role)
        .map((node) => node.name?.value ?? "");
    const groups = named("group");
    assert.equal(groups.length, 2, groups.join(" | "));
    assert.match(groups[0], /^fetch_url\b/);
    assert.match(groups[1], /^shell$/);
    assert.deepEqual(named("radiogroup"), ["Decision", "Decision"]);
    const status = nodes.find((node) => !node.ignored && node.role?.value === "status");
    const live = status?.properties?.find(({ name }) => name === "live")?.value.value;
    assert.equal(live, "polite");
  });

  test("the keyboard reaches the choices, arrows choose natively, and the element binds no key", async () => {
    await mount({ calls: [search] }, {}, true);
    await page.evaluate(`document.querySelector("sl-call-decisions").shadowRoot
      .querySelector("input.once").focus()`);
    const key = async (key: string, code: string, keyCode: number) => {
      await page.cdp("Input.dispatchKeyEvent", {
        type: "keyDown",
        key,
        code,
        windowsVirtualKeyCode: keyCode,
      });
      await page.cdp("Input.dispatchKeyEvent", {
        type: "keyUp",
        key,
        code,
        windowsVirtualKeyCode: keyCode,
      });
    };
    await key("ArrowRight", "ArrowRight", 39);
    const focused: { kind: string; visible: boolean } = await page.evaluate(`(() => {
      const active = document.querySelector("sl-call-decisions").shadowRoot.activeElement;
      return { kind: active.className, visible: active.matches(":focus-visible") };
    })()`);
    assert.deepEqual(focused, { kind: "always", visible: true });
    assert.deepEqual(
      (await heard()).map(({ detail }) => detail),
      [{ id: "call_1", choice: always }],
    );
    const before = (await heard()).length;
    for (const [name, code, keyCode] of [
      ["Escape", "Escape", 27],
      ["s", "KeyS", 83],
      ["d", "KeyD", 68],
    ] as const) {
      await key(name, code, keyCode);
    }
    assert.equal((await heard()).length, before, "no key sends an event");
  });

  test("the count changing, from 0 of 10 to 10 of 10, moves nothing: Send keeps its box", async () => {
    const calls = Array.from({ length: 10 }, (_, index) => ({ ...shell, id: `call_${index}` }));
    await mount({ calls }, {}, true);
    const box = (): Promise<number[]> =>
      page.evaluate(`(() => {
      const r = document.querySelector("sl-call-decisions").shadowRoot
        .querySelector(".send").getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    })()`);
    const first = await box();
    for (const index of calls.keys()) await pick(index, "once");
    assert.equal((await read()).count, "10 of 10 chosen");
    assert.deepEqual(await box(), first);
  });

  const SPECIMEN = `async (choice) => {
    const attributes = { color: "data-palette", space: "data-space", type: "data-type", scheme: "data-scheme" };
    for (const [facet, name] of Object.entries(choice)) document.documentElement.setAttribute(attributes[facet], name);
    await customElements.whenDefined("sl-call-decisions");
    const all = [...document.querySelectorAll("sl-call-decisions")];
    await Promise.all(all.map((el) => el.updateComplete));
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const narrow = document.querySelector(".narrow .states");
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      narrow: narrow.scrollWidth - narrow.clientWidth,
      shown: all.filter((el) => el.shadowRoot.childElementCount > 0).length,
      outside: all.flatMap((el) => {
        const box = el.getBoundingClientRect();
        return [...el.shadowRoot.querySelectorAll("*")]
          .filter((part) => {
            const rect = part.getBoundingClientRect();
            return rect.width > 0 && (rect.left < box.left - 0.5 || rect.right > box.right + 0.5);
          })
          .map((part) => part.localName + "." + part.className);
      }),
      sideways: all.flatMap((el) => [...el.shadowRoot.querySelectorAll("pre, textarea, p, legend")]
        .filter((part) => part.scrollWidth > part.clientWidth + 0.5)
        .map((part) => part.localName)),
      counts: all.flatMap((el) => [...el.shadowRoot.querySelectorAll(".count")]
        .map((count) => count.getClientRects().length === 1 && count.offsetHeight <= parseFloat(getComputedStyle(count).lineHeight) + 0.5)),
    };
  }`;

  const profiles = ["light", "dark"].flatMap((scheme) =>
    ["regular", "compact"].map((space) => ({ ...DEFAULTS, space, scheme })),
  );

  for (const width of [1280, 390]) {
    test(`at a ${width}px viewport, the specimen's states keep inside each element and the page never scrolls sideways, light and dark, regular and compact`, async () => {
      const specimen = await browser.open(`${server.origin}/examples/call-decisions.html`);
      try {
        await specimen.cdp("Emulation.setDeviceMetricsOverride", {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false,
        });
        for (const choice of profiles) {
          const where = `${width}px, ${choice.scheme} ${choice.space}`;
          const measured: {
            page: number;
            narrow: number;
            shown: number;
            outside: string[];
            sideways: string[];
            counts: boolean[];
          } = await specimen.evaluate(`(${SPECIMEN})(${JSON.stringify(choice)})`);
          assert.ok(measured.page <= 0, `${where}: the page scrolls sideways by ${measured.page}`);
          assert.ok(
            measured.narrow <= 0,
            `${where}: the 390px states overflow by ${measured.narrow}`,
          );
          assert.equal(
            measured.shown,
            22,
            `${where}: nine states twice, three fits, the focus state`,
          );
          assert.deepEqual(measured.outside, [], `${where}: parts outside their element`);
          assert.deepEqual(measured.sideways, [], `${where}: parts that scroll sideways`);
          assert.ok(measured.counts.every(Boolean), `${where}: a count broken across lines`);
        }
      } finally {
        await specimen.close();
      }
    });
  }

  test("in a parent that sizes it to its content, the element takes its content's width", async () => {
    const specimen = await browser.open(`${server.origin}/examples/call-decisions.html`);
    try {
      const fits: { parent: string; width: number; column: number }[] =
        await specimen.evaluate(`(async () => {
        await customElements.whenDefined("sl-call-decisions");
        const column = document.querySelector("#fit .fits").getBoundingClientRect().width;
        const all = [...document.querySelectorAll("#fit sl-call-decisions")];
        await Promise.all(all.map((el) => el.updateComplete));
        return all.map((el) => ({
          parent: el.parentElement.className,
          width: el.getBoundingClientRect().width,
          column,
        }));
      })()`);
      assert.deepEqual(
        fits.map(({ parent }) => parent),
        ["fit-inline-block", "fit-flex", "fit-grid"],
      );
      for (const { parent, width, column } of fits) {
        assert.ok(
          width > 0 && width < column / 2,
          `${parent}: ${width} wide in a ${column} column`,
        );
      }
    } finally {
      await specimen.close();
    }
  });
});
