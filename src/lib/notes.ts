import type { TKey, TParams } from "./i18n/core";

/** A system note stored as a translation key, so the dashboard shows it in each reader's language. */
export function note(k: TKey, p?: TParams): string {
  return JSON.stringify(p ? { k, p } : { k });
}
