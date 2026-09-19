import { Hono } from "hono";
import { googleLogin } from "../controllers/auth.controller";

const auth = new Hono();

auth.post("/google", googleLogin);

export default auth;