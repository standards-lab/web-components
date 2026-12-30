// The icon of a file by its content type, web-icons' svg as text: a picture's, a sound's, a
// video's, a table's, or a plain file's for every other type and for none.
// See docs/components.md

import file from "@standards-lab/web-icons/octicon/file-16";
import image from "@standards-lab/web-icons/octicon/image-16";
import table from "@standards-lab/web-icons/octicon/table-16";
import sound from "@standards-lab/web-icons/octicon/unmute-16";
import video from "@standards-lab/web-icons/octicon/video-16";

const TABLES =
  /^(text\/(csv|tab-separated-values)|application\/(csv|vnd\.ms-excel(\..+)?|vnd\.openxmlformats-officedocument\.spreadsheetml\..+|vnd\.oasis\.opendocument\.spreadsheet(-template)?))$/;

/** The svg of the icon for a content type, its parameters and case aside. */
export function contentIcon(contentType: string | null | undefined): string {
  const type = (contentType ?? "").split(";", 1)[0].trim().toLowerCase();
  if (type.startsWith("image/")) return image;
  if (type.startsWith("audio/")) return sound;
  if (type.startsWith("video/")) return video;
  return TABLES.test(type) ? table : file;
}
