import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import { getProfile } from "../controllers/user.controller";

const user = new Hono();

user.use("*", authMiddleware);

user.get("/me", getProfile);

export default user;