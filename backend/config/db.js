import mongoose from "mongoose";

const globalCache = globalThis;

if (!globalCache.__mongooseCache) {
  globalCache.__mongooseCache = {
    connection: null,
    promise: null,
  };
}

const cache = globalCache.__mongooseCache;

const connectDb = async () => {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URL;

  if (!mongoUri) {
    throw new Error(
      "MongoDB URI is missing. Set MONGO_URI or MONGODB_URL in Vercel."
    );
  }

  // Already connected
  if (mongoose.connection.readyState === 1) {
    cache.connection = mongoose.connection;
    return cache.connection;
  }

  // Connection is already in progress
  if (mongoose.connection.readyState === 2 && cache.promise) {
    return cache.promise;
  }

  // Clear stale cache after disconnection
  if (mongoose.connection.readyState === 0) {
    cache.connection = null;
    cache.promise = null;
  }

  if (!cache.promise) {
    console.log("[MongoDB] Connecting...");

    cache.promise = mongoose
      .connect(mongoUri, {
        serverSelectionTimeoutMS: 15000,
        connectTimeoutMS: 15000,
        socketTimeoutMS: 45000,
        maxPoolSize: 10,
        minPoolSize: 0,
        maxIdleTimeMS: 30000,
      })
      .then((instance) => {
        cache.connection = instance.connection;

        console.log("[MongoDB] Connected successfully");

        return cache.connection;
      })
      .catch((error) => {
        cache.connection = null;
        cache.promise = null;

        console.error("[MongoDB] Connection failed:", error.message);

        throw error;
      });
  }

  return cache.promise;
};

export default connectDb;