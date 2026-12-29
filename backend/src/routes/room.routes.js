import { Hono } from "hono";
import { isValidRoomCode } from "../utils/response.js";

const room = new Hono();

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

room.post("/create", async (c) => {
  const roomCode = generateRoomCode();
  return c.json({
    success: true,
    roomId: roomCode,
    roomCode,
  });
});

room.get("/:roomId/ws", async (c) => {
  const upgradeHeader = c.req.header("Upgrade");
  if (upgradeHeader !== "websocket") {
    return c.text("Expected Upgrade: websocket", 426);
  }

  const roomId = c.req.param("roomId").toUpperCase();
  if (!isValidRoomCode(roomId)) {
    return c.json({ success: false, message: "Invalid room code" }, 400);
  }
  if (!c.env.ROOM_DO) {
    return c.json(
      { success: false, message: "Durable Object binding (ROOM_DO) not configured" },
      500
    );
  }

  const id = c.env.ROOM_DO.idFromName(roomId);
  const roomObject = c.env.ROOM_DO.get(id);
  return roomObject.fetch(c.req.raw);
});

room.get("/:roomId", async (c) => {
  const roomId = c.req.param("roomId").toUpperCase();
  if (!isValidRoomCode(roomId)) {
    return c.json({ success: false, message: "Invalid room code" }, 400);
  }
  if (!c.env.ROOM_DO) {
    return c.json(
      { success: false, message: "Durable Object binding not configured" },
      500
    );
  }

  const id = c.env.ROOM_DO.idFromName(roomId);
  const roomObject = c.env.ROOM_DO.get(id);
  return roomObject.fetch(c.req.raw);
});

export default room;
