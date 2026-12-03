
import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import dns from "dns"
import connectDb from "./config/db.js";
import MainRouter from "./router/Router.js";
import GlobalError from "./Error.js";

const app = express();
dns.setServers(['8.8.8.8','4.4.4.4'])
await connectDb()

// Allowed frontend URLs
const allowedOrigins = [
  "http://localhost:5173",

  "https://e-commerce-grocery-website-iota.vercel.app",
  "https://e-commerce-grocery-website-six.vercel.app",
  "https://e-commerce-grocery-website-tau.vercel.app",
  "https://e-commerce-grocery-website-beta.vercel.app",
  process.env.FRONTEND_URL,
].filter(Boolean);

// Middleware
app.use(cors({
  origin: allowedOrigins,
  credentials: true,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use(rateLimit({
  windowMs: 30 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === "OPTIONS",
}));

// Home route
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Server is running smoothly",
  });
});

// Database connection before API routes
// app.use("/api/v1", async (req, res, next) => {
//   try {
//     await connectDb();
//     next();
//   } catch (error) {
//     console.error("Database Error:", error.message);

//     res.status(503).json({
//       success: false,
//       message: "Database connection failed",
//     });
//   }
// });

// API routes
app.use("/api/v1", MainRouter);

// Global error handler
app.use(GlobalError);

export default app;
