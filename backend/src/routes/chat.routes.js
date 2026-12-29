import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import { sendChatMessage } from "../controllers/chat.controller.js";

const chat = new Hono();

chat.use("*", authMiddleware);
chat.post("/", sendChatMessage);

export default chat;
