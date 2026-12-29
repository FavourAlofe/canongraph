import Link from "next/link";
import { UploadClient } from "@/components/UploadClient";
import { isDemo } from "@/lib/demo";

export default function UploadPage() {
  if (!isDemo()) return <UploadClient />;
  return (
    <div>
      <h1 className="font-serif text-4xl tracking-tight">Uploads are off in this demo</h1>
      <p className="mt-3 max-w-2xl text-[var(--muted)]">
        The full app reads your own scripts. This public version only includes a sample
        show, so nobody&apos;s work is stored here.
      </p>
      <Link href="/" className="mt-5 inline-block text-[var(--amber)] underline">
        Ask the sample show a question
      </Link>
    </div>
  );
}
