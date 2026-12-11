export type Kind = "pdf" | "docx" | "text";

export const MIME: Record<Kind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  text: "text/plain",
};

/** Decide the file type from its bytes, not just its name or the browser's claim. */
export function detectKind(buf: Buffer, filename: string): Kind | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (buf.subarray(0, 1024).includes("%PDF-")) return "pdf";
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  if (ext === "docx" && isZip) return "docx";
  if ((ext === "txt" || ext === "md") && !buf.subarray(0, 8192).includes(0)) return "text";
  return null;
}

/** "Employee_Handbook-2024.pdf" -> "Employee Handbook-2024" */
export function titleFrom(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  return (base || "Untitled document").slice(0, 200);
}
