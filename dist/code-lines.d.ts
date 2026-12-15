import type { ReactiveController, ReactiveControllerHost } from "lit";
/** The root's attribute the controller mirrors, the foundation's preference for long lines. */
export declare const CODE_LINES_ATTRIBUTE = "data-code-lines";
/**
 * Mirrors the root's `data-code-lines` onto its host from the host's connection to its
 * disconnection, the attribute removed from the host while the root has none.
 */
export declare class CodeLines implements ReactiveController {
    #private;
    constructor(host: ReactiveControllerHost & HTMLElement);
    hostConnected(): void;
    hostDisconnected(): void;
}
