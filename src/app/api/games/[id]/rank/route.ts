import { load } from "cheerio";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const preferredRegion = "icn1";

async function getBggXml(endpoint: string, params: URLSearchParams, token: string) {
  const response = await fetch(`https://boardgamegeek.com/xmlapi2/${endpoint}?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(12000),
  });
  if (response.status !== 200) throw new Error(`BGG returned ${response.status}`);
  return load(await response.text(), { xmlMode: true });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^(?:bgg-)?\d+$/.test(id)) return NextResponse.json({ message: "올바른 게임 ID가 아닙니다." }, { status: 400 });
  const token = process.env.BGG_API_TOKEN;
  if (!token) return NextResponse.json({ message: "BGG 연결을 사용할 수 없습니다." }, { status: 503 });
  try {
    const game = await prisma.game.findUnique({ where: { boardlifeId: id }, select: { title: true, englishTitle: true, year: true } });
    if (!game) return NextResponse.json({ message: "등록된 게임을 찾지 못했습니다." }, { status: 404 });
    let bggId = id.startsWith("bgg-") ? id.slice(4) : undefined;
    if (!bggId) {
      const $ = await getBggXml("search", new URLSearchParams({ query: game.englishTitle || game.title, type: "boardgame,boardgameexpansion", exact: "1" }), token);
      const candidates = $("items > item").toArray().filter((item) => !game.year || $(item).find("yearpublished").attr("value") === String(game.year));
      if (candidates.length !== 1) return NextResponse.json({ rank: null, rating: null });
      bggId = $(candidates[0]).attr("id");
    }
    if (!bggId || !/^\d+$/.test(bggId)) return NextResponse.json({ rank: null, rating: null });
    const $ = await getBggXml("thing", new URLSearchParams({ id: bggId, stats: "1" }), token);
    const item = $("items > item").first();
    if (item.attr("id") !== bggId) throw new Error("BGG returned an unexpected game");
    const value = Number(item.find('statistics ratings ranks rank[name="boardgame"]').attr("value"));
    const rank = Number.isSafeInteger(value) && value > 0 ? value : null;
    const average = Number(item.find("statistics ratings average").attr("value"));
    const rating = Number.isFinite(average) && average >= 1 && average <= 10 ? average : null;
    return NextResponse.json({ rank, rating }, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=3600" } });
  } catch (error) {
    console.error("Failed to fetch BGG rank", error);
    return NextResponse.json({ message: "BGG 순위를 불러오지 못했습니다." }, { status: 502 });
  }
}
