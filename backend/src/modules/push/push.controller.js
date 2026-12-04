import { z } from "zod";
import * as service from "./push.service.js";

// The shape of a browser PushSubscription.toJSON(); only https push-service URLs.
const subscriptionSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(700),
  keys: z.object({ p256dh: z.string().min(1).max(255), auth: z.string().min(1).max(255) }),
});
const unsubscribeSchema = z.object({ endpoint: z.string().min(1).max(700) });

export function publicKey(_req, res) {
  res.json({ publicKey: service.publicKey() });
}

export async function subscribe(req, res, next) {
  try {
    await service.subscribe(req.user.id, subscriptionSchema.parse(req.body));
    res.status(201).json({ subscribed: true });
  } catch (err) {
    next(err);
  }
}

export async function unsubscribe(req, res, next) {
  try {
    const { endpoint } = unsubscribeSchema.parse(req.body);
    res.json(await service.unsubscribe(req.user.id, endpoint));
  } catch (err) {
    next(err);
  }
}
