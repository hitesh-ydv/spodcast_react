import { Hono } from "hono";

const room = new Hono();

// Helper to generate a clean, friendly 6-character room code
function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// POST /api/room/create - Create a new room code
room.post("/create", async (c) => {
  const roomCode = generateRoomCode();
  return c.json({
    success: true,
    roomId: roomCode,
    roomCode,
  });
});

// GET /api/room/:roomId/ws - WebSocket endpoint connected to Durable Object
room.get("/:roomId/ws", async (c) => {
  const upgradeHeader = c.req.header("Upgrade");
  if (upgradeHeader !== "websocket") {
    return c.text("Expected Upgrade: websocket", 426);
  }

  const roomId = c.req.param("roomId").toUpperCase();
  if (!c.env.ROOM_DO) {
    return c.json({ success: false, message: "Durable Object binding (ROOM_DO) not configured" }, 500);
  }

  const id = c.env.ROOM_DO.idFromName(roomId);
  const roomObject = c.env.ROOM_DO.get(id);

  return roomObject.fetch(c.req.raw);
});

// GET /api/room/:roomId - Get room status/details
room.get("/:roomId", async (c) => {
  const roomId = c.req.param("roomId").toUpperCase();
  if (!c.env.ROOM_DO) {
    return c.json({ success: false, message: "Durable Object binding not configured" }, 500);
  }

  const id = c.env.ROOM_DO.idFromName(roomId);
  const roomObject = c.env.ROOM_DO.get(id);

  return roomObject.fetch(c.req.raw);
});

export default room;
