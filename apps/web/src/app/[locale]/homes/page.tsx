import { schema } from "@poker/db";
import { asc, eq, isNull } from "@poker/db";
import { ChevronDown, Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { createHomeAction } from "@/app/actions/homes";
import { ChipRow } from "@/components/Chip";
import { ErrorNotice } from "@/components/ErrorNotice";
import { MoneyUnitFields } from "@/components/MoneyUnitFields";
import { Link } from "@/i18n/navigation";
import { localeNames, locales } from "@/i18n/routing";
import { requireUser, withUser } from "@/lib/session";

export default async function Homes({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const locale = await getLocale();
  const t = await getTranslations("homes");
  const th = await getTranslations("hq");
  const ts = await getTranslations("settings");
  const me = await requireUser();
  const tb = await getTranslations("billing");
  const { rows, plan } = await withUser(async (tx, user) => {
    const homes = await tx
      .select({ id: schema.homes.id, name: schema.homes.name, ownerId: schema.homes.ownerId, readOnly: schema.homes.readOnly })
      .from(schema.homes)
      .where(isNull(schema.homes.deletedAt))
      .orderBy(asc(schema.homes.createdAt));
    const [u] = await tx.select({ plan: schema.users.plan }).from(schema.users).where(eq(schema.users.id, user.id));
    const players = await tx
      .select({ id: schema.players.id, homeId: schema.players.homeId, name: schema.players.displayName, avatar: schema.players.avatar })
      .from(schema.players)
      .where(isNull(schema.players.mergedInto))
      .orderBy(asc(schema.players.displayName));
    const live = await tx.select({ homeId: schema.games.homeId }).from(schema.games).where(eq(schema.games.status, "live"));
    return {
      rows: homes.map((h) => ({
        ...h,
        mine: h.ownerId === user.id,
        players: players.filter((p) => p.homeId === h.id),
        live: live.some((g) => g.homeId === h.id),
      })),
      plan: u?.plan ?? "free",
    };
  });
  // The trigger enforces the limit; this only shows the upgrade note instead of the form.
  const owned = rows.filter((h) => h.mine).length;
  const atHomeLimit = owned >= (plan === "pro" ? 5 : 1);

  return (
    <>
      <h1>{t("title")}</h1>
      <ErrorNotice code={error} />
      {me.email && !me.emailVerified && (
        <div className="alert">
          {ts("verifyBanner")} <Link href="/settings">{ts("verifyBannerLink")}</Link>
        </div>
      )}
      {rows.length === 0 && <p className="empty">{t("empty")}</p>}
      <div className="home-grid">
        {rows.map((h) => (
          <Link key={h.id} href={`/homes/${h.id}`} className="felt home-tile">
            <span className="home-name">{h.name}</span>
            <span className="sub">
              {h.mine ? t("owner") : t("member")}
              {h.readOnly && ` (${t("readOnly")})`}
            </span>
            <span className="foot">
              <ChipRow players={h.players} max={6} size={36} />
              {h.live && <span className="crown">{th("liveNow")}</span>}
            </span>
          </Link>
        ))}
      </div>

      {atHomeLimit && plan === "free" && (
        <p className="alert" style={{ marginBlockStart: 24 }}>
          {t("limitReached")} <Link href="/pricing">{tb("upgradeLink")}</Link>
        </p>
      )}
      {!atHomeLimit && (
        <details className="fold" style={{ marginBlockStart: 24 }} open={rows.length === 0}>
          <summary>
            <Plus aria-hidden="true" />
            {t("create")}
            <ChevronDown className="caret" aria-hidden="true" />
          </summary>
          <div className="body">
            <form action={createHomeAction} className="stack" style={{ maxWidth: 680 }}>
              <label>
                {t("name")}
                <input name="name" required maxLength={60} autoComplete="off" />
              </label>
              <MoneyUnitFields />
              <label>
                {t("locale")}
                <select name="locale" defaultValue={locale}>
                  {locales.map((l) => (
                    <option key={l} value={l}>
                      {localeNames[l]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="checkbox">
                <input type="checkbox" name="requireConfirmation" /> {t("requireConfirmation")}
              </label>
              <div>
                <button className="btn large" type="submit">
                  {t("create")}
                </button>
              </div>
            </form>
          </div>
        </details>
      )}
    </>
  );
}
