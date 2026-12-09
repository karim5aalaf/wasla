"use client";

import clsx from "clsx";
import { BookOpen, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TKey } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";
import { deleteEntry, saveEntry, type EntryInput } from "./actions";

type Category = EntryInput["category"];

const CAT: Record<Category, { label: TKey; cls: string }> = {
  policy: { label: "kb.cat.policy", cls: "bg-violet-50 text-violet-700" },
  faq: { label: "kb.cat.faq", cls: "bg-sky-50 text-sky-700" },
  info: { label: "kb.cat.info", cls: "bg-zinc-100 text-zinc-700" },
};

const SUGGESTIONS: TKey[] = ["kb.s1", "kb.s2", "kb.s3", "kb.s4", "kb.s5", "kb.s6"];

export function KnowledgeEditor({ entries, chars }: { entries: EntryInput[]; chars: number }) {
  const { t } = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<EntryInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      if (!editing) return;
      const r = await saveEntry(editing);
      if (!r.ok) return setError(r.error ?? t("common.somethingWrong"));
      setEditing(null);
      setError(null);
      router.refresh();
    });

  const remove = (e: EntryInput) => {
    if (!e.id || !confirm(t("kb.confirmDelete", { title: e.title }))) return;
    start(async () => {
      await deleteEntry(e.id!);
      router.refresh();
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-zinc-500">{t("kb.count", { n: entries.length, c: chars.toLocaleString("en-US") })}</p>
          <button className="btn-primary" onClick={() => setEditing({ id: null, title: "", content: "", category: "faq", active: true })}>
            <Plus className="size-4" /> {t("kb.add")}
          </button>
        </div>
        {entries.length === 0 && (
          <div className="card flex flex-col items-center gap-2 py-14 text-center text-sm text-zinc-500">
            <BookOpen className="size-8 text-zinc-300" />
            {t("kb.empty")}
          </div>
        )}
        {entries.map((e) => (
          <article key={e.id} className={clsx("card p-4", !e.active && "opacity-60")}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 dir="auto" className="font-semibold">
                    {e.title}
                  </h3>
                  <span className={clsx("badge", CAT[e.category].cls)}>{t(CAT[e.category].label)}</span>
                  {!e.active && <span className="badge bg-zinc-100 text-zinc-500">{t("kb.off")}</span>}
                </div>
                <p dir="auto" className="mt-1.5 text-sm whitespace-pre-wrap text-zinc-600">
                  {e.content}
                </p>
              </div>
              <button className="btn-ghost p-2" onClick={() => setEditing(e)} aria-label={t("kb.edit")}>
                <Pencil className="size-4" />
              </button>
              <button className="btn-ghost p-2 hover:text-red-600" onClick={() => remove(e)} aria-label={t("common.delete")}>
                <Trash2 className="size-4" />
              </button>
            </div>
          </article>
        ))}
      </div>

      <aside className="order-first xl:sticky xl:top-6 xl:order-none xl:self-start">
        {editing ? (
          <div className="card space-y-4 p-5">
            <h2 className="font-semibold">{editing.id ? t("kb.edit") : t("kb.new")}</h2>
            <div>
              <label className="label" htmlFor="k-title">
                {t("kb.f.title")}
              </label>
              <input id="k-title" dir="auto" className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder={t("kb.f.titlePlaceholder")} />
              {!editing.id && !editing.title && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 hover:bg-zinc-200" onClick={() => setEditing({ ...editing, title: t(s) })}>
                      {t(s)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="label" htmlFor="k-content">
                {t("kb.f.content")}
              </label>
              <textarea
                id="k-content"
                dir="auto"
                rows={8}
                className="input"
                value={editing.content}
                onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                placeholder={t("kb.f.contentPlaceholder")}
              />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <select className="input w-40" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value as Category })}>
                <option value="policy">{t("kb.cat.policy")}</option>
                <option value="faq">{t("kb.cat.faq")}</option>
                <option value="info">{t("kb.cat.info")}</option>
              </select>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-brand-600" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
                {t("kb.used")}
              </label>
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex gap-2">
              <button className="btn-primary flex-1" onClick={save} disabled={pending}>
                {pending && <Loader2 className="size-4 animate-spin" />} {t("common.save")}
              </button>
              <button
                className="btn-secondary"
                onClick={() => {
                  setEditing(null);
                  setError(null);
                }}
              >
                {t("common.cancel")}
              </button>
            </div>
          </div>
        ) : (
          <div className="card bg-brand-50/50 p-5 text-sm text-zinc-700">
            <h2 className="mb-2 font-semibold text-zinc-900">{t("kb.tips")}</h2>
            <ul className="list-disc space-y-1.5 ps-4">
              <li>{t("kb.tip1")}</li>
              <li>{t("kb.tip2")}</li>
              <li>{t("kb.tip3")}</li>
              <li>{t("kb.tip4")}</li>
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
