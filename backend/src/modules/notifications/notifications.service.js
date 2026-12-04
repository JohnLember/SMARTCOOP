import prisma from "../../config/db.js";
import { notFound } from "../../utils/httpError.js";
import * as push from "../push/push.service.js";

// What this user is allowed to see — and therefore act on:
//  - addressed to their role, OR
//  - addressed directly to their member record (for MEMBER users).
function audienceWhere(user) {
  const or = [{ recipientRole: user.role }];
  if (user.memberId) or.push({ recipientMemberId: user.memberId });
  return { OR: or };
}

export function listForUser(user) {
  return prisma.notification.findMany({
    where: audienceWhere(user),
    orderBy: { dateSent: "desc" },
    take: 100,
    include: { sender: { select: { username: true, role: true } } },
  });
}

// Creates an announcement / notification, then pushes it to the audience's
// phones (panel comment: members should see it without opening the website).
// The push is not awaited and never fails the caller.
export async function create({ title, message, recipientRole, recipientMemberId }, senderUserId) {
  const notification = await prisma.notification.create({
    data: {
      title,
      message,
      recipientRole: recipientRole ?? null,
      recipientMemberId: recipientMemberId ?? null,
      senderUserId,
    },
  });
  push.sendForNotification(notification).catch(() => {});
  return notification;
}

// Deletes one or many. The audience filter is part of the where clause, so a
// user can only ever delete rows they were allowed to see — ids they don't own
// simply don't match, and `deleted` reports how many actually went.
// Note: a role-addressed notification is one shared row, so deleting it removes
// it for everyone with that role — same as marking it read already does.
export async function removeMany(ids, user) {
  const { count } = await prisma.notification.deleteMany({
    where: { id: { in: ids }, ...audienceWhere(user) },
  });
  return { deleted: count };
}

// Marks everything in this user's list as read, in one statement. The audience
// filter is part of the where clause for the same reason removeMany does it:
// nothing outside what the user can see can be touched, whatever is sent.
export async function markAllRead(user) {
  const { count } = await prisma.notification.updateMany({
    where: { status: "UNREAD", ...audienceWhere(user) },
    data: { status: "READ" },
  });
  return { updated: count };
}

export async function markRead(id, user) {
  const notif = await prisma.notification.findUnique({ where: { id } });
  if (!notif) throw notFound("Notification not found");
  // Only the intended audience can mark it read.
  const allowed =
    notif.recipientRole === user.role ||
    (user.memberId && notif.recipientMemberId === user.memberId);
  if (!allowed) throw notFound("Notification not found");

  return prisma.notification.update({
    where: { id },
    data: { status: "READ" },
  });
}
