import type { APIRoute, GetStaticPaths } from "astro";
import sharp from "sharp";
import { getPosts } from "../../posts";

export const getStaticPaths: GetStaticPaths = async () => {
  const posts = await getPosts();
  return [
    { params: { slug: "home" }, props: { title: "Writings" } },
    ...posts.map((post) => ({ params: { slug: post.id }, props: { title: post.data.title } })),
  ];
};

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const wrap = (text: string) =>
  text.split(" ").reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last && `${last} ${word}`.length <= 26) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);

export const GET: APIRoute = async ({ props }) => {
  const lines = wrap(props.title)
    .slice(0, 4)
    .map((line, i) => `<text x="80" y="${210 + i * 90}" font-size="64" font-weight="700" fill="#fff">${escape(line)}</text>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="monospace">
    <rect width="1200" height="630" fill="#17181c" />
    ${lines}
    <text x="80" y="560" font-size="32" fill="#f0a055">Sooraj Kumar</text>
  </svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
