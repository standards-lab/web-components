import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { launch } from "@standards-lab/web-tooling/browser.js";
import type { Browser, Page } from "@standards-lab/web-tooling/browser.js";
import { serve } from "@standards-lab/web-tooling/server.js";
import type { Server } from "@standards-lab/web-tooling/server.js";

import { served } from "./support/served.ts";

interface Read {
  seconds: number;
  tones: number[];
  known: number;
  decoded: number;
}

const HELPERS = `(async () => {
  const { Shape, readShape } = await import("/dist/sound/shape.js");
  const { Bytes } = await import("/dist/sound/pieces.js");
  window.sounds = await import("/test/fixtures/sounds.js");
  window.cuts = {
    ogg: (await import("/dist/sound/ogg.js")).ogg,
    flac: (await import("/dist/sound/flac.js")).flac,
    m4a: (await import("/dist/sound/mp4.js")).mp4,
  };
  const signal = () => new AbortController().signal;
  const told = (shape, decoded) => {
    const levels = Array.from({ length: Math.ceil(shape.seconds * 100) },
      (_, i) => shape.level(i / 100, (i + 1) / 100));
    let quiet = 30;
    const tones = [];
    levels.forEach((level, i) => {
      if (level > 0.5 && quiet >= 30) tones.push(i);
      quiet = level > 0.5 ? 0 : quiet + 1;
    });
    const known = levels.filter((level) => level >= 0).length / 100;
    return { seconds: shape.seconds, tones, known, decoded };
  };
  window.read = async (blob) => {
    const native = OfflineAudioContext.prototype.decodeAudioData;
    let decoded = 0;
    OfflineAudioContext.prototype.decodeAudioData = function (bytes) {
      decoded++;
      return native.call(this, bytes);
    };
    const shape = new Shape();
    await readShape(blob, shape, signal(), () => {});
    OfflineAudioContext.prototype.decodeAudioData = native;
    return told(shape, decoded);
  };
  window.whole = async (blob) => {
    const rate = 48000;
    const sound = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await blob.arrayBuffer());
    const shape = new Shape();
    shape.add([sound.getChannelData(0)], { at: 0, lead: 0, rate, content: null });
    shape.settle();
    return told(shape, 1);
  };
  window.piecesOf = async (cut, blob, most = Infinity) => {
    const pieces = [];
    for await (const piece of cut.cut(new Bytes(blob, signal())))
      if (pieces.push(piece) >= most) break;
    return { pieces, file: new Bytes(blob, signal()) };
  };
  window.hurt = async (blob, from, to, random = () => 85) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    for (let i = Math.floor(from * bytes.length); i < to * bytes.length; i++) bytes[i] = random();
    return new Blob([bytes], { type: blob.type });
  };
  window.edited = async (blob, edit) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const box = (name, past = 0) =>
      new TextDecoder("latin1").decode(bytes).indexOf(name, past) + 4;
    edit(new DataView(bytes.buffer), box);
    return new Blob([bytes], { type: blob.type });
  };
  window.grown = async (blob, end, more, within, edit = () => {}) => {
    let at = 0;
    const sized = await window.edited(blob, (view, box) => {
      at = end(box);
      edit(view, box);
      for (const name of within)
        view.setUint32(box(name) - 8, view.getUint32(box(name) - 8) + more.length);
    });
    return new Blob([sized.slice(0, at), new Uint8Array(more), sized.slice(at)], { type: blob.type });
  };
})()`;

const TONES = Array.from({ length: 13 }, (_, i) => 10 + 105 * i);
const FILES = [
  "vorbis.ogg",
  "opus.ogg",
  "frames.flac",
  "table-first.m4a",
  "table-last.m4a",
  "fragments.m4a",
  "he-aac.m4a",
];
const TONE = "Math.sin(2 * Math.PI * 500 * time)";
const SAMPLE = `(time) => (time % 1 >= 0.1 + 0.05 * Math.floor(time) &&
  time % 1 < 0.2 + 0.05 * Math.floor(time) ? 0.8 : 0) * ${TONE}`;

const near = (tones: number[], expected: number[]) =>
  tones.length === expected.length && tones.every((tone, i) => Math.abs(tone - expected[i]) <= 1);

describe("a sound's containers", { timeout: 60_000 }, () => {
  let server: Server;
  let browser: Browser;
  let page: Page;
  before(async () => {
    server = await serve(served);
    browser = await launch();
    page = await browser.open(`${server.origin}/test/fixtures/components.html`);
    await page.evaluate(HELPERS);
  });
  after(async () => {
    await page?.close();
    await browser?.close();
    await server?.stop();
  });

  const read = (blob: string): Promise<Read> => page.evaluate(`(async () => read(${blob}))()`);
  const fixture = (name: string) => `await sounds.file("${name}")`;

  for (const name of FILES) {
    const container = name.split(".")[1];

    test(`${name}, read in pieces, has each tone in the hundredth of a second where the browser plays it`, async () => {
      const whole: Read = await page.evaluate(`(async () => whole(${fixture(name)}))()`);
      const pieces = await read(fixture(name));
      assert.equal(whole.tones.length, 13);
      if (name !== "he-aac.m4a") assert.ok(near(whole.tones, TONES), `${whole.tones}`);
      assert.ok(near(pieces.tones, whole.tones), `${pieces.tones} for ${whole.tones}`);
      assert.ok(Math.abs(pieces.seconds - whole.seconds) < 0.05, `${pieces.seconds} s`);
      assert.ok(pieces.known > pieces.seconds - 0.03, `${pieces.known} s known`);
      assert.equal(pieces.decoded, 2);
    });

    test(`${name}, its pieces read again from the last to the first, gives the same bytes, and each starts early enough to prepare the decoder`, async () => {
      const { same, lead, begins } = await page.evaluate(`(async () => {
        const { pieces, file } = await piecesOf(cuts.${container}, ${fixture(name)});
        const all = async (order) => {
          const read = new Map();
          for (const piece of order) read.set(piece, String(new Uint8Array(await piece.content(file))));
          return pieces.map((piece) => read.get(piece));
        };
        const [first, again] = [await all(pieces), await all(pieces.toReversed())];
        const { at, lead } = pieces[1];
        return { same: first.every((bytes, i) => bytes && bytes === again[i]), lead, begins: at + lead };
      })()`);
      assert.equal(same, true);
      assert.ok(begins > 9.9 && begins < 11.1, `${begins}`);
      assert.ok(container === "flac" ? lead === 0 : lead > 0.1, `${lead}`);
    });

    test(`${name}, damaged halfway, keeps the shape on both sides`, async () => {
      const whole = await read(fixture(name));
      const hurt = await read(`await hurt(${fixture(name)}, 0.42, 0.45)`);
      assert.ok(Math.abs(hurt.seconds - whole.seconds) < 0.05, `${hurt.seconds} s`);
      assert.ok(hurt.known < hurt.seconds - 0.1, `${hurt.known} s known`);
      const place = (tone: number) => whole.tones.findIndex((own) => Math.abs(own - tone) <= 1);
      const places = hurt.tones.map(place);
      assert.ok(!places.includes(-1), `${hurt.tones} for ${whole.tones}`);
      for (const kept of [0, 1, 11, 12])
        assert.ok(places.includes(kept), `tone ${kept} of ${places}`);
      assert.ok(places.length >= (container === "m4a" ? 7 : 11), `${places}`);
    });

    test(`${name}, cut short, ${name.startsWith("table-last") || name.startsWith("he") ? "has no shape, since its table is gone" : "has the shape of what is left"}`, async () => {
      const whole = await read(fixture(name));
      const left = await read(`await (async () => {
        const whole = ${fixture(name)};
        return whole.slice(0, whole.size * 0.6, whole.type);
      })()`);
      if (name.startsWith("table-last") || name.startsWith("he")) {
        assert.deepEqual(left, { seconds: 0, tones: [], known: 0, decoded: 0 });
        return;
      }
      assert.ok(left.seconds > 5 && left.seconds < 10, `${left.seconds} s`);
      assert.ok(left.tones.length >= 5, `${left.tones}`);
      assert.ok(near(left.tones, whole.tones.slice(0, left.tones.length)), `${left.tones}`);
    });

    test(`${name}, damaged at random, is always read to an end, its pieces sound and small`, async () => {
      await page.evaluate(`(async () => {
        const blob = ${fixture(name)};
        let seed = 1;
        const random = (below) => {
          seed = (seed * 48271) % 2147483647;
          return Math.floor((seed / 2147483647) * below);
        };
        for (let i = 0; i < 300; i++) {
          let hurt = blob;
          for (let place = random(4); place >= 0; place--) {
            const from = random(random(3) ? blob.size : 1000) / blob.size;
            hurt = await window.hurt(hurt, from, from + (random(2) ? 4 : 400) / blob.size,
              random(3) ? () => random(256) : () => [0, 255][random(2)]);
          }
          const { pieces, file } = await piecesOf(cuts.${container}, hurt);
          for (const { at, lead, content } of pieces) {
            const { byteLength } = await content(file);
            if (Number.isNaN(at) || !(lead >= 0) || byteLength > 2 * blob.size)
              throw new Error([at, lead, byteLength].join(" "));
          }
        }
      })()`);
    });
  }

  for (const variable of [false, true]) {
    test(`a FLAC numbered by ${variable ? "sample" : "frame"} is cut at its own frames, not at a head among its samples`, async () => {
      const blob = `sounds.flac({ seconds: 13, variable: ${variable}, sample: ${SAMPLE} })`;
      const { seconds, tones, known, decoded } = await read(blob);
      assert.ok(near(tones, TONES), `${tones}`);
      assert.deepEqual([seconds, known, decoded], [13, 13, 2]);
    });
  }

  test("a last second joins the piece before, and a longer one is a piece", async () => {
    const pieces = async (seconds: number) =>
      (await read(`sounds.flac({ seconds: ${seconds}, sample: ${SAMPLE} })`)).decoded;
    assert.deepEqual([await pieces(0.5), await pieces(10.9), await pieces(11.5)], [1, 1, 2]);
  });

  test("Ogg sounds joined end to end follow one another, whatever each is coded in", async () => {
    const { seconds, tones } = await read(
      `new Blob([${fixture("vorbis.ogg")}, ${fixture("opus.ogg")}, ${fixture("vorbis.ogg")}])`,
    );
    const expected = [0, 1, 2].flatMap((link) => TONES.map((tone) => tone + link * 1300));
    assert.ok(near(tones, expected), `${tones}`);
    assert.ok(Math.abs(seconds - 39) < 0.05, `${seconds}`);
  });

  test("an Ogg file whose pages hold two sounds side by side shows the first", async () => {
    for (const [first, second] of [
      [fixture("vorbis.ogg"), fixture("opus.ogg")],
      [fixture("opus.ogg"), fixture("vorbis.ogg")],
    ]) {
      const { seconds, tones } = await read(`await sounds.woven(${first}, ${second})`);
      assert.ok(near(tones, TONES), `${tones}`);
      assert.ok(Math.abs(seconds - 13) < 0.05, `${seconds}`);
    }
  });

  test("an Ogg file with a page lost has the pages after it in their places", async () => {
    for (const name of ["vorbis.ogg", "opus.ogg"]) {
      const { seconds, tones } = await read(
        `new Blob((await sounds.pages(${fixture(name)})).filter((_, i) => i !== 7))`,
      );
      assert.ok(Math.abs(seconds - 13) < 0.05, `${seconds}`);
      assert.ok(tones.length >= 11 && tones.length < 13, `${tones}`);
      const places = tones.map((tone) => TONES.findIndex((own) => Math.abs(own - tone) <= 1));
      assert.ok(!places.includes(-1) && places.includes(12), `${tones}`);
    }
  });

  test("an Ogg file with the page before its last one lost has the last in its place", async () => {
    for (const name of ["vorbis.ogg", "opus.ogg"]) {
      const { seconds, tones, known } = await read(
        `new Blob((await sounds.pages(${fixture(name)})).filter((_, i, { length }) => i !== length - 2))`,
      );
      assert.ok(Math.abs(seconds - 13) < 0.05, `${name}: ${seconds} s`);
      assert.ok(known < 12.9, `${name}: ${known} s known`);
      assert.ok(near(tones.slice(0, 11), TONES.slice(0, 11)), `${name}: ${tones}`);
    }
  });

  test("an MP4's edits move its sound and trim it, and several leave it without a shape", async () => {
    const edited = (edit: string) =>
      read(`await edited(${fixture("table-last.m4a")}, (view, box) => { ${edit} })`);
    const late =
      await edited(`view.setInt32(box("elst") + 12, view.getInt32(box("elst") + 12) + 64000);
      view.setUint32(box("elst") + 8, 6 * view.getUint32(box("mvhd") + 12));`);
    assert.ok(
      near(
        late.tones,
        TONES.slice(2, 8).map((tone) => tone - 200),
      ),
      `${late.tones}`,
    );
    assert.ok(Math.abs(late.seconds - 6) < 0.05, `${late.seconds}`);
    const none = { seconds: 0, tones: [], known: 0, decoded: 0 };
    const edit = "[0, 0, 125, 0, 0, 0, 4, 0, 0, 1, 0, 0]";
    const twice = `await grown(${fixture("table-last.m4a")}, (box) => box("elst") + 20, ${edit},
      ["elst", "edts", "trak", "moov"], (view, box) => view.setUint32(box("elst") + 4, 2))`;
    assert.equal((await page.evaluate(`(async () => whole(${twice}))()`)).tones.length > 13, true);
    assert.deepEqual(await read(twice), none);
    assert.deepEqual(await edited(`view.setUint32(box("mp4a") - 4, 0x616c6163);`), none);
  });

  test("a fragment whose frames stand before those of the last one ends the reading", async () => {
    const { seconds } = await read(`await edited(${fixture("fragments.m4a")}, (view, box) => {
      const second = box("trun", box("trun"));
      view.setInt32(second + 8, view.getInt32(second + 8) - 1000);
    })`);
    assert.ok(seconds > 1 && seconds < 5, `${seconds}`);
  });

  test("an HE-AAC file whose head says so has the same shape as one whose head says AAC", async () => {
    const told = `await grown(${fixture("he-aac.m4a")}, (box) => box("esds") + 37, [136, 0],
      ["esds", "mp4a", "stsd", "stbl", "minf", "mdia", "trak", "moov"], (view, box) => {
        for (const length of [8, 16, 34])
          view.setUint8(box("esds") + length, view.getUint8(box("esds") + length) + 2);
        view.setUint16(box("esds") + 35, 0x2c0a);
      })`;
    const plain = await read(fixture("he-aac.m4a"));
    assert.deepEqual((await read(told)).tones, plain.tones);
  });

  test("a table that claims four thousand million frames is read no further than the file goes", async () => {
    const huge = "0xffffffff";
    const table = `await edited(${fixture("table-first.m4a")}, (view, box) => {
      view.setUint32(box("stsz") + 4, 1);
      view.setUint32(box("stsz") + 8, ${huge});
      view.setUint32(box("stsc") + 12, ${huge});
    })`;
    const fragments = (size: number) => `await edited(${fixture("fragments.m4a")}, (view, box) => {
      view.setUint32(box("trex") + 16, ${size});
      view.setUint32(box("tfhd"), 0x020000);
      view.setUint32(box("trun"), 0);
      view.setUint32(box("trun") + 4, ${huge});
    })`;
    for (const blob of [table, fragments(0), fragments(1)]) {
      const { decoded } = await read(blob);
      assert.ok(decoded <= 20, `${decoded} pieces`);
      const { pieces, size } = await page.evaluate(`(async () => {
        const blob = ${blob};
        return { pieces: (await piecesOf(cuts.m4a, blob, blob.size)).pieces.length, size: blob.size };
      })()`);
      assert.ok(pieces < size, `${pieces} pieces of ${size} bytes`);
    }
  });
});
