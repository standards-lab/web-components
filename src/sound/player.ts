// The player the artifact viewer shows a sound in: a picture of it over a strip of Play, a slider
// whose track has the recording's shape, the time, Mute, and the choice of the picture's look, for
// which V steps to the next. An audio element plays the sound, and the picture follows its place.
// The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

import { html, nothing, type ReactiveController, type ReactiveControllerHost } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";

import { emit, required } from "@standards-lab/web-foundation/dom.js";
import { settings } from "@standards-lab/web-foundation/keys.js";
import { matches } from "@standards-lab/web-foundation/keys-grammar.js";
import waves from "@standards-lab/web-icons/octicon/broadcast-16";
import bars from "@standards-lab/web-icons/octicon/graph-bar-horizontal-16";
import spectrogram from "@standards-lab/web-icons/octicon/graph-stacked-area-16";
import silent from "@standards-lab/web-icons/octicon/mute-16";
import pause from "@standards-lab/web-icons/octicon/pause-16";
import play from "@standards-lab/web-icons/octicon/play-16";
import line from "@standards-lab/web-icons/octicon/pulse-16";
import ring from "@standards-lab/web-icons/octicon/sun-16";
import sound from "@standards-lab/web-icons/octicon/unmute-16";
import { lookOf, LOOKS, type SoundLook } from "./choice.ts";
import { type Inks, type Known, type Look, looks, still, track } from "./looks.ts";
import { Near } from "./near.ts";
import { Bytes } from "./pieces.ts";
import { readShape, Shape } from "./shape.ts";

const LEARNING = 100;
const EDGE = 0.35;
const READ_AHEAD = 4;

const DAMAGED = "The recording is damaged here.";
const SKIPS = `${DAMAGED} Play goes on after it.`;
const STOPS = `${DAMAGED} Move the slider to go on from another place.`;

const NAMES: Record<SoundLook, { name: string; glyph: string }> = {
  wave: { name: "Wave", glyph: waves },
  bars: { name: "Bars", glyph: bars },
  line: { name: "Line", glyph: line },
  ring: { name: "Ring", glyph: ring },
  spectrogram: { name: "Spectrogram", glyph: spectrogram },
};

const V = { key: "v", control: false, alt: false, meta: false, shift: false };

/** What a viewer's `look-change` says: the look a person chose. */
export interface LookChangeDetail {
  look: SoundLook;
}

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
  from: number | null = null,
): void {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width || !height) return;
  const context = canvas.getContext("2d")!;
  const [across, down] = [width, height].map((side) => Math.round(side * devicePixelRatio));
  const resized = canvas.width !== across || canvas.height !== down;
  if (resized) {
    canvas.width = across;
    canvas.height = down;
  }
  const scale = across / width;
  context.setTransform(scale, 0, 0, down / height, 0, 0);
  const crossed =
    from === null || resized ? null : look.crossed?.({ width, height }, from, place, known.length);
  const left = crossed ? Math.floor(crossed.left * scale) / scale : 0;
  const right = crossed ? Math.ceil(crossed.right * scale) / scale : width;
  context.save();
  context.beginPath();
  context.rect(left, 0, right - left, height);
  context.clip();
  context.clearRect(left, 0, right - left, height);
  look.draw(context, { width, height }, place, known, inks);
  context.restore();
}

interface Drawn {
  look: Look;
  place: number;
  length: number;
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
  #near: Near;
  #look: SoundLook;
  #shapeless: () => void;
  #drawn: Drawn | null = null;
  #inks: Inks | null = null;
  #inView = false;
  #stale = true;
  #frame = 0;
  #learning = 0;
  #seconds = 0;
  #loaded = false;
  #halted = false;
  #ended = new AbortController();

  constructor(root: HTMLElement, blob: Blob, look: SoundLook, shapeless: () => void) {
    this.#look = look;
    this.#shapeless = shapeless;
    this.#audio = required(root, "audio");
    this.#slider = required(root, "input");
    this.#picture = required(root, ".picture");
    this.#track = required(root, ".track");
    this.#time = required(root, ".time");
    this.#place = required(root, ".place");
    this.#length = required(root, ".length");
    const { signal } = this.#ended;
    const file = new Bytes(blob, signal);
    this.#near = new Near(file, this.#shape.stretches, this.#redraw);
    for (const type of ["durationchange", "timeupdate", "seeking", "play", "ended", "emptied"])
      this.#audio.addEventListener(type, this.#follow, { signal });
    this.#audio.addEventListener("loadedmetadata", () => (this.#loaded = true), { signal });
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

  set look(look: SoundLook) {
    if (look === this.#look) return;
    this.#look = look;
    this.#redraw();
  }

  /** Stops where the sound broke off and gives the words for it, or null if it never loaded. */
  halt(): string | null {
    if (!this.#loaded) return null;
    this.#halted = true;
    this.#audio.pause();
    return this.#past === null ? STOPS : SKIPS;
  }

  /** Plays from the place, or, where the sound broke off, from past the damage if it is known. */
  play(): void {
    if (this.#halted) this.#goTo(this.#past ?? this.#audio.currentTime);
    void this.#audio.play().catch(() => undefined);
  }

  get #past(): number | null {
    return this.#shape.past(this.#audio.currentTime, READ_AHEAD);
  }

  #goTo(place: number): void {
    if (this.#halted) this.#audio.load();
    this.#halted = false;
    this.#audio.currentTime = place;
  }

  end(): void {
    this.#ended.abort();
    if (this.#audio.isConnected) return;
    this.#audio.removeAttribute("src");
    this.#audio.load();
  }

  get #duration(): number {
    const { duration } = this.#audio;
    if (!Number.isNaN(duration)) this.#seconds = Number.isFinite(duration) ? duration : 0;
    return this.#seconds || (this.#shape.whole ? this.#shape.seconds : 0);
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
    this.#goTo(this.#slider.valueAsNumber);
    this.#follow();
  };

  #learn = (): void => {
    if (!this.#shape.known) {
      if (this.#shape.whole) this.#shapeless();
      return;
    }
    this.#learning ||= setTimeout(() => {
      this.#learning = 0;
      this.#drawn = null;
      this.#follow();
    }, LEARNING);
  };

  #recolor = (): void => {
    this.#inks = null;
    this.#drawn = null;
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
    if (this.#frame || this.#ended.signal.aborted || document.hidden || !this.#inView) return;
    if (this.#stale || this.#running) this.#frame = requestAnimationFrame(this.#show);
  };

  #show = (): void => {
    this.#frame = 0;
    if (document.hidden || !this.#inView) return;
    this.#stale = false;
    this.#inks ??= this.#readInks();
    if (this.#running) this.#tell();
    const { currentTime } = this.#audio;
    const known = { shape: this.#shape, length: this.#duration, near: this.#near };
    this.#paint(currentTime, known, this.#inks);
    draw(this.#track, track, currentTime, known, this.#inks);
    this.#ask();
  };

  #paint(place: number, known: Known, inks: Inks): void {
    const chosen = looks[this.#look];
    const look = this.#still.matches && this.#look !== "spectrogram" ? still : chosen;
    if (look.near && known.shape.knows(place) && !this.#near.ready(place)) return;
    const { length } = known;
    const same = this.#drawn?.look === look && this.#drawn.length === length;
    draw(this.#picture, look, place, known, inks, same ? this.#drawn!.place : null);
    this.#drawn = { look, place, length };
  }

  #readInks(): Inks {
    const { fill, stroke, color } = getComputedStyle(this.#picture);
    return { heard: fill, ahead: stroke, line: color, edge: this.#forced.matches ? 1 : EDGE };
  }
}

type Host = ReactiveControllerHost &
  HTMLElement & { readonly renderRoot: ParentNode; look: string };

/** Shows the sound its host renders, from the update that renders it until another, or none. */
export class SoundPlayer implements ReactiveController {
  #host: Host;
  #fail: () => void;
  #showing: Showing | null = null;
  #shown = "";
  #given: { blob: Blob; url: string } | null = null;
  #playing = false;
  #muted = false;
  #shapeless = false;
  #words = "";

  /** `fail` is called when the browser can't play the sound. */
  constructor(host: Host, fail: () => void) {
    this.#host = host;
    this.#fail = fail;
    host.addController(this);
    host.addEventListener("keydown", this.#key);
  }

  /** Goes to the next look, as V does, while a sound that has looks shows. */
  next(): void {
    if (this.#offers) this.#choose(LOOKS[(LOOKS.indexOf(this.#look) + 1) % LOOKS.length]);
  }

  hostUpdate(): void {
    this.#given = null;
  }

  hostUpdated(): void {
    const url = this.#given?.url ?? "";
    if (url === this.#shown) {
      if (this.#showing) this.#showing.look = this.#look;
      return;
    }
    this.#end();
    if (!this.#given) return;
    this.#shown = url;
    const root: HTMLElement = required(this.#host.renderRoot, ".sound");
    this.#showing = new Showing(root, this.#given.blob, this.#look, this.#lose);
  }

  hostDisconnected(): void {
    this.#end();
  }

  #end(): void {
    this.#showing?.end();
    this.#showing = null;
    this.#shown = "";
  }

  get #look(): SoundLook {
    return lookOf(this.#host.look);
  }

  get #offers(): boolean {
    return this.#showing !== null && !this.#shapeless;
  }

  #lose = (): void => {
    this.#shapeless = true;
    this.#host.requestUpdate();
  };

  #choose(look: SoundLook): void {
    if (look === this.#look) return;
    this.#host.look = look;
    emit<LookChangeDetail>(this.#host, "look-change", { look });
  }

  #key = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing) return;
    if (!this.#offers || !matches(V, event) || !settings().enabled) return;
    event.preventDefault();
    if (!event.repeat) this.next();
  };

  #menuToggles = ({ currentTarget, newState }: ToggleEvent): void => {
    if (newState !== "closed" || !(currentTarget as Element).matches(":focus-within")) return;
    required<HTMLElement>(this.#host.renderRoot, ".look").focus({ preventScroll: true });
  };

  #menuKey = (event: KeyboardEvent): void => {
    const menu = event.currentTarget as HTMLElement;
    const items = [...menu.querySelectorAll("button")];
    const at = items.indexOf(event.target as HTMLButtonElement);
    const to = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: (at + items.length - 1) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (event.key === "Tab") menu.hidePopover();
    if (to === undefined) return;
    event.preventDefault();
    items[to].focus();
  };

  #say(words: string): void {
    if (words === this.#words) return;
    this.#words = words;
    this.#host.requestUpdate();
  }

  #break = (event: Event): void => {
    const words = this.#showing?.halt();
    if (!words) {
      this.#fail();
      return;
    }
    this.#say(words);
    this.#heed(event);
  };

  #play = (): void => {
    this.#say("");
    this.#showing?.play();
  };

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

  #choice() {
    const { name, glyph } = NAMES[this.#look];
    const item = (look: SoundLook) =>
      html`<button
        type="button"
        role="menuitemradio"
        aria-checked=${look === this.#look}
        tabindex="-1"
        ?autofocus=${look === this.#look}
        @click=${() => {
          required<HTMLElement>(this.#host.renderRoot, ".looks").hidePopover();
          this.#choose(look);
        }}
      >
        ${unsafeHTML(NAMES[look].glyph)}${NAMES[look].name}
      </button>`;
    return html`<button
        type="button"
        class="glyph-button look"
        aria-label="Look: ${name}"
        aria-haspopup="menu"
        popovertarget="looks"
        interestfor="look-hint"
        aria-description=""
      >
        ${unsafeHTML(glyph)}
      </button>
      <div id="look-hint" class="glyph-hint" popover="hint" aria-hidden="true">Look: ${name}</div>
      <div id="looks" class="looks" role="menu" aria-label="Look" popover @beforetoggle=${this.#menuToggles} @keydown=${this.#menuKey}>
        ${LOOKS.map(item)}
      </div>`;
  }

  /** The player of a Blob that plays from the URL. */
  render(blob: Blob, url: string) {
    this.#given = { blob, url };
    if (url !== this.#shown) {
      this.#shapeless = false;
      this.#words = "";
    }
    return html`<div class="sound">
      <audio
        preload="metadata"
        src=${url}
        .muted=${this.#muted}
        @play=${this.#heed}
        @pause=${this.#heed}
        @emptied=${this.#heed}
        @volumechange=${this.#heed}
        @error=${this.#break}
      ></audio>
      <canvas class="picture" aria-hidden="true"></canvas>
      <div class="strip ${this.#muted ? "muted" : ""}">
        <p class="words" role="status">${this.#words}</p>
        ${
          this.#playing
            ? this.#button("play", "Pause", pause, (audio) => audio.pause())
            : this.#button("play", "Play", play, this.#play)
        }
        <div class="slider">
          <canvas class="track" aria-hidden="true"></canvas>
          <input type="range" min="0" max="0" step="any" aria-label="Place in the recording" @input=${() => this.#say("")} />
        </div>
        <span class="time text-numeric"><span class="place"></span><span class="length"></span></span>
        ${
          this.#muted
            ? this.#button("mute", "Unmute", silent, (audio) => (audio.muted = false))
            : this.#button("mute", "Mute", sound, (audio) => (audio.muted = true))
        }
        ${this.#shapeless ? nothing : this.#choice()}
      </div>
    </div>`;
  }
}
