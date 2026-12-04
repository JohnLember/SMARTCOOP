import { Router } from "express";
import * as controller from "./push.controller.js";
import { authenticate } from "../../middleware/auth.js";

// Any logged-in user may turn phone notifications on or off for themselves.
const router = Router();
router.use(authenticate);

router.get("/public-key", controller.publicKey);
router.post("/subscribe", controller.subscribe);
router.post("/unsubscribe", controller.unsubscribe);

export default router;
