import { Hono } from "hono";
import { LibraryController } from "../controllers/library.controller.js";
import { authMiddleware } from "../middleware/auth.js";

const libraryRoutes = new Hono();

// Protect all library routes
libraryRoutes.use("*", authMiddleware);

libraryRoutes.get("/", async (c) => {
  const controller = new LibraryController(c.env.music_db);
  return controller.getLibrary(c);
});

libraryRoutes.post("/", async (c) => {
  const controller = new LibraryController(c.env.music_db);
  return controller.addLibrary(c);
});

libraryRoutes.delete("/", async (c) => {
  const controller = new LibraryController(c.env.music_db);
  return controller.removeLibrary(c);
});

libraryRoutes.get("/:itemType/:itemId", async (c) => {
  const controller = new LibraryController(c.env.music_db);
  return controller.isSaved(c);
});

export default libraryRoutes;