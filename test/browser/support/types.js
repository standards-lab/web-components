// The type guards: values that hold to the declarations dist/ ships, so a declaration that
// narrows what a consumer may write fails the check's browser type-check.

/** @import { LogEvent } from "../../../dist/event-log.js" */
/** @import { CompactionItem, FunctionCallOutputItem } from "../../../dist/chat-thread.js" */
/** @import { MessageItem } from "../../../dist/chat-thread.js" */

/** @import { SettingRow } from "../../../dist/settings.js" */

/** An event without a time, as CloudEvents allows: a required `time` fails here.
 * @type {LogEvent} */
export const untimed = { id: "1", type: "run.started", source: "/runs/1" };

/** An event whose time is null, as a JSON field written empty is: a non-null `time` fails here.
 * @type {LogEvent} */
export const nullTime = { id: "2", type: "run.started", source: "/runs/2", time: null };

/** An output with a clip by its data, a clip by its URL alone, and an artifact: a required `data`
 * or `audio_url` fails here.
 * @type {FunctionCallOutputItem} */
export const saved = {
  type: "function_call_output",
  call_id: "call_1",
  output: [
    { type: "go-ai:input_audio", format: "wav", data: "UklGRg==" },
    { type: "go-ai:input_audio", format: "wav", audio_url: "/media/clip.wav" },
  ],
  artifacts: [{ name: "report.md", version: 2, href: "/artifacts/report.md" }],
};

/** A compaction with no summary and no estimates: any other required field fails here.
 * @type {CompactionItem} */
export const summarized = { type: "compaction" };

/** A message with no labels: a required `labels` fails here.
 * @type {MessageItem} */
export const unlabelled = { type: "message", role: "user", content: [] };

/** A message whose labels are read-only: a mutable `labels` fails here.
 * @type {MessageItem} */
export const labelled = { ...unlabelled, labels: Object.freeze(["/artifact-page"]) };

/** A row whose options are read-only and have no label: a mutable `options`, or a required `label`
 * on an option, fails here.
 * @type {SettingRow} */
export const row = {
  name: "layout",
  label: "Layout",
  options: Object.freeze([{ value: "standard" }]),
  value: "standard",
};
