// The player the artifact viewer shows a sound in: a picture of it over a strip of Play, a slider
// whose track has the recording's shape, the time, and Mute. An audio element plays the sound, and
// the picture follows its place. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

import { html, type ReactiveController, type ReactiveControllerHost } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";

import { required } from "@standards-lab/web-foundation/dom.js";
import silent from "@standards-lab/web-icons/octicon/mute-16";
import pause from "@standards-lab/web-icons/octicon/pause-16";
import play from "@standards-lab/web-icons/octicon/play-16";
import sound from "@standards-lab/web-icons/octicon/unmute-16";
import { type Inks, type Known, type Look, track, wave, whole } from "./looks.ts";
import { readShape, Shape } from "./shape.ts";

const LEARNING = 100;
const EDGE = 0.35;

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  const two = (value: number) => String(value).padStart(2, "0");
  const [hours, minutes] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60];
  const rest = two(whole % 60);
  return hours ? `${hours}:${two(minutes)}:${rest}` : `${minutes}:${rest}`;
}

function draw(
  canvas: HTMLCanvasElement,
  look: Look,
  place: number,
  known: Known,
  inks: Inks,
): void {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width || !height) return;
  const context = canvas.getContext("2d")!;
  const [across, down] = [width, height].map((side) => Math.round(side * devicePixelRatio));
  if (canvas.width !== across || canvas.height !== down) {
    canvas.width = across;
    canvas.height = down;
  }
  context.setTransform(across / width, 0, 0, down / height, 0, 0);
  context.clearRect(0, 0, width, height);
  look(context, { width, height }, place, known, inks);
}

class Showing {
  #audio: HTMLAudioElement;
  #slider: HTMLInputElement;
  #picture: HTMLCanvasElement;
  #track: HTMLCanvasElement;
  #time: HTMLElement;
  #place: HTMLElement;
  #length: HTMLElement;
  #still = matchMedia("(prefers-reduced-motion: reduce)");
  #forced = matchMedia("(forced-colors: active)");
  #shape = new Shape();
  #inks: Inks | null = null;
  #inView = false;
  #stale = true;
  #frame = 0;
  #learning = 0;
  #ended = new AbortController();

  constructor(root: HTMLElement, blob: Blob) {
    this.#audio = required(root, "audio");
    this.#slider = required(root, "input");
    this.#picture = required(root, ".picture");
    this.#track = required(root, ".track");
    this.#time = required(root, ".time");
    this.#place = required(root, ".place");
    this.#length = required(root, ".length");
    const { signal } = this.#ended;
    for (const type of ["durationchange", "timeupdate", "seeking", "play", "ended", "emptied"])
      this.#audio.addEventListener(type, this.#follow, { signal });
    this.#slider.addEventListener("input", this.#seek, { signal });
    this.#picture.addEventListener("transitionend", this.#recolor, { signal });
    this.#still.addEventListener("change", this.#redraw, { signal });
    this.#forced.addEventListener("change", this.#recolor, { signal });
    document.addEventListener("visibilitychange", this.#ask, { signal });
    const sized = new ResizeObserver(this.#recolor);
    sized.observe(this.#picture);
    sized.observe(this.#track);
    const seen = new IntersectionObserver((entries) => {
      this.#inView = entries.at(-1)!.isIntersecting;
      this.#ask();
    });
    seen.observe(root);
    signal.addEventListener("abort", () => {
      sized.disconnect();
      seen.disconnect();
      cancelAnimationFrame(this.#frame);
      clearTimeout(this.#learning);
    });
    this.#follow();
    void readShape(blob, this.#shape, signal, this.#learn);
  }

  end(): void {
    this.#ended.abort();
    if (this.#audio.isConnected) return;
    this.#audio.removeAttribute("src");
    this.#audio.load();
  }

  get #duration(): number {
    const { duration } = this.#audio;
    if (Number.isFinite(duration)) return duration;
    return this.#shape.whole ? this.#shape.seconds : 0;
  }

  #tell(): void {
    const { currentTime } = this.#audio;
    const length = this.#duration;
    this.#slider.max = String(length);
    this.#slider.value = String(currentTime);
    const place = clock(currentTime);
    const told = length ? `${place} of ${clock(length)}` : place;
    if (this.#slider.ariaValueText === told) return;
    this.#slider.ariaValueText = told;
    this.#place.textContent = place;
    this.#length.textContent = length ? ` / ${clock(length)}` : "";
    const digits = Math.max(place.length, clock(length).length, "00:00".length);
    this.#time.style.setProperty("--digits", String(digits));
  }

  #follow = (): void => {
    this.#tell();
    this.#redraw();
  };

  #seek = (): void => {
    this.#audio.currentTime = this.#slider.valueAsNumber;
    this.#follow();
  };

  #learn = (): void => {
    if (!this.#shape.known) return;
    this.#learning ||= setTimeout(() => {
      this.#learning = 0;
      this.#follow();
    }, LEARNING);
  };

  #recolor = (): void => {
    this.#inks = null;
    this.#redraw();
  };

  #redraw = (): void => {
    this.#stale = true;
    this.#ask();
  };

  get #running(): boolean {
    return !this.#audio.paused;
  }

  #ask = (): void => {
    if (this.#frame || document.hidden || !this.#inView) return;
    if (this.#stale || this.#running) this.#frame = requestAnimationFrame(this.#show);
  };

  #show = (): void => {
    this.#frame = 0;
    if (document.hidden || !this.#inView) return;
    this.#stale = false;
    this.#inks ??= this.#readInks();
    if (this.#running) this.#tell();
    const { currentTime } = this.#audio;
    const known = { shape: this.#shape, length: this.#duration };
    draw(this.#picture, this.#still.matches ? whole : wave, currentTime, known, this.#inks);
    draw(this.#track, track, currentTime, known, this.#inks);
    this.#ask();
  };

  #readInks(): Inks {
    const { fill, stroke, color } = getComputedStyle(this.#picture);
    return { heard: fill, ahead: stroke, line: color, edge: this.#forced.matches ? 1 : EDGE };
  }
}

/** Shows the sound its host renders, from the update that renders it until another, or none. */
export class SoundPlayer implements ReactiveController {
  #host: ReactiveControllerHost & { readonly renderRoot: ParentNode };
  #fail: () => void;
  #showing: Showing | null = null;
  #shown = "";
  #given: { blob: Blob; url: string } | null = null;
  #playing = false;
  #muted = false;

  /** `fail` is called when the browser can't play the sound. */
  constructor(
    host: ReactiveControllerHost & { readonly renderRoot: ParentNode },
    fail: () => void,
  ) {
    this.#host = host;
    this.#fail = fail;
    host.addController(this);
  }

  hostUpdate(): void {
    this.#given = null;
  }

  hostUpdated(): void {
    const url = this.#given?.url ?? "";
    if (url === this.#shown) return;
    this.#end();
    if (!this.#given) return;
    this.#shown = url;
    this.#showing = new Showing(required(this.#host.renderRoot, ".sound"), this.#given.blob);
  }

  hostDisconnected(): void {
    this.#end();
  }

  #end(): void {
    this.#showing?.end();
    this.#showing = null;
    this.#shown = "";
  }

  #heed = ({ currentTarget }: Event): void => {
    const audio = currentTarget as HTMLAudioElement;
    this.#playing = !audio.paused;
    this.#muted = audio.muted;
    this.#host.requestUpdate();
  };

  #button(name: string, label: string, glyph: string, press: (audio: HTMLAudioElement) => void) {
    const pressed = () => press(required(this.#host.renderRoot, ".sound audio"));
    return html`<button
        type="button"
        class="glyph-button ${name}"
        aria-label=${label}
        interestfor="${name}-hint"
        aria-description=""
        @click=${pressed}
      >
        ${unsafeHTML(glyph)}
      </button>
      <div id="${name}-hint" class="glyph-hint" popover="hint" aria-hidden="true">${label}</div>`;
  }

  /** The player of a Blob that plays from the URL. */
  render(blob: Blob, url: string) {
    this.#given = { blob, url };
    return html`<div class="sound">
      <audio
        preload="metadata"
        src=${url}
        @play=${this.#heed}
        @pause=${this.#heed}
        @emptied=${this.#heed}
        @volumechange=${this.#heed}
        @error=${this.#fail}
      ></audio>
      <canvas class="picture" aria-hidden="true"></canvas>
      <div class="strip ${this.#muted ? "muted" : ""}">
        ${
          this.#playing
            ? this.#button("play", "Pause", pause, (audio) => audio.pause())
            : this.#button(
                "play",
                "Play",
                play,
                (audio) => void audio.play().catch(() => undefined),
              )
        }
        <div class="slider">
          <canvas class="track" aria-hidden="true"></canvas>
          <input type="range" min="0" max="0" step="any" aria-label="Place in the recording" />
        </div>
        <span class="time text-numeric"><span class="place"></span><span class="length"></span></span>
        ${
          this.#muted
            ? this.#button("mute", "Unmute", silent, (audio) => (audio.muted = false))
            : this.#button("mute", "Mute", sound, (audio) => (audio.muted = true))
        }
      </div>
    </div>`;
  }
}
