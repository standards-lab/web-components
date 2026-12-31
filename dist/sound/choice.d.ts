/** The looks' names, in the order the choice lists them. */
export declare const LOOKS: readonly ["wave", "bars", "line", "ring", "spectrogram"];
/** A look of a sound, by its name. */
export type SoundLook = (typeof LOOKS)[number];
/** The look a name gives: the wave for one that isn't a look's. */
export declare const lookOf: (name: unknown) => SoundLook;
