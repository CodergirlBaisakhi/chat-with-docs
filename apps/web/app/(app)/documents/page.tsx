import { DocumentLibrary } from "@/components/document-library";

export const metadata = { title: "Documents · Cited" };

export default function DocumentsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
      <p className="mt-2 mb-8 text-muted">
        Only you can see the documents you add here. Original files aren’t kept after they’re read.
      </p>
      <DocumentLibrary />
    </>
  );
}
