import { Hono } from "hono";
import { googleLogin } from "../controllers/auth.controller.js";

const auth = new Hono();

auth.post("/google", googleLogin);

export default auth;