import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const catalogPath = path.join(process.cwd(), "src/data/boardlife-game-catalog.json");
const payload = JSON.parse(await readFile(catalogPath, "utf8"));
const catalog = payload.games;
const argumentsList = process.argv.slice(2);
const offline = argumentsList.includes("--offline");
const queries = argumentsList.length ? argumentsList : ["언락", "스플렌더", "카탄", "아크 노바"];

if (!Array.isArray(catalog) || catalog.length < 20_000 || !Number.isFinite(Date.parse(payload.generatedAt))) {
  throw new Error("Catalog is empty, incomplete, or missing a valid generation date.");
}
const ids = new Set();
for (const game of catalog) {
  if (!/^\d+$/.test(game.id) || typeof game.title !== "string" || !game.title.trim() || typeof game.englishTitle !== "string" || ids.has(game.id)) {
    throw new Error(`Invalid or duplicated catalog entry: ${game.id}`);
  }
  if (game.year !== undefined && !Number.isInteger(game.year)) {
    throw new Error(`Invalid publication year for game ${game.id}.`);
  }
  ids.add(game.id);
}
console.log(`VALIDATED ${catalog.length} unique games (generated ${payload.generatedAt}).`);
if (offline) process.exit(0);

function normalize(value) {
  return value.normalize("NFKC").toLocaleLowerCase("ko").replace(/[^\p{L}\p{N}]+/gu, "");
}

let failed = false;
for (const query of queries) {
  const normalizedQuery = normalize(query);
  const catalogIds = catalog
    .filter((game) => normalize(game.title).includes(normalizedQuery) || normalize(game.englishTitle).includes(normalizedQuery))
    .map((game) => game.id)
    .sort();
  const response = await fetch(`https://boardlife.co.kr/search_autocomplete.php?query=${encodeURIComponent(query)}`);
  if (!response.ok) throw new Error(`Boardlife search failed for ${query} (${response.status}).`);
  const officialIds = (await response.json()).results.map((game) => String(game.number)).sort();
  const matches = JSON.stringify(catalogIds) === JSON.stringify(officialIds);
  console.log(`${matches ? "MATCH" : "MISMATCH"} ${query}: official=${officialIds.length}, catalog=${catalogIds.length}`);
  failed ||= !matches;
}

if (failed) process.exit(1);
