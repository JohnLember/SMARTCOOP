// Pure: what a phone shows for one notification. No Prisma, tested in payload.test.js.
// Push services cap a payload at ~4 KB; notification messages are short, but cap
// the body anyway so a long announcement can never make the send fail.
const MAX_BODY = 300;

export function pushPayload({ id, title, message }) {
  const body = message.length > MAX_BODY ? `${message.slice(0, MAX_BODY - 1)}…` : message;
  // tag: a re-sent notification replaces its earlier pop-up instead of stacking.
  return JSON.stringify({ title, body, url: "/notifications", tag: `notification-${id}` });
}

// 404/410 mean the browser dropped the subscription (uninstalled, permission
// revoked); anything else may be temporary, so the row is kept.
export const isGone = (statusCode) => statusCode === 404 || statusCode === 410;
