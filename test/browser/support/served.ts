// What the components serve to a browser: the repository root, whose examples/ and test/fixtures/
// pages load the built dist/, the packages the pages' import maps name under /deps/, and the media
// fixtures under /media/.
// See docs/testing.md

import { openAsBlob, readdirSync } from "node:fs";
import { join } from "node:path";

import type { Handler, ServeOptions } from "@standards-lab/web-tooling/server.js";

import { png, wavBase64 } from "../../fixtures/media.js";

/** The repository root, the served tree. */
export const root = join(import.meta.dirname, "../../..");

/** The packages served under /deps/: lit, marked, the foundation, and the icons. */
export const deps = ["lit", "marked", "@standards-lab/web-foundation", "@standards-lab/web-icons"];

const sound = (name: string) => () =>
  openAsBlob(join(root, "test/fixtures/sounds", name), { type: `audio/${name.split(".")[1]}` });

const media: Record<string, () => Blob | Promise<Blob>> = {
  "/media/chart.png": png,
  "/media/clip.wav": () => new Blob([Buffer.from(wavBase64(12), "base64")], { type: "audio/wav" }),
  ...Object.fromEntries(
    readdirSync(join(root, "test/fixtures/sounds")).map((name) => [
      `/media/sounds/${name}`,
      sound(name),
    ]),
  ),
};

const handler: Handler = async (request, response) => {
  const blob = await media[request.url!.split("?")[0]]?.();
  if (!blob) return false;
  response
    .writeHead(200, { "content-type": blob.type, "cache-control": "no-store" })
    .end(Buffer.from(await blob.arrayBuffer()));
  return true;
};

/**
 * The serve options for the repository: the root, its deps, and the media a page gives by URL,
 * /media/chart.png, 160 x 90, /media/clip.wav, 12 s, and test/fixtures/sounds/ under
 * /media/sounds/.
 */
export const served: ServeOptions = { root, deps, handler };
