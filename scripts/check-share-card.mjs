// One-off local check for the share-card function (not part of npm test).
// Usage: NETLIFY_DB_URL=postgresql://pmy:pmy-local@localhost:5432/playmyyear node scripts/check-share-card.mjs [slug]
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { bundle } from "../test/helpers.mjs";

process.env.NETLIFY_DB_URL =
  process.env.NETLIFY_DB_URL ?? "postgresql://pmy:pmy-local@localhost:5432/playmyyear";

const slug =
  process.argv[2] ??
  execSync(
    `PGPASSWORD=pmy-local psql -h localhost -U pmy -d playmyyear -t -c "SELECT id FROM games ORDER BY created_at LIMIT 1;"`,
    { encoding: "utf8" },
  ).trim();

const shareCard = await bundle("netlify/functions/share-card.mts");
const res = await shareCard.default(new Request(`http://localhost/api/share-card?slug=${slug}`), {});
console.log("slug:", slug);
console.log("status:", res.status, "content-type:", res.headers.get("Content-Type"));
const buf = Buffer.from(await res.arrayBuffer());
console.log("bytes:", buf.length, "PNG signature:", buf.subarray(0, 8).toString("hex"));
writeFileSync("/tmp/pmy-share.png", buf);
console.log("wrote /tmp/pmy-share.png");
