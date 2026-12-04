import { randomInt } from "node:crypto";
import prisma from "../../config/db.js";
import { badRequest, conflict, notFound } from "../../utils/httpError.js";
import { logActivity } from "../../utils/activityLog.js";
import { hashPassword } from "../../utils/password.js";
import { promoteIfEligible } from "../members/members.service.js";
import { create as createNotification } from "../notifications/notifications.service.js";

// A one-time password for a newly approved member: 12 characters drawn with a
// CSPRNG from an alphabet with the look-alikes (0/O, 1/l/I) removed, so it can
// be read aloud or copied off a printed slip without ambiguity.
// ~62 bits of entropy — not guessable, unlike the name-derived password this
// replaced. `randomInt` is rejection-sampled, so the distribution stays uniform.
const PW_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generateTempPassword(length = 12) {
  let out = "";
  for (let i = 0; i < length; i++) out += PW_ALPHABET[randomInt(PW_ALPHABET.length)];
  return out;
}

// firstName+lastName with whitespace stripped, plus a numeric suffix if taken.
async function uniqueUsername(first, last) {
  const base = `${first}${last}`.replace(/\s+/g, "");
  let username = base;
  let n = 1;
  while (await prisma.user.findUnique({ where: { username } })) {
    n += 1;
    username = `${base}${n}`;
  }
  return username;
}

const withBarangay = { barangay: { select: { id: true, name: true } } };

// Builds the next "APP-0001"-style application number from the current max.
async function nextApplicationNo() {
  const applications = await prisma.membershipApplication.findMany({
    where: { applicationNo: { startsWith: "APP-" } },
    select: { applicationNo: true },
  });
  let max = 0;
  for (const a of applications) {
    const n = parseInt(a.applicationNo.slice(4), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return `APP-${String(max + 1).padStart(4, "0")}`;
}

// An application carries no ID number, so a person's name is the only identity
// available to match against the member roster. MySQL's default collation makes
// the equality case-insensitive.
const samePerson = ({ firstName, lastName }) => ({
  firstName: firstName.trim(),
  lastName: lastName.trim(),
});

// Public: a prospective member submits an application.
export async function create(data) {
  // Automatic eligibility check (panel comment): the Cooperative Code admits
  // persons of legal age, so an under-18 applicant is rejected here, with the reason.
  const turns18 = new Date(data.birthdate);
  if (Number.isNaN(turns18.getTime())) throw badRequest("Enter a valid birthdate");
  turns18.setFullYear(turns18.getFullYear() + 18);
  if (turns18 > new Date()) {
    throw badRequest("Not accepted: applicants must be at least 18 years old to become a member.");
  }

  // Someone already on the roster — or already in the review queue — must not
  // enter it a second time.
  const member = await prisma.member.findFirst({
    where: samePerson(data),
    select: { memberNo: true },
  });
  if (member) {
    // Deliberately vague: this endpoint is public, so naming the member number
    // would let anyone test whether a given person is a member.
    throw conflict(
      "We could not accept this application. If you believe this is an error, please contact the cooperative office."
    );
  }

  const pending = await prisma.membershipApplication.findFirst({
    where: { ...samePerson(data), status: "PENDING" },
    select: { applicationNo: true },
  });
  if (pending) {
    throw conflict(
      "An application for this name is already awaiting review. Please contact the cooperative office."
    );
  }

  return prisma.membershipApplication.create({
    data: {
      applicationNo: await nextApplicationNo(),
      firstName: data.firstName,
      middleName: data.middleName ?? null,
      lastName: data.lastName,
      sex: data.sex ?? null,
      birthdate: data.birthdate ? new Date(data.birthdate) : null,
      address: data.address ?? null,
      barangayId: data.barangayId ?? null,
      contactNo: data.contactNo ?? null,
      email: data.email ?? null,
      reason: data.reason ?? null,
    },
    select: { id: true, applicationNo: true, firstName: true, lastName: true, status: true, createdAt: true },
  });
}

// Public: barangay options for the application form.
export function publicBarangays() {
  return prisma.barangay.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function list({ status, search, barangayId }) {
  const where = {};
  if (status) where.status = status;
  if (barangayId) where.barangayId = Number(barangayId);
  if (search) where.applicationNo = { contains: search };
  return prisma.membershipApplication.findMany({
    where,
    include: withBarangay,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
}

export async function getById(id) {
  const app = await prisma.membershipApplication.findUnique({
    where: { id },
    include: withBarangay,
  });
  if (!app) throw notFound("Application not found");
  return app;
}

// Builds the next "M-0001"-style member number from the current max.
async function nextMemberNo() {
  const members = await prisma.member.findMany({
    where: { memberNo: { startsWith: "M-" } },
    select: { memberNo: true },
  });
  let max = 0;
  for (const m of members) {
    const n = parseInt(m.memberNo.slice(2), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return `M-${String(max + 1).padStart(4, "0")}`;
}

// Approve: create a real Member from the application, then mark it approved.
// New members always start as ASSOCIATE; they are auto-promoted to REGULAR once
// their CBU reaches the threshold (see promoteIfEligible).
export async function approve(id, { memberNo, allowDuplicate }, actorId) {
  const app = await getById(id);
  if (app.status !== "PENDING") throw badRequest("This application has already been reviewed");

  // The applicant may already be on the roster; approving regardless would create
  // a second member record for the same person. Genuine namesakes do exist here,
  // so this is an override staff must make deliberately, not a hard block.
  if (!allowDuplicate) {
    const existing = await prisma.member.findFirst({
      where: samePerson(app),
      select: { memberNo: true },
    });
    if (existing) {
      throw conflict(
        `${app.firstName} ${app.lastName} is already a member (${existing.memberNo}). Approving would create a duplicate member record.`,
        { code: "DUPLICATE_MEMBER", memberNo: existing.memberNo }
      );
    }
  }

  const finalMemberNo = memberNo?.trim() || (await nextMemberNo());
  const taken = await prisma.member.findUnique({ where: { memberNo: finalMemberNo } });
  if (taken) throw conflict(`Member number ${finalMemberNo} is already in use`);

  const member = await prisma.member.create({
    data: {
      memberNo: finalMemberNo,
      firstName: app.firstName,
      middleName: app.middleName,
      lastName: app.lastName,
      sex: app.sex,
      birthdate: app.birthdate,
      address: app.address,
      barangayId: app.barangayId,
      contactNo: app.contactNo,
      membershipType: "ASSOCIATE",
      dateJoined: new Date(),
      status: "ACTIVE",
    },
  });

  await prisma.membershipApplication.update({
    where: { id },
    data: {
      status: "APPROVED",
      reviewedByUserId: actorId,
      reviewedAt: new Date(),
      memberId: member.id,
    },
  });

  // Create their MEMBER login. The username is still derived from the name so
  // staff can recognise it, but the password MUST NOT be: it used to be
  // `lastName + currentYear + "pass"`, which anyone who knew a member's surname
  // could compute — and the member list is visible to every staff account and
  // printed on receipts. That made every approved member's account trivially
  // takeable. It is now random and returned once for staff to hand over.
  const username = await uniqueUsername(app.firstName, app.lastName);
  const password = generateTempPassword();
  await prisma.user.create({
    data: { username, passwordHash: await hashPassword(password), role: "MEMBER", memberId: member.id },
  });

  // Official receipt for the ₱300 membership fee they paid to join. No delivery,
  // so deliveryId stays null (membership receipts are distinguished by that).
  const membershipReceipt = await prisma.receipt.create({
    data: { memberId: member.id, grossAmount: 300, membershipFee: 300, netAmount: 300 },
    include: {
      member: {
        select: {
          memberNo: true, firstName: true, middleName: true, lastName: true,
          barangay: { select: { name: true } },
        },
      },
    },
  });

  await logActivity(actorId, `Approved membership application #${id} as ${finalMemberNo}, login "${username}"`);

  // If their CBU already meets the threshold, promote immediately.
  await promoteIfEligible(member.id).catch(() => {});
  // Waiting in their list at first login; later notifications also reach their phone.
  await createNotification(
    {
      title: "Welcome to SMARTCOOP",
      message: `Your membership is approved. Your member no. is ${finalMemberNo}. Your ₱300 membership fee receipt is in My Receipts.`,
      recipientMemberId: member.id,
    },
    actorId
  ).catch(() => {});
  const saved = await prisma.member.findUnique({ where: { id: member.id } });
  return { ...saved, credentials: { username, password }, membershipReceipt };
}

export async function reject(id, note, actorId) {
  const app = await getById(id);
  if (app.status !== "PENDING") throw badRequest("This application has already been reviewed");

  const updated = await prisma.membershipApplication.update({
    where: { id },
    data: {
      status: "REJECTED",
      reviewNote: note ?? null,
      reviewedByUserId: actorId,
      reviewedAt: new Date(),
    },
    include: withBarangay,
  });

  await logActivity(actorId, `Rejected membership application #${id}`);
  return updated;
}

// Move a rejected application back to PENDING so staff can review it again.
export async function reconsider(id, actorId) {
  const app = await getById(id);
  if (app.status !== "REJECTED") throw badRequest("Only rejected applications can be reconsidered");

  const updated = await prisma.membershipApplication.update({
    where: { id },
    data: { status: "PENDING", reviewNote: null, reviewedByUserId: null, reviewedAt: null },
    include: withBarangay,
  });

  await logActivity(actorId, `Reopened membership application #${id} for reconsideration`);
  return updated;
}

// Undo an approval: hard-delete the Member the approval created, then flip the
// application back to PENDING (unlinked). No FK cascade member→children exists,
// so children are removed first, in dependency order, inside one txn.
// ponytail: destructive — wipes the member's deliveries, receipts, loans,
// payments, credit scores, program grants and their login. Past notifications
// are SetNull'd by the DB (orphaned, not deleted). Use the "delete only if
// untouched" guard instead if that data loss ever bites.
export async function unapprove(id, actorId) {
  const app = await getById(id);
  if (app.status !== "APPROVED") throw badRequest("Only approved applications can be reverted");

  const memberId = app.memberId;
  await prisma.$transaction([
    ...(memberId
      ? [
          prisma.loanPayment.deleteMany({ where: { OR: [{ loan: { memberId } }, { delivery: { memberId } }] } }),
          prisma.receipt.deleteMany({ where: { memberId } }),
          prisma.rubberDelivery.deleteMany({ where: { memberId } }),
          prisma.loanApplication.deleteMany({ where: { memberId } }),
          prisma.loan.deleteMany({ where: { memberId } }),
          prisma.creditScore.deleteMany({ where: { memberId } }),
          prisma.supportProgramRecipient.deleteMany({ where: { memberId } }),
          prisma.user.deleteMany({ where: { memberId } }),
        ]
      : []),
    prisma.membershipApplication.update({
      where: { id },
      data: { status: "PENDING", memberId: null, reviewedByUserId: null, reviewedAt: null },
    }),
    ...(memberId ? [prisma.member.delete({ where: { id: memberId } })] : []),
  ]);

  await logActivity(actorId, `Reverted approved membership application #${id} — deleted member #${memberId}`);
  return getById(id);
}
