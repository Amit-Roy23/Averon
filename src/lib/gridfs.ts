import mongoose from "mongoose";
import { Readable } from "stream";

function bucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: "files" });
}

export async function saveFile(buf: Buffer, filename: string, contentType: string, meta: Record<string, unknown> = {}) {
  const b = bucket();
  return new Promise<mongoose.Types.ObjectId>((resolve, reject) => {
    const up = b.openUploadStream(filename, { metadata: { contentType, ...meta } });
    Readable.from(buf).pipe(up).on("error", reject).on("finish", () => resolve(up.id as mongoose.Types.ObjectId));
  });
}

export async function readFile(id: string) {
  const b = bucket();
  const _id = new mongoose.Types.ObjectId(id);
  const [info] = await b.find({ _id }).toArray();
  if (!info) return null;
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    b.openDownloadStream(_id).on("data", (c: Buffer) => chunks.push(c)).on("error", reject).on("end", () => resolve());
  });
  return { buffer: Buffer.concat(chunks), filename: info.filename, contentType: (info.metadata?.contentType as string) || "application/octet-stream" };
}

export async function deleteFile(id: string) {
  try { await bucket().delete(new mongoose.Types.ObjectId(id)); } catch { /* ignore */ }
}
