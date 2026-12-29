const LIBRARY_COLUMNS = "id, userId, itemId, itemType, title, image, createdAt";

export async function addLibraryItem(db, data) {
  return await db
    .prepare(`
      INSERT OR IGNORE INTO library (userId, itemId, itemType, title, image)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(
      String(data.userId),
      String(data.itemId),
      data.itemType,
      data.title,
      data.image || ""
    )
    .run();
}

export async function removeLibraryItem(db, userId, itemId, itemType) {
  return await db
    .prepare(`
      DELETE FROM library
      WHERE userId = ? AND itemId = ? AND itemType = ?
    `)
    .bind(String(userId), String(itemId), itemType)
    .run();
}

export async function getAllLibraryItems(db, userId) {
  const result = await db
    .prepare(`
      SELECT ${LIBRARY_COLUMNS}
      FROM library
      WHERE userId = ?
      ORDER BY createdAt DESC
    `)
    .bind(String(userId))
    .all();

  return result?.results || [];
}

export async function libraryItemExists(db, userId, itemId, itemType) {
  const result = await db
    .prepare(`
      SELECT 1 AS found
      FROM library
      WHERE userId = ? AND itemId = ? AND itemType = ?
      LIMIT 1
    `)
    .bind(String(userId), String(itemId), itemType)
    .first();

  return Boolean(result);
}

export class LibraryRepository {
  constructor(db) {
    this.db = db;
  }

  add(data) {
    return addLibraryItem(this.db, data);
  }

  remove(userId, itemId, itemType) {
    return removeLibraryItem(this.db, userId, itemId, itemType);
  }

  getAll(userId) {
    return getAllLibraryItems(this.db, userId);
  }

  exists(userId, itemId, itemType) {
    return libraryItemExists(this.db, userId, itemId, itemType);
  }
}
