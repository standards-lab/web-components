// The restyle case: one edit to the elements sheet repaints the buttons in both components' shadow
// roots, the control's background and the row's text color, which the row sheet leaves to it.

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import { directories } from "../../../examples/documents.js";
import { settle, version } from "./probe.js";

/** @import { EntryItem } from "../../../dist/entry.js" */

const edited = "rgb(1, 2, 3)";

function edit() {
  const layer = Array.from(elements.cssRules).find(
    (rule) => rule instanceof CSSLayerBlockRule && rule.name === "foundation.elements",
  );
  if (!(layer instanceof CSSLayerBlockRule)) throw new Error("no foundation.elements block");
  const rule = `:where(button) { background-color: ${edited}; color: ${edited}; }`;
  layer.insertRule(rule, layer.cssRules.length);
}

/** @param {string} background */
function computed(background) {
  const swatch = document.createElement("div");
  swatch.style.setProperty("background", background);
  document.body.append(swatch);
  const value = getComputedStyle(swatch).backgroundColor;
  swatch.remove();
  return value;
}

/** @param {HTMLButtonElement[]} buttons */
const paints = ([control, row]) => {
  for (const animation of control.getAnimations()) animation.finish();
  return [getComputedStyle(control).backgroundColor, getComputedStyle(row).color];
};

/** Renders a pagination holding one entry, edits the sheet, and writes the verdict to #verdict. */
export async function run() {
  const pagination = document.createElement(version.pagination);
  const entry = /** @type {HTMLElement & { item: EntryItem }} */ (
    document.createElement(version.entry)
  );
  Object.assign(pagination, { page: 2, size: 3, total: 8 });
  entry.item = directories.items[0];
  pagination.append(entry);
  document.querySelector("main")?.append(pagination);
  await version.load();
  await settle();

  const buttons = [
    pagination.shadowRoot?.querySelector('[aria-label="Next page"]'),
    entry.shadowRoot?.querySelector("button"),
  ];
  if (!buttons.every((button) => button instanceof HTMLButtonElement)) {
    throw new Error("a button didn't render in a shadow root");
  }
  const expected = [computed("var(--bg-2)"), computed("var(--fg)")];
  const before = paints(buttons);
  edit();
  const after = paints(buttons);

  const tokensLoaded = expected.every((value) => value.startsWith("rgb("));
  const ok =
    tokensLoaded &&
    before.every((value, i) => value === expected[i]) &&
    after.every((value) => value === edited);
  const line = `pagination ${before[0]} -> ${after[0]}, entry ${before[1]} -> ${after[1]}`;
  const verdict = document.getElementById("verdict");
  if (verdict) verdict.textContent = `${ok ? "ok" : "FAIL"}: ${line}`;
}
