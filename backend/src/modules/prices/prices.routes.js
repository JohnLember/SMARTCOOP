import { Router } from "express";
import * as controller from "./prices.controller.js";
import { authenticate } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/requireRole.js";

const router = Router();
const staff = requireRole("ADMIN", "STAFF");
// Monthly averages only, no member data, so MAO may read the forecast.
const office = requireRole("ADMIN", "STAFF", "MAO");

router.use(authenticate);

router.get("/forecast", office, controller.priceForecast);
router.get("/forecast/explain", office, controller.explainPriceForecast);
router.get("/", staff, controller.history);
router.post("/", staff, controller.create);
router.put("/:id", staff, controller.update);
router.delete("/:id", staff, controller.remove);

export default router;
