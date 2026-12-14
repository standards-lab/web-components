// A media type's text, for a component's template, with a break offered after each of its
// separators, so a line too narrow for it breaks it between its segments, never inside one.
// See docs/internals.md

import { html, type TemplateResult } from "lit";

/** A media type's text, with a `wbr` after each slash, dot, plus, and hyphen. */
export function mediaType(type: string): (string | TemplateResult)[] {
  const parts = type.split(/(?<=[/.+-])/);
  return parts.map((part, i) => (i === 0 ? part : html`<wbr aria-hidden="true" />${part}`));
}
