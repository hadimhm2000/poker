import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Chip } from "@/components/Chip";
import { type HomeMoney, formatAmount, formatDate, formatNumber } from "@/lib/format";
import { ReportBand } from "./ReportBand";

interface Person {
  id: string;
  name: string;
  avatar?: string | null;
}

/** The unpaid debts on paper: who pays whom, where to, and a box to tick when it is done. */
export async function DebtsReport({
  home,
  debts,
  balance,
}: {
  home: HomeMoney & { name: string };
  debts: { id: string; from: Person; to: Person; amount: number; original: number; gameNumber: number | null; payTo?: string }[];
  /** Owed to each person minus what they owe, highest first. */
  balance: { person: Person; net: number }[];
}) {
  const locale = await getLocale();
  const t = await getTranslations("homes");
  const tg = await getTranslations("game");
  const ti = await getTranslations("ideas");
  const tq = await getTranslations("hq");
  const tr = await getTranslations("report");
  const num = (n: number) => formatNumber(n, locale);
  const money = (n: number, signed = false) => formatAmount(n, home, locale, signed);
  const total = debts.reduce((a, d) => a + d.amount, 0);
  return (
    <article className="report print-only">
      <ReportBand
        title={home.name}
        lines={[t("debtsSheetTitle"), formatDate(new Date(), locale)]}
        figures={[
          { label: t("debtsTotal"), value: money(total) },
          { label: t("ledger"), value: num(debts.length) },
        ]}
      />
      <section>
        {debts.map((d) => (
          <div key={d.id} className="rp-debt">
            <span className="rp-who">
              <Chip {...d.from} size={32} />
              {d.from.name}
            </span>
            <ArrowLeft className="ltr:rotate-180" role="img" aria-label={tg("pays", { from: d.from.name, to: d.to.name })} />
            <span className="rp-who">
              <Chip {...d.to} size={32} />
              <span>
                {d.to.name}
                {d.payTo && (
                  <small>
                    <bdi>{d.payTo}</bdi>
                  </small>
                )}
              </span>
            </span>
            <span className="sum num">
              {money(d.amount)}
              <small>
                {d.amount !== d.original && <>{ti("ofOriginal", { original: money(d.original) })} </>}
                {d.gameNumber !== null && tg("title", { number: num(d.gameNumber) })}
              </small>
            </span>
            <span className="rp-tick">{tr("paid")}</span>
          </div>
        ))}
      </section>
      <section className="keep">
        <h2>
          {tq("balances")}
          <small>{tq("balancesHint")}</small>
        </h2>
        <div className="rp-grid">
          {balance.map(({ person, net }) => (
            <div key={person.id} className="rp-badge">
              <Chip {...person} size={30} />
              <span>
                <strong>{person.name}</strong>
                <small className={`num ${net > 0 ? "win" : net < 0 ? "loss" : ""}`}>{money(net, true)}</small>
              </span>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}
