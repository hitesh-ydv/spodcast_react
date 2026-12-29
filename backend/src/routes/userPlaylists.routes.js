import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import {
  getUserPlaylists,
  getUserPlaylistById,
  createPlaylist,
  updatePlaylist,
  deletePlaylist,
  addSongToPlaylist,
  removeSongFromPlaylist,
  reorderPlaylistSongs,
} from "../controllers/userPlaylists.controller.js";

const userPlaylists = new Hono();

userPlaylists.use("*", authMiddleware);

userPlaylists.get("/", getUserPlaylists);
userPlaylists.post("/", createPlaylist);
userPlaylists.get("/:id", getUserPlaylistById);
userPlaylists.patch("/:id", updatePlaylist);
userPlaylists.delete("/:id", deletePlaylist);
userPlaylists.post("/:id/songs", addSongToPlaylist);
userPlaylists.delete("/:id/songs/:songId", removeSongFromPlaylist);
userPlaylists.patch("/:id/reorder", reorderPlaylistSongs);

export default userPlaylists;
