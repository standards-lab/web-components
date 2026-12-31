// The artifact viewer's and the chat thread's media fixtures, for their specimen pages and their
// browser tiers: the viewer's each a Blob, built fresh for each call, and the thread's clips
// base64. summary.pdf, 549 B: one 300 x 200 pt page reading "Run summary" in Helvetica. chart.png,
// 167 B: a 160 x 90 bar chart. clip.webm, 567 B: one second of a 64 x 36 VP9 clip in one color, no
// audio track. silence.wav is built, not stored: a quarter second of 8 kHz, 8-bit mono silence,
// 2,044 B. silence.mp3, 864 B: 0.2 seconds of 32 kHz mono silence, MPEG-1 Layer III at 32 kbit/s. A
// sound of any shape is built the same way, and one MP3 pulse, 3,024 B of 16 kHz mono, MPEG-2 Layer
// III at 24 kbit/s, repeats to any length. The chat thread's clips are silence.mp3 and a WAV of the
// same silence as silence.wav, as long as asked.
// See docs/testing.md

const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** A one-page PDF, application/pdf. */
export const pdf = () =>
  new Blob(
    [
      bytes(
        "JVBERi0xLjQKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeX" +
          "BlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iago8PC9UeXBlL1BhZ2UvUGFyZW50IDIg" +
          "MCBSL01lZGlhQm94WzAgMCAzMDAgMjAwXS9Db250ZW50cyA0IDAgUi9SZXNvdXJjZXM8PC9Gb250PDwvRjEgNSAwIF" +
          "I+Pj4+Pj4KZW5kb2JqCjQgMCBvYmoKPDwvTGVuZ3RoIDQyPj5zdHJlYW0KQlQgL0YxIDI0IFRmIDQwIDEwMCBUZCAo" +
          "UnVuIHN1bW1hcnkpIFRqIEVUCmVuZHN0cmVhbQplbmRvYmoKNSAwIG9iago8PC9UeXBlL0ZvbnQvU3VidHlwZS9UeX" +
          "BlMS9CYXNlRm9udC9IZWx2ZXRpY2E+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAw" +
          "MDA5IDAwMDAwIG4gCjAwMDAwMDAwNTQgMDAwMDAgbiAKMDAwMDAwMDEwNSAwMDAwMCBuIAowMDAwMDAwMjE3IDAwMD" +
          "AwIG4gCjAwMDAwMDAzMDYgMDAwMDAgbiAKdHJhaWxlcgo8PC9TaXplIDYvUm9vdCAxIDAgUj4+CnN0YXJ0eHJlZgoz" +
          "NjkKJSVFT0YK",
      ),
    ],
    { type: "application/pdf" },
  );

/** A 160 x 90 PNG, image/png. */
export const png = () =>
  new Blob(
    [
      bytes(
        "iVBORw0KGgoAAAANSUhEUgAAAKAAAABaCAMAAAAIGK1gAAAACVBMVEUrb4/goDD07+ZAWNJlAAAAWUlEQVRo3u3OwQ" +
          "0AIAgAMXT/oZlAYuJDSHoLXCMkSZJUtE4BAgICAgICAgKOBt6OAQEBAQEBAQEBAQEBf44BAQEBAQEBAQEBAQEBAQEB" +
          "AQEB+7abB/gMlFSXU4kSTjZ4AtoAAAAASUVORK5CYII=",
      ),
    ],
    { type: "image/png" },
  );

/** A one-second 64 x 36 WebM, video/webm. */
export const webm = () =>
  new Blob(
    [
      bytes(
        "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAIHEU2bdLpNu4tTq4QVSalmU6yBoU" +
          "27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEiTbuMU6uEHFO7a1OsggHx7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAA" +
          "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
          "AAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECPQAAAAAAAFlSua9euAQAAAAAAAE7XgQFzxYgAAAAA" +
          "AAAAAZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhA7msoDgkLCBQLqBJJqBAlWwhFW5gQFV7oEA7AEAAAAAAAACAA" +
          "ASVMNn1HNz0WPAi2PFiAAAAAAAAAABZ8icRaOHRU5DT0RFUkSHj0xhdmMgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9O" +
          "RIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnXx54EAo62BAACAgkmDQgAD8AI2ADgkHBhCAAAwYAAAE7//5u2AAR////" +
          "5+sf////2NEACjk4EA+gCGAECSnABJQAADIAAAVHCjk4EB9ACGAECSnABKwAADIAAAVHCjk4EC7gCGAECSnABJwAAD" +
          "IAAAVHAcU7trkbuPs4EAt4r3gQHxggF78IED",
      ),
    ],
    { type: "video/webm" },
  );

const wavBytes = ({ seconds, sampleRate = 8000, bitsPerSample = 8, channels = 1, sample }) => {
  const fmtChunkSize = 16;
  const pcm = 1;
  const float = 3;
  const bytesPerFrame = (channels * bitsPerSample) / 8;
  const frames = Math.round(seconds * sampleRate);
  const size = frames * bytesPerFrame;
  const view = new DataView(new ArrayBuffer(44 + size));
  const ascii = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  const set = {
    8: (at, value) => view.setUint8(at, 128 + Math.round(value * 127)),
    16: (at, value) => view.setInt16(at, Math.round(value * 32767), true),
    24: (at, value) => {
      const whole = Math.round(value * 8388607);
      view.setUint8(at, whole & 255);
      view.setInt16(at + 1, whole >> 8, true);
    },
    32: (at, value) => view.setFloat32(at, value, true),
  }[bitsPerSample];
  ascii(0, "RIFF");
  view.setUint32(4, 36 + size, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, fmtChunkSize, true);
  view.setUint16(20, bitsPerSample === 32 ? float : pcm, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, bitsPerSample, true);
  ascii(36, "data");
  view.setUint32(40, size, true);
  for (let i = 0; i < frames; i++) {
    for (let channel = 0; channel < channels; channel++)
      set(44 + i * bytesPerFrame + (channel * bitsPerSample) / 8, sample(i / sampleRate, channel));
  }
  return new Uint8Array(view.buffer);
};

const silence = (seconds) => wavBytes({ seconds, sample: () => 0 });

/** A WAV file, audio/wav, of the seconds given, each sample from -1 to 1 by
 * `sample(time, channel)`: 8 kHz, 8-bit, mono unless `sampleRate`, `bitsPerSample`, 8, 16, 24, or
 * 32 for a float, and `channels` say otherwise. */
export const sound = (options) => new Blob([wavBytes(options)], { type: "audio/wav" });

/** A quarter second of silence, audio/wav: a RIFF header over 2,000 unsigned 8-bit samples at
 * their midpoint, 128. */
export const wav = () => new Blob([silence(0.25)], { type: "audio/wav" });

/** Silence of the length given, in seconds, as a WAV file's bytes in base64. */
export const wavBase64 = (seconds) => silence(seconds).toBase64();

/** A 0.2-second MP3 of silence, its bytes in base64. */
export const mp3Base64 =
  "//sYxAADwAABpAAAACAAADSAAAAETEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4wVVVVVVVV" +
  "VVVVVVVV//sYxD2DwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC4w" +
  "VVVVVVVVVVVVVVVV//sYxHsDwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVV//sYxLiDwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sYxMIDwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sYxMIDwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV" +
  "VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV";

const pulse =
  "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" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//M4xAAAAANIAAAAAExBTU" +
  "U0LjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAA//M4xAAAAANIAAAAAExBTUU0LjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//M4xAAAAANIAAAA" +
  "AExBTUU0LjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//M4xAAAAANIAUAAAExBTUU0LjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/** An MP3 file, audio/mpeg, of `times` pulses, 1.008 s each: a 440 Hz tone at half strength for the
 * first half, then silence. Each pulse is 28 frames of 108 bytes that lean on none before them. */
export const pulses = (times) =>
  new Blob(
    Array.from({ length: times }, () => bytes(pulse)),
    { type: "audio/mpeg" },
  );
