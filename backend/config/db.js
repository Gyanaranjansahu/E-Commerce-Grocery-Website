
import mongoose from "mongoose";

export default async function connectDb() {
  try {
    await mongoose.connect(process.env.MONGODB_URL);

    console.log("Connected to DB");

  } catch (error) {
    console.log("DB connection failed:", error.message);
    throw error;
  }
}
