// Long lines in a component's code blocks, following the reader's preference: a Lit controller that
// mirrors the root's `data-code-lines` onto its host while the host is connected and follows each
// change to the root's attribute, made on this page or applied from another tab, so the
// foundation's `.code-lines` in the host's shadow root reads it from `:host`. One observer on the
// root serves every connected host, and it disconnects when the last host does.
// See docs/internals.md

import type { ReactiveController, ReactiveControllerHost } from "lit";

/** The root's attribute the controller mirrors, the foundation's preference for long lines. */
export const CODE_LINES_ATTRIBUTE = "data-code-lines";

const hosts = new Set<HTMLElement>();

function mirror(host: HTMLElement): void {
  const value = document.documentElement.getAttribute(CODE_LINES_ATTRIBUTE);
  if (value === null) host.removeAttribute(CODE_LINES_ATTRIBUTE);
  else host.setAttribute(CODE_LINES_ATTRIBUTE, value);
}

const observer = new MutationObserver(() => {
  for (const host of hosts) mirror(host);
});

/**
 * Mirrors the root's `data-code-lines` onto its host from the host's connection to its
 * disconnection, the attribute removed from the host while the root has none.
 */
export class CodeLines implements ReactiveController {
  #host: ReactiveControllerHost & HTMLElement;

  constructor(host: ReactiveControllerHost & HTMLElement) {
    this.#host = host;
    host.addController(this);
  }

  hostConnected(): void {
    mirror(this.#host);
    if (hosts.size === 0) {
      observer.observe(document.documentElement, { attributeFilter: [CODE_LINES_ATTRIBUTE] });
    }
    hosts.add(this.#host);
  }

  hostDisconnected(): void {
    hosts.delete(this.#host);
    if (hosts.size === 0) observer.disconnect();
  }
}
