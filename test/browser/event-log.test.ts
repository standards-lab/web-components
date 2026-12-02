import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { served } from "./support/served.ts";

interface Shown {
  type: string;
  time: string | null;
  datetime: string | null;
  meta: [string, string][];
  summary: string | null;
  open: boolean | null;
  data: string | null;
  note: string | null;
}

interface Read {
  frame: (string | null)[];
  list: string | null;
  empty: string | null;
  events: Shown[];
  sent: string[];
}

interface Where {
  top: number;
  end: number;
}

describe("event log", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/event-log.js");
      window.mount = async (events) => {
        const log = Object.assign(document.createElement("sl-event-log"), { events });
        window.sent = [];
        const original = log.dispatchEvent.bind(log);
        log.dispatchEvent = (event) => (window.sent.push(event.type), original(event));
        document.querySelector("main").replaceChildren(log);
        await log.updateComplete;
        return log;
      };
      window.read = async () => {
        const log = document.querySelector("sl-event-log");
        await log.updateComplete;
        const root = log.shadowRoot;
        const frame = root.querySelector(".frame");
        return {
          frame: ["role", "aria-live", "aria-relevant", "aria-label", "tabindex"].map((name) =>
            frame.getAttribute(name)),
          list: root.querySelector("ol")?.localName ?? null,
          empty: root.querySelector(".empty")?.textContent ?? null,
          events: [...root.querySelectorAll("ol > li")].map((event) => {
            const time = event.querySelector("time");
            const details = event.querySelector("details");
            return {
              type: event.querySelector(".type").textContent,
              time: time && time.textContent.replace(/\\s+/g, " "),
              datetime: time && time.getAttribute("datetime"),
              meta: [...event.querySelectorAll(".meta > .pair")].map((pair) => [
                pair.querySelector("dt").textContent,
                pair.querySelector("dd").textContent,
              ]),
              summary: details?.querySelector("summary").textContent ?? null,
              open: details ? details.open : null,
              data: details?.querySelector("pre").textContent ?? null,
              note: event.querySelector(".no-data")?.textContent ?? null,
            };
          }),
          sent: window.sent,
        };
      };
    })`);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  const mount = (events: unknown[]) =>
    page.evaluate(`window.mount(${JSON.stringify(events)}).then(() => {})`);
  const read = (): Promise<Read> => page.evaluate("window.read()");

  const run = "0193a5c2-7e4b-7c1d-9f2a-3b4c5d6e7f80";
  const names = ["upload", "metadata", "extraction", "chunks", "embeddings"];
  const stage = (index: number) => ({
    id: `${run}.${index + 1}`,
    type: "emulator.run.stage",
    source: "/emulator/lab-a",
    subject: run,
    time: `2026-10-29T15:42:0${index}Z`,
    data: { stage: names[index], position: index + 1, stage_count: 5, document_id: "doc-1" },
  });
  const stages = (count: number) => Array.from({ length: count }, (_, index) => stage(index));

  test("an empty log says so, in its frame, a polite log of additions", async () => {
    await mount([]);
    const { frame, list, empty, events } = await read();
    assert.deepEqual(frame, ["log", "polite", "additions", "Events", null]);
    assert.equal(list, null);
    assert.equal(empty, "No events yet.");
    assert.deepEqual(events, []);
  });

  test("each event shows its type, its time, its source, subject, and id, and its data collapsed", async () => {
    await mount(stages(2));
    const { frame, list, events } = await read();
    assert.deepEqual(frame, ["log", "polite", "additions", "Events", null]);
    assert.equal(list, "ol");
    assert.deepEqual(events[0], {
      type: "emulator.run.stage",
      time: "Oct 29, 2026, 3:42:00 PM",
      datetime: "2026-10-29T15:42:00.000Z",
      meta: [
        ["source", "/emulator/lab-a"],
        ["subject", run],
        ["id", `${run}.1`],
      ],
      summary: "Data",
      open: false,
      data: '{\n  "stage": "upload",\n  "position": 1,\n  "stage_count": 5,\n  "document_id": "doc-1"\n}',
      note: null,
    });
    assert.equal(
      events[1].time,
      "Oct 29, 2026, 3:42:01 PM",
      "en-US at UTC, as launch() starts the browser",
    );
  });

  test("the events show in the order given, not by time", async () => {
    const given = [stage(3), stage(0), stage(4), stage(1)];
    await mount(given);
    assert.deepEqual(
      (await read()).events.map(({ meta }) => meta.at(-1)?.[1]),
      given.map(({ id }) => id),
    );
  });

  test("data shows pretty-printed: an object or array as JSON, a string as it is, null, and a bigint's digits", async () => {
    await page.evaluate(`window.mount([
      { id: "1", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: { a: [1, { b: true }] } },
      { id: "2", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: "Read from page 1.\\nThen page 2." },
      { id: "3", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: null },
      { id: "4", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: [] },
      { id: "5", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: 0 },
      { id: "6", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: { big: 9007199254740993n } },
    ]).then(() => {})`);
    assert.deepEqual(
      (await read()).events.map(({ data }) => data),
      [
        '{\n  "a": [\n    1,\n    {\n      "b": true\n    }\n  ]\n}',
        "Read from page 1.\nThen page 2.",
        "null",
        "[]",
        "0",
        '{\n  "big": "9007199254740993"\n}',
      ],
    );
  });

  test("data JSON can't write shows as its String(); absent data shows a note in the details' place", async () => {
    await page.evaluate(`(() => {
      const circular = { name: "loop" };
      circular.self = circular;
      return window.mount([
        { id: "1", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: circular },
        { id: "2", type: "t", source: "s", time: "2026-10-29T15:42:00Z", data: Symbol("token") },
        { id: "3", type: "t", source: "s", time: "2026-10-29T15:42:00Z" },
      ]).then(() => {});
    })()`);
    assert.deepEqual(
      (await read()).events.map(({ summary, data, note }) => [summary, data, note]),
      [
        ["Data", "[object Object]", null],
        ["Data", "Symbol(token)", null],
        [null, null, "No data"],
      ],
    );
  });

  test("a subject absent or null shows no subject; a time that doesn't parse shows none; a Date is a time", async () => {
    await page.evaluate(`window.mount([
      { id: "1", type: "t", source: "s", time: "not a time", data: 1 },
      { id: "2", type: "t", source: "s", subject: null, time: new Date(Date.UTC(2026, 9, 29, 9, 5, 3)), data: 2 },
    ]).then(() => {})`);
    const { events } = await read();
    assert.deepEqual(
      events.map(({ time, meta }) => [time, meta.map(([label]) => label)]),
      [
        [null, ["source", "id"]],
        ["Oct 29, 2026, 9:05:03 AM", ["source", "id"]],
      ],
    );
  });

  test("an event without a time shows its type, source, subject, and id, its head the type alone", async () => {
    const untimed = { ...stage(0), time: undefined };
    await mount([untimed, { ...stage(1), time: null }, stage(2)]);
    const { events } = await read();
    assert.deepEqual(
      events.map(({ type, time, datetime, meta }) => [type, time, datetime, meta]),
      [0, 1, 2].map((index) => [
        "emulator.run.stage",
        index === 2 ? "Oct 29, 2026, 3:42:02 PM" : null,
        index === 2 ? "2026-10-29T15:42:02.000Z" : null,
        [
          ["source", "/emulator/lab-a"],
          ["subject", run],
          ["id", `${run}.${index + 1}`],
        ],
      ]),
    );
    const heads: { text: string; children: number; head: number; type: number }[] =
      await page.evaluate(`[
        ...document.querySelector("sl-event-log").shadowRoot.querySelectorAll(".head"),
      ].map((head) => ({
        text: head.textContent.replace(/\\s+/g, " ").trim(),
        children: head.children.length,
        head: head.getBoundingClientRect().height,
        type: head.querySelector(".type").getBoundingClientRect().height,
      }))`);
    assert.deepEqual(
      heads.slice(0, 2).map(({ text, children }) => [text, children]),
      [
        ["emulator.run.stage", 1],
        ["emulator.run.stage", 1],
      ],
    );
    assert.equal(heads[0].head, heads[0].type);
    assert.equal(heads[0].head, heads[2].head);
  });

  test("each event's source, subject, and id sit each on its own line, spaced by the width's step, at a wide and a narrow width", async () => {
    await mount([stage(0)]);
    for (const [width, token] of [
      ["40rem", "--space-3xs"],
      ["20rem", "--space-2xs"],
    ]) {
      const {
        boxes,
        step,
      }: { boxes: { label: string; top: number; bottom: number }[]; step: number } =
        await page.evaluate(`(async () => {
        const log = document.querySelector("sl-event-log");
        log.style.inlineSize = ${JSON.stringify(width)};
        await log.updateComplete;
        const meta = log.shadowRoot.querySelector(".meta");
        const boxes = [...meta.querySelectorAll(":scope > .pair")].map((pair) => {
          const { top, bottom } = pair.getBoundingClientRect();
          return { label: pair.querySelector("dt").textContent, top, bottom };
        });
        const probe = meta.appendChild(document.createElement("span"));
        probe.style.inlineSize = "var(${token})";
        probe.style.display = "block";
        const step = parseFloat(getComputedStyle(probe).inlineSize);
        probe.remove();
        return { boxes, step };
      })()`);
      assert.deepEqual(
        boxes.map(({ label }) => label),
        ["source", "subject", "id"],
        `${width}: the pairs`,
      );
      assert.ok(step > 0, `${width}: ${token} resolves to ${step}px`);
      for (const [index, { label, top }] of boxes.entries()) {
        if (index === 0) continue;
        const above = boxes[index - 1];
        assert.ok(
          top >= above.bottom - 0.5,
          `${width}: ${label} at ${top} shares a line with ${above.label}, its bottom at ${above.bottom}`,
        );
        const gap = top - above.bottom;
        assert.ok(
          Math.abs(gap - step) < 0.5,
          `${width}: ${gap}px between ${above.label} and ${label}, not ${token}'s ${step}px`,
        );
      }
    }
  });

  const pairs = (): Promise<
    { label: string; labelTitle: string; value: string; title: string }[][]
  > =>
    page.evaluate(`[
      ...document.querySelector("sl-event-log").shadowRoot.querySelectorAll(".event"),
    ].map((event) => [...event.querySelectorAll(".meta > .pair")].map((pair) => ({
      label: pair.querySelector("dt").textContent,
      labelTitle: pair.querySelector("dt").title,
      value: pair.querySelector("dd").textContent,
      title: pair.querySelector("dd").title,
    })))`);

  test("an event's extensions show under its id, each labelled by its name, in name order, its name and value in their titles", async () => {
    await mount([
      {
        ...stage(0),
        extensions: { layer: "ingest", correlationid: "corr-1", causationid: "cause-1", b2: "x" },
      },
    ]);
    const [shown] = await pairs();
    assert.deepEqual(
      shown.map(({ label, labelTitle, value, title }) => [label, labelTitle, value, title]),
      [
        ["source", "", "/emulator/lab-a", ""],
        ["subject", "", run, run],
        ["id", "", `${run}.1`, `${run}.1`],
        ["b2", "b2", "x", "x"],
        ["causationid", "causationid", "cause-1", "cause-1"],
        ["correlationid", "correlationid", "corr-1", "corr-1"],
        ["layer", "layer", "ingest", "ingest"],
      ],
    );
    await mount([{ ...stage(0), extensions: { layer: "ingest", b2: "x" } }]);
    const [again] = await pairs();
    assert.deepEqual(
      again.slice(3).map(({ label }) => label),
      ["b2", "layer"],
      "the same order whatever order the map was written in",
    );
  });

  test("an extension whose value isn't a non-empty string, an empty map, and extensions that aren't a map show nothing", async () => {
    await page.evaluate(`window.mount([
      { id: "1", type: "t", source: "s", data: 1, extensions: { a: 1, b: null, c: { x: "y" }, d: "", e: true, f: ["g"], kept: "yes" } },
      { id: "2", type: "t", source: "s", data: 1, extensions: {} },
      { id: "3", type: "t", source: "s", data: 1, extensions: null },
      { id: "4", type: "t", source: "s", data: 1, extensions: ["a", "b"] },
      { id: "5", type: "t", source: "s", data: 1, extensions: "layer" },
      { id: "6", type: "t", source: "s", data: 1, extensions: 7 },
      { id: "7", type: "t", source: "s", data: 1, extensions: { "": "nameless" } },
    ]).then(() => {})`);
    assert.deepEqual(
      (await read()).events.map(({ meta }) => meta.map(([label]) => label)),
      [
        ["source", "id", "kept"],
        ["source", "id"],
        ["source", "id"],
        ["source", "id"],
        ["source", "id"],
        ["source", "id"],
        ["source", "id"],
      ],
    );
  });

  test("an event without extensions shows as it did, the same lines and the same height", async () => {
    const measure = (): Promise<{ meta: [string, string][]; height: number }[]> =>
      page.evaluate(`(async () => {
        const log = document.querySelector("sl-event-log");
        log.style.inlineSize = "30rem";
        await log.updateComplete;
        return [...log.shadowRoot.querySelectorAll(".event")].map((event) => ({
          meta: [...event.querySelectorAll(".meta > .pair")].map((pair) => [
            pair.querySelector("dt").textContent,
            pair.querySelector("dd").textContent,
          ]),
          height: event.getBoundingClientRect().height,
        }));
      })()`);
    await mount([stage(0)]);
    const [plain] = await measure();
    await mount([{ ...stage(0), extensions: {} }]);
    const [empty] = await measure();
    await mount([{ ...stage(0), extensions: { a: 1 } }]);
    const [invalid] = await measure();
    assert.deepEqual(plain.meta, [
      ["source", "/emulator/lab-a"],
      ["subject", run],
      ["id", `${run}.1`],
    ]);
    assert.deepEqual(empty, plain, "an empty map");
    assert.deepEqual(invalid, plain, "a map of no string value");
  });

  test("a long extension name or value is cut with an ellipsis on its own line, the log neither widened nor scrolled sideways", async () => {
    const long = "segment-".repeat(30);
    const lines = `(part) => {
      const range = document.createRange();
      range.selectNodeContents(part);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    }`;
    for (const parent of ["width: 20rem", "width: 40rem", "display: inline-block"]) {
      const measured: {
        width: number;
        sideways: number;
        cut: { text: string; lines: number; cut: boolean; ellipsis: string; inside: boolean }[];
      }[] = [];
      for (const extensions of [undefined, { [long]: long, layer: `${long}end` }]) {
        measured.push(
          await page.evaluate(`(async () => {
            const holder = document.createElement("div");
            holder.style.cssText = ${JSON.stringify(parent)};
            const log = Object.assign(document.createElement("sl-event-log"), {
              events: [{ ...${JSON.stringify(stage(0))}, extensions: ${JSON.stringify(extensions ?? null)} }],
            });
            holder.append(log);
            document.querySelector("main").replaceChildren(holder);
            await log.updateComplete;
            const root = log.shadowRoot;
            const box = log.getBoundingClientRect();
            const frame = root.querySelector(".frame");
            return {
              width: box.width,
              sideways: frame.scrollWidth - frame.clientWidth,
              cut: [...root.querySelectorAll(".pair")].slice(3).flatMap((pair) =>
                [...pair.children].map((part) => {
                  const rect = part.getBoundingClientRect();
                  return {
                    text: part.textContent,
                    lines: (${lines})(part),
                    cut: part.scrollWidth > part.clientWidth,
                    ellipsis: getComputedStyle(part).textOverflow,
                    inside: rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5,
                  };
                })),
            };
          })()`),
        );
      }
      const [plain, extended] = measured;
      assert.equal(extended.width, plain.width, `${parent}: the log widened`);
      assert.ok(
        extended.sideways <= 0,
        `${parent}: the frame scrolls sideways by ${extended.sideways}`,
      );
      assert.deepEqual(
        extended.cut.map(({ text }) => text),
        ["layer", `${long}end`, long, long],
        `${parent}: the names and values, whole in the DOM`,
      );
      for (const { text, lines, cut, ellipsis, inside } of extended.cut) {
        const where = `${parent}, ${text.slice(0, 16)}`;
        assert.equal(lines, 1, `${where}: on ${lines} lines`);
        assert.equal(ellipsis, "ellipsis", `${where}: cut without an ellipsis`);
        assert.ok(inside, `${where}: outside the log`);
        if (text !== "layer") assert.ok(cut, `${where}: whole on its line`);
      }
    }
  });

  test("events of one id from two sources are two events, each keeping its own node", async () => {
    const a = stage(0);
    const b = { ...stage(0), source: "/emulator/lab-b" };
    await mount([a, b]);
    assert.deepEqual(
      (await read()).events.map(({ meta }) => meta[0][1]),
      ["/emulator/lab-a", "/emulator/lab-b"],
    );
    const moved = await page.evaluate(`(async () => {
      const log = document.querySelector("sl-event-log");
      const before = [...log.shadowRoot.querySelectorAll(".event")];
      before[1].querySelector("details").open = true;
      log.events = ${JSON.stringify([b, a])};
      await log.updateComplete;
      const after = [...log.shadowRoot.querySelectorAll(".event")];
      return after.length === 2 && after[0] === before[1] && after[1] === before[0];
    })()`);
    assert.ok(moved, "each event's node moves with it");
    assert.deepEqual(
      (await read()).events.map(({ meta, open }) => [meta[0][1], open]),
      [
        ["/emulator/lab-b", true],
        ["/emulator/lab-a", false],
      ],
      "keyed by id alone, the details opened on lab-b's row would stay on the second row",
    );
  });

  test("events appended leave those shown in their own nodes and places, an opened details open", async () => {
    for (const width of ["20rem", "40rem"]) {
      await mount(stages(2));
      const measured: { count: number; same: boolean; boxes: number[][]; open: boolean[] }[] = [];
      for (const count of [2, 3, 4, 5]) {
        measured.push(
          await page.evaluate(`(async () => {
            const log = document.querySelector("sl-event-log");
            log.style.inlineSize = ${JSON.stringify(width)};
            log.events = ${JSON.stringify(stages(count))};
            await log.updateComplete;
            const events = [...log.shadowRoot.querySelectorAll(".event")];
            if (!window.nodes) {
              window.nodes = events;
              events[1].querySelector("details").open = true;
            }
            const box = (part) => {
              const { left, top, width, height } = part.getBoundingClientRect();
              return [left, top, width, height].map(Math.round);
            };
            return {
              count: events.length,
              same: window.nodes.every((node, index) => node === events[index]),
              boxes: window.nodes.map(box),
              open: window.nodes.map((node) => node.querySelector("details").open),
            };
          })()`),
        );
      }
      await page.evaluate("delete window.nodes");
      for (const [index, { count, same, boxes, open }] of measured.entries()) {
        const where = `${width}, ${count} events`;
        assert.equal(count, index + 2, `${where}: the events`);
        assert.ok(same, `${where}: the same nodes`);
        assert.deepEqual(boxes, measured[0].boxes, `${where}: the first two events' boxes`);
        assert.deepEqual(open, [false, true], `${where}: the details' open states`);
      }
    }
  });

  test("held, the frame follows the newest event only when at its end, and the first events open at the top", async () => {
    await mount(stages(3));
    const scrolled: { first: Where; followed: Where; kept: Where } =
      await page.evaluate(`(async () => {
      const log = document.querySelector("sl-event-log");
      log.style.blockSize = "10rem";
      const frame = log.shadowRoot.querySelector(".frame");
      const append = async (count) => {
        log.events = ${JSON.stringify(stages(5))}.slice(0, count);
        await log.updateComplete;
      };
      const where = () => ({
        top: Math.round(frame.scrollTop),
        end: Math.round(frame.scrollHeight - frame.clientHeight),
      });
      log.events = [];
      await log.updateComplete;
      await append(3);
      const first = where();
      frame.scrollTop = frame.scrollHeight;
      await append(4);
      const followed = where();
      frame.scrollTop = 0;
      await append(5);
      const kept = where();
      return { first, followed, kept };
    })()`);
    assert.ok(scrolled.first.end > 0, `the frame scrolls: ${JSON.stringify(scrolled.first)}`);
    assert.equal(scrolled.first.top, 0, "the first events open at the top");
    assert.equal(scrolled.followed.top, scrolled.followed.end, "at its end, it follows");
    assert.equal(scrolled.kept.top, 0, "scrolled up, it keeps its place");
    assert.ok(scrolled.kept.end > scrolled.followed.end, "the fifth event added to its scroll");
  });

  test("held under a page zoom, the frame goes on following, its end a fraction of a pixel off", async () => {
    const lost: string[] = await page.evaluate(`(async () => {
      const lost = [];
      const event = (index) => ({ ...${JSON.stringify(stage(0))}, id: "${run}." + index });
      for (const [zoom, height] of [["0.9", "157.3px"], ["1.1", "9.77rem"], ["1.33", "10rem"], ["0.67", "9.77rem"]]) {
        const main = document.querySelector("main");
        main.style.zoom = zoom;
        const log = document.createElement("sl-event-log");
        log.style.blockSize = height;
        main.replaceChildren(log);
        log.events = [event(0), event(1), event(2)];
        await log.updateComplete;
        const frame = log.shadowRoot.querySelector(".frame");
        frame.scrollTop = frame.scrollHeight;
        for (let count = 4; count < 24; count++) {
          log.events = Array.from({ length: count }, (_, index) => event(index));
          await log.updateComplete;
          const short = frame.scrollHeight - frame.clientHeight - frame.scrollTop;
          if (short > 8) {
            lost.push(zoom + " " + height + ": " + short.toFixed(1) + "px short at " + count + " events");
            break;
          }
        }
        main.style.zoom = "";
      }
      return lost;
    })()`);
    assert.deepEqual(lost, []);
  });

  test("the keyboard reaches each event's data toggle by Tab, and Enter and Space open and close it", async () => {
    await mount(stages(2));
    const key = async (name: string, code: string, text?: string) => {
      const event = {
        key: name,
        code,
        windowsVirtualKeyCode: name === "Tab" ? 9 : name === "Enter" ? 13 : 32,
      };
      await page.cdp("Input.dispatchKeyEvent", {
        type: "keyDown",
        ...event,
        ...(text ? { text, unmodifiedText: text } : {}),
      });
      await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    };
    await page.evaluate(`(() => {
      const before = Object.assign(document.createElement("button"), { textContent: "before" });
      document.querySelector("main").prepend(before);
      before.focus();
    })()`);
    const state = (): Promise<{ focused: string | null; index: number; open: boolean[] }> =>
      page.evaluate(`(() => {
        const root = document.querySelector("sl-event-log").shadowRoot;
        return {
          focused: root.activeElement?.localName ?? null,
          index: [...root.querySelectorAll("summary")].indexOf(root.activeElement),
          open: [...root.querySelectorAll("details")].map((details) => details.open),
        };
      })()`);
    await key("Tab", "Tab");
    assert.deepEqual(await state(), { focused: "summary", index: 0, open: [false, false] });
    await key("Enter", "Enter", "\r");
    assert.deepEqual(await state(), { focused: "summary", index: 0, open: [true, false] });
    await key("Tab", "Tab");
    await key(" ", "Space", " ");
    assert.deepEqual(await state(), { focused: "summary", index: 1, open: [true, true] });
    await key("Enter", "Enter", "\r");
    assert.deepEqual(await state(), { focused: "summary", index: 1, open: [true, false] });
  });

  test("the log sends no event as events arrive and its details open", async () => {
    await mount(stages(1));
    await page.evaluate(`(async () => {
      const log = document.querySelector("sl-event-log");
      for (const events of ${JSON.stringify([stages(3), stages(5), []])}) {
        log.events = events;
        await log.updateComplete;
        log.shadowRoot.querySelector("summary")?.click();
      }
    })()`);
    assert.deepEqual((await read()).sent, []);
  });
});
