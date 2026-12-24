import { schema, sql } from "@poker/db";
import { eq } from "@poker/db";
import { CalendarDays, ChartNoAxesColumn, Ellipsis, HandCoins, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { withUser } from "@/lib/session";

export type HomeTab = "games" | "debts" | "players" | "stats" | "more";

/**
 * The felt every page of a home stands on: its name and its five sections. `children` is what is
 * happening now (the overview puts tonight's game here).
 */
export async function HomeHead({ homeId, active, children }: { homeId: string; active: HomeTab; children?: React.ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslations("hq");
  const th = await getTranslations("homes");
  const data = await withUser(async (tx, user) => {
    const [home] = await tx.select({ name: schema.homes.name, ownerId: schema.homes.ownerId }).from(schema.homes).where(eq(schema.homes.id, homeId));
    const [open] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.openDebts)
      .where(eq(schema.openDebts.homeId, homeId));
    return home && { name: home.name, mine: home.ownerId === user.id, open: open?.n ?? 0 };
  });
  if (!data) return null;
  const base = `/homes/${homeId}`;
  const tabs = [
    { key: "games", href: base, icon: CalendarDays, label: t("tabGames") },
    { key: "debts", href: `${base}/debts`, icon: HandCoins, label: t("tabDebts"), count: data.open },
    { key: "players", href: `${base}/players`, icon: Users, label: t("tabPlayers") },
    { key: "stats", href: `${base}/stats`, icon: ChartNoAxesColumn, label: t("tabStats") },
    { key: "more", href: `${base}/more`, icon: Ellipsis, label: t("tabMore") },
  ] as const;
  const overview = active === "games";
  return (
    <header className="home-head">
      {overview ? (
        <h1 className="home-name">{data.name}</h1>
      ) : (
        <Link href={base} className="home-name">
          {data.name}
        </Link>
      )}
      <p className="sub">{data.mine ? th("owner") : th("member")}</p>
      {children}
      <nav className="home-tabs" aria-label={t("sections")}>
        {tabs.map(({ key, href, icon: Icon, label, ...rest }) => (
          <Link key={key} href={href} aria-current={key === active ? "page" : undefined}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
            {"count" in rest && rest.count > 0 && <span className="count num">{new Intl.NumberFormat(locale).format(rest.count)}</span>}
          </Link>
        ))}
      </nav>
    </header>
  );
}
