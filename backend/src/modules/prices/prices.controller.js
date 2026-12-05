import { z } from "zod";
import * as prices from "./prices.service.js";

const priceField = z.coerce.number().positive("Enter a price above ₱0").max(10000, "Price looks too high");
const noteField = z.string().trim().max(255).optional().nullable();
const createSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick a month"),
  pricePerKg: priceField,
  note: noteField,
});
const updateSchema = z.object({ pricePerKg: priceField, note: noteField });

export async function history(_req, res, next) {
  try {
    res.json(await prices.history());
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    res.status(201).json(await prices.create(createSchema.parse(req.body), req.user.id));
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    res.json(await prices.update(Number(req.params.id), updateSchema.parse(req.body), req.user.id));
  } catch (err) {
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    await prices.remove(Number(req.params.id), req.user.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function priceForecast(_req, res, next) {
  try {
    res.json(await prices.priceForecast());
  } catch (err) {
    next(err);
  }
}

export async function explainPriceForecast(_req, res, next) {
  try {
    res.json(await prices.explainPriceForecast());
  } catch (err) {
    next(err);
  }
}
