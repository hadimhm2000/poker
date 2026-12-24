import { useLocale } from "next-intl";
import { formatNumber } from "@/lib/format";

/** A player as a poker chip: always the same colour for the same player, their emoji or first letters on it. */
export function Chip({ id, name, avatar, size = 40 }: { id: string; name: string; avatar?: string | null; size?: number }) {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return (
    <span className={`chip chip-${n % 6}${avatar ? " emoji" : ""}`} style={{ "--s": `${size}px` } as React.CSSProperties} aria-hidden="true">
      {avatar || [...name.trim()].slice(0, 2).join("") || "?"}
    </span>
  );
}

export function ChipRow({ players, max = 8, size = 40 }: { players: { id: string; name: string; avatar?: string | null }[]; max?: number; size?: number }) {
  const locale = useLocale();
  return (
    <span className="chip-row" style={{ "--s": `${size}px` } as React.CSSProperties}>
      {players.slice(0, max).map((p) => (
        <Chip key={p.id} {...p} size={size} />
      ))}
      {players.length > max && <span className="more num">{formatNumber(players.length - max, locale)}+</span>}
    </span>
  );
}
