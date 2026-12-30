import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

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
  const submit = () =>
    page.evaluate(
      `document.querySelector("sl-call-decisions").shadowRoot.querySelector("form").requestSubmit()`,
    );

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

  test("a call's conditions show as chips after its tool, in order, apart from its owner; none, blank, or not a list shows no chip", async () => {
    await mount({
      calls: [
        { ...fetched, conditions: ["Network on", " ", "Writes outside the workspace"] },
        shell,
        { ...search, conditions: [] },
        { ...search, id: "call_4", conditions: ["", "  "] },
        { ...search, id: "call_5", conditions: "Network on" },
      ],
    });
    const heads: { order: string[]; chips: string[]; titles: string[]; holders: number }[] =
      await page.evaluate(`[...document.querySelector("sl-call-decisions").shadowRoot
        .querySelectorAll("li")].map((li) => {
          const chips = [...li.querySelectorAll(".condition")];
          return {
            order: [...li.querySelectorAll(".tool, .conditions, .owner")]
              .map((part) => part.className.split(" ")[0]),
            chips: chips.map((chip) => chip.textContent),
            titles: chips.map((chip) => chip.title),
            holders: li.querySelectorAll(".conditions").length,
          };
        })`);
    assert.deepEqual(heads[0], {
      order: ["tool", "conditions", "owner"],
      chips: ["Network on", "Writes outside the workspace"],
      titles: ["Network on", "Writes outside the workspace"],
      holders: 1,
    });
    assert.equal(
      await page.evaluate(`document.querySelector("sl-call-decisions").shadowRoot
        .querySelector(".owner").closest(".conditions")`),
      null,
      "the owner sits apart from the chips",
    );
    for (const [index, head] of heads.slice(1).entries()) {
      assert.deepEqual(
        head,
        { order: ["tool"], chips: [], titles: [], holders: 0 },
        `call ${index + 1}`,
      );
    }
  });

  test("at 390px, several long conditions wrap as a row of whole chips, one too long for the call cut short, nothing scrolling sideways", async () => {
    const conditions = [
      "Network on",
      "Writes outside the workspace",
      "Reads the home directory",
      "Runs up to ten minutes",
      "Spends model tokens",
      "Network on for api.example.com, registry.npmjs.org, proxy.golang.org, and github.com",
    ];
    await mount({ calls: [{ ...fetched, conditions }] });
    const fit: {
      host: number;
      rows: number;
      lines: number[];
      cut: boolean[];
      framed: boolean;
      outside: string[];
      sideways: string[];
    } = await page.evaluate(`(async () => {
      const element = document.querySelector("sl-call-decisions");
      const box = document.createElement("div");
      box.style.inlineSize = "390px";
      document.querySelector("main").replaceChildren(box);
      box.append(element);
      await element.updateComplete;
      const root = element.shadowRoot;
      const bounds = element.getBoundingClientRect();
      const chips = [...root.querySelectorAll(".condition")];
      return {
        host: bounds.width,
        rows: new Set(chips.map((chip) => Math.round(chip.getBoundingClientRect().top))).size,
        lines: chips.map((chip) => chip.getClientRects().length *
          Math.round(chip.getBoundingClientRect().height / parseFloat(getComputedStyle(chip).lineHeight))),
        cut: chips.map((chip) => chip.scrollWidth > chip.clientWidth),
        framed: [...chips, root.querySelector(".owner")].every((part) =>
          part.getBoundingClientRect().top >= root.querySelector("legend").getBoundingClientRect().bottom),
        outside: [...root.querySelectorAll("*")].filter((part) => {
          const r = part.getBoundingClientRect();
          return r.width > 0 && (r.left < bounds.left - 0.5 || r.right > bounds.right + 0.5);
        }).map((part) => part.localName + "." + part.className),
        sideways: [element, ...root.querySelectorAll("*")]
          .filter((part) => getComputedStyle(part).display !== "inline" &&
            !part.classList.contains("condition") && part.scrollWidth > part.clientWidth + 0.5)
          .map((part) => part.localName + "." + part.className),
      };
    })()`);
    assert.equal(fit.host, 390);
    assert.ok(fit.rows > 1, `the chips wrap as a row: ${fit.rows} lines`);
    assert.deepEqual(fit.lines, Array(conditions.length).fill(1), "each chip on one line");
    assert.deepEqual(fit.cut, [false, false, false, false, false, true], "only the longest cut");
    assert.ok(fit.framed, "the chips and the owner sit inside the frame, under its legend");
    assert.deepEqual(fit.outside, [], "parts outside the element");
    assert.deepEqual(fit.sideways, [], "parts that scroll sideways");
  });

  const warning =
    "May act outside Archive/Harbor works/Northern quay/Crane repairs/Inspection reports of the second crane";

  test("a call's warning shows whole in a filled tag beside its tool, its frame in the danger color, and is part of its accessible name; none, blank, or not text marks nothing", async () => {
    await mount({
      calls: [
        { ...fetched, warning: "Acts outside notes/drafts", conditions: ["Network on"] },
        shell,
        { ...search, warning: "  " },
        { ...search, id: "call_4", warning: "" },
        { ...search, id: "call_5", warning: { text: "Acts" } },
        { ...search, id: "call_6", warning: null },
      ],
    });
    const marks: {
      tag: string | null;
      beside: boolean | null;
      border: string;
      shadow: string;
      fill: string | null;
      ink: string | null;
    }[] = await page.evaluate(`(() => {
      const root = document.querySelector("sl-call-decisions").shadowRoot;
      return [...root.querySelectorAll("li")].map((li) => {
        const tag = li.querySelector(".warning");
        const tool = li.querySelector(".tool").getBoundingClientRect();
        const box = tag?.getBoundingClientRect();
        const frame = getComputedStyle(li.querySelector("fieldset"));
        return {
          tag: tag?.textContent ?? null,
          beside: box ? box.left >= tool.right && box.top < tool.bottom && box.bottom > tool.top : null,
          border: frame.borderTopColor,
          shadow: frame.boxShadow,
          fill: tag && getComputedStyle(tag).backgroundColor,
          ink: tag && getComputedStyle(tag).color,
        };
      });
    })()`);
    const { danger, ground, border }: Record<string, string> = await page.evaluate(`(() => {
      const resolve = (value) => {
        const probe = document.body.appendChild(document.createElement("span"));
        probe.style.color = value;
        const resolved = getComputedStyle(probe).color;
        probe.remove();
        return resolved;
      };
      return {
        danger: resolve("var(--color-danger, var(--red))"),
        ground: resolve("var(--bg)"),
        border: resolve("var(--border)"),
      };
    })()`);
    const [marked, ...plain] = marks;
    assert.ok(marked.shadow.startsWith(danger), `the frame is heavier: ${marked.shadow}`);
    assert.deepEqual(
      { ...marked, shadow: null },
      {
        tag: "Acts outside notes/drafts",
        beside: true,
        border: danger,
        shadow: null,
        fill: danger,
        ink: ground,
      },
    );
    for (const [index, mark] of plain.entries()) {
      assert.deepEqual(
        mark,
        { tag: null, beside: null, border, shadow: "none", fill: null, ink: null },
        `call ${index + 1}`,
      );
    }
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const groups = nodes
      .filter((node) => !node.ignored && node.role?.value === "group")
      .map((node) => node.name?.value);
    assert.deepEqual(groups.slice(0, 3), [
      "fetch_url Acts outside notes/drafts Network on Sub-agent Tape survey",
      "shell",
      "search_documents",
    ]);
  });

  test("a warning set on a shown call marks it in place, keeping the focused choice", async () => {
    await mount({ calls: [search] });
    const kept: boolean[] = await page.evaluate(`(async () => {
      const element = document.querySelector("sl-call-decisions");
      const root = element.shadowRoot;
      const once = root.querySelector("input.once");
      once.focus();
      const states = [];
      for (const warning of ["Acts outside notes", undefined]) {
        element.calls = [{ ...${JSON.stringify(search)}, warning }];
        await element.updateComplete;
        states.push(root.activeElement === once && Boolean(root.querySelector(".warning")) === Boolean(warning));
      }
      return states;
    })()`);
    assert.deepEqual(kept, [true, true]);
  });

  const lines = (
    calls: Record<string, unknown>[],
    width = 390,
  ): Promise<{
    host: number;
    parts: { text: string; lines: string[] }[];
    outside: string[];
    sideways: string[];
  }> =>
    page.evaluate(`(async () => {
      await window.mount(${JSON.stringify({ calls })});
      const element = document.querySelector("sl-call-decisions");
      const box = document.createElement("div");
      box.style.inlineSize = "${width}px";
      document.querySelector("main").replaceChildren(box);
      box.append(element);
      await element.updateComplete;
      const root = element.shadowRoot;
      const bounds = element.getBoundingClientRect();
      const split = (part) => {
        const shown = [];
        const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (let i = 0; i < node.data.length; i++) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const rect = [...range.getClientRects()].find((r) => r.width > 0);
            shown.push({ char: node.data[i], top: rect?.top, bottom: rect?.bottom });
          }
        }
        const rows = [];
        let last;
        for (const { char, top, bottom } of shown) {
          if (top === undefined) {
            if (rows.length) rows[rows.length - 1] += char;
            continue;
          }
          if (last === undefined || top >= last - 1) rows.push("");
          rows[rows.length - 1] += char;
          last = bottom;
        }
        return { text: part.textContent, lines: rows };
      };
      return {
        host: bounds.width,
        parts: [...root.querySelectorAll(".tool, .warning, .option > span")].map(split),
        outside: [...root.querySelectorAll("*")].filter((part) => {
          const r = part.getBoundingClientRect();
          return r.width > 0 && (r.left < bounds.left - 0.5 || r.right > bounds.right + 0.5);
        }).map((part) => part.localName + "." + part.className),
        sideways: [element, ...root.querySelectorAll("*")]
          .filter((part) => getComputedStyle(part).display !== "inline" &&
            part.scrollWidth > part.clientWidth + 0.5)
          .map((part) => part.localName + "." + part.className),
      };
    })()`);

  test("at 390px and narrower, a long tool name and its always label break only after an underscore, a dot, or a hyphen, their text unchanged", async () => {
    const tool = "fetch_release_changelog_and_compare_with_previous_tag";
    const label = `Always allow ${tool}`;
    for (const width of [390, 375, 360, 345, 330, 315, 300]) {
      const fit = await lines([{ ...fetched, tool, always: label }], width);
      assert.equal(fit.host, width);
      const [name, , always] = fit.parts;
      assert.equal(name?.text, tool, "the tool's text is its name");
      assert.equal(always?.text, label, "the always label's text is as the host gave it");
      for (const { text, lines: shown } of [name!, always!]) {
        assert.ok(shown.length > 1, `at ${width}px, ${text} wraps: ${JSON.stringify(shown)}`);
        assert.equal(shown.join(""), text);
        for (const line of shown.slice(0, -1)) {
          assert.match(
            line,
            /[_.\- ]$/,
            `at ${width}px, each line ends a part: ${JSON.stringify(shown)}`,
          );
        }
      }
      assert.deepEqual(fit.outside, [], `at ${width}px, parts outside the element`);
      assert.deepEqual(fit.sideways, [], `at ${width}px, parts that scroll sideways`);
    }
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const group = nodes.find((node) => !node.ignored && node.role?.value === "group");
    assert.match(
      group?.name?.value ?? "",
      new RegExp(`^${tool}\\b`),
      "the group's name is the tool",
    );
  });

  test("at every width a warning shows whole, breaking only after a slash or between words, and a word longer than the line breaks inside", async () => {
    const tool = "fetch_release_changelog_and_compare_with_previous_tag";
    for (const width of [1280, 600, 390, 345, 300]) {
      for (const call of [
        { ...fetched, warning },
        { ...fetched, tool, warning },
      ]) {
        const fit = await lines([call], width);
        const tag = fit.parts[1]!;
        assert.equal(tag.text, warning);
        assert.equal(tag.lines.join(""), warning);
        assert.ok(width > 400 || tag.lines.length > 1, `at ${width}px, it wraps`);
        for (const line of tag.lines.slice(0, -1)) {
          assert.match(line, /[/ ]$/, `at ${width}px: ${JSON.stringify(tag.lines)}`);
        }
        assert.deepEqual(fit.outside, [], `at ${width}px, parts outside the element`);
        assert.deepEqual(fit.sideways, [], `at ${width}px, parts that scroll sideways`);
      }
    }
    const path =
      "Writes/minutes_of_march.2026/crane.repairs/inspection_reports.second.crane/annexes";
    const spaceless = (await lines([{ ...fetched, warning: path }], 300)).parts[1]!.lines;
    assert.ok(spaceless.length > 1, "a path with no space wraps");
    for (const line of spaceless.slice(0, -1)) assert.match(line, /\/$/, JSON.stringify(spaceless));
    const long = await lines([{ ...fetched, warning: "a".repeat(300) }]);
    assert.ok(long.parts[1]!.lines.length > 1, "a word longer than the line breaks inside");
    assert.deepEqual(long.outside, []);
    assert.deepEqual(long.sideways, []);
  });

  test("at 390px, a short tool name stays on one line, and a 300-character name without a separator breaks inside rather than scroll sideways", async () => {
    const short = await lines([fetched]);
    assert.deepEqual(short.parts[0]?.lines, ["fetch_url"], "a short name on one line");
    const tool = "a".repeat(300);
    const fit = await lines([{ ...fetched, tool, always: `Always allow ${tool}` }]);
    assert.equal(fit.parts[0]?.text, tool);
    assert.ok((fit.parts[0]?.lines.length ?? 0) > 1, "the name breaks inside");
    assert.ok((fit.parts[2]?.lines.length ?? 0) > 1, "the always label breaks inside");
    assert.deepEqual(fit.outside, [], "parts outside the element");
    assert.deepEqual(fit.sideways, [], "parts that scroll sideways");
  });

  test("the choices sit in a row in a wide frame and one per line in a narrow one, whatever the always label's length", async () => {
    await mount({
      calls: [
        { ...search, always: "Always allow search_documents_and_compare_with_previous_tag" },
        { ...fetched, always: "Always" },
      ],
    });
    const rows = (width: number): Promise<number[]> =>
      page.evaluate(`(async () => {
        const element = document.querySelector("sl-call-decisions");
        const box = document.createElement("div");
        box.style.inlineSize = "${width}px";
        document.querySelector("main").replaceChildren(box);
        box.append(element);
        await element.updateComplete;
        return [...element.shadowRoot.querySelectorAll(".choices")].map((choices) =>
          new Set([...choices.querySelectorAll("input")]
            .map((input) => Math.round(input.getBoundingClientRect().top))).size);
      })()`);
    assert.deepEqual(await rows(1000), [1, 1], "at 1000px, one row each");
    assert.deepEqual(await rows(390), [3, 3], "at 390px, one line per choice");
  });

  test("the arguments follow the root's data-code-lines: wrapped by default, kept whole and scrolling at scroll, mirrored onto the host until it disconnects", async () => {
    const long = "x".repeat(300);
    await mount({ calls: [{ ...shell, arguments: `echo ${long}` }] });
    await page.evaluate(`(async () => {
      const element = document.querySelector("sl-call-decisions");
      const box = document.createElement("div");
      box.style.inlineSize = "390px";
      document.querySelector("main").replaceChildren(box);
      box.append(element);
      await element.updateComplete;
      window.frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      window.lines = async (value) => {
        if (value === null) document.documentElement.removeAttribute("data-code-lines");
        else if (value !== undefined) document.documentElement.setAttribute("data-code-lines", value);
        await window.frame();
        const pre = element.shadowRoot.querySelector(".arguments");
        return {
          host: element.getAttribute("data-code-lines"),
          width: element.getBoundingClientRect().width,
          scrolls: pre.scrollWidth > pre.clientWidth,
          hostScrolls: element.scrollWidth > element.clientWidth,
          overflow: getComputedStyle(pre).overflowX,
        };
      };
    })()`);
    type Lines = {
      host: string | null;
      width: number;
      scrolls: boolean;
      hostScrolls: boolean;
      overflow: string;
    };
    const lines = (value?: string | null): Promise<Lines> =>
      page.evaluate(`window.lines(${value === undefined ? "undefined" : JSON.stringify(value)})`);
    try {
      const wrapped = {
        host: null,
        width: 390,
        scrolls: false,
        hostScrolls: false,
        overflow: "visible",
      };
      assert.deepEqual(await lines(), wrapped, "wrapped by default");
      assert.deepEqual(
        await lines("scroll"),
        { host: "scroll", width: 390, scrolls: true, hostScrolls: false, overflow: "auto" },
        "scroll: mirrored, the block scrolling in its own box",
      );
      assert.deepEqual(await lines(null), wrapped, "back to wrap");
      const followed: { detached: string | null; again: string | null } =
        await page.evaluate(`(async () => {
        const element = document.querySelector("sl-call-decisions");
        const box = element.parentElement;
        element.remove();
        document.documentElement.setAttribute("data-code-lines", "scroll");
        await window.frame();
        const detached = element.getAttribute("data-code-lines");
        box.append(element);
        return { detached, again: element.getAttribute("data-code-lines") };
      })()`);
      assert.deepEqual(
        followed,
        { detached: null, again: "scroll" },
        "a disconnected host follows nothing, and mirrors the root as it connects again",
      );
    } finally {
      await page.evaluate(`document.documentElement.removeAttribute("data-code-lines")`);
    }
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
    await submit();
    assert.deepEqual([(await read()).send?.disabled, await heard()], [true, []]);
    await pick(0, "always");
    let shown = await read();
    assert.deepEqual([shown.count, shown.send?.disabled], ["1 of 2 chosen", true]);
    await send();
    await submit();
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
    await submit();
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
});
