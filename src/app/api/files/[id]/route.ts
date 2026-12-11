import { route, notFound } from "@/lib/api";
import { readFile } from "@/lib/gridfs";

export const GET = route<{ id: string }>(async ({ params }) => {
  const f = await readFile(params.id);
  if (!f) throw notFound("File not found");
  return new Response(new Uint8Array(f.buffer), {
    headers: { "Content-Type": f.contentType, "Content-Disposition": `inline; filename="${encodeURIComponent(f.filename)}"`, "Cache-Control": "private, max-age=3600" },
  });
}, { perm: "purchases.view" });
