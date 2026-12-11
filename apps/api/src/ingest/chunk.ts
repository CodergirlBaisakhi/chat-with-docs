// Turns extracted pages into chunks that follow the document's structure:
// sections stay together, tables are never cut mid-row, and every chunk knows its pages.

export type Extraction = "text" | "vision" | "vision_unverified";

export interface PageText {
  page: number | null; // null for formats without pages (.docx, .txt)
  markdown: string;
  extraction: Extraction;
}

export interface Chunk {
  index: number;
  content: string;
  heading: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  tokenCount: number;
  extraction: Extraction;
}

const TARGET_TOKENS = 500;
const MAX_TOKENS = 800;
const MIN_SECTION_TOKENS = 150;

/** Rough token count (about 4 characters per token for English). */
export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

type Block =
  | { kind: "heading"; level: number; text: string; page: number | null; extraction: Extraction }
  | { kind: "text" | "table"; text: string; page: number | null; extraction: Extraction };

const SEPARATOR = /^\|\s*:?-{3,}/;
const TRUST: Record<Extraction, number> = { text: 0, vision: 1, vision_unverified: 2 };

function toBlocks(pages: PageText[]): Block[] {
  const blocks: Block[] = [];
  for (const p of pages) {
    const base = { page: p.page, extraction: p.extraction };
    let para: string[] = [];
    let table: string[] = [];

    const flushPara = () => {
      const text = para.join("\n").trim();
      if (text) blocks.push({ kind: "text", text, ...base });
      para = [];
    };
    const flushTable = () => {
      if (!table.length) return;
      // A table continuing from the previous page often has no header row.
      // Borrow the previous table's header so every chunk of it is readable on its own.
      const prev = blocks[blocks.length - 1];
      const hasHeader = table.length > 1 && SEPARATOR.test(table[1] ?? "");
      if (!hasHeader && prev?.kind === "table") {
        const prevLines = prev.text.split("\n");
        if (SEPARATOR.test(prevLines[1] ?? "")) table = [prevLines[0]!, prevLines[1]!, ...table];
      }
      blocks.push({ kind: "table", text: table.join("\n"), ...base });
      table = [];
    };

    for (const raw of p.markdown.replace(/\r\n?/g, "\n").split("\n")) {
      const line = raw.trim();
      if (line.startsWith("|")) {
        flushPara();
        table.push(line);
        continue;
      }
      flushTable();
      const heading = /^(#{1,6})\s+(.+)$/.exec(line);
      if (heading) {
        flushPara();
        blocks.push({ kind: "heading", level: heading[1]!.length, text: heading[2]!.trim(), ...base });
      } else if (!line) {
        flushPara();
      } else {
        para.push(raw.trimEnd());
      }
    }
    flushPara();
    flushTable();
  }
  return blocks;
}

/** Split an oversized table into pieces, repeating the header row in each. */
function splitTable(text: string): string[] {
  const lines = text.split("\n");
  const header = SEPARATOR.test(lines[1] ?? "") ? lines.slice(0, 2) : [];
  const rows = lines.slice(header.length);
  const pieces: string[] = [];
  let current: string[] = [];
  for (const row of rows) {
    if (current.length && estimateTokens([...header, ...current, row].join("\n")) > MAX_TOKENS) {
      pieces.push([...header, ...current].join("\n"));
      current = [];
    }
    current.push(row);
  }
  if (current.length) pieces.push([...header, ...current].join("\n"));
  return pieces;
}

/** Split oversized prose at sentence boundaries (hard-cut only a single giant sentence). */
function splitText(text: string): string[] {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const pieces: string[] = [];
  let current = "";
  for (const s of sentences) {
    if (current && estimateTokens(current + " " + s) > TARGET_TOKENS) {
      pieces.push(current);
      current = "";
    }
    if (estimateTokens(s) > MAX_TOKENS) {
      for (let i = 0; i < s.length; i += TARGET_TOKENS * 4) pieces.push(s.slice(i, i + TARGET_TOKENS * 4));
      continue;
    }
    current = current ? `${current} ${s}` : s;
  }
  if (current) pieces.push(current);
  return pieces;
}

export function chunkPages(pages: PageText[]): Chunk[] {
  const chunks: Chunk[] = [];
  const path: string[] = []; // heading trail, by level
  let cur: Block[] = [];
  let curTokens = 0;
  let curHeading: string | null = null;

  const flush = (force = false) => {
    // Don't emit a chunk that is only headings; carry them into the next chunk.
    if (!cur.length || (!force && cur.every((b) => b.kind === "heading"))) return;
    if (cur.every((b) => b.kind === "heading")) {
      cur = [];
      curTokens = 0;
      return;
    }
    const pagesIn = cur.map((b) => b.page).filter((n): n is number => n !== null);
    const content = cur
      .map((b) => (b.kind === "heading" ? `${"#".repeat(b.level)} ${b.text}` : b.text))
      .join("\n\n");
    chunks.push({
      index: chunks.length,
      content,
      heading: curHeading,
      pageStart: pagesIn.length ? Math.min(...pagesIn) : null,
      pageEnd: pagesIn.length ? Math.max(...pagesIn) : null,
      tokenCount: estimateTokens(content),
      // A chunk is only as trustworthy as its least trustworthy page.
      extraction: cur.reduce<Extraction>((w, b) => (TRUST[b.extraction] > TRUST[w] ? b.extraction : w), "text"),
    });
    cur = [];
    curTokens = 0;
  };

  const add = (b: Block) => {
    // Name the chunk after the section it's in (recomputed while it holds only headings).
    if (cur.every((x) => x.kind === "heading")) curHeading = path.filter(Boolean).join(" > ") || null;
    cur.push(b);
    curTokens += estimateTokens(b.text);
  };

  for (const b of toBlocks(pages)) {
    if (b.kind === "heading") {
      if (b.level <= 2 || curTokens >= MIN_SECTION_TOKENS) flush();
      path.length = b.level - 1;
      path[b.level - 1] = b.text;
      add(b);
      continue;
    }
    const tokens = estimateTokens(b.text);
    if (tokens > MAX_TOKENS) {
      flush();
      const pieces = b.kind === "table" ? splitTable(b.text) : splitText(b.text);
      for (const text of pieces) {
        add({ ...b, text });
        flush();
      }
      continue;
    }
    if (curTokens + tokens > TARGET_TOKENS) flush();
    add(b);
  }
  flush(true);
  return chunks;
}

/** What gets embedded: the chunk plus where it sits, so "notice period" finds the right section. */
export function embeddingText(title: string, chunk: Chunk): string {
  return `Document: ${title}\nSection: ${chunk.heading ?? "(none)"}\n\n${chunk.content}`.slice(0, 8000);
}
