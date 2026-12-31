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
  let made;
  window.tones = async () => (made ??= window.media.sound({ seconds: 40, sampleRate: 22050,
    sample: (time) => 0.8 * Math.sin(2 * Math.PI * (time < 20 ? 200 : 3000) * time) }));
  window.frames = (count = 2) => new Promise((resolve) => {
    const next = () => (count-- > 0 ? requestAnimationFrame(next) : resolve());
    next();
  });
  window.pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  window.drawn = [];
  let [busy, last] = [0, 0];
  const working = async (work) => {
    busy++;
    try {
      return await work;
    } finally {
      busy--;
      last = performance.now();
    }
  };
  window.settled = async () => {
    last = performance.now();
    while (busy || performance.now() - last < 250) await window.pause(10);
    await window.frames();
  };
  const decode = OfflineAudioContext.prototype.decodeAudioData;
  OfflineAudioContext.prototype.decodeAudioData = function (bytes) {
    return working(decode.call(this, bytes));
  };
  const clear = CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect = function (...box) {
    last = performance.now();
    if (this.canvas.classList.contains("picture")) window.drawn.push(this.canvas);
    return clear.apply(this, box);
  };
  const read = Blob.prototype.arrayBuffer;
  window.reads = 0;
  window.most = Infinity;
  Blob.prototype.arrayBuffer = async function () {
    window.reads++;
    while (window.reads > window.most) await window.pause(5);
    return working(read.call(this));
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

describe("artifact viewer, a sound", { timeout: 180_000 }, () => {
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
  const press = async (key: string, windowsVirtualKeyCode: number, more = {}) => {
    const text = key === "Enter" ? { text: "\r" } : {};
    const code = { key, code: key, windowsVirtualKeyCode, ...more };
    await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...code, ...text });
    await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...code });
    await page.evaluate("window.frames(3)");
  };
  const settled = () => page.evaluate("window.settled()");
  const inkAt = (cells: Column[], from: number, to: number) => [
    ...new Set(cells.slice(from, to).flatMap(({ ink }) => ink ?? [])),
  ];

  test("a sound opens on its picture, still, with Play, a named slider, the time, Mute, and the look, and the canvases say nothing", async () => {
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
      ["button", "Look: Wave"],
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
      page.evaluate(`[".frame", ".picture", ".strip", ".slider", ".time", ".play", ".mute", ".look"].map((part) => {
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
    assert.equal(await page.evaluate(`window.part(".look")`), null, "no look to choose");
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
      while (performance.now() - from < 400) await window.pause(10);
      return { count: window.drawn.length, seconds: (performance.now() - from) / 1000 };
    })()`);
    assert.ok(count >= 2, `${count} in ${seconds} s`);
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

  const DAMAGED = "The recording is damaged here.";
  const SKIPS = `${DAMAGED} Play goes on after it.`;
  const STOPS = `${DAMAGED} Move the slider to go on from another place.`;
  const TONE = `(await import("/test/fixtures/sounds.js")).flac({
    seconds: 30, sample: (time) => 0.4 * ${LOUD} })`;
  const M4A = `await (await import("/test/fixtures/sounds.js")).file("table-first.m4a")`;
  const [FLAC, MP4] = ['{ contentType: "audio/flac" }', '{ contentType: "audio/mp4" }'];
  const hurt = (sound: string, at: number) => `await (async () => {
    const bytes = new Uint8Array(await (${sound}).arrayBuffer());
    const from = Math.round(bytes.length * ${at});
    for (let i = from; i < from + bytes.length / 25; i++) bytes[i] = (i * 7919) >> 3;
    return new Blob([bytes]);
  })()`;
  const words = (): Promise<string> => page.evaluate(`window.part(".words").textContent`);
  const says = (text: string) =>
    until(page, `window.part(".words").textContent === ${JSON.stringify(text)}`);
  const slide = async (time: number) => {
    await until(page, `window.part("input").max !== "0"`);
    await page.evaluate(`(async () => {
      const slider = window.part("input");
      slider.value = ${time};
      slider.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
      await window.frames(3);
    })()`);
  };
  const standing = () =>
    page.evaluate(`({
      boxes: [".frame", ".picture", ".strip", ".slider", ".time", ".play", ".mute", ".look"]
        .map((part) => JSON.stringify(window.part(part).getBoundingClientRect())),
      track: window.columns(".track").reduce((sum, { tall }) => sum + tall, 0) > 2000,
      look: window.part(".look").ariaLabel,
      mute: [window.part(".mute").ariaLabel, window.part("audio").muted],
      max: window.part("input").max,
      same: window.kept === window.part("audio"),
      focus: window.viewer.shadowRoot.activeElement?.className,
      revoked: window.urls.revoked.length,
    })`);

  for (const [name, sound, type, at, near, from, after] of [
    ["a FLAC damaged early", TONE, FLAC, 0.2, 6, 1, 7.2],
    ["a FLAC damaged in the middle", TONE, FLAC, 0.5, 15, 11, 16.2],
    ["a FLAC damaged near its end", TONE, FLAC, 0.9, 27, 23, 28.2],
    ["an MP4 damaged early", M4A, MP4, 0.3, 3, 0, 9],
    ["an MP4 damaged in the middle", M4A, MP4, 0.55, 6.5, 4, 9],
    ["an MP4 damaged near its end", M4A, MP4, 0.9, 11.5, 10, null],
  ] as const) {
    test(`${name} stops there and says so, all else as it was, and Play ${after ? "goes on after it" : "says it again, as nothing after it is known"}`, async () => {
      await mount(hurt(sound, at), type);
      await shaped();
      await page.evaluate("window.viewer.nextLook()");
      await click(".mute");
      await slide(from);
      await settled();
      await page.evaluate(`(() => {
        window.kept = window.part("audio");
        window.part(".play").focus();
        window.said = [];
        new MutationObserver(() => {
          const { textContent } = window.part(".words");
          if (textContent) window.said.push(textContent);
        }).observe(window.part(".words"), { childList: true, characterData: true, subtree: true });
      })()`);
      const before = await standing();
      await click(".play");
      const told = after ? SKIPS : STOPS;
      await says(told);
      await settled();
      assert.deepEqual(await standing(), before);
      const { value } = await slider();
      assert.ok(value >= from && value < near + 1, `stopped at ${value}`);
      const still = `[window.part("audio").paused, window.part(".play").ariaLabel]`;
      assert.deepEqual(await page.evaluate(still), [true, "Play"]);
      assert.deepEqual(await page.evaluate("window.said"), [told], "said once");
      await press("Enter", 13);
      if (after) {
        await until(page, `window.part("audio").currentTime > ${after}`);
        await until(page, `!window.part("audio").paused`);
        assert.equal(await words(), "");
        await click(".play");
      } else {
        await until(page, "window.said.length === 2");
        await settled();
        assert.deepEqual(await page.evaluate("window.said"), [told, told]);
        assert.deepEqual(await page.evaluate(still), [true, "Play"]);
        assert.ok(Math.abs((await slider()).value - value) < 0.5, "it stays where it stopped");
        assert.deepEqual(await standing(), before);
      }
    });
  }

  for (const [name, sound, type, at, into, after] of [
    ["a FLAC", TONE, FLAC, 0.5, 15.5, 20],
    ["an MP4", M4A, MP4, 0.55, null, 11],
  ] as const) {
    test(`a seek straight into the damage of ${name} says so, and a seek to either side of it plays`, async () => {
      await mount(hurt(sound, at), type);
      await shaped();
      await settled();
      const place =
        into ??
        (await page.evaluate(`(async () => {
          for (let time = 5; time < 9; time += 0.1) {
            const audio = new Audio(window.part("audio").src);
            audio.currentTime = time;
            await new Promise((done) => (audio.onseeked = audio.onerror = done));
            await window.pause(50);
            if (audio.error) return time;
          }
        })()`));
      for (const side of [1, after]) {
        await slide(place);
        await says(SKIPS);
        assert.ok(Math.abs((await slider()).value - place) < 0.1, "it stands in the damage");
        await slide(side);
        assert.equal(await words(), "");
        assert.ok(Math.abs((await slider()).value - side) < 0.1);
        assert.equal(await page.evaluate(`window.part("audio").paused`), true);
        await click(".play");
        await until(page, `window.part("audio").currentTime > ${side} + 0.1`);
        assert.equal(await words(), "");
        await click(".play");
        await until(page, `window.part("audio").paused`);
      }
    });
  }

  for (const [when, at] of [
    ["before the damage", 1],
    ["at the damage", 15.5],
  ] as const) {
    test(`a viewer moved within its page ${when} keeps its player and its words, and Play goes on after the damage`, async () => {
      await mount(hurt(TONE, 0.5), FLAC);
      await shaped();
      await slide(at);
      if (at > 15) await says(SKIPS);
      await page.evaluate(`(async () => {
        const { viewer } = window;
        window.kept = window.part("audio");
        document.querySelector("main").append(document.createElement("section"));
        document.querySelector("main > section:last-child").append(viewer);
        await viewer.updateComplete;
        await window.settled();
      })()`);
      if (at < 15) await slide(15.5);
      await says(SKIPS);
      assert.equal(await page.evaluate(`window.kept === window.part("audio")`), true);
      await click(".play");
      await until(page, `window.part("audio").currentTime > 16.2`);
      assert.equal(await words(), "");
    });
  }

  test("the words of a damaged sound go when another sound comes", async () => {
    await mount(hurt(TONE, 0.5), FLAC);
    await shaped();
    await slide(15.5);
    await says(SKIPS);
    await page.evaluate(
      `(async () => { window.viewer.content = ${TONE}; await window.viewer.updateComplete; })()`,
    );
    assert.equal(await words(), "");
    await shaped();
    await click(".play");
    await until(page, `window.part("audio").currentTime > 0.1`);
    assert.equal(await words(), "");
  });

  test("a muted viewer stays muted when another sound comes after some text, and its button says so", async () => {
    await mount(steps(3, "0.8"));
    await click(".mute");
    await until(page, `window.part(".mute").ariaLabel === "Unmute"`);
    await page.evaluate(`(async () => {
      const { viewer } = window;
      const { content } = viewer;
      Object.assign(viewer, { contentType: "text/plain", content: "words" });
      await viewer.updateComplete;
      Object.assign(viewer, { contentType: "audio/wav", content });
      await viewer.updateComplete;
      await window.settled();
    })()`);
    assert.deepEqual(
      await page.evaluate(`[window.part(".mute").ariaLabel, window.part("audio").muted]`),
      ["Unmute", true],
    );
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

  const LOOKS = ["wave", "bars", "line", "ring", "spectrogram"];
  const NEAR = ["bars", "line", "ring"];
  const TONES = `await window.tones()`;
  const url = () => page.evaluate(`window.part(".picture").toDataURL()`);
  const setLook = async (look: string) => {
    await page.evaluate(`(window.viewer.look = ${JSON.stringify(look)}, 0)`);
    await settled();
  };
  const lookNow = () => page.evaluate("window.viewer.look");
  const focusedIn = () =>
    page.evaluate(`(window.viewer.shadowRoot.activeElement?.ariaLabel ||
      window.viewer.shadowRoot.activeElement?.textContent.trim()) ?? null`);
  const isOpen = () => page.evaluate(`window.part(".looks").matches(":popover-open")`);
  const box = (selector: string) =>
    page.evaluate(`window.part(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);

  for (const look of LOOKS) {
    test(`${look}: the same place shows the same picture, however it was reached, and another place another`, async () => {
      await mount(TONES, JSON.stringify({ look }));
      await shaped();
      const at = async (time: number) => {
        await goTo(time);
        await settled();
        return url();
      };
      const first = await at(7.123);
      const other = await at(24);
      assert.notEqual(other, first);
      await at(7.1);
      assert.equal(await at(7.123), first);
      await at(24);
      assert.equal(await at(24.0001).then(() => at(24)), other);
    });

    test(`${look}: a new scheme redraws it in the accent, in a pause, and nothing more is drawn`, async () => {
      await mount(TONES, JSON.stringify({ look }));
      await shaped();
      await goTo(20);
      await settled();
      const seen = new Set<string>();
      for (const scheme of ["light", "dark"]) {
        await page.evaluate(`document.documentElement.setAttribute("data-scheme", "${scheme}")`);
        await settled();
        const drawn: string = await page.evaluate(`(() => {
          const canvas = window.part(".picture");
          const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
          const probe = new OffscreenCanvas(1, 1).getContext("2d");
          probe.fillStyle = getComputedStyle(canvas).fill;
          probe.fillRect(0, 0, 1, 1);
          const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
          for (let i = 0; i < data.length; i += 4)
            if ([r, g, b, 255].every((value, k) => Math.abs(value - data[i + k]) < 6)) return [r, g, b].join();
          return "none";
        })()`);
        assert.notEqual(drawn, "none", scheme);
        seen.add(drawn);
        assert.equal(await drawnIn(""), 0, "still in a pause");
      }
      assert.equal(seen.size, 2);
      await page.evaluate(
        `(window.viewer.style.setProperty("--color-accent", "rgb(1, 100, 110)"), 0)`,
      );
      await settled();
      const accent = await page.evaluate(`(() => {
        const canvas = window.part(".picture");
        const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.length; i += 4)
          if ([1, 100, 110, 255].every((value, k) => Math.abs(value - data[i + k]) < 6)) return true;
        return false;
      })()`);
      assert.equal(accent, true, "the page's own accent");
    });

    test(`${look}: with less motion, only the line moves`, async () => {
      await page.cdp("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      await mount(TONES, JSON.stringify({ look }));
      await shaped();
      const at = async (time: number) => {
        await goTo(time);
        await settled();
        return picture();
      };
      const [early, late] = [await at(10), await at(30)];
      const lineOf = (cells: Column[]) => cells.findIndex(({ ink }) => ink === "line");
      const width = early.length;
      const inset = look === "spectrogram" ? 14 : 18;
      for (const [cells, part] of [
        [early, 1 / 4],
        [late, 3 / 4],
      ] as const)
        assert.ok(
          Math.abs(lineOf(cells) - (inset + part * (width - 2 * inset))) < 2,
          `${lineOf(cells)}`,
        );
      const rest = (cells: Column[]) =>
        cells.slice(0.3 * width, 0.45 * width).map(({ tall }) => tall > 2);
      assert.deepEqual(rest(late), rest(early));
    });
  }

  test("bars are the strength of the tones, low at the left and high at the right, fewer when narrow", async () => {
    await mount(TONES, '{ look: "bars" }');
    await shaped();
    const tallestAt = async (time: number) => {
      await goTo(time);
      await settled();
      const cells = (await picture()).map(({ tall }) => tall);
      const left = cells.findIndex((tall) => tall > 0);
      const right = cells.findLastIndex((tall) => tall > 0);
      return (cells.indexOf(Math.max(...cells)) - left) / (right - left);
    };
    const [low, high] = [await tallestAt(10), await tallestAt(30)];
    assert.ok(Math.abs(low - 0.25) < 0.05, `200 Hz at ${low}`);
    assert.ok(Math.abs(high - 0.8) < 0.05, `3 kHz at ${high}`);
    const count = async () => {
      const tall = (await picture()).map((column) => column.tall > 1);
      return tall.filter((is, i) => is && !tall[i - 1]).length;
    };
    assert.equal(await count(), 48);
    await page.evaluate(`(window.viewer.style.inlineSize = "400px", 0)`);
    await settled();
    assert.equal(await count(), 28);
  });

  test("the ring's bars go round it, the same at both sides", async () => {
    await mount(TONES, '{ look: "ring" }');
    await shaped();
    await goTo(10);
    await settled();
    const { across, down, apart } = await page.evaluate(`(() => {
      const canvas = window.part(".picture");
      const { width, height } = canvas;
      const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
      const ink = (x, y) => data[(y * width + x) * 4 + 3] > 128;
      const xs = [], ys = [];
      let apart = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (ink(x, y)) xs.push(x), ys.push(y);
        if (ink(x, y) !== ink(width - 1 - x, y)) apart++;
      }
      const span = (all) => all.reduce((most, one) => Math.max(most, one), 0) - all.reduce((least, one) => Math.min(least, one), 1e9);
      return { across: span(xs), down: span(ys), apart: apart / xs.length };
    })()`);
    assert.ok(across > 150 && across < 400 && Math.abs(across - down) < 90, `${across} ${down}`);
    assert.ok(apart < 0.35, `${apart} of it differs from side to side`);
  });

  test("the line is as tall as the sound is loud at the place, and silence is flat", async () => {
    await mount(
      `window.media.sound({ seconds: 30, sampleRate: 22050, sample: (time) => time < 20 ? ${LOUD} * (time < 10 ? 0.8 : 0.2) : 0 })`,
      '{ look: "line" }',
    );
    await shaped();
    const spanAt = async (time: number): Promise<number> => {
      await goTo(time);
      await settled();
      return page.evaluate(`(() => {
        const canvas = window.part(".picture");
        const { width, height } = canvas;
        const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
        const rows = Array.from({ length: height }, (_, y) => y).filter((y) => {
          for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 128) return true;
        });
        return rows.at(-1) - rows[0];
      })()`);
    };
    const [loud, quiet, none] = [await spanAt(5), await spanAt(15), await spanAt(25)];
    assert.ok(Math.abs(loud / quiet - 4) < 0.5, `${loud} against ${quiet}`);
    assert.ok(none <= 4, `${none}`);
  });

  test("the spectrogram has time from left to right and tones from low to high, paler after the line", async () => {
    await mount(TONES, '{ look: "spectrogram" }');
    await shaped();
    await goTo(30);
    await settled();
    const strongest = (from: number, to: number): Promise<{ row: number; depth: number }> =>
      page.evaluate(`(() => {
        const canvas = window.part(".picture");
        const { width, height } = canvas;
        const [left, across] = [Math.round(${from} * width), Math.round(${to - from} * width)];
        const { data } = canvas.getContext("2d").getImageData(left, 20, across, height - 40);
        let best = { row: 0, depth: 0 };
        for (let y = 0; y < height - 40; y++) {
          let depth = 0;
          for (let x = 0; x < across; x++) depth += data[(y * across + x) * 4 + 3] / across;
          if (depth > best.depth) best = { row: y / (height - 40), depth };
        }
        return best;
      })()`);
    const [low, high, after] = [
      await strongest(0.1, 0.4),
      await strongest(0.55, 0.7),
      await strongest(0.8, 0.95),
    ];
    assert.ok(Math.abs(low.row - 0.75) < 0.05, `200 Hz ${low.row} down`);
    assert.ok(Math.abs(high.row - 0.2) < 0.05, `3 kHz ${high.row} down`);
    assert.ok(Math.abs(after.row - high.row) < 0.02);
    assert.ok(Math.abs(after.depth / high.depth - 0.5) < 0.08, `${after.depth} ${high.depth}`);
  });

  test("the spectrogram repaints only the strip its line crossed, and that is the whole picture's", async () => {
    await mount(TONES, '{ look: "spectrogram" }');
    await shaped();
    await goTo(10);
    await settled();
    await page.evaluate(`(() => {
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      window.cleared = [];
      window.part(".picture").getContext("2d").clearRect = function (...box) {
        window.cleared.push(box[2]);
        return clear.apply(this, box);
      };
    })()`);
    for (const time of [10.2, 11, 10.5, 12]) await goTo(time);
    const cleared: number[] = await page.evaluate("window.cleared");
    assert.ok(cleared.length >= 4 && Math.max(...cleared) < 60, `${cleared}`);
    const strips = await url();
    await page.evaluate(`(window.part(".picture").dispatchEvent(new Event("transitionend")), 0)`);
    await settled();
    assert.ok((await page.evaluate("window.cleared.at(-1)")) > 700, "the whole");
    assert.equal(await url(), strips);
  });

  test("a sound of any length has a spectrogram that fills its width", async () => {
    for (const seconds of [2, 40, 700]) {
      await page.evaluate(
        `(document.querySelector("main").replaceChildren(), window.viewer = undefined)`,
      );
      await mount(
        `window.media.sound({ seconds: ${seconds}, sampleRate: 4000, sample: (time) => ${LOUD} * 0.8 })`,
        '{ look: "spectrogram" }',
      );
      await until(page, `window.columns(".track").slice(-20).some(({ tall }) => tall > 10)`);
      await settled();
      const bare = (await picture()).slice(16, -16).filter(({ tall }) => tall < 3).length;
      assert.equal(bare, 0, `${seconds} s`);
    }
  });

  test("a sound with one channel turned against the other shows its tones", async () => {
    await mount(
      `window.media.sound({ seconds: 5, bitsPerSample: 16, channels: 2, sample: (time, channel) => ${LOUD} * (channel ? -0.8 : 0.8) })`,
      '{ look: "bars" }',
    );
    await shaped();
    await goTo(3);
    await settled();
    assert.ok((await page.evaluate(`window.tallest(".picture")`)) > 200);
  });

  test("what isn't read is a flat line, whatever the look", async () => {
    await page.evaluate("window.most = 5");
    await mount("window.media.pulses(1400)", '{ contentType: "audio/mpeg" }');
    await shaped();
    await until(page, "window.reads > 5");
    await goTo(1300);
    for (const look of NEAR) {
      await setLook(look);
      const cells = await picture();
      assert.ok(
        cells.every(({ ink, tall }) => ink === "ahead" && tall === 2),
        look,
      );
    }
    await setLook("spectrogram");
    const cells = await picture();
    assert.ok(cells.slice(20, 200).some(({ tall }) => tall > 10));
    assert.ok(cells.slice(-200, -120).every(({ tall }) => tall === 2));
    await page.evaluate("(window.most = Infinity, 0)");
    await until(page, `window.columns(".picture").slice(-60, -20).some(({ tall }) => tall > 10)`);
  });

  for (const look of NEAR) {
    test(`${look}: while the samples at a place are read, the picture stays as it was, in a pause and playing`, async () => {
      await mount("window.media.pulses(1000)", JSON.stringify({ contentType: "audio/mpeg", look }));
      await until(page, `window.columns(".track").slice(-20).some(({ tall }) => tall > 10)`);
      await goTo(20.3);
      await settled();
      const hold = () => page.evaluate("(window.most = window.reads, 0)");
      const release = () => page.evaluate("(window.most = Infinity, 0)");
      const before = await url();
      await hold();
      await goTo(800.3);
      await settled();
      assert.equal(await url(), before);
      assert.equal((await slider()).text, "13:20 of 16:48", "the slider is there already");
      await release();
      await until(page, `window.part(".picture").toDataURL() !== ${JSON.stringify(before)}`);
      await plays();
      await hold();
      await page.evaluate(`(async () => {
        window.part("audio").currentTime = 110.2;
        await window.pause(200);
        window.kept = window.part(".picture").toDataURL();
        await window.pause(100);
      })()`);
      assert.ok(await page.evaluate(`window.part(".picture").toDataURL() === window.kept`));
      assert.ok((await page.evaluate(`window.tallest(".picture")`)) > 2, "never a flat line");
      await release();
      await until(page, `window.part(".picture").toDataURL() !== window.kept`);
      await click(".play");
    });
  }

  test("a look chosen before its samples are to hand leaves the last look's picture until they are", async () => {
    await mount(TONES);
    await shaped();
    await goTo(10);
    const before = await url();
    await page.evaluate("(window.most = window.reads, 0)");
    await setLook("bars");
    assert.equal(await url(), before);
    await page.evaluate("(window.most = Infinity, 0)");
    await until(page, `window.part(".picture").toDataURL() !== ${JSON.stringify(before)}`);
  });

  const listen = () =>
    page.evaluate(`(() => {
      window.changes = [];
      window.viewer.addEventListener("look-change", ({ detail }) =>
        window.changes.push([detail.look, window.viewer.look]));
    })()`);
  const changes = () => page.evaluate("window.changes");

  test("the look's button names the look and opens the choice of five, on the one shown, and a click chooses", async () => {
    await mount(TONES);
    await shaped();
    await listen();
    assert.equal(await isOpen(), false);
    await click(".look");
    assert.equal(await isOpen(), true);
    const { nodes } = await page.cdp("Accessibility.getFullAXTree", {});
    const items = nodes
      .filter(({ role }: { role?: { value: string } }) => role?.value === "menuitemradio")
      .map(
        (node: {
          name: { value: string };
          properties: { name: string; value: { value: string } }[];
        }) => [
          node.name.value,
          node.properties.find(({ name }) => name === "checked")?.value.value,
        ],
      );
    assert.deepEqual(items, [
      ["Wave", "true"],
      ["Bars", "false"],
      ["Line", "false"],
      ["Ring", "false"],
      ["Spectrogram", "false"],
    ]);
    const button = nodes.find(
      ({ role, name }: { role?: { value: string }; name?: { value: string } }) =>
        role?.value === "button" && name?.value === "Look: Wave",
    );
    const expanded = button.properties.find(({ name }: { name: string }) => name === "expanded");
    assert.equal(expanded.value.value, true);
    assert.equal(await focusedIn(), "Wave");
    await click(".looks > :nth-child(4)");
    assert.equal(await isOpen(), false);
    assert.deepEqual(await changes(), [["ring", "ring"]]);
    await page.evaluate("window.frames(3)");
    assert.equal(await focusedIn(), "Look: Ring");
    await click(".look");
    await click(".look");
    assert.equal(await isOpen(), false, "a second press closes it");
    await click(".look");
    await click(".picture", 0.1);
    assert.equal(await isOpen(), false, "so does a press elsewhere");
    assert.equal((await changes()).length, 1);
  });

  test("the choice opens, moves, chooses, and closes by keys", async () => {
    await mount(TONES);
    await shaped();
    await listen();
    await page.evaluate(`window.part(".look").focus()`);
    await press("Enter", 13);
    assert.deepEqual([await isOpen(), await focusedIn()], [true, "Wave"]);
    await press("ArrowDown", 40);
    assert.equal(await focusedIn(), "Bars");
    await press("End", 35);
    assert.equal(await focusedIn(), "Spectrogram");
    await press("ArrowDown", 40);
    assert.equal(await focusedIn(), "Wave");
    await press("ArrowUp", 38);
    await press("Home", 36);
    await press("ArrowDown", 40);
    await press("ArrowDown", 40);
    await press("Enter", 13);
    assert.deepEqual([await isOpen(), await focusedIn()], [false, "Look: Line"]);
    assert.deepEqual(await changes(), [["line", "line"]]);
    await press("Enter", 13);
    assert.equal(await focusedIn(), "Line", "it opens on the look shown");
    await press("ArrowDown", 40);
    await press("Escape", 27);
    assert.deepEqual([await isOpen(), await focusedIn()], [false, "Look: Line"]);
    await press("Enter", 13);
    await press("Tab", 9);
    assert.equal(await isOpen(), false);
    assert.equal((await changes()).length, 1);
    assert.equal(await page.evaluate(`window.part("audio").currentTime`), 0);
  });

  test("the choice fits a page 390 wide and one that is short, and the viewer's edge doesn't cut it", async () => {
    for (const [width, height, held] of [
      [390, 700, ""],
      [390, 220, ""],
      [1000, 700, "block-size: 6rem; overflow: hidden"],
    ] as const) {
      await page.cdp("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await page.evaluate(
        `(document.querySelector("main").replaceChildren(), window.viewer = undefined)`,
      );
      await mount(TONES, "{}", held);
      await shaped();
      await page.evaluate(`window.part(".strip").scrollIntoView({ block: "end" })`);
      await click(".look");
      const where = `${width} by ${height}`;
      const { left, right, top, bottom } = await box(".looks");
      assert.ok(left >= 0 && right <= width && top >= 0 && bottom <= height, where);
      assert.ok(Math.abs(right - (await box(".look")).right) < 1, `${where}: at the button's end`);
      const scrolls = await page.evaluate(
        `window.part(".looks").scrollHeight > window.part(".looks").clientHeight`,
      );
      assert.equal(scrolls, height < 300, `${where}: whole where there is room, above or below`);
      const items = await page.evaluate(`[...window.part(".looks").children].map((item) => {
        item.scrollIntoView({ block: "nearest" });
        const { x, y, width, height } = item.getBoundingClientRect();
        return [window.viewer.shadowRoot.elementFromPoint(x + width / 2, y + height / 2) === item, height];
      })`);
      for (const [seen, tall] of items) {
        assert.equal(seen, true, where);
        assert.ok(tall >= (width === 390 ? 44 : 24), `${where}: ${tall}`);
      }
      await press("Escape", 27);
    }
  });

  const V = [86, { code: "KeyV" }] as const;
  const pageKeys = () =>
    page.evaluate(`(async () => {
      const { register } = await import("@standards-lab/web-foundation/keys.js");
      window.heard = 0;
      window.unbind = register("v", "Next look", () => (window.heard++, window.viewer.nextLook()));
    })()`);

  test("V goes to the next look while the focus is in the viewer, on its slider too, and a page's own V stays silent", async () => {
    await mount(TONES);
    await shaped();
    await listen();
    await pageKeys();
    await goTo(10);
    await page.evaluate(`window.part("input").focus()`);
    await press("v", ...V);
    assert.deepEqual(await changes(), [["bars", "bars"]]);
    assert.equal(await page.evaluate(`window.part("audio").currentTime`), 10, "the place stays");
    await press("ArrowRight", 39);
    assert.ok((await page.evaluate(`window.part("audio").currentTime`)) > 10);
    assert.equal(await lookNow(), "bars", "an arrow moves the slider alone");
    for (const part of [".play", ".look"]) {
      await page.evaluate(`window.part("${part}").focus()`);
      await press("V", ...V);
    }
    assert.equal(await lookNow(), "ring");
    await press("v", ...V);
    await press("v", ...V);
    assert.equal(await lookNow(), "wave", "round to the first");
    assert.equal(await page.evaluate("window.heard"), 0);
    await page.evaluate("window.viewer.shadowRoot.activeElement.blur()");
    await press("v", ...V);
    assert.deepEqual([await page.evaluate("window.heard"), await lookNow()], [1, "bars"]);
    assert.equal((await changes()).length, 6, "and the page's own is told alike");
    await page.evaluate("window.unbind()");
    await press("v", ...V);
    assert.equal(await lookNow(), "bars", "the viewer binds none on the page");
  });

  test("V with Control, Alt, or Meta is the browser's, a held V counts once and is all the viewer's, and with character keys off it does nothing", async () => {
    await mount(TONES);
    await shaped();
    await page.evaluate(`(() => {
      window.part(".play").focus();
      window.taken = [];
      window.note = (event) => window.taken.push(event.defaultPrevented);
      document.addEventListener("keydown", window.note);
    })()`);
    for (const modifiers of [1, 2, 4]) await press("v", 86, { code: "KeyV", modifiers });
    assert.equal(await lookNow(), "wave");
    const settings = (enabled: boolean) =>
      page.evaluate(`import("@standards-lab/web-foundation/keys.js").then(({ changeSettings }) =>
        void changeSettings({ enabled: ${enabled} }))`);
    await settings(false);
    await press("v", ...V);
    assert.equal(await lookNow(), "wave");
    await settings(true);
    await press("v", ...V);
    for (const autoRepeat of [true, true]) await press("v", 86, { code: "KeyV", autoRepeat });
    assert.equal(await lookNow(), "bars");
    const [others, held] = [Array(4).fill(false), Array(3).fill(true)];
    assert.deepEqual(await page.evaluate("window.taken"), [...others, ...held]);
    await page.evaluate(`document.removeEventListener("keydown", window.note)`);
  });

  test("with no look to choose, V in the viewer is the page's, and nextLook() does nothing", async () => {
    await pageKeys();
    await mount(`new Blob(["no sound"], { type: "audio/mpeg" })`);
    await until(page, `window.part(".note") !== null`);
    await listen();
    await page.evaluate("window.viewer.nextLook()");
    await page.evaluate(`(async () => {
      window.viewer.contentType = "text/plain";
      window.viewer.content = "text";
      await window.viewer.updateComplete;
      window.part("pre").focus();
    })()`);
    await press("v", ...V);
    assert.equal(await page.evaluate("window.heard"), 1);
    assert.deepEqual([await changes(), await lookNow()], [[], "wave"]);
    await page.evaluate("window.unbind()");
  });

  test("the look a page sets shows without an event, a name that is no look's is the wave, and two viewers differ", async () => {
    await page.evaluate(`(async () => {
      window.second = undefined;
      await window.mount(${TONES}, { look: "ring" });
      window.second = await window.mount(${TONES}, { look: "nothing" });
    })()`);
    await listen();
    const names = () =>
      page.evaluate(
        `[window.viewer, window.second].map((viewer) => window.part(".look", viewer).ariaLabel)`,
      );
    assert.deepEqual(await names(), ["Look: Ring", "Look: Wave"]);
    await until(page, "window.shaped(window.second)");
    await page.evaluate("window.goTo(10, window.second)");
    const wave = (await page.evaluate(`window.columns(".picture", window.second)`)) as Column[];
    assert.equal(wave[Math.floor(wave.length / 2)].ink, "line");
    await page.evaluate(
      `(async () => { window.viewer.setAttribute("look", "line"); await window.viewer.updateComplete; })()`,
    );
    assert.deepEqual(await names(), ["Look: Line", "Look: Wave"]);
    await page.evaluate("window.second.nextLook()");
    await page.evaluate("window.second.updateComplete.then(() => 0)");
    assert.deepEqual(await names(), ["Look: Line", "Look: Bars"]);
    assert.deepEqual(await changes(), []);
  });

  test("a viewer given another sound shows it in the look chosen, from its start", async () => {
    await mount(TONES);
    await shaped();
    await page.evaluate("window.viewer.nextLook()");
    await goTo(30);
    await page.evaluate(
      `(async () => { window.viewer.content = ${steps(20, "0.8")}; await window.viewer.updateComplete; })()`,
    );
    await until(page, `window.part("input").max === "20"`);
    await settled();
    assert.equal(await page.evaluate(`window.part(".look").ariaLabel`), "Look: Bars");
    assert.equal((await slider()).value, 0);
    const given = await url();
    await page.evaluate("(window.viewer.remove(), window.viewer = undefined)");
    await mount(steps(20, "0.8"), '{ look: "bars" }');
    await shaped();
    await settled();
    assert.equal(given, await url(), "as a viewer that has shown no other shows it");
    assert.deepEqual(
      inkAt(await picture(), 0, 10_000),
      ["heard", "ahead"],
      "no line, as a wave has",
    );
  });

  test("where the player can't load, the viewer shows all else, and a sound with the browser's own controls", async () => {
    const other = await browser.open(`${server.origin}/test/fixtures/components.html?entry=full`);
    try {
      await other.cdp("Network.enable");
      await other.cdp("Network.setBlockedURLs", { urls: ["*/play-16.js"] });
      const shown = await other.evaluate(`window.verdict.then(async () => {
        await import("/dist/artifact-viewer.js");
        const media = await import("/test/fixtures/media.js");
        const viewer = Object.assign(document.createElement("sl-artifact-viewer"),
          { name: "a.txt", contentType: "text/plain", content: "words" });
        document.querySelector("main").append(viewer);
        await viewer.updateComplete;
        const text = viewer.shadowRoot.querySelector("pre").textContent;
        Object.assign(viewer, { contentType: "audio/wav", content: media.wav() });
        await viewer.updateComplete;
        const audio = viewer.shadowRoot.querySelector("audio");
        viewer.nextLook();
        return [text, audio.controls, audio.src.startsWith("blob:"), audio.ariaLabel, viewer.look];
      })`);
      assert.deepEqual(shown, ["words", true, true, "a.txt", "wave"]);
    } finally {
      await other.close();
    }
  });
});
