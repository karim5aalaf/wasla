"use client";

import clsx from "clsx";
import { BookOpen, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteEntry, saveEntry } from "./actions";

type Category = "policy" | "faq" | "info";
interface Entry {
  id: number | null;
  title: string;
  content: string;
  category: Category;
  active: boolean;
}

const CAT: Record<Category, { label: string; cls: string }> = {
  policy: { label: "Policy", cls: "bg-violet-50 text-violet-700" },
  faq: { label: "FAQ", cls: "bg-sky-50 text-sky-700" },
  info: { label: "Store info", cls: "bg-zinc-100 text-zinc-700" },
};

const SUGGESTIONS = ["Returns & exchanges", "Delivery areas and times", "Payment methods", "Size guide", "Warranty", "Opening hours"];

export function KnowledgeEditor({ entries, chars }: { entries: Entry[]; chars: number }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Entry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      if (!editing) return;
      const r = await saveEntry(editing);
      if (!r.ok) return setError(r.error ?? "Could not save");
      setEditing(null);
      setError(null);
      router.refresh();
    });

  const remove = (e: Entry) => {
    if (!e.id || !confirm(`Delete "${e.title}"?`)) return;
    start(async () => {
      await deleteEntry(e.id!);
      router.refresh();
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm text-zinc-500">
            {entries.length} entries · {chars.toLocaleString()} characters used by the assistant
          </p>
          <button className="btn-primary" onClick={() => setEditing({ id: null, title: "", content: "", category: "faq", active: true })}>
            <Plus className="size-4" /> Add entry
          </button>
        </div>
        {entries.length === 0 && (
          <div className="card flex flex-col items-center gap-2 py-14 text-center text-sm text-zinc-500">
            <BookOpen className="size-8 text-zinc-300" />
            Write your store&apos;s policies so the assistant can answer questions about them.
          </div>
        )}
        {entries.map((e) => (
          <article key={e.id} className={clsx("card p-4", !e.active && "opacity-60")}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold">{e.title}</h3>
                  <span className={clsx("badge", CAT[e.category].cls)}>{CAT[e.category].label}</span>
                  {!e.active && <span className="badge bg-zinc-100 text-zinc-500">Off</span>}
                </div>
                <p dir="auto" className="mt-1.5 text-sm whitespace-pre-wrap text-zinc-600">{e.content}</p>
              </div>
              <button className="btn-ghost p-2" onClick={() => setEditing(e)} aria-label="Edit">
                <Pencil className="size-4" />
              </button>
              <button className="btn-ghost p-2 hover:text-red-600" onClick={() => remove(e)} aria-label="Delete">
                <Trash2 className="size-4" />
              </button>
            </div>
          </article>
        ))}
      </div>

      <aside className="order-first xl:sticky xl:top-6 xl:order-none xl:self-start">
        {editing ? (
          <div className="card space-y-4 p-5">
            <h2 className="font-semibold">{editing.id ? "Edit entry" : "New entry"}</h2>
            <div>
              <label className="label" htmlFor="k-title">Title</label>
              <input id="k-title" className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Returns & exchanges" />
              {!editing.id && !editing.title && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 hover:bg-zinc-200" onClick={() => setEditing({ ...editing, title: s })}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="label" htmlFor="k-content">Content</label>
              <textarea
                id="k-content"
                dir="auto"
                rows={8}
                className="input"
                value={editing.content}
                onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                placeholder="Write it the way you'd explain it to a new employee. Arabic or English."
              />
            </div>
            <div className="flex items-center gap-4">
              <select className="input w-40" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value as Category })}>
                <option value="policy">Policy</option>
                <option value="faq">FAQ</option>
                <option value="info">Store info</option>
              </select>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-brand-600" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
                Used by the AI
              </label>
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex gap-2">
              <button className="btn-primary flex-1" onClick={save} disabled={pending}>
                {pending && <Loader2 className="size-4 animate-spin" />} Save
              </button>
              <button className="btn-secondary" onClick={() => { setEditing(null); setError(null); }}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="card bg-brand-50/50 p-5 text-sm text-zinc-700">
            <h2 className="mb-2 font-semibold text-zinc-900">Tips</h2>
            <ul className="list-disc space-y-1.5 pl-4">
              <li>One topic per entry, written in plain words.</li>
              <li>Include numbers: days, fees, areas, hours.</li>
              <li>Say what the team handles, e.g. &quot;refunds are handled by the team&quot;: the assistant will hand those chats over.</li>
              <li>Changes apply to the next message, no restart needed.</li>
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
