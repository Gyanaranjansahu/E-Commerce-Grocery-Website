import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import dns from "node:dns";

import connectDb from "./config/db.js";
import MainRouter from "./router/Router.js";
import GlobalError from "./Error.js";

// Fix Windows ISP DNS SRV lookup timeouts for MongoDB Atlas
if (process.platform === "win32") {
  try {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  } catch {
    // Ignore if environment restricts DNS override
  }
}

const app = express();

// Trust Vercel / reverse-proxy headers for rate limiting & secure cookies
app.set("trust proxy", 1);

// 1. CORS Configuration (Handles localhost dev + all Vercel deployments cleanly)
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://e-commerce-grocery-website-murex.vercel.app",
  "https://e-commerce-grocery-website-iota.vercel.app",
  "https://e-commerce-grocery-website-six.vercel.app",
  "https://e-commerce-grocery-website-tau.vercel.app",
  "https://e-commerce-grocery-website-beta.vercel.app",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      try {
        const { hostname } = new URL(origin);
        const isAllowed =
          hostname === "localhost" ||
          hostname === "127.0.0.1" ||
          hostname.endsWith(".vercel.app") ||
          allowedOrigins.includes(origin);

        if (isAllowed) {
          return callback(null, true);
        }
        return callback(null, false);
      } catch {
        return callback(null, false);
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Accept", "X-Requested-With"],
    optionsSuccessStatus: 200,
  })
);

// 2. Request Parsers & Rate Limiter
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.method === "OPTIONS",
  })
);

// 3. Health Check
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Server is running smoothly",
  });
});

// 4. Ensure MongoDB is connected before API routes (serverless-safe)
app.use("/api/v1", async (req, res, next) => {
  try {
    await connectDb();
    next();
  } catch (error) {
    console.error("Database Error:", error.message);
    res.status(503).json({
      success: false,
      message: "Database connection failed. Please try again.",
    });
  }
});

// 5. API Routes
app.use("/api/v1", MainRouter);

// 6. Global Error Handler
app.use(GlobalError);

export default app;
