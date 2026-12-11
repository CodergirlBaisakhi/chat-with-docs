import { DocumentContent } from "@/components/document-content";
import { Page } from "@/components/page";

export const metadata = { title: "Extracted text · Cited" };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Page>
      <DocumentContent id={id} />
    </Page>
  );
}
