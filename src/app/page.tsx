import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCheck,
  Globe2,
  Hand,
  Languages,
  LineChart,
  PackageSearch,
  ShieldCheck,
  ShoppingCart,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { DEMO_MODE } from "@/lib/demo";

const FEATURES = [
  { icon: Languages, title: "Speaks like your customers", text: "Egyptian, Gulf or formal Arabic, English, even Franco. It answers in the customer's own language and dialect." },
  { icon: PackageSearch, title: "Knows your real catalog", text: "Searches your products, sizes, colours and stock before answering, and sends product photos. It never invents a product or a price." },
  { icon: ShoppingCart, title: "Takes complete orders", text: "Collects size, address and city, shows a clear summary with delivery fee and total, and only places the order after the customer confirms." },
  { icon: Hand, title: "Knows when to call you", text: "Complaints, refunds or a customer asking for a person: the chat moves to your team inbox and the AI steps aside." },
  { icon: BookOpen, title: "Learns your policies", text: "Write your returns, delivery and payment rules once. The assistant answers from them and nothing else." },
  { icon: LineChart, title: "Shows what's working", text: "Revenue, orders, best sellers and how many chats the AI closed on its own, in one dashboard." },
  { icon: Upload, title: "Imports your products", text: "From a CSV file, a Shopify or WooCommerce store, or a WEARSO shop, in a couple of clicks." },
  { icon: Globe2, title: "Your choice of AI", text: "Runs on Claude, OpenAI or Gemini. Switch providers from the settings page at any time." },
  { icon: ShieldCheck, title: "Official WhatsApp API", text: "Connects through Meta's WhatsApp Cloud API, with signed webhooks and encrypted keys. No risky WhatsApp Web hacks." },
];

const STEPS = [
  { n: "1", title: "Add your products", text: "Import your catalog and write your store policies." },
  { n: "2", title: "Connect WhatsApp and an AI", text: "Paste your Meta and AI keys in the settings. Test everything in the built-in simulator first." },
  { n: "3", title: "Let it sell", text: "Customers chat, the assistant answers and takes orders, and you confirm and ship from the dashboard." },
];

function Bubble({ me, children, time }: { me?: boolean; children: React.ReactNode; time: string }) {
  return (
    <div className={`flex ${me ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[82%] rounded-lg px-2.5 pt-1.5 pb-1 text-[13px] leading-snug shadow-xs ${me ? "rounded-tr-none bg-wa-out" : "rounded-tl-none bg-white"}`}>
        <div dir="auto">{children}</div>
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-zinc-500">
          {time} {me && <CheckCheck className="size-3 text-sky-500" />}
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="flex-1 bg-white">
      <header className="sticky top-0 z-20 border-b border-zinc-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-2">
            <a href="#features" className="btn-ghost hidden sm:inline-flex">Features</a>
            <a href="#how" className="btn-ghost hidden sm:inline-flex">How it works</a>
            <Link href="/login" className="btn-primary">
              {DEMO_MODE ? "Try the live demo" : "Sign in"} <ArrowRight className="size-4" />
            </Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-brand-50 via-white to-white" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <span className="badge bg-brand-100 text-brand-800">
              <Bot className="size-3.5" /> AI sales assistant for WhatsApp
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-balance text-zinc-900 sm:text-5xl">
              Your best salesperson, answering on WhatsApp 24/7
            </h1>
            <p className="mt-5 max-w-xl text-lg text-pretty text-zinc-600">
              Wasla replies to every customer right away, in Arabic or English. It recommends products from your real catalog, sends photos,
              takes complete orders, and hands tricky chats to your team.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login" className="btn-primary px-5 py-2.5 text-base">
                {DEMO_MODE ? "Open the live demo" : "Open the dashboard"} <ArrowRight className="size-4" />
              </Link>
              <a href="#how" className="btn-secondary px-5 py-2.5 text-base">
                How it works
              </a>
            </div>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-6">
              {[
                ["24/7", "even at 3 a.m."],
                ["AR + EN", "any dialect"],
                ["3", "AI providers"],
              ].map(([v, l]) => (
                <div key={l}>
                  <dt className="text-2xl font-semibold text-zinc-900">{v}</dt>
                  <dd className="text-sm text-zinc-500">{l}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Phone mockup with an example conversation */}
          <div className="mx-auto w-full max-w-[340px]">
            <div className="overflow-hidden rounded-[2.2rem] border-[9px] border-zinc-900 bg-zinc-900 shadow-2xl">
              <div className="flex items-center gap-2.5 bg-[#008069] px-3 py-2.5 text-white">
                <div className="flex size-8 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">W</div>
                <div>
                  <p className="text-sm font-medium">WEARSO</p>
                  <p className="text-[11px] text-white/80">online</p>
                </div>
              </div>
              <div className="wa-pattern space-y-1.5 px-2.5 py-3">
                <Bubble me time="21:04">عايزة فستان سهرة أسود مقاس M بأقل من 100 دولار</Bubble>
                <Bubble time="21:04">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/demo/products/satin-wrap-dress.jpg" alt="Satin wrap dress" className="mb-1 h-36 w-full rounded-md object-cover" />
                  Satin Wrap Dress - $89
                </Bubble>
                <Bubble time="21:04">
                  عندنا <strong>Satin Wrap Dress</strong> بـ $89 ومقاس M متاح ✨ قماش ساتان ناعم وقصة wrap بتليق على السهرة. تحبي أحجزهولك؟
                </Bubble>
                <Bubble me time="21:05">أيوه، والدفع عند الاستلام؟</Bubble>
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
          <h2 className="text-center text-3xl font-semibold tracking-tight">Everything a sales assistant needs</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-zinc-600">Built for online stores that sell through WhatsApp, in the Arab world and beyond.</p>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card p-6">
                <div className="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <f.icon className="size-5" />
                </div>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-zinc-600">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Live in an afternoon</h2>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n}>
                <div className="flex size-9 items-center justify-center rounded-full bg-zinc-900 font-semibold text-white">{s.n}</div>
                <h3 className="mt-4 font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-sm text-zinc-600">{s.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-14 rounded-2xl bg-brand-900 px-6 py-10 text-center text-white sm:px-12">
            <h2 className="text-2xl font-semibold">See it work with a real catalog</h2>
            <p className="mx-auto mt-2 max-w-xl text-brand-100">
              The demo store has 41 products. Chat with the assistant in the simulator, then watch the order arrive in the dashboard.
            </p>
            <Link href="/login" className="btn mt-6 bg-white px-5 py-2.5 text-base text-brand-900 hover:bg-brand-50">
              {DEMO_MODE ? "Open the live demo" : "Open the dashboard"} <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-zinc-100 py-8 text-center text-sm text-zinc-500">
        <Logo className="justify-center" />
        <p className="mt-3">Demo product photos from Unsplash. Built with Next.js, TypeScript and the WhatsApp Cloud API.</p>
      </footer>
    </div>
  );
}
