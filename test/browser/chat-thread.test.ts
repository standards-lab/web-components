import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Handler, Server } from "@standards-lab/web-tooling/server.js";

import pencil from "@standards-lab/web-icons/octicon/pencil-16";
import forked from "@standards-lab/web-icons/octicon/repo-forked-16";

import { deepFormatted } from "./support/deep.ts";
import { glyphButton } from "./support/glyph-button.ts";
import { served } from "./support/served.ts";

interface Item {
  kind: string;
  element: string;
  label: string | null;
  status: string | null;
  busy: string | null;
  names: string[];
  open: boolean | null;
  line: string | null;
  gist: string | null;
  separator: string | null;
  outcome: string | null;
  plain: string[];
  markdown: string | null;
  refusal: string | null;
  pre: string | null;
  empty: string | null;
}

interface AXNode {
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
}

interface Where {
  top: number;
  end: number;
}

interface Opened extends Where {
  summary: number;
  shown: boolean;
}

interface View {
  frame: { tabindex: string | null; role: string | null; label: string | null };
  list: string | null;
  empty: string | null;
  items: Item[];
}

describe("chat thread", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  const requests: string[] = [];
  const gates = new Map<string, PromiseWithResolvers<void>>();
  const gate = (name: string) => {
    if (!gates.has(name)) gates.set(name, Promise.withResolvers());
    return gates.get(name)!;
  };
  const handler: Handler = async (request, response) => {
    const { pathname, searchParams } = new URL(request.url!, "http://localhost");
    if (pathname.startsWith("/media/")) requests.push(request.url!);
    const name = searchParams.get("gate");
    if (name) await gate(name).promise;
    return served.handler!(request, response);
  };
  before(async () => {
    server = await serve({ ...served, handler });
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/chat-thread.js");
      window.read = (thread) => {
        const root = thread.shadowRoot;
        const list = root.querySelector("ol");
        const text = (element, selector) =>
          element.querySelector(selector)?.textContent.replace(/\\s+/g, " ").trim() ?? null;
        return {
          frame: {
            tabindex: root.querySelector(".frame").getAttribute("tabindex"),
            role: root.querySelector(".frame").getAttribute("role"),
            label: root.querySelector(".frame").getAttribute("aria-label"),
          },
          list: list?.localName ?? null,
          empty: text(root, ".empty-thread"),
          items: [...root.querySelectorAll("ol > li")].map((li) => {
            const details = li.querySelector("details");
            return {
              kind: [...li.classList].find((name) => name !== "item"),
              element: li.firstElementChild.localName,
              label: text(li, ".role") ?? text(li, ".kind"),
              status: text(li, ".status"),
              busy: li.querySelector("article")?.getAttribute("aria-busy") ?? null,
              names: [...li.querySelectorAll(".name, .id")].map((el) => el.textContent),
              open: details ? details.open : null,
              line: text(li, "summary, .line"),
              gist: text(li, ".summary-text"),
              separator: li.querySelector(".summary-text")
                ? getComputedStyle(li.querySelector(".summary-text"), "::before").content
                : null,
              outcome: text(li, ".outcome"),
              plain: [...li.querySelectorAll(".content > .text, .content > p.text")].map(
                (el) => el.textContent),
              markdown: li.querySelector(".markdown")?.innerHTML.replace(/<!--[^>]*-->/g, "") ?? null,
              refusal: text(li, ".refusal"),
              pre: li.querySelector("pre")?.textContent ?? null,
              empty: text(li, ".empty"),
            };
          }),
        };
      };
      window.imageURL = (type, width = 2, height = 2) => {
        if (type === "image/gif") return "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
        const canvas = Object.assign(document.createElement("canvas"), { width, height });
        const context = canvas.getContext("2d");
        context.fillStyle = "#3a7";
        context.fillRect(0, 0, width, height);
        return canvas.toDataURL(type);
      };
      window.pictures = async (fields) => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), fields);
        if (fields.inlineSize) thread.style.inlineSize = fields.inlineSize;
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        const root = thread.shadowRoot;
        for (const details of root.querySelectorAll("details")) details.open = true;
        const images = [...root.querySelectorAll("img")];
        await Promise.all(images.map((image) => image.decode().catch(() => {})));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = thread.getBoundingClientRect();
        const frame = root.querySelector(".frame");
        return {
          sideways: frame.scrollWidth - frame.clientWidth,
          rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
          images: images.map((image) => {
            const rect = image.getBoundingClientRect();
            const figure = image.closest("figure");
            const caption = figure.querySelector("figcaption");
            const under = caption.getBoundingClientRect();
            const content = image.closest(".content");
            const inner = content.getBoundingClientRect();
            return {
              item: image.closest("li").className.replace("item ", ""),
              alt: image.alt,
              loaded: image.complete && image.naturalWidth > 0,
              natural: [image.naturalWidth, image.naturalHeight],
              width: rect.width,
              height: rect.height,
              within: rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5 &&
                rect.right <= inner.right + 0.5,
              caption: caption.textContent.trim(),
              captionTop: under.top - rect.bottom,
            };
          }),
        };
      };
      window.media = await import("/test/fixtures/media.js");
      window.clip = (seconds = 0.25) =>
        ({ type: "go-ai:input_audio", data: window.media.wavBase64(seconds), format: "wav" });
      window.clips = async ({ inlineSize, ...fields }) => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), fields);
        if (inlineSize) thread.style.inlineSize = inlineSize;
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        const root = thread.shadowRoot;
        for (const details of root.querySelectorAll("details")) details.open = true;
        const players = [...root.querySelectorAll("audio")];
        const frame = root.querySelector(".frame");
        const measure = () => ({
          thread: thread.getBoundingClientRect().height,
          players: players.map((player) => {
            const { left, top, width, height } = player.getBoundingClientRect();
            return { left, top, width, height };
          }),
        });
        const unloaded = players.every((player) => player.readyState === 0);
        const before = measure();
        await Promise.all(players.map((player) => new Promise((resolve) => {
          if (player.readyState > 0 || player.error) return resolve();
          player.addEventListener("loadedmetadata", resolve);
          player.addEventListener("error", resolve);
        })));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = thread.getBoundingClientRect();
        return {
          sideways: Math.max(frame.scrollWidth - frame.clientWidth,
            ...[...root.querySelectorAll(".content")].map((content) =>
              content.scrollWidth - content.clientWidth)),
          unloaded,
          before,
          after: measure(),
          clips: players.map((player) => {
            const rect = player.getBoundingClientRect();
            const inner = player.closest(".content").getBoundingClientRect();
            const caption = player.closest("figure").querySelector("figcaption");
            return {
              item: player.closest("li").className.replace("item ", ""),
              name: player.getAttribute("aria-label"),
              controls: player.controls,
              type: player.src.slice(0, player.src.indexOf(",")),
              duration: player.duration,
              still: player.paused && !player.autoplay && player.currentTime === 0,
              within: rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5 &&
                rect.left >= inner.left - 0.5 && rect.right <= inner.right + 0.5,
              caption: caption.textContent.trim(),
              captionTop: caption.getBoundingClientRect().top - rect.bottom,
            };
          }),
        };
      };
      window.shown = async (fields) => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), fields);
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        return window.read(thread);
      };
    })`);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  const shown = (fields: Record<string, unknown>): Promise<View> =>
    page.evaluate(`window.shown(${JSON.stringify(fields)})`);

  const disclosures = async () => {
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    return nodes
      .filter((node) => !node.ignored && node.role?.value === "DisclosureTriangle")
      .map((node) => node.name?.value ?? "");
  };

  const user = (text: string) => ({
    type: "message",
    role: "user",
    content: [{ type: "input_text", text }],
  });
  const assistant = (id: string, text: string, status = "completed") => ({
    type: "message",
    id,
    role: "assistant",
    status,
    content: [{ type: "output_text", text, annotations: [] }],
  });
  const reasoning = {
    type: "reasoning",
    id: "rs_1",
    status: "completed",
    summary: [{ type: "summary_text", text: "Look up the weather." }],
    content: [{ type: "reasoning_text", text: "Paris is a city.\nCall the tool." }],
  };
  const call = {
    type: "function_call",
    id: "fc_1",
    status: "completed",
    call_id: "call_1",
    name: "get_weather",
    arguments: '{"city":"Paris"}',
  };
  const output = { type: "function_call_output", call_id: "call_1", output: '{"temperature":14}' };
  const tools = [user("Weather?"), reasoning, call, output, assistant("msg_1", "It's **14 °C**.")];

  test("an empty thread says so, in its frame, a region Tab reaches", async () => {
    const view = await shown({ items: [] });
    assert.equal(view.empty, "No messages yet.");
    assert.equal(view.list, null);
    assert.deepEqual(view.frame, { tabindex: "0", role: "region", label: "Conversation" });
  });

  test("a user's input_text renders as Markdown, labelled User, its line breaks kept", async () => {
    const view = await shown({
      items: [user("Run `mise run check`, then:\n\n- **one**\n- two\n\nline one\nline two")],
    });
    assert.equal(view.list, "ol");
    assert.equal(view.items.length, 1);
    const [item] = view.items;
    assert.deepEqual([item.kind, item.element, item.label], ["user", "article", "User"]);
    assert.equal(
      item.markdown,
      "<p>Run <code>mise run check</code>, then:</p>" +
        "<ul><li><strong>one</strong></li><li>two</li></ul>" +
        "<p>line one<br>line two</p>",
    );
    assert.deepEqual(item.plain, []);
    assert.equal(item.status, null);
  });

  test("a user's raw HTML shows as its text, and an assistant's single line break doesn't break", async () => {
    const view: { elements: number; text: string; answer: string } =
      await page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      thread.items = [
        { type: "message", role: "user", content: [{ type: "input_text",
          text: '<img src=x onerror="window.pwned=1"><b>bold</b>\\nnext' }] },
        { type: "message", id: "m", role: "assistant", status: "completed",
          content: [{ type: "output_text", text: "line one\\nline two" }] },
      ];
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const [asked, answered] = thread.shadowRoot.querySelectorAll(".markdown");
      return {
        elements: asked.querySelectorAll("img, b").length,
        text: asked.textContent,
        answer: answered.innerHTML.replace(/<!--[^>]*-->/g, ""),
      };
    })()`);
    assert.equal(view.elements, 0);
    assert.equal(view.text, '<img src=x onerror="window.pwned=1"><b>bold</b>next');
    assert.equal(view.answer, "<p>line one\nline two</p>");
  });

  test("an assistant's output_text renders as Markdown, labelled Assistant", async () => {
    const view = await shown({
      items: [assistant("msg_1", "# Title\n\n- **one**\n- [two](https://example.com)")],
    });
    const [item] = view.items;
    assert.deepEqual([item.kind, item.label], ["assistant", "Assistant"]);
    assert.match(item.markdown ?? "", /<h1>Title<\/h1>/);
    assert.match(item.markdown ?? "", /<li><strong>one<\/strong><\/li>/);
    assert.match(item.markdown ?? "", /<a rel="noreferrer" href="https:\/\/example.com">two<\/a>/);
    assert.deepEqual(item.plain, []);
  });

  test("raw HTML in output_text shows as its text, never as elements", async () => {
    const view: { elements: number; text: string; pwned: number | null } =
      await page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      thread.items = [{ type: "message", id: "m", role: "assistant", status: "completed",
        content: [{ type: "output_text", text: '<img src=x onerror="window.pwned=1"><b>bold</b>\\n\\n<script>window.pwned=1</script>' }] }];
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const markdown = thread.shadowRoot.querySelector(".markdown");
      return {
        elements: [...markdown.querySelectorAll("img, b, script")].length,
        text: markdown.textContent,
        pwned: window.pwned ?? null,
      };
    })()`);
    assert.equal(view.elements, 0);
    assert.match(view.text, /<img src=x onerror="window.pwned=1"><b>bold<\/b>/);
    assert.match(view.text, /<script>window.pwned=1<\/script>/);
    assert.equal(view.pwned, null);
  });

  test("a refusal part shows as a labelled refusal", async () => {
    const view = await shown({
      items: [
        {
          type: "message",
          id: "msg_1",
          role: "assistant",
          status: "completed",
          content: [{ type: "refusal", refusal: "I can't share credentials." }],
        },
      ],
    });
    assert.equal(view.items[0].refusal, "Refusal I can't share credentials.");
    assert.equal(view.items[0].markdown, null);
  });

  test("each status shows its label: streaming busy, incomplete, failed, and none when completed", async () => {
    const view = await shown({
      items: [
        assistant("a", "one", "in_progress"),
        assistant("b", "two", "completed"),
        assistant("c", "three", "incomplete"),
        assistant("d", "four", "failed"),
        { type: "message", role: "assistant", content: [{ type: "output_text", text: "five" }] },
      ],
    });
    assert.deepEqual(
      view.items.map(({ status, busy }) => [status, busy]),
      [
        ["Streaming", "true"],
        [null, null],
        ["Incomplete", null],
        ["Failed", null],
        [null, null],
      ],
    );
  });

  test("verbose off hides reasoning, function calls, and their outputs; messages always show", async () => {
    const view = await shown({ items: tools });
    assert.deepEqual(
      view.items.map(({ kind, label }) => [kind, label]),
      [
        ["user", "User"],
        ["assistant", "Assistant"],
      ],
    );
  });

  test("verbose on shows each, collapsed in a native details: reasoning, the call's arguments pretty-printed, its output", async () => {
    const view = await shown({ items: tools, verbose: true });
    assert.deepEqual(
      view.items.map(({ kind, element, label, open }) => [kind, element, label, open]),
      [
        ["user", "article", "User", null],
        ["verbose", "details", "Reasoning", false],
        ["verbose", "details", "Function call", false],
        ["verbose", "details", "Function output", false],
        ["assistant", "article", "Assistant", null],
      ],
    );
    const [, thinking, called, answered] = view.items;
    assert.deepEqual(thinking.plain, ["Paris is a city.\nCall the tool."]);
    assert.deepEqual(called.names, ["get_weather", "call_1"]);
    assert.equal(called.pre, '{\n  "city": "Paris"\n}');
    assert.deepEqual(
      answered.names,
      ["get_weather", "call_1"],
      "the output names its call's function",
    );
    assert.equal(answered.pre, '{\n  "temperature": 14\n}');
  });

  test("a call's name and id longer than a narrow thread's line wrap inside its frame, whole where they fit", async () => {
    const id = "call_01a19c590db77cc28219329571ef2e06";
    const name = "lookup_document_metadata_and_extracted_chunks";
    const items = [
      { ...call, name, call_id: id },
      { ...output, call_id: id },
    ];
    const measure = (
      width: string,
    ): Promise<{ scrolls: boolean; parts: [string, boolean, number][] }> =>
      page.evaluate(`(async () => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), {
          verbose: true,
          items: ${JSON.stringify(items)},
        });
        thread.style.inlineSize = "${width}";
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        const frame = thread.shadowRoot.querySelector(".frame");
        const edge = frame.getBoundingClientRect().left + frame.clientLeft + frame.clientWidth;
        return {
          scrolls: frame.scrollWidth > frame.clientWidth,
          parts: [...thread.shadowRoot.querySelectorAll(".name, .id")].map((part) => {
            const item = part.closest("li").getBoundingClientRect();
            const box = part.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(part);
            const lines = new Set(
              [...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)),
            ).size;
            return [part.textContent, box.right <= item.right + 0.5 && box.right <= edge + 0.5, lines];
          }),
        };
      })()`);
    const narrow = await measure("14rem");
    assert.equal(narrow.scrolls, false);
    assert.deepEqual(
      narrow.parts.map(([text, inside]) => [text, inside]),
      [
        [name, true],
        [id, true],
        [name, true],
        [id, true],
      ],
    );
    assert.ok(
      narrow.parts.every(([, , lines]) => lines > 1),
      JSON.stringify(narrow.parts),
    );
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    assert.deepEqual(
      nodes
        .filter((node) => !node.ignored && node.role?.value === "DisclosureTriangle")
        .map((node) => node.name?.value ?? ""),
      [`Function call ${name} ${id}`, `Function output ${name} ${id}`],
      "wrapped, each line's name reads the name and the id whole",
    );
    const wide = await measure("60rem");
    assert.equal(wide.scrolls, false);
    assert.deepEqual(
      wide.parts.map(([, inside, lines]) => [inside, lines]),
      [
        [true, 1],
        [true, 1],
        [true, 1],
        [true, 1],
      ],
    );
  });

  test("a function output's outcome shows on its line, after its call's name and id, folded and opened", async () => {
    const items = [
      call,
      { ...output, id: "o_1", outcome: "Ran" },
      { ...output, id: "o_2", outcome: "Denied" },
      { ...output, id: "o_3", outcome: "Refused" },
    ];
    const folded = await shown({ items, verbose: true });
    assert.deepEqual(
      folded.items.slice(1).map(({ open, outcome, line }) => [open, outcome, line]),
      [
        [false, "Ran", "Function output get_weather call_1 Ran"],
        [false, "Denied", "Function output get_weather call_1 Denied"],
        [false, "Refused", "Function output get_weather call_1 Refused"],
      ],
    );
    const opened: { open: boolean; outcome: string | null; title: string | null }[] =
      await page.evaluate(`(async () => {
        const root = document.querySelector("sl-chat-thread").shadowRoot;
        for (const details of root.querySelectorAll("details")) details.open = true;
        return [...root.querySelectorAll(".function_call_output")].map((details) => ({
          open: details.open,
          outcome: details.querySelector(":scope > summary > .outcome")?.textContent ?? null,
          title: details.querySelector(":scope > summary > .outcome")?.getAttribute("title") ?? null,
        }));
      })()`);
    assert.deepEqual(opened, [
      { open: true, outcome: "Ran", title: "Ran" },
      { open: true, outcome: "Denied", title: "Denied" },
      { open: true, outcome: "Refused", title: "Refused" },
    ]);
    const separator: string = await page.evaluate(`getComputedStyle(
      document.querySelector("sl-chat-thread").shadowRoot.querySelector(".outcome"), "::before").content`);
    assert.equal(separator, '"·\u00a0" / ""');
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    assert.deepEqual(
      nodes
        .filter((node) => !node.ignored && node.role?.value === "DisclosureTriangle")
        .map((node) => node.name?.value ?? ""),
      [
        "Function call get_weather call_1",
        "Function output get_weather call_1 Ran",
        "Function output get_weather call_1 Denied",
        "Function output get_weather call_1 Refused",
      ],
    );
    const hidden = await shown({
      items: [user("Weather?"), call, { ...output, outcome: "Denied" }],
    });
    assert.deepEqual(
      hidden.items.map(({ label, outcome }) => [label, outcome]),
      [["User", null]],
      "with verbose off, the output and its outcome are hidden",
    );
  });

  test("a function output without an outcome, or with one that isn't non-empty text, shows none", async () => {
    const outcomes = [undefined, "", "   ", 42, null, true, ["Ran"], { text: "Ran" }];
    const view = await shown({
      items: outcomes.map((outcome, index) => ({ ...output, id: `o_${index}`, outcome })),
      verbose: true,
    });
    assert.equal(view.items.length, outcomes.length);
    assert.deepEqual(
      view.items.map(({ outcome, line }) => [outcome, line]),
      outcomes.map(() => [null, "Function output call_1"]),
    );
  });

  test("a short function output's outcome adds no row to its line; a long one never breaks inside itself, cut to the thread", async () => {
    const id = "call_01J9X4R7QL";
    const long = "Refused by policy: writes outside the workspace /projects/harbor";
    const measure = (
      width: string,
      outcome: string | undefined,
    ): Promise<{
      scrolls: boolean;
      summary: number;
      rows: number;
      cut: boolean;
      inside: boolean;
      need: number;
    }> =>
      page.evaluate(`(async () => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), {
          verbose: true,
          items: ${JSON.stringify([
            { ...call, call_id: id },
            { ...output, call_id: id, outcome },
          ])},
        });
        thread.style.inlineSize = "${width}";
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        const frame = thread.shadowRoot.querySelector(".frame");
        const summary = thread.shadowRoot.querySelector(".function_call_output > summary");
        const label = summary.querySelector(".outcome");
        const range = document.createRange();
        if (label) range.selectNodeContents(label);
        const edge = frame.getBoundingClientRect().left + frame.clientLeft + frame.clientWidth;
        const style = getComputedStyle(summary);
        const end =
          summary.getBoundingClientRect().right -
          parseFloat(style.paddingInlineEnd) -
          parseFloat(style.borderInlineEndWidth);
        const last = (label ?? summary.querySelector(".id")).getBoundingClientRect().right;
        return {
          need: thread.getBoundingClientRect().width - (end - last),
          scrolls: frame.scrollWidth > frame.clientWidth,
          summary: summary.getBoundingClientRect().height,
          rows: label
            ? new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size
            : 0,
          cut: label ? label.scrollWidth > label.clientWidth : false,
          inside: label ? label.getBoundingClientRect().right <= edge + 0.5 : true,
        };
      })()`);
    for (const width of ["60rem", "18rem"]) {
      const bare = await measure(width, undefined);
      const ran = await measure(width, "Ran");
      assert.equal(ran.summary, bare.summary, `at ${width}, a short outcome adds no row`);
      assert.deepEqual(
        [ran.scrolls, ran.rows, ran.cut, ran.inside],
        [false, 1, false, true],
        width,
      );
    }
    const unbounded = await measure("200rem", long);
    const room = `calc(${unbounded.need}px + 1rem)`;
    const wide = await measure(room, long);
    assert.deepEqual([wide.scrolls, wide.rows, wide.cut, wide.inside], [false, 1, false, true]);
    assert.equal(
      wide.summary,
      (await measure(room, undefined)).summary,
      "with room beside the call's id, a long outcome adds no row",
    );
    const narrow = await measure("18rem", long);
    assert.deepEqual(
      [narrow.scrolls, narrow.rows, narrow.cut, narrow.inside],
      [false, 1, true, true],
      "at a narrow width, a long outcome keeps to one line, cut with an ellipsis, inside the frame",
    );
    const overflow: string = await page.evaluate(`getComputedStyle(
      document.querySelector("sl-chat-thread").shadowRoot.querySelector(".outcome")).textOverflow`);
    assert.equal(overflow, "ellipsis");
  });

  test("at 390px the code blocks, a call's arguments, an output, and Markdown's, follow the root's data-code-lines: wrapped by default, kept whole and scrolling at scroll, the host mirroring the root", async () => {
    const long = "x".repeat(300);
    const items = [
      user("Run this:\n\n```\n" + long + "\n```"),
      { ...call, arguments: JSON.stringify({ command: long }) },
      { ...output, output: long },
      assistant("msg_1", "Or, indented:\n\n    " + long),
    ];
    await page.evaluate(`(async () => {
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        items: ${JSON.stringify(items)},
        verbose: true,
      });
      thread.style.inlineSize = "390px";
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      for (const details of thread.shadowRoot.querySelectorAll("details")) details.open = true;
      window.frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      window.lines = async (value) => {
        if (value === null) document.documentElement.removeAttribute("data-code-lines");
        else if (value !== undefined) document.documentElement.setAttribute("data-code-lines", value);
        await window.frame();
        const root = thread.shadowRoot;
        const frame = root.querySelector(".frame");
        const right = frame.getBoundingClientRect().left + frame.clientLeft + frame.clientWidth;
        const blocks = [...root.querySelectorAll("pre")];
        return {
          host: thread.getAttribute("data-code-lines"),
          width: thread.getBoundingClientRect().width,
          frameScrolls: frame.scrollWidth > frame.clientWidth,
          blocks: blocks.length,
          scrolling: blocks.map((pre) => pre.scrollWidth > pre.clientWidth),
          inside: blocks.every((pre) => pre.getBoundingClientRect().right <= right + 0.5),
        };
      };
    })()`);
    const lines = (value?: string | null) =>
      page.evaluate(`window.lines(${value === undefined ? "undefined" : JSON.stringify(value)})`);
    const each = (scrolling: boolean) => Array(4).fill(scrolling);
    try {
      const wrapped = {
        host: null,
        width: 390,
        frameScrolls: false,
        blocks: 4,
        scrolling: each(false),
        inside: true,
      };
      assert.deepEqual(await lines(), wrapped, "wrapped by default");
      assert.deepEqual(
        await lines("scroll"),
        { ...wrapped, host: "scroll", scrolling: each(true) },
        "scroll: mirrored, each block scrolling in its own box",
      );
      assert.deepEqual(await lines(null), wrapped, "back to wrap");
    } finally {
      await page.evaluate(`document.documentElement.removeAttribute("data-code-lines")`);
    }
  });

  test("in a narrow thread a table's cells keep their words whole and a wide table scrolls in its own box, while a paragraph's long word breaks to fit", async () => {
    const word = "x".repeat(120);
    const header = ["Item", "Quantity", "Description", "Supplier", "Warehouse", "Status"];
    const text = [
      word,
      "",
      `| ${header.join(" | ")} |`,
      `|${" --- |".repeat(header.length)}`,
      "| Widget | 12 | Bracket | Northwind | Central | Shipped |",
    ].join("\n");
    const measure = (
      width: string,
    ): Promise<{
      frameScrolls: boolean;
      tableScrolls: boolean;
      tableInside: boolean;
      paragraphLines: number;
      paragraphInside: boolean;
      cells: [string, number][];
    }> =>
      page.evaluate(`(async () => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), {
          items: [${JSON.stringify(assistant("msg_1", text))}],
        });
        thread.style.inlineSize = "${width}";
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        const root = thread.shadowRoot;
        const frame = root.querySelector(".frame");
        const table = root.querySelector(".markdown table");
        const paragraph = root.querySelector(".markdown p");
        const lines = (element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return new Set(
            [...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)),
          ).size;
        };
        const right = frame.getBoundingClientRect().left + frame.clientLeft + frame.clientWidth;
        return {
          frameScrolls: frame.scrollWidth > frame.clientWidth,
          tableScrolls: table.scrollWidth > table.clientWidth,
          tableInside: table.getBoundingClientRect().right <= right + 0.5,
          paragraphLines: lines(paragraph),
          paragraphInside: paragraph.getBoundingClientRect().right <= right + 0.5,
          cells: [...table.querySelectorAll("th, td")].map((cell) => [cell.textContent, lines(cell)]),
        };
      })()`);
    const narrow = await measure("16rem");
    assert.equal(narrow.frameScrolls, false, "the thread never widens");
    assert.equal(narrow.tableScrolls, true, "the table scrolls sideways");
    assert.equal(narrow.tableInside, true, "the table's box stays inside the thread");
    assert.ok(narrow.paragraphLines > 1, `the long word wraps: ${narrow.paragraphLines}`);
    assert.equal(narrow.paragraphInside, true);
    assert.deepEqual(
      narrow.cells.filter(([, lines]) => lines !== 1),
      [],
      "each one-word cell is one line, its word whole",
    );
    const wide = await measure("80rem");
    assert.deepEqual([wide.frameScrolls, wide.tableScrolls], [false, false]);
  });

  test("a reasoning item's summary is on its line, after the kind, and its content alone inside", async () => {
    const view = await shown({
      verbose: true,
      items: [
        {
          ...reasoning,
          summary: [
            { type: "summary_text", text: "Look up the weather." },
            { type: "summary_text", text: "Then answer." },
          ],
        },
      ],
    });
    const [thinking] = view.items;
    assert.equal(thinking.element, "details");
    assert.equal(thinking.open, false);
    assert.equal(thinking.line, "Reasoning Look up the weather. Then answer.");
    assert.equal(thinking.gist, "Look up the weather. Then answer.");
    assert.equal(thinking.separator, '"·\u00a0" / ""');
    assert.deepEqual(thinking.plain, ["Paris is a city.\nCall the tool."]);
  });

  test("a streaming reasoning item reads Reasoning alone until its summary arrives, its status on the line throughout", async () => {
    const streaming = {
      ...reasoning,
      status: "in_progress",
      summary: [],
      content: [{ type: "reasoning_text", text: "Paris is" }],
    };
    const begun = await shown({ verbose: true, items: [streaming] });
    assert.deepEqual(
      begun.items.map(({ element, line, status, gist, plain }) => [
        element,
        line,
        status,
        gist,
        plain,
      ]),
      [["details", "Reasoning Streaming", "Streaming", null, ["Paris is"]]],
    );
    const added = await shown({
      verbose: true,
      items: [{ ...streaming, summary: [{ type: "summary_text", text: "" }] }],
    });
    assert.equal(added.items[0].line, "Reasoning Streaming");
    assert.equal(added.items[0].gist, null);
    const summarized = await shown({
      verbose: true,
      items: [{ ...streaming, summary: [{ type: "summary_text", text: "Look up" }] }],
    });
    assert.equal(summarized.items[0].line, "Reasoning Streaming Look up");
    assert.deepEqual(summarized.items[0].plain, ["Paris is"]);
    for (const [status, label] of [
      ["incomplete", "Incomplete"],
      ["failed", "Failed"],
    ]) {
      const ended = await shown({ verbose: true, items: [{ ...reasoning, status }] });
      assert.equal(ended.items[0].line, `Reasoning ${label} Look up the weather.`);
    }
  });

  test("a reasoning item with no summary reads Reasoning alone, its content inside", async () => {
    for (const summary of [undefined, [], [{ type: "summary_text", text: " " }]]) {
      const view = await shown({ verbose: true, items: [{ ...reasoning, summary }] });
      const [thinking] = view.items;
      assert.equal(thinking.element, "details");
      assert.equal(thinking.line, "Reasoning");
      assert.equal(thinking.gist, null);
      assert.deepEqual(thinking.plain, ["Paris is a city.\nCall the tool."]);
    }
  });

  test("a reasoning item with a summary and no content is a line alone, with nothing to expand", async () => {
    for (const content of [undefined, [], [{ type: "reasoning_text", text: "" }]]) {
      const view = await shown({ verbose: true, items: [{ ...reasoning, content }] });
      const [thinking] = view.items;
      assert.equal(thinking.element, "p");
      assert.equal(thinking.open, null);
      assert.equal(thinking.line, "Reasoning Look up the weather.");
      assert.deepEqual(thinking.plain, []);
      assert.equal(thinking.empty, null);
    }
    const streaming = await shown({
      verbose: true,
      items: [{ ...reasoning, status: "in_progress", content: [] }],
    });
    assert.equal(streaming.items[0].line, "Reasoning Streaming Look up the weather.");
    await shown({ verbose: true, items: [{ ...reasoning, content: [] }, reasoning] });
    const lefts: number[] = await page.evaluate(`[
      ...document.querySelector("sl-chat-thread").shadowRoot.querySelectorAll(".kind"),
    ].map((kind) => kind.getBoundingClientRect().left)`);
    assert.equal(lefts[0], lefts[1], "the line's kind lines up with the summary's");
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const roles = nodes.filter((node) => !node.ignored).map((node) => node.role?.value);
    assert.equal(
      roles.filter((role) => role === "ListMarker").length,
      0,
      "the line alone exposes no marker",
    );
  });

  test("a reasoning item's line is named, in the accessibility tree, for its kind and its summary", async () => {
    await shown({
      verbose: true,
      items: [
        reasoning,
        { ...reasoning, id: "rs_2", summary: [] },
        call,
        { ...reasoning, id: "rs_3", status: "failed" },
      ],
    });
    assert.deepEqual(await disclosures(), [
      "Reasoning Look up the weather.",
      "Reasoning",
      "Function call get_weather call_1",
      "Reasoning Failed Look up the weather.",
    ]);
  });

  test("a call's arguments and its output show their own keys, order, numbers, and duplicates as written", async () => {
    const args = '{"b":1,"10":[1.0,1e3,9007199254740993],"2":{},"dup":"a","dup":"b"}';
    const formatted =
      '{\n  "b": 1,\n  "10": [\n    1.0,\n    1e3,\n    9007199254740993\n  ],\n  "2": {},\n  "dup": "a",\n  "dup": "b"\n}';
    const view = await shown({
      verbose: true,
      items: [
        { ...call, arguments: args },
        { ...output, id: "o_1", output: '{"9":9007199254740993,"1":-0}' },
      ],
    });
    assert.equal(view.items[0].pre, formatted);
    assert.equal(view.items[1].pre, '{\n  "9": 9007199254740993,\n  "1": -0\n}');
  });

  test("arguments nested 20,000 deep show their outer 64 levels formatted, the rest as written", async () => {
    const args = "[".repeat(20_000) + "1" + "]".repeat(20_000);
    const view = await shown({ verbose: true, items: [{ ...call, arguments: args }] });
    assert.equal(view.items[0].pre, deepFormatted(20_000));
  });

  test("arguments that don't parse show raw; empty arguments and output say so; output parts join", async () => {
    const view = await shown({
      verbose: true,
      items: [
        { ...call, id: "fc_a", arguments: '{"city": Par' },
        { ...call, id: "fc_b", call_id: "call_2", arguments: "" },
        { type: "function_call_output", id: "o_1", call_id: "call_2", output: "" },
        {
          type: "function_call_output",
          id: "o_2",
          call_id: "call_9",
          output: [
            { type: "input_text", text: "line one" },
            { type: "input_image", image_url: "https://example.com/a.png" },
            { type: "input_text", text: "line two" },
          ],
        },
        { type: "reasoning", id: "rs_e", summary: [], encrypted_content: "opaque" },
      ],
    });
    assert.equal(view.items[0].pre, '{"city": Par');
    assert.equal(view.items[1].empty, "No arguments.");
    assert.equal(view.items[2].empty, "No output.");
    assert.deepEqual(view.items[3].names, ["call_9"], "an output whose call isn't in the thread");
    assert.equal(view.items[3].pre, "line one\nline two");
    assert.equal(view.items[4].empty, "No reasoning text.");
  });

  test("unknown item types, unknown roles, and unknown part types are skipped, with no error", async () => {
    const view: { errors: string[]; view: View } = await page.evaluate(`(async () => {
      const errors = [];
      const onError = (event) => errors.push(String(event.message));
      window.addEventListener("error", onError);
      const thread = document.createElement("sl-chat-thread");
      thread.verbose = true;
      thread.items = [
        { type: "message", role: "user", content: [{ type: "input_text", text: "one" }] },
        { type: "web_search_call", id: "ws_1", status: "completed", action: { query: "q" } },
        { type: "image_generation_call", id: "ig_1", result: "AAAA" },
        { type: "message", role: "system", content: [{ type: "input_text", text: "be brief" }] },
        { type: "message", id: "m", role: "assistant", status: "completed", content: [
          { type: "output_audio", data: "UklGRg==" },
          { type: "output_text", text: "two" },
          { type: "input_image", image_url: "https://example.com/a.png" },
        ] },
        null,
        { type: "message", role: "user", content: [
          { type: "input_audio", data: "UklGRg==", format: "wav" },
          { type: "input_text", text: "three" },
        ] },
      ];
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      window.removeEventListener("error", onError);
      return { errors, view: window.read(thread) };
    })()`);
    assert.deepEqual(view.errors, []);
    assert.deepEqual(
      view.view.items.map(({ kind, plain, markdown }) => [kind, plain, markdown]),
      [
        ["user", [], "<p>one</p>"],
        ["assistant", [], "<p>two</p>"],
        ["user", [], "<p>three</p>"],
      ],
    );
  });

  test("a streaming message re-renders in place as its text grows, the items above it the same nodes", async () => {
    const result: {
      same: boolean[];
      paragraphKept: boolean;
      topsKept: boolean;
      finished: boolean;
      code: string;
      status: string | null;
    } = await page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      const question = { type: "message", role: "user", content: [{ type: "input_text", text: "Go" }] };
      const first = { type: "message", id: "msg_a", role: "assistant", status: "completed",
        content: [{ type: "output_text", text: "Earlier answer." }] };
      const ask = { type: "message", role: "user", content: [{ type: "input_text", text: "More" }] };
      const reply = (text, status = "in_progress") => ({ type: "message", id: "msg_b",
        role: "assistant", status, content: text ? [{ type: "output_text", text }] : [] });
      thread.items = [question, first, ask];
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const root = thread.shadowRoot;
      const nodes = () => [...root.querySelectorAll("ol > li")];
      const tops = () => nodes().map((li) => li.getBoundingClientRect().top);
      const before = nodes();
      const beforeTops = tops();
      const steps = ["", "Here", "Here is a list:\\n\\n- one", "Here is a list:\\n\\n- one\\n- tw",
        "Here is a list:\\n\\n- one\\n- two\\n\\n\`\`\`js\\nconst a"];
      let replyNode;
      let paragraph;
      const same = [];
      for (const text of steps) {
        thread.items = [question, first, ask, reply(text)];
        await thread.updateComplete;
        const now = nodes();
        replyNode ??= now[3];
        paragraph ??= now[3].querySelector(".markdown p");
        same.push(before.every((node, index) => now[index] === node) && now[3] === replyNode);
      }
      const streamingParagraph = root.querySelectorAll("ol > li")[3].querySelector(".markdown p");
      thread.items = [question, first, ask, reply(steps.at(-1) + " = 1;\\n\`\`\`", "completed")];
      await thread.updateComplete;
      return {
        same,
        paragraphKept: paragraph !== null && streamingParagraph === paragraph,
        topsKept: tops().slice(0, 3).every((top, index) => top === beforeTops[index]),
        finished: nodes()[3] === replyNode,
        code: root.querySelector("ol > li:nth-child(4) pre code").textContent,
        status: root.querySelector("ol > li:nth-child(4) .status")?.textContent ?? null,
      };
    })()`);
    assert.deepEqual(result.same, [true, true, true, true, true]);
    assert.equal(result.paragraphKept, true, "the reply's first paragraph is the same node");
    assert.equal(result.topsKept, true, "the items above the reply don't move");
    assert.equal(result.finished, true);
    assert.equal(result.code, "const a = 1;");
    assert.equal(result.status, null);
  });

  test("verbose turning keeps each message's nodes, and the attribute sets and reflects it", async () => {
    const result: {
      initial: number;
      reflected: boolean;
      hidden: number;
      articles: number[];
      kept: boolean;
    } = await page.evaluate(`(async () => {
      const main = document.querySelector("main");
      main.innerHTML = "<sl-chat-thread verbose></sl-chat-thread>";
      const thread = main.firstElementChild;
      thread.items = ${JSON.stringify(tools)};
      await thread.updateComplete;
      const root = thread.shadowRoot;
      const articles = () => [...root.querySelectorAll("article")];
      const before = articles();
      const verbose = root.querySelectorAll("details").length;
      thread.verbose = false;
      await thread.updateComplete;
      return {
        initial: verbose,
        reflected: thread.hasAttribute("verbose"),
        hidden: root.querySelectorAll("details").length,
        articles: [before.length, articles().length],
        kept: articles().every((node, index) => node === before[index]),
      };
    })()`);
    assert.ok(result.articles[0] > 0, "the thread shows messages");
    assert.deepEqual(result, {
      initial: 3,
      reflected: false,
      hidden: 0,
      articles: [result.articles[0], result.articles[0]],
      kept: true,
    });
  });

  const result = (fields: Record<string, unknown> = {}) => ({
    type: "subagent_result",
    id: "sr_1",
    name: "harbor-review",
    status: "finished",
    href: "/contexts/harbor/items/an_1",
    label: "Harbor review",
    content: "The harbor's **two** contexts agree.\n\n<b>raw</b>",
    ...fields,
  });

  test("a sub-agent's result is a collapsed line, Sub-agent, its name, and its status, in either mode", async () => {
    for (const verbose of [false, true]) {
      const view = await shown({ items: [user("Review the harbor."), result()], verbose });
      const [, item] = view.items;
      assert.deepEqual(
        [item.kind, item.element, item.label, item.names, item.open, item.line],
        [
          "result",
          "details",
          "Sub-agent",
          ["harbor-review"],
          false,
          "Sub-agent harbor-review finished",
        ],
        `verbose ${verbose}`,
      );
    }
    const separator: string = await page.evaluate(`getComputedStyle(
      document.querySelector("sl-chat-thread").shadowRoot.querySelector(".outcome"), "::before").content`);
    assert.equal(separator, '"·\u00a0" / ""');
  });

  test("a sub-agent's result line is named, in the accessibility tree, for its kind, its name, and its status", async () => {
    await shown({ items: [result(), result({ id: "sr_2", status: "failed" })] });
    assert.deepEqual(await disclosures(), [
      "Sub-agent harbor-review finished",
      "Sub-agent harbor-review failed",
    ]);
  });

  test("a sub-agent's result holds its link, then its content as Markdown, its raw HTML as text", async () => {
    const view: { link: string; href: string | null; markdown: string; elements: number } =
      await page.evaluate(`(async () => {
        const thread = document.createElement("sl-chat-thread");
        thread.items = [${JSON.stringify(result())}];
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        const content = thread.shadowRoot.querySelector("details > .content");
        const markdown = content.querySelector(".markdown");
        return {
          link: content.firstElementChild.outerHTML.replace(/<!--[^>]*-->/g, ""),
          href: content.querySelector("a")?.getAttribute("href") ?? null,
          markdown: markdown.innerHTML.replace(/<!--[^>]*-->/g, ""),
          elements: markdown.querySelectorAll("b").length,
        };
      })()`);
    assert.equal(
      view.link,
      '<p class="link"><a rel="noreferrer" href="/contexts/harbor/items/an_1">Harbor review</a></p>',
    );
    assert.equal(
      view.markdown,
      "<p>The harbor's <strong>two</strong> contexts agree.</p><p>&lt;b&gt;raw&lt;/b&gt;</p>",
    );
    assert.equal(view.elements, 0);
  });

  test("a sub-agent's error shows as its text; with no content or error it says so; a link the Markdown wouldn't make is its label; a blank href is no link", async () => {
    const view = await page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      thread.items = [
        ${JSON.stringify(result({ id: "sr_e", status: "failed", content: undefined, error: "The target is gone." }))},
        ${JSON.stringify(result({ id: "sr_n", href: undefined, label: undefined, content: "" }))},
        ${JSON.stringify(result({ id: "sr_j", href: "javascript:alert(1)" }))},
        ${JSON.stringify(result({ id: "sr_u", label: "" }))},
        ${JSON.stringify(result({ id: "sr_b", href: " ", label: "" }))},
      ];
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      return [...thread.shadowRoot.querySelectorAll("details > .content")].map((content) => ({
        line: content.previousElementSibling.textContent.replace(/\\s+/g, " ").trim(),
        anchors: content.querySelectorAll("a").length,
        link: content.querySelector(".link")?.textContent ?? null,
        error: content.querySelector(".error")?.textContent ?? null,
        markdown: content.querySelector(".markdown") !== null,
        empty: content.querySelector(".empty")?.textContent ?? null,
      }));
    })()`);
    assert.deepEqual(view, [
      {
        line: "Sub-agent harbor-review failed",
        anchors: 1,
        link: "Harbor review",
        error: "The target is gone.",
        markdown: false,
        empty: null,
      },
      {
        line: "Sub-agent harbor-review finished",
        anchors: 0,
        link: null,
        error: null,
        markdown: false,
        empty: "No result.",
      },
      {
        line: "Sub-agent harbor-review finished",
        anchors: 0,
        link: "Harbor review",
        error: null,
        markdown: true,
        empty: null,
      },
      {
        line: "Sub-agent harbor-review finished",
        anchors: 1,
        link: "/contexts/harbor/items/an_1",
        error: null,
        markdown: true,
        empty: null,
      },
      {
        line: "Sub-agent harbor-review finished",
        anchors: 0,
        link: null,
        error: null,
        markdown: true,
        empty: null,
      },
    ]);
  });

  test("a sub-agent's result whose name or status isn't text, or another field not text, is skipped, with no error", async () => {
    const malformed = [
      result({ name: undefined }),
      result({ name: "  " }),
      result({ status: 2 }),
      result({ status: "" }),
      result({ href: 1 }),
      result({ label: {} }),
      result({ content: ["text"] }),
      result({ error: true }),
      result({ id: 7 }),
    ];
    const view: { errors: string[]; view: View } = await page.evaluate(`(async () => {
      const errors = [];
      const onError = (event) => errors.push(String(event.message));
      window.addEventListener("error", onError);
      const thread = document.createElement("sl-chat-thread");
      thread.items = [...${JSON.stringify(malformed)}, ${JSON.stringify(result({ id: "sr_ok" }))}];
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      window.removeEventListener("error", onError);
      return { errors, view: window.read(thread) };
    })()`);
    assert.deepEqual(view.errors, []);
    assert.deepEqual(
      view.view.items.map(({ kind, line }) => [kind, line]),
      [["result", "Sub-agent harbor-review finished"]],
    );
  });

  const compaction = (fields: Record<string, unknown> = {}) => ({
    type: "compaction",
    id: "cmp_1",
    summary: "The person wants **berth 7**.",
    tokens_before: 96_400,
    tokens_after: 18_200,
    ...fields,
  });

  test("a compaction is a collapsed line between the messages, in either mode, with its estimates when it has both", async () => {
    const bare = "Earlier messages summarized";
    const lines: [fields: Record<string, unknown>, line: string][] = [
      [{}, `${bare} 96k 18k tokens`],
      [{ tokens_before: undefined, tokens_after: undefined }, bare],
      [{ tokens_before: undefined }, bare],
      [{ tokens_after: undefined }, bare],
      [{ tokens_before: 1_204_000, tokens_after: 9_640 }, `${bare} 1.2M 9.6k tokens`],
      [{ tokens_before: 128_000, tokens_after: 950 }, `${bare} 128k 950 tokens`],
      [{ tokens_before: 999_999, tokens_after: 0 }, `${bare} 1M 0 tokens`],
    ];
    for (const verbose of [false, true]) {
      for (const [fields, line] of lines) {
        const view = await shown({
          items: [user("One."), compaction(fields), assistant("msg_1", "Two.")],
          verbose,
        });
        assert.deepEqual(
          view.items.map((item) => item.kind),
          ["user", "compaction", "assistant"],
        );
        const [, item] = view.items;
        assert.deepEqual(
          [item.element, item.open, item.line, item.markdown],
          ["details", false, line, "<p>The person wants <strong>berth 7</strong>.</p>"],
          `verbose ${verbose}, ${JSON.stringify(fields)}`,
        );
      }
    }
  });

  test("a compaction's line is named, in the accessibility tree, in words, its arrow read as to", async () => {
    await shown({
      items: [compaction(), compaction({ id: "cmp_2", tokens_after: undefined })],
    });
    assert.deepEqual(
      (await disclosures()).map((name) => name.replace(/\s+/g, " ").trim()),
      ["Earlier messages summarized 96k to 18k tokens", "Earlier messages summarized"],
    );
  });

  test("a compaction's summary opens and closes by pointer, Enter, and Space, and stays as it was when the items re-render", async () => {
    const items = [user("One."), compaction(), assistant("msg_1", "Two", "in_progress")];
    await shown({ items });
    const state = (): Promise<{ open: boolean; visible: boolean; focused: boolean }> =>
      page.evaluate(`(() => {
        const root = document.querySelector("sl-chat-thread").shadowRoot;
        const details = root.querySelector("details");
        return {
          open: details.open,
          visible: root.querySelector("details .markdown").checkVisibility(),
          focused: root.activeElement === details.querySelector("summary"),
        };
      })()`);
    const press = async (key: string, code: string, text?: string) => {
      const windowsVirtualKeyCode = { Tab: 9, Enter: 13, Space: 32 }[code];
      const event = { key, code, windowsVirtualKeyCode };
      await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...event, text });
      await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    };
    const click = async () => {
      const { x, y } = await page.evaluate(`(() => {
        const summary = document.querySelector("sl-chat-thread").shadowRoot.querySelector("summary");
        const { right, top, height } = summary.getBoundingClientRect();
        return { x: right - 4, y: top + height / 2 };
      })()`);
      const at = { x, y, button: "left", clickCount: 1 };
      await page.cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
      await page.cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
    };
    const rerender = async (text: string) => {
      const changed = [
        user("One."),
        compaction({ tokens_after: 17_000 }),
        assistant("msg_1", text, "in_progress"),
        user("Three."),
      ];
      const line: string = await page.evaluate(`(async () => {
        const thread = document.querySelector("sl-chat-thread");
        thread.items = ${JSON.stringify(changed)};
        thread.verbose = !thread.verbose;
        await thread.updateComplete;
        return window.read(thread).items[1].line;
      })()`);
      assert.equal(line, "Earlier messages summarized 96k 17k tokens");
    };
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    assert.deepEqual(await state(), { open: false, visible: false, focused: false });
    await page.evaluate(
      `document.querySelector("sl-chat-thread").shadowRoot.querySelector(".frame").focus()`,
    );
    await press("Tab", "Tab");
    assert.deepEqual(await state(), { open: false, visible: false, focused: true });
    await press("Enter", "Enter", "\r");
    assert.deepEqual(await state(), { open: true, visible: true, focused: true });
    await rerender("Two grows");
    assert.deepEqual(await state(), { open: true, visible: true, focused: true });
    await press(" ", "Space", " ");
    assert.deepEqual(await state(), { open: false, visible: false, focused: true });
    await rerender("Two grows on");
    assert.deepEqual(await state(), { open: false, visible: false, focused: true });
    await click();
    assert.deepEqual(await state(), { open: true, visible: true, focused: true });
    await click();
    assert.deepEqual(await state(), { open: false, visible: false, focused: true });
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: false });
  });

  test("hostile Markdown in a compaction's summary renders as it does in a reply: raw HTML as text, no script link, no image asked for", async () => {
    const hostile = [
      '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>',
      "",
      "[run](javascript:window.pwned=1) and ![chart](https://example.com/a.png)",
      "",
      "</details></div><b>out</b>",
    ].join("\n");
    const view: {
      summary: string;
      reply: string;
      elements: number;
      text: string;
      pwned: number | null;
    } = await page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      thread.items = ${JSON.stringify([
        compaction({ summary: hostile }),
        assistant("msg_1", hostile),
      ])};
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const root = thread.shadowRoot;
      root.querySelector("details").open = true;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const [summary, reply] = root.querySelectorAll(".markdown");
      const written = (element) => element.innerHTML.replace(/<!--[^>]*-->/g, "");
      return {
        summary: written(summary),
        reply: written(reply),
        elements: summary.querySelectorAll("img, script, b, a[href^='javascript']").length,
        text: summary.textContent,
        pwned: window.pwned ?? null,
      };
    })()`);
    assert.equal(view.summary, view.reply);
    assert.equal(view.elements, 0);
    assert.match(view.text, /<img src=x onerror="window\.pwned=1"><script>/);
    assert.match(view.text, /<\/details><\/div><b>out<\/b>/);
    assert.equal(view.pwned, null);
  });

  test("a compaction with no summary, or a blank one, is its line alone, with nothing to expand, its words where the others' are", async () => {
    const view = await shown({
      items: [
        compaction({ summary: undefined }),
        compaction({ id: "cmp_2", summary: "" }),
        compaction({ id: "cmp_3", summary: " \n ", tokens_before: undefined }),
        compaction({ id: "cmp_4" }),
      ],
    });
    const bare = "Earlier messages summarized";
    assert.deepEqual(
      view.items.map(({ element, open, line, markdown }) => [
        element,
        open,
        line,
        markdown !== null,
      ]),
      [
        ["p", null, `${bare} 96k 18k tokens`, false],
        ["p", null, `${bare} 96k 18k tokens`, false],
        ["p", null, bare, false],
        ["details", false, `${bare} 96k 18k tokens`, true],
      ],
    );
    assert.equal((await disclosures()).length, 1);
    const starts: number[] = await page.evaluate(`[...document.querySelector("sl-chat-thread")
      .shadowRoot.querySelectorAll(".kind")].map((kind) => kind.getBoundingClientRect().left)`);
    for (const start of starts) assert.ok(Math.abs(start - starts[3]) < 0.5, `${starts}`);
  });

  test("a compaction whose field isn't what its type says is skipped, with no error, and the others show", async () => {
    const malformed = [
      compaction({ id: 7 }),
      compaction({ summary: ["text"] }),
      compaction({ summary: null }),
      compaction({ tokens_before: "96k" }),
      compaction({ tokens_before: -1 }),
      compaction({ tokens_after: 1.5 }),
      compaction({ tokens_after: null }),
      { ...compaction(), type: "compacted" },
    ];
    const view: { errors: string[]; view: View } = await page.evaluate(`(async () => {
      const errors = [];
      const onError = (event) => errors.push(String(event.message));
      window.addEventListener("error", onError);
      const thread = document.createElement("sl-chat-thread");
      thread.items = [
        ...${JSON.stringify(malformed)},
        { type: "compaction", tokens_before: NaN },
        ${JSON.stringify(compaction({ id: "cmp_ok" }))},
      ];
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      window.removeEventListener("error", onError);
      return { errors, view: window.read(thread) };
    })()`);
    assert.deepEqual(view.errors, []);
    assert.deepEqual(
      view.view.items.map(({ kind, line }) => [kind, line]),
      [["compaction", "Earlier messages summarized 96k 18k tokens"]],
    );
  });

  test("a compaction's line is one line at 1280px; narrower than its words it moves its estimates to the next row whole, and narrower than those it breaks between the two; nothing scrolls sideways, its summary of 300 lines or a 200-character word open beside a message holding the word", async () => {
    const word = "x".repeat(200);
    const lines = Array.from({ length: 300 }, (_, line) => `- Berth ${line}: free`).join("\n");
    const items = [
      user(word),
      compaction({ tokens_before: 128_000 }),
      compaction({ id: "cmp_2", summary: undefined }),
      compaction({ id: "cmp_3", summary: lines }),
      compaction({ id: "cmp_4", summary: `${word}\n\n- \`${word}\`\n\n    ${word}` }),
      assistant("msg_1", word),
    ];
    const at = async (inlineSize: number) => {
      const view: {
        sideways: number;
        outside: string[];
        broken: string[];
        rows: number[];
        starts: number[][];
        whole: number;
        estimates: number;
        long: number;
      } = await page.evaluate(`(async () => {
        const thread = document.createElement("sl-chat-thread");
        thread.style.inlineSize = "${inlineSize}px";
        thread.items = ${JSON.stringify(items)};
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        const root = thread.shadowRoot;
        for (const details of root.querySelectorAll("details")) details.open = true;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const frame = root.querySelector(".frame");
        const box = frame.getBoundingClientRect();
        const rows = (element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
          return new Set(tops).size;
        };
        const lines = [...root.querySelectorAll("summary, .line")];
        const [whole, estimates] = [".kind", ".estimates"].map((first) =>
          Math.min(...lines.map((line) => {
            const from = line.querySelector(first).getBoundingClientRect().left;
            return line.querySelector(".estimates").getBoundingClientRect().right - from;
          })));
        const inset = thread.getBoundingClientRect().width - lines[0].getBoundingClientRect().width;
        const marker = root.querySelector(".kind").getBoundingClientRect().left -
          lines[0].getBoundingClientRect().left;
        return {
          sideways: frame.scrollWidth - frame.clientWidth,
          outside: [...root.querySelectorAll("li, summary, .line, .kind, .estimates, .estimates *, .markdown, .markdown *")]
            .filter((part) => {
              const { left, right } = part.getBoundingClientRect();
              return left < box.left || right > box.right;
            })
            .map((part) => part.localName + "." + part.className),
          broken: [...root.querySelectorAll(".estimates > span")]
            .filter((value) => rows(value) > 1)
            .map((value) => value.textContent),
          rows: lines.map((line) =>
            Math.round(line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight))),
          starts: lines.map((line) => {
            const tops = [...line.querySelectorAll(".kind, .estimates > span")].map((part) =>
              Math.round(part.getBoundingClientRect().top));
            return tops.map((top) => [...new Set(tops)].indexOf(top));
          }),
          whole: whole + marker + inset,
          estimates: estimates + inset,
          long: root.querySelectorAll("details")[1].querySelectorAll("li").length,
        };
      })()`);
      assert.ok(view.sideways <= 0, `${inlineSize}: scrolls sideways by ${view.sideways}`);
      assert.deepEqual(view.outside, [], `${inlineSize}: parts outside the thread`);
      assert.deepEqual(view.broken, [], `${inlineSize}: values broken`);
      assert.equal(view.long, 300);
      return view;
    };
    const wide = await at(1280);
    assert.deepEqual(wide.rows, [1, 1, 1, 1]);
    await at(390);
    const moved = await at(wide.whole - 2);
    assert.deepEqual(moved.starts, Array(4).fill([0, 1, 1]));
    assert.deepEqual(moved.rows, [2, 2, 2, 2]);
    const broken = await at(wide.estimates - 2);
    for (const [, before, after] of broken.starts) assert.equal(after, before + 1);
  });

  const followed = async (
    steps: { items: unknown[]; scroll?: "up" | "end"; verbose?: boolean }[],
  ): Promise<(Where & { scrolled: number | null })[]> => {
    await page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      thread.style.blockSize = "10rem";
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      window.held = thread.shadowRoot.querySelector(".frame");
    })()`);
    const places = [];
    for (const { items, scroll, verbose } of steps) {
      let scrolled: number | null = null;
      if (scroll) {
        const { x, y } = await page.evaluate(`(() => {
          const { x, y, width, height } = window.held.getBoundingClientRect();
          return { x: x + width / 2, y: y + height / 2 };
        })()`);
        const deltaY = scroll === "up" ? -40 : 100_000;
        await page.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
        const settled = `new Promise((resolve) => {
          const top = window.held.scrollTop;
          requestAnimationFrame(() => requestAnimationFrame(() =>
            resolve(window.held.scrollTop === top && top !== ${places.at(-1)?.top ?? -1} ? Math.round(top) : null)));
        })`;
        for (let frames = 0; scrolled === null; frames += 2) {
          assert.ok(frames < 600, `the wheel scrolled the frame ${scroll}`);
          scrolled = await page.evaluate(settled);
        }
      }
      places.push({
        scrolled,
        ...(await page.evaluate(`(async () => {
          const thread = window.held.getRootNode().host;
          ${verbose === undefined ? "" : `thread.verbose = ${verbose};`}
          thread.items = ${JSON.stringify(items)};
          await thread.updateComplete;
          const frame = window.held;
          return {
            top: Math.round(frame.scrollTop),
            end: Math.round(frame.scrollHeight - frame.clientHeight),
          };
        })()`)),
      });
    }
    return places;
  };

  const turns = (count: number) =>
    Array.from({ length: count }, (_, turn) => [
      user(`Question ${turn + 1}?`),
      assistant(`msg_t${turn}`, `Answer ${turn + 1}.\n\nA second paragraph.\n\nA third.`),
    ]).flat();
  const words = "The run read the document, chunked it, and embedded every chunk in turn".split(
    " ",
  );
  const streamed = (count: number) => words.slice(0, count).join(" ");

  test("held, the thread opens at its end and follows the newest item as items are added", async () => {
    const places = await followed([
      { items: turns(4) },
      { items: [...turns(4), user("And then?")] },
      { items: [...turns(4), user("And then?"), assistant("msg_n", "Then it finished.")] },
      { items: turns(6) },
    ]);
    assert.ok(places[0].end > 0, `the frame scrolls: ${JSON.stringify(places[0])}`);
    for (const [index, { top, end }] of places.entries()) {
      assert.equal(top, end, `step ${index}: at its end`);
    }
    assert.ok(places[3].end > places[0].end, "the items added to its scroll");
  });

  test("held, the thread follows a streaming reply as its text grows", async () => {
    const history = turns(3);
    const ask = user("How did the run go?");
    const steps = [6, 8, 10, 12, 14].map((count) => ({
      items: [...history, ask, assistant("msg_s", streamed(count).repeat(3), "in_progress")],
    }));
    const places = await followed([{ items: [...history, ask] }, ...steps]);
    for (const [index, { top, end }] of places.entries()) {
      assert.equal(top, end, `step ${index}: at its end`);
    }
    assert.ok(places.at(-1)!.end > places[1].end, "the reply's text grew the scroll");
  });

  test("held under a page zoom, the thread goes on following, its end a fraction of a pixel off", async () => {
    const lost: string[] = await page.evaluate(`(async () => {
      const lost = [];
      for (const [zoom, height] of [["0.9", "157.3px"], ["1.1", "9.77rem"], ["1.33", "10rem"], ["0.67", "9.77rem"]]) {
        const main = document.querySelector("main");
        main.style.zoom = zoom;
        const thread = document.createElement("sl-chat-thread");
        thread.style.blockSize = height;
        main.replaceChildren(thread);
        await thread.updateComplete;
        const frame = thread.shadowRoot.querySelector(".frame");
        const items = [];
        for (let index = 0; index < 30; index++) {
          items.push(index % 2
            ? { type: "message", role: "assistant", id: "msg_" + index, content: [{ type: "output_text", text: "Answer " + index + " " + "x".repeat((index * 7) % 50) }] }
            : { type: "message", role: "assistant", id: "msg_" + index, content: [{ type: "output_text", text: "Note " + index }] });
          thread.items = [...items];
          await thread.updateComplete;
          const short = frame.scrollHeight - frame.clientHeight - frame.scrollTop;
          if (short > 8) {
            lost.push(zoom + " " + height + ": " + short.toFixed(1) + "px short after item " + index);
            break;
          }
        }
        main.style.zoom = "";
      }
      return lost;
    })()`);
    assert.deepEqual(lost, []);
  });

  test("scrolled up from the end by the reader, the thread keeps their place; scrolled back to the end, it follows again", async () => {
    const history = turns(4);
    const ask = user("How did the run go?");
    const reply = (count: number) =>
      assistant("msg_s", Array(count).fill(streamed(words.length)).join("\n\n"), "in_progress");
    const places = await followed([
      { items: [...history, ask, reply(1)] },
      { items: [...history, ask, reply(2)], scroll: "up" },
      { items: [...history, ask, reply(3)] },
      { items: [...history, ask, reply(4)], verbose: true },
      { items: [...history, ask, reply(5)], scroll: "end" },
      { items: [...history, ask, reply(6)] },
    ]);
    const [opened, released, kept, toggled, resumed, again] = places;
    assert.equal(opened.top, opened.end, "it opens at its end");
    assert.ok(released.scrolled! < opened.end, `the wheel scrolled it up: ${released.scrolled}`);
    assert.equal(released.top, released.scrolled, "the reply grew, and the place is kept");
    assert.ok(released.end > opened.end, "the reply grew below the reader's place");
    assert.equal(kept.top, released.top, "and kept as the reply grows on");
    assert.ok(kept.end > released.end, "the reply grew again");
    assert.equal(toggled.top, released.top, "verbose turning keeps it too");
    assert.equal(resumed.scrolled, toggled.end, "the wheel took it back to its end");
    assert.equal(resumed.top, resumed.end, "and it follows");
    assert.ok(resumed.end > toggled.end, "as the reply grows");
    assert.equal(again.top, again.end, "and goes on following");
    assert.ok(again.end > resumed.end, "the reply went on growing");
  });

  test("a message the user sends resumes following, though the reader had scrolled up", async () => {
    const history = turns(4);
    const thought = assistant("msg_x", "One more thought.");
    const ask = user("Thanks. And next?");
    const places = await followed([
      { items: history },
      { items: [...history, thought], scroll: "up" },
      { items: [...history, thought, ask] },
      {
        items: [...history, thought, ask, assistant("msg_y", "Next, it publishes.", "in_progress")],
      },
    ]);
    const [, released, sent, replied] = places;
    assert.ok(released.top < released.end, "scrolled up, it kept the reader's place");
    assert.equal(sent.top, sent.end, "the user's message brought it to its end");
    assert.equal(replied.top, replied.end, "and it follows the reply");
  });

  test("a message the user sends and the reply's first text, in one update, resume following", async () => {
    const history = turns(4);
    const thought = assistant("msg_x", "One more thought.");
    const places = await followed([
      { items: history },
      { items: [...history, thought], scroll: "up" },
      {
        items: [
          ...history,
          thought,
          user("Thanks. And next?"),
          assistant("msg_y", "Next, it publishes.", "in_progress"),
        ],
      },
    ]);
    const [, released, sent] = places;
    assert.ok(released.top < released.end, "scrolled up, it kept the reader's place");
    assert.equal(sent.top, sent.end, "the message and the reply brought it to its end");
  });

  test("the thread follows instantly where motion is allowed, never smoothly", async () => {
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
    const history = turns(4);
    const places = await followed([
      { items: history },
      { items: [...history, user("Another?")] },
      { items: [...history, user("Another?"), assistant("msg_r", "Yes, another.", "in_progress")] },
    ]);
    await page.cdp("Emulation.setEmulatedMedia", { features: [] });
    for (const [index, { top, end }] of places.entries()) {
      assert.equal(top, end, `step ${index}: at its end once the update completes`);
    }
  });

  const opened = async ({ scroll, below }: { scroll?: "up"; below?: unknown } = {}) => {
    const args = JSON.stringify(
      Object.fromEntries(Array.from({ length: 12 }, (_, key) => [`key_${key}`, key])),
    );
    const items = [...turns(4), { ...call, arguments: args }, ...(below ? [below] : [])];
    await followed([
      { items, verbose: true },
      { items, ...(scroll ? { scroll } : {}) },
    ]);
    const where: { before: Opened; after: Opened } = await page.evaluate(`new Promise((resolve) => {
      const frame = window.held;
      const summary = [...frame.querySelectorAll("summary")].find(
        (summary) => summary.querySelector(".id")?.textContent === "call_1");
      const where = () => {
        const shown = summary.getBoundingClientRect();
        const held = frame.getBoundingClientRect();
        return {
          top: Math.round(frame.scrollTop),
          end: Math.round(frame.scrollHeight - frame.clientHeight),
          summary: Math.round(shown.top),
          shown: shown.top >= held.top && shown.bottom <= held.bottom,
        };
      };
      const before = where();
      summary.click();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve({ before, after: where() })));
    })`);
    return where;
  };

  test("held at its end, a details opened in the last item keeps the frame's end in view", async () => {
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
    const { before, after } = await opened();
    await page.cdp("Emulation.setEmulatedMedia", { features: [] });
    assert.equal(before.top, before.end, "at its end before the click");
    assert.ok(after.end > before.end, `the details grew the scroll: ${JSON.stringify(after)}`);
    assert.equal(after.top, after.end, "and the frame followed it to its end");
  });

  test("scrolled up by the reader, a details opened at the end keeps their place", async () => {
    const { before, after } = await opened({ scroll: "up" });
    assert.ok(before.top < before.end, `the wheel scrolled it up: ${JSON.stringify(before)}`);
    assert.ok(after.end > before.end, "the details grew the scroll");
    assert.equal(after.top, before.top, "and the reader's place is kept");
  });

  test("under reduced motion, a details opened at the end keeps the frame's end in view", async () => {
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const { before, after } = await opened();
    await page.cdp("Emulation.setEmulatedMedia", { features: [] });
    assert.equal(before.top, before.end, "at its end before the click");
    assert.ok(after.end > before.end, "the details grew the scroll");
    assert.equal(after.top, after.end, "and the frame followed it to its end");
  });

  test("held at its end, a details opened above the last item keeps the frame's place and its summary's", async () => {
    const { before, after } = await opened({ below: assistant("msg_z", "Done.") });
    assert.equal(before.top, before.end, "at its end before the click");
    assert.ok(before.shown, `the summary shows above the last item: ${JSON.stringify(before)}`);
    assert.ok(after.end > before.end, `the details grew the scroll: ${JSON.stringify(after)}`);
    assert.equal(after.top, before.top, "the frame keeps its place");
    assert.equal(after.summary, before.summary, "and the summary clicked stays where it was");
  });

  test("a details grown above the last item leaves a later growth of the last unfollowed", async () => {
    const { after: above } = await opened({
      below: { ...call, id: "fc_2", call_id: "call_2", arguments: '{"city":"Lyon"}' },
    });
    const last: Where = await page.evaluate(`new Promise((resolve) => {
      const frame = window.held;
      [...frame.querySelectorAll("summary")].at(-1).click();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve({
        top: Math.round(frame.scrollTop),
        end: Math.round(frame.scrollHeight - frame.clientHeight),
      })));
    })`);
    assert.ok(above.top < above.end, `the details above left the end: ${JSON.stringify(above)}`);
    assert.ok(last.end > above.end, "the last item's details grew the scroll");
    assert.equal(last.top, above.top, "and the reader's place is kept");
  });

  test("reattached after its items changed detached, the thread doesn't scroll on its own", async () => {
    await followed([{ items: turns(4) }]);
    const result: { reattached: number; settled: number; end: number } =
      await page.evaluate(`(async () => {
        const frame = window.held;
        const thread = frame.getRootNode().host;
        const main = thread.parentNode;
        thread.remove();
        thread.items = ${JSON.stringify(turns(5))};
        await thread.updateComplete;
        main.append(thread);
        const reattached = Math.round(frame.scrollTop);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return {
          reattached,
          settled: Math.round(frame.scrollTop),
          end: Math.round(frame.scrollHeight - frame.clientHeight),
        };
      })()`);
    assert.ok(result.end > result.reattached, `the frame scrolls: ${JSON.stringify(result)}`);
    assert.equal(result.settled, result.reattached, "and keeps the place it reattached at");
  });

  const slotted = async (script: string): Promise<Record<string, unknown>> =>
    page.evaluate(`(async () => {
      const frames = () => new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const thread = document.createElement("sl-chat-thread");
      thread.style.blockSize = "10rem";
      thread.items = ${JSON.stringify(turns(4))};
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      await frames();
      const frame = thread.shadowRoot.querySelector(".frame");
      const after = frame.querySelector(".after");
      const where = () => ({
        top: Math.round(frame.scrollTop),
        end: Math.round(frame.scrollHeight - frame.clientHeight),
      });
      const form = Object.assign(document.createElement("form"), { slot: "after" });
      form.style.blockSize = "3rem";
      ${script}
    })()`);

  test("the after slot's children sit in the frame after the items and scroll with them; empty, it takes no room", async () => {
    const view = await slotted(`
      const empty = { hidden: after.hidden, height: after.getBoundingClientRect().height, ...where() };
      thread.append(form);
      await frames();
      const last = frame.querySelector("ol > li:last-child").getBoundingClientRect();
      const placed = form.getBoundingClientRect();
      return {
        empty,
        filled: { hidden: after.hidden, ...where() },
        inFrame: form.assignedSlot?.closest(".frame") === frame,
        below: placed.top >= last.bottom,
        grew: Math.round(placed.height),
      };
    `);
    const { empty, filled, inFrame, below, grew } = view as {
      empty: { hidden: boolean; height: number } & Where;
      filled: { hidden: boolean } & Where;
      inFrame: boolean;
      below: boolean;
      grew: number;
    };
    assert.deepEqual([empty.hidden, empty.height], [true, 0], "empty, the slot takes no room");
    assert.equal(empty.top, empty.end, "at its end");
    assert.equal(filled.hidden, false);
    assert.ok(inFrame, "the slotted form is in the frame");
    assert.ok(below, "after the last item");
    assert.ok(
      filled.end >= empty.end + grew,
      `the form adds to the scroll: ${JSON.stringify(view)}`,
    );
    assert.equal(filled.top, filled.end, "the frame followed it to its end");
  });

  test("held at its end, the slotted children growing keep the end in view; scrolled up, the reader keeps their place", async () => {
    const view = (await slotted(`
      thread.append(form);
      await frames();
      form.style.blockSize = "6rem";
      await frames();
      const grown = where();
      frame.scrollTop -= 40;
      await frames();
      const up = where();
      form.style.blockSize = "9rem";
      await frames();
      const kept = where();
      frame.scrollTop = frame.scrollHeight;
      await frames();
      form.style.blockSize = "12rem";
      await frames();
      return { places: [grown, up, kept, where()] };
    `)) as { places: Where[] };
    const [grown, up, kept, again] = view.places;
    assert.equal(grown.top, grown.end, "grown at its end, the frame follows");
    assert.ok(up.top < up.end, `scrolled up: ${JSON.stringify(up)}`);
    assert.ok(kept.end > up.end, "the form grew the scroll");
    assert.equal(kept.top, up.top, "and the reader's place is kept");
    assert.ok(again.end > kept.end, "back at the end, the form grew again");
    assert.equal(again.top, again.end, "and the frame follows again");
  });

  test("a delta arriving as the slotted children grow, before the growth is followed, goes on following", async () => {
    const view = (await slotted(`
      thread.append(form);
      await frames();
      const places = [];
      for (let count = 1; count <= 8; count++) {
        form.style.blockSize = (3 + count) + "rem";
        thread.items = [...thread.items.slice(0, 8), {
          type: "message", id: "msg_s", role: "assistant", status: "in_progress",
          content: [{ type: "output_text", text: "A streamed word. ".repeat(count * 4) }],
        }];
        await thread.updateComplete;
        await frames();
        places.push(where());
      }
      return { places };
    `)) as { places: Where[] };
    for (const [index, { top, end }] of view.places.entries()) {
      assert.equal(top, end, `delta ${index}: at its end`);
    }
  });

  const streamedFast = async (up: boolean): Promise<{ places: Where[]; left: number }> =>
    page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      thread.style.blockSize = "10rem";
      const history = ${JSON.stringify([...turns(4), user("How did the run go?")])};
      thread.items = history;
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const frame = thread.shadowRoot.querySelector(".frame");
      const places = [];
      let left = -1;
      const words = ${JSON.stringify(words)};
      for (let count = 1; count <= 40; count++) {
        if (${up} && count === 10) {
          frame.scrollTop -= 60;
          left = Math.round(frame.scrollTop);
        }
        const text = Array.from({ length: count }, (_, index) => words[index % words.length]).join(" ");
        thread.items = [...history, { type: "message", id: "msg_f", role: "assistant",
          status: "in_progress", content: [{ type: "output_text", text }] }];
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (count % 10 === 0) {
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          places.push({
            top: Math.round(frame.scrollTop),
            end: Math.round(frame.scrollHeight - frame.clientHeight),
          });
        }
      }
      return { places, left };
    })()`);

  test("held, the thread follows a reply streamed in deltas faster than frames", async () => {
    const { places } = await streamedFast(false);
    for (const [index, { top, end }] of places.entries()) {
      assert.equal(top, end, `after ${(index + 1) * 10} deltas: at its end`);
    }
    assert.ok(places.at(-1)!.end > places[0].end, "the reply grew the scroll");
  });

  test("scrolled up by the reader as deltas stream in faster than frames, the thread keeps their place", async () => {
    const { places, left } = await streamedFast(true);
    const [, ...after] = places;
    assert.ok(left >= 0 && left < places[0].end, `scrolled up to ${left}`);
    for (const [index, { top, end }] of after.entries()) {
      assert.equal(top, left, `after ${(index + 2) * 10} deltas: the place kept`);
      assert.ok(end > top, "short of the end");
    }
  });

  test("not held, the thread is as tall as its content and scrolls no container it doesn't own", async () => {
    const scrolled: { frame: Where; pane: Where }[] = await page.evaluate(`(async () => {
      const pane = document.createElement("div");
      pane.style.cssText = "block-size: 10rem; overflow: auto";
      const thread = pane.appendChild(document.createElement("sl-chat-thread"));
      document.querySelector("main").replaceChildren(pane);
      thread.items = ${JSON.stringify(turns(4))};
      await thread.updateComplete;
      thread.verbose = true;
      thread.items = ${JSON.stringify([...turns(6), call])};
      await thread.updateComplete;
      const frame = thread.shadowRoot.querySelector(".frame");
      const where = (element) => ({
        top: Math.round(element.scrollTop),
        end: Math.round(element.scrollHeight - element.clientHeight),
      });
      const updated = { frame: where(frame), pane: where(pane) };
      [...frame.querySelectorAll("summary")].at(-1).click();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return [updated, { frame: where(frame), pane: where(pane) }];
    })()`);
    for (const [index, { frame, pane }] of scrolled.entries()) {
      assert.deepEqual(frame, { top: 0, end: 0 }, `step ${index}: its frame doesn't scroll`);
      assert.ok(pane.end > 0, `step ${index}: the pane scrolls: ${JSON.stringify(pane)}`);
      assert.equal(pane.top, 0, `step ${index}: the pane keeps its place: its consumer scrolls it`);
    }
    assert.ok(scrolled[1].pane.end > scrolled[0].pane.end, "the details grew the pane's scroll");
  });

  interface Placed {
    answer: boolean;
    start: number;
    top: number;
    end: number;
    page: number;
    focused: string;
  }

  const placed = (steps: string, style = "block-size: 10rem"): Promise<Placed[]> =>
    page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      thread.style.cssText = ${JSON.stringify(style)};
      const pane = document.createElement("div");
      pane.style.cssText = "block-size: 8rem; overflow: auto";
      const before = document.createElement("button");
      pane.append(before, thread);
      document.querySelector("main").replaceChildren(pane);
      before.focus();
      const history = ${JSON.stringify(turns(6))};
      const said = (role, id, text, status) => ({ type: "message", role, id, status,
        content: [{ type: role === "user" ? "input_text" : "output_text", text }] });
      const frames = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const places = [];
      const read = (answer, position) => {
        const frame = thread.shadowRoot.querySelector(".frame");
        const item = frame.querySelectorAll("li.item")[position];
        const box = frame.getBoundingClientRect();
        places.push({
          answer,
          start: item ? Math.round(item.getBoundingClientRect().top - box.top - frame.clientTop) : NaN,
          top: Math.round(frame.scrollTop),
          end: Math.round(frame.scrollHeight - frame.clientHeight),
          page: pane.scrollTop,
          focused: document.activeElement === before ? "kept" : "moved",
        });
      };
      ${steps}
      return places;
    })()`);
  const near = (value: number, expected: number, what: string) =>
    assert.ok(Math.abs(value - expected) <= 1, `${what}: ${value}, expected ${expected}`);

  test("showItem directly after items is set opens the thread at that item, and a reply that streams on below leaves it there", async () => {
    const places = await placed(`
      const items = [...history, said("user", "ask", "And now?")];
      thread.items = [...items, said("assistant", "reply", "It", "in_progress")];
      read(thread.showItem(4), 4);
      for (let count = 2; count <= 40; count++) {
        thread.items = [...items, said("assistant", "reply", "It runs on. ".repeat(count), "in_progress")];
        await (count % 5 ? thread.updateComplete : frames());
      }
      await frames();
      read(true, 4);
      thread.items = [...thread.items, said("user", "sent", "Thanks.")];
      await thread.updateComplete;
      read(true, 4);`);
    const [opened, streamed, sent] = places;
    assert.equal(opened.answer, true);
    near(opened.start, 0, "the item's start at the top of the frame");
    assert.ok(opened.top > 0 && opened.top < opened.end, JSON.stringify(opened));
    near(streamed.start, 0, "as the reply grows");
    assert.ok(streamed.end > opened.end, "the reply grew");
    assert.equal(sent.top, sent.end, "a message the user sends brings the thread to its end");
    for (const { page, focused } of places) assert.deepEqual([page, focused], [0, "kept"]);
  });

  test("showItem near the end goes as near as the end allows, and there the thread follows a reply that grows", async () => {
    const [opened, streamed] = await placed(`
      thread.items = [...history, said("assistant", "reply", "It", "in_progress")];
      read(thread.showItem(12), 12);
      await frames();
      thread.items = [...history, said("assistant", "reply", "It runs on. ".repeat(60), "in_progress")];
      await frames();
      read(true, 12);`);
    assert.equal(opened.answer, true);
    assert.ok(opened.start > 0, "short of the top");
    assert.equal(opened.top, opened.end, "at the end");
    assert.equal(streamed.top, streamed.end, "it follows");
    assert.ok(streamed.end > opened.end, "the reply grew");
  });

  test("showItem on a shown thread moves it up and down, at once where motion is allowed, and calls in a row end at the last", async () => {
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
    const places = await placed(`
      thread.items = history;
      await thread.updateComplete;
      await frames();
      for (const index of [0, 6, 3]) read(thread.showItem(index), index);
      thread.showItem(2);
      read(thread.showItem(5), 5);
      await frames();
      read(true, 5);`);
    await page.cdp("Emulation.setEmulatedMedia", { features: [] });
    assert.equal(places.length, 5);
    for (const [step, { answer, start, page, focused }] of places.entries()) {
      assert.deepEqual([answer, page, focused], [true, 0, "kept"], `step ${step}`);
      near(start, 0, `step ${step}`);
    }
  });

  test("showItem keeps its item in place while content slotted after the items is still rendering", async () => {
    const [opened, settled] = await placed(`
      const slotted = Object.assign(document.createElement("div"), { slot: "after" });
      thread.append(slotted);
      thread.items = [...history, said("user", "ask", "And now?")];
      read(thread.showItem(12), 12);
      queueMicrotask(() => (slotted.style.blockSize = "30rem"));
      await frames();
      await frames();
      read(true, 12);`);
    assert.ok(opened.start > 0 && opened.top === opened.end, "held short of the top by the end");
    near(settled.start, 0, "at the top once there is room below it");
    assert.ok(settled.top < settled.end, "and not taken to the end");
  });

  test("showItem's index is the item's place in items, whatever verbose hides; an item that isn't there or isn't shown answers false and moves nothing", async () => {
    const places = await placed(`
      const hidden = ${JSON.stringify([reasoning, call, output])};
      thread.items = [...history.slice(0, 2), ...hidden, null, ...history.slice(2)];
      read(thread.showItem(8), 4);
      for (const index of [2, 3, 4, 5, -1, 16, 1.5, NaN, "8", undefined]) read(thread.showItem(index), 4);
      thread.verbose = true;
      read(thread.showItem(3), 3);`);
    const [opened, ...rest] = places;
    const verbose = rest.pop()!;
    assert.equal(opened.answer, true);
    near(opened.start, 0, "the ninth of items, the fifth shown");
    for (const [index, { answer, top }] of rest.entries()) {
      assert.deepEqual([answer, top], [false, opened.top], `refused ${index}`);
    }
    assert.equal(verbose.answer, true);
    near(verbose.start, 0, "a call, once verbose shows it");
  });

  test("showItem answers false for a thread not held to a height, scrolling nothing, and for one with no items or outside the document; a held thread whose items fit answers true", async () => {
    const [unheld] = await placed(`thread.items = history; read(thread.showItem(6), 6);`, "");
    assert.deepEqual([unheld.answer, unheld.top, unheld.page], [false, 0, 0]);
    const [empty, detached, fits] = await placed(`
      thread.items = [];
      read(thread.showItem(0), 0);
      const apart = document.createElement("sl-chat-thread");
      apart.items = history;
      read(apart.showItem(0), 0);
      thread.items = history.slice(0, 1);
      read(thread.showItem(0), 0);`);
    assert.deepEqual([empty.answer, detached.answer, fits.answer], [false, false, true]);
    assert.equal(fits.end, 0, "nothing to scroll");
  });

  test("the thread sends no event as its items and verbose change", async () => {
    const sent: string[] = await page.evaluate(`(async () => {
      const thread = document.querySelector("main").appendChild(
        document.createElement("sl-chat-thread"));
      const sent = [];
      const original = thread.dispatchEvent.bind(thread);
      thread.dispatchEvent = (event) => (sent.push(event.type), original(event));
      for (const fields of [
        { items: ${JSON.stringify(tools)} },
        { verbose: true },
        { items: [] },
        { verbose: false, items: ${JSON.stringify([user("again")])} },
      ]) {
        Object.assign(thread, fields);
        await thread.updateComplete;
      }
      return sent;
    })()`);
    assert.deepEqual(sent, []);
  });

  const said = (id: string, text: string) => ({ ...user(text), id });
  const edit = { name: "edit", label: "Edit", accessibleName: "Edit this message" };
  const fork = { name: "fork", label: "Fork", accessibleName: "Fork from this message" };
  const glyphs = [
    { ...edit, icon: pencil },
    { ...fork, icon: forked },
  ];
  const offered = [
    said("m1", "Which stages ran?"),
    assistant("m2", "Two stages ran."),
    said("m3", "How long?"),
    assistant("m4", "**classify** took", "in_progress"),
  ];
  const token =
    "eyJydW4iOiJydW4tMDFKOVg0UjdRMk04WkszVDVWNlciLCJzdGFnZXMiOlsiY2xhc3NpZnkiXX0".repeat(4);
  const long = [
    said("u1", `Check ${token}`),
    assistant("a1", `${token}\n\nIt decodes.`, "in_progress"),
  ];

  interface Offered {
    id: string;
    buttons: {
      text: string;
      label: string | null;
      glyph: boolean;
      disabled: boolean;
      tabindex: string | null;
      interestfor: string | null;
    }[];
  }

  const offer = (
    items: unknown[],
    actions: Record<string, unknown>,
    width = "",
  ): Promise<Offered[]> =>
    page.evaluate(`(async () => {
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        items: ${JSON.stringify(items)},
        actions: new Map(Object.entries(${JSON.stringify(actions)})),
      });
      thread.style.inlineSize = ${JSON.stringify(width)};
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      return [...thread.shadowRoot.querySelectorAll("article")].map((article, index) => ({
        id: thread.items[index].id ?? "",
        buttons: [...article.querySelectorAll("header button")].map((button) => ({
          text: button.textContent.trim(),
          label: button.getAttribute("aria-label"),
          glyph: button.classList.contains("glyph-button"),
          disabled: button.disabled,
          tabindex: button.getAttribute("tabindex"),
          interestfor: button.getAttribute("interestfor"),
        })),
      }));
    })()`);

  const named = async (): Promise<string[]> => {
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    return nodes
      .filter((node) => !node.ignored && node.role?.value === "button")
      .map((node) => node.name?.value ?? "");
  };

  test("item actions as words: quiet text buttons at the end of a message's header row, each named by its accessible name, which begins with its label", async () => {
    const shown = await offer(offered, {
      m1: [edit, fork],
      m2: [fork],
      m3: [{ ...edit, disabled: true }, fork],
    });
    const button = (text: string, label: string, disabled = false) => ({
      text,
      label,
      glyph: false,
      disabled,
      tabindex: null,
      interestfor: null,
    });
    assert.deepEqual(shown, [
      {
        id: "m1",
        buttons: [button("Edit", "Edit this message"), button("Fork", "Fork from this message")],
      },
      { id: "m2", buttons: [button("Fork", "Fork from this message")] },
      {
        id: "m3",
        buttons: [
          button("Edit", "Edit this message", true),
          button("Fork", "Fork from this message"),
        ],
      },
      { id: "m4", buttons: [] },
    ]);
    assert.deepEqual(await named(), [
      "Edit this message",
      "Fork from this message",
      "Fork from this message",
      "Edit this message",
      "Fork from this message",
    ]);
    const layout: { last: boolean[]; quiet: boolean[]; after: boolean[] } =
      await page.evaluate(`(() => {
      const root = document.querySelector("sl-chat-thread").shadowRoot;
      const headers = [...root.querySelectorAll("article > header")].filter((h) => h.querySelector("button"));
      return {
        last: headers.map((header) => header.lastElementChild.classList.contains("actions")),
        quiet: [...root.querySelectorAll("header button")].map((button) => {
          const own = getComputedStyle(button);
          const header = getComputedStyle(button.closest("header"));
          return own.fontSize === header.fontSize &&
            (button.disabled || own.color === header.color);
        }),
        after: headers.map((header) => {
          const role = header.querySelector(".role").getBoundingClientRect();
          return header.querySelector(".actions").getBoundingClientRect().left >= role.right;
        }),
      };
    })()`);
    assert.deepEqual(layout.last, [true, true, true], "the actions end the header row");
    assert.ok(layout.quiet.every(Boolean), "each text button is in the header's quiet small type");
    assert.deepEqual(layout.after, [true, true, true], "the actions follow the role");
  });

  test("item actions as glyphs: glyph buttons showing the icon alone, with no hint, each named by its accessible name", async () => {
    const shown = await offer(offered, {
      m1: glyphs,
      m3: [{ ...glyphs[0], disabled: true }, glyphs[1]],
    });
    assert.deepEqual(
      shown.map(({ buttons }) =>
        buttons.map(({ text, label, glyph, disabled, interestfor }) => [
          text,
          label,
          glyph,
          disabled,
          interestfor,
        ]),
      ),
      [
        [
          ["", "Edit this message", true, false, null],
          ["", "Fork from this message", true, false, null],
        ],
        [],
        [
          ["", "Edit this message", true, true, null],
          ["", "Fork from this message", true, false, null],
        ],
        [],
      ],
    );
    for (const [index, markup] of [pencil, forked].entries()) {
      const glyph = await glyphButton(
        page,
        `document.querySelector("sl-chat-thread").shadowRoot.querySelectorAll("header button")[${index}]`,
        markup,
      );
      assert.deepEqual(
        [glyph.classed, glyph.glyphs, glyph.matches, glyph.hidden, glyph.drawn, glyph.interestfor],
        [true, 1, true, "true", true, null],
        `glyph ${index}`,
      );
      assert.equal(glyph.surface, glyph.native, `glyph ${index} keeps the native button's surface`);
    }
    assert.deepEqual(await named(), [
      "Edit this message",
      "Fork from this message",
      "Edit this message",
      "Fork from this message",
    ]);
  });

  test("a press sends a bubbling, composed action with the item's id and the action's name; a disabled action sends nothing", async () => {
    const sent: { detail: unknown; bubbles: boolean; composed: boolean }[] =
      await page.evaluate(`(async () => {
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        items: ${JSON.stringify(offered)},
        actions: new Map([
          ["m1", ${JSON.stringify([edit, fork])}],
          ["m2", ${JSON.stringify(glyphs.slice(1))}],
          ["m3", ${JSON.stringify([
            { ...edit, disabled: true },
            { ...glyphs[1], disabled: true },
          ])}],
        ]),
      });
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const sent = [];
      document.addEventListener("action", (event) => sent.push({
        detail: event.detail, bubbles: event.bubbles, composed: event.composed,
      }));
      for (const button of thread.shadowRoot.querySelectorAll("header button")) {
        button.click();
        button.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
      }
      return sent;
    })()`);
    const press = (id: string, name: string) => ({
      detail: { id, name },
      bubbles: true,
      composed: true,
    });
    assert.deepEqual(sent, [
      press("m1", "edit"),
      press("m1", "edit"),
      press("m1", "fork"),
      press("m1", "fork"),
      press("m2", "fork"),
      press("m2", "fork"),
    ]);
  });

  test("an item with no entry in the map, or no id, shows no actions, and renders as with no map; a malformed action is skipped", async () => {
    const markup = (actions: string): Promise<string[]> =>
      page.evaluate(`(async () => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), {
          items: ${JSON.stringify([...offered, user("No id.")])},
          ${actions}
        });
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        return [...thread.shadowRoot.querySelectorAll("li")].map((li) =>
          li.innerHTML.replace(/<!--[^>]*-->/g, ""));
      })()`);
    const bare = await markup("");
    const mapped = await markup(`actions: new Map([["m2", ${JSON.stringify([fork])}]]),`);
    assert.notEqual(mapped[1], bare[1], "the mapped item shows its action");
    assert.deepEqual(
      [mapped[0], mapped[2], mapped[3], mapped[4]],
      [bare[0], bare[2], bare[3], bare[4]],
      "the others are unchanged",
    );
    assert.deepEqual(
      await markup("actions: new Map([['m1', []]]),"),
      bare,
      "an empty list is none",
    );
    assert.deepEqual(await markup("actions: { m1: [] },"), bare, "a map that isn't a Map is none");
    const malformed = await offer(offered, {
      m1: [
        { name: "", label: "Edit", accessibleName: "Edit this message" },
        { name: "edit", label: " ", accessibleName: "Edit this message" },
        { name: "edit", label: "Edit", accessibleName: "" },
        { ...fork, icon: 7 },
        null,
        fork,
      ],
    });
    assert.deepEqual(
      malformed[0].buttons.map(({ text }) => text),
      ["Fork"],
      "only the well-formed action shows",
    );
  });

  test("the header row holds its actions on its line where they fit; at 390px, beside a long unbroken first line, they wrap as a group after the role and status and nothing overflows", async () => {
    const measure = (
      width: string,
      actions: unknown[],
    ): Promise<{
      scrolls: boolean;
      outside: string[];
      rows: number[];
      together: boolean[];
      after: boolean[];
    }> =>
      page.evaluate(`(async () => {
        const thread = Object.assign(document.createElement("sl-chat-thread"), {
          items: ${JSON.stringify(long)},
          actions: new Map(["u1", "a1"].map((id) => [id, ${JSON.stringify(actions)}])),
        });
        thread.style.inlineSize = "${width}";
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        await document.fonts.ready;
        const root = thread.shadowRoot;
        const frame = root.querySelector(".frame");
        const box = thread.getBoundingClientRect();
        const headers = [...root.querySelectorAll("article > header")];
        const rowsOf = (header) => {
          let rows = 1;
          let bottom = -Infinity;
          for (const child of header.children) {
            const rect = child.getBoundingClientRect();
            if (rect.top >= bottom - 0.5 && bottom !== -Infinity) rows++;
            bottom = Math.max(bottom, rect.bottom);
          }
          return rows;
        };
        return {
          scrolls: frame.scrollWidth > frame.clientWidth,
          outside: [...root.querySelectorAll("header, header *, .content")]
            .filter((part) => {
              const rect = part.getBoundingClientRect();
              return rect.left < box.left - 0.5 || rect.right > box.right + 0.5;
            })
            .map((part) => part.localName + "." + part.className),
          rows: headers.map(rowsOf),
          together: headers.map((header) => {
            const tops = [...header.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().top));
            return new Set(tops).size === 1;
          }),
          after: headers.map((header) => {
            const actions = header.querySelector(".actions").getBoundingClientRect();
            return [...header.children].filter((child) => !child.matches(".actions")).every((child) => {
              const rect = child.getBoundingClientRect();
              return actions.top >= rect.bottom - 0.5 || actions.left >= rect.right - 0.5;
            });
          }),
        };
      })()`);
    for (const [form, actions] of [
      ["words", [edit, fork]],
      ["glyphs", glyphs],
    ] as const) {
      const wide = await measure("80rem", [...actions]);
      assert.equal(wide.scrolls, false, `${form} at 80rem: scrolls sideways`);
      assert.deepEqual(wide.outside, [], `${form} at 80rem: outside the thread`);
      assert.deepEqual(wide.rows, [1, 1], `${form} at 80rem: one row each`);
      const narrow = await measure("390px", [...actions]);
      assert.equal(narrow.scrolls, false, `${form} at 390px: scrolls sideways`);
      assert.deepEqual(narrow.outside, [], `${form} at 390px: outside the thread`);
      assert.deepEqual(
        narrow.together,
        [true, true],
        `${form} at 390px: the actions kept together`,
      );
      assert.deepEqual(narrow.after, [true, true], `${form} at 390px: after the role and status`);
      const tight = await measure("12rem", [...actions]);
      assert.equal(tight.scrolls, false, `${form} at 12rem: scrolls sideways`);
      assert.deepEqual(tight.outside, [], `${form} at 12rem: outside the thread`);
      assert.deepEqual(tight.after, [true, true], `${form} at 12rem: after the role and status`);
      assert.ok(tight.rows[1] > 1, `${form} at 12rem: the reply's actions wrap to their own line`);
    }
  });

  interface Header {
    parts: string[];
    texts: string[];
    markup: string;
    separators: string[];
    elements: number;
  }

  const headers = (labels: unknown, status = "completed"): Promise<Header[]> =>
    page.evaluate(`(async () => {
      const items = ${JSON.stringify([said("m1", "Make a page."), assistant("m2", "Made.", status)])};
      const labels = ${JSON.stringify(labels) ?? "undefined"};
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        items: labels === undefined ? items : items.map((item) => ({ ...item, labels })),
        actions: new Map([["m1", ${JSON.stringify([fork])}]]),
      });
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      return [...thread.shadowRoot.querySelectorAll("article > header")].map((header) => {
        const labels = [...header.querySelectorAll(".label")];
        return {
          parts: [...header.children].map((part) => part.classList[0]),
          texts: labels.map((label) => label.textContent),
          markup: header.innerHTML.replace(/<!--[^>]*-->/g, ""),
          separators: labels.map((label) => getComputedStyle(label, "::before").content),
          elements: labels.reduce((count, label) => count + label.childElementCount, 0),
        };
      });
    })()`);

  test("a message's labels show in order as plain text, after its role and before its status and actions", async () => {
    const texts = ["/artifact-page", "<b>bold</b> & <img src=x>"];
    const [sent, reply] = await headers(texts, "in_progress");
    assert.deepEqual(sent.parts, ["role", "label", "label", "actions"]);
    assert.deepEqual(reply.parts, ["role", "label", "label", "status"]);
    for (const { texts: shown, elements, separators } of [sent, reply]) {
      assert.deepEqual(shown, texts);
      assert.equal(elements, 0, "a label's markup makes no element");
      assert.deepEqual(separators, Array(2).fill('"·\u00a0" / ""'), "the dot isn't read");
    }
  });

  test("a message with no labels renders as before, and a label that isn't non-empty text is skipped", async () => {
    const bare = await headers(undefined);
    assert.deepEqual(
      bare.map(({ parts }) => parts),
      [["role", "actions"], ["role"]],
    );
    assert.equal(bare[1].markup, '<span class="role">Assistant</span>');
    for (const none of [[], null, "/artifact-page", { 0: "/review", length: 1 }, ["", "  ", 7]]) {
      assert.deepEqual(await headers(none), bare, JSON.stringify(none));
    }
    const [mixed] = await headers([
      "",
      null,
      7,
      ["/nested"],
      { name: "/review" },
      "/artifact-page",
    ]);
    assert.deepEqual(mixed.texts, ["/artifact-page"]);
  });

  test("labels set on a shown message update it in place", async () => {
    const shown: { same: boolean; texts: string[][] } = await page.evaluate(`(async () => {
      const thread = document.createElement("sl-chat-thread");
      const item = ${JSON.stringify(said("m1", "Make a page."))};
      document.querySelector("main").replaceChildren(thread);
      const texts = [];
      const articles = new Set();
      for (const labels of [["/review"], ["/review", "/artifact-page"], undefined]) {
        thread.items = [{ ...item, labels }];
        await thread.updateComplete;
        articles.add(thread.shadowRoot.querySelector("article"));
        texts.push([...thread.shadowRoot.querySelectorAll(".label")].map((el) => el.textContent));
      }
      return { same: articles.size === 1, texts };
    })()`);
    assert.deepEqual(shown, {
      same: true,
      texts: [["/review"], ["/review", "/artifact-page"], []],
    });
  });

  test("a 129-character label shows whole beside item actions at 390px and 1280px: the role on one line, the actions in view, and nothing scrolls sideways", async () => {
    const label = `${"shared-team-commands-for-release".padEnd(64, "x")}:${"y".repeat(64)}`;
    assert.equal(label.length, 129);
    for (const width of ["390px", "1280px"]) {
      const measured: {
        sideways: number;
        outside: string[];
        cut: boolean;
        roleRows: number[];
        covered: string[];
        short: boolean;
        aligned: boolean;
      } = await page.evaluate(`(async () => {
        const said = ${JSON.stringify([said("m1", "Run it."), said("m2", "Make a page.")])};
        const labels = [${JSON.stringify([label])}, ["/artifact-page"]];
        const thread = Object.assign(document.createElement("sl-chat-thread"), {
          items: said.map((item, index) => ({ ...item, labels: labels[index] })),
          actions: new Map(said.map(({ id }) => [id, ${JSON.stringify(glyphs)}])),
        });
        thread.style.inlineSize = "${width}";
        document.querySelector("main").replaceChildren(thread);
        await thread.updateComplete;
        await document.fonts.ready;
        const root = thread.shadowRoot;
        const frame = root.querySelector(".frame");
        const box = thread.getBoundingClientRect();
        const rows = (element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
        };
        const rect = (element) => element.getBoundingClientRect();
        const [first, second] = root.querySelectorAll("article > header");
        const long = first.querySelector(".label");
        const overlaps = (a, b) =>
          a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        const parts = [...first.querySelectorAll(".role, .label, button")];
        return {
          sideways: frame.scrollWidth - frame.clientWidth,
          outside: [...root.querySelectorAll("article, header, header *")]
            .filter((part) => rect(part).left < box.left - 0.5 || rect(part).right > box.right + 0.5)
            .map((part) => part.localName + "." + part.className),
          cut: long.scrollWidth > long.clientWidth || getComputedStyle(long).overflow !== "visible",
          roleRows: [first, second].map((header) => rows(header.querySelector(".role"))),
          covered: parts
            .filter((part) => parts.some((other) => other !== part && overlaps(rect(part), rect(other))))
            .map((part) => part.className),
          aligned: [first.querySelector(".role"), long].every((part) =>
            Math.abs(rect(part).left - rect(first.nextElementSibling).left) < 0.5),
          short: Math.abs(rect(second.querySelector(".label")).top - rect(second.querySelector(".role")).top) < 2,
        };
      })()`);
      assert.deepEqual(
        measured,
        {
          sideways: 0,
          outside: [],
          cut: false,
          roleRows: [1, 1],
          covered: [],
          short: true,
          aligned: true,
        },
        width,
      );
    }
  });

  test("the thread holds no state of the app's: setting actions sends nothing, and the buttons are native ones in the Tab order", async () => {
    const shown = await offer(offered, { m1: [edit, ...glyphs.slice(1)] });
    assert.deepEqual(
      shown[0].buttons.map(({ tabindex, disabled }) => [tabindex, disabled]),
      [
        [null, false],
        [null, false],
      ],
    );
    const sent: string[] = await page.evaluate(`(async () => {
      const thread = document.querySelector("sl-chat-thread");
      const sent = [];
      const original = thread.dispatchEvent.bind(thread);
      thread.dispatchEvent = (event) => (sent.push(event.type), original(event));
      thread.actions = new Map([["m2", ${JSON.stringify([fork])}]]);
      await thread.updateComplete;
      thread.actions = new Map();
      await thread.updateComplete;
      return sent;
    })()`);
    assert.deepEqual(sent, []);
  });

  interface Picture {
    item: string;
    alt: string;
    loaded: boolean;
    natural: [number, number];
    width: number;
    height: number;
    within: boolean;
    caption: string;
    captionTop: number;
  }

  interface Pictures {
    sideways: number;
    rem: number;
    images: Picture[];
  }

  const pictures = (fields: string): Promise<Pictures> =>
    page.evaluate(`window.pictures(${fields})`);

  const TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

  test("an input_image part shows as an image for each of PNG, JPEG, GIF, and WebP data URLs, in a message named Image and in a function output named for its call", async () => {
    const shown = await pictures(`{
      verbose: true,
      items: [
        { type: "message", id: "u1", role: "user", content: [
          { type: "input_text", text: "These four" },
          ...${JSON.stringify(TYPES)}.map((type) => ({ type: "input_image", image_url: window.imageURL(type) })),
        ] },
        ${JSON.stringify(call)},
        { type: "function_call_output", id: "o1", call_id: "call_1", output: [
          { type: "input_text", text: "a chart" },
          ...${JSON.stringify(TYPES)}.map((type) => ({ type: "input_image", image_url: window.imageURL(type), detail: "low" })),
        ] },
      ],
    }`);
    assert.deepEqual(
      shown.images.map(({ item, alt, loaded }) => [item, alt, loaded]),
      [
        ...TYPES.map(() => ["user", "Image", true]),
        ...TYPES.map(() => ["verbose", "Image from get_weather", true]),
      ],
    );
    const text: { message: string | null; output: string | null } = await page.evaluate(`(() => {
      const root = document.querySelector("sl-chat-thread").shadowRoot;
      const [message, output] = root.querySelectorAll(".content");
      return {
        message: message.firstElementChild.textContent.trim(),
        output: root.querySelectorAll("details")[1].querySelector("pre")?.textContent ?? null,
      };
    })()`);
    assert.deepEqual(text, { message: "These four", output: "a chart" });
  });

  test("an output's text parts and images keep their order: each run of text parts joins into one block, between the images", async () => {
    const order: string[] = await page.evaluate(`(async () => {
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        verbose: true,
        items: [${JSON.stringify(call)}, { type: "function_call_output", call_id: "call_1", output: [
          { type: "input_text", text: "one" },
          { type: "input_text", text: "two" },
          { type: "input_image", image_url: window.imageURL("image/png") },
          { type: "input_text", text: " " },
          { type: "input_image", image_url: window.imageURL("image/png") },
          { type: "input_text", text: "three" },
        ] }],
      });
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const output = thread.shadowRoot.querySelectorAll("details")[1].querySelector(".content");
      return [...output.children].map((child) =>
        child.localName === "pre" ? child.textContent : child.localName);
    })()`);
    assert.deepEqual(order, ["one\ntwo", "figure", "figure", "three"]);
  });

  test("an image part that isn't a base64 data URL of the four types is skipped, with no error: an http URL, an SVG, a text data URL, and others", async () => {
    const skipped = [
      "https://example.com/a.png",
      "http://example.com/a.png",
      "data:image/svg+xml;base64,PHN2Zy8+",
      "data:text/plain;base64,aGVsbG8=",
      "data:image/bmp;base64,Qk0=",
      "data:image/png,rawbytes",
      "data:image/png;base64,",
      "data:image/png;base64,a b",
      " data:image/png;base64,iVBORw0KGgo=",
      "javascript:alert(1)",
    ];
    const shown: { errors: string[]; images: number; empty: string | null; texts: string[] } =
      await page.evaluate(`(async () => {
      const errors = [];
      const onError = (event) => errors.push(String(event.message));
      window.addEventListener("error", onError);
      const parts = [...${JSON.stringify(skipped)}.map((url) => ({ type: "input_image", image_url: url })),
        { type: "input_image" }, { type: "input_image", image_url: 7 }, null];
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        verbose: true,
        items: [
          { type: "message", role: "user", content: [{ type: "input_text", text: "kept" }, ...parts] },
          ${JSON.stringify(call)},
          { type: "function_call_output", call_id: "call_1", output: parts },
        ],
      });
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      window.removeEventListener("error", onError);
      const root = thread.shadowRoot;
      return {
        errors,
        images: root.querySelectorAll("img, figure").length,
        empty: root.querySelector(".empty")?.textContent ?? null,
        texts: [...root.querySelectorAll(".markdown")].map((el) => el.textContent.trim()),
      };
    })()`);
    assert.deepEqual(shown, { errors: [], images: 0, empty: "No output.", texts: ["kept"] });
  });

  test("a 4000×300 and a 300×4000 image stay within the thread's width and 24rem tall, their aspect kept, in a user's and an assistant's message and in an output, at 40rem and at 390px", async () => {
    for (const inlineSize of ["40rem", "390px"]) {
      const shown = await pictures(`{
        inlineSize: "${inlineSize}",
        verbose: true,
        items: [
          { type: "message", id: "u1", role: "user", content: [
            { type: "input_image", image_url: window.imageURL("image/png", 4000, 300) },
            { type: "input_image", image_url: window.imageURL("image/png", 300, 4000) },
          ] },
          { type: "message", id: "a1", role: "assistant", content: [
            { type: "input_image", image_url: window.imageURL("image/jpeg", 4000, 300) },
            { type: "input_image", image_url: window.imageURL("image/jpeg", 300, 4000) },
          ] },
          ${JSON.stringify(call)},
          { type: "function_call_output", call_id: "call_1", output: [
            { type: "input_image", image_url: window.imageURL("image/webp", 4000, 300) },
            { type: "input_image", image_url: window.imageURL("image/webp", 300, 4000) },
          ] },
        ],
      }`);
      assert.equal(shown.images.length, 6, `${inlineSize}: six images`);
      assert.ok(
        shown.sideways <= 0,
        `${inlineSize}: the frame scrolls sideways by ${shown.sideways}`,
      );
      for (const [index, { natural, width, height, within }] of shown.images.entries()) {
        const where = `${inlineSize}, image ${index} of ${natural.join("×")}`;
        assert.ok(within, `${where}: outside the thread`);
        assert.ok(width > 0 && height > 0, `${where}: drawn ${width}×${height}`);
        assert.ok(height <= 24 * shown.rem + 0.5, `${where}: ${height}px tall, over 24rem`);
        const ratio = width / height / (natural[0] / natural[1]);
        assert.ok(
          Math.abs(ratio - 1) < 0.02,
          `${where}: drawn ${width}×${height}, its aspect lost`,
        );
      }
      const [wide, tall] = shown.images.slice(2, 4);
      assert.ok(tall.height > 24 * shown.rem - 0.5, `${inlineSize}: the tall image fills 24rem`);
      assert.ok(wide.width > tall.width, `${inlineSize}: the wide image takes the width`);
    }
  });

  test("captions maps an item's id to a caption under each of its images, in a message and in a function output; a blank one shows none", async () => {
    const caption = "Not sent: text-only-model cannot receive images";
    const shown = await pictures(`{
      verbose: true,
      captions: new Map([["u1", ${JSON.stringify(caption)}], ["o1", ${JSON.stringify(caption)}], ["a1", " "]]),
      items: [
        { type: "message", id: "u1", role: "user", content: [
          { type: "input_text", text: "Look" },
          { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
          { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
        ] },
        { type: "message", id: "a1", role: "assistant", content: [
          { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
        ] },
        ${JSON.stringify(call)},
        { type: "function_call_output", id: "o1", call_id: "call_1", output: [
          { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
        ] },
        { type: "message", role: "user", content: [
          { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
        ] },
      ],
    }`);
    assert.deepEqual(
      shown.images.map(({ item, caption }) => [item, caption]),
      [
        ["user", caption],
        ["user", caption],
        ["assistant", ""],
        ["verbose", caption],
        ["user", ""],
      ],
    );
    for (const { item, caption: text, captionTop } of shown.images) {
      if (text)
        assert.ok(captionTop >= 0, `${item}: the caption sits under its image: ${captionTop}`);
    }
  });

  test("a one-line caption arriving moves nothing: each image reserves its line", async () => {
    const moved: { before: number[]; after: number[]; heights: number[] } =
      await page.evaluate(`(async () => {
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        items: [
          { type: "message", id: "u1", role: "user", content: [
            { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
          ] },
          { type: "message", id: "a1", role: "assistant", content: [{ type: "output_text", text: "Seen." }] },
        ],
      });
      thread.style.inlineSize = "390px";
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const root = thread.shadowRoot;
      await root.querySelector("img").decode();
      const measure = () => [
        thread.getBoundingClientRect().height,
        root.querySelector("img").getBoundingClientRect().top,
        root.querySelector(".assistant").getBoundingClientRect().top,
      ];
      const before = measure();
      const empty = root.querySelector("figcaption").getBoundingClientRect().height;
      thread.captions = new Map([["u1", "Not sent"]]);
      await thread.updateComplete;
      return { before, after: measure(), heights: [empty, root.querySelector("figcaption").getBoundingClientRect().height] };
    })()`);
    assert.deepEqual(moved.after, moved.before);
    assert.ok(moved.heights[0] > 0, "the empty caption's line is reserved");
    assert.equal(moved.heights[1], moved.heights[0]);
  });

  interface Places {
    thread: number;
    players: { left: number; top: number; width: number; height: number }[];
  }

  interface Clips {
    sideways: number;
    unloaded: boolean;
    before: Places;
    after: Places;
    clips: {
      item: string;
      name: string;
      controls: boolean;
      type: string;
      duration: number;
      still: boolean;
      within: boolean;
      caption: string;
      captionTop: number;
    }[];
  }

  const clips = (fields: string): Promise<Clips> => page.evaluate(`window.clips(${fields})`);
  const MP3 = `{ type: "go-ai:input_audio", data: window.media.mp3Base64, format: "mp3" }`;

  test("a go-ai:input_audio part shows as the native player for a WAV and an MP3 clip, in a message named Clip and in a function output named for its call, and none plays by itself", async () => {
    const shown = await clips(`{
      verbose: true,
      items: [
        { type: "message", id: "u1", role: "user", content: [
          { type: "input_text", text: "These two" }, window.clip(), ${MP3},
        ] },
        ${JSON.stringify(call)},
        { type: "function_call_output", id: "o1", call_id: "call_1", output: [
          { type: "input_text", text: "a tone" }, window.clip(), ${MP3},
        ] },
        { type: "function_call_output", id: "o2", call_id: "call_unknown", output: [window.clip()] },
      ],
    }`);
    const wav = "data:audio/wav;base64";
    const mp3 = "data:audio/mpeg;base64";
    assert.deepEqual(
      shown.clips.map(({ item, name, type }) => [item, name, type]),
      [
        ["user", "Clip", wav],
        ["user", "Clip", mp3],
        ["verbose", "Clip from get_weather", wav],
        ["verbose", "Clip from get_weather", mp3],
        ["verbose", "Clip", wav],
      ],
    );
    for (const [index, { controls, duration, still, type }] of shown.clips.entries()) {
      assert.ok(controls, `clip ${index}: its controls show`);
      assert.ok(still, `clip ${index}: it doesn't play by itself`);
      assert.ok(
        type === wav ? duration === 0.25 : duration > 0.1 && duration < 0.3,
        `clip ${index}: it loads, ${duration}s long`,
      );
    }
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    assert.deepEqual(
      nodes
        .filter(({ ignored, role }) => !ignored && role?.value === "Audio")
        .map(({ name }) => name?.value),
      shown.clips.map(({ name }) => name),
      "each player's name in the accessibility tree",
    );
  });

  test("an output's text parts, images, and clips keep their order", async () => {
    const order: string[] = await page.evaluate(`(async () => {
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        verbose: true,
        items: [{ type: "function_call_output", call_id: "call_1", output: [
          { type: "input_text", text: "one" },
          { type: "input_text", text: "two" },
          window.clip(),
          { type: "input_text", text: " " },
          { type: "input_image", image_url: window.imageURL("image/png") },
          { type: "input_text", text: "three" },
        ] }],
      });
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      return [...thread.shadowRoot.querySelector("details .content").children].map((child) =>
        child.localName === "pre" ? child.textContent : child.querySelector("audio, img").localName);
    })()`);
    assert.deepEqual(order, ["one\ntwo", "audio", "img", "three"]);
  });

  test("a clip whose format is neither wav nor mp3, or whose data isn't non-empty base64, is skipped, with no error", async () => {
    const shown: { errors: string[]; media: number; empty: string | null; texts: string[] } =
      await page.evaluate(`(async () => {
      const errors = [];
      const onError = (event) => errors.push(String(event.message));
      window.addEventListener("error", onError);
      const { type, data } = window.clip();
      const parts = [
        ...["ogg", "WAV", "", "constructor", 7, null, undefined].map((format) => ({ type, data, format })),
        ...["", " ", "a b=", "UklGR", "=", "====", "UklG=AAA", "UklG\\nUklG", "data:audio/wav;base64,UklG", 7, null, undefined, ["UklG"]]
          .map((data) => ({ type, data, format: "wav" })),
        { type },
        { type: "input_audio", data, format: "wav" },
      ];
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        verbose: true,
        items: [
          { type: "message", role: "user", content: [{ type: "input_text", text: "kept" }, ...parts] },
          { type: "function_call_output", call_id: "call_1", output: parts },
        ],
      });
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      window.removeEventListener("error", onError);
      const root = thread.shadowRoot;
      return {
        errors,
        media: root.querySelectorAll("audio, figure").length,
        empty: root.querySelector(".empty")?.textContent ?? null,
        texts: [...root.querySelectorAll(".markdown")].map((el) => el.textContent.trim()),
      };
    })()`);
    assert.deepEqual(shown, { errors: [], media: 0, empty: "No output.", texts: ["kept"] });
  });

  test("a clip stays within the thread, a user's bubble, a reply, and an output, at 390px and 1280px, nothing scrolling sideways, and nothing shifts as it loads", async () => {
    for (const inlineSize of ["390px", "1280px"]) {
      const shown = await clips(`{
        inlineSize: "${inlineSize}",
        verbose: true,
        items: [
          { type: "message", id: "u1", role: "user", content: [window.clip()] },
          { type: "message", id: "a1", role: "assistant", content: [window.clip()] },
          { type: "function_call_output", id: "o1", call_id: "call_1", output: [window.clip()] },
        ],
      }`);
      assert.equal(shown.clips.length, 3, `${inlineSize}: three clips`);
      assert.ok(shown.sideways <= 0, `${inlineSize}: scrolls sideways by ${shown.sideways}`);
      for (const { item, within } of shown.clips)
        assert.ok(within, `${inlineSize}, ${item}: the player is outside its content`);
      assert.ok(shown.unloaded, `${inlineSize}: first measured before any metadata loads`);
      assert.ok(
        shown.before.players.every(({ width, height }) => width > 0 && height > 0),
        `${inlineSize}: each player has its room before it loads`,
      );
      assert.deepEqual(shown.after, shown.before, `${inlineSize}: loading moves nothing`);
    }
  });

  test("clipCaptions captions each of an item's clips and captions each of its images, each kind its own, in a message and in a function output; a blank one shows none", async () => {
    const parts = `[
      { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
      window.clip(), ${MP3},
      { type: "input_image", image_url: window.imageURL("image/png", 40, 30) },
    ]`;
    const fields = (captions: string, clipCaptions: string) => `{
      verbose: true,
      ...(${captions} && { captions: ${captions} }),
      ...(${clipCaptions} && { clipCaptions: ${clipCaptions} }),
      items: [
        { type: "message", id: "u1", role: "user", content: ${parts} },
        { type: "message", id: "a1", role: "assistant", content: [window.clip()] },
        { type: "function_call_output", id: "o1", call_id: "call_1", output: ${parts} },
        { type: "message", role: "user", content: [window.clip()] },
      ],
    }`;
    const both = `new Map([["u1", "No images"], ["o1", "No images"], ["a1", "No images"]])`;
    const clipped = `new Map([["u1", "No audio"], ["o1", "No audio"], ["a1", " "]])`;
    const read = async (captions: string, clipCaptions: string) => {
      const shown = await clips(fields(captions, clipCaptions));
      const all: string[][] = await page.evaluate(`
        [...document.querySelector("sl-chat-thread").shadowRoot.querySelectorAll("li")].map((li) =>
          [...li.querySelectorAll("figure")].map((figure) =>
            figure.querySelector("audio, img").localName + ": " +
              figure.querySelector("figcaption").textContent.trim()))`);
      return { shown, all };
    };
    const { shown, all } = await read(both, clipped);
    const mixed = ["img: No images", "audio: No audio", "audio: No audio", "img: No images"];
    assert.deepEqual(all, [mixed, ["audio: "], mixed, ["audio: "]]);
    for (const { item, captionTop } of shown.clips)
      assert.ok(captionTop >= 0, `${item}: the caption sits under its clip: ${captionTop}`);
    const images = ["img: No images", "audio: ", "audio: ", "img: No images"];
    assert.deepEqual(
      (await read(both, "undefined")).all,
      [images, ["audio: "], images, ["audio: "]],
      "captions alone captions no clip",
    );
  });

  test("a one-line clip caption arriving moves nothing: each clip reserves its line", async () => {
    const moved: { before: number[]; after: number[]; heights: number[] } =
      await page.evaluate(`(async () => {
      const thread = Object.assign(document.createElement("sl-chat-thread"), {
        items: [
          { type: "message", id: "u1", role: "user", content: [window.clip()] },
          { type: "message", id: "a1", role: "assistant", content: [{ type: "output_text", text: "Heard." }] },
        ],
      });
      thread.style.inlineSize = "390px";
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const root = thread.shadowRoot;
      const height = (selector) => root.querySelector(selector).getBoundingClientRect().height;
      const top = (selector) => root.querySelector(selector).getBoundingClientRect().top;
      const measure = () => [thread.getBoundingClientRect().height, top("audio"), top(".assistant")];
      const before = measure();
      const empty = height("figcaption");
      thread.clipCaptions = new Map([["u1", "Not sent"]]);
      await thread.updateComplete;
      return { before, after: measure(), heights: [empty, height("figcaption")] };
    })()`);
    assert.deepEqual(moved.after, moved.before);
    assert.ok(moved.heights[0] > 0, "the empty caption's line is reserved");
    assert.equal(moved.heights[1], moved.heights[0]);
  });

  test("playing clips play on, never reloaded, as items are added, text streams, and captions are set, in a message, a streaming reply, and an output whose text arrives before its clip", async () => {
    await page.cdp("Runtime.evaluate", { expression: "0", userGesture: true });
    const { steps, loads }: { steps: { step: string; kept: boolean[] }[]; loads: string[] } =
      await page.evaluate(`(async () => {
      const part = () => window.clip(60);
      const items = (said, printed, ...more) => [
        { type: "message", id: "u1", role: "user", content: [{ type: "input_text", text: "Listen" }, part()] },
        { type: "function_call_output", id: "o1", call_id: "call_1", output: [{ type: "input_text", text: printed }, part()] },
        { type: "message", id: "a1", role: "assistant", status: "in_progress", content: [{ type: "output_text", text: said }, part()] },
        ...more,
      ];
      const thread = Object.assign(document.createElement("sl-chat-thread"), { verbose: true, items: items("", "") });
      document.querySelector("main").replaceChildren(thread);
      await thread.updateComplete;
      const read = () => [...thread.shadowRoot.querySelectorAll("audio")];
      const players = read();
      const loads = [];
      for (const player of players) {
        player.muted = true;
        await player.play();
        for (const type of ["emptied", "loadstart"])
          player.addEventListener(type, () => loads.push(type));
      }
      const steps = [];
      const step = async (step, fields) => {
        const times = players.map((player) => player.currentTime);
        Object.assign(thread, fields);
        await thread.updateComplete;
        await new Promise((resolve) => setTimeout(resolve, 50));
        const now = read();
        steps.push({ step, kept: players.map((player, index) =>
          now[index] === player && !player.paused && player.currentTime >= times[index]) });
      };
      await step("text streams into the reply", { items: items("It", "") });
      await step("text streams into the output", { items: items("It", "a tone") });
      const added = { type: "message", id: "u2", role: "user", content: [{ type: "input_text", text: "And?" }, part()] };
      await step("an item is added", { items: items("It's silent", "a tone", added) });
      await step("a clip caption is set", { clipCaptions: new Map([["u1", "Not sent"], ["o1", "Not sent"], ["a1", "Not sent"]]) });
      await step("an image caption is set", { captions: new Map([["u1", "Not sent"]]) });
      for (const player of players) player.pause();
      return { steps, loads };
    })()`);
    for (const { step, kept } of steps) assert.deepEqual(kept, [true, true, true], step);
    assert.equal(steps.length, 5);
    assert.deepEqual(loads, [], "no clip reloads");
  });

  test("an image or a clip changed in place shows its new content on the next render, or is skipped while it is invalid, in a message and in an output", async () => {
    const steps: { step: string; shown: string[][]; wanted: string[] }[] =
      await page.evaluate(`(async () => {
      const png = window.imageURL("image/png");
      const other = window.imageURL("image/png", 4, 4);
      const { data } = window.clip();
      const longer = window.clip(0.5).data;
      const picture = () => ({ type: "input_image", image_url: png });
      const parts = [[picture(), window.clip()], [picture(), window.clip()]];
      const items = [
        { type: "message", id: "u1", role: "user", content: parts[0] },
        { type: "function_call_output", id: "o1", call_id: "call_1", output: parts[1] },
      ];
      const thread = Object.assign(document.createElement("sl-chat-thread"), { verbose: true, items });
      document.querySelector("main").replaceChildren(thread);
      const wav = (data) => "data:audio/wav;base64," + data;
      const steps = [];
      const step = async (step, image, clip, wanted, render) => {
        for (const [first, second] of parts) {
          Object.assign(first, image);
          Object.assign(second, clip);
        }
        render();
        await thread.updateComplete;
        steps.push({
          step,
          wanted,
          shown: [...thread.shadowRoot.querySelectorAll(".content")].map((content) =>
            [...content.querySelectorAll("img, audio")].map((media) => media.getAttribute("src"))),
        });
      };
      const again = () => (thread.items = [...items]);
      const captioned = () => (thread.captions = new Map());
      await step("as given", {}, {}, [png, wav(data)], again);
      await step("other data", { image_url: other }, { data: longer }, [other, wav(longer)], again);
      await step("other data, the items untouched", { image_url: png }, { data }, [png, wav(data)], captioned);
      await step("invalid data", { image_url: png + "!" }, { data: data + "!" }, [], again);
      await step("valid again", { image_url: png }, { data }, [png, wav(data)], again);
      await step("another format", {}, { format: "mp3" }, [png, "data:audio/mpeg;base64," + data], again);
      await step("an unknown format", {}, { format: "ogg" }, [png], again);
      await step("an image's data, under a clip's type", {}, { data: other, format: undefined }, [png], again);
      await step("the same data, now an image", {}, { type: "input_image", image_url: other }, [png, other], again);
      return steps;
    })()`);
    assert.equal(steps.length, 9);
    for (const { step, shown, wanted } of steps) assert.deepEqual(shown, [wanted, wanted], step);
  });

  const render = `async (fields) => {
    const { inlineSize, blockSize, ...properties } = fields;
    const thread = Object.assign(document.createElement("sl-chat-thread"), properties);
    Object.assign(thread.style, { inlineSize, blockSize });
    document.querySelector("main").replaceChildren(thread);
    await thread.updateComplete;
    return thread;
  }`;
  const frames = `() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`;
  const settled = `async (root) => {
    const pending = () => [...root.querySelectorAll("img")].some((image) => !image.complete) ||
      [...root.querySelectorAll(".clip > audio")].some((player) => player.readyState === 0);
    while (pending()) await new Promise((resolve) => setTimeout(resolve, 5));
    await (${frames})();
  }`;
  const sources = `(thread) => [...thread.shadowRoot.querySelectorAll("li")].map((li) =>
    [...li.querySelectorAll("img, .clip > audio")].map((media) => media.getAttribute("src")))`;

  const mediaItems = (parts: object[]) => [
    { type: "message", id: "u1", role: "user", content: parts },
    { type: "function_call_output", id: "o1", call_id: "call_1", output: parts },
  ];
  const image = (image_url: unknown) => ({ type: "input_image", image_url });
  const clipAt = (audio_url: unknown, more = {}) => ({
    type: "go-ai:input_audio",
    format: "wav",
    audio_url,
    ...more,
  });

  test("an image and a clip show from a URL of the page's own origin, relative or absolute, resolved against the document's base", async () => {
    const { origin } = server;
    const read = (images: string[], players: string[], base?: string): Promise<string[][]> =>
      page.evaluate(`(async () => {
        const base = document.createElement("base");
        base.href = ${JSON.stringify(base ?? "/test/fixtures/components.html")};
        document.head.prepend(base);
        const thread = await (${render})(${JSON.stringify({
          verbose: true,
          items: mediaItems([...images.map(image), ...players.map((url) => clipAt(url))]),
        })});
        await (${settled})(thread.shadowRoot);
        base.remove();
        return (${sources})(thread);
      })()`);
    const at = (path: string) => [
      `/media/${path}`,
      `../../media/${path}`,
      `${origin}/media/${path}`,
      `//${new URL(origin).host}/media/${path}`,
    ];
    const charts = at("chart.png?rule");
    const clipped = at("clip.wav?rule");
    const loaded = [
      ...charts.map(() => `${origin}/media/chart.png?rule`),
      ...clipped.map(() => `${origin}/media/clip.wav?rule`),
    ];
    assert.deepEqual(await read(charts, clipped), [loaded, loaded]);
    const based = [`${origin}/media/chart.png`, `${origin}/media/clip.wav`];
    assert.deepEqual(await read(["chart.png"], ["clip.wav"], "/media/"), [based, based]);
    assert.deepEqual(
      await read(["/media/chart.png"], ["/media/clip.wav"], "https://example.com/"),
      [[], []],
      "relative to another origin's base",
    );
  });

  test("a URL of another origin, scheme, or port, one with credentials, and one that is no URL are skipped, as an image and as a clip, with no error and no request", async () => {
    const { origin } = server;
    const { hostname, port, host } = new URL(origin);
    const refused = [
      `https://${host}/media/chart.png`,
      `http://${hostname}:${Number(port) + 1}/media/chart.png`,
      `http://localhost:${port}/media/chart.png`,
      "//example.com/chart.png",
      "\\\\example.com\\chart.png",
      `blob:${origin}/0f8fad5b-d9cb-469f-a165-70867728950e`,
      "javascript:alert(1)",
      "java\nscript:alert(1)",
      "data:image/svg+xml;base64,PHN2Zy8+",
      "data:audio/ogg;base64,T2dnUw==",
      "file:///media/chart.png",
      `ftp://${host}/media/chart.png`,
      `http://reader:secret@${host}/media/chart.png`,
      `http://reader@${host}/media/chart.png`,
      "http://",
      "",
      " ",
      7,
      null,
      ["/media/chart.png"],
      { href: "/media/chart.png" },
    ];
    const asked = requests.length;
    const shown: { errors: string[]; figures: number; empty: string | null } =
      await page.evaluate(`(async () => {
      const errors = [];
      const onError = (event) => errors.push(String(event.message));
      window.addEventListener("error", onError);
      const thread = await (${render})(${JSON.stringify({
        verbose: true,
        items: mediaItems([
          ...refused.map(image),
          ...refused.map((url) => clipAt(url, { data: "UklGRg==" })),
          clipAt("/media/clip.wav", { format: "ogg" }),
          { type: "go-ai:input_audio", audio_url: "/media/clip.wav" },
        ]),
      })});
      await (${frames})();
      window.removeEventListener("error", onError);
      const root = thread.shadowRoot;
      return { errors, figures: root.querySelectorAll("figure, img, audio").length,
        empty: root.querySelector(".empty")?.textContent ?? null };
    })()`);
    assert.deepEqual(shown, { errors: [], figures: 0, empty: "No output." });
    assert.equal(requests.length, asked, "nothing is requested");
  });

  test("a clip plays its audio_url where it has data too", async () => {
    const shown: string[][] = await page.evaluate(`(async () => {
      const thread = await (${render})(${JSON.stringify({
        verbose: true,
        items: mediaItems([clipAt("/media/clip.wav", { data: "UklGRg==" })]),
      })});
      return (${sources})(thread);
    })()`);
    const url = `${server.origin}/media/clip.wav`;
    assert.deepEqual(shown, [[url], [url]]);
  });

  test("an image and a clip whose URL fails say so in their place, read as text, their captions kept and nothing below moved, and aren't asked for again until the URL changes", async () => {
    const items = (name: string) => [
      ...mediaItems([
        image(`/media/${name}.png?gate=fail`),
        clipAt(`/media/${name}.wav?gate=fail`),
      ]),
      assistant("a1", "Below."),
    ];
    const read = `(async () => {
      const root = window.failing.shadowRoot;
      return {
        tops: [...root.querySelectorAll("figure, figcaption, .assistant")].map((element) =>
          element.getBoundingClientRect().top),
        images: root.querySelectorAll("img").length,
        players: root.querySelectorAll(".clip > audio").length,
        texts: [...root.querySelectorAll("figure")].map((figure) =>
          [figure.querySelector("p")?.textContent ?? null, figure.querySelector("figcaption").textContent.trim()]),
      };
    })()`;
    type Read = { tops: number[]; images: number; players: number; texts: (string | null)[][] };
    const before: Read = await page.evaluate(`(async () => {
      window.failing = await (${render})({
        inlineSize: "390px",
        verbose: true,
        captions: new Map([["u1", "A chart"], ["o1", "A chart"]]),
        clipCaptions: new Map([["u1", "A tone"], ["o1", "A tone"]]),
        items: ${JSON.stringify(items("missing"))},
      });
      window.failing.shadowRoot.querySelector("details").open = true;
      await (${frames})();
      return ${read};
    })()`);
    assert.deepEqual([before.images, before.players], [2, 2], "each shows while it loads");
    gate("fail").resolve();
    const until = `async (count) => {
      while (window.failing.shadowRoot.querySelectorAll(".unshown").length !== count)
        await new Promise((resolve) => setTimeout(resolve, 5));
    }`;
    const after: Read = await page.evaluate(`(${until})(4).then(() => ${read})`);
    const said = [
      ["Image can't be shown", "A chart"],
      ["Clip can't be played", "A tone"],
    ];
    assert.deepEqual(after.texts, [...said, ...said]);
    assert.deepEqual([after.images, after.players], [0, 0], "no broken image and no dead player");
    assert.deepEqual(after.tops, before.tops, "a failure moves nothing");
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const spoken = nodes.filter(({ ignored }) => !ignored);
    const texts = spoken
      .filter(({ role }) => role?.value === "StaticText")
      .map(({ name }) => name?.value ?? "");
    for (const [text] of said) {
      assert.equal(texts.filter((value) => value === text).length, 2, `${text} is read as text`);
    }
    assert.ok(!spoken.some(({ role }) => role?.value === "Audio"), "no player is read");

    const missing = () => requests.filter((url) => url.includes("missing")).length;
    const asked = missing();
    const again: Read = await page.evaluate(`(async () => {
      window.failing.items = [...window.failing.items, ${JSON.stringify(user("And?"))}];
      await window.failing.updateComplete;
      await (${frames})();
      return ${read};
    })()`);
    assert.deepEqual(again.texts, after.texts, "still said as items are added");
    const fixed: Read = await page.evaluate(`(async () => {
      window.failing.items = ${JSON.stringify([
        ...mediaItems([image("/media/chart.png?fixed"), clipAt("/media/clip.wav?fixed")]),
        assistant("a1", "Below."),
      ])};
      await window.failing.updateComplete;
      await (${settled})(window.failing.shadowRoot);
      return ${read};
    })()`);
    assert.deepEqual([fixed.images, fixed.players], [2, 2], "another URL is tried");
    assert.equal(missing(), asked, "a failed URL isn't asked for again");
    assert.deepEqual(
      fixed.texts.map(([text]) => text),
      [null, null, null, null],
    );
  });

  test("a URL answered with a page instead of an image or a clip fails as a missing one does; data that doesn't decode keeps its element as before", async () => {
    const { texts, data }: { texts: string[]; data: string[] } = await page.evaluate(`(async () => {
      const read = async (parts) => {
        const thread = await (${render})({ items: [{ type: "message", id: "u1", role: "user", content: parts }] });
        const media = [...thread.shadowRoot.querySelectorAll("img, audio")];
        await Promise.all(media.map((element) =>
          new Promise((resolve) => element.addEventListener("error", resolve))));
        await thread.updateComplete;
        return thread.shadowRoot;
      };
      const url = "/test/fixtures/components.html";
      const failed = await read([{ type: "input_image", image_url: url },
        { type: "go-ai:input_audio", format: "wav", audio_url: url }]);
      const texts = [...failed.querySelectorAll(".unshown")].map((text) => text.textContent);
      const kept = await read([{ type: "input_image", image_url: "data:image/png;base64,aGVsbG8=" },
        { type: "input_image", image_url: "DATA:image/png;base64,aGVsbG8=" },
        { type: "go-ai:input_audio", format: "wav", data: "aGVsbG8=" }]);
      return { texts, data: [...kept.querySelectorAll("figure > *:first-child")].map((first) =>
        (first.querySelector("img") ?? first).localName) };
    })()`);
    assert.deepEqual(texts, ["Image can't be shown", "Clip can't be played"]);
    assert.deepEqual(data, ["img", "img", "audio"]);
  });

  test("a URL stays as it was first resolved as a reply streams beside it, whatever the document's base becomes, until it changes", async () => {
    const shown: string[][][] = await page.evaluate(`(async () => {
      const items = (text, query) => [
        ...${JSON.stringify(mediaItems([]))}.map((item) => ({ ...item,
          [item.content ? "content" : "output"]: [
            { type: "input_image", image_url: "chart.png?" + query },
            { type: "go-ai:input_audio", format: "wav", audio_url: "clip.wav?" + query },
          ] })),
        { type: "message", id: "a1", role: "assistant", status: "in_progress", content: [{ type: "output_text", text }] },
      ];
      const base = document.createElement("base");
      base.href = "/media/";
      document.head.prepend(base);
      const thread = await (${render})({ verbose: true, items: items("", "one") });
      base.href = "/test/fixtures/";
      const shown = [];
      for (const next of [items("It", "one"), items("It is", "one"), items("It is", "two")]) {
        thread.items = next;
        await thread.updateComplete;
        shown.push((${sources})(thread).slice(0, 2));
      }
      base.remove();
      return shown;
    })()`);
    const at = (folder: string, query: string) => {
      const urls = ["chart.png", "clip.wav"].map(
        (name) => `${server.origin}${folder}${name}?${query}`,
      );
      return [urls, urls];
    };
    assert.deepEqual(shown, [
      at("/media/", "one"),
      at("/media/", "one"),
      at("/test/fixtures/", "two"),
    ]);
  });

  test("a page that allows images and media from 'self' alone shows the URLs and no data", async () => {
    const strict = await browser.open(`${server.origin}/test/fixtures/components.html`);
    const shown: { images: number[]; players: string[] } =
      await strict.evaluate(`window.verdict.then(async () => {
      await import("/dist/chat-thread.js");
      const media = await import("/test/fixtures/media.js");
      const png = new Uint8Array(await media.png().arrayBuffer()).toBase64();
      document.head.append(Object.assign(document.createElement("meta"), {
        httpEquiv: "Content-Security-Policy", content: "img-src 'self'; media-src 'self'" }));
      const thread = await (${render})({ items: [{ type: "message", id: "u1", role: "user", content: [
        { type: "input_image", image_url: "/media/chart.png" },
        { type: "input_image", image_url: "data:image/png;base64," + png },
        { type: "go-ai:input_audio", format: "wav", audio_url: "/media/clip.wav" },
        { type: "go-ai:input_audio", format: "wav", data: media.wavBase64(1) },
      ] }] });
      const root = thread.shadowRoot;
      const [own, data] = root.querySelectorAll("audio");
      while (own.readyState === 0 || !data.error) await new Promise((resolve) => setTimeout(resolve, 5));
      return {
        images: [...root.querySelectorAll("img")].map((image) => image.naturalWidth),
        players: [own, data].map((player) => (player.error ? "refused" : "loaded")),
      };
    })`);
    await strict.close();
    assert.deepEqual(shown, { images: [160, 0], players: ["loaded", "refused"] });
  });

  const wheel = async (deltaY: number) => {
    const { x, y } = await page.evaluate(`(() => {
      const { x, y, width, height } = window.reading.shadowRoot.querySelector(".frame").getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    await page.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
    await page.evaluate(`(async () => {
      const frame = window.reading.shadowRoot.querySelector(".frame");
      const start = frame.scrollTop;
      while (frame.scrollTop === start) await new Promise(requestAnimationFrame);
      for (let top = null; top !== frame.scrollTop; ) {
        top = frame.scrollTop;
        await (${frames})();
      }
    })()`);
  };
  interface Reading {
    short: number;
    grown: number;
    mark: number;
  }
  const reading = (at: number, history: object[]): Promise<Reading> =>
    page.evaluate(`(async () => {
      window.reading = await (${render})(${JSON.stringify({
        inlineSize: "40rem",
        blockSize: "16rem",
        items: history,
      })});
      await (${frames})();
      window.place = () => {
        const frame = window.reading.shadowRoot.querySelector(".frame");
        return {
          short: Math.round(frame.scrollHeight - frame.clientHeight - frame.scrollTop),
          grown: frame.scrollHeight,
          mark: frame.querySelectorAll("li")[${at}].getBoundingClientRect().top,
        };
      };
      return window.place();
    })()`);
  const loadedPlace = (name: string): Promise<Reading> => {
    gate(name).resolve();
    return page.evaluate(`(async () => {
      await (${settled})(window.reading.shadowRoot);
      return window.place();
    })()`);
  };
  const pictured = (id: string, gated: string, count = 1) => ({
    type: "message",
    id,
    role: "user",
    content: Array.from({ length: count }, (_, at) =>
      image(`/media/chart.png?gate=${gated}&id=${id}&at=${at}`),
    ),
  });

  test("held at its end, the thread stays there as images by URL load: in the last item, above it in view, above the view, and in all three at once", async () => {
    const tail = (count: number) =>
      Array.from({ length: count }, (_, index) => assistant(`tail_${index}`, `Tail ${index}.`));
    for (const [name, history] of Object.entries({
      "end-last": [...turns(3), pictured("p1", "end-last")],
      "end-view": [...turns(3), pictured("p1", "end-view"), ...tail(1)],
      "end-above": [...turns(1), pictured("p1", "end-above"), ...tail(12)],
      "end-all": [
        pictured("p1", "end-all", 2),
        ...tail(8),
        pictured("p2", "end-all"),
        ...tail(1).map((item) => ({ ...item, id: "x" })),
        pictured("p3", "end-all"),
      ],
    })) {
      const before = await reading(0, history);
      assert.ok(before.short <= 2, `${name}: opened at its end: ${before.short}`);
      const after = await loadedPlace(name);
      assert.ok(after.grown > before.grown + 50, `${name}: the images grew the thread`);
      assert.ok(after.short <= 2, `${name}: ${after.short}px short of its end`);
    }
  });

  test("scrolled up by less than an image's height, the reader keeps what they read as images above the view load, and isn't taken to the end", async () => {
    const history = [
      pictured("p1", "partway", 2),
      ...Array.from({ length: 12 }, (_, index) => assistant(`tail_${index}`, `Tail ${index}.`)),
    ];
    await reading(11, history);
    await wheel(-40);
    const before: Reading = await page.evaluate("window.place()");
    assert.ok(before.short > 2 && before.short < 90, `${before.short}px short of the end`);
    const after = await loadedPlace("partway");
    assert.ok(after.grown > before.grown + 100, "the images grew the thread");
    assert.ok(Math.abs(after.mark - before.mark) <= 1, `moved by ${after.mark - before.mark}px`);
    assert.ok(Math.abs(after.short - before.short) <= 1, `${after.short}px short of the end`);
  });

  test("scrolled up, the reader isn't taken to the end as an image below the view loads", async () => {
    const history = [...turns(6), pictured("p1", "below")];
    await reading(4, history);
    await wheel(-200);
    const before: Reading = await page.evaluate("window.place()");
    const after = await loadedPlace("below");
    assert.ok(after.grown > before.grown + 50, "the image grew the thread");
    assert.ok(Math.abs(after.mark - before.mark) <= 1, `moved by ${after.mark - before.mark}px`);
    assert.ok(after.short > 200);
  });

  test("a details opened above the last item isn't followed though an image by URL loaded inside it while it was closed", async () => {
    const history = [
      ...turns(3),
      {
        type: "function_call_output",
        id: "o1",
        call_id: "c",
        output: [image("/media/chart.png?gate=closed")],
      },
      assistant("last", "Done."),
    ];
    await page.evaluate(`(async () => {
      window.folded = await (${render})(${JSON.stringify({
        blockSize: "16rem",
        verbose: true,
        items: history,
      })});
      await (${frames})();
    })()`);
    gate("closed").resolve();
    const places: { top: number; end: number }[] = await page.evaluate(`(async () => {
      const root = window.folded.shadowRoot;
      await (${settled})(root);
      const frame = root.querySelector(".frame");
      const place = () => ({ top: frame.scrollTop, end: frame.scrollHeight - frame.clientHeight });
      const before = place();
      root.querySelector("details").open = true;
      await (${frames})();
      return [before, place()];
    })()`);
    assert.ok(Math.abs(places[0].top - places[0].end) <= 2, "opened at its end");
    assert.ok(places[1].end > places[0].end + 50, "the details grew the thread");
    assert.ok(Math.abs(places[1].top - places[0].top) <= 1, "the frame keeps its place");
  });

  test("an update as an image above the last item loads, before the growth is followed, keeps the end", async () => {
    const place: { short: number; grown: number } = await page.evaluate(`(async () => {
      const thread = await (${render})(${JSON.stringify({
        blockSize: "16rem",
        items: [...turns(3), pictured("p1", "update"), assistant("last", "Done.")],
      })});
      await (${frames})();
      const root = thread.shadowRoot;
      const frame = root.querySelector(".frame");
      const before = frame.scrollHeight;
      const picture = root.querySelector("img");
      picture.addEventListener("load", () => (thread.actions = new Map()));
      picture.src = "/media/chart.png?now";
      await picture.decode();
      await thread.updateComplete;
      await (${frames})();
      return { short: frame.scrollHeight - frame.clientHeight - frame.scrollTop, grown: frame.scrollHeight - before };
    })()`);
    gate("update").resolve();
    assert.ok(place.grown > 50, "the image grew the thread");
    assert.ok(place.short <= 2, `${place.short}px short of its end`);
  });

  test("a clip by URL that is playing plays on, never reloaded, as items are added and text streams in", async () => {
    await page.cdp("Runtime.evaluate", { expression: "0", userGesture: true });
    const { kept, loads }: { kept: boolean[]; loads: string[] } =
      await page.evaluate(`(async () => {
      const items = (text, ...more) => [
        { type: "message", id: "u1", role: "user", content: [{ type: "go-ai:input_audio", format: "wav", audio_url: "/media/clip.wav?plays" }] },
        { type: "message", id: "a1", role: "assistant", status: "in_progress", content: [{ type: "output_text", text }] },
        ...more,
      ];
      const thread = await (${render})({ items: items("") });
      const player = thread.shadowRoot.querySelector("audio");
      player.muted = true;
      await player.play();
      const loads = [];
      for (const type of ["emptied", "loadstart"]) player.addEventListener(type, () => loads.push(type));
      const kept = [];
      for (const next of [items("It"), items("It is"), items("It is", { type: "message", id: "u2", role: "user", content: [{ type: "input_text", text: "And?" }] })]) {
        const time = player.currentTime;
        thread.items = next;
        await thread.updateComplete;
        await new Promise((resolve) => setTimeout(resolve, 50));
        kept.push(thread.shadowRoot.querySelector("audio") === player && !player.paused && player.currentTime >= time);
      }
      player.pause();
      return { kept, loads };
    })()`);
    assert.deepEqual(kept, [true, true, true]);
    assert.deepEqual(loads, []);
  });

  test("an item's data replaced by a URL keeps its elements: the image shown holds its place until the new one loads, and a playing clip stops at the URL's start", async () => {
    await page.cdp("Runtime.evaluate", { expression: "0", userGesture: true });
    const swap: {
      same: boolean[];
      heights: number[];
      drawn: string;
      playing: boolean;
      paused: boolean;
      time: number;
    } = await page.evaluate(`(async () => {
      const item = (image_url, clip) => ({ type: "message", id: "u1", role: "user", content: [
        { type: "input_image", image_url }, { type: "go-ai:input_audio", format: "wav", ...clip }] });
      const thread = await (${render})({ items: [item(window.imageURL("image/png", 120, 60), { data: window.clip(60).data })] });
      const root = thread.shadowRoot;
      const picture = root.querySelector("img");
      const player = root.querySelector("audio");
      await picture.decode();
      player.muted = true;
      await player.play();
      const playing = !player.paused;
      const heights = [picture.getBoundingClientRect().height];
      thread.items = [item("/media/chart.png?gate=swap", { audio_url: "/media/clip.wav?swap" })];
      await thread.updateComplete;
      for (let frame = 0; frame < 5; frame++) {
        await (${frames})();
        heights.push(picture.getBoundingClientRect().height);
      }
      while (player.readyState === 0) await new Promise((resolve) => setTimeout(resolve, 5));
      window.swapped = thread;
      return {
        same: [root.querySelector("img") === picture, root.querySelector("audio") === player],
        heights, drawn: player.currentSrc, playing, paused: player.paused, time: player.currentTime,
      };
    })()`);
    assert.deepEqual(swap.same, [true, true]);
    assert.deepEqual(swap.heights, [60, 60, 60, 60, 60, 60], "the image holds its place");
    assert.ok(swap.playing);
    assert.deepEqual([swap.paused, swap.time], [true, 0]);
    assert.equal(swap.drawn, `${server.origin}/media/clip.wav?swap`);
    gate("swap").resolve();
    const height: number = await page.evaluate(`(async () => {
      const picture = window.swapped.shadowRoot.querySelector("img");
      while (picture.naturalWidth !== 160 || !picture.complete)
        await new Promise((resolve) => setTimeout(resolve, 5));
      await (${frames})();
      return picture.getBoundingClientRect().height;
    })()`);
    assert.equal(height, 90);
  });

  const artifact = (name: string, version = 1) => ({
    name,
    version,
    href: `/media/chart.png?${name}&${version}`,
  });
  const saving = {
    type: "function_call",
    id: "fc_2",
    status: "completed",
    call_id: "call_2",
    name: "save_artifact",
    arguments: "{}",
  };
  const savedBy = (artifacts: unknown, more = {}) => ({
    type: "function_call_output",
    id: "o2",
    call_id: "call_2",
    output: "saved",
    outcome: "Ran",
    artifacts,
    ...more,
  });
  interface Saved {
    lists: (string | null)[];
    links: string[];
    folded: boolean[];
    visible: boolean;
    items: string[];
    empty: string | null;
  }
  const readSaved = `(thread) => {
    const root = thread.shadowRoot;
    const links = [...root.querySelectorAll(".artifacts > li > a")];
    return {
      lists: [...root.querySelectorAll(".artifacts")].map((list) => list.getAttribute("aria-label")),
      links: links.map((link) => link.textContent.replace(/\\s+/g, " ").trim()),
      folded: [...root.querySelectorAll("details")].map((details) => !details.open),
      visible: links.every((link) => link.checkVisibility() && link.getBoundingClientRect().height > 0),
      items: [...root.querySelectorAll("ol > li")].map((li) => li.className.replace("item ", "")),
      empty: root.querySelector(".empty-thread")?.textContent ?? null,
    };
  }`;
  const savedIn = (fields: object): Promise<Saved> =>
    page.evaluate(`(${render})(${JSON.stringify(fields)}).then(${readSaved})`);

  test("an output's artifacts show as links under its line, folded and open, and alone where verbose is unset and the output is hidden", async () => {
    const two = savedBy([artifact("report.md", 2), artifact("chart.png")]);
    const links = ["report.md v2", "chart.png v1"];
    const items = [user("Save it."), saving, two, assistant("a1", "Saved.")];
    const all = { lists: ["Saved artifacts"], links, visible: true, empty: null };
    assert.deepEqual(await savedIn({ verbose: true, items }), {
      ...all,
      folded: [true, true],
      items: ["user", "verbose", "verbose", "assistant"],
    });
    const open: Saved & { below: boolean } = await page.evaluate(`(async () => {
      const root = document.querySelector("sl-chat-thread").shadowRoot;
      for (const details of root.querySelectorAll("details")) details.open = true;
      await (${frames})();
      return { ...(${readSaved})(document.querySelector("sl-chat-thread")),
        below: root.querySelector(".artifacts").getBoundingClientRect().top >=
          root.querySelector(".function_call_output").getBoundingClientRect().bottom };
    })()`);
    assert.deepEqual(open, {
      ...all,
      below: true,
      folded: [false, false],
      items: ["user", "verbose", "verbose", "assistant"],
    });
    assert.deepEqual(await savedIn({ items }), {
      ...all,
      folded: [],
      items: ["user", "saved", "assistant"],
    });
    assert.deepEqual(await savedIn({ items: [saving, savedBy([])] }), {
      lists: [],
      links: [],
      folded: [],
      visible: true,
      items: [],
      empty: "No messages yet.",
    });
  });

  test("verbose turning keeps an artifact's link, and its focus", async () => {
    const kept: boolean[] = await page.evaluate(`(async () => {
      const thread = await (${render})(${JSON.stringify({ items: [saving, savedBy([artifact("report.md")])] })});
      const link = thread.shadowRoot.querySelector(".artifacts a");
      link.focus();
      const kept = [];
      for (const verbose of [true, false]) {
        thread.verbose = verbose;
        await thread.updateComplete;
        kept.push(thread.shadowRoot.activeElement === link);
      }
      return kept;
    })()`);
    assert.deepEqual(kept, [true, true]);
  });

  test("a malformed artifact is skipped, with no error, and the others show", async () => {
    const good = artifact("report.md", 2);
    const malformed = [
      null,
      "report.md",
      {},
      ...["", " ", 7, undefined].map((name) => ({ ...good, name })),
      ...["2", 0, -1, 1.5, null, undefined].map((version) => ({ ...good, version })),
      ...[
        "",
        " ",
        7,
        null,
        undefined,
        "https://example.com/report.md",
        "//example.com/report.md",
        "javascript:alert(1)",
        "data:text/html;base64,aGk=",
        "blob:" + server.origin + "/0f8fad5b",
        server.origin.replace("//", "//reader:secret@") + "/report.md",
      ].map((href) => ({ ...good, href })),
    ];
    for (const verbose of [true, false]) {
      const { links } = await savedIn({ verbose, items: [savedBy([...malformed, good])] });
      assert.deepEqual(links, ["report.md v2"]);
      for (const artifacts of [malformed, null, "report.md", { 0: good, length: 1 }]) {
        const none = await savedIn({ verbose, items: [savedBy(artifacts)] });
        assert.deepEqual([none.links, none.lists], [[], []]);
        assert.equal(none.items.length, verbose ? 1 : 0);
      }
    }
  });

  const openSaved = async (cancels: boolean) => {
    const opened = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await opened.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await opened.evaluate(`window.verdict.then(async () => {
      await import("/dist/chat-thread.js");
      window.sent = [];
      window.presses = [];
      document.addEventListener("artifact", (event) => {
        window.sent.push([event.detail, event.bubbles, event.composed, event.cancelable, event.target.localName]);
        if (${cancels}) event.preventDefault();
      });
      window.hold = () => {
        for (const type of ["click", "auxclick"])
          window.addEventListener(type, (event) => {
            window.presses.push([type, event.defaultPrevented]);
            event.preventDefault();
          });
      };
      window.thread = await (${render})(${JSON.stringify({
        verbose: true,
        items: [
          savedBy([artifact("report.md", 2), artifact("report.md", 3)]),
          savedBy([artifact("notes.txt")], { id: undefined, call_id: "call_3" }),
        ],
      })});
    })`);
    const at = (index: number): Promise<{ x: number; y: number }> =>
      opened.evaluate(`(() => {
        const { x, y, width, height } = window.thread.shadowRoot.querySelectorAll(".artifacts a")[${index}].getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      })()`);
    const point = async (index: number, more: { button?: string; modifiers?: number } = {}) => {
      const event = { ...(await at(index)), button: "left", clickCount: 1, ...more };
      await opened.cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...event });
      await opened.cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...event });
    };
    const key = async (key: string, code: string, windowsVirtualKeyCode: number, text?: string) => {
      const event = { key, code, windowsVirtualKeyCode };
      await opened.cdp("Input.dispatchKeyEvent", {
        type: "keyDown",
        ...event,
        ...(text && { text }),
      });
      await opened.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    };
    const sent = (): Promise<unknown[]> =>
      opened.evaluate(
        `window.sent.map(([detail, ...rest]) => [{ ...detail, id: detail.id ?? "none" }, ...rest])`,
      );
    return { opened, point, key, sent };
  };
  const from = [true, true, true, "sl-chat-thread"];

  test("a plain press sends a bubbling, composed, cancelable artifact with the item's id and the artifact's name and version, by pointer and Enter, not Space; canceled, the link isn't followed", async () => {
    const { opened, point, key, sent } = await openSaved(true);
    await opened.evaluate(
      `window.hold(), window.thread.shadowRoot.querySelector("summary").focus()`,
    );
    await key("Tab", "Tab", 9);
    const focus: { link: string; outline: string } = await opened.evaluate(`(() => {
      const active = window.thread.shadowRoot.activeElement;
      return { link: active.localName, outline: getComputedStyle(active).outlineStyle };
    })()`);
    assert.deepEqual(focus, { link: "a", outline: "solid" }, "Tab reaches it, focus shown");
    await key(" ", "Space", 32, " ");
    assert.deepEqual(await sent(), [], "Space sends nothing");
    await key("Enter", "Enter", 13, "\r");
    await point(1);
    await point(2);
    assert.deepEqual(await sent(), [
      [{ id: "o2", name: "report.md", version: 2 }, ...from],
      [{ id: "o2", name: "report.md", version: 3 }, ...from],
      [{ id: "none", name: "notes.txt", version: 1 }, ...from],
    ]);
    const { presses, folded }: { presses: unknown[]; folded: boolean } = await opened.evaluate(`({
      presses: window.presses,
      folded: [...window.thread.shadowRoot.querySelectorAll("details")].every((details) => !details.open),
    })`);
    assert.deepEqual(presses, Array(3).fill(["click", true]));
    assert.ok(folded, "a press folds and opens nothing");
    await opened.close();
  });

  test("a press with a modifier key or the middle button is left to the browser and sends nothing", async () => {
    const { opened, point, sent } = await openSaved(true);
    await opened.evaluate("window.hold()");
    const [alt, ctrl, meta, shift] = [1, 2, 4, 8];
    for (const modifiers of [alt, ctrl, meta, shift]) await point(0, { modifiers });
    await point(0, { button: "middle" });
    assert.deepEqual(await opened.evaluate("window.presses"), [
      ...Array(4).fill(["click", false]),
      ["auxclick", false],
    ]);
    assert.deepEqual(await sent(), []);
    await opened.close();
  });

  test("an artifact event no host cancels lets the browser follow the link to the artifact's own URL", async () => {
    const { opened, point } = await openSaved(false);
    const url = `${server.origin}/media/chart.png?report.md&3`;
    const arrived = new Promise<string>((resolve) =>
      opened.on("Page.frameNavigated", ({ frame }: { frame: { url: string } }) =>
        resolve(frame.url),
      ),
    );
    await opened.cdp("Page.enable");
    await point(1);
    assert.equal(await arrived, url);
    await opened.close();
  });

  test("an artifact's link is named by the text it shows, in the named list, and takes its own URL", async () => {
    await savedIn({ items: [savedBy([artifact("run.json", 4)])] });
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const named = (wanted: string) =>
      nodes
        .filter(({ ignored, role }) => !ignored && role?.value === wanted)
        .map(({ name }) => name?.value.replace(/\s+/g, " "));
    assert.ok(named("link").includes("run.json v4"));
    assert.ok(named("list").includes("Saved artifacts"));
    const href: string = await page.evaluate(
      `document.querySelector("sl-chat-thread").shadowRoot.querySelector(".artifacts a").href`,
    );
    assert.equal(href, `${server.origin}/media/chart.png?run.json&4`);
  });

  test("one artifact adds one line of text to a folded output and three share it at 1280px; they wrap where the line is full, as a plain link with no box", async () => {
    const measured = (inlineSize: string, count: number) =>
      page.evaluate(`(async () => {
        const thread = await (${render})(${JSON.stringify({
          inlineSize,
          verbose: true,
          items: [
            savedBy(
              [artifact("report.md", 2), artifact("timings.png"), artifact("timings.csv")].slice(
                0,
                count,
              ),
            ),
          ],
        })});
        const list = thread.shadowRoot.querySelector(".artifacts");
        if (!list) return { height: thread.getBoundingClientRect().height };
        const line = document.createElement("div");
        line.textContent = "v";
        line.style.cssText = "font: " + getComputedStyle(list).font;
        thread.shadowRoot.append(line);
        const { borderStyle, backgroundColor, padding } = getComputedStyle(list.querySelector("a"));
        const lineHeight = line.getBoundingClientRect().height;
        line.remove();
        return {
          height: thread.getBoundingClientRect().height,
          line: lineHeight,
          tops: new Set([...list.children].map((item) => item.getBoundingClientRect().top)).size,
          look: [borderStyle, backgroundColor, padding],
        };
      })()`) as Promise<{ height: number; line: number; tops: number; look: string[] }>;
    const none = await measured("1280px", 0);
    for (const count of [1, 3]) {
      const { height, line, tops, look } = await measured("1280px", count);
      assert.ok(
        Math.abs(height - none.height - line) < 0.5,
        `${count}: adds ${height - none.height}px, a line is ${line}px`,
      );
      assert.equal(tops, 1);
      assert.deepEqual(look, ["none", "rgba(0, 0, 0, 0)", "0px"]);
    }
    assert.ok((await measured("16rem", 3)).tops > 1, "they wrap where they don't fit");
  });

  test("a 200-character name wraps inside the thread, folded and alone, and its version stays whole, at its end where the name has a break of its own", async () => {
    const names = ["a-long-report-name-".repeat(11).slice(0, 197) + ".md", "x".repeat(197) + ".md"];
    for (const inlineSize of ["1280px", "390px"]) {
      for (const verbose of [true, false]) {
        const links: {
          lines: number;
          version: number;
          follows: boolean;
          outside: boolean;
          sideways: number;
        }[] = await page.evaluate(`(async () => {
          const thread = await (${render})(${JSON.stringify({
            inlineSize,
            verbose,
            items: [
              savedBy(names.flatMap((name) => [artifact(name, 1234), artifact("report.md")])),
            ],
          })});
          const root = thread.shadowRoot;
          const frame = root.querySelector(".frame");
          const box = frame.getBoundingClientRect();
          return [...root.querySelectorAll(".artifacts a")].map((link) => {
            const version = link.querySelector(".version");
            const name = document.createRange();
            name.selectNodeContents(link);
            name.setEndBefore(version);
            const lines = [...name.getClientRects()];
            const range = document.createRange();
            range.selectNodeContents(version);
            const text = [...range.getClientRects()];
            return {
              lines: new Set(lines.map(({ top }) => Math.round(top))).size,
              version: new Set(text.map(({ top }) => Math.round(top))).size,
              follows: Math.abs(lines.at(-1).top - text[0].top) < 1,
              outside: [...link.getClientRects()].some(({ left, right }) => left < box.left || right > box.right),
              sideways: frame.scrollWidth - frame.clientWidth,
            };
          });
        })()`);
        const where = `${inlineSize}, verbose ${verbose}`;
        for (const link of links) {
          assert.ok(link.sideways <= 0, `${where}: scrolls sideways by ${link.sideways}`);
          assert.ok(!link.outside, `${where}: a link outside the thread`);
          assert.equal(link.version, 1, `${where}: a version broken`);
        }
        for (const link of [links[0], links[1], links[3]])
          assert.ok(link.follows, `${where}: a version apart from its name's end`);
        assert.ok(links[0].lines > 1 && links[2].lines > 1, `${where}: a long name wraps`);
        assert.deepEqual([links[1].lines, links[3].lines], [1, 1], where);
      }
    }
  });
});
