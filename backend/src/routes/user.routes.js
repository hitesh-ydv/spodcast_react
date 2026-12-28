import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import { getProfile } from "../controllers/user.controller.js";

const user = new Hono();

user.use("*", authMiddleware);

user.get("/me", getProfile);

export default user;