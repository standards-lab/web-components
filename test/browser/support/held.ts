// The held-host measure: a component in main as a flex column's child, unheld, held shorter than
// its content, and in a held grid that scrolls, with where its scrolling region and its fixed parts
// fall.

import assert from "node:assert/strict";

import type { Page } from "@standards-lab/web-tooling/browser.js";

/** A box's edges, rounded to the half pixel, `[top, bottom, left, right]`. */
export type Edges = [number, number, number, number];

/**
 * One host's measure: the host's box, the component's, the region's, with its overflow, and each
 * fixed part's.
 */
export interface Placed {
  host: Edges;
  element: Edges;
  region: Edges;
  overflow: string;
  scrollHeight: number;
  clientHeight: number;
  fixed: [string, Edges][];
  items: Edges[];
}

/** The three hosts' measures, and the focus outline's reach in pixels. */
export interface Held {
  natural: number;
  unheld: Placed;
  held: Placed;
  grid: Placed;
  reach: number;
}

/** Measures `tag` in main by its region, fixed parts, and items; `a >>> b` reaches a's root. */
export async function measureHeld(
  page: Page,
  tag: string,
  region: string,
  fixed: string[],
  items: string,
): Promise<Held> {
  return page.evaluate(`(async () => {
    const element = document.querySelector(${JSON.stringify(tag)});
    const main = document.querySelector("main");
    const find = (selector) => {
      const [outer, inner] = selector.split(" >>> ");
      let root = element.shadowRoot;
      if (inner !== undefined) {
        root = root.querySelector(outer).shadowRoot;
        selector = inner;
      }
      return root.querySelector(selector);
    };
    const edges = (node) => {
      const rect = node.getBoundingClientRect();
      return [rect.top, rect.bottom, rect.left, rect.right].map((n) => Math.round(n * 2) / 2);
    };
    const settle = async () => {
      await element.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    };
    const place = async (style) => {
      const host = document.createElement("div");
      host.style.cssText = style;
      main.replaceChildren(host);
      host.append(element);
      await settle();
      const scroller = find(${JSON.stringify(region)});
      return {
        host: edges(host),
        element: edges(element),
        region: edges(scroller),
        overflow: getComputedStyle(scroller).overflowY,
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        fixed: ${JSON.stringify(fixed)}
          .map((selector) => [selector, edges(find(selector))]),
        items: [
          ...element.shadowRoot.querySelectorAll(${JSON.stringify(items)}),
          ...element.querySelectorAll(${JSON.stringify(items)}),
        ].map(edges),
      };
    };
    const unheld = await place("display: flex; flex-direction: column");
    const natural = unheld.element[1] - unheld.element[0];
    const short = Math.round(natural / 2) + "px";
    const held = await place("display: flex; flex-direction: column; block-size: " + short);
    const grid = await place("display: grid; overflow: auto; block-size: " + short);
    const probe = document.createElement("div");
    probe.style.inlineSize = "var(--focus-reach)";
    main.replaceChildren(probe, element);
    const reach = probe.getBoundingClientRect().width;
    probe.remove();
    await settle();
    return { natural, unheld, held, grid, reach };
  })()`);
}

/** Whether `inner` lies inside `outer`, to the half pixel. */
export function inside(inner: Edges, outer: Edges): boolean {
  return (
    inner[0] >= outer[0] - 0.5 &&
    inner[1] <= outer[1] + 0.5 &&
    inner[2] >= outer[2] - 0.5 &&
    inner[3] <= outer[3] + 0.5
  );
}

/**
 * Asserts unheld as tall as its content; held, its region scrolls and the rest stays in view, each
 * item `room` inside the region: a focus reach, or 0 where the items draw their ring inside.
 */
export function assertHeld(measured: Held, name: string, room = measured.reach): void {
  const { natural, unheld, held, grid, reach } = measured;
  assert.ok(reach > 0, `the focus reach resolves to ${reach}px`);
  assert.ok(
    unheld.host[1] - unheld.host[0] === natural && unheld.scrollHeight <= unheld.clientHeight,
    `${name} unheld: as tall as its content, ${natural}px, its region unscrolled`,
  );
  assert.ok(unheld.items.length > 0, `${name}: items to scroll`);
  for (const [where, placed] of [
    ["held", held],
    ["in a held grid", grid],
  ] as const) {
    assert.ok(
      inside(placed.element, placed.host),
      `${name} ${where}: ${placed.element} inside the host ${placed.host}`,
    );
    assert.ok(
      placed.overflow === "auto" && placed.scrollHeight > placed.clientHeight,
      `${name} ${where}: the region scrolls, ${placed.scrollHeight} > ${placed.clientHeight}`,
    );
    for (const [part, box] of placed.fixed) {
      assert.ok(inside(box, placed.host), `${name} ${where}: ${part} ${box} in ${placed.host}`);
    }
    for (const item of placed.items) {
      assert.ok(
        item[2] - placed.region[2] >= room - 0.5 && placed.region[3] - item[3] >= room - 0.5,
        `${name} ${where}: an item ${item} ${room}px inside its region ${placed.region}`,
      );
    }
  }
}
