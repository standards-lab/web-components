// The five looks of a sound, by name, for a viewer that has shown none yet and so hasn't loaded the
// player. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md
/** The looks' names, in the order the choice lists them. */
export const LOOKS = ["wave", "bars", "line", "ring", "spectrogram"];
/** The look a name gives: the wave for one that isn't a look's. */
export const lookOf = (name) => LOOKS.find((look) => look === name) ?? "wave";
