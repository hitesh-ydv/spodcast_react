export class LibraryRepository {
  constructor(db) {
    this.db = db;
  }

  async add(data) {
    return await this.db
      .prepare(`
        INSERT OR IGNORE INTO library
        (userId, itemId, itemType, title, image)
        VALUES (?, ?, ?, ?, ?)
      `)
      .bind(
        data.userId,
        data.itemId,
        data.itemType,
        data.title,
        data.image
      )
      .run();
  }

  async remove(userId, itemId, itemType) {
    return await this.db
      .prepare(`
        DELETE FROM library
        WHERE userId = ?
        AND itemId = ?
        AND itemType = ?
      `)
      .bind(userId, itemId, itemType)
      .run();
  }

  async getAll(userId) {
    const result = await this.db
      .prepare(`
        SELECT *
        FROM library
        WHERE userId = ?
        ORDER BY createdAt DESC
      `)
      .bind(userId)
      .all();

    return result.results;
  }

  async exists(userId, itemId, itemType) {
    const result = await this.db
      .prepare(`
        SELECT *
        FROM library
        WHERE userId = ?
        AND itemId = ?
        AND itemType = ?
        LIMIT 1
      `)
      .bind(userId, itemId, itemType)
      .first();

    return result;
  }
}