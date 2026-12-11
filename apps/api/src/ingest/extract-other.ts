import mammoth from "mammoth";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import type { PageText } from "./chunk.js";
import { UserFacingError } from "./errors.js";

export async function extractDocx(buf: Buffer): Promise<PageText[]> {
  let html: string;
  try {
    html = (await mammoth.convertToHtml({ buffer: buf })).value;
  } catch {
    throw new UserFacingError("This Word file couldn't be opened. It may be damaged or not a .docx file.");
  }
  // Embedded images are base64 blobs, not text.
  html = html.replace(/<img\b[^>]*>/gi, "");
  // Paragraphs inside table cells would break the Markdown table across lines.
  html = html.replace(/<table>[\s\S]*?<\/table>/g, (t) =>
    t.replace(/<\/p>\s*<p>/g, " ").replace(/<\/?p>/g, "").replace(/<br\s*\/?>/g, " ")
  );
  // Word tables usually have no marked header row; treat the first row as the header
  // so they convert to Markdown tables instead of being flattened.
  html = html.replace(/<table>(\s*)<tr>([\s\S]*?)<\/tr>/g, (_m, ws: string, row: string) =>
    `<table>${ws}<tr>${row.replace(/<td(\s|>)/g, "<th$1").replace(/<\/td>/g, "</th>")}</tr>`
  );
  const td = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
  td.use(gfm);
  td.remove(["script", "style"]);
  return [{ page: null, markdown: td.turndown(html), extraction: "text" }];
}

export function extractText(buf: Buffer): PageText[] {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return [{ page: null, markdown: text, extraction: "text" }];
  } catch {
    throw new UserFacingError("This text file isn't UTF-8. Save it as UTF-8 and upload it again.");
  }
}
