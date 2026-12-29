import {
  addLibraryItem,
  removeLibraryItem,
  getAllLibraryItems,
  libraryItemExists,
  LibraryRepository,
} from "../repositories/library.repository.js";
import {
  readJsonBody,
  cleanString,
  VALID_LIBRARY_TYPES,
} from "../utils/response.js";

export const getLibrary = async (c) => {
  try {
    const user = c.get("user");
    const library = await getAllLibraryItems(c.env.music_db, user.id);
    return c.json({ success: true, data: library });
  } catch (err) {
    console.error("getLibrary error:", err);
    return c.json({ success: false, message: "Failed to fetch library" }, 500);
  }
};

export const addLibrary = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const itemId = cleanString(data.itemId, 128);
  const itemType = cleanString(data.itemType, 32).toLowerCase();
  const title = cleanString(data.title, 240);
  const image = cleanString(data.image, 1024);

  if (!itemId || !itemType || !title) {
    return c.json(
      { success: false, message: "itemId, itemType, and title are required" },
      400
    );
  }
  if (!VALID_LIBRARY_TYPES.has(itemType)) {
    return c.json(
      { success: false, message: "itemType must be artist, album, or playlist" },
      400
    );
  }

  try {
    const user = c.get("user");
    await addLibraryItem(c.env.music_db, {
      userId: user.id,
      itemId,
      itemType,
      title,
      image,
    });
    return c.json({ success: true, message: "Added to library" });
  } catch (err) {
    console.error("addLibrary error:", err);
    return c.json({ success: false, message: "Failed to add item" }, 500);
  }
};

export const removeLibrary = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const itemId = cleanString(data.itemId, 128);
  const itemType = cleanString(data.itemType, 32).toLowerCase();

  if (!itemId || !VALID_LIBRARY_TYPES.has(itemType)) {
    return c.json(
      { success: false, message: "Valid itemId and itemType are required" },
      400
    );
  }

  try {
    const user = c.get("user");
    await removeLibraryItem(c.env.music_db, user.id, itemId, itemType);
    return c.json({ success: true, message: "Removed from library" });
  } catch (err) {
    console.error("removeLibrary error:", err);
    return c.json({ success: false, message: "Failed to remove item" }, 500);
  }
};

export const isSaved = async (c) => {
  const itemId = cleanString(c.req.param("itemId"), 128);
  const itemType = cleanString(c.req.param("itemType"), 32).toLowerCase();

  if (!itemId || !VALID_LIBRARY_TYPES.has(itemType)) {
    return c.json(
      { success: false, message: "Invalid itemId or itemType" },
      400
    );
  }

  try {
    const user = c.get("user");
    const saved = await libraryItemExists(c.env.music_db, user.id, itemId, itemType);
    return c.json({ success: true, saved });
  } catch (err) {
    console.error("isSaved error:", err);
    return c.json({ success: false, message: "Failed to check saved state" }, 500);
  }
};

// Backwards-compatible wrapper class
export class LibraryController {
  constructor(db) {
    this.repo = new LibraryRepository(db);
  }

  getLibrary = getLibrary;
  addLibrary = addLibrary;
  removeLibrary = removeLibrary;
  isSaved = isSaved;
}
