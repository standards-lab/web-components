import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { served } from "./support/served.ts";

interface Stage {
  name: string;
  position: number;
  state: "pending" | "active" | "complete" | "incomplete" | "failed";
  completedAt: string | null;
  failedAt?: string | null;
  startedAt?: string | null;
  attempt?: unknown;
  note?: string | null;
  reason?: string | null;
}

interface Detail {
  duration: string | null;
  attempt: string | null;
  note: string | null;
}

interface Shown {
  list: [string, string | null];
  stages: {
    name: string;
    label: string;
    time: string | null;
    datetime: string | null;
    reason: string | null;
    marker: string;
    markerHidden: string | null;
    current: string | null;
  }[];
  sent: string[];
}

describe("stage timeline", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(`window.verdict.then(async () => {
      await import("/dist/stage-timeline.js");
      window.mount = async (stages) => {
        const timeline = Object.assign(document.createElement("sl-stage-timeline"), { stages });
        window.sent = [];
        const original = timeline.dispatchEvent.bind(timeline);
        timeline.dispatchEvent = (event) => (window.sent.push(event.type), original(event));
        document.querySelector("main").replaceChildren(timeline);
        await timeline.updateComplete;
        return timeline;
      };
      window.read = async () => {
        const timeline = document.querySelector("sl-stage-timeline");
        await timeline.updateComplete;
        const root = timeline.shadowRoot;
        const list = root.querySelector("ol");
        return {
          list: [list.localName, list.getAttribute("aria-label")],
          stages: [...list.children].map((step) => {
            const time = step.querySelector("time");
            const reason = step.querySelector(".reason");
            const marker = step.querySelector(".marker");
            return {
              name: step.querySelector(".name").textContent,
              label: step.querySelector(".label > .shown").textContent,
              time: time && time.textContent.replace(/\\s+/g, " "),
              datetime: time && time.getAttribute("datetime"),
              reason: reason && reason.textContent,
              marker: marker.querySelector("svg") ? "glyph" : marker.textContent.trim(),
              markerHidden: marker.getAttribute("aria-hidden"),
              current: step.getAttribute("aria-current"),
            };
          }),
          sent: window.sent,
        };
      };
      window.detail = async () => {
        const timeline = document.querySelector("sl-stage-timeline");
        await timeline.updateComplete;
        return [...timeline.shadowRoot.querySelectorAll(".stage")].map((step) => ({
          duration: step.querySelector(".duration > .shown")?.textContent ?? null,
          attempt: step.querySelector(".attempt > .shown")?.textContent.replace(/\\s+/g, " ") ?? null,
          note: step.querySelector(".note")?.textContent ?? null,
        }));
      };
      window.timers = new Set();
      const setTimer = window.setInterval;
      const clearTimer = window.clearInterval;
      window.setInterval = (...args) => {
        const id = setTimer(...args);
        window.timers.add(id);
        return id;
      };
      window.clearInterval = (id) => {
        window.timers.delete(id);
        clearTimer(id);
      };
    })`);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  const mount = (stages: Stage[]) =>
    page.evaluate(`window.mount(${JSON.stringify(stages)}).then(() => {})`);
  const read = (): Promise<Shown> => page.evaluate("window.read()");
  const detail = (): Promise<Detail[]> => page.evaluate("window.detail()");
  const timers = (): Promise<number> => page.evaluate("window.timers.size");

  const names = ["upload", "metadata", "extraction", "chunks", "embeddings"];
  const run = (...states: Stage["state"][]): Stage[] =>
    names.map((name, index) => ({
      name,
      position: index + 1,
      state: states[index],
      completedAt: states[index] === "complete" ? `2026-10-29T15:42:0${index}Z` : null,
    }));

  test("each stage shows its name, its state's label and marker, and its completion time", async () => {
    await mount(run("complete", "complete", "active", "pending", "pending"));
    const { list, stages } = await read();
    assert.deepEqual(list, ["ol", "Stages"]);
    assert.deepEqual(
      stages,
      [
        {
          name: "upload",
          label: "Complete",
          time: "Oct 29, 2026, 3:42:00 PM",
          datetime: "2026-10-29T15:42:00.000Z",
          reason: null,
          marker: "glyph",
          markerHidden: "true",
          current: null,
        },
        {
          name: "metadata",
          label: "Complete",
          time: "Oct 29, 2026, 3:42:01 PM",
          datetime: "2026-10-29T15:42:01.000Z",
          reason: null,
          marker: "glyph",
          markerHidden: "true",
          current: null,
        },
        {
          name: "extraction",
          label: "In progress",
          time: null,
          datetime: null,
          reason: null,
          marker: "3",
          markerHidden: "true",
          current: "step",
        },
        {
          name: "chunks",
          label: "Pending",
          time: null,
          datetime: null,
          reason: null,
          marker: "4",
          markerHidden: "true",
          current: null,
        },
        {
          name: "embeddings",
          label: "Pending",
          time: null,
          datetime: null,
          reason: null,
          marker: "5",
          markerHidden: "true",
          current: null,
        },
      ],
      "times in en-US at UTC, as launch() starts the browser",
    );
  });

  test("a failed stage is labelled Failed, its marker a glyph, and no stage is current", async () => {
    await mount(run("complete", "complete", "failed", "pending", "pending"));
    const { stages } = await read();
    assert.deepEqual(
      stages.map(({ label, marker, current }) => [label, marker, current]),
      [
        ["Complete", "glyph", null],
        ["Complete", "glyph", null],
        ["Failed", "glyph", null],
        ["Pending", "4", null],
        ["Pending", "5", null],
      ],
    );
  });

  const reason = `emulated failure: the document's name matches the fail rule "fail-at-*:extraction"`;
  const failedRun = (why: string): Stage[] =>
    run("complete", "complete", "failed", "pending", "pending").map((stage) =>
      stage.state === "failed"
        ? { ...stage, failedAt: "2026-10-29T15:42:16Z", reason: why }
        : stage,
    );

  test("a failed stage shows its failure time and, under its detail line, its reason; no other stage shows one", async () => {
    await mount(failedRun(reason));
    const { stages } = await read();
    assert.deepEqual(
      stages.map(({ name, label, time, datetime, reason }) => [
        name,
        label,
        time,
        datetime,
        reason,
      ]),
      [
        ["upload", "Complete", "Oct 29, 2026, 3:42:00 PM", "2026-10-29T15:42:00.000Z", null],
        ["metadata", "Complete", "Oct 29, 2026, 3:42:01 PM", "2026-10-29T15:42:01.000Z", null],
        ["extraction", "Failed", "Oct 29, 2026, 3:42:16 PM", "2026-10-29T15:42:16.000Z", reason],
        ["chunks", "Pending", null, null, null],
        ["embeddings", "Pending", null, null, null],
      ],
    );
    const placed: {
      below: boolean;
      start: boolean;
      reason: string;
      label: string;
      hues: string[];
    } = await page.evaluate(`(() => {
        const root = document.querySelector("sl-stage-timeline").shadowRoot;
        const step = root.querySelector(".failed");
        const rect = (selector) => step.querySelector(selector).getBoundingClientRect();
        const resolve = (value) => {
          const probe = root.appendChild(document.createElement("span"));
          probe.style.color = value;
          const resolved = getComputedStyle(probe).color;
          probe.remove();
          return resolved;
        };
        return {
          below: rect(".reason").top >= rect(".detail").bottom - 0.5,
          start: Math.abs(rect(".reason").left - rect(".name").left) < 0.5,
          reason: getComputedStyle(step.querySelector(".reason")).color,
          label: getComputedStyle(step.querySelector(".label")).color,
          hues: [resolve("var(--fg-2)"), resolve("var(--red)")],
        };
      })()`);
    assert.ok(placed.below, "the reason under the detail line");
    assert.ok(placed.start, "the reason at the name's start");
    assert.deepEqual([placed.reason, placed.label], placed.hues, "the reason muted, the label red");
  });

  test("an incomplete stage is labelled Incomplete in orange, a dash its marker, with its time, duration, attempt, note, and reason, and isn't the current step", async () => {
    await mount([
      ...run("complete").slice(0, 1),
      {
        name: "extraction",
        position: 2,
        state: "incomplete",
        startedAt: "2026-10-29T15:42:00Z",
        completedAt: "2026-10-29T15:42:16Z",
        failedAt: "2026-10-29T15:50:00Z",
        attempt: 2,
        note: "38 of 40 pages read",
        reason: "two pages hold no text",
      },
      { name: "chunks", position: 3, state: "active", completedAt: null },
      { name: "embeddings", position: 4, state: "incomplete", completedAt: null, reason: " " },
    ]);
    const { stages, sent } = await read();
    assert.deepEqual(
      stages.map(({ label, time, reason, marker, current }) => [
        label,
        time,
        reason,
        marker,
        current,
      ]),
      [
        ["Complete", "Oct 29, 2026, 3:42:00 PM", null, "glyph", null],
        ["Incomplete", "Oct 29, 2026, 3:42:16 PM", "two pages hold no text", "glyph", null],
        ["In progress", null, null, "3", "step"],
        ["Incomplete", null, null, "glyph", null],
      ],
    );
    assert.deepEqual((await detail())[1], {
      duration: "0:00:16",
      attempt: "Attempt 2",
      note: "38 of 40 pages read",
    });
    assert.deepEqual(sent, []);
    const mark: { colors: string[]; hues: string[]; dash: { width: number; height: number } } =
      await page.evaluate(`(() => {
        const root = document.querySelector("sl-stage-timeline").shadowRoot;
        const step = root.querySelector(".incomplete");
        const resolve = (value) => {
          const probe = root.appendChild(document.createElement("span"));
          probe.style.color = value;
          const resolved = getComputedStyle(probe).color;
          probe.remove();
          return resolved;
        };
        const marker = getComputedStyle(step.querySelector(".marker"));
        const { width, height } = step.querySelector("path").getBBox();
        return {
          colors: [getComputedStyle(step.querySelector(".label")).color,
            marker.backgroundColor, marker.borderTopColor, marker.color],
          hues: ["--orange", "--orange", "--orange", "--bg"].map((token) => resolve("var(" + token + ")")),
          dash: { width, height },
        };
      })()`);
    assert.deepEqual(mark.colors, mark.hues);
    assert.ok(mark.dash.width > 0 && mark.dash.height === 0, "a level stroke");
  });

  test("a failed stage's reason and time are part of its list item for assistive technology", async () => {
    await mount(failedRun(reason));
    interface AXNode {
      nodeId: string;
      ignored?: boolean;
      role?: { value: string };
      name?: { value: string };
      childIds?: string[];
    }
    const { nodes }: { nodes: AXNode[] } = await page.cdp("Accessibility.getFullAXTree", {});
    const byId = new Map(nodes.map((node) => [node.nodeId, node]));
    const text = (node: AXNode): string[] =>
      node.role?.value === "StaticText"
        ? node.ignored
          ? []
          : [node.name?.value ?? ""]
        : (node.childIds ?? []).flatMap((id) => {
            const child = byId.get(id);
            return child ? text(child) : [];
          });
    const items = nodes
      .filter((node) => node.role?.value === "listitem")
      .map((node) => text(node).join(" ").replace(/\s+/g, " ").trim());
    assert.deepEqual(items, [
      "upload Complete Oct 29, 2026, 3:42:00 PM",
      "metadata Complete Oct 29, 2026, 3:42:01 PM",
      `extraction Failed Oct 29, 2026, 3:42:16 PM ${reason}`,
      "chunks Pending",
      "embeddings Pending",
    ]);
  });

  test("a failed stage given its time in completedAt, as before failedAt, still shows it; failedAt wins when both are given", async () => {
    await mount([
      { name: "upload", position: 1, state: "failed", completedAt: "2026-10-29T15:42:07Z" },
      {
        name: "metadata",
        position: 2,
        state: "failed",
        completedAt: "2026-10-29T15:42:07Z",
        failedAt: "2026-10-29T15:42:09Z",
      },
      {
        name: "extraction",
        position: 3,
        state: "complete",
        completedAt: "2026-10-29T15:42:16Z",
        failedAt: "2026-10-29T15:42:31Z",
        reason,
      },
      {
        name: "chunks",
        position: 4,
        state: "failed",
        completedAt: null,
        failedAt: null,
        reason: "",
      },
    ]);
    assert.deepEqual(
      (await read()).stages.map(({ time, reason }) => [time, reason]),
      [
        ["Oct 29, 2026, 3:42:07 PM", null],
        ["Oct 29, 2026, 3:42:09 PM", null],
        ["Oct 29, 2026, 3:42:16 PM", null],
        [null, null],
      ],
    );
  });

  test("at 20rem, a long reason wraps inside the step's text column, the markers and text aligned", async () => {
    const long = `${reason}; the extractor gave up after reading /var/lib/pipeline/uploads/0193a5d2-7c10-7e4f-9a1b-2c3d4e5f6071/fail-at-extraction.txt and three retries`;
    await mount(failedRun(long));
    const measured: {
      lines: number;
      inside: boolean;
      start: boolean;
      fills: boolean;
      overflow: number;
      markers: number[];
      names: number[];
      after: boolean;
    } = await page.evaluate(`(async () => {
      const timeline = document.querySelector("sl-stage-timeline");
      timeline.style.inlineSize = "20rem";
      await timeline.updateComplete;
      const root = timeline.shadowRoot;
      const box = timeline.getBoundingClientRect();
      const reason = root.querySelector(".failed .reason");
      const rect = reason.getBoundingClientRect();
      const lineHeight = parseFloat(getComputedStyle(reason).lineHeight);
      const left = (selector) =>
        [...new Set([...root.querySelectorAll(selector)].map((part) => Math.round(part.getBoundingClientRect().left)))];
      const list = root.querySelector(".stages");
      return {
        lines: Math.round(rect.height / lineHeight),
        inside: rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5,
        start: Math.abs(rect.left - root.querySelector(".failed .name").getBoundingClientRect().left) < 0.5,
        fills: Math.abs(rect.right - root.querySelector(".failed").getBoundingClientRect().right) < 0.5,
        overflow: list.scrollWidth - list.clientWidth,
        markers: left(".marker"),
        names: left(".name"),
        after: root.querySelector(".failed + .stage").getBoundingClientRect().top > rect.bottom,
      };
    })()`);
    assert.ok(measured.lines > 2, `the reason on ${measured.lines} lines`);
    assert.ok(measured.inside, "the reason inside the timeline's box");
    assert.ok(measured.start, "the reason's lines at the name's start");
    assert.ok(measured.fills, "the reason's lines to the step's end");
    assert.ok(measured.overflow <= 0, `the list overflows by ${measured.overflow}`);
    assert.equal(measured.markers.length, 1, `markers at ${measured.markers}`);
    assert.equal(measured.names.length, 1, `names at ${measured.names}`);
    assert.ok(measured.after, "the next step after the reason");
  });

  test("a complete or failed stage shows its duration from its start to its time; a start that doesn't parse, or comes after the end, shows none", async () => {
    await mount([
      {
        name: "upload",
        position: 1,
        state: "complete",
        startedAt: "2026-10-29T15:42:00Z",
        completedAt: "2026-10-29T15:42:07Z",
      },
      {
        name: "metadata",
        position: 2,
        state: "failed",
        startedAt: "2026-10-29T14:40:00Z",
        completedAt: null,
        failedAt: "2026-10-29T15:42:16Z",
      },
      {
        name: "extraction",
        position: 3,
        state: "complete",
        startedAt: "not a time",
        completedAt: "2026-10-29T15:42:16Z",
      },
      {
        name: "chunks",
        position: 4,
        state: "complete",
        startedAt: "2026-10-29T15:43:00Z",
        completedAt: "2026-10-29T15:42:16Z",
      },
      {
        name: "embeddings",
        position: 5,
        state: "complete",
        startedAt: "2026-10-29T15:42:00Z",
        completedAt: null,
      },
      { name: "index", position: 6, state: "active", startedAt: "not a time", completedAt: null },
      {
        name: "publish",
        position: 7,
        state: "pending",
        startedAt: "2026-10-29T15:42:00Z",
        completedAt: null,
      },
    ]);
    assert.deepEqual(
      (await detail()).map(({ duration }) => duration),
      ["0:00:07", "1:02:16", null, null, null, null, null],
    );
    assert.equal(await timers(), 0, "no timer without an active stage's valid start");
  });

  test("an active stage's elapsed time ticks each second, and nothing moves or resizes", async () => {
    for (const width of ["20rem", "40rem"]) {
      await page.evaluate(`window.mount([
        { name: "upload", position: 1, state: "complete", completedAt: "2026-10-29T15:42:00Z" },
        { name: "metadata", position: 2, state: "active", attempt: 3, completedAt: null,
          startedAt: new Date(Date.now() - 65_000).toISOString() },
        { name: "extraction", position: 3, state: "pending", completedAt: null },
      ]).then((timeline) => { timeline.style.inlineSize = ${JSON.stringify(width)}; })`);
      const sample = `(async () => {
        const timeline = document.querySelector("sl-stage-timeline");
        await timeline.updateComplete;
        const box = (part) => {
          const { left, top, width, height } = part.getBoundingClientRect();
          return [left, top, width, height].map(Math.round);
        };
        const steps = [...timeline.shadowRoot.querySelectorAll(".stage")];
        return {
          text: timeline.shadowRoot.querySelector(".active .duration > .shown").textContent,
          boxes: steps.map((step) =>
            [step, ...step.querySelectorAll(".name, .label, .when, .duration, .attempt")].map(box)),
          host: box(timeline),
        };
      })()`;
      const first: { text: string; boxes: number[][][]; host: number[] } =
        await page.evaluate(sample);
      assert.match(first.text, /^0:01:0[56]$/, `${width}: ${first.text}`);
      const next: { text: string; boxes: number[][][]; host: number[] } =
        await page.evaluate(`(async () => {
        const timeline = document.querySelector("sl-stage-timeline");
        const shown = () => timeline.shadowRoot.querySelector(".active .duration > .shown").textContent;
        const before = shown();
        const until = performance.now() + 3000;
        while (shown() === before && performance.now() < until) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return ${sample};
      })()`);
      assert.notEqual(next.text, first.text, `${width}: the clock ticked`);
      assert.match(next.text, /^0:01:0[678]$/, `${width}: ${next.text}`);
      assert.deepEqual(next.boxes, first.boxes, `${width}: the steps' boxes`);
      assert.deepEqual(next.host, first.host, `${width}: the timeline's box`);
      assert.equal(await timers(), 1, `${width}: one timer`);
    }
  });

  test("the timer runs only while an active stage has a valid start, one at most, and stops on disconnect", async () => {
    const active = (startedAt: string | null): Stage[] => [
      { name: "upload", position: 1, state: "active", completedAt: null, startedAt },
      { name: "metadata", position: 2, state: "active", completedAt: null, startedAt },
    ];
    const live: number[] = [];
    const set = async (stages: Stage[]) => {
      await page.evaluate(`(async () => {
        const timeline = document.querySelector("sl-stage-timeline");
        timeline.stages = ${JSON.stringify(stages)};
        await timeline.updateComplete;
      })()`);
      live.push(await timers());
    };
    await mount(run("pending", "pending", "pending", "pending", "pending"));
    live.push(await timers());
    await set(active("2026-10-29T15:42:00Z"));
    await set(active(null));
    await set(active("not a time"));
    await set(active("2026-10-29T15:42:00Z"));
    await set(active("2026-10-29T15:43:00Z"));
    await set(run("complete", "complete", "complete", "complete", "complete"));
    await set(active("2026-10-29T15:42:00Z"));
    assert.deepEqual(live, [0, 1, 0, 0, 1, 1, 0, 1]);
    const moved: number[] = await page.evaluate(`(async () => {
      const timeline = document.querySelector("sl-stage-timeline");
      const counts = [];
      timeline.remove();
      counts.push(window.timers.size);
      document.querySelector("main").append(timeline);
      await timeline.updateComplete;
      counts.push(window.timers.size);
      timeline.remove();
      counts.push(window.timers.size);
      return counts;
    })()`);
    assert.deepEqual(moved, [0, 1, 0], "removed, put back, removed");
  });

  test("an attempt shows as Attempt n only above 1; a value that isn't a positive integer is ignored", async () => {
    await page.evaluate(`window.mount(
      [1, 2, 3, 0, -2, 2.5, "3", null, NaN, Infinity]
        .map((attempt, index) => ({ name: "s" + index, position: index + 1, state: "active", attempt }))
        .concat({ name: "complete", position: 11, state: "complete", attempt: 4 }),
    ).then(() => {})`);
    assert.deepEqual(
      (await detail()).map(({ attempt }) => attempt),
      [null, "Attempt 2", "Attempt 3", null, null, null, null, null, null, null, "Attempt 4"],
    );
  });

  test("a failed stage shows its note under its detail line and its reason under the note, at the name's start", async () => {
    const note = "retried after the extractor's worker restarted";
    await mount(
      failedRun(reason).map((stage) => (stage.state === "failed" ? { ...stage, note } : stage)),
    );
    assert.deepEqual(
      (await detail()).map(({ note }) => note),
      [null, null, note, null, null],
    );
    const placed: { noteBelow: boolean; reasonBelow: boolean; start: boolean; item: string } =
      await page.evaluate(`(() => {
        const step = document.querySelector("sl-stage-timeline").shadowRoot.querySelector(".failed");
        const rect = (selector) => step.querySelector(selector).getBoundingClientRect();
        return {
          noteBelow: rect(".note").top >= rect(".detail").bottom - 0.5,
          reasonBelow: rect(".reason").top >= rect(".note").bottom - 0.5,
          start: Math.abs(rect(".note").left - rect(".name").left) < 0.5,
          item: step.querySelector(".reason").textContent,
        };
      })()`);
    assert.ok(placed.noteBelow, "the note under the detail line");
    assert.ok(placed.reasonBelow, "the reason under the note");
    assert.ok(placed.start, "the note at the name's start");
    assert.equal(placed.item, reason);
  });

  test("a note shows with any state; an empty or blank one shows nothing", async () => {
    await mount(
      run("complete", "active", "pending", "pending", "failed").map((stage, index) => ({
        ...stage,
        note: ["done in one pass", "waiting on the worker", "queued", "", "  "][index],
      })),
    );
    assert.deepEqual(
      (await detail()).map(({ note }) => note),
      ["done in one pass", "waiting on the worker", "queued", null, null],
    );
  });

  test("a long note wraps inside the step's text column and never widens the timeline, at 20rem and in a parent sized to its content", async () => {
    const long = `a note that runs long: ${reason}; the extractor read /var/lib/pipeline/uploads/0193a5d2-7c10-7e4f-9a1b-2c3d4e5f6071/fail-at-extraction.txt three times`;
    const noted = run("complete", "active", "pending", "pending", "pending").map((stage) =>
      stage.state === "active" ? { ...stage, note: long } : stage,
    );
    await mount(noted);
    const narrow: { lines: number; inside: boolean; overflow: number } =
      await page.evaluate(`(async () => {
      const timeline = document.querySelector("sl-stage-timeline");
      timeline.style.inlineSize = "20rem";
      await timeline.updateComplete;
      const box = timeline.getBoundingClientRect();
      const note = timeline.shadowRoot.querySelector(".active .note");
      const rect = note.getBoundingClientRect();
      const list = timeline.shadowRoot.querySelector(".stages");
      return {
        lines: Math.round(rect.height / parseFloat(getComputedStyle(note).lineHeight)),
        inside: rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5,
        overflow: list.scrollWidth - list.clientWidth,
      };
    })()`);
    assert.ok(narrow.lines > 2, `the note on ${narrow.lines} lines`);
    assert.ok(narrow.inside, "the note inside the timeline's box");
    assert.ok(narrow.overflow <= 0, `the list overflows by ${narrow.overflow}`);
    const widths: number[] = await page.evaluate(`(async () => {
      const timeline = document.querySelector("sl-stage-timeline");
      timeline.style.inlineSize = "";
      const wrapper = document.createElement("div");
      wrapper.style.display = "inline-block";
      timeline.replaceWith(wrapper);
      wrapper.append(timeline);
      const widths = [];
      for (const stages of ${JSON.stringify([run("complete", "active", "pending", "pending", "pending"), noted])}) {
        timeline.stages = stages;
        await timeline.updateComplete;
        widths.push(timeline.getBoundingClientRect().width);
      }
      return widths;
    })()`);
    assert.ok(widths[0] > 0, `${widths[0]} wide`);
    assert.equal(widths[1], widths[0], "the note leaves the timeline's width");
  });

  test("the stages show in their positions' order, whatever order the list gives them", async () => {
    const stages = run("complete", "active", "pending", "pending", "pending");
    await mount([stages[3], stages[0], stages[4], stages[2], stages[1]]);
    assert.deepEqual(
      (await read()).stages.map(({ name }) => name),
      names,
    );
  });

  test("a completion time may be a Date; one that is absent, null, or unparseable shows none", async () => {
    await page.evaluate(`window.mount([
      { name: "upload", position: 1, state: "complete", completedAt: new Date(Date.UTC(2026, 9, 29, 9, 5, 3)) },
      { name: "metadata", position: 2, state: "complete" },
      { name: "extraction", position: 3, state: "complete", completedAt: null },
      { name: "chunks", position: 4, state: "complete", completedAt: "not a time" },
    ]).then(() => {})`);
    assert.deepEqual(
      (await read()).stages.map(({ time }) => time),
      ["Oct 29, 2026, 9:05:03 AM", null, null, null],
    );
  });

  test("a stage that advances changes in its own nodes, and no step moves or resizes, its duration and attempt too", async () => {
    const timed = (...states: Stage["state"][]): Stage[] =>
      run(...states).map((stage) =>
        stage.state === "pending"
          ? stage
          : {
              ...stage,
              startedAt:
                stage.state === "active"
                  ? new Date(Date.now() - 60_000).toISOString()
                  : "2026-10-29T15:41:00Z",
              failedAt: stage.state === "failed" ? "2026-10-29T15:42:16Z" : null,
              attempt: stage.position,
            },
      );
    const steps = [
      timed("pending", "pending", "pending", "pending", "pending"),
      timed("active", "pending", "pending", "pending", "pending"),
      timed("complete", "active", "pending", "pending", "pending"),
      timed("complete", "complete", "active", "pending", "pending"),
      timed("complete", "complete", "complete", "complete", "complete"),
      timed("complete", "complete", "failed", "pending", "pending"),
      timed("complete", "complete", "incomplete", "active", "pending"),
    ];
    for (const width of ["20rem", "40rem"]) {
      await mount(steps[0]);
      const measured: { same: boolean; boxes: number[][][]; host: number[] }[] = [];
      for (const stages of steps) {
        measured.push(
          await page.evaluate(`(async () => {
            const timeline = document.querySelector("sl-stage-timeline");
            timeline.style.inlineSize = ${JSON.stringify(width)};
            timeline.stages = ${JSON.stringify(stages)};
            await timeline.updateComplete;
            const steps = [...timeline.shadowRoot.querySelectorAll(".stage")];
            window.nodes ??= steps;
            const box = (part) => {
              const { left, top, width, height } = part.getBoundingClientRect();
              return [left, top, width, height].map(Math.round);
            };
            return {
              same: steps.every((step, index) => step === window.nodes[index]),
              boxes: steps.map((step) =>
                [step, ...step.querySelectorAll(".name, .label, .when, .duration, .attempt")].map(box)),
              host: box(timeline),
            };
          })()`),
        );
      }
      await page.evaluate("delete window.nodes");
      for (const [index, { same, boxes, host }] of measured.entries()) {
        assert.ok(same, `${width}, step ${index}: the same nodes`);
        assert.deepEqual(boxes, measured[0].boxes, `${width}, step ${index}: the steps' boxes`);
        assert.deepEqual(host, measured[0].host, `${width}, step ${index}: the timeline's box`);
      }
    }
  });

  test("in a parent that sizes it to its content, the timeline keeps its width as stages advance, a failure's reason too", async () => {
    await mount(run("pending", "pending", "pending", "pending", "pending"));
    const measured: { parent: string; widths: number[]; reason: number; column: number }[] =
      await page.evaluate(`(async () => {
      const timeline = document.querySelector("sl-stage-timeline");
      const parents = {
        "inline-block": "display: inline-block",
        flex: "display: flex; align-items: flex-start",
        grid: "display: grid; grid-template-columns: auto 1fr",
      };
      const results = [];
      for (const [parent, style] of Object.entries(parents)) {
        const wrapper = document.createElement("div");
        wrapper.style.cssText = style;
        timeline.replaceWith(wrapper);
        wrapper.append(timeline);
        if (parent === "flex") timeline.style.flex = "none";
        const widths = [];
        for (const stages of ${JSON.stringify([
          run("pending", "pending", "pending", "pending", "pending"),
          run("complete", "complete", "active", "pending", "pending"),
          run("complete", "complete", "complete", "complete", "complete"),
          run("complete", "complete", "failed", "pending", "pending"),
          run("complete", "incomplete", "active", "pending", "pending"),
          failedRun(reason.repeat(3)),
        ])}) {
          timeline.stages = stages;
          await timeline.updateComplete;
          widths.push(timeline.getBoundingClientRect().width);
        }
        const step = timeline.shadowRoot.querySelector(".failed");
        results.push({
          parent,
          widths,
          reason: step.querySelector(".reason").getBoundingClientRect().width,
          column: step.getBoundingClientRect().right - step.querySelector(".name").getBoundingClientRect().left,
        });
        timeline.style.flex = "";
        wrapper.replaceWith(timeline);
      }
      return results;
    })()`);
    assert.deepEqual(
      measured.map(({ parent }) => parent),
      ["inline-block", "flex", "grid"],
    );
    for (const { parent, widths, reason, column } of measured) {
      assert.ok(widths[0] > 0, `${parent}: ${widths[0]} wide`);
      assert.deepEqual(
        widths,
        widths.map(() => widths[0]),
        parent,
      );
      assert.ok(
        Math.abs(reason - column) < 0.5,
        `${parent}: the reason ${reason} wide in a ${column} column`,
      );
    }
  });

  test("the timeline holds nothing focusable: Tab passes over it", async () => {
    await mount(run("complete", "active", "pending", "pending", "pending"));
    const reached: number = await page.evaluate(`(() => {
      const main = document.querySelector("main");
      const before = Object.assign(document.createElement("button"), { textContent: "before" });
      const next = Object.assign(document.createElement("button"), { textContent: "after" });
      main.prepend(before);
      main.append(next);
      before.focus();
      return main.querySelector("sl-stage-timeline").shadowRoot
        .querySelectorAll("a[href], button, input, select, textarea, details, [tabindex]").length;
    })()`);
    assert.equal(reached, 0, "focusable parts");
    const event = { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 };
    await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...event });
    await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    assert.equal(await page.evaluate("document.activeElement.textContent"), "after");
  });

  test("the timeline sends no event as its stages change", async () => {
    await mount(run("pending", "pending", "pending", "pending", "pending"));
    await page.evaluate(`(async () => {
      const timeline = document.querySelector("sl-stage-timeline");
      for (const stages of ${JSON.stringify([
        run("active", "pending", "pending", "pending", "pending"),
        run("complete", "complete", "failed", "pending", "pending"),
        [],
      ])}) {
        timeline.stages = stages;
        await timeline.updateComplete;
      }
    })()`);
    assert.deepEqual((await read()).sent, []);
  });
});
