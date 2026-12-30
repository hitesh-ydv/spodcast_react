import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import {
  acceptDmRequest,
  blockUser,
  checkUsernameAvailability,
  claimUsername,
  declineDmRequest,
  deleteDmMessage,
  getDmConversations,
  getDmMe,
  getDmMessages,
  getDmRequests,
  getDmUnread,
  markDmRead,
  openOrGetDmWithUser,
  postDmMessage,
  reactDmMessage,
  searchDmUsers,
  sendDmRequest,
  updateDmProfile,
} from "../controllers/dm.controller.js";

const dm = new Hono();

dm.use("*", authMiddleware);

dm.get("/me", getDmMe);
dm.patch("/me", updateDmProfile);
dm.get("/username/check", checkUsernameAvailability);
dm.post("/username", claimUsername);
dm.get("/unread", getDmUnread);
dm.get("/users", searchDmUsers);
dm.get("/requests", getDmRequests);
dm.post("/requests", sendDmRequest);
dm.post("/requests/:userId/accept", acceptDmRequest);
dm.delete("/requests/:userId", declineDmRequest);
dm.post("/block/:userId", blockUser);
dm.get("/conversations", getDmConversations);
dm.post("/conversations", openOrGetDmWithUser);
dm.get("/conversations/:convId", getDmMessages);
dm.post("/conversations/:convId", postDmMessage);
dm.post("/conversations/:convId/read", markDmRead);
dm.post("/messages/:msgId/react", reactDmMessage);
dm.delete("/messages/:msgId", deleteDmMessage);

export default dm;
