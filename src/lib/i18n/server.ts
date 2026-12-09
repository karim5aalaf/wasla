import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { isLocale, LOCALE_COOKIE, translator, type Locale } from "./core";

export const getLocale = cache(async (): Promise<Locale> => {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : "en";
});

export async function getT() {
  const locale = await getLocale();
  return { t: translator(locale), locale };
}
