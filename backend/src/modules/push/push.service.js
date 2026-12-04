import webpush from "web-push";
import prisma from "../../config/db.js";
import { pushPayload, isGone } from "./payload.js";

// Free browser push (no SMS provider). Keys come from backend/.env; without them
// the app still works and notifications simply stay in-app.
const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
const enabled = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (enabled) webpush.setVapidDetails(VAPID_SUBJECT || "mailto:admin@smartcoop.local", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

export const publicKey = () => (enabled ? VAPID_PUBLIC_KEY : null);

// Re-subscribing the same browser (same endpoint) just moves it to this user,
// so a shared phone follows whoever logged in last.
export function subscribe(userId, { endpoint, keys }) {
  const data = { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth };
  return prisma.pushSubscription.upsert({ where: { endpoint }, update: data, create: data });
}

export async function unsubscribe(userId, endpoint) {
  const { count } = await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  return { removed: count };
}

// Sends one notification to every device of its audience: the member's own
// login, or every user with the addressed role. Never throws; a device that
// is gone for good is forgotten.
export async function sendForNotification(notification) {
  if (!enabled) return { sent: 0 };
  const { recipientMemberId, recipientRole } = notification;
  const user = recipientMemberId ? { memberId: recipientMemberId } : { role: recipientRole };
  const subs = await prisma.pushSubscription.findMany({ where: { user } });
  const payload = pushPayload(notification);

  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 });
        sent += 1;
      } catch (err) {
        if (isGone(err.statusCode)) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      }
    })
  );
  return { sent };
}
