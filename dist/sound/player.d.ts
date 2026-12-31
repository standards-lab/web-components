import { type ReactiveController, type ReactiveControllerHost } from "lit";
import { type SoundLook } from "./choice.ts";
/** What a viewer's `look-change` says: the look a person chose. */
export interface LookChangeDetail {
    look: SoundLook;
}
type Host = ReactiveControllerHost & HTMLElement & {
    readonly renderRoot: ParentNode;
    look: string;
};
/** Shows the sound its host renders, from the update that renders it until another, or none. */
export declare class SoundPlayer implements ReactiveController {
    #private;
    /** `fail` is called when the browser can't play the sound. */
    constructor(host: Host, fail: () => void);
    /** Goes to the next look, as V does, while a sound that has looks shows. */
    next(): void;
    hostUpdate(): void;
    hostUpdated(): void;
    hostDisconnected(): void;
    /** The player of a Blob that plays from the URL. */
    render(blob: Blob, url: string): import("lit").TemplateResult<1>;
}
export {};
