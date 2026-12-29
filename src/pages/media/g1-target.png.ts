import type { APIRoute } from "astro";
import sharp from "sharp";

export const GET: APIRoute = async () => {
  const png = await sharp("public/media/g1-reaching-target.gif")
    .extract({ left: 0, top: 34, width: 800, height: 416 })
    .png()
    .toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
