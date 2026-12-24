import { Logo } from "@/components/Logo";

/** The felt band every printed report opens with: whose home, what it is, and its headline numbers. */
export function ReportBand({
  title,
  lines,
  figures,
}: {
  title: string;
  lines: string[];
  figures: { label: string; value: string; unit?: string }[];
}) {
  return (
    <header className="rp-band">
      <div className="rp-top">
        <div>
          <h1>{title}</h1>
          {lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
        <span className="rp-brand">
          <Logo />
          Poker Home
        </span>
      </div>
      <dl>
        {figures.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd className={f.value.length > 10 ? "num long" : "num"}>
              {f.value} {f.unit && <small>{f.unit}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </header>
  );
}
