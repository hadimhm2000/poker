"use client";

import { Check, Ellipsis, Minus, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { type HomeMoney, formatAmount, parseAmount, toInputValue } from "@/lib/format";
import { fullAmount } from "@/lib/money-units";

// ---------------------------------------------------------------- live refresh

/** Re-renders the page whenever the game changes on the server (Server-Sent Events). */
export function LiveRefresh({ gameId }: { gameId: string }) {
  const router = useRouter();
  const t = useTranslations("live");
  const [state, setState] = useState<"connecting" | "live" | "offline">("connecting");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const es = new EventSource(`/api/games/${gameId}/live`);
    es.onopen = () => setState("live");
    es.onerror = () => setState(navigator.onLine ? "connecting" : "offline");
    es.addEventListener("change", () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 100);
    });
    // Coming back online or to the tab: catch up on anything missed.
    const catchUp = () => router.refresh();
    const onVisible = () => document.visibilityState === "visible" && catchUp();
    window.addEventListener("online", catchUp);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      es.close();
      clearTimeout(timer);
      window.removeEventListener("online", catchUp);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [gameId, router]);

  return (
    <span className={`live-dot ${state}`} role="status" aria-live="polite">
      {t(`conn_${state}`)}
    </span>
  );
}

// ---------------------------------------------------------------- host change queue

export type QueuedOp =
  | { kind: "rebuy"; opKey: string; playerId: string; amount: number }
  | { kind: "deduct"; opKey: string; playerId: string; amount: number }
  | { kind: "cash_out"; opKey: string; playerId: string; amount: number | null }
  | { kind: "answer"; opKey: string; requestId: string; approve: boolean };

interface Queue {
  pending: QueuedOp[];
  enqueue: (op: QueuedOp) => void;
}

const QueueContext = createContext<Queue | null>(null);

const load = (key: string): QueuedOp[] => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const save = (key: string, ops: QueuedOp[]) => {
  try {
    if (ops.length) localStorage.setItem(key, JSON.stringify(ops));
    else localStorage.removeItem(key);
  } catch {}
};

/**
 * The host's changes go through a queue kept on the phone. On a weak connection they wait
 * and are sent in order when the connection is back; each carries a key so a resend after a
 * dropped answer is applied once.
 */
export function HostQueue({ gameId, children }: { gameId: string; children: React.ReactNode }) {
  const router = useRouter();
  const t = useTranslations("live");
  const te = useTranslations("errors");
  const key = `poker-ops:${gameId}`;
  const [pending, setPending] = useState<QueuedOp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const sending = useRef(false);
  const ops = useRef<QueuedOp[]>([]);

  const update = useCallback(
    (next: QueuedOp[]) => {
      ops.current = next;
      save(key, next);
      setPending(next);
    },
    [key],
  );

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    let changed = false;
    try {
      while (ops.current.length) {
        const op = ops.current[0]!;
        let res: Response;
        try {
          res = await fetch(`/api/games/${gameId}/ops`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(op),
            signal: AbortSignal.timeout(10_000),
          });
        } catch {
          setWaiting(true);
          break;
        }
        if (res.status >= 500 || res.status === 429) {
          setWaiting(true);
          break;
        }
        setWaiting(false);
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          setError(body.error ?? "ERROR");
        }
        update(ops.current.slice(1));
        changed = true;
      }
    } finally {
      sending.current = false;
      if (changed) router.refresh();
    }
  }, [gameId, router, update]);

  useEffect(() => {
    ops.current = load(key);
    setPending(ops.current);
    void flush();
    const retry = setInterval(() => ops.current.length && void flush(), 5000);
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => {
      clearInterval(retry);
      window.removeEventListener("online", online);
    };
  }, [key, flush]);

  const enqueue = useCallback(
    (op: QueuedOp) => {
      setError(null);
      update([...ops.current, op]);
      void flush();
    },
    [flush, update],
  );

  return (
    <QueueContext.Provider value={{ pending, enqueue }}>
      {pending.length > 0 && (
        <div className="alert" role="status">
          {waiting ? t("queued", { count: pending.length }) : t("sending", { count: pending.length })}
        </div>
      )}
      {error && (
        <div className="alert" role="alert">
          {te.has(error) ? te(error) : te("ERROR")}
        </div>
      )}
      {children}
    </QueueContext.Provider>
  );
}

function useQueue(): Queue {
  const q = useContext(QueueContext);
  if (!q) throw new Error("HostQueue missing");
  return q;
}

const newKey = () => {
  // crypto.randomUUID exists only in secure contexts (HTTPS or localhost). Hosts that
  // open the site over plain HTTP would get "crypto.randomUUID is not a function" on
  // every Rebuy+/Save tap, so fall back to getRandomValues (available everywhere).
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(b);
  } else {
    for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  }
  b[6] = (b[6]! & 0x0f) | 0x40; // UUID version 4
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0"));
  return [hex.slice(0, 4).join(""), hex.slice(4, 6).join(""), hex.slice(6, 8).join(""), hex.slice(8, 10).join(""), hex.slice(10).join("")].join("-");
};

/**
 * One seat of the host's table: a one-tap rebuy of the usual amount, the cash-out field, and (behind
 * the dots) any other amount to add or take off.
 */
export function HostEntryControls({
  playerId,
  name,
  defaultBuyIn,
  cashOut,
  home,
  children,
}: {
  playerId: string;
  name: string;
  defaultBuyIn: number;
  cashOut: number | null;
  home: HomeMoney;
  /** Shown with the extra amounts (taking an empty seat away). */
  children?: React.ReactNode;
}) {
  const t = useTranslations("game");
  const tt = useTranslations("table");
  const tl = useTranslations("live");
  const tm = useTranslations("money");
  const locale = useLocale();
  const { pending, enqueue } = useQueue();
  const [value, setValue] = useState(toInputValue(cashOut, home.unitDivisor));
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(defaultBuyIn <= 0);
  const [other, setOther] = useState("");
  const [otherInvalid, setOtherInvalid] = useState(false);
  const mine = pending.filter((o) => "playerId" in o && o.playerId === playerId);
  const waitingIn = mine.reduce((s, o) => (o.kind === "rebuy" ? s + o.amount : o.kind === "deduct" ? s - o.amount : s), 0);
  const waitingOut = mine.filter((o) => o.kind === "cash_out").at(-1);

  // A new value from the server (another device, or our own change arriving) replaces the field.
  const [synced, setSynced] = useState(cashOut);
  if (synced !== cashOut) {
    setSynced(cashOut);
    setValue(toInputValue(cashOut, home.unitDivisor));
  }
  const typed = value.trim() === "" ? null : parseAmount(value, home.unitDivisor);
  const changed = value.trim() !== toInputValue(cashOut, home.unitDivisor);
  const full = changed && typed ? (fullAmount(typed, home, locale) ?? formatAmount(typed, home, locale)) : null;
  const otherAmount = other.trim() === "" ? null : parseAmount(other, home.unitDivisor);
  const otherFull = otherAmount ? (fullAmount(otherAmount, home, locale) ?? formatAmount(otherAmount, home, locale)) : null;

  const change = (kind: "rebuy" | "deduct") => {
    if (!otherAmount || otherAmount <= 0) return setOtherInvalid(true);
    setOtherInvalid(false);
    enqueue({ kind, opKey: newKey(), playerId, amount: otherAmount });
    setOther("");
    if (defaultBuyIn > 0) setOpen(false);
  };
  const submitCashOut = (e: React.FormEvent) => {
    e.preventDefault();
    if (value.trim() !== "" && typed === null) return setInvalid(true);
    setInvalid(false);
    if (changed) enqueue({ kind: "cash_out", opKey: newKey(), playerId, amount: typed });
  };

  return (
    <div className="controls">
      <div className="rebuys">
        {defaultBuyIn > 0 ? (
          <button
            className="btn secondary"
            type="button"
            aria-label={`${tt("rebuyOf", { amount: formatAmount(defaultBuyIn, home, locale) })}: ${name}`}
            title={tt("rebuyOf", { amount: formatAmount(defaultBuyIn, home, locale) })}
            onClick={() => enqueue({ kind: "rebuy", opKey: newKey(), playerId, amount: defaultBuyIn })}
          >
            <Plus className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("rebuy")}</span>
          </button>
        ) : (
          <span />
        )}
        <button className="btn secondary icon-btn" type="button" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`${tt("other")}: ${name}`}>
          <Ellipsis aria-hidden="true" />
        </button>
      </div>
      <form onSubmit={submitCashOut} className="cashout">
        <input
          name="cashOut"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t("cashOut")}
          aria-label={`${t("cashOut")}: ${name}`}
          aria-invalid={invalid || undefined}
        />
        <button className={`btn icon-btn${changed ? "" : " secondary"}`} type="submit" disabled={!changed} aria-label={`${t("save")}: ${name}`}>
          <Check aria-hidden="true" />
        </button>
      </form>
      {(full || invalid || waitingIn !== 0 || waitingOut) && (
        <div className="full small muted" role="status">
          {invalid ? (
            <span className="loss">{t("invalidAmount")}</span>
          ) : waitingIn !== 0 ? (
            tl("waitingAmount", { amount: formatAmount(waitingIn, home, locale, true) })
          ) : waitingOut ? (
            tl("waiting")
          ) : (
            `${t("cashOut")}: ${full}`
          )}
        </div>
      )}
      {open && (
        <div className="full extra">
          <label>
            {tt("other")}
            <input inputMode="decimal" autoComplete="off" value={other} onChange={(e) => setOther(e.target.value)} aria-invalid={otherInvalid || undefined} />
          </label>
          {(otherFull || otherInvalid) && (
            <span className={`small ${otherInvalid && !otherFull ? "loss" : "muted"}`} role="status">
              {otherFull ? tm("fullIs", { amount: otherFull }) : t("invalidAmount")}
            </span>
          )}
          <div className="row">
            <button className="btn small" type="button" onClick={() => change("rebuy")}>
              <Plus className="size-4" aria-hidden="true" />
              {tt("add")}
            </button>
            <button className="btn small secondary" type="button" onClick={() => change("deduct")} title={t("deductHint")}>
              <Minus className="size-4" aria-hidden="true" />
              {tt("take")}
            </button>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}

/** Approve / reject buttons for a player's rebuy request. */
export function AnswerRequest({ requestId }: { requestId: string }) {
  const t = useTranslations("live");
  const { pending, enqueue } = useQueue();
  if (pending.some((o) => o.kind === "answer" && o.requestId === requestId)) {
    return <span className="badge">{t("waiting")}</span>;
  }
  return (
    <span className="row" style={{ flexWrap: "nowrap" }}>
      <button className="btn small" type="button" onClick={() => enqueue({ kind: "answer", opKey: newKey(), requestId, approve: true })}>
        {t("approve")}
      </button>
      <button className="btn small secondary" type="button" onClick={() => enqueue({ kind: "answer", opKey: newKey(), requestId, approve: false })}>
        {t("reject")}
      </button>
    </span>
  );
}

/** Copy a link (the join link) to the clipboard. */
export function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);

  const markCopied = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // navigator.clipboard also needs a secure context; on plain HTTP fall back to the
  // legacy execCommand copy so the join-link button still works.
  const legacyCopy = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    ta.remove();
    if (ok) markCopied();
  };

  return (
    <button
      className="btn small secondary"
      type="button"
      onClick={() => (navigator.clipboard?.writeText ? navigator.clipboard.writeText(text).then(markCopied, legacyCopy) : legacyCopy())}
    >
      {copied ? done : label}
    </button>
  );
}
