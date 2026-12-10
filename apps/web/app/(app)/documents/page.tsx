export const metadata = { title: "Documents · Cited" };

export default function DocumentsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
      <p className="mt-2 text-muted">Only you can see the documents you add here.</p>

      <div className="mt-8 rounded-lg border-2 border-dashed border-rule bg-sheet px-6 py-16 text-center">
        <p className="font-medium">No documents yet</p>
        <p className="mt-2 text-sm text-muted">
          Uploading PDF, Word and text files is the next thing being built.
        </p>
      </div>
    </>
  );
}
