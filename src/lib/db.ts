import mongoose from "mongoose";

type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null; indexes?: Promise<unknown> };
const g = globalThis as unknown as { _mongoose?: Cache };
const cache: Cache = g._mongoose ?? (g._mongoose = { conn: null, promise: null });

export async function dbConnect() {
  if (cache.conn) return cache.conn;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured. Add it to your environment variables.");
  if (!cache.promise) {
    cache.promise = mongoose.connect(uri, { bufferCommands: false, maxPoolSize: 10 });
  }
  try {
    cache.conn = await cache.promise;
  } catch (e) {
    cache.promise = null;
    throw e;
  }
  // Mongoose's automatic index build cannot run before the connection is open
  // (bufferCommands is off), so build unique indexes explicitly once per process.
  if (!cache.indexes) {
    await import("@/models");
    cache.indexes = Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes())).catch((e) => {
      console.error("Index creation failed", e);
      cache.indexes = undefined;
    });
  }
  await cache.indexes;
  return cache.conn;
}
