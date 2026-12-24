"use server";

import { avatarInput, mergePlayers, paymentInfoInput, removeMember, revokeInvite, setAvatar, setPaymentInfo } from "@poker/db";
import { z } from "zod";
import { attempt, go } from "@/lib/action-nav";
import { sealPayment } from "@/lib/payment";
import { withUser } from "@/lib/session";

// Home members, invite links and player profiles (avatar, payment details, merging).

const uuid = z.string().uuid();

/** Host: remove a member. RLS refuses anyone else, and never removes the host's own row. */
export async function removeMemberAction(form: FormData) {
  const homeId = uuid.parse(form.get("homeId"));
  const userId = uuid.parse(form.get("userId"));
  await attempt(`/homes/${homeId}/players`, () => withUser((tx) => removeMember(tx, homeId, userId)));
  return go(`/homes/${homeId}/players#members`);
}

export async function revokeInviteAction(form: FormData) {
  const homeId = uuid.parse(form.get("homeId"));
  const inviteId = uuid.parse(form.get("inviteId"));
  await attempt(`/homes/${homeId}/players`, () => withUser((tx) => revokeInvite(tx, homeId, inviteId)));
  return go(`/homes/${homeId}/players#invites`);
}

/** Avatar and payment details of one player: the host, or the player's own linked user. */
export async function playerProfileAction(form: FormData) {
  const homeId = uuid.parse(form.get("homeId"));
  const playerId = uuid.parse(form.get("playerId"));
  await attempt(`/homes/${homeId}/players`, async () => {
    const avatar = avatarInput.parse(String(form.get("avatar") ?? "") || null);
    const payment = paymentInfoInput.parse(String(form.get("paymentInfo") ?? ""));
    // Encrypted here, before it reaches the database; the key never leaves the server.
    const sealed = sealPayment(payment);
    await withUser(async (tx) => {
      await setAvatar(tx, playerId, avatar);
      await setPaymentInfo(tx, playerId, sealed);
    });
  });
  return go(`/homes/${homeId}/players`);
}

/** Host: merge a duplicate player into the one to keep. */
export async function mergePlayersAction(form: FormData) {
  const homeId = uuid.parse(form.get("homeId"));
  await attempt(`/homes/${homeId}/players`, () => {
    const keep = uuid.parse(form.get("keepId"));
    const duplicate = uuid.parse(form.get("duplicateId"));
    return withUser((tx) => mergePlayers(tx, keep, duplicate));
  });
  return go(`/homes/${homeId}/players`);
}
