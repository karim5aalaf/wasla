import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <Logo />
      <h1 className="mt-4 text-2xl font-semibold">Page not found</h1>
      <p className="text-zinc-500">The page you&apos;re looking for doesn&apos;t exist or was removed.</p>
      <Link href="/dashboard" className="btn-primary">Back to the dashboard</Link>
    </main>
  );
}
