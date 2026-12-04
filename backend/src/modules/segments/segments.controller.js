import { z } from "zod";
import * as segments from "./segments.service.js";

export async function list(_req, res, next) {
  try {
    res.json(await segments.list());
  } catch (err) {
    next(err);
  }
}

export async function summary(_req, res, next) {
  try {
    res.json(await segments.summary());
  } catch (err) {
    next(err);
  }
}

const allocationSchema = z.object({
  budget: z.coerce.number().positive().max(10_000_000_000),
  barangayId: z.coerce.number().int().positive().optional(),
});

export async function allocation(req, res, next) {
  try {
    res.json(await segments.allocation(allocationSchema.parse(req.query)));
  } catch (err) {
    next(err);
  }
}

export async function explain(req, res, next) {
  try {
    res.json(await segments.explain(Number(req.params.id)));
  } catch (err) {
    next(err);
  }
}
