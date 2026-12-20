import * as cheerio from "cheerio";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const outputPath = path.join(process.cwd(), "src/data/boardlife-game-catalog.json");
const batchSize = 2;
const previousCatalog = JSON.parse(await readFile(outputPath, "utf8"));
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function parsePage(html) {
  const $ = cheerio.load(html);
  return $(".rank-row").toArray().flatMap((row) => {
    const element = $(row);
    const href = element.find("a.rc-game[href*='/game/']").attr("href") ?? "";
    const id = href.match(/\/game\/(\d+)/)?.[1];
    const title = element.find(".rank-title").first().text().replace(/\s+/g, " ").trim();
    if (!id || !title) return [];

    const yearText = element.find(".rank-title-year").first().text();
    const year = Number(yearText.match(/\d{4}/)?.[0]);
    const englishText = element.find(".rank-eng").first().text().replace(/\s+/g, " ").trim();
    const englishTitle = englishText.replace(/\s*\(\d{4}\)\s*$/, "").trim();
    const thumbnailStyle = element.find(".rank-thumb").first().attr("style") ?? "";
    const thumbnail = thumbnailStyle.match(/url\(['\"]?([^'\")]+)['\"]?\)/)?.[1];

    return [{
      id,
      title,
      englishTitle,
      ...(year ? { year } : {}),
      ...(thumbnail && !thumbnail.includes("no-game.webp") ? { thumbnail } : {}),
    }];
  });
}

async function fetchPage(page) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const response = await fetch(`https://boardlife.co.kr/rank_ajax.php?pg=${page}`, {
      signal: AbortSignal.timeout(20_000),
      headers: {
        Accept: "text/html, */*; q=0.01",
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
        Referer: "https://boardlife.co.kr/rank",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "X-Requested-With": "XMLHttpRequest",
      },
    });
    if (response.headers.get("cf-mitigated") === "challenge" || response.status === 403) {
      throw new Error(`Boardlife blocked access to rank page ${page} (HTTP ${response.status}); preserving existing catalog.`);
    }
    if (response.ok) {
      const entries = parsePage(await response.text());
      const rankMore = response.headers.get("x-rank-more");
      const hasMore = rankMore === "1";
      if (!entries.length && (hasMore || page === 1)) {
        throw new Error(`Boardlife rank page ${page} did not contain valid game entries.`);
      }
      return { page, entries, hasMore, rankMore };
    }
    if (attempt === 5) throw new Error(`Boardlife rank page ${page} failed (${response.status}).`);
    const retryAfter = Number(response.headers.get("retry-after"));
    if (Number.isFinite(retryAfter) && retryAfter > 60) throw new Error(`Boardlife requested a retry after ${retryAfter}s; preserving existing catalog.`);
    await delay(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : attempt * 5_000);
  }
  throw new Error(`Boardlife rank page ${page} failed.`);
}

const entriesById = new Map();
let firstPage = 1;
let done = false;

while (!done) {
  const pages = Array.from({ length: batchSize }, (_, index) => firstPage + index);
  const results = await Promise.all(pages.map(fetchPage));
  for (const result of results.sort((left, right) => left.page - right.page)) {
    if (!result.entries.length || !["0", "1"].includes(result.rankMore)) {
      throw new Error(`Invalid or incomplete Boardlife rank page ${result.page}; preserving existing catalog.`);
    }
    for (const entry of result.entries) {
      if (!entriesById.has(entry.id)) entriesById.set(entry.id, entry);
    }
    if (!result.hasMore) { done = true; break; }
  }
  console.log(`SYNCED pages ${firstPage}-${firstPage + batchSize - 1}: games=${entriesById.size}`);
  firstPage += batchSize;
  if (!done) await delay(750);
}

const previousIds = new Set(previousCatalog.games.map(({ id }) => id));
const retainedIds = [...previousIds].filter((id) => entriesById.has(id)).length;
const requiredCount = Math.max(20_000, Math.ceil(previousIds.size * 0.95));
if (entriesById.size < requiredCount || retainedIds < Math.ceil(previousIds.size * 0.95)) {
  throw new Error(`Incomplete catalog: received ${entriesById.size} games, retained ${retainedIds}/${previousIds.size} previous IDs; preserving existing catalog.`);
}

// Keep games that disappeared from the ranking list so their titles remain searchable.
for (const game of previousCatalog.games) {
  if (!entriesById.has(game.id)) entriesById.set(game.id, game);
}
const games = [...entriesById.values()];
if (JSON.stringify(games) === JSON.stringify(previousCatalog.games)) {
  console.log("Catalog data is unchanged; preserving generatedAt.");
  process.exit(0);
}

const payload = {
  generatedAt: new Date().toISOString(),
  source: "https://boardlife.co.kr/rank_ajax.php",
  games,
};
await writeFile(outputPath, `${JSON.stringify(payload)}\n`);
console.log(`WROTE ${outputPath}: ${payload.games.length} games`);
