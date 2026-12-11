import mongoose from "mongoose";
import { route } from "@/lib/api";
import { ymd } from "@/lib/format";

/** Admin: download a full JSON backup of the database (excluding uploaded files & password hashes). */
export const GET = route(async () => {
  const db = mongoose.connection.db!;
  const cols = (await db.listCollections().toArray()).map((c) => c.name).filter((n) => !n.startsWith("files.") && !n.startsWith("system."));
  const out: Record<string, unknown[]> = {};
  for (const c of cols) {
    const projection = c === "users" ? { passwordHash: 0 } : c === "settings" ? { "whatsapp.accessToken": 0, "smtp.pass": 0 } : {};
    out[c] = await db.collection(c).find({}, { projection }).toArray();
  }
  return new Response(JSON.stringify({ app: "averon", exportedAt: new Date().toISOString(), collections: out }), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="averon-backup-${ymd()}.json"` },
  });
}, { perm: "settings.manage" });
