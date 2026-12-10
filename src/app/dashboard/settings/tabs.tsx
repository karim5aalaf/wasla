"use client";

import clsx from "clsx";
import { AlarmClock, Bot, Copy, KeyRound, Loader2, MessageCircle, Mic, RefreshCw, Store, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { timeAgo, type TKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";
import type { AiProvider, AiSettings, SecretName, StoreSettings, WhatsAppSettings } from "@/lib/settings";
import { addUser, changeMyPassword, listModels, saveAiSettings, saveStoreSettings, saveWhatsAppSettings, testAi, testWhatsApp, updateUser, type Result } from "./actions";

type Secrets = Record<SecretName, { set: boolean; fromEnv: boolean; last4: string }>;
interface TeamUser {
  id: number;
  name: string;
  email: string;
  role: "owner" | "agent";
  active: boolean;
  lastLoginAt: number | null;
}

const TABS: { id: string; label: TKey; icon: typeof Store }[] = [
  { id: "store", label: "settings.tab.store", icon: Store },
  { id: "ai", label: "settings.tab.ai", icon: Bot },
  { id: "whatsapp", label: "settings.tab.whatsapp", icon: MessageCircle },
  { id: "team", label: "settings.tab.team", icon: Users },
];

function Notice({ r }: { r: Result | null }) {
  if (!r) return null;
  return <p className={clsx("rounded-lg px-3 py-2 text-sm", r.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-red-700")}>{r.message}</p>;
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="font-semibold">{title}</h2>
      {description ? <p className="mt-0.5 mb-4 text-sm text-zinc-500">{description}</p> : <div className="mb-4" />}
      {children}
    </section>
  );
}

function Switch({ checked, onChange, label, hint, icon: Icon }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; icon?: typeof Mic }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="flex items-center gap-1.5 text-sm font-medium">
          {Icon && <Icon className="size-4 text-brand-600" />} {label}
        </span>
        {hint && <span className="hint block">{hint}</span>}
      </span>
    </label>
  );
}

export function SettingsTabs(props: {
  initialTab: string;
  me: { id: number; role: string };
  demo: boolean;
  store: StoreSettings;
  ai: AiSettings;
  whatsapp: WhatsAppSettings;
  secrets: Secrets;
  webhookUrl: string;
  publicUrlSet: boolean;
  users: TeamUser[];
}) {
  const { t } = useT();
  const owner = props.me.role === "owner";
  const [tab, setTab] = useState(TABS.some((x) => x.id === props.initialTab) ? props.initialTab : "store");
  const go = (id: string) => {
    setTab(id);
    window.history.replaceState(null, "", `/dashboard/settings?tab=${id}`);
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col">
        {TABS.map((x) => (
          <button
            key={x.id}
            onClick={() => go(x.id)}
            className={clsx(
              "flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap",
              tab === x.id ? "bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-100",
            )}
          >
            <x.icon className="size-4" /> {t(x.label)}
          </button>
        ))}
      </nav>
      <div className="max-w-3xl min-w-0 space-y-6">
        {!owner && tab !== "team" && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{t("settings.viewOnly")}</p>}
        {tab === "store" && <StoreTab initial={props.store} readOnly={!owner} />}
        {tab === "ai" && <AiTab initial={props.ai} secrets={props.secrets} demo={props.demo} readOnly={!owner || props.demo} />}
        {tab === "whatsapp" && <WhatsAppTab initial={props.whatsapp} secrets={props.secrets} webhookUrl={props.webhookUrl} publicUrlSet={props.publicUrlSet} demo={props.demo} readOnly={!owner} />}
        {tab === "team" && <TeamTab users={props.users} me={props.me} demo={props.demo} />}
      </div>
    </div>
  );
}

/* ---------------- Store ---------------- */

const CURRENCIES = ["EGP", "SAR", "AED", "KWD", "QAR", "BHD", "OMR", "JOD", "MAD", "TND", "DZD", "IQD", "LYD", "USD", "EUR", "GBP", "TRY"];

function CurrencyPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const { locale } = useT();
  const known = CURRENCIES.includes(value);
  const [custom, setCustom] = useState(!known);
  const names = new Intl.DisplayNames([locale === "ar" ? "ar" : "en"], { type: "currency" });
  const label = (c: string) => {
    try {
      return `${c} · ${names.of(c)}`;
    } catch {
      return c;
    }
  };
  return (
    <div className="flex gap-2">
      <select
        id="s-cur"
        className="input"
        value={custom ? "other" : value}
        onChange={(e) => {
          if (e.target.value === "other") return setCustom(true);
          setCustom(false);
          onChange(e.target.value);
        }}
      >
        {CURRENCIES.map((c) => (
          <option key={c} value={c}>
            {label(c)}
          </option>
        ))}
        <option value="other">{locale === "ar" ? "عملة أخرى…" : "Other…"}</option>
      </select>
      {custom && (
        <input dir="ltr" aria-label="ISO currency code" className="input w-24 uppercase" maxLength={3} value={value} onChange={(e) => onChange(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} />
      )}
    </div>
  );
}

function StoreTab({ initial, readOnly }: { initial: StoreSettings; readOnly: boolean }) {
  const { t } = useT();
  const [s, setS] = useState(initial);
  const [r, setR] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof StoreSettings>(k: K, v: StoreSettings[K]) => setS({ ...s, [k]: v });
  return (
    <Section title={t("settings.store.title")} description={t("settings.store.sub")}>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setR(await saveStoreSettings(s)));
        }}
      >
        <div>
          <label className="label" htmlFor="s-name">
            {t("settings.store.name")}
          </label>
          <input id="s-name" dir="auto" className="input" value={s.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-cur">
            {t("settings.store.currency")}
          </label>
          <CurrencyPicker value={s.currency} onChange={(c) => set("currency", c)} />
          <p className="hint">{t("settings.store.currencyHint")}</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="s-desc">
            {t("settings.store.about")}
          </label>
          <textarea id="s-desc" dir="auto" rows={3} className="input" value={s.description} onChange={(e) => set("description", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-fee">
            {t("settings.store.fee")}
          </label>
          <input id="s-fee" type="number" min={0} step="0.01" inputMode="decimal" className="input" value={s.shippingFee} onChange={(e) => set("shippingFee", Number(e.target.value))} />
        </div>
        <div>
          <label className="label" htmlFor="s-free">
            {t("settings.store.freeFrom")}
          </label>
          <input
            id="s-free"
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            className="input"
            placeholder={t("settings.store.noFree")}
            value={s.freeShippingOver ?? ""}
            onChange={(e) => set("freeShippingOver", e.target.value === "" ? null : Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label" htmlFor="s-time">
            {t("settings.store.time")}
          </label>
          <input id="s-time" dir="auto" className="input" value={s.deliveryTime} onChange={(e) => set("deliveryTime", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-ships">
            {t("settings.store.to")}
          </label>
          <input id="s-ships" dir="auto" className="input" value={s.shipsTo} onChange={(e) => set("shipsTo", e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="s-pay">
            {t("settings.store.payment")}
          </label>
          <input id="s-pay" dir="auto" className="input" value={s.paymentMethods} onChange={(e) => set("paymentMethods", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-phone">
            {t("settings.store.phone")}
          </label>
          <input id="s-phone" dir="ltr" className="input" value={s.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-web">
            {t("settings.store.website")}
          </label>
          <input id="s-web" dir="ltr" className="input" value={s.website} onChange={(e) => set("website", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-tz">
            {t("settings.store.tz")}
          </label>
          <input id="s-tz" dir="ltr" className="input" value={s.timezone} onChange={(e) => set("timezone", e.target.value)} />
          <p className="hint">{t("settings.store.tzHint")}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
          <button className="btn-primary" disabled={pending || readOnly}>
            {pending && <Loader2 className="size-4 animate-spin" />} {t("common.save")}
          </button>
          <Notice r={r} />
        </div>
      </form>
    </Section>
  );
}

/* ---------------- AI ---------------- */

const PROVIDERS: { id: AiProvider; label: string; secret: SecretName; keyUrl: string; note: TKey }[] = [
  { id: "claude", label: "Claude (Anthropic)", secret: "anthropicKey", keyUrl: "https://console.anthropic.com/settings/keys", note: "settings.ai.p.claude" },
  { id: "openai", label: "OpenAI", secret: "openaiKey", keyUrl: "https://platform.openai.com/api-keys", note: "settings.ai.p.openai" },
  { id: "gemini", label: "Google Gemini", secret: "geminiKey", keyUrl: "https://aistudio.google.com/apikey", note: "settings.ai.p.gemini" },
];

function AiTab({ initial, secrets, demo, readOnly }: { initial: AiSettings; secrets: Secrets; demo: boolean; readOnly: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [keys, setKeys] = useState<Partial<Record<AiProvider, string>>>({});
  const [r, setR] = useState<Result | null>(null);
  const [test, setTest] = useState<Result | null>(null);
  const [models, setModels] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const [testing, startTest] = useTransition();
  const [loading, startLoad] = useTransition();
  const set = <K extends keyof AiSettings>(k: K, v: AiSettings[K]) => setS({ ...s, [k]: v });
  const prov = PROVIDERS.find((p) => p.id === s.provider)!;
  const status = secrets[prov.secret];

  const save = () =>
    start(async () => {
      const res = await saveAiSettings({ ...s, keys });
      setR(res);
      if (res.ok) {
        setKeys({});
        router.refresh();
      }
    });

  return (
    <>
      <Section title={t("settings.ai.assistant")} description={t("settings.ai.assistantSub")}>
        <div className="space-y-4">
          <Switch checked={s.enabled} onChange={(v) => set("enabled", v)} label={t("settings.ai.enabled")} />
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="a-name">
                {t("settings.ai.name")}
              </label>
              <input id="a-name" dir="auto" className="input" value={s.assistantName} onChange={(e) => set("assistantName", e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="a-tone">
                {t("settings.ai.tone")}
              </label>
              <select id="a-tone" className="input" value={s.tone} onChange={(e) => set("tone", e.target.value as AiSettings["tone"])}>
                <option value="friendly">{t("settings.ai.tone.friendly")}</option>
                <option value="professional">{t("settings.ai.tone.professional")}</option>
                <option value="playful">{t("settings.ai.tone.playful")}</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="a-lang">
                {t("settings.ai.language")}
              </label>
              <select id="a-lang" className="input" value={s.language} onChange={(e) => set("language", e.target.value as AiSettings["language"])}>
                <option value="auto">{t("settings.ai.lang.auto")}</option>
                <option value="ar">{t("settings.ai.lang.ar")}</option>
                <option value="en">{t("settings.ai.lang.en")}</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="a-greet">
              {t("settings.ai.greeting")}
            </label>
            <input id="a-greet" dir="auto" className="input" value={s.greeting} onChange={(e) => set("greeting", e.target.value)} placeholder={t("settings.ai.greetingPlaceholder")} />
          </div>
          <div>
            <label className="label" htmlFor="a-ins">
              {t("settings.ai.instructions")}
            </label>
            <textarea
              id="a-ins"
              dir="auto"
              rows={4}
              className="input"
              value={s.instructions}
              onChange={(e) => set("instructions", e.target.value)}
              placeholder={t("settings.ai.instructionsPlaceholder")}
            />
          </div>
          <Switch checked={s.handoffOnRequest} onChange={(v) => set("handoffOnRequest", v)} label={t("settings.ai.handoff")} />
        </div>
      </Section>

      <Section title={t("settings.ai.features")}>
        <div className="space-y-5">
          <Switch checked={s.voiceNotes} onChange={(v) => set("voiceNotes", v)} label={t("settings.ai.voice")} hint={t("settings.ai.voiceHint")} icon={Mic} />
          <div className="space-y-3">
            <Switch
              checked={s.reminders.enabled}
              onChange={(v) => set("reminders", { ...s.reminders, enabled: v })}
              label={t("settings.ai.reminders")}
              hint={t("settings.ai.remindersHint")}
              icon={AlarmClock}
            />
            {s.reminders.enabled && (
              <div className="flex items-center gap-3 ps-7">
                <label className="text-sm text-zinc-600" htmlFor="a-delay">
                  {t("settings.ai.reminderDelay")}
                </label>
                <select
                  id="a-delay"
                  className="input w-36"
                  value={s.reminders.delayHours}
                  onChange={(e) => set("reminders", { ...s.reminders, delayHours: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 6, 8, 12, 20].map((h) => (
                    <option key={h} value={h}>
                      {t("settings.ai.hours", { n: h })}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section title={t("settings.ai.provider")} description={t("settings.ai.providerSub")}>
        <div className="grid gap-2 sm:grid-cols-3">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                set("provider", p.id);
                setModels(null);
                setTest(null);
              }}
              className={clsx("rounded-lg border p-3 text-start", s.provider === p.id ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500" : "border-zinc-200 hover:bg-zinc-50")}
            >
              <p className="text-sm font-semibold">{p.label}</p>
              <p className="mt-0.5 text-xs text-zinc-500">{t(p.note)}</p>
              <p className={clsx("mt-2 text-xs font-medium", secrets[p.secret].set ? "text-brand-700" : "text-zinc-400")}>
                {secrets[p.secret].set ? t("settings.ai.keySaved", { k: secrets[p.secret].last4 }) : t("settings.ai.noKey")}
              </p>
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="a-key">
              <KeyRound className="me-1 inline size-3.5" /> {t("settings.ai.key", { p: "" }).trim()} · <bdi>{prov.label}</bdi>
            </label>
            <input
              id="a-key"
              type="password"
              dir="ltr"
              autoComplete="off"
              className="input font-mono"
              disabled={demo || readOnly || status.fromEnv}
              placeholder={status.fromEnv ? t("settings.ai.keyEnv") : status.set ? t("settings.ai.keyReplace", { k: status.last4 }) : t("settings.ai.keyPaste")}
              value={keys[s.provider] ?? ""}
              onChange={(e) => setKeys({ ...keys, [s.provider]: e.target.value })}
            />
            <p className="hint">
              {demo ? (
                t("settings.ai.keyDemo")
              ) : (
                <>
                  {t("settings.ai.getOne")}{" "}
                  <a href={prov.keyUrl} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                    {new URL(prov.keyUrl).host}
                  </a>
                  {status.set && !status.fromEnv && (
                    <>
                      {" · "}
                      <button type="button" className="text-red-600 underline" onClick={() => setKeys({ ...keys, [s.provider]: "" })}>
                        {t("settings.ai.removeKey")}
                      </button>
                    </>
                  )}
                </>
              )}
            </p>
            {keys[s.provider] === "" && <p className="mt-1 text-xs text-red-600">{t("settings.ai.keyWillRemove")}</p>}
          </div>
          <div>
            <label className="label" htmlFor="a-model">
              {t("settings.ai.model")}
            </label>
            <div className="flex gap-2">
              <input id="a-model" dir="ltr" list="model-list" className="input font-mono" value={s.models[s.provider]} onChange={(e) => set("models", { ...s.models, [s.provider]: e.target.value })} />
              <button
                type="button"
                className="btn-secondary px-2.5"
                title={t("settings.ai.loadModels")}
                aria-label={t("settings.ai.loadModels")}
                disabled={loading || !status.set}
                onClick={() =>
                  startLoad(async () => {
                    const res = await listModels(s.provider);
                    if (res.ok) setModels(res.models);
                    else setTest({ ok: false, message: res.message ?? t("settings.ai.modelsFailed") });
                  })
                }
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              </button>
            </div>
            <datalist id="model-list">{models?.map((m) => <option key={m} value={m} />)}</datalist>
            <p className="hint">{models ? t("settings.ai.modelsCount", { n: models.length }) : t("settings.ai.modelsHint")}</p>
          </div>
          <div className="sm:col-start-2">
            <label className="label" htmlFor="a-backup">
              {t("settings.ai.backup")}
            </label>
            <input
              id="a-backup"
              dir="ltr"
              list="model-list"
              className="input font-mono"
              placeholder={t("settings.ai.backupNone")}
              value={s.backupModels[s.provider]}
              onChange={(e) => set("backupModels", { ...s.backupModels, [s.provider]: e.target.value })}
            />
            <p className="hint">{t("settings.ai.backupHint")}</p>
          </div>
        </div>

        <div className="mt-4">
          <label className="label" htmlFor="a-hist">
            {t("settings.ai.memory")}
          </label>
          <div className="flex items-center gap-3">
            <input id="a-hist" type="range" min={4} max={100} step={2} value={s.historyMessages} onChange={(e) => set("historyMessages", Number(e.target.value))} className="w-60 max-w-full accent-brand-600" />
            <span className="text-sm text-zinc-600">{t("settings.ai.memoryValue", { n: s.historyMessages })}</span>
          </div>
          <p className="hint">{t("settings.ai.memoryHint")}</p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary" disabled={testing || !status.set} onClick={() => startTest(async () => setTest(await testAi(s.provider, s.models[s.provider])))}>
            {testing && <Loader2 className="size-4 animate-spin" />} {t("settings.ai.test")}
          </button>
          <Notice r={test} />
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={save} disabled={pending || readOnly}>
          {pending && <Loader2 className="size-4 animate-spin" />} {t("settings.ai.save")}
        </button>
        {demo && <span className="text-xs text-zinc-500">{t("demo.aiLocked")}</span>}
        <Notice r={r} />
      </div>
    </>
  );
}

/* ---------------- WhatsApp ---------------- */

function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex gap-2">
        <input readOnly dir="ltr" className="input bg-zinc-50 font-mono text-xs" value={value} />
        <button
          type="button"
          className="btn-secondary px-2.5"
          aria-label={t("common.copy")}
          onClick={() => {
            navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Copy className="size-4" />
        </button>
      </div>
      {copied && <p className="hint text-brand-700">{t("common.copied")}</p>}
    </div>
  );
}

function WhatsAppTab({
  initial,
  secrets,
  webhookUrl,
  publicUrlSet,
  demo: demoMode,
  readOnly,
}: {
  initial: WhatsAppSettings;
  secrets: Secrets;
  webhookUrl: string;
  publicUrlSet: boolean;
  demo: boolean;
  readOnly: boolean;
}) {
  // Staff (agents) see the same read-only form as demo visitors
  const demo = demoMode || readOnly;
  const { t } = useT();
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [token, setToken] = useState<string | undefined>();
  const [appSecret, setAppSecret] = useState<string | undefined>();
  const [r, setR] = useState<Result | null>(null);
  const [test, setTest] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const [testing, startTest] = useTransition();
  const connected = !!s.phoneNumberId && secrets.whatsappToken.set && secrets.whatsappAppSecret.set && !!s.verifyToken;

  return (
    <>
      <div className={clsx("card flex items-center gap-3 p-4", connected ? "border-brand-200 bg-brand-50" : "border-amber-200 bg-amber-50")}>
        <span className={clsx("size-2.5 shrink-0 rounded-full", connected ? "bg-brand-500" : "bg-amber-500")} />
        <p className="text-sm">
          <strong>{connected ? t("settings.wa.ready") : t("settings.wa.notYet")}</strong> {connected ? t("settings.wa.readyText") : t("settings.wa.notYetText")}
        </p>
      </div>

      <Section title={t("settings.wa.webhook")} description={t("settings.wa.webhookSub")}>
        <div className="space-y-4">
          <CopyField label={t("settings.wa.callback")} value={webhookUrl} />
          {!publicUrlSet && webhookUrl.includes("localhost") && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t("settings.wa.localhost")}</p>}
          <div>
            <label className="label" htmlFor="w-verify">
              {t("settings.wa.verify")}
            </label>
            <div className="flex gap-2">
              <input id="w-verify" dir="ltr" className="input font-mono" value={s.verifyToken} onChange={(e) => setS({ ...s, verifyToken: e.target.value })} disabled={demo} />
              <button type="button" className="btn-secondary" disabled={demo} onClick={() => setS({ ...s, verifyToken: `wasla-${crypto.randomUUID().slice(0, 13)}` })}>
                {t("settings.wa.generate")}
              </button>
            </div>
            <p className="hint">{t("settings.wa.verifyHint")}</p>
          </div>
        </div>
      </Section>

      <Section title={t("settings.wa.keys")} description={t("settings.wa.keysSub")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="w-pid">
              {t("settings.wa.pid")}
            </label>
            <input id="w-pid" dir="ltr" inputMode="numeric" className="input font-mono" value={s.phoneNumberId} onChange={(e) => setS({ ...s, phoneNumberId: e.target.value.trim() })} disabled={demo} />
          </div>
          <div>
            <label className="label" htmlFor="w-num">
              {t("settings.wa.display")}
            </label>
            <input id="w-num" dir="ltr" className="input" placeholder="+20 10 0000 0000" value={s.displayNumber} onChange={(e) => setS({ ...s, displayNumber: e.target.value })} disabled={demo} />
          </div>
          <div>
            <label className="label" htmlFor="w-token">
              {t("settings.wa.token")}
            </label>
            <input
              id="w-token"
              type="password"
              dir="ltr"
              autoComplete="off"
              className="input font-mono"
              disabled={demo || secrets.whatsappToken.fromEnv}
              placeholder={
                secrets.whatsappToken.fromEnv ? t("settings.ai.keyEnv") : secrets.whatsappToken.set ? t("settings.ai.keyReplace", { k: secrets.whatsappToken.last4 }) : t("settings.wa.tokenPlaceholder")
              }
              value={token ?? ""}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="w-secret">
              {t("settings.wa.secret")}
            </label>
            <input
              id="w-secret"
              type="password"
              dir="ltr"
              autoComplete="off"
              className="input font-mono"
              disabled={demo || secrets.whatsappAppSecret.fromEnv}
              placeholder={
                secrets.whatsappAppSecret.fromEnv
                  ? t("settings.ai.keyEnv")
                  : secrets.whatsappAppSecret.set
                    ? t("settings.ai.keyReplace", { k: secrets.whatsappAppSecret.last4 })
                    : t("settings.wa.secretPlaceholder")
              }
              value={appSecret ?? ""}
              onChange={(e) => setAppSecret(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="w-ver">
              {t("settings.wa.version")}
            </label>
            <input id="w-ver" dir="ltr" className="input font-mono" value={s.graphVersion} onChange={(e) => setS({ ...s, graphVersion: e.target.value.trim() })} disabled={demo} />
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            className="btn-primary"
            disabled={pending || demo}
            onClick={() =>
              start(async () => {
                const res = await saveWhatsAppSettings({ ...s, token, appSecret });
                setR(res);
                if (res.ok) {
                  setToken(undefined);
                  setAppSecret(undefined);
                  router.refresh();
                }
              })
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />} {t("common.save")}
          </button>
          <button className="btn-secondary" disabled={testing || !secrets.whatsappToken.set} onClick={() => startTest(async () => setTest(await testWhatsApp()))}>
            {testing && <Loader2 className="size-4 animate-spin" />} {t("settings.wa.test")}
          </button>
          <Notice r={r ?? test} />
        </div>
        {demoMode && <p className="hint mt-3">{t("settings.wa.readOnly")}</p>}
      </Section>

      <Section title={t("settings.wa.good")}>
        <ul className="list-disc space-y-1.5 ps-5 text-sm text-zinc-600">
          <li>{t("settings.wa.g1")}</li>
          <li>{t("settings.wa.g2")}</li>
          <li>{t("settings.wa.g3")}</li>
          <li>{t("settings.wa.g4")}</li>
        </ul>
      </Section>
    </>
  );
}

/* ---------------- Team ---------------- */

function TeamTab({ users, me, demo }: { users: TeamUser[]; me: { id: number; role: string }; demo: boolean }) {
  const { t, locale } = useT();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "agent" as "owner" | "agent" });
  const [r, setR] = useState<Result | null>(null);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [pwR, setPwR] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const owner = me.role === "owner";

  const act = (fn: () => Promise<Result>) =>
    start(async () => {
      const res = await fn();
      setR(res);
      if (res.ok) router.refresh();
    });

  return (
    <>
      <Section title={t("settings.team.members")} description={t("settings.team.membersSub")}>
        <ul className="divide-y divide-zinc-100">
          {users.map((u) => (
            <li key={u.id} className={clsx("flex flex-wrap items-center gap-3 py-3", !u.active && "opacity-50")}>
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold">{u.name.slice(0, 1)}</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {u.name} {u.id === me.id && <span className="text-zinc-400">{t("settings.team.you")}</span>}
                </p>
                <p className="truncate text-xs text-zinc-500">
                  {u.email} · {u.lastLoginAt ? t("settings.team.lastSeen", { t: timeAgo(u.lastLoginAt, locale) }) : t("settings.team.never")}
                </p>
              </div>
              {owner && !demo && u.id !== me.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select className="input w-28 py-1.5" value={u.role} onChange={(e) => act(() => updateUser(u.id, { role: e.target.value as "owner" | "agent" }))}>
                    <option value="owner">{t("role.owner")}</option>
                    <option value="agent">{t("role.agent")}</option>
                  </select>
                  <button
                    className="btn-ghost btn-sm"
                    onClick={() => {
                      const p = prompt(t("settings.team.resetPrompt", { name: u.name }));
                      if (p) act(() => updateUser(u.id, { password: p }));
                    }}
                  >
                    {t("settings.team.reset")}
                  </button>
                  <button className={u.active ? "btn-danger btn-sm" : "btn-secondary btn-sm"} onClick={() => act(() => updateUser(u.id, { active: !u.active }))}>
                    {u.active ? t("settings.team.disable") : t("settings.team.enable")}
                  </button>
                </div>
              ) : (
                <span className="badge bg-zinc-100 text-zinc-600">{t(u.role === "owner" ? "role.owner" : "role.agent")}</span>
              )}
            </li>
          ))}
        </ul>
        <Notice r={r} />
      </Section>

      {owner && (
        <Section title={t("settings.team.add")}>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                const res = await addUser(form);
                if (res.ok) setForm({ name: "", email: "", password: "", role: "agent" });
                return res;
              });
            }}
          >
            <input className="input" dir="auto" placeholder={t("settings.team.name")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={demo} />
            <input className="input" dir="ltr" type="email" placeholder={t("settings.team.email")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} disabled={demo} />
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              placeholder={t("settings.team.password")}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              disabled={demo}
            />
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "owner" | "agent" })} disabled={demo}>
              <option value="agent">{t("role.agent")}</option>
              <option value="owner">{t("role.owner")}</option>
            </select>
            <div className="sm:col-span-2">
              <button className="btn-primary" disabled={pending || demo}>
                {pending && <Loader2 className="size-4 animate-spin" />} {t("settings.team.addBtn")}
              </button>
              {demo && <span className="ms-3 text-xs text-zinc-500">{t("common.demoDisabled")}</span>}
            </div>
          </form>
        </Section>
      )}

      <Section title={t("settings.team.yourPassword")}>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await changeMyPassword(pw.current, pw.next);
              setPwR(res);
              if (res.ok) setPw({ current: "", next: "" });
            });
          }}
        >
          <input className="input w-full sm:w-56" type="password" autoComplete="current-password" placeholder={t("settings.team.current")} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} disabled={demo} />
          <input className="input w-full sm:w-56" type="password" autoComplete="new-password" placeholder={t("settings.team.new")} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} disabled={demo} />
          <button className="btn-secondary" disabled={pending || demo || !pw.current || !pw.next}>
            {t("settings.team.change")}
          </button>
        </form>
        <div className="mt-3">
          <Notice r={pwR} />
        </div>
      </Section>
    </>
  );
}
