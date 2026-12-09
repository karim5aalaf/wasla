"use client";

import clsx from "clsx";
import { Bot, Copy, KeyRound, Loader2, MessageCircle, RefreshCw, Store, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AiProvider, AiSettings, SecretName, StoreSettings, WhatsAppSettings } from "@/lib/settings";
import { timeAgo } from "@/lib/format";
import {
  addUser,
  changeMyPassword,
  listModels,
  saveAiSettings,
  saveStoreSettings,
  saveWhatsAppSettings,
  testAi,
  testWhatsApp,
  updateUser,
  type Result,
} from "./actions";

type Secrets = Record<SecretName, { set: boolean; fromEnv: boolean; last4: string }>;
interface TeamUser {
  id: number;
  name: string;
  email: string;
  role: "owner" | "agent";
  active: boolean;
  lastLoginAt: number | null;
}

const TABS = [
  { id: "store", label: "Store", icon: Store },
  { id: "ai", label: "AI assistant", icon: Bot },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "team", label: "Team", icon: Users },
];

function Notice({ r }: { r: Result | null }) {
  if (!r) return null;
  return <p className={clsx("rounded-lg px-3 py-2 text-sm", r.ok ? "bg-brand-50 text-brand-800" : "bg-red-50 text-red-700")}>{r.message}</p>;
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 mb-4 text-sm text-zinc-500">{description}</p>}
      {!description && <div className="mb-4" />}
      {children}
    </section>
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
  const [tab, setTab] = useState(TABS.some((t) => t.id === props.initialTab) ? props.initialTab : "store");
  const go = (id: string) => {
    setTab(id);
    window.history.replaceState(null, "", `/dashboard/settings?tab=${id}`);
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
      <nav className="flex gap-1 overflow-x-auto lg:flex-col">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => go(t.id)}
            className={clsx(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap",
              tab === t.id ? "bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-100",
            )}
          >
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </nav>
      <div className="max-w-3xl space-y-6">
        {tab === "store" && <StoreTab initial={props.store} />}
        {tab === "ai" && <AiTab initial={props.ai} secrets={props.secrets} demo={props.demo} />}
        {tab === "whatsapp" && (
          <WhatsAppTab initial={props.whatsapp} secrets={props.secrets} webhookUrl={props.webhookUrl} publicUrlSet={props.publicUrlSet} demo={props.demo} />
        )}
        {tab === "team" && <TeamTab users={props.users} me={props.me} demo={props.demo} />}
      </div>
    </div>
  );
}

/* ---------------- Store ---------------- */

function StoreTab({ initial }: { initial: StoreSettings }) {
  const [s, setS] = useState(initial);
  const [r, setR] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof StoreSettings>(k: K, v: StoreSettings[K]) => setS({ ...s, [k]: v });
  return (
    <Section title="Store details" description="The assistant uses these facts when talking to customers.">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setR(await saveStoreSettings(s)));
        }}
      >
        <div>
          <label className="label" htmlFor="s-name">Store name</label>
          <input id="s-name" className="input" value={s.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-cur">Currency</label>
          <input id="s-cur" className="input uppercase" maxLength={3} value={s.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
          <p className="hint">3-letter code: USD, EGP, SAR, AED…</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="s-desc">About the store</label>
          <textarea id="s-desc" rows={3} className="input" value={s.description} onChange={(e) => set("description", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-fee">Delivery fee</label>
          <input id="s-fee" type="number" min={0} step="0.01" className="input" value={s.shippingFee} onChange={(e) => set("shippingFee", Number(e.target.value))} />
        </div>
        <div>
          <label className="label" htmlFor="s-free">Free delivery from</label>
          <input
            id="s-free"
            type="number"
            min={0}
            step="0.01"
            className="input"
            placeholder="No free delivery"
            value={s.freeShippingOver ?? ""}
            onChange={(e) => set("freeShippingOver", e.target.value === "" ? null : Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label" htmlFor="s-time">Delivery time</label>
          <input id="s-time" className="input" value={s.deliveryTime} onChange={(e) => set("deliveryTime", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-ships">Delivers to</label>
          <input id="s-ships" className="input" value={s.shipsTo} onChange={(e) => set("shipsTo", e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="s-pay">Payment methods</label>
          <input id="s-pay" className="input" value={s.paymentMethods} onChange={(e) => set("paymentMethods", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-phone">Contact phone</label>
          <input id="s-phone" className="input" value={s.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-web">Website</label>
          <input id="s-web" className="input" value={s.website} onChange={(e) => set("website", e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="s-tz">Time zone</label>
          <input id="s-tz" className="input" value={s.timezone} onChange={(e) => set("timezone", e.target.value)} />
          <p className="hint">e.g. Africa/Cairo, Asia/Riyadh, Asia/Dubai</p>
        </div>
        <div className="flex items-end gap-3 sm:col-span-2">
          <button className="btn-primary" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />} Save
          </button>
          <Notice r={r} />
        </div>
      </form>
    </Section>
  );
}

/* ---------------- AI ---------------- */

const PROVIDERS: { id: AiProvider; label: string; secret: SecretName; keyUrl: string; note: string }[] = [
  { id: "claude", label: "Claude (Anthropic)", secret: "anthropicKey", keyUrl: "https://console.anthropic.com/settings/keys", note: "Best at following store rules and Arabic dialects." },
  { id: "openai", label: "OpenAI", secret: "openaiKey", keyUrl: "https://platform.openai.com/api-keys", note: "GPT models." },
  { id: "gemini", label: "Google Gemini", secret: "geminiKey", keyUrl: "https://aistudio.google.com/apikey", note: "Has a free tier, good for testing." },
];

function AiTab({ initial, secrets, demo }: { initial: AiSettings; secrets: Secrets; demo: boolean }) {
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
      <Section title="Assistant" description="Switch the assistant off to send every chat to your team.">
        <div className="space-y-4">
          <label className="flex items-center gap-3">
            <input type="checkbox" className="size-4 accent-brand-600" checked={s.enabled} onChange={(e) => set("enabled", e.target.checked)} />
            <span className="text-sm font-medium">AI assistant answers customers</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="a-name">Name</label>
              <input id="a-name" className="input" value={s.assistantName} onChange={(e) => set("assistantName", e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="a-tone">Tone</label>
              <select id="a-tone" className="input" value={s.tone} onChange={(e) => set("tone", e.target.value as AiSettings["tone"])}>
                <option value="friendly">Friendly</option>
                <option value="professional">Professional</option>
                <option value="playful">Playful</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="a-lang">Language</label>
              <select id="a-lang" className="input" value={s.language} onChange={(e) => set("language", e.target.value as AiSettings["language"])}>
                <option value="auto">Same as the customer</option>
                <option value="ar">Always Arabic</option>
                <option value="en">Always English</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="a-greet">Greeting (optional)</label>
            <input id="a-greet" dir="auto" className="input" value={s.greeting} onChange={(e) => set("greeting", e.target.value)} placeholder="Hi! Welcome to our store 👋 How can I help?" />
          </div>
          <div>
            <label className="label" htmlFor="a-ins">Extra instructions (optional)</label>
            <textarea
              id="a-ins"
              dir="auto"
              rows={4}
              className="input"
              value={s.instructions}
              onChange={(e) => set("instructions", e.target.value)}
              placeholder="e.g. Always suggest a matching accessory. Never offer discounts."
            />
          </div>
          <label className="flex items-center gap-3">
            <input type="checkbox" className="size-4 accent-brand-600" checked={s.handoffOnRequest} onChange={(e) => set("handoffOnRequest", e.target.checked)} />
            <span className="text-sm">Hand the chat to the team as soon as a customer asks for a person</span>
          </label>
        </div>
      </Section>

      <Section title="AI provider" description="Choose which AI powers the assistant. Your key is encrypted before it is saved.">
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
              className={clsx(
                "rounded-lg border p-3 text-left",
                s.provider === p.id ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500" : "border-zinc-200 hover:bg-zinc-50",
              )}
            >
              <p className="text-sm font-semibold">{p.label}</p>
              <p className="mt-0.5 text-xs text-zinc-500">{p.note}</p>
              <p className={clsx("mt-2 text-xs font-medium", secrets[p.secret].set ? "text-brand-700" : "text-zinc-400")}>
                {secrets[p.secret].set ? `Key saved ••••${secrets[p.secret].last4}` : "No key yet"}
              </p>
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="a-key">
              <KeyRound className="mr-1 inline size-3.5" /> {prov.label} API key
            </label>
            <input
              id="a-key"
              type="password"
              autoComplete="off"
              className="input font-mono"
              disabled={demo || status.fromEnv}
              placeholder={status.fromEnv ? "Set by environment variable" : status.set ? `Saved (••••${status.last4}). Paste to replace` : "Paste your key"}
              value={keys[s.provider] ?? ""}
              onChange={(e) => setKeys({ ...keys, [s.provider]: e.target.value })}
            />
            <p className="hint">
              {demo ? (
                "Keys can't be changed in the public demo."
              ) : (
                <>
                  Get one at{" "}
                  <a href={prov.keyUrl} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                    {new URL(prov.keyUrl).host}
                  </a>
                  {status.set && !status.fromEnv && (
                    <>
                      {" · "}
                      <button type="button" className="text-red-600 underline" onClick={() => setKeys({ ...keys, [s.provider]: "" })}>
                        remove saved key
                      </button>
                    </>
                  )}
                </>
              )}
            </p>
            {keys[s.provider] === "" && <p className="mt-1 text-xs text-red-600">The saved key will be removed when you save.</p>}
          </div>
          <div>
            <label className="label" htmlFor="a-model">Model</label>
            <div className="flex gap-2">
              <input
                id="a-model"
                list="model-list"
                className="input font-mono"
                value={s.models[s.provider]}
                onChange={(e) => set("models", { ...s.models, [s.provider]: e.target.value })}
              />
              <button
                type="button"
                className="btn-secondary px-2.5"
                title="Load the models your key can use"
                disabled={loading || !status.set}
                onClick={() =>
                  startLoad(async () => {
                    const res = await listModels(s.provider);
                    if (res.ok) setModels(res.models);
                    else setTest({ ok: false, message: res.message ?? "Could not load models" });
                  })
                }
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              </button>
            </div>
            <datalist id="model-list">{models?.map((m) => <option key={m} value={m} />)}</datalist>
            <p className="hint">{models ? `${models.length} models available. Click the field to pick one.` : "Save your key, then press ↻ to list the models it can use."}</p>
          </div>
          <div className="sm:col-start-2">
            <label className="label" htmlFor="a-backup">Backup model (optional)</label>
            <input
              id="a-backup"
              list="model-list"
              className="input font-mono"
              placeholder="None"
              value={s.backupModels[s.provider]}
              onChange={(e) => set("backupModels", { ...s.backupModels, [s.provider]: e.target.value })}
            />
            <p className="hint">Used automatically when the main model is busy or over its limit, so customers still get an answer.</p>
          </div>
        </div>

        <div className="mt-4">
          <label className="label" htmlFor="a-hist">Conversation memory</label>
          <div className="flex items-center gap-3">
            <input
              id="a-hist"
              type="range"
              min={4}
              max={100}
              step={2}
              value={s.historyMessages}
              onChange={(e) => set("historyMessages", Number(e.target.value))}
              className="w-60 accent-brand-600"
            />
            <span className="text-sm text-zinc-600">last {s.historyMessages} messages</span>
          </div>
          <p className="hint">More memory means better context but higher AI cost per reply.</p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-secondary"
            disabled={testing || !status.set}
            onClick={() => startTest(async () => setTest(await testAi(s.provider, s.models[s.provider])))}
          >
            {testing && <Loader2 className="size-4 animate-spin" />} Test connection
          </button>
          <Notice r={test} />
        </div>
      </Section>

      <div className="flex items-center gap-3">
        <button className="btn-primary" onClick={save} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} Save AI settings
        </button>
        <Notice r={r} />
      </div>
    </>
  );
}

/* ---------------- WhatsApp ---------------- */

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex gap-2">
        <input readOnly className="input bg-zinc-50 font-mono text-xs" value={value} />
        <button
          type="button"
          className="btn-secondary px-2.5"
          onClick={() => {
            navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Copy className="size-4" />
          <span className="sr-only">Copy</span>
        </button>
      </div>
      {copied && <p className="hint text-brand-700">Copied</p>}
    </div>
  );
}

function WhatsAppTab({
  initial,
  secrets,
  webhookUrl,
  publicUrlSet,
  demo,
}: {
  initial: WhatsAppSettings;
  secrets: Secrets;
  webhookUrl: string;
  publicUrlSet: boolean;
  demo: boolean;
}) {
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
        <span className={clsx("size-2.5 rounded-full", connected ? "bg-brand-500" : "bg-amber-500")} />
        <p className="text-sm">
          {connected ? (
            <>
              <strong>Ready.</strong> Save the webhook below in Meta, then message your number to test.
            </>
          ) : (
            <>
              <strong>Not connected yet.</strong> Until then you can test everything in <em>Try the assistant</em>.
            </>
          )}
        </p>
      </div>

      <Section title="1. Webhook" description="In Meta for Developers: WhatsApp → Configuration → Webhook → Edit. Paste these two values, then subscribe to the “messages” field.">
        <div className="space-y-4">
          <CopyField label="Callback URL" value={webhookUrl} />
          {!publicUrlSet && webhookUrl.includes("localhost") && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Meta can&apos;t reach <code>localhost</code>. Put the app online (or use a tunnel such as Cloudflare Tunnel) and set <code>PUBLIC_URL</code>.
            </p>
          )}
          <div>
            <label className="label" htmlFor="w-verify">Verify token</label>
            <div className="flex gap-2">
              <input id="w-verify" className="input font-mono" value={s.verifyToken} onChange={(e) => setS({ ...s, verifyToken: e.target.value })} disabled={demo} />
              <button
                type="button"
                className="btn-secondary"
                disabled={demo}
                onClick={() => setS({ ...s, verifyToken: `wasla-${crypto.randomUUID().slice(0, 13)}` })}
              >
                Generate
              </button>
            </div>
            <p className="hint">Any secret word. Save here first, then paste the same word in Meta.</p>
          </div>
        </div>
      </Section>

      <Section title="2. Phone number and keys" description="From WhatsApp → API Setup, and App settings → Basic in your Meta app.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="w-pid">Phone number ID</label>
            <input id="w-pid" className="input font-mono" value={s.phoneNumberId} onChange={(e) => setS({ ...s, phoneNumberId: e.target.value.trim() })} disabled={demo} />
          </div>
          <div>
            <label className="label" htmlFor="w-num">Display number</label>
            <input id="w-num" className="input" placeholder="+20 10 0000 0000" value={s.displayNumber} onChange={(e) => setS({ ...s, displayNumber: e.target.value })} disabled={demo} />
          </div>
          <div>
            <label className="label" htmlFor="w-token">Access token</label>
            <input
              id="w-token"
              type="password"
              autoComplete="off"
              className="input font-mono"
              disabled={demo || secrets.whatsappToken.fromEnv}
              placeholder={secrets.whatsappToken.fromEnv ? "Set by environment variable" : secrets.whatsappToken.set ? `Saved (••••${secrets.whatsappToken.last4})` : "Permanent system-user token"}
              value={token ?? ""}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="w-secret">App secret</label>
            <input
              id="w-secret"
              type="password"
              autoComplete="off"
              className="input font-mono"
              disabled={demo || secrets.whatsappAppSecret.fromEnv}
              placeholder={secrets.whatsappAppSecret.fromEnv ? "Set by environment variable" : secrets.whatsappAppSecret.set ? `Saved (••••${secrets.whatsappAppSecret.last4})` : "Used to verify messages come from Meta"}
              value={appSecret ?? ""}
              onChange={(e) => setAppSecret(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="w-ver">Graph API version</label>
            <input id="w-ver" className="input font-mono" value={s.graphVersion} onChange={(e) => setS({ ...s, graphVersion: e.target.value.trim() })} disabled={demo} />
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
            {pending && <Loader2 className="size-4 animate-spin" />} Save
          </button>
          <button className="btn-secondary" disabled={testing || !secrets.whatsappToken.set} onClick={() => startTest(async () => setTest(await testWhatsApp()))}>
            {testing && <Loader2 className="size-4 animate-spin" />} Test connection
          </button>
          <Notice r={r ?? test} />
        </div>
        {demo && <p className="hint mt-3">WhatsApp settings are read-only in the public demo.</p>}
      </Section>

      <Section title="Good to know">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-zinc-600">
          <li>Replies to customers who message you are free (Meta “service conversations”).</li>
          <li>WhatsApp only allows normal replies within 24 hours of the customer&apos;s last message. After that, order updates are marked “not delivered” in the inbox.</li>
          <li>Use a permanent system-user token: the temporary one from API Setup expires after 24 hours.</li>
          <li>The phone number must not be registered in the WhatsApp or WhatsApp Business app.</li>
        </ul>
      </Section>
    </>
  );
}

/* ---------------- Team ---------------- */

function TeamTab({ users, me, demo }: { users: TeamUser[]; me: { id: number; role: string }; demo: boolean }) {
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
      <Section title="Team members" description="Owners manage settings and the team. Agents answer chats and handle orders.">
        <ul className="divide-y divide-zinc-100">
          {users.map((u) => (
            <li key={u.id} className={clsx("flex flex-wrap items-center gap-3 py-3", !u.active && "opacity-50")}>
              <div className="flex size-9 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold">{u.name.slice(0, 1)}</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {u.name} {u.id === me.id && <span className="text-zinc-400">(you)</span>}
                </p>
                <p className="text-xs text-zinc-500">
                  {u.email} · {u.lastLoginAt ? `last seen ${timeAgo(u.lastLoginAt)}` : "never signed in"}
                </p>
              </div>
              {owner && !demo && u.id !== me.id ? (
                <>
                  <select className="input w-28 py-1.5" value={u.role} onChange={(e) => act(() => updateUser(u.id, { role: e.target.value as "owner" | "agent" }))}>
                    <option value="owner">Owner</option>
                    <option value="agent">Agent</option>
                  </select>
                  <button
                    className="btn-ghost btn-sm"
                    onClick={() => {
                      const p = prompt(`New password for ${u.name} (at least 8 characters):`);
                      if (p) act(() => updateUser(u.id, { password: p }));
                    }}
                  >
                    Reset password
                  </button>
                  <button className={u.active ? "btn-danger btn-sm" : "btn-secondary btn-sm"} onClick={() => act(() => updateUser(u.id, { active: !u.active }))}>
                    {u.active ? "Disable" : "Enable"}
                  </button>
                </>
              ) : (
                <span className="badge bg-zinc-100 text-zinc-600 capitalize">{u.role}</span>
              )}
            </li>
          ))}
        </ul>
        <Notice r={r} />
      </Section>

      {owner && (
        <Section title="Add a team member">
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
            <input className="input" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={demo} />
            <input className="input" type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} disabled={demo} />
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              placeholder="Password (8+ characters)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              disabled={demo}
            />
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "owner" | "agent" })} disabled={demo}>
              <option value="agent">Agent</option>
              <option value="owner">Owner</option>
            </select>
            <div className="sm:col-span-2">
              <button className="btn-primary" disabled={pending || demo}>
                {pending && <Loader2 className="size-4 animate-spin" />} Add member
              </button>
              {demo && <span className="ml-3 text-xs text-zinc-500">Disabled in the public demo.</span>}
            </div>
          </form>
        </Section>
      )}

      <Section title="Your password">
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
          <input className="input w-56" type="password" autoComplete="current-password" placeholder="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} disabled={demo} />
          <input className="input w-56" type="password" autoComplete="new-password" placeholder="New password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} disabled={demo} />
          <button className="btn-secondary" disabled={pending || demo || !pw.current || !pw.next}>
            Change password
          </button>
        </form>
        <div className="mt-3">
          <Notice r={pwR} />
        </div>
      </Section>
    </>
  );
}
