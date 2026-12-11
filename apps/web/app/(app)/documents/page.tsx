import { DocumentLibrary } from "@/components/document-library";
import { Page } from "@/components/page";

export const metadata = { title: "Documents · Cited" };

export default function DocumentsPage() {
  return (
    <Page>
      <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
      <p className="mt-2 mb-8 text-muted">
        Only you can see the documents you add here. Original files aren’t kept after they’re read. To read and search them, text from your documents is sent to Google’s Gemini API.
      </p>
      <DocumentLibrary />
    </Page>
  );
}
