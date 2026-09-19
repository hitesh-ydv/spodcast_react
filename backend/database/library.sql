CREATE TABLE IF NOT EXISTS library (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    userId TEXT NOT NULL,

    itemId TEXT NOT NULL,
    itemType TEXT NOT NULL CHECK(itemType IN ('artist','album','playlist')),

    title TEXT NOT NULL,
    image TEXT,

    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,

    UNIQUE(userId,itemId,itemType)
);