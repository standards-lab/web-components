// The rows' measure: a component's rows from edge to edge, each ended by its line alone, and their
// content lined up with the component's own lines at each inset.

import assert from "node:assert/strict";

import type { Page } from "@standards-lab/web-tooling/browser.js";

interface Row {
  box: number[];
  border: string[];
  icon: number;
}

/**
 * Asserts that the rows `rows` finds in `tag`'s shadow root fill it with no frame and no gap, and
 * that they and the text of each of `lines` start at `--row-inset`, unset and set; `a >>> b`
 * reaches into each a's root.
 */
export async function assertRows(
  page: Page,
  tag: string,
  rows: string,
  lines: Record<string, string>,
): Promise<void> {
  for (const inset of ["", "0px", "40px"]) {
    const shown: {
      host: number[];
      rows: Row[];
      starts: Record<string, number>;
      wanted: number;
    } = await page.evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(tag)});
      element.style.setProperty("--row-inset", ${JSON.stringify(inset)});
      const find = (selector) =>
        selector.split(" >>> ").reduce(
          (found, step) => found.flatMap((host) => [...host.shadowRoot.querySelectorAll(step)]),
          [element],
        );
      const box = (node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        return [left, right, top, bottom];
      };
      const start = (node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().left;
      };
      const probe = document.querySelector("main").appendChild(document.createElement("div"));
      probe.style.inlineSize = ${JSON.stringify(inset || "var(--space-xs)")};
      const wanted = probe.getBoundingClientRect().width;
      probe.remove();
      return {
        host: box(element),
        rows: find(${JSON.stringify(rows)}).map((row) => {
          const style = getComputedStyle(row);
          return {
            box: box(row),
            border: [style.borderBlockStartWidth, style.borderInlineStartWidth,
              style.borderBlockEndWidth, getComputedStyle(row.querySelector("button")).borderTopWidth],
            icon: box(row.querySelector(".row-icon"))[0],
          };
        }),
        starts: Object.fromEntries(Object.entries(${JSON.stringify(lines)})
          .map(([name, selector]) => [name, start(find(selector)[0])])),
        wanted,
      };
    })()`);
    const where = `${tag}, --row-inset ${inset || "unset"}`;
    const { host, starts, wanted } = shown;
    const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
    assert.ok(shown.rows.length > 1, `${where}: ${shown.rows.length} rows`);
    for (const [index, { box, border, icon }] of shown.rows.entries()) {
      assert.ok(near(box[0], host[0]) && near(box[1], host[1]), `${where}: a row short of an edge`);
      assert.deepEqual(border, ["0px", "0px", "1px", "0px"], `${where}: the line alone`);
      assert.ok(near(icon, host[0] + wanted), `${where}: an icon at ${icon}, not ${wanted}`);
      if (index > 0) assert.ok(near(box[2], shown.rows[index - 1].box[3]), `${where}: a gap`);
    }
    for (const [name, start] of Object.entries(starts)) {
      assert.ok(near(start, host[0] + wanted), `${where}: the ${name} at ${start}`);
    }
  }
}
