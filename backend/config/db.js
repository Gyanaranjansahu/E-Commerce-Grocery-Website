import mongoose from "mongoose";

let connectionPromise = null;

export default async function connectDb() {
  // Reuse active connection in serverless environments
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!process.env.MONGODB_URL) {
    throw new Error("MONGODB_URL is not configured in environment variables.");
  }

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(process.env.MONGODB_URL, {
        serverSelectionTimeoutMS: 8000,
      })
      .then((conn) => {
        console.log("Connected to DB");
        return conn;
      })
      .catch((error) => {
        connectionPromise = null;
        console.error("DB connection failed:", error.message);
        throw error;
      });
  }

  return connectionPromise;
}
