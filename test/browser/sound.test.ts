import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { launch, until } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { served } from "./support/served.ts";

interface Column {
  ink: "heard" | "ahead" | "line" | null;
  tall: number;
}

interface Bar {
  ink: string;
  left: number;
  tall: number;
}

const HELPERS = `window.verdict.then(async () => {
  await import("/dist/artifact-viewer.js");
  window.media = await import("/test/fixtures/media.js");
  window.shapes = await import("/dist/sound/shape.js");
  window.frames = (count = 2) => new Promise((resolve) => {
    const next = () => (count-- > 0 ? requestAnimationFrame(next) : resolve());
    next();
  });
  window.pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  window.drawn = [];
  const clear = CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect = function (...box) {
    if (this.canvas.classList.contains("picture")) window.drawn.push(this.canvas);
    return clear.apply(this, box);
  };
  const read = Blob.prototype.arrayBuffer;
  window.reads = 0;
  window.most = Infinity;
  Blob.prototype.arrayBuffer = async function () {
    window.reads++;
    while (window.reads > window.most) await window.pause(5);
    return read.call(this);
  };
  window.urls = { created: [], revoked: [] };
  window.types = [];
  for (const [name, kept] of [["createObjectURL", "created"], ["revokeObjectURL", "revoked"]]) {
    const native = URL[name];
    URL[name] = (given) => {
      const url = native.call(URL, given);
      window.urls[kept].push(url ?? given);
      if (url) window.types.push(given.type);
      return url;
    };
  }
  window.mount = async (content, fields = {}, style = "") => {
    const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
      { name: "voice.wav", contentType: content.type, content }, fields);
    viewer.style.cssText = style;
    document.querySelector("main").append(viewer);
    await viewer.updateComplete;
    window.viewer ??= viewer;
    return viewer;
  };
  window.part = (selector, viewer = window.viewer) => viewer.shadowRoot.querySelector(selector);
  window.columns = (selector, viewer) => {
    const canvas = window.part(selector, viewer);
    const { width, height } = canvas;
    const { fill, stroke, color } = getComputedStyle(window.part(".picture", viewer));
    const probe = new OffscreenCanvas(1, 1).getContext("2d");
    const inks = Object.entries({ heard: fill, ahead: stroke, line: color }).map(([ink, value]) => {
      probe.fillStyle = value;
      probe.fillRect(0, 0, 1, 1);
      return { ink, rgb: probe.getImageData(0, 0, 1, 1).data };
    });
    if (!width || !height) return [];
    const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
    return Array.from({ length: width }, (_, x) => {
      let tall = 0;
      let strongest = 0;
      let at = 0;
      for (let y = 0; y < height; y++) {
        const alpha = data[(y * width + x) * 4 + 3];
        if (alpha > 30) tall++;
        if (alpha > strongest) [strongest, at] = [alpha, (y * width + x) * 4];
      }
      if (!tall) return { ink: null, tall };
      const far = ({ rgb }) => [0, 1, 2].reduce((sum, i) => sum + Math.abs(rgb[i] - data[at + i]), 0);
      return { ink: inks.toSorted((a, b) => far(a) - far(b))[0].ink, tall };
    });
  };
  window.tallest = (selector, viewer) =>
    Math.max(0, ...window.columns(selector, viewer).filter(({ ink }) => ink !== "line").map(({ tall }) => tall));
  window.shaped = (viewer) => window.tallest(".picture", viewer) > 2;
  window.goTo = async (time, viewer) => {
    window.part("audio", viewer).currentTime = time;
    await window.frames(3);
  };
})`;

const LOUD = "Math.sin(2 * Math.PI * 200 * time)";
const steps = (seconds: number, level: string, more = "") =>
  `window.media.sound({ seconds: ${seconds}, sample: (time) => ${LOUD} * (${level})${more} })`;

const barsOf = (columns: Column[]): Bar[] => {
  const bars: Bar[] = [];
  columns.forEach(({ ink, tall }, left) => {
    if (ink === null || ink === "line") return;
    const last = bars.at(-1);
    if (columns[left - 1]?.ink === ink && last) last.tall = Math.max(last.tall, tall);
    else bars.push({ ink, left, tall });
  });
  return bars;
};

describe("artifact viewer, a sound", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html?entry=full`);
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.evaluate(HELPERS);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });
  beforeEach(async () => {
    await page.cdp("Emulation.setEmulatedMedia", { features: [] });
    await page.cdp("Emulation.clearDeviceMetricsOverride");
    await page.evaluate(`(async () => {
      document.querySelector("main").replaceChildren();
      document.documentElement.removeAttribute("data-scheme");
      document.documentElement.removeAttribute("data-palette");
      scrollTo(0, 0);
      window.viewer = undefined;
      window.most = Infinity;
      await window.frames();
      Object.assign(window, { reads: 0, drawn: [] });
      window.urls.created.length = window.urls.revoked.length = 0;
    })()`);
  });

  const mount = (content: string, fields = "{}", style = "") =>
    page.evaluate(
      `(async () => { await window.mount(${content}, ${fields}, ${JSON.stringify(style)}); })()`,
    );
  const shaped = () => until(page, "window.shaped()");
  const goTo = (time: number) => page.evaluate(`window.goTo(${time})`);
  const columns = (selector: string): Promise<Column[]> =>
    page.evaluate(`window.columns(${JSON.stringify(selector)})`);
  const picture = () => columns(".picture");
  const track = async () => barsOf(await columns(".track"));
  const slider = (): Promise<{ value: number; max: number; text: string }> =>
    page.evaluate(`(() => {
      const { valueAsNumber: value, max, ariaValueText: text } = window.part("input");
      return { value, max: Number(max), text };
    })()`);
  const center = (selector: string, across = 0.5): Promise<{ x: number; y: number }> =>
    page.evaluate(`(() => {
      const box = window.part(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: box.left + box.width * ${across}, y: box.top + box.height / 2 };
    })()`);
  const click = async (selector: string, across?: number) => {
    const at = { ...(await center(selector, across)), button: "left", clickCount: 1 };
    await page.cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
    await page.cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
  };
  const press = async (key: string, windowsVirtualKeyCode: number) => {
    const code = { key, code: key, windowsVirtualKeyCode };
    await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...code });
    await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...code });
    await page.evaluate("window.frames(3)");
  };
  const settled = () => page.evaluate("window.pause(250)");
  const inkAt = (cells: Column[], from: number, to: number) => [
    ...new Set(cells.slice(from, to).flatMap(({ ink }) => ink ?? [])),
  ];

  test("a sound opens on its picture, still, with Play, a named slider, the time, and Mute, and the canvases say nothing", async () => {
    await mount(steps(4, "0.8"));
    await shaped();
    const { nodes } = await page.cdp("Accessibility.getFullAXTree", {});
    const told = nodes
      .filter(({ ignored }: { ignored: boolean }) => !ignored)
      .map((node: { role: { value: string }; name?: { value: string } }) => [
        node.role.value,
        node.name?.value,
      ])
      .filter(([role]: string[]) =>
        ["button", "slider", "region", "Canvas", "image", "img"].includes(role),
      )
      .sort();
    assert.deepEqual(told, [
      ["button", "Mute"],
      ["button", "Play"],
      ["region", "voice.wav content"],
      ["slider", "Place in the recording"],
    ]);
    assert.deepEqual(
      await page.evaluate(
        `[window.part("audio").src === window.urls.created[0], window.types.at(-1)]`,
      ),
      [true, "audio/wav"],
      "it plays from the URL the viewer made, typed by the content type",
    );
    const state = await page.evaluate(`(() => {
      const { paused, controls, currentTime } = window.part("audio");
      return { paused, controls, currentTime, time: window.part(".time").textContent };
    })()`);
    assert.deepEqual(state, { paused: true, controls: false, currentTime: 0, time: "0:00 / 0:04" });
  });

  test("nothing moves as the file is read, and its flat line gives way to bars", async () => {
    await page.evaluate("window.most = 0");
    await mount("window.media.pulses(30)", '{ contentType: "audio/mpeg" }');
    const boxes = () =>
      page.evaluate(`[".frame", ".picture", ".strip", ".slider", ".time", ".play", ".mute"].map((part) => {
        const { x, y, width, height } = window.part(part).getBoundingClientRect();
        return [x, y, width, height];
      })`);
    await until(page, `window.part("input").ariaValueText === "0:00 of 0:30"`);
    await page.evaluate("window.frames(3)");
    const early = await boxes();
    const flat = await picture();
    assert.deepEqual(inkAt(flat, 645, 1200), ["ahead"]);
    assert.ok(
      flat.slice(645, 1200).every(({ tall }) => tall === 2),
      "a line two pixels tall with no gap",
    );
    const plain = barsOf((await columns(".track")).slice(10));
    assert.deepEqual(
      plain.map(({ tall }) => tall),
      [2],
      "the track is one plain line",
    );
    await page.evaluate("window.most = Infinity");
    await shaped();
    assert.ok((await track()).length > 100, "the track has bars");
    assert.deepEqual(await boxes(), early);
  });

  test("a click on Play right after the file shows, its shape not read, plays it, and the next pauses it", async () => {
    await page.evaluate("window.most = 0");
    await mount(steps(20, "0.8"));
    await click(".play");
    await until(page, `window.part("audio").currentTime > 0.05`);
    assert.equal(await page.evaluate(`window.part(".play").ariaLabel`), "Pause");
    await click(".play");
    await until(page, `window.part(".play").ariaLabel === "Play"`);
    assert.equal(await page.evaluate(`window.part("audio").paused`), true);
  });

  test("the wave's line is the place heard: what was heard at its left, what comes at its right, and nothing past the ends", async () => {
    await mount(steps(30, "time < 15 ? 0.8 : 0.2"));
    await shaped();
    await goTo(15);
    const cells = await picture();
    const middle = cells.length / 2;
    assert.deepEqual(inkAt(cells, 0, middle - 7), ["heard"]);
    assert.deepEqual(inkAt(cells, middle - 1, middle + 1), ["line"]);
    assert.deepEqual(inkAt(cells, middle + 7, cells.length), ["ahead"]);
    const before = barsOf(cells.slice(middle - 300, middle - 10));
    const next = barsOf(cells.slice(middle + 10, middle + 300));
    const [loud, quiet] = [before[20].tall, next[20].tall];
    assert.ok(Math.abs(loud / quiet - 4) < 0.5, `${loud} against ${quiet}`);
    assert.equal(before[1].left - before[0].left, 6, "bars 6 apart");
    await goTo(0);
    assert.deepEqual(inkAt(await picture(), 0, middle - 2), []);
    await goTo(30);
    assert.deepEqual(inkAt(await picture(), middle + 7, cells.length), []);
  });

  test("the same place shows the same picture, and another place another", async () => {
    await mount(steps(30, "0.2 + 0.02 * time"));
    await shaped();
    const at = async (time: number) => {
      await goTo(time);
      return page.evaluate(`window.part(".picture").toDataURL()`);
    };
    const first = await at(7.123);
    assert.notEqual(await at(20), first);
    assert.equal(await at(7.123), first);
  });

  for (const shapeless of [false, true]) {
    test(`the slider moves by keys, pointer, and touch, and says its value in words, ${shapeless ? "with no shape" : "with a shape"}`, async () => {
      if (shapeless) await page.evaluate("window.most = 0");
      await mount(steps(200, "0.5"));
      if (!shapeless) await shaped();
      await until(page, `window.part("input").max === "200"`);
      await goTo(100);
      assert.deepEqual(await slider(), { value: 100, max: 200, text: "1:40 of 3:20" });
      await page.evaluate(`window.part("input").focus()`);
      const place = () => page.evaluate(`window.part("audio").currentTime`);
      await press("ArrowRight", 39);
      const right = await place();
      assert.ok(right > 100 && right < 105, `ArrowRight to ${right}`);
      await press("Home", 36);
      assert.equal(await place(), 0);
      await press("End", 35);
      assert.equal(await place(), 200);
      await click("input", 0.25);
      await page.evaluate("window.frames(3)");
      assert.ok(
        Math.abs((await place()) - 50) < 1,
        `a click at a quarter goes to ${await place()}`,
      );
      const cells = await columns(".track");
      const thumb = cells.findLastIndex(({ ink }) => ink === "heard");
      assert.ok(Math.abs(thumb - cells.length / 4) < 4, `the thumb is under the pointer, ${thumb}`);
      const touchPoints = [await center("input", 0.75)];
      await page.cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
      await page.cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
      await page.cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.cdp("Emulation.setTouchEmulationEnabled", { enabled: false });
      await until(page, `Math.abs(window.part("audio").currentTime - 150) < 1`);
      assert.equal((await slider()).text, "2:30 of 3:20");
    });
  }

  test("the track has the whole recording's shape, its thumb an upright with a gap at each side", async () => {
    await mount(steps(40, "time < 10 || time > 30 ? 0.8 : 0.2"));
    await shaped();
    await goTo(20);
    const cells = await columns(".track");
    const thumb = cells.findLastIndex(({ ink }) => ink === "heard") - 3;
    assert.ok(Math.abs(thumb + 2 - cells.length / 2) <= 1, `the thumb at ${thumb}`);
    assert.ok(
      cells.slice(thumb, thumb + 4).every(({ ink, tall }) => ink === "heard" && tall > 20),
      "an upright four pixels wide",
    );
    for (const side of [cells.slice(thumb - 3, thumb), cells.slice(thumb + 4, thumb + 7)])
      assert.ok(
        side.every(({ ink }) => ink === null),
        "a gap of three pixels",
      );
    const tallIn = (from: number, to: number) =>
      Math.max(...cells.slice(from * cells.length, to * cells.length).map(({ tall }) => tall));
    const parts = [tallIn(0, 0.24), tallIn(0.26, 0.49), tallIn(0.51, 0.74), tallIn(0.76, 1)];
    assert.ok(parts[0] === parts[3] && parts[1] === parts[2], `${parts}`);
    assert.ok(parts[0] > 2 * parts[1], `${parts}`);
  });

  test("a recording past ten minutes shows at its height once they are read, the rest a flat line until it is read", async () => {
    await page.evaluate("window.most = 5");
    await mount("window.media.pulses(1400)", '{ contentType: "audio/mpeg" }');
    await shaped();
    await until(page, "window.reads > 5");
    await settled();
    const half = await columns(".track");
    const [read, ahead] = [half.slice(10, half.length / 2), half.slice(-20)];
    assert.ok(
      read.some(({ tall }) => tall > 10),
      "bars where it was read",
    );
    assert.ok(
      ahead.every(({ tall }) => tall === 2),
      "a flat line where it wasn't",
    );
    await page.evaluate("window.most = Infinity");
    await until(page, `window.columns(".track").slice(-20).some(({ tall }) => tall > 10)`);
  });

  test("before ten minutes of a longer recording are read, no bar shows", async () => {
    await page.evaluate("window.most = 2");
    await mount("window.media.pulses(1000)", '{ contentType: "audio/mpeg" }');
    await until(page, "window.reads > 2");
    await settled();
    assert.equal(await page.evaluate(`window.tallest(".picture")`), 2);
  });

  test("a quiet recording is lifted by its loud places, eight times at the most, and a low hiss stays low", async () => {
    const tall: Record<string, number> = {};
    for (const level of ["0.9", "0.45", "0.05", "0.01"]) {
      await page.evaluate(
        `(document.querySelector("main").replaceChildren(), window.viewer = undefined)`,
      );
      await mount(
        `window.media.sound({ seconds: 20, bitsPerSample: 16, sample: (time) => ${LOUD} * ${level} })`,
      );
      await shaped();
      await goTo(10);
      tall[level] = await page.evaluate(`window.tallest(".picture")`);
    }
    assert.ok(Math.abs(tall["0.9"] - tall["0.45"]) <= 4, JSON.stringify(tall));
    assert.ok(Math.abs(tall["0.05"] / tall["0.9"] - 0.4) < 0.05, JSON.stringify(tall));
    assert.ok(Math.abs(tall["0.01"] / tall["0.9"] - 0.08) < 0.03, JSON.stringify(tall));
  });

  test("silence is a row of dots, which is not the flat line", async () => {
    await mount("window.media.sound({ seconds: 20, sample: () => 0 })");
    await shaped();
    await goTo(10);
    const dots = barsOf((await picture()).slice(100, 500));
    assert.ok(dots.length > 60, `${dots.length} dots`);
    assert.ok(
      dots.every(({ tall }) => tall >= 3 && tall <= 5),
      JSON.stringify(dots.slice(0, 5)),
    );
    assert.ok((await track()).length > 100, "dots on the track too");
  });

  test("a mono sound and one with a silent channel show alike, whatever the depth of their samples", async () => {
    const seen: string[] = [];
    const sample = `(time, channel) => (channel ? 0 : ${LOUD} * (time < 12 ? 0.8 : 0.4))`;
    for (const how of [
      "bitsPerSample: 8",
      "bitsPerSample: 16, channels: 2",
      "bitsPerSample: 24",
      "bitsPerSample: 32, channels: 2",
    ]) {
      const levels = await page.evaluate(`(async () => {
        const shape = new window.shapes.Shape();
        const blob = window.media.sound({ seconds: 20.5, ${how}, sample: ${sample} });
        await window.shapes.readShape(blob, shape, new AbortController().signal, () => {});
        return [...shape.levels(41, 20.5)].map((level) => level.toFixed(1)).join(" ");
      })()`);
      seen.push(levels);
    }
    assert.match(seen[0], /^(1\.0 ){24}(0\.5 ){16}0\.5$/);
    assert.deepEqual(new Set(seen), new Set([seen[0]]));
  });

  const shapeOf = (blob: string, count: number, length: number) =>
    page.evaluate(`(async () => {
      const shape = new window.shapes.Shape();
      await window.shapes.readShape(${blob}, shape, new AbortController().signal, () => {});
      return { seconds: shape.seconds, levels: [...shape.levels(${count}, ${length})].map((level) =>
        level === window.shapes.UNKNOWN ? "?" : level > 0.5 ? "#" : level > 0.01 ? "+" : ".").join("") };
    })()`);

  for (const times of [2, 10, 20, 21, 35]) {
    test(`an MP3 of ${times} pulses, cut at its frames, has each pulse in its place, its last frames too`, async () => {
      const length = times * 1.008;
      const { seconds, levels } = await shapeOf(
        `window.media.pulses(${times})`,
        times * 14,
        length,
      );
      assert.ok(Math.abs(seconds - length) < 0.001, `${seconds} of ${length}`);
      assert.equal(levels.length, times * 14);
      for (let pulse = 0; pulse < times; pulse++)
        assert.match(
          levels.slice(pulse * 14, pulse * 14 + 14),
          /^[#+.]#{6}[#+.]{2}\.{5}$/,
          `pulse ${pulse}: ${levels}`,
        );
    });
  }

  test("an MP3's piece starts with the ten frames before it, and a last second joins the piece before", async () => {
    const pieces = (times: number): Promise<{ sizes: number[]; led: boolean }> =>
      page.evaluate(`(async () => {
        const native = OfflineAudioContext.prototype.decodeAudioData;
        const pieces = [];
        OfflineAudioContext.prototype.decodeAudioData = function (bytes) {
          pieces.push(new Uint8Array(bytes.slice()));
          return native.call(this, bytes);
        };
        const shape = new window.shapes.Shape();
        await window.shapes.readShape(window.media.pulses(${times}), shape, new AbortController().signal, () => {});
        OfflineAudioContext.prototype.decodeAudioData = native;
        const [first, second] = pieces;
        return { sizes: pieces.map(({ length }) => length / 108),
          led: String(second?.slice(0, 1080)) === String(first.slice(-1080)) };
      })()`);
    assert.deepEqual(await pieces(10), { sizes: [280], led: false });
    assert.deepEqual(await pieces(15), { sizes: [278, 420 - 278 + 10], led: true });
  });

  test("an MP3's tags before it and after it take no time", async () => {
    const tagged = `new Blob([new Uint8Array([73, 68, 51, 4, 0, 0, 0, 6, 13, 32]), new Uint8Array(100000).fill(255),
      window.media.pulses(12), "TAG", new Uint8Array(125)])`;
    const plain = await shapeOf("window.media.pulses(12)", 168, 12.096);
    assert.deepEqual(await shapeOf(tagged, 168, 12.096), plain);
  });

  test("a file damaged halfway keeps the shape on both sides, a flat line between", async () => {
    const { seconds, levels } = await shapeOf(
      `(() => {
        const whole = window.media.pulses(40);
        const at = 20 * 3024 + 40;
        const hurt = new Uint8Array(2 * 3024).fill(85);
        return new Blob([whole.slice(0, at), hurt, whole.slice(at + hurt.length)]);
      })()`,
      40,
      40.32,
    );
    assert.match(levels, /^#{20}[?#+.]\?[?#+.]#{17}$/);
    assert.ok(Math.abs(seconds - 40.32) < 0.01, `${seconds}`);
  });

  test("one piece that won't decode is a flat line, and ten in a row end the reading", async () => {
    const failing = (from: number, to: number) =>
      page.evaluate(`(async () => {
        const native = OfflineAudioContext.prototype.decodeAudioData;
        let piece = 0;
        OfflineAudioContext.prototype.decodeAudioData = function (bytes) {
          const at = piece++;
          return at >= ${from} && at < ${to} ? Promise.reject(new Error("no")) : native.call(this, bytes);
        };
        try {
          const shape = new window.shapes.Shape();
          await window.shapes.readShape(window.media.pulses(300), shape, new AbortController().signal, () => {});
          return { piece, levels: [...shape.levels(90, 302.4)].map((level) => (level < 0 ? "?" : "#")).join("") };
        } finally {
          OfflineAudioContext.prototype.decodeAudioData = native;
        }
      })()`);
    const once = await failing(3, 4);
    assert.equal(once.piece, 31);
    assert.match(once.levels, /^#{9,10}\?{2,3}#+$/);
    const ended = await failing(5, 100);
    assert.equal(ended.piece, 15);
    assert.match(ended.levels, /^#{15}\?+$/);
  });

  test("a file cut short, whose header promises more, shows a flat line past its end", async () => {
    await mount(`(() => {
      const whole = ${steps(20, "0.8")};
      return whole.slice(0, whole.size / 2, whole.type);
    })()`);
    await shaped();
    await page.evaluate(`(() => {
      Object.defineProperty(window.part("audio"), "duration", { value: 20 });
      window.part("audio").dispatchEvent(new Event("durationchange"));
      return window.frames(3);
    })()`);
    const cells = await columns(".track");
    const half = cells.length / 2;
    assert.ok(cells.slice(20, half - 10).some(({ tall }) => tall > 10));
    assert.ok(
      cells.slice(half + 10).every(({ tall }) => tall === 2),
      "a flat line past the end",
    );
  });

  test("with no length known, the length is what was read, and the slider is plain until the file is whole", async () => {
    await page.evaluate("window.most = 1");
    await mount("window.media.pulses(1400)", '{ contentType: "audio/mpeg" }');
    await until(page, `window.part("audio").readyState > 0`);
    await page.evaluate(`(() => {
      Object.defineProperty(window.part("audio"), "duration", { value: Infinity });
      window.part("audio").dispatchEvent(new Event("durationchange"));
      window.most = 5;
    })()`);
    await shaped();
    assert.equal((await slider()).max, 0);
    assert.equal(barsOf((await columns(".track")).slice(10)).length, 1, "a plain track");
    assert.equal((await slider()).text, "0:00");
    await page.evaluate("window.most = Infinity");
    await until(page, `window.part("input").ariaValueText === "0:00 of 23:31"`);
    await page.evaluate("window.frames(3)");
    assert.ok((await track()).length > 100);
  });

  test("a sound whose shape can't be had plays, with the flat line and a plain track", async () => {
    await mount(
      `await (async () => {
      const bytes = new Uint8Array(await ${steps(20, "0.8")}.arrayBuffer());
      bytes[20] = 6;
      return new Blob([bytes], { type: "audio/wav" });
    })()`,
    );
    await until(page, `window.part("input").max === "20"`);
    await settled();
    assert.equal(await page.evaluate(`window.tallest(".picture")`), 2);
    await click(".play");
    await until(page, `window.part("audio").currentTime > 0.05`);
  });

  test("past twelve hours the shape ends, at a byte for each hundredth of a second", async () => {
    const read = await page.evaluate(`(async () => {
      const shape = new window.shapes.Shape();
      const hours = window.media.sound({ seconds: 12.5 * 3600, sampleRate: 100, sample: () => 0.8 });
      await window.shapes.readShape(hours, shape, new AbortController().signal, () => {});
      return { seconds: shape.seconds, whole: shape.whole,
        levels: [43190, 43199.9, 43200, 44000].map((time) => Math.round(shape.level(time, time + 0.01))) };
    })()`);
    assert.deepEqual(read, { seconds: 43200, whole: true, levels: [1, 1, -1, -1] });
  });

  test("a file no browser can play shows a note, and the next one plays", async () => {
    await mount(`new Blob(["no sound"], { type: "audio/mpeg" })`);
    await until(page, `window.part(".note") !== null`);
    assert.deepEqual(
      await page.evaluate(
        `[window.part(".note").className, window.part(".label").textContent, window.part("audio")]`,
      ),
      ["note error", "This sound can't be played.", null],
    );
    await page.evaluate(
      `(async () => { window.viewer.content = window.media.pulses(3); await window.viewer.updateComplete; })()`,
    );
    await shaped();
    assert.equal(await page.evaluate(`window.part(".note")`), null);
  });

  const plays = async () => {
    await click(".play");
    await until(page, `window.part("audio").currentTime > 0.05`);
  };
  const drawnIn = (work: string): Promise<number> =>
    page.evaluate(`(async () => {
      window.drawn.length = 0;
      ${work};
      await window.frames(10);
      return window.drawn.length;
    })()`);

  test("nothing is drawn in a pause but one picture for each new place or size, and none for the same one", async () => {
    await mount(steps(20, "0.8"));
    await shaped();
    await settled();
    assert.equal(await drawnIn(""), 0);
    const place = await drawnIn(`window.part("audio").currentTime = 5`);
    assert.ok(place >= 1 && place <= 3, `${place} for a place`);
    const size = await drawnIn(`window.viewer.style.inlineSize = "600px"`);
    assert.ok(size >= 1 && size <= 2, `${size} for a size`);
  });

  test("a playing sound is drawn while it is seen: not while the page is hidden, nor out of view, and again after", async () => {
    await mount(steps(60, "0.8"));
    await shaped();
    await plays();
    assert.ok((await drawnIn("")) >= 8);
    const hide = (hidden: boolean) => `
      Object.defineProperty(document, "hidden", { configurable: true, value: ${hidden} });
      document.dispatchEvent(new Event("visibilitychange"));`;
    assert.equal(await drawnIn(hide(true)), 0);
    assert.ok((await drawnIn(hide(false))) >= 8);
    await page.evaluate(
      `(delete document.hidden, window.viewer.style.marginBlockStart = "3000px", window.frames(4))`,
    );
    assert.equal(await drawnIn(""), 0);
    const told = (await slider()).value;
    await until(page, `window.part("input").valueAsNumber > ${told}`);
    await page.evaluate(`window.viewer.style.marginBlockStart = ""`);
    await page.evaluate("window.frames(4)");
    assert.ok((await drawnIn("")) >= 8);
    await click(".play");
    await settled();
    assert.equal(await drawnIn(""), 0);
  });

  test("while a paused recording is read, at most ten pictures a second are drawn", async () => {
    await mount("window.media.pulses(3000)", '{ contentType: "audio/mpeg" }');
    await shaped();
    const { count, seconds } = await page.evaluate(`(async () => {
      window.drawn.length = 0;
      const from = performance.now();
      const reads = window.reads;
      while (performance.now() - from < 400) await window.pause(10);
      return { count: window.drawn.length, seconds: (performance.now() - from) / 1000 };
    })()`);
    assert.ok(count <= 10 * seconds + 1, `${count} in ${seconds} s`);
  });

  test("with less motion, also from while it plays, the whole recording stands still and only the line moves", async () => {
    await mount(steps(40, "time < 20 ? 0.8 : 0.2"));
    await shaped();
    await plays();
    const reduce = (value: string) =>
      page.cdp("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value }],
      });
    await reduce("reduce");
    await click(".play");
    const at = async (time: number) => {
      await goTo(time);
      const cells = await picture();
      return { line: cells.findIndex(({ ink }) => ink === "line"), cells };
    };
    const [quarter, late] = [await at(10), await at(30)];
    const width = quarter.cells.length;
    const box = width - 36;
    assert.ok(Math.abs(quarter.line - (18 + box / 4)) < 3, `the line at ${quarter.line}`);
    assert.ok(Math.abs(late.line - (18 + (box * 3) / 4)) < 3, `the line at ${late.line}`);
    const talls = (cells: Column[]) =>
      cells.slice(0.3 * width, 0.7 * width).map(({ tall }) => tall);
    assert.deepEqual(talls(late.cells), talls(quarter.cells), "the bars stand still");
    assert.ok(late.cells[200].ink === "heard" || late.cells[201].ink === "heard");
    await reduce("no-preference");
    await page.evaluate("window.frames(3)");
    const moved = (await picture()).findIndex(({ ink }) => ink === "line");
    assert.ok(Math.abs(moved - width / 2) < 3, "the wave again");
  });

  test("a new scheme or palette, or forced colors, redraws the picture and the track in its colors, in a pause", async () => {
    await mount(steps(20, "0.8"));
    await shaped();
    await goTo(10);
    const seen = new Set<string>();
    const colored = async (where: string) => {
      await settled();
      const { drawn, ink } = await page.evaluate(`(() => {
        const canvas = window.part(".track");
        const { data } = canvas.getContext("2d").getImageData(canvas.width / 2 - 1, canvas.height / 2, 1, 1);
        const probe = new OffscreenCanvas(1, 1).getContext("2d");
        probe.fillStyle = getComputedStyle(window.part(".picture")).fill;
        probe.fillRect(0, 0, 1, 1);
        return { drawn: [...data], ink: [...probe.getImageData(0, 0, 1, 1).data] };
      })()`);
      assert.deepEqual(drawn, ink, where);
      seen.add(String(drawn));
      const cells = await picture();
      assert.deepEqual(inkAt(cells, cells.length / 2 - 60, cells.length / 2 - 7), ["heard"], where);
    };
    const set = (name: string, value: string) =>
      page.evaluate(`document.documentElement.setAttribute("${name}", "${value}")`);
    await set("data-scheme", "light");
    await colored("light");
    await set("data-scheme", "dark");
    await colored("dark");
    await set("data-palette", "github");
    await colored("github");
    await page.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "forced-colors", value: "active" }],
    });
    await colored("forced");
    assert.equal(seen.size, 4, [...seen].join(" "));
  });

  test("at 390 the strip is one line of targets 44px tall, Mute gone and the length with it, its bars 5 apart", async () => {
    await page.cdp("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 700,
      deviceScaleFactor: 1,
      mobile: false,
    });
    for (const space of ["regular", "compact"]) {
      for (const type of ["mono", "sans"]) {
        await page.evaluate(`(() => {
          document.documentElement.dataset.space = "${space}";
          document.documentElement.dataset.type = "${type}";
          document.querySelector("main").replaceChildren();
          window.viewer = undefined;
        })()`);
        await mount(steps(700, "0.8"));
        await shaped();
        await goTo(660);
        const where = `${space} ${type}`;
        const {
          strip,
          play,
          slider: range,
          time,
          mute,
          words,
        } = await page.evaluate(`(() => {
          const box = (part) => window.part(part).getBoundingClientRect().toJSON();
          return { strip: box(".strip"), play: box(".play"), slider: box("input"), time: box(".time"),
            mute: box(".mute"), words: window.part(".time").innerText };
        })()`);
        assert.ok(play.width >= 44 && play.height >= 44 && range.height >= 44, where);
        assert.ok(range.width > 180, `${where}: ${range.width} of slider`);
        assert.ok(
          play.right <= range.left && range.right <= time.left && time.right <= strip.right,
          where,
        );
        assert.ok(strip.height < 60 && time.height < 30, `${where}: one line`);
        assert.equal(mute.width, 0, where);
        assert.equal(words, "11:00", where);
        const bars = barsOf((await picture()).slice(0, 150));
        const pitch = (bars[21].left - bars[1].left) / 20;
        assert.ok(Math.abs(pitch - 5) < 0.1, `${where}: bars ${pitch} apart`);
      }
    }
    await page.evaluate(
      `(delete document.documentElement.dataset.space, delete document.documentElement.dataset.type)`,
    );
  });

  test("Mute turns the sound off and becomes Unmute, which stays when the strip is narrow", async () => {
    await mount(steps(20, "0.8"));
    await click(".mute");
    await until(page, `window.part(".mute").ariaLabel === "Unmute"`);
    assert.equal(await page.evaluate(`window.part("audio").muted`), true);
    await page.evaluate(`window.viewer.style.inlineSize = "340px"`);
    await click(".mute");
    await until(page, `window.part(".mute").ariaLabel === "Mute"`);
    assert.equal(await page.evaluate(`window.part("audio").muted`), false);
  });

  test("two viewers play and move apart", async () => {
    await page.evaluate(`(async () => {
      window.second = undefined;
      await window.mount(${steps(60, "0.8")});
      window.second = await window.mount(${steps(60, "0.8")});
    })()`);
    await until(page, "window.shaped() && window.shaped(window.second)");
    await page.evaluate("window.goTo(30, window.second)");
    await plays();
    const other = await page.evaluate(`(() => {
      const { paused, currentTime } = window.part("audio", window.second);
      return { paused, currentTime, label: window.part(".play", window.second).ariaLabel,
        text: window.part("input", window.second).ariaValueText };
    })()`);
    assert.deepEqual(other, { paused: true, currentTime: 30, label: "Play", text: "0:30 of 1:00" });
  });

  for (const [how, change] of [
    ["taken off the page", "window.viewer.remove()"],
    ["given new content", `window.viewer.content = new Blob([], { type: "audio/wav" })`],
  ]) {
    test(`a viewer ${how} while it reads stops, lets go of its sound, and revokes its URL`, async () => {
      await page.evaluate("window.most = 2");
      await mount("window.media.pulses(3000)", '{ contentType: "audio/mpeg" }');
      await until(page, "window.reads > 2");
      const { reads, drawn, src, revoked } = await page.evaluate(`(async () => {
        const audio = window.part("audio");
        ${change};
        await window.viewer.updateComplete;
        window.drawn.length = 0;
        window.most = Infinity;
        await window.pause(300);
        return { reads: window.reads, drawn: window.drawn.length, src: audio.getAttribute("src"),
          revoked: window.urls.revoked.includes(window.urls.created[0]) };
      })()`);
      assert.deepEqual(
        { reads, drawn, src, revoked },
        { reads: 3, drawn: 0, src: null, revoked: true },
      );
    });
  }

  test("a viewer put back reads its sound anew, and shows it from the start with Play", async () => {
    await mount(steps(20, "0.8"));
    await shaped();
    await plays();
    await page.evaluate(`(async () => {
      window.viewer.remove();
      await window.frames();
      window.reads = 0;
      document.querySelector("main").append(window.viewer);
      await window.viewer.updateComplete;
    })()`);
    await until(page, `window.reads > 0 && window.shaped() && window.part("input").max === "20"`);
    const back = await page.evaluate(`(() => {
      const { paused, currentTime } = window.part("audio");
      return { paused, currentTime, label: window.part(".play").ariaLabel,
        live: window.urls.created.length - window.urls.revoked.length };
    })()`);
    assert.deepEqual(back, { paused: true, currentTime: 0, label: "Play", live: 1 });
  });

  test("held to a height, the picture gives way and the strip keeps its own; given more, the picture takes it", async () => {
    await mount(steps(20, "0.8"), "{}", "block-size: 12rem");
    const heights = () =>
      page.evaluate(
        `[window.viewer, window.part(".picture"), window.part(".strip")].map((part) => part.getBoundingClientRect().height)`,
      );
    const [host, held, strip] = await heights();
    assert.ok(host === 192 && held > 60 && held < 192 - strip, `${[host, held, strip]}`);
    await page.evaluate(`window.viewer.style.blockSize = "44rem"`);
    const [, tall, same] = await heights();
    assert.ok(tall > 550 && same === strip, `${[tall, same]}`);
  });
});
