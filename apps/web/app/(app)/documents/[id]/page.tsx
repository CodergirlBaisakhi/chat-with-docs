import { DocumentContent } from "@/components/document-content";

export const metadata = { title: "Extracted text · Cited" };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DocumentContent id={id} />;
}
