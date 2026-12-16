import assert from "node:assert/strict";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { deepFormatted } from "./support/deep.ts";
import { served } from "./support/served.ts";

interface View {
  name: string | null;
  type: string | null;
  notes: { kind: string; label: string; detail: string | null }[];
  region: {
    element: string;
    markdown: boolean;
    text: string;
    tabindex: string | null;
    label: string | null;
  } | null;
  rendered: string[];
}

interface AXNode {
  nodeId: string;
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  description?: { value: string };
  childIds?: string[];
}

describe("artifact viewer", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/artifact-viewer.js");
      window.media = await import("/test/fixtures/media.js");
      window.urls = { created: [], revoked: [] };
      const create = URL.createObjectURL;
      URL.createObjectURL = (blob) => {
        const url = create.call(URL, blob);
        window.urls.created.push({ url, type: blob.type, size: blob.size });
        return url;
      };
      const revoke = URL.revokeObjectURL;
      URL.revokeObjectURL = (url) => {
        window.urls.revoked.push(url);
        revoke.call(URL, url);
      };
      window.shown = async (fields) => {
        const viewer = Object.assign(document.createElement("sl-artifact-viewer"), fields);
        document.querySelector("main").replaceChildren(viewer);
        await viewer.updateComplete;
        const root = viewer.shadowRoot;
        const text = (selector) => root.querySelector(selector)?.textContent.trim() ?? null;
        const region = root.querySelector(".body");
        return {
          name: text(".name"),
          type: text(".type"),
          notes: [...root.querySelectorAll(".note")].map((note) => ({
            kind: [...note.classList].find((name) => name !== "note"),
            label: note.querySelector(".label").textContent.trim(),
            detail: note.querySelector(".detail")?.textContent.trim() ?? null,
          })),
          region: region && {
            element: region.localName,
            markdown: region.classList.contains("markdown"),
            text: region.textContent.replace(/^\\s+|\\s+$/g, ""),
            tabindex: region.getAttribute("tabindex"),
            label: region.getAttribute("aria-label"),
          },
          rendered: ["h1", "ul", "table", "a"].filter((tag) => root.querySelector(tag)),
        };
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

  const source =
    "# Notes\n\n- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n[site](https://example.com)";

  for (const contentType of [
    "text/markdown",
    "text/markdown; charset=utf-8",
    "Text/Markdown;charset=UTF-8",
    " TEXT/MARKDOWN ",
  ]) {
    test(`${JSON.stringify(contentType)} renders as Markdown`, async () => {
      const view = await shown({ name: "notes.md", contentType, content: source });
      assert.equal(view.region?.markdown, true);
      assert.deepEqual(view.rendered, ["h1", "ul", "table", "a"]);
      assert.deepEqual(view.notes, []);
    });
  }

  const value = { id: "run-1", stages: [{ name: "classify", outputs: 3 }] };
  const printed =
    '{\n  "id": "run-1",\n  "stages": [\n    {\n      "name": "classify",\n      "outputs": 3\n    }\n  ]\n}';
  for (const contentType of [
    "application/json",
    "application/json; charset=utf-8",
    "Application/JSON",
    "application/ld+json",
    "application/vnd.run+json; profile=x",
    "APPLICATION/VND.RUN+JSON",
  ]) {
    test(`${JSON.stringify(contentType)} shows as JSON, two spaces an indent`, async () => {
      const view = await shown({ name: "run.json", contentType, content: JSON.stringify(value) });
      assert.equal(view.region?.element, "pre");
      assert.equal(view.region?.text, printed);
      assert.deepEqual(view.notes, []);
    });
  }

  test("JSON shows its own keys in their order, duplicates, numbers, and strings as written", async () => {
    const content = String.raw`{"b":1,"10":[1.0,-0,1e3,1E-7,9007199254740993],"2":{},"dup":"a","dup":"say \"hi\", caf\u00e9 é\n\\"}`;
    const view = await shown({ name: "run.json", contentType: "application/json", content });
    assert.equal(
      view.region?.text,
      String.raw`{
  "b": 1,
  "10": [
    1.0,
    -0,
    1e3,
    1E-7,
    9007199254740993
  ],
  "2": {},
  "dup": "a",
  "dup": "say \"hi\", caf\u00e9 é\n\\"
}`,
    );
    assert.deepEqual(view.notes, []);
  });

  test("JSON of about 1 MB shows formatted without a stall", async (t) => {
    const timing: { bytes: number; ms: number; lines: number } = await page.evaluate(`(async () => {
      const record = (i) => ({ id: "run-" + i, "10": i, "2": -i * 1.5, note: "a \\"" + i + "\\"",
        stages: [{ name: "classify", outputs: [i, i + 1], ok: true }, { name: "summarize", err: null }] });
      const content = JSON.stringify(Array.from({ length: 6000 }, (_, i) => record(i)));
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "big.json", contentType: "application/json" });
      document.querySelector("main").replaceChildren(viewer);
      await viewer.updateComplete;
      const start = performance.now();
      viewer.content = content;
      await viewer.updateComplete;
      const ms = performance.now() - start;
      return {
        bytes: content.length,
        ms,
        lines: viewer.shadowRoot.querySelector(".content").textContent.split("\\n").length,
      };
    })()`);
    t.diagnostic(
      `${timing.bytes} bytes shown as ${timing.lines} lines in ${timing.ms.toFixed(1)} ms`,
    );
    assert.ok(timing.bytes > 900_000, `the content is ${timing.bytes} bytes`);
    assert.ok(timing.lines > 100_000, `it shows ${timing.lines} lines`);
    assert.ok(timing.ms < 500, `the update took ${timing.ms} ms`);
  });

  for (const contentType of ["text/plain", "text/csv; charset=utf-8", "TEXT/HTML", "text/x-log"]) {
    test(`${JSON.stringify(contentType)} shows as preformatted text, as it is`, async () => {
      const content = "<b>bold?</b>\n  indented,  spaced\n# not a heading";
      const view = await shown({ name: "a.txt", contentType, content });
      assert.equal(view.region?.element, "pre");
      assert.equal(view.region?.text, content);
      assert.deepEqual(view.rendered, []);
      assert.deepEqual(view.notes, []);
    });
  }

  interface Read {
    pre: string | null;
    notes: string[];
    href: string | null;
    rendering: string[];
    made: { url: string; type: string; size: number }[];
  }

  const read = (contentType: string, content: string): Promise<Read> =>
    page.evaluate(`(async () => {
      const before = window.urls.created.length;
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "artifact", contentType: ${JSON.stringify(contentType)}, content: ${content} });
      document.querySelector("main").replaceChildren(viewer);
      await viewer.updateComplete;
      const root = viewer.shadowRoot;
      return {
        pre: root.querySelector("pre")?.textContent ?? null,
        notes: [...root.querySelectorAll(".note")].map((note) => note.classList[1]),
        href: root.querySelector(".download")?.getAttribute("href") ?? null,
        rendering: [...root.querySelectorAll("iframe, img, object, embed, svg, audio, video")]
          .map((element) => element.localName),
        made: window.urls.created.slice(before),
      };
    })()`);

  const asText = (view: Read, text: string, where: string) =>
    assert.deepEqual(
      view,
      { pre: text, notes: [], href: null, rendering: [], made: [] },
      `${where} shows as text`,
    );

  for (const [contentType, content] of [
    ["application/xml", '<?xml version="1.0"?>\n<run id="1"><stage name="a"/></run>'],
    ["application/atom+xml; charset=utf-8", "<feed><title>runs</title></feed>"],
    ["application/javascript", 'export const run = () => console.log("hi");'],
    ["application/ecmascript", "var a = 1;"],
    ["application/yaml", "run:\n  id: 1\n  stages: [a, b]"],
    ["application/x-yaml", "- a\n- b"],
    ["application/vnd.run+yaml", "id: 1"],
    ["application/toml", '[run]\nid = "1"'],
    ["application/csv", "a,b\n1,2"],
    ["application/x-ndjson", '{"a":1}\n{"a":2}'],
    ["application/sql", "SELECT * FROM runs;"],
    ["application/x-sh", "#!/bin/sh\necho hi"],
    ["application/x-shellscript", "echo hi"],
    ["text/plain,x", "malformed, but text"],
    ["text/markdown,x", "# no heading"],
    [
      "image/svg+xml",
      '<svg xmlns="http://www.w3.org/2000/svg" onload="parent.ran = true"><circle r="4"/></svg>',
    ],
    [
      "application/xhtml+xml",
      '<html xmlns="http://www.w3.org/1999/xhtml"><body><script>parent.ran = true</script></body></html>',
    ],
  ]) {
    test(`${JSON.stringify(contentType)} shows its source as text, from no URL`, async () => {
      asText(await read(contentType, JSON.stringify(content)), content, contentType);
    });
  }

  test("an unknown type's Blob of UTF-8 text shows as text, from no URL", async () => {
    const text = "run 1: classify ok\tcafé 😀\r\n\fnext page";
    for (const contentType of ["application/x-unknown", "", "image/png,text/html", "text"]) {
      const view = await read(contentType, `new Blob([${JSON.stringify(text)}])`);
      asText(view, text, JSON.stringify(contentType));
    }
    asText(await read("application/x-unknown", '"plain words"'), "plain words", "a string");
  });

  for (const [what, blob] of [
    ["a PNG's bytes", "window.media.png()"],
    ["a NUL among text", `new Blob([${JSON.stringify("run 1 ok\0run 2 ok")}])`],
    ["an escape among text", `new Blob([${JSON.stringify("\u001b[31mred\u001b[0m")}])`],
    ["bytes that aren't UTF-8", "new Blob([new Uint8Array([0x72, 0x75, 0x6e, 0xff, 0x0a])])"],
  ]) {
    test(`an unknown type's Blob of ${what} can't be shown, and downloads as application/octet-stream`, async () => {
      const view = await read("application/x-unknown", blob);
      assert.deepEqual([view.pre, view.notes, view.rendering], [null, ["unsupported"], []]);
      assert.equal(view.made.length, 1, "one URL, the download's");
      assert.equal(view.href, view.made[0].url);
      assert.equal(view.made[0].type, "application/octet-stream");
    });
  }

  test("an unknown type's Blob is judged by its first MiB", async () => {
    const view: { pre: number | null; notes: string[]; made: number } =
      await page.evaluate(`(async () => {
      const head = new Uint8Array(1024 * 1024 + 1).fill(0x61);
      head.set([0xc3, 0xa9], 1024 * 1024 - 1);
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "big", contentType: "application/x-unknown",
          content: new Blob([head, new Uint8Array([0x00, 0x62])]) });
      const before = window.urls.created.length;
      document.querySelector("main").replaceChildren(viewer);
      await viewer.updateComplete;
      const root = viewer.shadowRoot;
      return { pre: root.querySelector("pre")?.textContent.length ?? null,
        notes: [...root.querySelectorAll(".note")].map((note) => note.classList[1]),
        made: window.urls.created.length - before };
    })()`);
    assert.deepEqual(
      view,
      { pre: 1024 * 1024 + 2, notes: [], made: 0 },
      "a NUL past the first MiB, and a two-byte character cut at its end, leave it text",
    );
  });

  const held = `(parts) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    class Held extends Blob {
      slice(...args) { return new Held([super.slice(...args)]); }
      async arrayBuffer() { await gate; return super.arrayBuffer(); }
      async bytes() { await gate; return super.bytes(); }
      async text() { await gate; return super.text(); }
      stream() { throw new Error("held"); }
    }
    return { blob: new Held(parts), release };
  }`;

  test("an unknown type's Blob shows loading until read, and its download URL goes when text replaces it", async () => {
    const steps: { notes: string[]; pre: string | null; href: string | null; revoked: string[] }[] =
      await page.evaluate(`(async () => {
      const { blob, release } = (${held})([window.media.png()]);
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "x", contentType: "application/x-unknown", content: blob });
      const steps = [];
      const step = () => {
        const root = viewer.shadowRoot;
        steps.push({ notes: [...root.querySelectorAll(".note")].map((note) => note.classList[1]),
          pre: root.querySelector("pre")?.textContent ?? null,
          href: root.querySelector(".download")?.getAttribute("href") ?? null,
          revoked: [...window.urls.revoked] });
      };
      document.querySelector("main").replaceChildren(viewer);
      await new Promise((resolve) => setTimeout(resolve, 50));
      step();
      release();
      await viewer.updateComplete;
      step();
      viewer.content = new Blob(["now text"]);
      await viewer.updateComplete;
      step();
      return steps;
    })()`);
    const [first, binary, text] = steps;
    assert.deepEqual([first.notes, first.href], [["loading"], null], "loading, before the read");
    assert.deepEqual([binary.notes, binary.pre], [["unsupported"], null]);
    assert.match(binary.href ?? "", /^blob:/);
    assert.deepEqual([text.notes, text.pre, text.href], [[], "now text", null]);
    assert.ok(text.revoked.includes(binary.href ?? ""), "the download's URL is revoked");
  });

  test("an unknown type's Blob read after its content changed never shows over the new content", async () => {
    const shown: { notes: string[]; pre: string | null; href: string | null }[] =
      await page.evaluate(`(async () => {
      const binary = (${held})([window.media.png()]);
      const text = (${held})(["the new text"]);
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "x", contentType: "application/x-unknown", content: binary.blob });
      document.querySelector("main").replaceChildren(viewer);
      await new Promise((resolve) => setTimeout(resolve, 20));
      viewer.content = text.blob;
      text.release();
      await viewer.updateComplete;
      const read = () => {
        const root = viewer.shadowRoot;
        return { notes: [...root.querySelectorAll(".note")].map((note) => note.classList[1]),
          pre: root.querySelector("pre")?.textContent ?? null,
          href: root.querySelector(".download")?.getAttribute("href") ?? null };
      };
      const before = read();
      binary.release();
      await new Promise((resolve) => setTimeout(resolve, 20));
      await viewer.updateComplete;
      return [before, read()];
    })()`);
    const now = { notes: [], pre: "the new text", href: null };
    assert.deepEqual(
      shown,
      [now, now],
      "the new content's text, before and after the old read ends",
    );
  });

  test("valid JSON nested 20,000 deep shows its outer 64 levels formatted, the rest as written", async () => {
    const content = "[".repeat(20_000) + "1" + "]".repeat(20_000);
    const view = await shown({ name: "deep.json", contentType: "application/json", content });
    assert.equal(view.region?.text, deepFormatted(20_000));
    assert.deepEqual(view.notes, []);
  });

  test("JSON that doesn't parse shows its raw text under a labelled note", async () => {
    const content = '{"id": "run-1", "status": complete,}';
    const view = await shown({ name: "broken.json", contentType: "application/json", content });
    assert.equal(view.notes.length, 1);
    assert.equal(view.notes[0].kind, "invalid");
    assert.equal(view.notes[0].label, "Invalid JSON, shown as text.");
    assert.match(view.notes[0].detail ?? "", /JSON/);
    assert.equal(view.region?.element, "pre");
    assert.equal(view.region?.text, content);
  });

  for (const [contentType, detail] of [
    ["application/zip", "application/zip isn't text."],
    ["application/octet-stream", "application/octet-stream isn't text."],
    ["", "It has no content type."],
    ["text", "text isn't text."],
  ]) {
    test(`${JSON.stringify(contentType)} with content that isn't text shows a labelled note in place of it`, async () => {
      const content = "\u0089PNG\r\n\u001a\n-the-bytes-";
      const view = await shown({ name: "chart.zip", contentType, content });
      assert.equal(view.region, null);
      assert.deepEqual(
        view.notes.map(({ kind, label }) => [kind, label]),
        [["unsupported", "This content type can't be shown."]],
      );
      assert.equal(view.notes[0].detail, detail);
      assert.ok(!JSON.stringify(view).includes("-the-bytes-"), "the content isn't shown");
    });
  }

  test("loading shows a status note and no content", async () => {
    const view = await shown({
      name: "summary.md",
      contentType: "text/markdown",
      content: "# stale",
      state: "loading",
    });
    assert.deepEqual(view.notes, [{ kind: "loading", label: "Loading…", detail: null }]);
    assert.equal(view.region, null);
    assert.deepEqual([view.name, view.type], ["summary.md", "text/markdown"]);
  });

  test("an error shows a labelled note with its message, and no content", async () => {
    const view = await shown({
      name: "summary.md",
      contentType: "text/markdown",
      content: "# stale",
      state: "error",
      message: "The pipeline returned 404 Not Found.",
    });
    assert.deepEqual(view.notes, [
      {
        kind: "error",
        label: "Couldn't load this artifact.",
        detail: "The pipeline returned 404 Not Found.",
      },
    ]);
    assert.equal(view.region, null);
  });

  test("viewOf gives each type's view and the content it takes", async () => {
    const results: Record<string, unknown> = await page.evaluate(`(async () => {
      const { viewOf } = await import("/dist/artifact-viewer.js");
      const types = ["text/markdown", "application/ld+json", "text/html; charset=utf-8",
        "Application/PDF", "image/png", "image/svg+xml", "audio/wav", "VIDEO/WEBM; codecs=vp9",
        "application/zip", "", "image", "image/png,text/html", "image/x y", "text/plain,x",
        "application/xhtml+xml", "Application/YAML", "application/json,x", "text/markdown,x"];
      return Object.fromEntries(types.map((type) => [type, viewOf(type)]));
    })()`);
    assert.deepEqual(results, {
      "text/markdown": { view: "markdown", content: "text" },
      "application/ld+json": { view: "json", content: "text" },
      "text/html; charset=utf-8": { view: "text", content: "text" },
      "Application/PDF": { view: "pdf", content: "blob" },
      "image/png": { view: "image", content: "blob" },
      "image/svg+xml": { view: "text", content: "text" },
      "audio/wav": { view: "audio", content: "blob" },
      "VIDEO/WEBM; codecs=vp9": { view: "video", content: "blob" },
      "application/zip": { view: "unknown", content: "blob" },
      "": { view: "unknown", content: "blob" },
      image: { view: "unknown", content: "blob" },
      "image/png,text/html": { view: "unknown", content: "blob" },
      "image/x y": { view: "unknown", content: "blob" },
      "text/plain,x": { view: "text", content: "text" },
      "application/xhtml+xml": { view: "text", content: "text" },
      "Application/YAML": { view: "text", content: "text" },
      "application/json,x": { view: "unknown", content: "blob" },
      "text/markdown,x": { view: "text", content: "text" },
    });
  });

  interface Native {
    element: string | null;
    src: string | null;
    created: { url: string; type: string; size: number } | null;
    given: { type: string; size: number };
    title: string | null;
    alt: string | null;
    label: string | null;
    notes: string[];
    frame: { width: number; height: number; scrolls: boolean };
    box: { width: number; height: number } | null;
    rem: number;
  }

  const native = async (
    fields: Record<string, unknown>,
    fixture: string,
    style = "",
  ): Promise<Native> =>
    page.evaluate(`(async () => {
      const fields = ${JSON.stringify(fields)};
      const blob = window.media[${JSON.stringify(fixture)}]();
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"), fields,
        { content: blob });
      viewer.style.cssText = ${JSON.stringify(style)};
      const before = window.urls.created.length;
      document.querySelector("main").replaceChildren(viewer);
      await viewer.updateComplete;
      const root = viewer.shadowRoot;
      const element = root.querySelector(".media");
      if (element?.localName === "img") await element.decode();
      if (element?.localName === "video" && element.readyState < 1) {
        await new Promise((resolve) => element.addEventListener("loadedmetadata", resolve,
          { once: true }));
      }
      const frame = root.querySelector(".frame");
      const box = element?.getBoundingClientRect();
      return {
        element: element?.localName ?? null,
        src: element?.getAttribute("src") ?? null,
        created: window.urls.created.slice(before).at(-1) ?? null,
        given: { type: blob.type, size: blob.size },
        title: element?.getAttribute("title") ?? null,
        alt: element?.getAttribute("alt") ?? null,
        label: element?.getAttribute("aria-label") ?? null,
        notes: [...root.querySelectorAll(".note")].map((note) => note.classList[1]),
        frame: { width: frame.clientWidth, height: frame.clientHeight,
          scrolls: frame.scrollHeight > frame.clientHeight || frame.scrollWidth > frame.clientWidth },
        box: box ? { width: box.width, height: box.height } : null,
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      };
    })()`);

  const madeFor = (view: Native, type: string) => {
    assert.match(view.src ?? "", /^blob:/);
    assert.equal(view.src, view.created?.url, "the src is the URL the viewer made");
    assert.deepEqual(
      [view.created?.type, view.created?.size],
      [type, view.given.size],
      "made from the given bytes, typed by the content type",
    );
    assert.deepEqual(view.notes, []);
  };

  test("application/pdf shows in an iframe, titled, the frame's width, tall, the viewer's frame unscrolled", async () => {
    const view = await native({ name: "summary.pdf", contentType: "application/pdf" }, "pdf");
    assert.equal(view.element, "iframe");
    madeFor(view, "application/pdf");
    assert.equal(view.title, "summary.pdf");
    assert.ok(Math.abs((view.box?.width ?? 0) - view.frame.width) <= 0.5, "the frame's width");
    assert.ok((view.box?.height ?? 0) >= 16 * view.rem, `${view.box?.height} tall`);
    assert.equal(view.frame.scrolls, false, "the viewer's frame doesn't scroll the iframe");
    assert.deepEqual(await regions().then((named) => named.map(({ name }) => name)), [
      "summary.pdf content",
    ]);
    const held = await native(
      { name: "summary.pdf", contentType: "application/pdf" },
      "pdf",
      "block-size: 12rem",
    );
    assert.ok((held.box?.height ?? 0) <= held.frame.height + 0.5, `${held.box?.height} tall`);
    assert.equal(held.frame.scrolls, false);
  });

  test("no view's object URL, opened as a document of its own, loads a Blob as a page", async () => {
    const opened: Record<string, { url: string | null; ran: boolean; type: string | null }> =
      await page.evaluate(`(async () => {
      const markup = "<script>parent.ran = true</script>";
      const page = () => new Blob([markup], { type: "text/html" });
      const binary = () => new Blob(["\\0" + markup], { type: "text/html" });
      const open = async (url) => {
        window.ran = false;
        const frame = document.createElement("iframe");
        frame.src = url;
        const loaded = new Promise((resolve) => frame.addEventListener("load", resolve));
        document.body.append(frame);
        await Promise.race([loaded, new Promise((resolve) => setTimeout(resolve, 1000))]);
        frame.remove();
        return { url, ran: window.ran, type: (await fetch(url)).headers.get("content-type") };
      };
      const opened = { control: await open(URL.createObjectURL(page())) };
      for (const [contentType, blob] of [["application/pdf; name=x", page],
        ["image/png", page], ["audio/wav", page], ["video/webm", page], ["image/svg+xml", page],
        ["application/xhtml+xml", page], ["text/html", page], ["application/zip", page],
        ["image/png,text/html", page], ["application/zip, binary", binary],
        ["image/png,text/html, binary", binary]]) {
        window.ran = false;
        const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
          { name: "x", contentType: contentType.replace(", binary", ""), content: blob() });
        document.querySelector("main").replaceChildren(viewer);
        await viewer.updateComplete;
        const root = viewer.shadowRoot;
        const url = root.querySelector(".media")?.getAttribute("src") ??
          root.querySelector(".download")?.getAttribute("href");
        opened[contentType] = url ? await open(url) : { url: null, ran: window.ran, type: null };
      }
      return opened;
    })()`);
    assert.deepEqual(
      [opened.control.ran, opened.control.type],
      [true, "text/html"],
      "a page's own URL runs",
    );
    for (const [contentType, type] of [
      ["application/pdf; name=x", "application/pdf"],
      ["image/png", "image/png"],
      ["audio/wav", "audio/wav"],
      ["video/webm", "video/webm"],
      ["application/zip, binary", "application/octet-stream"],
      ["image/png,text/html, binary", "application/octet-stream"],
    ]) {
      const { url, ran, type: served } = opened[contentType];
      assert.match(url ?? "", /^blob:/, `${contentType} shows a URL`);
      assert.deepEqual([ran, served], [false, type], `${contentType}'s URL is no page`);
    }
    for (const contentType of [
      "image/svg+xml",
      "application/xhtml+xml",
      "text/html",
      "application/zip",
      "image/png,text/html",
    ]) {
      assert.deepEqual(opened[contentType], { url: null, ran: false, type: null }, contentType);
    }
  });

  test("image/* shows in an img, its alt the name, at its natural size, never upscaled, narrowed with its aspect", async () => {
    const view = await native(
      { name: "chart.png", contentType: "image/png" },
      "png",
      "inline-size: 40rem",
    );
    assert.equal(view.element, "img");
    madeFor(view, "image/png");
    assert.equal(view.alt, "chart.png");
    assert.deepEqual(view.box, { width: 160, height: 90 }, "its natural size, the blob decoded");
    const narrow = await native(
      { name: "chart.png", contentType: "image/png" },
      "png",
      "inline-size: 100px",
    );
    assert.ok((narrow.box?.width ?? 0) <= narrow.frame.width + 0.5, "no wider than the frame");
    const ratio = (narrow.box?.height ?? 0) / (narrow.box?.width ?? 1);
    assert.ok(Math.abs(ratio - 90 / 160) < 0.02, `its aspect, ${ratio}`);
    assert.equal(narrow.frame.scrolls, false);
  });

  test("audio/* shows in a native audio with controls, labelled, the frame's width", async () => {
    const view = await native({ name: "silence.wav", contentType: "audio/wav" }, "wav");
    assert.equal(view.element, "audio");
    madeFor(view, "audio/wav");
    assert.equal(view.label, "silence.wav");
    assert.ok(Math.abs((view.box?.width ?? 0) - view.frame.width) <= 0.5, "the frame's width");
    const controls = await page.evaluate(
      `document.querySelector("sl-artifact-viewer").shadowRoot.querySelector("audio").controls`,
    );
    assert.equal(controls, true);
  });

  test("video/* shows in a native video with controls, labelled, the frame's width at its aspect", async () => {
    const view = await native({ name: "clip.webm", contentType: "video/webm" }, "webm");
    assert.equal(view.element, "video");
    madeFor(view, "video/webm");
    assert.equal(view.label, "clip.webm");
    assert.ok(Math.abs((view.box?.width ?? 0) - view.frame.width) <= 0.5, "the frame's width");
    const ratio = (view.box?.height ?? 0) / (view.box?.width ?? 1);
    assert.ok(Math.abs(ratio - 36 / 64) < 0.02, `its aspect, ${ratio}`);
  });

  for (const noHeader of [false, true]) {
    test(`a native view's frame is the region named for the artifact${noHeader ? ", with noHeader, no header and no gap" : ""}`, async () => {
      const view = await native({ name: "chart.png", contentType: "image/png", noHeader }, "png");
      assert.equal(view.element, "img");
      const box: { header: boolean; frameTop: number } = await page.evaluate(`(() => {
        const viewer = document.querySelector("sl-artifact-viewer");
        const root = viewer.shadowRoot;
        return { header: root.querySelector("header") !== null,
          frameTop: root.querySelector(".frame").getBoundingClientRect().top -
            viewer.getBoundingClientRect().top };
      })()`);
      assert.equal(box.header, !noHeader);
      if (noHeader)
        assert.ok(Math.abs(box.frameTop) <= 0.5, `the frame starts ${box.frameTop} down`);
      const named = await regions();
      assert.deepEqual(
        named.map(({ name }) => name),
        ["chart.png content"],
      );
    });
  }

  test("the viewer revokes its URL as the content changes and as it disconnects, and makes one again as it reconnects", async () => {
    const {
      steps,
      served,
    }: { steps: { src: string | null; revoked: string[]; created: string[] }[]; served: string[] } =
      await page.evaluate(`(async () => {
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "chart.png", contentType: "image/png", content: window.media.png() });
      const main = document.querySelector("main");
      main.replaceChildren();
      const steps = [];
      let created = window.urls.created.length;
      let revoked = window.urls.revoked.length;
      const step = async (change) => {
        await change();
        await viewer.updateComplete;
        steps.push({
          src: viewer.shadowRoot.querySelector(".media")?.getAttribute("src") ?? null,
          created: window.urls.created.slice(created).map(({ url }) => url),
          revoked: window.urls.revoked.slice(revoked),
        });
        created = window.urls.created.length;
        revoked = window.urls.revoked.length;
      };
      await step(() => main.replaceChildren(viewer));
      await step(() => { viewer.content = window.media.png(); });
      await step(() => viewer.remove());
      await step(() => main.append(viewer));
      await step(() => { viewer.contentType = "image/webp"; });
      await step(() => { viewer.content = ""; });
      const served = await Promise.all(steps.flatMap(({ revoked }) => revoked).map((url) =>
        fetch(url).then(() => url, () => null)));
      return { steps, served: served.filter(Boolean) };
    })()`);
    const [mounted, changed, removed, restored, retyped, cleared] = steps;
    assert.equal(mounted.created.length, 1, "connected, one URL is made");
    assert.equal(mounted.src, mounted.created[0]);
    assert.deepEqual(mounted.revoked, []);
    assert.deepEqual(
      changed.revoked,
      [mounted.src],
      "the old URL is revoked as the content changes",
    );
    assert.deepEqual(changed.created, [changed.src]);
    assert.deepEqual(removed.revoked, [changed.src], "disconnecting revokes it");
    assert.deepEqual(removed.created, []);
    assert.equal(restored.created.length, 1, "reconnecting makes one again");
    assert.equal(restored.src, restored.created[0]);
    assert.deepEqual(restored.revoked, []);
    assert.deepEqual(retyped.revoked, [restored.src], "a new type is a new URL");
    assert.deepEqual(retyped.created, [retyped.src]);
    assert.deepEqual(cleared.revoked, [retyped.src], "no Blob, no URL");
    assert.deepEqual(cleared.created, []);
    assert.equal(cleared.src, null);
    assert.deepEqual(served, [], "no URL revoked is still served");
  });

  test("a native type with no Blob yet shows the loading note; loading and error take no Blob's element", async () => {
    const view: { kinds: string[]; media: boolean }[] = await page.evaluate(`(async () => {
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "summary.pdf", contentType: "application/pdf" });
      document.querySelector("main").replaceChildren(viewer);
      const read = async (fields) => {
        Object.assign(viewer, fields);
        await viewer.updateComplete;
        const root = viewer.shadowRoot;
        return { kinds: [...root.querySelectorAll(".note")].map((note) => note.classList[1]),
          media: root.querySelector(".media") !== null };
      };
      return [
        await read({}),
        await read({ content: "%PDF-1.4" }),
        await read({ content: window.media.pdf(), state: "loading" }),
        await read({ state: "error", message: "gone" }),
        await read({ state: "ready", content: new Blob([], { type: "application/pdf" }) }),
      ];
    })()`);
    assert.deepEqual(view, [
      { kinds: ["loading"], media: false },
      { kinds: ["loading"], media: false },
      { kinds: ["loading"], media: false },
      { kinds: ["error"], media: false },
      { kinds: ["empty"], media: false },
    ]);
  });

  test("text/html shows as text, string or Blob, never in an iframe", async () => {
    const view: { pre: string | null; iframe: boolean; notes: string[]; made: number }[] =
      await page.evaluate(`(async () => {
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
        { name: "page.html", contentType: "text/html" });
      document.querySelector("main").replaceChildren(viewer);
      const read = async (content) => {
        const before = window.urls.created.length;
        viewer.content = content;
        await viewer.updateComplete;
        const root = viewer.shadowRoot;
        return { pre: root.querySelector("pre")?.textContent ?? null,
          iframe: root.querySelector("iframe") !== null,
          notes: [...root.querySelectorAll(".note")].map((note) => note.classList[1]),
          made: window.urls.created.length - before };
      };
      const html = "<h1>Hi</h1><script>window.pwned = 1</script>";
      return [await read(html), await read(new Blob([html], { type: "text/html" }))];
    })()`);
    assert.deepEqual(view, [
      { pre: "<h1>Hi</h1><script>window.pwned = 1</script>", iframe: false, notes: [], made: 0 },
      { pre: null, iframe: false, notes: ["empty"], made: 0 },
    ]);
  });

  test("a type it can't show, given a Blob, offers a link that downloads it under its name", async () => {
    const view: {
      href: string | null;
      download: string | null;
      text: string | null;
      created: { url: string; type: string; size: number };
      detail: string | null;
    } = await page.evaluate(`(async () => {
      const viewer = Object.assign(document.createElement("sl-artifact-viewer"), {
        name: "bundle.zip", contentType: "application/zip",
        content: window.media.png(),
      });
      document.querySelector("main").replaceChildren(viewer);
      await viewer.updateComplete;
      const link = viewer.shadowRoot.querySelector(".note a");
      return { href: link?.getAttribute("href") ?? null, download: link?.getAttribute("download") ?? null,
        text: link?.textContent.trim() ?? null, created: window.urls.created.at(-1),
        detail: viewer.shadowRoot.querySelector(".detail")?.textContent ?? null };
    })()`);
    assert.match(view.href ?? "", /^blob:/);
    assert.equal(view.href, view.created.url);
    assert.deepEqual([view.created.type, view.created.size], ["application/octet-stream", 167]);
    assert.equal(view.download, "bundle.zip");
    assert.equal(view.text, "Download bundle.zip");
    assert.equal(view.detail, "application/zip isn't text.");
  });

  test("the attributes set the name, content type, and state", async () => {
    const view = await page.evaluate(`(async () => {
      const main = document.querySelector("main");
      main.innerHTML =
        '<sl-artifact-viewer name="a.json" content-type="application/json" content="[1,2]"></sl-artifact-viewer>';
      const viewer = main.firstElementChild;
      await viewer.updateComplete;
      const before = viewer.shadowRoot.querySelector("pre").textContent;
      viewer.state = "loading";
      await viewer.updateComplete;
      return { before, reflected: viewer.getAttribute("state") };
    })()`);
    assert.deepEqual(view, { before: "[\n  1,\n  2\n]", reflected: "loading" });
  });

  test("the scrolling region is reached by Tab and named for the artifact, and keys scroll it", async () => {
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    const content = Array.from({ length: 200 }, (_, i) => `line ${i + 1}`).join("\n");
    const view = await shown({ name: "run.log", contentType: "text/plain", content });
    assert.deepEqual([view.region?.tabindex, view.region?.label], ["0", "run.log content"]);
    const before: { host: number; rem: number; scrolls: boolean } = await page.evaluate(`(() => {
      const start = document.querySelector("main").insertBefore(
        document.createElement("button"), document.querySelector("sl-artifact-viewer"));
      start.focus();
      const viewer = document.querySelector("sl-artifact-viewer");
      viewer.style.blockSize = "16rem";
      const region = viewer.shadowRoot.querySelector(".body");
      return {
        host: viewer.getBoundingClientRect().height,
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
        scrolls: region.scrollHeight > region.clientHeight,
      };
    })()`);
    assert.ok(before.scrolls, "the region scrolls");
    assert.ok(Math.abs(before.host - 16 * before.rem) <= 0.5, `the viewer is ${before.host} tall`);
    const press = async (key: string, code: string, windowsVirtualKeyCode: number) => {
      for (const type of ["keyDown", "keyUp"]) {
        await page.cdp("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode });
      }
    };
    await press("Tab", "Tab", 9);
    await press("PageDown", "PageDown", 34);
    await press("ArrowDown", "ArrowDown", 40);
    const after: { focused: boolean; scrollTop: number } =
      await page.evaluate(`new Promise((resolve) => setTimeout(() => {
      const viewer = document.querySelector("sl-artifact-viewer");
      const region = viewer.shadowRoot.querySelector(".body");
      resolve({
        focused: viewer.shadowRoot.activeElement === region && region.matches(":focus-visible"),
        scrollTop: region.scrollTop,
      });
    }, 500))`);
    assert.equal(after.focused, true, "Tab focuses the region, focus-visible");
    assert.ok(after.scrollTop > 0, `the keys scrolled the region to ${after.scrollTop}`);
  });

  test("scrolled to its end, the region shows its padding past the content, in each view", async () => {
    const long = Array.from({ length: 40 }, (_, i) => `line ${i + 1} ${"x".repeat(60)}end`).join(
      "\n",
    );
    const cases = [
      { contentType: "text/plain", content: long },
      { contentType: "application/json", content: JSON.stringify({ line: "y".repeat(80) }) },
      { contentType: "text/markdown", content: "```\n" + long + "\n```" },
    ];
    for (const fields of cases) {
      await shown({ name: "wide", ...fields });
      await page.evaluate(`document.documentElement.setAttribute("data-code-lines", "scroll")`);
      const gaps: { scrolled: boolean; inline: number; block: number } =
        await page.evaluate(`(() => {
        const viewer = document.querySelector("sl-artifact-viewer");
        viewer.style.inlineSize = "12rem";
        viewer.style.maxBlockSize = "10rem";
        const region = viewer.shadowRoot.querySelector(".body");
        region.scrollLeft = region.scrollWidth;
        region.scrollTop = region.scrollHeight;
        const box = region.getBoundingClientRect();
        const edge = {
          right: box.left + region.clientLeft + region.clientWidth,
          bottom: box.top + region.clientTop + region.clientHeight,
        };
        const code = region.querySelector(".document pre");
        let end;
        if (code) {
          end = code.getBoundingClientRect();
        } else {
          const range = document.createRange();
          range.selectNodeContents(region.querySelector(".content"));
          end = range.getBoundingClientRect();
        }
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        return {
          scrolled: region.scrollLeft > 0,
          inline: (edge.right - end.right) / rem,
          block: (edge.bottom - end.bottom) / rem,
        };
      })()`);
      await page.evaluate(`document.documentElement.removeAttribute("data-code-lines")`);
      const where = fields.contentType;
      assert.ok(gaps.scrolled, `${where}: the region scrolls sideways`);
      assert.ok(gaps.inline >= 0.5, `${where}: ${gaps.inline}rem past the content's inline end`);
      assert.ok(gaps.block >= 0.5, `${where}: ${gaps.block}rem past the content's block end`);
    }
  });

  const laidOut = async (
    fields: Record<string, unknown>,
  ): Promise<{
    header: boolean;
    headerTop: number | null;
    frameTop: number;
    regions: string[];
  }> => {
    await shown(fields);
    const box: { header: boolean; headerTop: number | null; frameTop: number } =
      await page.evaluate(`(() => {
      const viewer = document.querySelector("sl-artifact-viewer");
      const root = viewer.shadowRoot;
      const top = viewer.getBoundingClientRect().top;
      const header = root.querySelector("header");
      return {
        header: header !== null && header.checkVisibility(),
        headerTop: header && header.getBoundingClientRect().top - top,
        frameTop: root.querySelector(".frame").getBoundingClientRect().top - top,
      };
    })()`);
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const regions = nodes
      .filter((node) => !node.ignored && node.role?.value === "region")
      .map((node) => node.name?.value ?? "");
    return { ...box, regions };
  };

  for (const contentType of ["text/markdown", "application/json", "text/plain"]) {
    test(`${contentType}: with noHeader, no header shows, the region keeps its name, and the frame starts where the header did`, async () => {
      const fields = { name: "notes.md", contentType, content: "[1]" };
      const headed = await laidOut(fields);
      assert.equal(headed.header, true, "without noHeader, the header shows");
      assert.ok(headed.frameTop > 0, `without noHeader, the frame sits ${headed.frameTop} below`);
      assert.deepEqual(headed.regions, ["notes.md content"]);
      const bare = await laidOut({ ...fields, noHeader: true });
      assert.equal(bare.header, false, "no header renders");
      assert.equal(bare.headerTop, null, "no header element");
      assert.ok(
        Math.abs(bare.frameTop - (headed.headerTop ?? NaN)) <= 0.5,
        `the frame's top, ${bare.frameTop}, is the header's, ${headed.headerTop}`,
      );
      assert.deepEqual(bare.regions, headed.regions, "the region's accessible name is unchanged");
    });
  }

  const regions = async (): Promise<{ name: string; description: string; text: string }[]> => {
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const byId = new Map(nodes.map((node) => [node.nodeId, node]));
    const text = (node: AXNode): string[] =>
      node.role?.value === "StaticText"
        ? [node.name?.value ?? ""]
        : (node.childIds ?? []).flatMap((id) => {
            const child = byId.get(id);
            return child ? text(child) : [];
          });
    return nodes
      .filter((node) => !node.ignored && node.role?.value === "region")
      .map((node) => ({
        name: node.name?.value ?? "",
        description: node.description?.value ?? "",
        text: text(node).join(" "),
      }));
  };

  const states: {
    state: string;
    fields: Record<string, unknown>;
    holds: string[];
    description: RegExp;
  }[] = [
    {
      state: "loading",
      fields: { contentType: "text/markdown", content: "# stale", state: "loading" },
      holds: ["Loading…"],
      description: /^$/,
    },
    {
      state: "error",
      fields: {
        contentType: "text/markdown",
        state: "error",
        message: "The pipeline returned 404.",
      },
      holds: ["Couldn't load this artifact.", "The pipeline returned 404."],
      description: /^$/,
    },
    {
      state: "invalid JSON",
      fields: { contentType: "application/json", content: '{"id": run-1}' },
      holds: ['{"id": run-1}'],
      description: /^Invalid JSON, shown as text\. .*JSON/,
    },
    {
      state: "unsupported",
      fields: { contentType: "application/zip", content: "PK\u0003\u0004-the-bytes-" },
      holds: ["This content type can't be shown.", "application/zip isn't text."],
      description: /^$/,
    },
    {
      state: "empty",
      fields: { contentType: "text/plain", content: "" },
      holds: ["This artifact is empty."],
      description: /^$/,
    },
  ];
  for (const { state, fields, holds, description } of states) {
    test(`${state}: the state's container is named for the artifact, with noHeader or without, and noHeader leaves no header and no gap`, async () => {
      for (const noHeader of [false, true]) {
        const where = `${state}${noHeader ? ", noHeader" : ""}`;
        const box = await laidOut({ name: "report.md", ...fields, noHeader });
        assert.equal(box.header, !noHeader, `${where}: a header unless noHeader`);
        if (noHeader) {
          assert.equal(box.headerTop, null, `${where}: no header element`);
          assert.ok(
            Math.abs(box.frameTop) <= 0.5,
            `${where}: the frame starts ${box.frameTop} down`,
          );
        }
        const named = await regions();
        assert.deepEqual(
          named.map(({ name }) => name),
          ["report.md content"],
          `${where}: one region, named for the artifact`,
        );
        for (const part of holds) {
          assert.ok(named[0].text.includes(part), `${where}: "${named[0].text}" holds "${part}"`);
        }
        assert.match(named[0].description, description, `${where}: its description`);
      }
    });
  }

  test("the no-header attribute sets noHeader, and noHeader reflects to it", async () => {
    const view = await page.evaluate(`(async () => {
      const main = document.querySelector("main");
      main.innerHTML =
        '<sl-artifact-viewer no-header name="a.json" content-type="application/json" content="[1]"></sl-artifact-viewer>';
      const viewer = main.firstElementChild;
      await viewer.updateComplete;
      const read = () => ({
        noHeader: viewer.noHeader,
        attribute: viewer.hasAttribute("no-header"),
        header: viewer.shadowRoot.querySelector("header") !== null,
      });
      const set = read();
      viewer.noHeader = false;
      await viewer.updateComplete;
      return { set, cleared: read() };
    })()`);
    assert.deepEqual(view, {
      set: { noHeader: true, attribute: true, header: false },
      cleared: { noHeader: false, attribute: false, header: true },
    });
  });

  test("the viewer sends no event as its properties change", async () => {
    const sent: string[] = await page.evaluate(`(async () => {
      const viewer = document.querySelector("main").appendChild(
        document.createElement("sl-artifact-viewer"));
      const sent = [];
      const original = viewer.dispatchEvent.bind(viewer);
      viewer.dispatchEvent = (event) => (sent.push(event.type), original(event));
      for (const fields of [
        { name: "a.md", contentType: "text/markdown", content: "# a" },
        { state: "loading" },
        { state: "error", message: "gone" },
        { state: "ready", contentType: "application/json", content: "{" },
      ]) {
        Object.assign(viewer, fields);
        await viewer.updateComplete;
      }
      return sent;
    })()`);
    assert.deepEqual(sent, []);
  });
});

interface Seen {
  views: { label: string; checked: boolean; disabled: boolean }[];
  button: string | null;
  frame: { sandbox: string | null; referrer: string; title: string } | null;
  image: string | null;
  source: string | null;
  notes: string[];
}

const button = `[...viewer.shadowRoot.querySelectorAll(".scripts [aria-hidden=false]")]
  .map((label) => label.textContent).join() || null`;

describe("artifact viewer, rendering HTML and SVG", { timeout: 120_000 }, () => {
  let outside: HttpServer;
  let away: string;
  let heard: string[] = [];
  let server: Server;
  let browser: Browser;
  let page: Page;
  let unguarded: Page;

  const open = async (policy: string): Promise<Page> => {
    const opened = await browser.open(
      `${server.origin}/test/fixtures/components.html?policy=${encodeURIComponent(policy)}`,
    );
    await opened.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await opened.evaluate(`window.verdict.then(async () => {
      await import("/dist/artifact-viewer.js");
      window.told = [];
      addEventListener("message", ({ data }) => window.told.push(data));
      window.settled = async () => {
        await viewer.updateComplete;
        await new Promise((resolve) => setTimeout(resolve, 60));
      };
      window.show = async (fields, style = "") => {
        window.told.length = 0;
        window.viewer = Object.assign(document.createElement("sl-artifact-viewer"),
          { name: "page.html", contentType: "text/html", preview: true }, fields);
        viewer.style.cssText = style;
        document.querySelector("main").replaceChildren(viewer);
        await settled();
      };
      window.seen = () => {
        const root = viewer.shadowRoot;
        const frame = root.querySelector("iframe");
        return {
          views: [...root.querySelectorAll(".view")].map((view) => ({
            label: view.textContent.trim(),
            checked: view.querySelector("input").checked,
            disabled: view.querySelector("input").disabled,
          })),
          button: ${button},
          frame: frame && { sandbox: frame.getAttribute("sandbox"),
            referrer: frame.referrerPolicy, title: frame.title },
          image: root.querySelector("img")?.alt ?? null,
          source: root.querySelector("pre")?.textContent ?? null,
          notes: [...root.querySelectorAll(".note .label")].map((label) => label.textContent),
        };
      };
      window.pick = async (label) => {
        [...viewer.shadowRoot.querySelectorAll(".view")]
          .find((view) => view.textContent.trim() === label).querySelector("input").click();
        await settled();
      };
      window.toggle = async () => {
        viewer.shadowRoot.querySelector(".scripts").click();
        await settled();
      };
    })`);
    return opened;
  };

  before(async () => {
    outside = createServer((request, response) => {
      heard.push(new URL(request.url!, "http://outside").pathname.slice(1));
      response.writeHead(204).end();
    });
    outside.on("upgrade", (request, socket) => {
      heard.push(request.url!.slice(1));
      socket.destroy();
    });
    await new Promise<void>((resolve) => outside.listen(0, "127.0.0.1", resolve));
    away = `http://127.0.0.1:${(outside.address() as AddressInfo).port}`;
    server = await serve({
      ...served,
      handler(request, response) {
        const policy = new URL(request.url!, "http://host").searchParams.get("policy");
        if (policy) response.setHeader("content-security-policy", policy);
        return served.handler!(request, response);
      },
    });
    browser = await launch();
    page = await open("frame-src 'none'");
    unguarded = await open("");
  });
  after(async () => {
    await page?.close();
    await unguarded?.close();
    await browser?.close();
    await server?.stop();
    await new Promise((resolve) => outside?.close(resolve));
  });

  const show = async (
    content: string,
    fields: Record<string, unknown> = {},
    { on = page, style = "", run = false } = {},
  ): Promise<Seen> => {
    heard = [];
    await on.evaluate(
      `show(${JSON.stringify({ content, ...fields })}, ${JSON.stringify(style)})
        .then(() => ${run} && toggle())`,
    );
    return on.evaluate("seen()");
  };

  const seen = (): Promise<Seen> => page.evaluate("seen()");

  const inside = async (expression: string, on = page) => {
    const { frameTree } = await on.cdp("Page.getFrameTree", {});
    const { executionContextId } = await on.cdp("Page.createIsolatedWorld", {
      frameId: frameTree.childFrames[0].frame.id,
    });
    const { result, exceptionDetails } = await on.cdp("Runtime.evaluate", {
      contextId: executionContextId,
      expression,
      returnByValue: true,
    });
    assert.equal(exceptionDetails, undefined, `${expression}: ${result.description}`);
    return result.value;
  };

  const click = async (selector: string, on = page) => {
    const { x, y } = await on.evaluate(`(() => {
      const box = viewer.shadowRoot.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await on.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    }
    await on.evaluate("settled()");
  };

  const press = async (
    key: string,
    windowsVirtualKeyCode: number,
    { text, modifiers = 0 }: { text?: string; modifiers?: number } = {},
  ) => {
    const pressed = { key, code: key, windowsVirtualKeyCode, modifiers };
    await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...pressed, text });
    await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...pressed });
    await page.evaluate("settled()");
  };

  const ran = "<script>parent.postMessage('ran', '*')</script>";
  const svg = (attributes: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><circle cx="9" cy="9" r="9"/></svg>`;
  const SWITCH = [
    { label: "Preview", checked: true, disabled: false },
    { label: "Source", checked: false, disabled: false },
  ];

  test("without preview, HTML and SVG show their source, with no switch", async () => {
    for (const [contentType, content] of [
      ["text/html", `<h1>Hi</h1>${ran}`],
      ["image/svg+xml", svg("")],
    ]) {
      assert.deepEqual(await show(content, { contentType, preview: false }), {
        views: [],
        button: null,
        frame: null,
        image: null,
        source: content,
        notes: [],
      });
    }
  });

  test("the preview attribute sets preview, and preview reflects to it", async () => {
    const states = await page.evaluate(`(async () => {
      document.querySelector("main").innerHTML =
        '<sl-artifact-viewer preview content-type="text/html" content="<p>hi"></sl-artifact-viewer>';
      window.viewer = document.querySelector("sl-artifact-viewer");
      await settled();
      const set = [viewer.preview, seen().frame !== null];
      viewer.preview = false;
      await settled();
      return [set, [viewer.hasAttribute("preview"), seen().frame !== null]];
    })()`);
    assert.deepEqual(states, [
      [true, true],
      [false, false],
    ]);
  });

  for (const [contentType, rendered] of [
    ["text/html", true],
    ["Text/HTML; charset=utf-8", true],
    ["application/xhtml+xml", false],
    ["application/xml", false],
    ["text/html,x", false],
    ["text/plain", false],
  ] as const) {
    test(`with preview, ${contentType} ${rendered ? "renders" : "shows its source, with no switch"}`, async () => {
      const view = await show("<h1>Hi</h1>", { contentType });
      assert.deepEqual(view.views, rendered ? SWITCH : []);
      assert.deepEqual(
        view.frame,
        rendered ? { sandbox: "", referrer: "no-referrer", title: "page.html" } : null,
      );
      assert.equal(view.source, rendered ? null : "<h1>Hi</h1>");
    });
  }

  test("a page fills the room a tall host gives, and shrinks to a short one's", async () => {
    for (const [style, least, most] of [
      ["block-size: 60rem", 55, 60],
      ["block-size: 12rem", 6, 12],
    ] as const) {
      await show("<h1>Hi</h1>", {}, { style });
      const { height, width, frame, rem } = await page.evaluate(`(() => {
        const box = viewer.shadowRoot.querySelector("iframe").getBoundingClientRect();
        const frame = viewer.shadowRoot.querySelector(".frame");
        return { height: box.height, width: box.width, frame: [frame.clientWidth, frame.clientHeight],
          rem: parseFloat(getComputedStyle(document.documentElement).fontSize) };
      })()`);
      assert.ok(height >= least * rem && height <= most * rem, `${style}: ${height} tall`);
      assert.deepEqual([Math.round(width), Math.round(height)], frame, `${style}: it fills`);
    }
  });

  const POLICY =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; " +
    "media-src data: blob:; base-uri 'none'; form-action 'none'";

  for (const [what, wrap] of [
    ["nothing around it", (body) => body],
    [
      "its own loose policy and base",
      (body, url) =>
        `<meta http-equiv="Content-Security-Policy" content="default-src * 'unsafe-inline'"><base href="${url}/">${body}`,
    ],
    ["an early </head>", (body) => `</head>${body}`],
    [
      "a BOM, a doctype, and a title",
      (body) =>
        `\uFEFF<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`,
    ],
    [
      "an XHTML prolog",
      (body) =>
        `<?xml version="1.0"?><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" ` +
        `"http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html><body>${body}</body></html>`,
    ],
    ["a comment left open", (body) => `${body}<!-- `],
    ["a comment's end", (body) => `-->${body}`],
    ["an attribute's and a tag's end", (body) => `'>"></meta></title></style>${body}`],
  ] as [string, (body: string, url: string) => string][]) {
    test(`the policy leads the page, in standards mode, with ${what}`, async () => {
      for (const run of [false, true]) {
        await show(wrap(`<img src="${away}/img"><img src="img">${ran}`, away), {}, { run });
        const [mode, base, policy, title] = await inside(`[
          document.compatMode,
          document.baseURI,
          document.head.children[1].content,
          document.body.firstChild?.data?.startsWith("\\uFEFF") ?? false,
        ]`);
        assert.deepEqual([mode, base, title], ["CSS1Compat", "about:srcdoc", false]);
        assert.equal(policy, run ? `${POLICY}; script-src 'unsafe-inline' 'unsafe-eval'` : POLICY);
        assert.deepEqual(await page.evaluate("told"), run ? ["ran"] : []);
        assert.deepEqual(heard, []);
      }
    });
  }

  test("the policy leads the page where a parsed document's own names give way to its elements', as in Firefox", async () => {
    const reachable = `<img src="${away}/img"><style>html { background: url("${away}/background"); }</style>`;
    await unguarded.evaluate(`(() => {
      const parse = DOMParser.prototype.parseFromString;
      window.restoreParser = () => { DOMParser.prototype.parseFromString = parse; };
      DOMParser.prototype.parseFromString = function (...given) {
        const parsed = parse.apply(this, given);
        for (const element of parsed.querySelectorAll("form[name], img[name], iframe[name]"))
          Object.defineProperty(parsed, element.getAttribute("name"), { value: element });
        return parsed;
      };
    })()`);
    try {
      for (const taken of [
        `<form name="head"></form>`,
        `<img name="head">`,
        `<form name="documentElement">${reachable}</form>`,
        `<iframe name="querySelectorAll"></iframe>`,
        `<img name="firstElementChild"><form name="createElement"></form><img name="body">`,
      ]) {
        for (const run of [false, true]) {
          await show(`${reachable}${taken}${ran}`, {}, { on: unguarded, run });
          assert.deepEqual(heard, [], `${taken}, scripts ${run ? "on" : "off"}`);
          assert.equal(
            await inside("document.head.children[1].content", unguarded),
            run ? `${POLICY}; script-src 'unsafe-inline' 'unsafe-eval'` : POLICY,
            taken,
          );
        }
      }
    } finally {
      await unguarded.evaluate("restoreParser()");
    }
  });

  test("a form whose fields take its own names still renders, its handler offering Run scripts", async () => {
    const fields = ["getAttributeNames", "getAttribute", "localName", "remove"]
      .map((name) => `<input name="${name}">`)
      .join("");
    const view = await show(`<form onclick="1">${fields}</form>`);
    assert.deepEqual([view.button, view.frame?.sandbox], ["Run scripts", ""]);
    assert.equal(await inside(`document.querySelectorAll("input").length`), 4);
  });

  test("a page with nothing to hold back is given as it is written", async () => {
    await show("<pre>\n\nafter a blank line</pre>");
    assert.equal(await inside(`document.querySelector("pre").textContent`), "\nafter a blank line");
  });

  const loads: Record<string, (url: string) => string> = {
    image: (url) => `<img src="${url}">`,
    srcset: (url) => `<img srcset="${url} 1x">`,
    sheet: (url) => `<link rel="stylesheet" href="${url}">`,
    import: (url) => `<style>@import url("${url}");</style>`,
    background: (url) => `<style>html { background: url("${url}"); }</style>`,
    font: (url) =>
      `<style>@font-face { font-family: f; src: url("${url}"); }</style><p style="font-family: f">x`,
    script: (url) => `<script src="${url}"></script>`,
    frame: (url) => `<iframe src="${url}"></iframe>`,
    object: (url) => `<object data="${url}"></object>`,
    embed: (url) => `<embed src="${url}">`,
    video: (url) => `<video src="${url}" preload="auto"></video>`,
    poster: (url) => `<video poster="${url}"></video>`,
    svgImage: (url) => `<svg><image href="${url}"/></svg>`,
    preload: (url) => `<link rel="preload" as="image" href="${url}">`,
    prefetch: (url) => `<link rel="prefetch" href="${url}">`,
    fetch: (url) => `<script>fetch("${url}").catch(() => {})</script>`,
    xhr: (url) =>
      `<script>{ const r = new XMLHttpRequest(); r.open("GET", "${url}"); r.send(); }</script>`,
    beacon: (url) => `<script>navigator.sendBeacon("${url}")</script>`,
    socket: (url) => `<script>new WebSocket("${url.replace("http", "ws")}")</script>`,
    events: (url) => `<script>new EventSource("${url}")</script>`,
    module: (url) => `<script type="module">import("${url}").catch(() => {})</script>`,
    inserted: (url) => `<script>document.head.append(Object.assign(
      document.createElement("script"), { src: "${url}" }))</script>`,
    nested: (url) => `<iframe srcdoc="<script>fetch('${url}')</script>"></iframe>`,
  };
  const loading = () =>
    Object.entries(loads)
      .map(([name, way]) => way(`${away}/${name}`))
      .join("\n");

  test("nothing outside a page loads, its scripts off or on, though every way is heard from an unsealed page", async () => {
    for (const run of [false, true]) {
      const view = await show(`${loading()}${ran}`, {}, { on: unguarded, run });
      assert.equal(view.frame?.sandbox, run ? "allow-scripts allow-forms" : "");
      await unguarded.evaluate("new Promise((resolve) => setTimeout(resolve, 300))");
      assert.deepEqual(await unguarded.evaluate("told"), run ? ["ran"] : []);
      assert.deepEqual(heard, [], `scripts ${run ? "on" : "off"}`);
    }
    await unguarded.evaluate(`(async () => {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.srcdoc = ${JSON.stringify(loading())};
      document.querySelector("main").replaceChildren(frame);
      await new Promise((resolve) => setTimeout(resolve, 800));
    })()`);
    assert.deepEqual([...new Set(heard)].sort(), Object.keys(loads).sort());
  });

  const remade = (markup: string) =>
    `<form><math><mtext></form><form><mglyph><style></math>${markup}`;

  for (const [what, page] of [
    ["in the page", (link) => `${link}<body>${link}`],
    ["in a nested page", (link) => `<iframe srcdoc='${link}'></iframe>`],
    [
      "in a page nested twice",
      (link) =>
        `<iframe srcdoc="<iframe srcdoc='${link.replaceAll('"', "&amp;quot;")}'></iframe>"></iframe>`,
    ],
    ["that is text until the page is written out and read again", (link) => remade(link)],
  ] as [string, (link: string) => string][]) {
    test(`a page keeps no link element ${what}, which could open a connection the policy doesn't govern`, async () => {
      await show(`<a href="/">x</a>${page(`<link rel="preconnect" href="${away}">`)}`);
      const left = await inside(`(() => {
        const within = (root) => [...root.querySelectorAll("*")].flatMap((element) =>
          element.srcdoc
            ? within(new DOMParser().parseFromString(element.srcdoc, "text/html"))
            : element.localName);
        return within(document);
      })()`);
      assert.ok(left.includes("a"));
      assert.ok(!left.includes("link"), left.join());
    });
  }

  const addressed: Record<string, (url: string) => string> = {
    "img src": (url) => `<img alt="a" src="${url}">`,
    "img srcset": (url) => `<img srcset="${url} 1x, ${url} 2x">`,
    "img srcset after data": (url) => `<img srcset="data:image/png,x 1x,${url} 2x">`,
    "img srcset as a descriptor": (url) => `<img srcset="data:,a data:,${url} 1x">`,
    "img srcset after about": (url) => `<img srcset="about:,a about:,${url} 1x">`,
    "img srcset after javascript": (url) => `<img srcset="javascript:,a javascript:,${url} 1x">`,
    "img srcset after a comma": (url) => `<img srcset="data:image/png,, ${url} 1x">`,
    "img srcset after a space HTML has none of": (url) =>
      `<img srcset="\u00a0data:x/../../..${url}?a=,z"><img srcset="data:a/b,c,\u2028data:x/../..${url}?a=,z">`,
    "source srcset as a descriptor": (url) =>
      `<picture><source srcset="data:,a data:,${url}"><img></picture>`,
    "source srcset": (url) => `<picture><source srcset="${url}"><img></picture>`,
    "source src": (url) => `<audio><source src="${url}"></audio>`,
    "video src and poster": (url) => `<video src="${url}" poster="${url}"></video>`,
    "input src": (url) => `<input type="image" src="${url}">`,
    "table background": (url) => `<table background="${url}"></table>`,
    "iframe src": (url) => `<iframe src="${url}"></iframe>`,
    "iframe src beside srcdoc": (url) => `<iframe src="${url}" srcdoc="x"></iframe>`,
    "object data": (url) => `<object data="${url}"></object>`,
    "embed src": (url) => `<embed src="${url}">`,
    "script src": (url) => `<script src="${url}">parent.postMessage("instead", "*")</script>`,
    "svg script": (url) => `<svg><script href="${url}"></script></svg>`,
    "svg image": (url) => `<svg><image href="${url}" xlink:href="${url}"/></svg>`,
    "mathml text": (url) => `<math><mtext href="${url}">x</mtext></math>`,
    "mathml link": (url) => `<math><a href="${url}"><mi>x</mi></a></math>`,
    preload: (url) => `<link rel="preload" as="image" href="${url}" imagesrcset="${url} 1x">`,
    sheet: (url) => `<link rel="stylesheet" href="${url}">`,
  };

  test("the frame is given no address from outside that a browser might load or follow before the policy applies", async () => {
    const escaped = (markup: string) =>
      markup.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
    const ways = Object.values(addressed);
    const all = (url: string) => ways.map((way, i) => way(`${url}/held-${i}-`)).join("");
    for (const url of [away, away.replace("http:", ""), ""]) {
      for (const [where, content] of Object.entries({
        "in the page": ran + all(url),
        "in a template": `${ran}<template>${all(url)}</template>`,
        "in a noscript": `${ran}<noscript>${all(url)}</noscript>`,
        "in a nested page": `${ran}<iframe srcdoc="${escaped(all(url))}"></iframe>`,
        "in a frameset": `<frameset onload="1"><frame src="${url}/held-0-"></frameset>`,
      })) {
        for (const run of [false, true]) {
          await show(content, {}, { run });
          const given: string = await page.evaluate(
            `viewer.shadowRoot.querySelector("iframe").srcdoc`,
          );
          const left = Object.keys(addressed).filter((_, i) => given.includes(`/held-${i}-`));
          assert.deepEqual(left, [], `${where}, from "${url}", scripts ${run ? "on" : "off"}`);
          assert.ok(!(await page.evaluate("told")).includes("instead"), where);
        }
      }
    }
  });

  test("the addresses a page holds in itself stay in it", async () => {
    const image = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    const content =
      `<img src="${image}"><img srcset="${image} 1x, ${image} 2x"><video poster="${image}"></video>` +
      `<img srcset="${image} 1x,${image} 2x"><img srcset="${image}">` +
      `<svg><image href="${image}"></image><use href="#a"></use></svg>` +
      `<iframe src="about:blank"></iframe><math><mtext href="#a">x</mtext></math>`;
    await show(content);
    assert.equal(await inside("document.body.innerHTML"), content);
  });

  test("a page with a srcset of a million images shows", async () => {
    await page.evaluate(`(async () => {
      viewer.content = '<p>x</p><img srcset="' + "data:a/b,c 1x, ".repeat(1e6) + 'data:a/b,c">';
      await viewer.updateComplete;
    })()`);
    assert.ok(await page.evaluate(`viewer.shadowRoot.querySelector("iframe") !== null`));
  });

  test("a page and each page nested in it lead with the host lookups off, whatever the page asks", async () => {
    const own = `<meta http-equiv="X-DNS-Prefetch-Control" content="on">`;
    await show(`${own}<a href="${away}">x</a><iframe srcdoc='${own}<p>x</p>'></iframe>`);
    const [controls, third, nested] = await inside(`(() => {
      const of = (root) => [...root.querySelectorAll("meta[http-equiv=x-dns-prefetch-control i]")]
        .map(({ content }) => content);
      const within = new DOMParser().parseFromString(
        document.querySelector("iframe").srcdoc, "text/html");
      return [of(document), document.head.children[2].content,
        [of(within), within.head.firstElementChild.content]];
    })()`);
    assert.deepEqual([controls, third, nested], [["off"], "off", [["off"], "off"]]);
  });

  const shifting = () => {
    const link = `<a href="/">x</a>`;
    let content = link;
    for (let i = 0; i < 12; i++) content = link + remade(content);
    return content;
  };

  test("a page that never reads the same twice says it can't be shown, its source still there", async () => {
    const content = shifting();
    const view = await show(content);
    assert.deepEqual([view.frame, view.button], [null, null]);
    assert.deepEqual([view.views, view.notes], [SWITCH, ["This page can't be shown."]]);
    await page.evaluate(`pick("Source")`);
    assert.equal((await seen()).source, content);
    assert.notEqual((await show("<p>next</p>")).frame, null);
  });

  const leaves: Record<string, (url: string) => string> = {
    location: (url) => `<script>location = "${url}"</script>`,
    refresh: (url) => `${ran}<meta http-equiv="refresh" content="0;url=${url}">`,
    followed: (url) =>
      `<script>{ const a = document.createElement("a"); a.href = "${url}"; a.click(); }</script>`,
  };
  const held: Record<string, (url: string) => string> = {
    popup: (url) => `<script>open("${url}")</script>`,
    top: (url) => `<script>try { top.location = "${url}"; } catch {}</script>`,
    parent: (url) => `<script>try { parent.location = "${url}"; } catch {}</script>`,
    form: (url) => `<form action="${url}"></form><script>document.forms[0].submit()</script>`,
  };

  test("a page leaves for nowhere, its scripts off; with them on, only the host's frame-src stops it from loading another address in its frame", async () => {
    for (const [name, way] of Object.entries({ ...leaves, ...held })) {
      const content = way(`${away}/${name}`);
      await show(content, {}, { on: unguarded });
      assert.deepEqual(heard, [], `${name}, scripts off, no frame-src`);
      await show(content, {}, { on: unguarded, run: true });
      assert.deepEqual(
        heard,
        name in leaves ? [name] : [],
        `${name}, scripts on, no frame-src from the host`,
      );
      for (const run of [false, true]) {
        await show(content, {}, { run });
        assert.deepEqual(heard, [], `${name}, scripts ${run ? "on" : "off"}, frame-src 'none'`);
      }
    }
    assert.match(await unguarded.evaluate("location.pathname"), /components\.html$/);
  });

  test("frame-src 'self' lets a page whose scripts run ask the host's own server, and 'none' doesn't", async () => {
    const asked = async (policy: string): Promise<boolean> => {
      const host = await open(policy);
      const gone = `location = "${server.origin}/examples/examples.css"`;
      await show(`<script>${gone}</script>`, {}, { on: host, run: true });
      const { frameTree } = await host.cdp("Page.getFrameTree", {});
      await host.close();
      return frameTree.childFrames[0].frame.url.startsWith(server.origin);
    };
    assert.deepEqual(
      [await asked("frame-src 'self'"), await asked("frame-src 'none'")],
      [true, false],
    );
  });

  const cover = `style="position: fixed; inset: 0; display: block; inline-size: 100%; block-size: 100%"`;
  for (const [what, link] of [
    ["a link", (url) => `<a ${cover} href="${url}">x</a>`],
    ["a link to _self", (url) => `<a ${cover} target="_self" href="${url}">x</a>`],
    ["a link to _top", (url) => `<a ${cover} target="_top" href="${url}">x</a>`],
    ["a link to _parent", (url) => `<a ${cover} target="_parent" href="${url}">x</a>`],
    ["a relative link", () => `<a ${cover} href="next.html">x</a>`],
    ["an empty link", () => `<a ${cover} href="">x</a>`],
    [
      "an SVG link",
      (url) =>
        `<svg ${cover} viewBox="0 0 9 9"><a xlink:href="${url}"><rect width="9" height="9"/></a></svg>`,
    ],
    [
      "an image map's area",
      (url) =>
        `<img ${cover} usemap="#m" src="data:image/svg+xml,${encodeURIComponent(svg('width="9" height="9"'))}">` +
        `<map name="m"><area shape="default" href="${url}"></map>`,
    ],
    [
      "an SVG link whose address is animated",
      (url) =>
        `<svg ${cover} viewBox="0 0 9 9"><a href="#x"><animate attributeName="href" values="${url}" ` +
        `dur="1s" repeatCount="indefinite"/><rect width="9" height="9"/></a></svg>`,
    ],
    [
      "an SVG link whose target is animated",
      (url) =>
        `<svg ${cover} viewBox="0 0 9 9"><a href="${url}"><set attributeName="target" to="_self"/>` +
        `<rect width="9" height="9"/></a></svg>`,
    ],
    [
      "a link that is text until the page is written out and read again",
      (url) => `<a href="/"></a>${remade(`<a ${cover} href="${url}">x</a>`)}`,
    ],
    ["a ping from a link in the page", (url) => `<a ${cover} ping="${url}" href="#x">x</a>`],
    ["a form's button", (url) => `<form action="${url}"><button ${cover}>x</button></form>`],
    [
      "a form's button with a target of its own",
      (url) => `<form action="${url}"><button formtarget="_self" ${cover}>x</button></form>`,
    ],
    ["MathML with an address", (url) => `<math ${cover} href="${url}"><mi>x</mi></math>`],
  ] as [string, (url: string) => string][]) {
    test(`a click on ${what} sends nothing and leaves the page showing, its scripts off or on`, async () => {
      for (const on of [page, unguarded]) {
        for (const run of [false, true]) {
          await show(`${link(`${away}/click`)}${ran}<p id="still">`, {}, { on, run });
          await click("iframe", on);
          assert.deepEqual(heard, []);
          assert.deepEqual(
            await inside(`[location.href.split("#")[0], !!document.querySelector("#still")]`, on),
            ["about:srcdoc", true],
          );
        }
      }
    });
  }

  test("a link to a place in the page goes there, whatever its target or the page's base", async () => {
    for (const target of ["", `target="_blank"`, `target="_top"`]) {
      await show(
        `<base href="${away}/" target="_blank"><a ${cover} ${target} href="#there">x</a>` +
          `<p id="there" style="margin-top: 5000px">there`,
      );
      await click("iframe");
      assert.equal(await inside(`document.querySelector(":target")?.id`), "there", target);
      assert.deepEqual(heard, []);
    }
  });

  for (const [what, content, runs] of [
    ["a script", "<script>1</script>", true],
    ["a module", `<script type="module">1</script>`, true],
    ["a script of a JavaScript type", `<script type=" Text/JavaScript ">1</script>`, true],
    ["an SVG's script", "<svg><script>1</script></svg>", true],
    ["an inline handler", `<p ONCLICK="1">`, true],
    ["a javascript: link", `<a href="  java&#10;script:1">x</a>`, true],
    [
      "a script in a declarative shadow root",
      `<div><template shadowrootmode="open"><script>1</script></template></div>`,
      true,
    ],
    ["a script in a nested page", `<iframe srcdoc="<script>1</script>"></iframe>`, true],
    ["no script", `<p>script onclick javascript:</p><a href="#x">x</a>`, false],
    ["data in a script", `<script type="application/json">{}</script>`, false],
    ["only a script from outside, which can't load", `<script src="/a.js"></script>`, false],
    ["a script in a comment", "<!-- <script>1</script> -->", false],
  ] as [string, string, boolean][]) {
    test(`a page with ${what} ${runs ? "offers" : "doesn't offer"} Run scripts`, async () => {
      assert.equal((await show(content)).button, runs ? "Run scripts" : null);
    });
  }

  test("a page is read without running or loading any of it in the host", async () => {
    await page.evaluate("window.hostRan = false");
    await show(
      `<script>hostRan = true; parent.hostRan = true</script>` +
        `<img src="${away}/img" onerror="parent.hostRan = true"><svg onload="hostRan = true"></svg>`,
    );
    assert.equal(await page.evaluate("window.hostRan"), false);
    assert.deepEqual(heard, []);
  });

  test("Run scripts loads the page anew with inline scripts alone allowed, and Stop scripts ends them", async () => {
    const content = `<p onclick="1">${ran}<script>setInterval(() => parent.postMessage("tick", "*"), 20)</script>`;
    const before = await show(content);
    assert.deepEqual([before.button, before.frame?.sandbox], ["Run scripts", ""]);
    assert.deepEqual(await page.evaluate("told"), []);
    await page.evaluate(`(() => { window.first = viewer.shadowRoot.querySelector("iframe"); })()`);
    await page.evaluate("toggle()");
    const running = await seen();
    assert.deepEqual(
      [running.button, running.frame?.sandbox],
      ["Stop scripts", "allow-scripts allow-forms"],
    );
    assert.equal(
      await page.evaluate(
        `first !== viewer.shadowRoot.querySelector("iframe") && !first.isConnected`,
      ),
      true,
      "a new frame, the old one gone",
    );
    assert.ok((await page.evaluate("told")).includes("tick"));
    await page.evaluate("toggle()");
    const stopped = await seen();
    assert.deepEqual([stopped.button, stopped.frame?.sandbox], ["Run scripts", ""]);
    await page.evaluate("(told.length = 0, settled())");
    assert.deepEqual(await page.evaluate("told"), [], "nothing ticks once stopped");
  });

  test("a form's submit handler runs once the page's scripts do, and not before", async () => {
    const content =
      `<form action="${away}/form"><button ${cover}>x</button></form><script>` +
      `document.forms[0].onsubmit = (event) => {` +
      ` event.preventDefault(); parent.postMessage("submitted", "*"); }</script>`;
    for (const run of [false, true]) {
      await show(content, {}, { run });
      await click("iframe");
      assert.deepEqual(await page.evaluate("told"), run ? ["submitted"] : []);
      assert.deepEqual(heard, []);
    }
  });

  test("a running page can't reach the host's page, storage, or dialogs, though it can run text as code", async () => {
    await show(
      `<script>
        const tries = {
          dom: () => parent.document.title,
          storage: () => localStorage.length,
          session: () => sessionStorage.length,
          cookie: () => document.cookie,
          eval: () => eval("1"),
        };
        const got = Object.entries(tries).filter(([, act]) => {
          try { act(); return true; } catch { return false; }
        }).map(([name]) => name);
        parent.postMessage([origin, got, confirm("sure?")], "*");
      </script>`,
      {},
      { run: true },
    );
    const [origin, got, confirmed] = (await page.evaluate("told"))[0];
    assert.equal(origin, "null");
    assert.deepEqual(got, ["eval"]);
    assert.equal(confirmed, false);
  });

  for (const [what, change] of [
    ["new content", `viewer.content += " "`],
    ["a new type", `viewer.contentType = "text/html; charset=utf-8"`],
    ["a reconnection in one task", `document.querySelector("main").append(viewer)`],
    [
      "a reconnection",
      `(viewer.remove(), await settled(), document.querySelector("main").append(viewer))`,
    ],
    [
      "loading and ready again",
      `(viewer.state = "loading", await settled(), viewer.state = "ready")`,
    ],
    ["Source and Preview again", `(await pick("Source"), await pick("Preview"))`],
  ]) {
    test(`after ${what}, a page starts with its scripts off`, async () => {
      await show(ran, {}, { run: true });
      assert.deepEqual(await page.evaluate("told"), ["ran"]);
      await page.evaluate(`(async () => { ${change}; await settled(); })()`);
      const view = await seen();
      assert.deepEqual([view.button, view.frame?.sandbox], ["Run scripts", ""]);
      assert.deepEqual(await page.evaluate("told"), ["ran"], "it ran once, when pressed");
    });
  }

  for (const [what, change] of [
    ["the viewer's removal", "viewer.remove()"],
    ["its content's", `viewer.content = ""`],
    ["Source", `await pick("Source")`],
    ["loading", `viewer.state = "loading"`],
  ]) {
    test(`${what} ends a running page`, async () => {
      const tick = `<script>setInterval(() => parent.postMessage("tick", "*"), 10)</script>`;
      await show(tick, {}, { run: true });
      assert.ok((await page.evaluate("told")).length > 0, "it ticks");
      await page.evaluate(`(async () => {
        ${change};
        await settled();
        told.length = 0;
        await settled();
      })()`);
      assert.deepEqual(await page.evaluate("told"), []);
    });
  }

  test("a page that sets no color is dark on white in a dark host", async () => {
    await page.evaluate(`document.documentElement.setAttribute("data-scheme", "dark")`);
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    });
    try {
      await show("<p>plain</p>");
      assert.equal(
        await page.evaluate(
          `getComputedStyle(viewer.shadowRoot.querySelector("iframe")).backgroundColor`,
        ),
        "rgb(255, 255, 255)",
      );
      assert.equal(await inside("getComputedStyle(document.body).color"), "rgb(0, 0, 0)");
      await show(svg('width="40" height="20"'), { contentType: "image/svg+xml" });
      assert.equal(
        await page.evaluate(
          `getComputedStyle(viewer.shadowRoot.querySelector("img")).backgroundColor`,
        ),
        "rgb(255, 255, 255)",
      );
    } finally {
      await page.cdp("Emulation.setEmulatedMedia", { features: [] });
      await page.evaluate(`document.documentElement.removeAttribute("data-scheme")`);
    }
  });

  const imageBox = (): Promise<{ width: number; height: number; frame: number }> =>
    page.evaluate(`(() => {
      const { width, height } = viewer.shadowRoot.querySelector("img").getBoundingClientRect();
      return { width, height, frame: viewer.shadowRoot.querySelector(".frame").clientWidth };
    })()`);

  test("SVG shows in an img at its natural size, narrowed with its aspect, and one with no size of its own still shows", async () => {
    const fields = { contentType: "image/svg+xml; charset=utf-8", name: "a.svg" };
    const view = await show(svg('width="80" height="20"'), fields);
    assert.deepEqual(view, {
      views: SWITCH,
      button: null,
      frame: null,
      image: "a.svg",
      source: null,
      notes: [],
    });
    const natural = await imageBox();
    assert.deepEqual([natural.width, natural.height], [80, 20]);
    await show(svg('width="4000" height="1000"'), fields, { style: "inline-size: 20rem" });
    const narrowed = await imageBox();
    assert.ok(narrowed.width <= narrowed.frame, `${narrowed.width} in ${narrowed.frame}`);
    assert.ok(Math.abs(narrowed.width / narrowed.height - 4) < 0.05, "its aspect");
    for (const sizeless of ["", 'viewBox="0 0 200 100"', 'width="100%" viewBox="0 0 200 100"']) {
      await show(svg(sizeless), fields, { style: "inline-size: 20rem" });
      const { width, height, frame } = await imageBox();
      assert.ok(width > 100 && height > 50 && width <= frame, `${sizeless}: ${width} x ${height}`);
    }
  });

  test("an SVG runs no script and loads nothing, and once it shows its URL opens nothing", async () => {
    const { type, left, shown } = await page.evaluate(`(async () => {
      const create = URL.createObjectURL;
      let made;
      URL.createObjectURL = (blob) => (made = { url: create.call(URL, blob), type: blob.type }).url;
      window.hostRan = false;
      await show({ contentType: "image/svg+xml", content: ${JSON.stringify(
        `<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" onload="parent.hostRan = true">` +
          `<script>parent.hostRan = true</script><image href="AWAY/image" width="9" height="9"/></svg>`,
      )}.replace("AWAY", ${JSON.stringify(away)}) });
      URL.createObjectURL = create;
      await viewer.shadowRoot.querySelector("img").decode();
      return { type: made.type, left: await fetch(made.url).then(() => true, () => false),
        shown: viewer.shadowRoot.querySelector("img").naturalWidth };
    })()`);
    assert.deepEqual([type, left, shown], ["image/svg+xml", false, 9]);
    assert.equal(await page.evaluate("window.hostRan"), false);
    assert.deepEqual(heard, []);
  });

  test("an SVG that can't be shown says so, its source still there, and the next one shows", async () => {
    const broken = '<svg xmlns="http://www.w3.org/2000/svg"><g></svg>';
    for (const content of [broken, "<svg/>", "not an image"]) {
      const view = await show(content, { contentType: "image/svg+xml" });
      assert.deepEqual([view.image, view.notes], [null, ["This SVG can't be shown as an image."]]);
      assert.deepEqual(view.views, SWITCH);
      await page.evaluate(`pick("Source")`);
      assert.equal((await seen()).source, content);
    }
    await page.evaluate(
      `(viewer.content = ${JSON.stringify(svg('width="9" height="9"'))}, settled())`,
    );
    const next = await seen();
    assert.deepEqual([next.image, next.notes, next.views], ["page.html", [], SWITCH]);
  });

  test("Source is the exact text, Preview shows again after it, and new content opens on Preview", async () => {
    const svgText = svg('width="80" height="20"');
    for (const [contentType, content] of [
      ["text/html", `\uFEFF<!DOCTYPE html>\r\n<a HREF='#x'>x</a>\n\n${ran}`],
      ["image/svg+xml", svgText],
    ]) {
      await show(content, { contentType });
      await page.evaluate(`pick("Source")`);
      const source = await seen();
      assert.deepEqual(
        [source.source, source.frame, source.image, source.button],
        [content, null, null, null],
      );
      await page.evaluate(`pick("Preview")`);
      const again = await seen();
      assert.equal(again.source, null);
      assert.deepEqual([again.notes, again.views], [[], SWITCH]);
      if (contentType !== "text/html") assert.equal((await imageBox()).width, 80);
      await page.evaluate(
        `pick("Source").then(() => { viewer.content += " "; return settled(); })`,
      );
      assert.deepEqual((await seen()).views, SWITCH);
    }
  });

  test("the switch is a radio group named View, its arrows changing the view", async () => {
    await show(`<p>Hi</p>${ran}`);
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const named = nodes
      .filter(({ ignored, role }) => !ignored && /^(radiogroup|radio|button)$/.test(role!.value))
      .map(({ role, name }) => `${role!.value} ${name!.value}`)
      .sort();
    assert.deepEqual(named, [
      "button Run scripts",
      "radio Preview",
      "radio Source",
      "radiogroup View",
    ]);
    await page.evaluate(`viewer.shadowRoot.querySelector("input").focus()`);
    await press("ArrowRight", 39);
    assert.equal((await seen()).views[1].checked, true);
    await press("ArrowRight", 39);
    assert.deepEqual((await seen()).views, SWITCH);
  });

  for (const [what, fields, views] of [
    ["loading", { state: "loading" }, SWITCH.map((view) => ({ ...view, disabled: true }))],
    ["an error", { state: "error" }, []],
    ["empty content", { content: "" }, []],
  ] as const) {
    test(`with ${what}, the switch ${views.length ? "keeps its place, disabled" : "doesn't show"}`, async () => {
      const view = await show(ran, fields);
      assert.deepEqual([view.views, view.button, view.frame], [views, null, null]);
    });
  }

  const DECK = "\uFEFF# One\r\n\n---\n\n# Two  <b>";
  const PAGE = { html: `<h1 id="one">One</h1>` };
  const UNPAGED = "This artifact has no preview.";
  const asDeck = { contentType: "text/markdown", page: PAGE };
  const set = async (fields: string): Promise<Seen> => {
    await page.evaluate(`(Object.assign(viewer, ${fields}), settled())`);
    return seen();
  };

  for (const [contentType, content] of [
    ["text/markdown", DECK],
    ["application/json", '{"b":1,"10":1.0}'],
    ["application/json", '{"nodes":'],
    ["text/plain", "a"],
    ["text/html", "<p>the file</p>"],
    ["image/svg+xml", svg("")],
    ["application/x-deck", DECK],
    ["", "a"],
  ]) {
    test(`a host's page made from ${JSON.stringify(contentType)} ${JSON.stringify(content)} shows sealed, the exact text under Source`, async () => {
      const view = await show(content, { contentType, page: PAGE });
      assert.deepEqual(view, {
        views: SWITCH,
        button: null,
        frame: { sandbox: "", referrer: "no-referrer", title: "page.html" },
        image: null,
        source: null,
        notes: [],
      });
      assert.equal(await inside("document.body.innerHTML"), PAGE.html);
      await page.evaluate(`pick("Source")`);
      const source = await seen();
      assert.deepEqual([source.source, source.frame, source.notes], [content, null, []]);
    });
  }

  test("a host's page made from an unknown type's Blob of text shows once the Blob is read, and one beside binary doesn't", async () => {
    await show("", { contentType: "application/x-deck" });
    const reading = await page.evaluate(`(async () => {
      const content = new Blob(["# One"]);
      const slice = content.slice.bind(content);
      const released = new Promise((resolve) => { window.release = resolve; });
      content.slice = (...range) => ({ arrayBuffer: () =>
        released.then(() => slice(...range).arrayBuffer()) });
      Object.assign(viewer, { content, page: ${JSON.stringify(PAGE)} });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const now = seen();
      release();
      await settled();
      return now;
    })()`);
    assert.deepEqual(
      [reading.notes, reading.frame, reading.views],
      [["Loading…"], null, SWITCH.map((view) => ({ ...view, disabled: true }))],
    );
    assert.deepEqual(
      [(await seen()).views, await inside("document.body.innerHTML")],
      [SWITCH, PAGE.html],
    );
    await page.evaluate(`pick("Source")`);
    assert.equal((await seen()).source, "# One");
    const binary = await set(`{ content: new Blob([new Uint8Array([0, 1])]) }`);
    assert.deepEqual(
      [binary.views, binary.frame, binary.notes],
      [[], null, ["This content type can't be shown."]],
    );
  });

  test("a host's message shows as text in place of a page, the exact text under Source", async () => {
    const message = `Line 3: <b onclick="1">no</b> **end**`;
    const view = await show(DECK, { contentType: "text/markdown", page: { message } });
    assert.deepEqual([view.views, view.frame, view.notes], [SWITCH, null, [UNPAGED]]);
    const detail = `(({ textContent, childElementCount }) => [textContent, childElementCount])(
      viewer.shadowRoot.querySelector(".detail"))`;
    assert.deepEqual(await page.evaluate(detail), [message, 0]);
    await page.evaluate(`pick("Source")`);
    assert.deepEqual([(await seen()).source, (await seen()).notes], [DECK, []]);
  });

  for (const given of [
    "null",
    "undefined",
    "{}",
    `{ html: "" }`,
    `{ message: "" }`,
    `{ html: 1, message: ["no"] }`,
    `"ready"`,
    `"<p>page</p>"`,
    "1",
  ]) {
    test(`a page of ${given} changes nothing`, async () => {
      await show("# One", { contentType: "text/markdown" });
      const markup = `viewer.shadowRoot.innerHTML.replace(/<!--.*?-->/g, "")`;
      const without = await page.evaluate(markup);
      assert.match(without, /<h1>One<\/h1>/);
      assert.deepEqual((await set(`{ page: ${given} }`)).views, []);
      assert.equal(await page.evaluate(markup), without);
      await show("<p>own</p>", { contentType: "text/html" });
      await set(`{ page: ${given} }`);
      assert.equal(await inside("document.body.innerHTML"), "<p>own</p>");
    });
  }

  test("without preview, or for content that isn't text, a host's page changes nothing", async () => {
    for (const given of [PAGE, { message: "no" }, "loading"]) {
      const text = await show("a", { contentType: "text/plain", page: given, preview: false });
      assert.deepEqual([text.views, text.frame, text.source], [[], null, "a"]);
      const zip = await show("PK\u0003", { contentType: "application/zip", page: given });
      assert.deepEqual([zip.views, zip.frame], [[], null]);
      assert.deepEqual(zip.notes, ["This content type can't be shown."]);
      const image = await show("", { contentType: "image/png", page: given });
      assert.deepEqual([image.views, image.frame, image.notes], [[], null, ["Loading…"]]);
    }
  });

  test("html wins over a message beside it, and a message shows beside empty html", async () => {
    const both = await show("a", { contentType: "text/plain", page: { ...PAGE, message: "no" } });
    assert.deepEqual([both.frame !== null, both.notes], [true, []]);
    const why = await set(`{ page: { html: "", message: "no" } }`);
    assert.deepEqual([why.frame, why.notes], [null, [UNPAGED]]);
  });

  test("a host's page is held as HTML is: nothing outside it loads, and its scripts wait for Run scripts", async () => {
    const before = await show(DECK, {
      ...asDeck,
      page: { html: `<img src="${away}/img"><link rel="stylesheet" href="${away}/css">${ran}` },
    });
    assert.deepEqual([before.button, before.frame?.sandbox], ["Run scripts", ""]);
    assert.deepEqual(await page.evaluate("told"), []);
    await page.evaluate("toggle()");
    const running = await seen();
    assert.deepEqual(
      [running.button, running.frame?.sandbox],
      ["Stop scripts", "allow-scripts allow-forms"],
    );
    assert.deepEqual([await page.evaluate("told"), heard], [["ran"], []]);
  });

  test("an equal page in a new object leaves a running page be, and another starts with its scripts off", async () => {
    const html = JSON.stringify(ran);
    await show(DECK, { ...asDeck, page: { html: ran } }, { run: true });
    assert.equal((await set(`{ page: { html: ${html} } }`)).button, "Stop scripts");
    const other = await set(`{ page: { html: ${html} + " " } }`);
    assert.deepEqual([other.button, other.frame?.sandbox], ["Run scripts", ""]);
    assert.deepEqual(await page.evaluate("told"), ["ran"], "it ran once, when pressed");
  });

  test("while a page is coming, nothing moves as it, a message, or the content arrives", async () => {
    const places = () =>
      page.evaluate(`[viewer, ...[".controls", ".frame"].map((part) =>
        viewer.shadowRoot.querySelector(part))].map((part) => {
          const { left, top, width, height } = part.getBoundingClientRect();
          return [left, top, width, height];
        })`);
    for (const style of ["", "block-size: 16rem"]) {
      const first = await show("", { ...asDeck, page: "loading", state: "loading" }, { style });
      assert.deepEqual(first.notes, ["Loading…"]);
      const held = await places();
      for (const [what, fields, notes] of [
        ["the content", `{ content: "# One", state: "ready" }`, ["Loading…"]],
        ["the page", `{ page: ${JSON.stringify(PAGE)} }`, []],
        ["a message", `{ page: { message: "no" } }`, [UNPAGED]],
        ["a long message", `{ page: { message: "no ".repeat(5000) } }`, [UNPAGED]],
      ] as const) {
        assert.deepEqual((await set(fields)).notes, notes, what);
        assert.deepEqual(await places(), held, `${what}, ${style || "unheld"}`);
      }
    }
  });

  test("a page that comes, changes, or goes keeps the choice of Source, and new content opens on Preview", async () => {
    await show(DECK, { ...asDeck, page: "loading" });
    assert.deepEqual((await seen()).views, SWITCH);
    await page.evaluate(`pick("Source")`);
    for (const given of [
      `{ html: "<p>1" }`,
      `{ html: "<p>2" }`,
      `{ message: "no" }`,
      `"loading"`,
    ]) {
      const view = await set(`{ page: ${given} }`);
      assert.deepEqual([view.views[1].checked, view.source], [true, DECK], given);
    }
    assert.deepEqual((await set("{ page: null }")).views, []);
    assert.equal((await set(`{ page: { html: "<p>3" } }`)).source, DECK);
    const next = await set(`{ content: "# Next", page: { html: "<p>4</p>" } }`);
    assert.deepEqual([next.views, next.source], [SWITCH, null]);
    assert.equal(await inside("document.body.innerHTML"), "<p>4</p>");
  });

  test("a page taken away leaves the file's own view", async () => {
    await show("# One", asDeck);
    const markdown = await set("{ page: null }");
    assert.deepEqual([markdown.views, markdown.frame], [[], null]);
    assert.equal(
      await page.evaluate(`viewer.shadowRoot.querySelector(".markdown h1").textContent`),
      "One",
    );
    await show("<p>own</p>", { page: PAGE });
    assert.deepEqual((await set("{ page: null }")).views, SWITCH);
    assert.equal(await inside("document.body.innerHTML"), "<p>own</p>");
  });

  test("a page with no content yet shows, with a note under Source, and an error shows alone", async () => {
    const view = await show("", asDeck);
    assert.deepEqual([view.views, view.frame !== null, view.notes], [SWITCH, true, []]);
    await page.evaluate(`pick("Source")`);
    assert.deepEqual((await seen()).notes, ["This artifact is empty."]);
    const loading = await show("", { ...asDeck, state: "loading" });
    assert.deepEqual([loading.frame, loading.notes], [null, ["Loading…"]]);
    const failed = await set(`{ state: "error" }`);
    assert.deepEqual(
      [failed.views, failed.frame, failed.notes],
      [[], null, ["Couldn't load this artifact."]],
    );
  });

  test("a host's page that never reads the same twice says so, its source still there", async () => {
    const view = await show(DECK, { ...asDeck, page: { html: shifting() } });
    assert.deepEqual([view.frame, view.notes], [null, ["This page can't be shown."]]);
    await page.evaluate(`pick("Source")`);
    assert.equal((await seen()).source, DECK);
  });

  test("a message is announced by the status that said Loading, in a region the keyboard scrolls", async () => {
    await show(DECK, { ...asDeck, page: "loading" }, { style: "block-size: 12rem" });
    const message = "x".repeat(4000) + " end";
    const told = await page.evaluate(`(async () => {
      const status = viewer.shadowRoot.querySelector("[role=status]");
      const before = status.textContent.trim();
      viewer.page = { message: ${JSON.stringify(message)} };
      await settled();
      const region = viewer.shadowRoot.querySelector("[role=region]");
      region.focus();
      return { before, kept: status.isConnected, after: status.textContent.includes(${JSON.stringify(message)}),
        statuses: viewer.shadowRoot.querySelectorAll("[role=status]").length,
        label: region.getAttribute("aria-label"), focused: viewer.shadowRoot.activeElement === region,
        sideways: region.scrollWidth - region.clientWidth, down: region.scrollHeight > region.clientHeight };
    })()`);
    assert.deepEqual(told, {
      before: "Loading…",
      kept: true,
      after: true,
      statuses: 1,
      label: "page.html content",
      focused: true,
      sideways: 0,
      down: true,
    });
    await press("End", 35);
    const scrolled = `new Promise((resolve) => {
      const region = viewer.shadowRoot.querySelector("[role=region]");
      const look = () => region.scrollTop > 0 ? resolve(true) : requestAnimationFrame(look);
      look();
    })`;
    assert.equal(await page.evaluate(scrolled), true);
  });

  test("with no header, the controls keep to one row at 390px, and nothing moves as they change", async () => {
    await show(`<p>Hi</p>${ran}`, { noHeader: true }, { style: "inline-size: 390px" });
    const places = () =>
      page.evaluate(`(() => {
        const top = viewer.getBoundingClientRect().top;
        const box = (selector) => {
          const rect = viewer.shadowRoot.querySelector(selector)?.getBoundingClientRect();
          return rect && [rect.left, rect.top - top, rect.width, rect.height].map(Math.round);
        };
        return { controls: box(".controls"), views: box(".views"), scripts: box(".scripts"),
          frame: box(".frame")[1], rem: parseFloat(getComputedStyle(document.documentElement).fontSize) };
      })()`);
    const { scripts, ...first } = await places();
    assert.equal(first.controls[1], 0, "the row starts the viewer");
    assert.ok(first.controls[3] <= 2 * first.rem, `${first.controls[3]} tall`);
    assert.ok(scripts[1] >= 0 && scripts[1] + scripts[3] <= first.controls[3], "in the row");
    await page.evaluate("toggle()");
    assert.deepEqual(await places(), { ...first, scripts }, "scripts running");
    await page.evaluate(`pick("Source")`);
    assert.deepEqual({ ...(await places()), scripts: null }, { ...first, scripts: null }, "source");
    await page.evaluate(`(viewer.state = "loading", settled())`);
    assert.deepEqual(
      { ...(await places()), scripts: null },
      { ...first, scripts: null },
      "loading",
    );
  });

  test("Tab goes into the page, through its links, and out, and back", async () => {
    await show(`<a href="#x" id="one">1</a> <a href="#x" id="two">2</a>${ran}`);
    await page.evaluate(`(() => {
      const after = document.createElement("button");
      after.id = "after";
      document.querySelector("main").append(after);
      viewer.shadowRoot.querySelector(".scripts").focus();
    })()`);
    const at = async () => {
      const host = await page.evaluate(
        `document.activeElement.id || viewer.shadowRoot.activeElement?.localName`,
      );
      return host === "iframe" ? inside("document.activeElement.id") : host;
    };
    const stops = [];
    for (let i = 0; i < 3; i++) {
      await press("Tab", 9);
      stops.push(await at());
    }
    for (let i = 0; i < 3; i++) {
      await press("Tab", 9, { modifiers: 8 });
      stops.push(await at());
    }
    assert.deepEqual(stops, ["one", "two", "after", "two", "one", "button"]);
  });

  test("Escape inside the page leaves the host's dialog open, and outside it closes it", async () => {
    await show(`<a href="#x">1</a>`);
    await page.evaluate(`(async () => {
      const dialog = document.createElement("dialog");
      dialog.append(viewer);
      document.querySelector("main").append(dialog);
      dialog.showModal();
      await settled();
      viewer.shadowRoot.querySelector("iframe").focus();
      return settled();
    })()`);
    const isOpen = () => page.evaluate(`document.querySelector("dialog").open`);
    await press("Escape", 27);
    assert.equal(await isOpen(), true);
    await page.evaluate(`viewer.shadowRoot.querySelector("input").focus()`);
    await press("Escape", 27);
    assert.equal(await isOpen(), false);
  });

  test("text, source, and JSON wrap long lines, and keep them whole while the root's data-code-lines is scroll", async () => {
    const long = "word ".repeat(100) + "x".repeat(400);
    for (const fields of [
      { contentType: "text/plain", content: long },
      { contentType: "application/json", content: JSON.stringify({ long }) },
      { contentType: "text/html", content: long, preview: false },
      { contentType: "application/x-unknown", content: long },
    ]) {
      await show("", fields, { style: "inline-size: 20rem" });
      const sideways = `(() => {
        const region = viewer.shadowRoot.querySelector(".body");
        return region.scrollWidth > region.clientWidth;
      })()`;
      const lines: boolean[] = await page.evaluate(`(async () => {
        const root = document.documentElement;
        const read = async () => { await settled(); return ${sideways}; };
        const lines = [await read()];
        for (const value of ["scroll", "wrap"]) {
          root.setAttribute("data-code-lines", value);
          lines.push(await read());
        }
        root.removeAttribute("data-code-lines");
        return lines;
      })()`);
      assert.deepEqual(lines, [false, true, false], fields.contentType);
    }
  });
});

describe("artifact viewer, loading a page's libraries", { timeout: 60_000 }, () => {
  const LISTED = "https://library.test/ajax/";
  const files: Record<string, { type: string; body: string }> = {
    "lib.js": { type: "text/javascript", body: `parent.postMessage("library", "*")` },
    "lib.css": {
      type: "text/css",
      body:
        `@font-face { font-family: lib; src: url("lib.woff2"); }` +
        `p { color: rgb(1, 2, 3); font-family: lib; background: url("lib.png"); }`,
    },
  };
  let asked: { url: string; referrer: string | undefined }[] = [];
  let offline = false;
  let server: Server;
  let browser: Browser;
  let page: Page;

  const intercept = async (on: Page) => {
    on.on("Fetch.requestPaused", ({ requestId, request }) => {
      asked.push({ url: request.url, referrer: request.headers.Referer });
      const { type, body } = files[request.url.split("/").at(-1)!] ?? {
        type: "text/plain",
        body: "",
      };
      const answer = offline
        ? on.cdp("Fetch.failRequest", { requestId, errorReason: "InternetDisconnected" })
        : on.cdp("Fetch.fulfillRequest", {
            requestId,
            responseCode: 200,
            responseHeaders: [
              { name: "content-type", value: type },
              { name: "access-control-allow-origin", value: "*" },
            ],
            body: Buffer.from(body).toString("base64"),
          });
      answer.catch(() => undefined);
    });
    await on.cdp("Fetch.enable", {
      patterns: [{ urlPattern: "https://*" }, { urlPattern: "http://*.test/*" }],
    });
  };

  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await intercept(page);
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/artifact-viewer.js");
      window.told = [];
      addEventListener("message", ({ data }) => window.told.push(data));
      window.settled = async () => {
        await viewer.updateComplete;
        await new Promise((resolve) => setTimeout(resolve, 100));
      };
      window.seen = () => {
        const root = viewer.shadowRoot;
        const frame = root.querySelector("iframe");
        const policy = new DOMParser().parseFromString(frame.srcdoc, "text/html").querySelector("meta");
        return { button: ${button}, sandbox: frame.getAttribute("sandbox"), policy: policy.content };
      };
      window.press = async () => {
        viewer.shadowRoot.querySelector(".scripts").click();
        await settled();
      };
    })`);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  const show = async (
    content: string,
    libraries: string[] = [LISTED],
    fields: Record<string, unknown> = {},
  ) => {
    asked = [];
    await page.evaluate(`(async () => {
      told.length = 0;
      window.viewer = Object.assign(document.createElement("sl-artifact-viewer"), {
        contentType: "text/html", preview: true, libraries: ${JSON.stringify(libraries)},
        content: ${JSON.stringify(content)} }, ${JSON.stringify(fields)});
      document.querySelector("main").replaceChildren(viewer);
      await settled();
    })()`);
    return page.evaluate("seen()");
  };
  const press = async () => {
    await page.evaluate("press()");
    return page.evaluate("seen()");
  };
  const askedFor = () => asked.map(({ url }) => url).sort();
  const inside = async (expression: string) => {
    const { frameTree } = await page.cdp("Page.getFrameTree", {});
    const { executionContextId } = await page.cdp("Page.createIsolatedWorld", {
      frameId: frameTree.childFrames[0].frame.id,
    });
    const { result } = await page.cdp("Runtime.evaluate", {
      contextId: executionContextId,
      expression,
      returnByValue: true,
    });
    return result.value;
  };

  const EMPTY =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; " +
    "media-src data: blob:; base-uri 'none'; form-action 'none'";
  const cdnjs = "https://cdnjs.cloudflare.com/ajax/libs/";
  const script = `<script src="${LISTED}lib.js"></script>`;
  const sheet = `<link rel="stylesheet" href="${LISTED}lib.css"><p>styled</p>`;
  const own = `<script>parent.postMessage("own", "*")</script>`;

  test("the policy opens scripts, styles, and fonts to each library, and only once pressed", async () => {
    for (const [libraries, listed] of [
      [[], ""],
      [[cdnjs], ` ${cdnjs}`],
      [
        [cdnjs, "https://fonts.example/a.css", "https://h.example:8443"],
        ` ${cdnjs} https://fonts.example/a.css https://h.example:8443/`,
      ],
    ] as [string[], string][]) {
      assert.deepEqual(await show(own, libraries), {
        button: "Run scripts",
        sandbox: "",
        policy: EMPTY,
      });
      assert.deepEqual(await press(), {
        button: "Stop scripts",
        sandbox: "allow-scripts allow-forms",
        policy:
          `default-src 'none'; style-src 'unsafe-inline'${listed}; img-src data: blob:; ` +
          `font-src data: blob:${listed}; media-src data: blob:; base-uri 'none'; ` +
          `form-action 'none'; script-src 'unsafe-inline' 'unsafe-eval'${listed}`,
      });
    }
  });

  test("a listed script, style, and font load once pressed and not before, the site told only its own addresses", async () => {
    await show(`<meta name="referrer" content="unsafe-url">${script}${sheet}${own}`);
    assert.deepEqual([askedFor(), await page.evaluate("told")], [[], []]);
    await press();
    assert.deepEqual(askedFor(), [`${LISTED}lib.css`, `${LISTED}lib.js`, `${LISTED}lib.woff2`]);
    assert.deepEqual(
      asked.filter(({ referrer }) => referrer !== undefined).map(({ referrer }) => referrer),
      [`${LISTED}lib.css`],
      "the font names the sheet that asks for it, and nothing names the page or its host",
    );
    assert.deepEqual(await page.evaluate("told"), ["library", "own"]);
    assert.equal(
      await inside(`getComputedStyle(document.querySelector("p")).color`),
      "rgb(1, 2, 3)",
    );
    asked = [];
    await press();
    assert.deepEqual([askedFor(), await page.evaluate("told.length")], [[], 2], "stopped");
  });

  test("a listed script and sheet aren't in the page until pressed, and unlisted ones never are", async () => {
    const unlisted = `<script src="https://other.test/a.js"></script><link rel="stylesheet" href="https://other.test/a.css">`;
    const held = `[...document.querySelectorAll("script[src], link")].map((from) => from.src || from.href)`;
    await show(script + sheet + unlisted + own);
    assert.deepEqual(await inside(held), []);
    await press();
    assert.deepEqual(await inside(held), [`${LISTED}lib.js`, `${LISTED}lib.css`]);
    await press();
    assert.deepEqual(await inside(held), []);
  });

  const refused: Record<string, string> = {
    "https://other.test/ajax/lib.js": `<script src="https://other.test/ajax/lib.js"></script>`,
    "https://sub.library.test/ajax/lib.js": `<script src="https://sub.library.test/ajax/lib.js"></script>`,
    "http://library.test/ajax/lib.js": `<script src="http://library.test/ajax/lib.js"></script>`,
    "https://library.test/else/lib.js": `<script src="https://library.test/else/lib.js"></script>`,
    "https://library.test/ajaxed/lib.css": `<style>@import url("https://library.test/ajaxed/lib.css");</style>`,
    [`${LISTED}image`]: `<img src="${LISTED}image">`,
    [`${LISTED}background`]: `<style>html { background: url("${LISTED}background"); }</style>`,
    [`${LISTED}video`]: `<video src="${LISTED}video" preload="auto"></video>`,
    [`${LISTED}frame`]: `<iframe src="${LISTED}frame"></iframe>`,
    [`${LISTED}object`]: `<object data="${LISTED}object"></object>`,
    [`${LISTED}fetch`]: `<script>fetch("${LISTED}fetch").catch(() => {})</script>`,
    [`${LISTED}beacon`]: `<script>navigator.sendBeacon("${LISTED}beacon")</script>`,
    [`${LISTED}events`]: `<script>new EventSource("${LISTED}events")</script>`,
  };

  test("another host, path, or scheme, and an image, media, a frame, or a request to a listed one, stay refused, though each is heard from an unsealed page", async () => {
    const content = Object.values(refused).join("\n");
    await show(content + script);
    await press();
    assert.deepEqual(askedFor(), [`${LISTED}lib.js`]);
    asked = [];
    await page.evaluate(`(async () => {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.srcdoc = ${JSON.stringify(content)};
      document.querySelector("main").replaceChildren(frame);
      await new Promise((resolve) => setTimeout(resolve, 500));
    })()`);
    assert.deepEqual([...new Set(askedFor())].sort(), Object.keys(refused).sort());
  });

  for (const entry of [
    "",
    "*",
    "https:",
    "https://",
    "https://*",
    "https://*.test/",
    "http://library.test/",
    "//library.test/",
    "library.test",
    "data:",
    "'unsafe-eval'",
    "https://library.test/ https:",
    " https://library.test/",
    "https://library.test/\nhttps:",
    "https://library.test/;",
    "https://library.test/,https:",
    "https://library.test/'",
    'https://library.test/"',
    "https://library.test/*",
    "https://library.test/?v=1",
    "https://library.test/#a",
    "https://user@library.test/",
    "https://library.test:port/",
    "https://library.test:99999/",
  ]) {
    test(`the entry ${JSON.stringify(entry)} is skipped, and a valid one beside it kept`, async () => {
      await show(script + own, [entry]);
      assert.equal((await press()).policy, `${EMPTY}; script-src 'unsafe-inline' 'unsafe-eval'`);
      assert.deepEqual([askedFor(), await page.evaluate("told")], [[], ["own"]]);
      await show(script + own, [entry, LISTED]);
      assert.ok(
        (await press()).policy.endsWith(`; script-src 'unsafe-inline' 'unsafe-eval' ${LISTED}`),
      );
    });
  }

  test("an entry whose path doesn't end in a slash lists that one file", async () => {
    const under = `<script src="${LISTED}lib.js/more.js"></script>`;
    await show(script + under, [`${LISTED}lib.js`]);
    await press();
    assert.deepEqual(askedFor(), [`${LISTED}lib.js`]);
    assert.equal((await show(under, [`${LISTED}lib.js`])).button, null);
  });

  for (const [what, content, label] of [
    ["a listed script alone", script, "Run scripts"],
    ["a listed sheet alone", sheet, "Load styles"],
    [
      "a listed sheet its style imports",
      `<style>@import "${LISTED}lib.css";</style>`,
      "Load styles",
    ],
    ["a listed sheet and a script", sheet + own, "Run scripts"],
    ["an unlisted script", `<script src="https://other.test/a.js"></script>`, null],
    ["an unlisted sheet", `<link rel="stylesheet" href="https://other.test/a.css">`, null],
    ["a listed address in a link", `<a href="${LISTED}">x</a>`, null],
  ] as [string, string, string | null][]) {
    test(`a page with ${what} offers ${label ?? "no button"}`, async () => {
      assert.equal((await show(content)).button, label);
    });
  }

  test("Load styles loads a listed sheet with the scripts still off, and Remove styles unloads it", async () => {
    await show(sheet);
    assert.deepEqual(askedFor(), []);
    const loaded = await press();
    assert.deepEqual([loaded.button, loaded.sandbox], ["Remove styles", ""]);
    assert.doesNotMatch(loaded.policy, /script-src/);
    assert.deepEqual(askedFor(), [`${LISTED}lib.css`, `${LISTED}lib.woff2`]);
    const color = `getComputedStyle(document.querySelector("p")).color`;
    assert.equal(await inside(color), "rgb(1, 2, 3)");
    assert.equal((await press()).button, "Load styles");
    assert.equal(await inside(color), "rgb(0, 0, 0)");
  });

  test("a library that fails to load leaves the page without it, and the viewer as it was", async () => {
    offline = true;
    try {
      await show(script + sheet + own);
      assert.equal((await press()).button, "Stop scripts");
      assert.equal(askedFor().length, 2);
      assert.deepEqual(await page.evaluate("told"), ["own"]);
      assert.equal(await inside(`document.querySelector("p").textContent`), "styled");
    } finally {
      offline = false;
    }
  });

  test("a change to the libraries starts the page again unopened, and the same list in a new array doesn't", async () => {
    await show(own);
    await press();
    await page.evaluate(`(viewer.libraries = [${JSON.stringify(LISTED)}], settled())`);
    assert.equal((await page.evaluate("seen()")).button, "Stop scripts");
    await page.evaluate(`(viewer.libraries = [], settled())`);
    assert.equal((await page.evaluate("seen()")).button, "Run scripts");
  });

  test("a host's page is given the frame that an HTML artifact of its text is, before the press and after", async () => {
    const outward =
      `<meta http-equiv="Content-Security-Policy" content="default-src *"><base href="${LISTED}">` +
      `<link rel="preconnect" href="https://else.test/"><img src="${LISTED}lib.png">` +
      `<a href="https://else.test/">x</a><form action="https://else.test/"></form>` +
      `<script src="https://else.test/lib.js"></script>`;
    const given = `[...viewer.shadowRoot.querySelector("iframe").attributes]
      .map(({ name, value }) => [name, value])`;
    const frames = async (content: string, fields: Record<string, unknown>) => {
      const closed = [await show(content, [LISTED], fields), await page.evaluate(given)];
      const unasked = askedFor();
      return {
        closed,
        unasked,
        opened: [await press(), await page.evaluate(given)],
        asked: askedFor(),
      };
    };
    for (const [html, loaded] of [
      [`\uFEFF${outward}${script}${sheet}${own}`, ["lib.css", "lib.js", "lib.woff2"]],
      [`${outward}${sheet}`, ["lib.css", "lib.woff2"]],
    ] as const) {
      const hosted = await frames("# One", { contentType: "text/markdown", page: { html } });
      assert.deepEqual(hosted, await frames(html, {}));
      assert.deepEqual(
        [hosted.unasked, hosted.asked],
        [[], loaded.map((file) => `${LISTED}${file}`)],
      );
    }
  });

  test("a page is held to its host's policy too: a strict one refuses its scripts and libraries, and the documented one lets them run", async () => {
    const under = async (policy: string) => {
      const host = await browser.open(`${server.origin}/test/fixtures/components.html`);
      await host.evaluate(`window.verdict.then(async () => {
        await import("/dist/artifact-viewer.js");
        document.head.append(Object.assign(document.createElement("meta"),
          { httpEquiv: "Content-Security-Policy", content: ${JSON.stringify(policy)} }));
      })`);
      try {
        await intercept(host);
        asked = [];
        return await host.evaluate(`(async () => {
          const told = [];
          addEventListener("message", ({ data }) => told.push(data));
          const viewer = Object.assign(document.createElement("sl-artifact-viewer"), {
            contentType: "text/html", preview: true, libraries: ["${LISTED}"],
            content: ${JSON.stringify(`<script>eval('parent.postMessage("own", "*")')</script>${script}${sheet}`)} });
          document.querySelector("main").replaceChildren(viewer);
          await viewer.updateComplete;
          viewer.shadowRoot.querySelector(".scripts").click();
          await viewer.updateComplete;
          await new Promise((resolve) => setTimeout(resolve, 200));
          return told;
        })()`);
      } finally {
        await host.close();
      }
    };
    const all = [`${LISTED}lib.css`, `${LISTED}lib.js`, `${LISTED}lib.woff2`];
    const strict = "script-src 'self'; style-src 'self'; font-src 'self'; frame-src 'none'";
    const documented =
      `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${LISTED}; style-src 'self' 'unsafe-inline' ${LISTED}; ` +
      `font-src 'self' data: blob: ${LISTED}; img-src 'self' data: blob:; frame-src 'none'`;
    assert.deepEqual([await under(strict), askedFor()], [[], []]);
    assert.deepEqual(
      [await under(documented.replace("'unsafe-inline'", "'unsafe-inline' 'nonce-a'")), askedFor()],
      [["library"], all],
      "a nonce beside 'unsafe-inline' cancels it",
    );
    assert.deepEqual([(await under(documented)).sort(), askedFor()], [["library", "own"], all]);
  });
});
