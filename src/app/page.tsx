import { AlarmClock, ArrowRight, BookOpen, Bot, CheckCheck, Hand, Languages, Mic, PackageSearch, ShieldCheck, ShoppingCart, Upload } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { DEMO_MODE } from "@/lib/demo";
import type { TKey } from "@/lib/i18n/core";
import { LanguageSwitch } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";

const FEATURES: { icon: typeof Bot; title: TKey; text: TKey }[] = [
  { icon: Languages, title: "landing.f1", text: "landing.f1Text" },
  { icon: PackageSearch, title: "landing.f2", text: "landing.f2Text" },
  { icon: ShoppingCart, title: "landing.f3", text: "landing.f3Text" },
  { icon: Mic, title: "landing.f4", text: "landing.f4Text" },
  { icon: Hand, title: "landing.f5", text: "landing.f5Text" },
  { icon: AlarmClock, title: "landing.f6", text: "landing.f6Text" },
  { icon: BookOpen, title: "landing.f7", text: "landing.f7Text" },
  { icon: Upload, title: "landing.f8", text: "landing.f8Text" },
  { icon: ShieldCheck, title: "landing.f9", text: "landing.f9Text" },
];

const STEPS: { n: string; title: TKey; text: TKey }[] = [
  { n: "1", title: "landing.s1", text: "landing.s1Text" },
  { n: "2", title: "landing.s2", text: "landing.s2Text" },
  { n: "3", title: "landing.s3", text: "landing.s3Text" },
];

function Bubble({ me, children, time }: { me?: boolean; children: React.ReactNode; time: string }) {
  return (
    <div className={`flex ${me ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[82%] rounded-lg px-2.5 pt-1.5 pb-1 text-[13px] leading-snug shadow-xs ${me ? "rounded-se-none bg-wa-out" : "rounded-ss-none bg-white"}`}>
        <div dir="auto">{children}</div>
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-zinc-500">
          {time} {me && <CheckCheck className="size-3 text-sky-500" />}
        </div>
      </div>
    </div>
  );
}

export default async function Home() {
  const { t } = await getT();
  const cta = DEMO_MODE ? t("landing.openDemo") : t("landing.openDashboard");
  return (
    <div className="flex-1 bg-white">
      <header className="sticky top-0 z-20 border-b border-zinc-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-1 sm:gap-2">
            <a href="#features" className="btn-ghost hidden md:inline-flex">
              {t("landing.features")}
            </a>
            <a href="#how" className="btn-ghost hidden md:inline-flex">
              {t("landing.how")}
            </a>
            <LanguageSwitch />
            <Link href="/login" className="btn-primary">
              {DEMO_MODE ? t("landing.tryDemo") : t("landing.signIn")} <ArrowRight className="size-4 rtl:rotate-180" />
            </Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-brand-50 via-white to-white" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <span className="badge bg-brand-100 text-brand-800">
              <Bot className="size-3.5" /> {t("landing.badge")}
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-balance text-zinc-900 sm:text-5xl">{t("landing.heroTitle")}</h1>
            <p className="mt-5 max-w-xl text-lg text-pretty text-zinc-600">{t("landing.heroText")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login" className="btn-primary px-5 py-2.5 text-base">
                {cta} <ArrowRight className="size-4 rtl:rotate-180" />
              </Link>
              <a href="#how" className="btn-secondary px-5 py-2.5 text-base">
                {t("landing.how")}
              </a>
            </div>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-6">
              {(
                [
                  ["landing.stat1", "landing.stat1Label"],
                  ["landing.stat2", "landing.stat2Label"],
                  ["landing.stat3", "landing.stat3Label"],
                ] as [TKey, TKey][]
              ).map(([v, l]) => (
                <div key={l}>
                  <dt className="text-2xl font-semibold text-zinc-900">{t(v)}</dt>
                  <dd className="text-sm text-zinc-500">{t(l)}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Phone mockup with an example conversation */}
          <div className="mx-auto w-full max-w-[340px]" dir="ltr">
            <div className="overflow-hidden rounded-[2.2rem] border-[9px] border-zinc-900 bg-zinc-900 shadow-2xl">
              <div className="flex items-center gap-2.5 bg-[#008069] px-3 py-2.5 text-white">
                <div className="flex size-8 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">W</div>
                <div>
                  <p className="text-sm font-medium">WEARSO</p>
                  <p className="text-[11px] text-white/80">online</p>
                </div>
              </div>
              <div className="wa-pattern space-y-1.5 px-2.5 py-3">
                <Bubble me time="21:04">
                  <span className="flex items-center gap-1.5">
                    <Mic className="size-3.5 text-brand-700" /> <em>عايزة فستان سهرة أسود مقاس M بأقل من 100 دولار</em>
                  </span>
                </Bubble>
                <Bubble time="21:04">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/demo/products/satin-wrap-dress.jpg" alt="Satin wrap dress" className="mb-1 h-36 w-full rounded-md object-cover" />
                  Satin Wrap Dress - $89
                </Bubble>
                <Bubble time="21:04">
                  عندنا <strong>Satin Wrap Dress</strong> بـ $89 ومقاس M متاح ✨ قماش ساتان ناعم وقصة wrap بتليق على السهرة. تحبي أحجزهولك؟
                </Bubble>
                <Bubble me time="21:05">
                  أيوه، والدفع عند الاستلام؟
                </Bubble>
                <Bubble time="21:05">
                  أكيد 👍 الدفع عند الاستلام. الإجمالي <strong>$92</strong> شامل التوصيل ($3). ابعتيلي الاسم والعنوان بالتفصيل 🙏
                </Bubble>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="border-t border-zinc-100 bg-zinc-50/60 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">{t("landing.featuresTitle")}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-zinc-600">{t("landing.featuresText")}</p>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card p-6">
                <div className="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <f.icon className="size-5" />
                </div>
                <h3 className="mt-4 font-semibold">{t(f.title)}</h3>
                <p className="mt-1.5 text-sm text-zinc-600">{t(f.text)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">{t("landing.stepsTitle")}</h2>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n}>
                <div className="flex size-9 items-center justify-center rounded-full bg-zinc-900 font-semibold text-white">{s.n}</div>
                <h3 className="mt-4 font-semibold">{t(s.title)}</h3>
                <p className="mt-1.5 text-sm text-zinc-600">{t(s.text)}</p>
              </div>
            ))}
          </div>
          <div className="mt-14 rounded-2xl bg-brand-900 px-6 py-10 text-center text-white sm:px-12">
            <h2 className="text-2xl font-semibold">{t("landing.ctaTitle")}</h2>
            <p className="mx-auto mt-2 max-w-xl text-brand-100">{t("landing.ctaText")}</p>
            <Link href="/login" className="btn mt-6 bg-white px-5 py-2.5 text-base text-brand-900 hover:bg-brand-50">
              {cta} <ArrowRight className="size-4 rtl:rotate-180" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-zinc-100 py-8 text-center text-sm text-zinc-500">
        <Logo className="justify-center" />
        <p className="mt-3 px-4">{t("landing.footer")}</p>
      </footer>
    </div>
  );
}
