import Link from "next/link";
import { Logo } from "@/components/logo";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <Logo />
      <h1 className="mt-4 text-2xl font-semibold">{t("notFound.title")}</h1>
      <p className="text-zinc-500">{t("notFound.text")}</p>
      <Link href="/dashboard" className="btn-primary">
        {t("notFound.back")}
      </Link>
    </main>
  );
}
