import express from "express";
import { loadUser } from "../middleware/auth.js";
import auth_router from "./auth.js";
import plans_router from "./plans.js";
import prices_router from "./prices.js";
import users_router from "./users.js";
import recipes_router from "./recipes.js";

const router = express.Router();

// For uptime checks (e.g. a cron job keeping a free Render instance awake):
// answers without touching the database, before the session is looked up.
router.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

// Public: no session needed, so none is looked up.
router.use("/prices", prices_router);
router.use("/recipes", recipes_router);

router.use(loadUser);

router.use("/auth", auth_router);
router.use("/users", users_router);
router.use("/plans", plans_router);

// temporary debug route to check the IP address of the request
// ### leave here if needed again later
// router.get("/debug/ip", (req, res) => {
//     res.json({
//         ip: req.ip,
//         forwardedFor: req.headers["x-forwarded-for"] ?? null,
//         forwardedProto: req.headers["x-forwarded-proto"] ?? null,
//     });
// });

export default router;
