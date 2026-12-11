import { DeleteAccount } from "@/components/delete-account";
import { Page } from "@/components/page";

export const metadata = { title: "Account · Cited" };

export default function AccountPage() {
  return (
    <Page>
      <h1 className="text-2xl font-semibold tracking-tight">Account</h1>

      <section className="mt-10 border-t border-rule pt-8">
        <h2 className="text-lg font-semibold">Delete account</h2>
        <p className="mt-2 max-w-prose text-muted leading-relaxed">
          This permanently deletes your account, every document you’ve uploaded, everything extracted
          from them and all your chats. It can’t be undone.
        </p>
        <DeleteAccount />
      </section>
    </Page>
  );
}
