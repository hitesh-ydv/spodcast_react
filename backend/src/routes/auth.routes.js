import { Hono } from "hono";
import { googleLogin, logoutAll } from "../controllers/auth.controller.js";
import { authMiddleware } from "../middleware/auth.js";

const auth = new Hono();

auth.post("/google", googleLogin);
auth.post("/logout-all", authMiddleware, logoutAll);

export default auth;
