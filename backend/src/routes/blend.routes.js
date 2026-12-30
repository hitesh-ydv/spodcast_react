import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import {
  createNewBlend,
  getBlendDetail,
  getMyBlends,
  joinExistingBlend,
  removeBlend,
} from "../controllers/blend.controller.js";

const blend = new Hono();

blend.use("*", authMiddleware);

blend.get("/", getMyBlends);
blend.post("/create", createNewBlend);
blend.get("/:code", getBlendDetail);
blend.post("/:code/join", joinExistingBlend);
blend.delete("/:code", removeBlend);

export default blend;
