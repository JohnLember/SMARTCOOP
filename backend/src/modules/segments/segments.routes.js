import { Router } from "express";
import * as controller from "./segments.controller.js";
import { authenticate } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/requireRole.js";

const router = Router();
const staff = requireRole("ADMIN", "STAFF");
// Counts and per-barangay amounts only, no member names or kg, so MAO may read them.
const office = requireRole("ADMIN", "STAFF", "MAO");

router.use(authenticate);

router.get("/", staff, controller.list);
router.get("/summary", office, controller.summary);
router.get("/allocation", office, controller.allocation);
router.get("/members/:id/explain", staff, controller.explain);

export default router;
