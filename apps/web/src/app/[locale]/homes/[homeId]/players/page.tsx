import { AVATARS, activeInvites, memberList, schema } from "@poker/db";
import { asc, eq } from "@poker/db";
import { ChevronDown, Merge } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { addPlayerAction, createInviteAction } from "@/app/actions/homes";
import { mergePlayersAction, playerProfileAction, removeMemberAction, revokeInviteAction } from "@/app/actions/players";
import { Chip } from "@/components/Chip";
import { ErrorNotice } from "@/components/ErrorNotice";
import { HomeHead } from "@/components/home/HomeHead";
import { CopyButton } from "@/components/live";
import { Link } from "@/i18n/navigation";
import { sha256 } from "@/lib/crypto";
import { formatDate, formatNumber } from "@/lib/format";
import { appOrigin, inviteToken, qrDataUrl } from "@/lib/live";
import { openPayment } from "@/lib/payment";
import { withUser } from "@/lib/session";

/** Everyone in the home: players with their payment details, invites, and account holders. */
export default async function PlayersPage({ params, searchParams }: { params: Promise<{ homeId: string }>; searchParams: Promise<{ error?: string }> }) {
  const { homeId } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(homeId)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("hq");
  const th = await getTranslations("homes");
  const tp = await getTranslations("people");

  const data = await withUser(async (tx, user) => {
    const [home] = await tx.select().from(schema.homes).where(eq(schema.homes.id, homeId));
    if (!home) return null;
    const isOwner = home.ownerId === user.id;
    return {
      home,
      isOwner,
      userId: user.id,
      players: await tx.select().from(schema.players).where(eq(schema.players.homeId, homeId)).orderBy(asc(schema.players.displayName)),
      members: await memberList(tx, homeId),
      invites: isOwner ? await activeInvites(tx, homeId) : [],
    };
  });
  if (!data) notFound();
  const { home, isOwner, userId, players, members } = data;
  const byId = new Map(players.map((p) => [p.id, p]));
  const active = players.filter((p) => !p.mergedInto);
  const canWrite = isOwner && !home.readOnly;
  const num = (n: number) => formatNumber(n, locale);
  const origin = await appOrigin();
  // Links made with the HMAC scheme can be shown again; older random-token links cannot.
  const invites = await Promise.all(
    data.invites.map(async (i) => {
      const token = inviteToken(i.id);
      const url = sha256(token).equals(Buffer.from(i.tokenHash)) ? `${origin}/${locale}/invite/${token}` : null;
      return { ...i, url, qr: url ? await qrDataUrl(url) : null };
    }),
  );

  return (
    <>
      <HomeHead homeId={home.id} active="players" />
      <ErrorNotice code={error} />
      <div className="split">
        <section className="card" id="players">
          <div className="section-head">
            <h1 className="text-2xl">{t("tabPlayers")}</h1>
          </div>
          {canWrite && (
            <form action={addPlayerAction} className="row" style={{ marginBlockEnd: 16, flexWrap: "nowrap" }}>
              <input type="hidden" name="homeId" value={home.id} />
              <label style={{ flex: 1 }}>
                {th("playerName")}
                <input name="name" required maxLength={40} autoComplete="off" />
              </label>
              <button className="btn" type="submit">
                {th("addPlayer")}
              </button>
            </form>
          )}
          <ul className="rows">
            {active.map((p) => {
              // Decrypted on the server, for members of this home only (RLS returned these rows).
              const info = openPayment(p.paymentInfoEnc);
              return (
                <li key={p.id}>
                  <div className="person">
                    <Chip id={p.id} name={p.displayName} avatar={p.avatar} />
                    <span className="grow">
                      <Link className="name" href={`/homes/${home.id}/players/${p.id}`} style={{ textDecoration: "none", fontWeight: 650 }}>
                        <bdi>{p.displayName}</bdi>
                      </Link>{" "}
                      {p.userId && <span className="badge">{th("member")}</span>}
                      <small>{info ? <span className="mono">{info}</span> : tp("noPaymentInfo")}</small>
                    </span>
                    {info && <CopyButton text={info} label={tp("copy")} done={tp("copied")} />}
                  </div>
                  {(canWrite || p.userId === userId) && (
                    <details className="player-edit" style={{ marginInlineStart: 52 }}>
                      <summary>{tp("editPlayer")}</summary>
                      <form action={playerProfileAction} className="stack" style={{ marginBlockStart: 10 }}>
                        <input type="hidden" name="homeId" value={home.id} />
                        <input type="hidden" name="playerId" value={p.id} />
                        <fieldset className="avatar-picker">
                          <legend>{tp("avatar")}</legend>
                          <label>
                            <input type="radio" name="avatar" value="" defaultChecked={!p.avatar} />
                            <span>{tp("noAvatar")}</span>
                          </label>
                          {AVATARS.map((a) => (
                            <label key={a}>
                              <input type="radio" name="avatar" value={a} defaultChecked={p.avatar === a} />
                              <span>{a}</span>
                            </label>
                          ))}
                        </fieldset>
                        <label>
                          {tp("paymentInfo")}
                          <textarea name="paymentInfo" rows={2} maxLength={200} dir="auto" defaultValue={info ?? ""} />
                        </label>
                        <p className="small muted">{tp("paymentHint")}</p>
                        <button className="btn small secondary" type="submit">
                          {tp("save")}
                        </button>
                      </form>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <div>
          {isOwner && (
            <section className="card stack" id="invites">
              <h2>{tp("invitesTitle")}</h2>
              {invites.length === 0 ? (
                <p className="muted">{tp("invitesNone")}</p>
              ) : (
                <ul className="rows">
                  {invites.map((i) => (
                    <li key={i.id} className="stack">
                      <div className="row member-row">
                        <span>
                          <strong>{i.playerId ? tp("inviteFor", { name: byId.get(i.playerId)?.displayName ?? "?" }) : tp("inviteAnyone")}</strong>
                          <span className="muted small" style={{ display: "block" }}>
                            {i.email && (
                              <>
                                {tp("inviteSentTo", { email: i.email })}
                                <br />
                              </>
                            )}
                            {tp("inviteUses", { uses: num(i.uses), max: num(i.maxUses) })}
                            <br />
                            {tp("inviteExpires", { date: formatDate(i.expiresAt, locale, true) })}
                          </span>
                        </span>
                        <form action={revokeInviteAction}>
                          <input type="hidden" name="homeId" value={home.id} />
                          <input type="hidden" name="inviteId" value={i.id} />
                          <button className="btn small secondary" type="submit">
                            {tp("revoke")}
                          </button>
                        </form>
                      </div>
                      {i.url && i.qr ? (
                        <>
                          <CopyButton text={i.url} label={tp("copyLink")} done={tp("copied")} />
                          <details>
                            <summary>{tp("inviteShowQr")}</summary>
                            {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL drawn on the server */}
                            <img className="invite-qr" src={i.qr} width={260} height={260} alt={tp("inviteQrAlt")} />
                            <span className="mono small">{i.url}</span>
                          </details>
                        </>
                      ) : (
                        <p className="small muted">{tp("inviteLegacy")}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canWrite && (
                <form action={createInviteAction} className="stack">
                  <input type="hidden" name="homeId" value={home.id} />
                  <label>
                    {tp("inviteForPlayer")}
                    <select name="playerId">
                      <option value="">{tp("inviteAnyone")}</option>
                      {active
                        .filter((p) => !p.userId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.displayName}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    {tp("inviteMaxUses")}
                    <select name="maxUses" defaultValue="1">
                      {[1, 5, 20].map((n) => (
                        <option key={n} value={n}>
                          {num(n)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tp("inviteEmailLabel")}
                    <input name="email" type="email" maxLength={254} dir="ltr" autoComplete="email" />
                  </label>
                  <p className="small muted">{tp("inviteEmailHint")}</p>
                  <button className="btn" type="submit">
                    {th("inviteCreate")}
                  </button>
                </form>
              )}
            </section>
          )}

          <section className="card" id="members">
            <h2>{tp("membersTitle")}</h2>
            <ul className="rows">
              {members.map((m) => (
                <li key={m.userId} className="person">
                  <span className="grow">
                    <strong>{m.name || tp("noName")}</strong> {m.role === "owner" && <span className="badge">{th("owner")}</span>}{" "}
                    {m.userId === userId && <span className="muted small">({tp("you")})</span>}
                    <small>{tp("joined", { date: formatDate(m.joinedAt, locale) })}</small>
                  </span>
                  {isOwner && m.role === "member" && (
                    <form action={removeMemberAction}>
                      <input type="hidden" name="homeId" value={home.id} />
                      <input type="hidden" name="userId" value={m.userId} />
                      <button className="btn small danger" type="submit">
                        {tp("remove")}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {isOwner && members.length > 1 && <p className="small muted">{tp("removeHint")}</p>}
          </section>

          {canWrite && active.length >= 2 && (
            <details className="fold" id="merge">
              <summary>
                <Merge aria-hidden="true" />
                {tp("mergeTitle")}
                <ChevronDown className="caret" aria-hidden="true" />
              </summary>
              <div className="body stack">
                <p className="small muted">{tp("mergeHint")}</p>
                <form action={mergePlayersAction} className="stack">
                  <input type="hidden" name="homeId" value={home.id} />
                  <label>
                    {tp("mergeKeep")}
                    <select name="keepId" required>
                      {active.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tp("mergeDuplicate")}
                    <select name="duplicateId" required defaultValue={active[1]!.id}>
                      {active.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="btn danger" type="submit">
                    {tp("mergeButton")}
                  </button>
                </form>
              </div>
            </details>
          )}
        </div>
      </div>
    </>
  );
}
