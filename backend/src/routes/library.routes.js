import { Hono } from "hono";
import {
  getLibrary,
  addLibrary,
  removeLibrary,
  isSaved,
} from "../controllers/library.controller.js";
import { authMiddleware } from "../middleware/auth.js";

const libraryRoutes = new Hono();

libraryRoutes.use("*", authMiddleware);

libraryRoutes.get("/", getLibrary);
libraryRoutes.post("/", addLibrary);
libraryRoutes.delete("/", removeLibrary);
libraryRoutes.get("/:itemType/:itemId", isSaved);

export default libraryRoutes;
