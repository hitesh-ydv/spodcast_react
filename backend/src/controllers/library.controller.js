import { LibraryRepository } from "../repositories/library.repository.js";

export class LibraryController {
  constructor(db) {
    this.repo = new LibraryRepository(db);
  }

  getLibrary = async (c) => {
    try {
      const user = c.get("user");

      const library = await this.repo.getAll(user.id);

      return c.json({
        success: true,
        data: library,
      });
    } catch (err) {
      console.error(err);

      return c.json(
        {
          success: false,
          message: err.message,
        },
        500
      );
    }
  };

  addLibrary = async (c) => {
    try {
      const user = c.get("user");

      const body = await c.req.json();

      const { itemId, itemType, title, image } = body;

      await this.repo.add({
        userId: user.id,
        itemId,
        itemType,
        title,
        image,
      });

      return c.json({
        success: true,
        message: "Added to library",
      });
    } catch (err) {
      console.error(err);

      return c.json(
        {
          success: false,
          message: err.message,
        },
        500
      );
    }
  };

  removeLibrary = async (c) => {
    try {
      const user = c.get("user");

      const { itemId, itemType } = await c.req.json();

      await this.repo.remove(
        user.id,
        itemId,
        itemType
      );

      return c.json({
        success: true,
        message: "Removed from library",
      });
    } catch (err) {
      console.error(err);

      return c.json(
        {
          success: false,
          message: err.message,
        },
        500
      );
    }
  };

  isSaved = async (c) => {
    try {
      const user = c.get("user");

      const itemId = c.req.param("itemId");
      const itemType = c.req.param("itemType");

      const item = await this.repo.exists(
        user.id,
        itemId,
        itemType
      );

      return c.json({
        success: true,
        saved: !!item,
      });
    } catch (err) {
      console.error(err);

      return c.json(
        {
          success: false,
          message: err.message,
        },
        500
      );
    }
  };
}