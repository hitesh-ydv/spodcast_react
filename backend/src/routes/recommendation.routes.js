import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import {
  getRecommendations,
  getRecommendationSeeds,
  postRecommendationSignal,
  postRecommendationFeedback,
  deleteRecommendationFeedback,
} from "../controllers/recommendation.controller.js";

const recommendations = new Hono();

recommendations.use("*", authMiddleware);

// GET /api/recommendations?refresh=true
recommendations.get("/", getRecommendations);

// GET /api/recommendations/seeds
recommendations.get("/seeds", getRecommendationSeeds);

// POST /api/recommendations/signal
recommendations.post("/signal", postRecommendationSignal);

// POST /api/recommendations/feedback
recommendations.post("/feedback", postRecommendationFeedback);

// DELETE /api/recommendations/feedback/:itemType/:itemId
recommendations.delete("/feedback/:itemType/:itemId", deleteRecommendationFeedback);

export default recommendations;
