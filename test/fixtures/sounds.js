// The sounds in containers of their own, for the browser tier. The files under sounds/ are 13
// seconds of silence in mono with a tone of a tenth of a second in each, 0.1 s into the first and
// 0.05 s later into each one after, made with ffmpeg 9.1 and, for he-aac.m4a, libfdk-aac 2.0.4.
// Here are the files that ffmpeg doesn't make: a FLAC of either numbering that holds heads which
// aren't its frames', and Ogg files taken apart and put together.
// See docs/testing.md

/** A committed sound, by its name under sounds/. */
export const file = async (name) => (await fetch(`/media/sounds/${name}`)).blob();

const remainder = (bytes, width, polynomial) => {
  let sum = 0;
  for (const byte of bytes) {
    sum ^= byte << (width - 8);
    for (let bit = 0; bit < 8; bit++)
      sum = (sum << 1) ^ (sum & (1 << (width - 1)) ? polynomial | (1 << width) : 0);
  }
  return sum;
};

const numbered = (number) => {
  if (number < 0x80) return [number];
  if (number < 0x800) return [0xc0 | (number >> 6), 0x80 | (number & 63)];
  if (number < 0x10000)
    return [0xe0 | (number >> 12), 0x80 | ((number >> 6) & 63), 0x80 | (number & 63)];
  return [
    0xf0 | (number >> 18),
    0x80 | ((number >> 12) & 63),
    0x80 | ((number >> 6) & 63),
    0x80 | (number & 63),
  ];
};

const RATE = 8000;
const MOST_BLOCK = 1024;

/** A FLAC file, audio/flac, of the seconds given, 8 kHz, 16-bit mono, each sample from -1 to 1 by
 * `sample(time)`. Its blocks are 1,024 samples, numbered by frame, or, where `variable`, 1,024 and
 * 512 in turn, numbered by sample. In every frame that has a loud place, two heads with a right
 * check stand among the samples there: one of a later frame, and one of the frame that is next. */
export const flac = ({ seconds, variable = false, sample }) => {
  const length = Math.round(seconds * RATE);
  const headOf = (number, block) => {
    const head = [0xff, variable ? 0xf9 : 0xf8, 0x74, 0x08, ...numbered(number)];
    head.push((block - 1) >> 8, (block - 1) & 255);
    return [...head, remainder(head, 8, 0x07)];
  };
  const info = new Uint8Array(42);
  info.set([102, 76, 97, 67, 128, 0, 0, 34, 0, 16, MOST_BLOCK >> 8, 0]);
  info.set([RATE >> 12, (RATE >> 4) & 255, (RATE & 15) << 4, 0xf0], 18);
  const parts = [info];
  for (let at = 0, frame = 0; at < length; frame++) {
    const block = Math.min(length - at, variable && frame % 2 ? MOST_BLOCK / 2 : MOST_BLOCK);
    const samples = new DataView(new ArrayBuffer(block * 2));
    let loud = -1;
    for (let i = 0; i < block; i++) {
      const value = sample((at + i) / RATE);
      if (loud < 0 && Math.abs(value) > 0.5) loud = i;
      samples.setInt16(i * 2, Math.round(value * 32767));
    }
    const next = variable ? at + block : frame + 1;
    const false1 = headOf(next + 3 * (variable ? MOST_BLOCK : 1), MOST_BLOCK);
    const heads = [...false1, ...headOf(next, MOST_BLOCK)];
    if (loud >= 0 && loud * 2 + heads.length < block * 2)
      new Uint8Array(samples.buffer).set(heads, loud * 2);
    const bytes = [...headOf(variable ? at : frame, block), 2, ...new Uint8Array(samples.buffer)];
    const sum = remainder(bytes, 16, 0x8005);
    parts.push(Uint8Array.from([...bytes, sum >> 8, sum & 255]));
    at += block;
  }
  return new Blob(parts, { type: "audio/flac" });
};

/** The pages of an Ogg file, each its bytes. */
export const pages = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const found = [];
  for (let at = 0; at < bytes.length;) {
    const laces = bytes.subarray(at + 27, at + 27 + bytes[at + 26]);
    const end = at + 27 + laces.length + laces.reduce((sum, lace) => sum + lace, 0);
    found.push(bytes.slice(at, end));
    at = end;
  }
  return found;
};

/** One Ogg file of several, a page of each in turn, so their sounds stand side by side. */
export const woven = async (...blobs) => {
  const files = await Promise.all(blobs.map(pages));
  const most = Math.max(...files.map(({ length }) => length));
  return new Blob(
    Array.from({ length: most }, (_, i) => files.flatMap((own) => own[i] ?? [])).flat(),
    { type: "audio/ogg" },
  );
};
