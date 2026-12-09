"use client";

import { Loader2 } from "lucide-react";
import { useActionState } from "react";
import { useT } from "@/lib/i18n/client";
import { login, type LoginState } from "./actions";

export function LoginForm({ next, demo }: { next?: string; demo?: { email: string; password: string } }) {
  const { t } = useT();
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { email: demo?.email });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <div>
        <label className="label" htmlFor="email">
          {t("login.email")}
        </label>
        <input id="email" name="email" type="email" dir="ltr" autoComplete="username" required className="input" defaultValue={state.email} />
      </div>
      <div>
        <label className="label" htmlFor="password">
          {t("login.password")}
        </label>
        <input id="password" name="password" type="password" dir="ltr" autoComplete="current-password" required className="input" defaultValue={demo?.password} />
      </div>
      {state.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full py-2.5" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />} {t("login.submit")}
      </button>
    </form>
  );
}
