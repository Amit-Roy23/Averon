import { route, bad } from "@/lib/api";
import { saveFile } from "@/lib/gridfs";

const MAX = 4 * 1024 * 1024; // Vercel request body limit is ~4.5 MB

export const POST = route(async ({ req, user }) => {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) throw bad("No file uploaded");
  if (file.size > MAX) throw bad("File is too large (max 4 MB). Please compress the PDF.");
  const okTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
  if (!okTypes.includes(file.type)) throw bad("Only PDF or image files are allowed");
  const id = await saveFile(Buffer.from(await file.arrayBuffer()), file.name, file.type, { user: user.id });
  return { file: { fileId: String(id), name: file.name, size: file.size } };
}, { perm: "purchases.manage" });
