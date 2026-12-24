import "server-only";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { errorCode } from "./session";

/**
 * End a server action on `path`, with an error code for ErrorNotice when something went wrong.
 * `path` may carry a #section. The router treats a redirect to the page you are already on, plus a
 * #section, as a jump within it and keeps the old numbers, so the page is refreshed explicitly.
 */
export async function go(path: string, error?: string): Promise<never> {
  const locale = await getLocale();
  const [base, hash] = path.split("#");
  const sep = base!.includes("?") ? "&" : "?";
  refresh();
  return redirect({ href: `${error ? `${base}${sep}error=${error}` : base}${hash ? `#${hash}` : ""}`, locale });
}

/** Run a mutation; on a known failure go back to `path` with an error code. */
export async function attempt<T>(path: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof z.ZodError) return go(path, "INVALID");
    unstable_rethrow(e);
    return go(path, errorCode(e));
  }
}
