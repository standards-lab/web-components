import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { assertHeld, measureHeld } from "./support/held.ts";
import { served } from "./support/served.ts";

interface Shown {
  state: string | null;
  status: [string | null, string];
  list: [string | null, string | null] | null;
  matches: {
    type: string;
    field: string | null;
    name: string | null;
    snippet: string | null;
    text: string;
    elements: string[];
  }[];
  sent: string[];
  heard: { type: string; detail: unknown; bubbles: boolean; composed: boolean }[];
}

describe("search results", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/search-results.js");
      window.heard = [];
      document.addEventListener("open", (event) => window.heard.push({
        type: event.type, detail: event.detail, bubbles: event.bubbles, composed: event.composed,
      }));
      window.mount = async (fields) => {
        const results = Object.assign(document.createElement("sl-search-results"), fields);
        window.sent = [];
        window.heard.length = 0;
        const original = results.dispatchEvent.bind(results);
        results.dispatchEvent = (event) => (window.sent.push(event.type), original(event));
        document.querySelector("main").replaceChildren(results);
        await results.updateComplete;
        return results;
      };
      const runs = (element) =>
        element === null
          ? null
          : [...element.childNodes]
              .filter((node) => node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE)
              .map((node) => (node.localName === "mark" ? "[" + node.textContent + "]" : node.textContent))
              .filter((text) => text !== "")
              .join("")
              .replaceAll("\\u2060", "+");
      window.read = async () => {
        const results = document.querySelector("sl-search-results");
        await results.updateComplete;
        const root = results.shadowRoot;
        const status = root.querySelector(".status");
        const list = root.querySelector("ul");
        return {
          state: results.getAttribute("state"),
          status: [status.getAttribute("role"), status.textContent.replace(/\\s+/g, " ").trim()],
          list: list && [list.getAttribute("aria-label"), list.getAttribute("aria-busy")],
          matches: [...root.querySelectorAll("li.row > button.row-main")].map((button) => ({
            type: button.type,
            field: button.querySelector(".row-status")?.textContent ?? null,
            name: runs(button.querySelector(".row-name")),
            snippet: runs(button.querySelector(".row-part")),
            text: button.textContent.replace(/\\s+/g, " ").trim(),
            elements: [...button.querySelectorAll("*")].map((element) => element.localName),
          })),
          sent: window.sent,
          heard: window.heard,
        };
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
  const press = async (key: string, keyCode: number, text?: string) => {
    const event = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: keyCode };
    await page.cdp("Input.dispatchKeyEvent", {
      type: "keyDown",
      ...event,
      ...(text ? { text, unmodifiedText: text } : {}),
    });
    await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  };

  const matches = [
    {
      id: "doc-1",
      name: "quarterly-report.md",
      field: "content",
      snippet: "…revenue rose. This report covers the regions…",
    },
    { id: "doc-2", name: "Report template.docx", field: "name", snippet: "Report template.docx" },
    {
      id: "doc-3",
      name: "notes.md",
      field: "content",
      snippet: "…a weekly REPORT, not a monthly report.",
    },
  ];

  test("held shorter than their content, the matches scroll under the status line, which stays in view; unheld, they are as tall as their content", async () => {
    await mount({ query: "report", items: matches });
    const held = await measureHeld(page, "sl-search-results", ".matches", [".status"], "li");
    assertHeld(held, "the results", 0);
  });

  test("idle, before any query, the status line prompts, and no list shows", async () => {
    await mount();
    const { state, status, list, matches: shown } = await read();
    assert.equal(state, "ready");
    assert.deepEqual(status, ["status", "Search document names and content."]);
    assert.equal(list, null);
    assert.deepEqual(shown, []);
  });

  test("loading says it is searching for the query, and keeps the matches given, busy", async () => {
    await mount({ query: "report", state: "loading" });
    assert.deepEqual((await read()).status, ["status", "Searching for “report”…"]);
    await mount({ query: "  ", state: "loading", items: matches });
    const { state, status, list, matches: shown } = await read();
    assert.equal(state, "loading");
    assert.deepEqual(status, ["status", "Searching…"]);
    assert.deepEqual(list, ["Matches", "true"]);
    assert.equal(shown.length, 3);
  });

  test("a query with no matches says so, quoting it, trimmed", async () => {
    await mount({ query: "  zebra ", items: [] });
    const { status, list } = await read();
    assert.deepEqual(status, ["status", "No matches for “zebra”"]);
    assert.equal(list, null);
  });

  test("an error shows its label and message, and no matches", async () => {
    await mount({
      query: "report",
      state: "error",
      message: "503 Service Unavailable.",
      items: matches,
    });
    const { state, status, list, matches: shown } = await read();
    assert.equal(state, "error");
    assert.deepEqual(status, ["status", "Couldn't search. 503 Service Unavailable."]);
    assert.equal(list, null);
    assert.deepEqual(shown, []);
    await mount({ state: "error" });
    assert.deepEqual((await read()).status, ["status", "Couldn't search."]);
  });

  test("state reflects to its attribute as it changes, through the same status line", async () => {
    await mount({ query: "report" });
    const reflected: (string | boolean | null)[][] = await page.evaluate(`(async () => {
      const results = document.querySelector("sl-search-results");
      const status = results.shadowRoot.querySelector(".status");
      const seen = [];
      for (const state of ["loading", "error", "ready"]) {
        results.state = state;
        await results.updateComplete;
        seen.push([results.getAttribute("state"), results.shadowRoot.querySelector(".status") === status]);
      }
      results.setAttribute("state", "loading");
      await results.updateComplete;
      const now = results.shadowRoot.querySelector(".status");
      seen.push([results.state, now === status, now.textContent]);
      return seen;
    })()`);
    assert.deepEqual(reflected, [
      ["loading", true],
      ["error", true],
      ["ready", true],
      ["loading", true, "Searching for “report”…"],
    ]);
  });

  test('each match is a native button: its name, "in name" for a match in it and nothing for one in the content, and its snippet, the query marked in either case', async () => {
    await mount({ query: "report", items: matches });
    const { status, list, matches: shown } = await read();
    assert.deepEqual(status, ["status", "3 matches for “report”"]);
    assert.deepEqual(list, ["Matches", null]);
    assert.deepEqual(
      shown.map(({ type, field, name, snippet }) => ({ type, field, name, snippet })),
      [
        {
          type: "button",
          field: null,
          name: "quarterly-[report].md",
          snippet: "…+revenue rose. This [report] covers the regions+…",
        },
        { type: "button", field: "in name", name: "[Report] template.docx", snippet: null },
        {
          type: "button",
          field: null,
          name: "notes.md",
          snippet: "…+a weekly [REPORT], not a monthly [report].",
        },
      ],
    );
    assert.deepEqual(
      shown.map(({ text }) => text.replaceAll("\u2060", "")),
      [
        "quarterly-report.md …revenue rose. This report covers the regions…",
        "Report template.docx in name",
        "notes.md …a weekly REPORT, not a monthly report.",
      ],
      "nothing said of a match in the content",
    );
    await mount({ query: "report", items: matches.slice(0, 1) });
    assert.deepEqual((await read()).status, ["status", "1 match for “report”"]);
  });

  test("a match's icon follows its content type, a plain file's without one", async () => {
    const types = ["text/csv", "image/png", "application/pdf", null, undefined];
    await mount({
      query: "report",
      items: types.map((content_type, i) => ({ ...matches[0], id: `t-${i}`, content_type })),
    });
    const icons: string[] = await page.evaluate(`(async () => {
      const drawn = new Map();
      for (const name of ["file-16", "image-16", "table-16"]) {
        const holder = document.createElement("div");
        holder.innerHTML = (await import("@standards-lab/web-icons/octicon/" + name)).default;
        drawn.set(holder.innerHTML, name);
      }
      return [...document.querySelector("sl-search-results").shadowRoot.querySelectorAll(".row-icon > svg")]
        .map((svg) => drawn.get(svg.outerHTML));
    })()`);
    assert.deepEqual(icons, ["table-16", "image-16", "file-16", "file-16", "file-16"]);
  });

  test("a line ends each match from edge to edge, with no gap, and --row-inset lines the matches' content up with the status line", async () => {
    await mount({ query: "report", items: matches });
    for (const inset of ["", "0px", "40px"]) {
      const shown: {
        list: number[];
        rows: { box: number[]; border: string[]; icon: number }[];
        status: number;
        wanted: number;
      } = await page.evaluate(`(async () => {
        const results = document.querySelector("sl-search-results");
        results.style.setProperty("--row-inset", ${JSON.stringify(inset)});
        const box = (element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return [left, right, top, bottom];
        };
        const probe = document.querySelector("main").appendChild(document.createElement("div"));
        probe.style.inlineSize = ${JSON.stringify(inset || "var(--space-xs)")};
        const wanted = probe.getBoundingClientRect().width;
        probe.remove();
        return {
          list: box(results),
          rows: [...results.shadowRoot.querySelectorAll("li")].map((row) => {
            const style = getComputedStyle(row);
            return {
              box: box(row),
              border: [style.borderBlockStartWidth, style.borderInlineStartWidth,
                style.borderBlockEndWidth, getComputedStyle(row.querySelector("button")).borderTopWidth],
              icon: box(row.querySelector(".row-icon"))[0],
            };
          }),
          status: box(results.shadowRoot.querySelector(".status .label"))[0],
          wanted,
        };
      })()`);
      const where = `--row-inset ${inset || "unset"}`;
      const { list, rows, status, wanted } = shown;
      const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
      for (const [index, { box, border, icon }] of rows.entries()) {
        assert.ok(
          near(box[0], list[0]) && near(box[1], list[1]),
          `${where}: a row short of an edge`,
        );
        assert.deepEqual(border, ["0px", "0px", "1px", "0px"], `${where}: the line alone`);
        assert.ok(near(icon, list[0] + wanted), `${where}: an icon at ${icon}, not ${wanted}`);
        if (index > 0) assert.ok(near(box[2], rows[index - 1].box[3]), `${where}: a gap`);
      }
      assert.ok(near(status, list[0] + wanted), `${where}: the status line at ${status}`);
    }
  });

  test("a total above the matches given says how many of it are shown; unset, no more, or no matches, the count is theirs", async () => {
    const statuses: string[] = [];
    for (const [fields, total] of [
      [{ query: "report", items: matches }, "140"],
      [{ query: "", items: matches }, "140"],
      [{ query: "report", items: matches.slice(0, 1) }, "2"],
      [{ query: "report", items: [] }, "5"],
      [{ query: "", items: [] }, "5"],
      [{ query: "report", items: matches }, "3"],
      [{ query: "report", items: matches }, "1"],
      [{ query: "report", items: matches }, "null"],
      [{ query: "report", items: matches }, "NaN"],
      [{ query: "report", items: [] }, "undefined"],
    ] as const) {
      await mount(fields);
      await page.evaluate(`(async () => {
        const results = document.querySelector("sl-search-results");
        results.total = ${total};
        await results.updateComplete;
      })()`);
      statuses.push((await read()).status[1]);
    }
    assert.deepEqual(statuses, [
      "3 of 140 matches for “report”",
      "3 of 140 matches",
      "1 of 2 matches for “report”",
      "No matches for “report”",
      "Search document names and content.",
      "3 matches for “report”",
      "3 matches for “report”",
      "3 matches for “report”",
      "3 matches for “report”",
      "No matches for “report”",
    ]);
    const attributed: string[] = await page.evaluate(`(async () => {
      const results = document.querySelector("sl-search-results");
      results.items = ${JSON.stringify(matches)};
      const seen = [];
      for (const [name, value] of [["total", "140"], ["state", "loading"], ["state", "error"], ["state", "ready"]]) {
        results.setAttribute(name, value);
        await results.updateComplete;
        seen.push(results.shadowRoot.querySelector(".status").textContent.replace(/\\s+/g, " ").trim());
      }
      return seen;
    })()`);
    assert.deepEqual(attributed, [
      "3 of 140 matches for “report”",
      "Searching for “report”…",
      "Couldn't search.",
      "3 of 140 matches for “report”",
    ]);
  });

  test("while loading a new query, the matches shown keep the marks of the query they answer", async () => {
    await mount({ query: "report", items: matches });
    const step = (fields: Record<string, unknown>) =>
      page.evaluate(`(async () => {
        const results = document.querySelector("sl-search-results");
        Object.assign(results, ${JSON.stringify(fields)});
        await results.updateComplete;
      })()`);
    const marks = async () => {
      const { status, matches: shown } = await read();
      return [status[1], ...shown.map(({ name, snippet }) => `${name} | ${snippet}`)];
    };
    await step({ query: "weekly" });
    assert.equal((await marks())[3], "notes.md | …+a weekly [REPORT], not a monthly [report].");
    await step({ state: "loading" });
    assert.deepEqual(await marks(), [
      "Searching for “weekly”…",
      "quarterly-[report].md | …+revenue rose. This [report] covers the regions+…",
      "[Report] template.docx | null",
      "notes.md | …+a weekly [REPORT], not a monthly [report].",
    ]);
    await step({ query: "monthly" });
    assert.equal((await marks())[3], "notes.md | …+a weekly [REPORT], not a monthly [report].");
    await step({ items: matches.slice(2), state: "ready" });
    assert.deepEqual(await marks(), [
      "1 match for “monthly”",
      "notes.md | …+a weekly REPORT, not a [monthly] report.",
    ]);
    await step({ query: "weekly", state: "loading", items: matches.slice(2) });
    assert.equal((await marks())[1], "notes.md | …+a [weekly] REPORT, not a monthly report.");
    await step({ query: "report", state: "ready" });
    assert.deepEqual(await marks(), [
      "1 match for “weekly”",
      "notes.md | …+a [weekly] REPORT, not a monthly report.",
    ]);
    await step({ query: "report", items: matches.slice(2) });
    assert.deepEqual(await marks(), [
      "1 match for “report”",
      "notes.md | …+a weekly [REPORT], not a monthly [report].",
    ]);
  });

  test("a query set alone leaves the line naming the query its matches answer, the live region unchanged", async () => {
    await mount({ query: "report", items: matches });
    const changes = (fields: Record<string, unknown>): Promise<number> =>
      page.evaluate(`(async () => {
        const results = document.querySelector("sl-search-results");
        const records = [];
        const observer = new MutationObserver((delivered) => records.push(...delivered));
        observer.observe(results.shadowRoot.querySelector(".status"), {
          childList: true, characterData: true, subtree: true,
        });
        Object.assign(results, ${JSON.stringify(fields)});
        await results.updateComplete;
        records.push(...observer.takeRecords());
        observer.disconnect();
        return records.length;
      })()`);
    const shown = async () => {
      const { status, matches: listed } = await read();
      return [status[1], ...listed.map(({ name }) => name)];
    };
    assert.equal(await changes({ query: "weekly" }), 0);
    assert.deepEqual(await shown(), [
      "3 matches for “report”",
      "quarterly-[report].md",
      "[Report] template.docx",
      "notes.md",
    ]);
    assert.notEqual(await changes({ state: "loading" }), 0);
    assert.equal((await shown())[0], "Searching for “weekly”…");
    await mount({ query: "report", items: matches, total: 140 });
    assert.equal(await changes({ query: "weekly" }), 0);
    assert.equal((await shown())[0], "3 of 140 matches for “report”");
    await mount({ query: "report", items: [] });
    assert.equal(await changes({ query: "weekly" }), 0);
    assert.deepEqual(await shown(), ["No matches for “report”"]);
    assert.notEqual(await changes({ items: [] }), 0);
    assert.deepEqual(await shown(), ["No matches for “weekly”"]);
    await mount({ query: "", items: [] });
    assert.equal(await changes({ query: "weekly" }), 0);
    assert.deepEqual(await shown(), ["Search document names and content."]);
  });

  test("a name match whose snippet is not the name's shows its snippet too", async () => {
    await mount({
      query: "plan",
      items: [{ id: "x", name: "plan.md", field: "name", snippet: "an older plan" }],
    });
    assert.deepEqual(
      (await read()).matches.map(({ name, snippet }) => [name, snippet]),
      [["[plan].md", "an older [plan]"]],
    );
  });

  test("markup in a snippet, a name, or the query shows as text, and a pattern's specials are literal", async () => {
    await mount({
      query: "<b>(a+b)*</b>",
      items: [
        {
          id: "x",
          name: "<img src=x onerror=alert(1)>.md",
          field: "content",
          snippet: "<i>aab</i> and <b>(a+b)*</b> and <B>(A+B)*</B>, never ab or aab",
        },
      ],
    });
    const [match] = (await read()).matches;
    assert.equal(match.name, "<img src=x onerror=alert(1)>.md");
    assert.equal(
      match.snippet,
      "<i>aab</i> and [<b>(a+b)*</b>] and [<B>(A+B)*</B>], never ab or aab",
    );
    assert.deepEqual(match.elements, [
      "span",
      "svg",
      "path",
      "span",
      "span",
      "span",
      "span",
      "mark",
      "mark",
    ]);
    await mount({
      query: ".*",
      items: [{ id: "y", name: "a.b", field: "content", snippet: "x.*y .* z" }],
    });
    assert.equal((await read()).matches[0].snippet, "x[.*]y [.*] z");
  });

  test("a letter whose other case is longer shifts no mark, and folds as one letter", async () => {
    await mount({
      query: "straße",
      items: [
        {
          id: "x",
          name: "STRAẞE.txt",
          field: "content",
          snippet: "İİ Straße, STRAẞE, and strasse: a straße.",
        },
      ],
    });
    const [match] = (await read()).matches;
    assert.equal(match.name, "[STRAẞE].txt");
    assert.equal(match.snippet, "İİ [Straße], [STRAẞE], and strasse: a [straße].");
    await mount({
      query: "report",
      items: [{ id: "y", name: "İİİ.md", field: "content", snippet: "İİİİ report İ" }],
    });
    assert.equal((await read()).matches[0].snippet, "İİİİ [report] İ");
    await mount({
      query: "𝒜b",
      items: [{ id: "z", name: "z", field: "content", snippet: "x𝒜By" }],
    });
    assert.equal((await read()).matches[0].snippet, "x[𝒜B]y");
  });

  test("a snippet's ellipses join the text beside them, so no line breaks after or before one alone", async () => {
    await mount({
      query: "report",
      items: [
        { id: "a", name: "a.md", field: "content", snippet: "…https://example.com/reports/q3…" },
        { id: "b", name: "b.md", field: "content", snippet: "…report" },
        { id: "c", name: "c.md", field: "content", snippet: "…" },
      ],
    });
    assert.deepEqual(
      (await read()).matches.map(({ snippet }) => snippet),
      ["…+https://example.com/[report]s/q3+…", "…+[report]", "…"],
    );
    const lines: number = await page.evaluate(`(async () => {
      const results = document.querySelector("sl-search-results");
      results.style.inlineSize = "12rem";
      await results.updateComplete;
      const snippet = results.shadowRoot.querySelector(".row-part");
      const range = document.createRange();
      const text = document.createTreeWalker(snippet, NodeFilter.SHOW_TEXT).nextNode();
      range.setStart(text, 0);
      range.setEnd(text, 3);
      return new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size;
    })()`);
    assert.equal(lines, 1);
  });

  test("an empty or whitespace query marks nothing", async () => {
    for (const query of ["", "   ", "\t\n"]) {
      await mount({ query, items: matches });
      const { status, matches: shown } = await read();
      assert.deepEqual(status, ["status", "3 matches"], JSON.stringify(query));
      assert.deepEqual(
        shown.map(({ name, snippet }) => [name, snippet]),
        [
          ["quarterly-report.md", "…+revenue rose. This report covers the regions+…"],
          ["Report template.docx", null],
          ["notes.md", "…+a weekly REPORT, not a monthly report."],
        ],
        JSON.stringify(query),
      );
      assert.ok(shown.every(({ elements }) => !elements.includes("mark")));
    }
  });

  test("a query's whitespace runs mark as one space, as a snippet's are collapsed", async () => {
    await mount({ query: " weekly \t REPORT ", items: matches });
    assert.equal((await read()).matches[2].snippet, "…+a [weekly REPORT], not a monthly report.");
  });

  test("clicking a match sends open with its id, bubbling and composed", async () => {
    await mount({ query: "report", items: matches });
    await page.evaluate(`(() => {
      document.querySelector("sl-search-results").shadowRoot.querySelectorAll("button")[1].click();
    })()`);
    const { sent, heard } = await read();
    assert.deepEqual(sent, ["open"]);
    assert.deepEqual(heard, [
      { type: "open", detail: { id: "doc-2" }, bubbles: true, composed: true },
    ]);
  });

  test("the keyboard reaches each match by Tab, and Enter and Space open it", async () => {
    await mount({ query: "report", items: matches });
    await page.evaluate(`(() => {
      const before = Object.assign(document.createElement("button"), { textContent: "before" });
      document.querySelector("main").prepend(before);
      before.focus();
    })()`);
    const focused = (): Promise<number> =>
      page.evaluate(`(() => {
        const root = document.querySelector("sl-search-results").shadowRoot;
        return [...root.querySelectorAll("button")].indexOf(root.activeElement);
      })()`);
    await press("Tab", 9);
    assert.equal(await focused(), 0);
    await press("Enter", 13, "\r");
    await press("Tab", 9);
    await press("Tab", 9);
    assert.equal(await focused(), 2);
    await press(" ", 32, " ");
    const { heard } = await read();
    assert.deepEqual(
      heard.map(({ detail, bubbles, composed }) => [detail, bubbles, composed]),
      [
        [{ id: "doc-1" }, true, true],
        [{ id: "doc-3" }, true, true],
      ],
    );
  });

  test("a focused match keeps its node and focus as matches are added before it", async () => {
    await mount({ query: "report", items: matches });
    const kept: boolean[] = await page.evaluate(`(async () => {
      const results = document.querySelector("sl-search-results");
      const root = results.shadowRoot;
      const button = root.querySelectorAll("button")[2];
      button.focus();
      results.items = [{ id: "doc-0", name: "a.md", field: "name", snippet: "a.md" }, ...results.items];
      await results.updateComplete;
      return [root.querySelectorAll("button")[3] === button, root.activeElement === button];
    })()`);
    assert.deepEqual(kept, [true, true]);
  });

  test("the results send no event as their properties change", async () => {
    await mount();
    await page.evaluate(`(async () => {
      const results = document.querySelector("sl-search-results");
      for (const fields of [
        { query: "report", state: "loading" },
        { items: ${JSON.stringify(matches)}, state: "ready" },
        { query: "rep" },
        { state: "error", message: "down" },
        { items: [], state: "ready", query: "" },
      ]) {
        Object.assign(results, fields);
        await results.updateComplete;
      }
    })()`);
    const { sent, heard } = await read();
    assert.deepEqual(sent, []);
    assert.deepEqual(heard, []);
  });
});
