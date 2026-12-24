import { gameSummaries, homeSettings, schema } from "@poker/db";
import { eq } from "@poker/db";
import { BookOpen, CalendarPlus, Coins, FileSpreadsheet, ScrollText, Search, Send, SlidersHorizontal, Spade, ChevronDown } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { houseRulesAction, moneySettingsAction } from "@/app/actions/homes";
import { homeOptionsAction } from "@/app/actions/ideas";
import { connectGroupAction, disconnectGroupAction } from "@/app/actions/telegram";
import { ErrorNotice } from "@/components/ErrorNotice";
import { MoneyUnitFields } from "@/components/MoneyUnitFields";
import { HomeHead } from "@/components/home/HomeHead";
import { Link } from "@/i18n/navigation";
import { formatAmount } from "@/lib/format";
import { withUser } from "@/lib/session";
import { telegramConfigured } from "@/telegram/instance";

/** The home's quieter corners: other sections, house rules and the host's settings. */
export default async function MorePage({ params, searchParams }: { params: Promise<{ homeId: string }>; searchParams: Promise<{ error?: string }> }) {
  const { homeId } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(homeId)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("hq");
  const th = await getTranslations("homes");
  const tm = await getTranslations("money");
  const tr = await getTranslations("rules");
  const ti = await getTranslations("ideas");
  const tt = await getTranslations("telegram");
  const ts = await getTranslations("stats");
  const tn = await getTranslations("nights");
  const tb = await getTranslations("besthand");
  const thi = await getTranslations("history");

  const data = await withUser(async (tx, user) => {
    const [home] = await tx.select().from(schema.homes).where(eq(schema.homes.id, homeId));
    if (!home) return null;
    const last = (await gameSummaries(tx, homeId)).find((g) => g.pot > 0);
    return { home, sample: last?.pot, canWrite: home.ownerId === user.id && !home.readOnly };
  });
  if (!data) notFound();
  const { home, canWrite, sample } = data;
  const settings = homeSettings(home.settings);
  const storyAvailable = !!process.env.ANTHROPIC_API_KEY;
  const base = `/homes/${home.id}`;
  const links = [
    { href: `${base}/history`, icon: Search, label: thi("browse") },
    { href: `${base}/nights`, icon: CalendarPlus, label: tn("title") },
    { href: `${base}/besthands`, icon: Spade, label: tb("title") },
    { href: `/rules?home=${home.id}`, icon: BookOpen, label: th("rules") },
    ...(canWrite ? [{ href: `${base}/import`, icon: FileSpreadsheet, label: ts("import") }] : []),
  ];

  return (
    <>
      <HomeHead homeId={home.id} active="more" />
      <ErrorNotice code={error} />
      <h1 className="sr-only">{t("tabMore")}</h1>
      <ul className="link-list" style={{ marginBlockEnd: 24 }}>
        {links.map(({ href, icon: Icon, label }) => (
          <li key={href}>
            <Link href={href}>
              <Icon aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
      </ul>

      {canWrite && (
        <details className="fold" id="money" open>
          <summary>
            <Coins aria-hidden="true" />
            {th("moneyTitle")}
            <span className="badge">{formatAmount(200 * home.unitDivisor, home, locale)}</span>
            <ChevronDown className="caret" aria-hidden="true" />
          </summary>
          <form action={moneySettingsAction} className="body stack">
            <input type="hidden" name="homeId" value={home.id} />
            <MoneyUnitFields home={{ currency: home.currency, unitSuffix: home.unitSuffix, unitDivisor: home.unitDivisor }} sample={sample} />
            <p className="small muted">{th("moneyNote")}</p>
            <button className="btn" type="submit" aria-label={`${th("moneySave")}: ${tm("unit")}`}>
              {th("moneySave")}
            </button>
          </form>
        </details>
      )}

      <details className="fold" id="rules" open={!canWrite}>
        <summary>
          <ScrollText aria-hidden="true" />
          {tr("houseTitle")}
          <ChevronDown className="caret" aria-hidden="true" />
        </summary>
        <div className="body">
          {canWrite ? (
            <form action={houseRulesAction} className="stack">
              <input type="hidden" name="homeId" value={home.id} />
              <label>
                {tr("houseEdit")}
                <textarea name="houseRules" defaultValue={home.houseRules} maxLength={2000} rows={5} />
              </label>
              <p className="small muted">{tr("houseHint")}</p>
              <button className="btn" type="submit">
                {tr("houseSave")}
              </button>
            </form>
          ) : home.houseRules ? (
            <p className="house-rules">{home.houseRules}</p>
          ) : (
            <p className="muted">{tr("houseNone")}</p>
          )}
        </div>
      </details>

      {canWrite && (
        <details className="fold" id="options">
          <summary>
            <SlidersHorizontal aria-hidden="true" />
            {ti("optionsTitle")}
            <ChevronDown className="caret" aria-hidden="true" />
          </summary>
          <form action={homeOptionsAction} className="body stack">
            <input type="hidden" name="homeId" value={home.id} />
            {(
              [
                ["goodPayerIndex", !!settings.goodPayerIndex, ti("optionGoodPayer"), ti("optionGoodPayerHint")],
                ["nightStory", !!settings.nightStory, ti("optionStory"), `${ti("optionStoryHint")} ${storyAvailable ? "" : ti("optionStoryOff")}`],
                ["requireConfirmation", home.requireConfirmation, th("requireConfirmationOption"), th("requireConfirmationHint")],
              ] as const
            ).map(([name, on, label, hint]) => (
              <label key={name} className="checkbox" style={{ alignItems: "flex-start", gap: 12 }}>
                <input type="checkbox" name={name} defaultChecked={on} style={{ marginBlockStart: 5 }} />
                <span>
                  {label}
                  <span className="small muted" style={{ display: "block" }}>
                    {hint}
                  </span>
                </span>
              </label>
            ))}
            <button className="btn" type="submit">
              {ti("saveOptions")}
            </button>
          </form>
        </details>
      )}

      {canWrite && telegramConfigured() && (
        <details className="fold" id="telegram">
          <summary>
            <Send aria-hidden="true" />
            {tt("groupTitle")}
            <ChevronDown className="caret" aria-hidden="true" />
          </summary>
          <div className="body stack">
            {home.telegramChatId ? (
              <>
                <p>{tt("groupLinked")}</p>
                <form action={disconnectGroupAction}>
                  <input type="hidden" name="homeId" value={home.id} />
                  <button className="btn secondary" type="submit">
                    {tt("disconnect")}
                  </button>
                </form>
              </>
            ) : (
              <>
                <p className="muted">{tt("groupNotLinked")}</p>
                <form action={connectGroupAction}>
                  <input type="hidden" name="homeId" value={home.id} />
                  <button className="btn" type="submit">
                    {tt("connectGroup")}
                  </button>
                </form>
                <p className="small muted">{tt("groupHint")}</p>
              </>
            )}
          </div>
        </details>
      )}
    </>
  );
}
