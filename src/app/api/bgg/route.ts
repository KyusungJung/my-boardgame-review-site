import { load } from "cheerio";
import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isAdmin(request)) return NextResponse.json({ message: "관리자 로그인이 필요합니다." }, { status: 401 });
  const token = process.env.BGG_API_TOKEN;
  if (!token) return NextResponse.json({ message: "서버에 BGG API 토큰이 설정되지 않았습니다." }, { status: 503 });
  let id = request.nextUrl.searchParams.get("id");
  const query = request.nextUrl.searchParams.get("query")?.trim();
  if (id ? !/^\d+$/.test(id) : !query || query.length < 2 || query.length > 100) {
    return NextResponse.json({ message: "올바른 게임 ID 또는 검색어를 입력하세요." }, { status: 400 });
  }
  const autoMatch = request.nextUrl.searchParams.get("match") === "1";
  const expectedYear = request.nextUrl.searchParams.get("year");
  const normalizeTitle = (title: string) => title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  async function getXml(endpoint: string, params: URLSearchParams) {
    const response = await fetch(`https://boardgamegeek.com/xmlapi2/${endpoint}?${params}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`BGG returned ${response.status}`);
    return load(await response.text(), { xmlMode: true });
  }
  try {
    if (!id) {
      const $ = await getXml("search", new URLSearchParams({ query: query!, type: "boardgame,boardgameexpansion" }));
      const candidates = $("items > item").toArray().map((item) => ({
        id: $(item).attr("id") ?? "",
        title: $(item).find("name").first().attr("value") ?? "",
        year: $(item).find("yearpublished").attr("value"),
        type: $(item).attr("type"),
      }));
      const matches = candidates.filter((candidate) => normalizeTitle(candidate.title) === normalizeTitle(query!) && (!expectedYear || candidate.year === expectedYear));
      const uniqueIds = [...new Set(matches.map((candidate) => candidate.id))];
      if (autoMatch && uniqueIds.length === 1 && uniqueIds[0]) {
        id = uniqueIds[0];
      } else {
        const uniqueCandidates = Array.from(new Map(candidates.map((candidate) => [candidate.id, candidate])).values());
        return NextResponse.json({ candidates: uniqueCandidates.slice(0, 30) });
      }
    }
    const $ = await getXml("thing", new URLSearchParams({ id, stats: "1" }));
    const item = $("items > item").first();
    if (!item.length || item.attr("id") !== id) return NextResponse.json({ message: "BGG 게임 정보를 찾지 못했습니다." }, { status: 404 });
    const number = (selector: string) => {
      const value = item.find(selector).first().attr("value");
      const parsed = value ? Number(value) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    };
    const minTime = number("minplaytime");
    const maxTime = number("maxplaytime") ?? number("playingtime");
    const bestPlayerPoll = item.find('poll[name="suggested_numplayers"] results').toArray()
      .map((result) => ({
        players: Number($(result).attr("numplayers")),
        votes: Number($(result).find('result[value="Best"]').attr("numvotes")),
      }))
      .filter(({ players, votes }) => Number.isInteger(players) && players >= (number("minplayers") ?? 1) && players <= (number("maxplayers") ?? 20) && votes > 0)
      .sort((a, b) => b.votes - a.votes || a.players - b.players);
    const metadata = {
      year: number("yearpublished"), image: item.find("image").first().text() || undefined,
      minPlayers: number("minplayers"), maxPlayers: number("maxplayers"), bestPlayers: bestPlayerPoll[0]?.players, minAge: number("minage"),
      playTime: maxTime ? `${minTime && minTime !== maxTime ? `${minTime}-` : ""}${maxTime}분` : undefined,
      complexity: number("averageweight"),
    };
    if (!Object.values(metadata).some((value) => value !== undefined)) return NextResponse.json({ message: "BGG에서 사용할 수 있는 게임 정보를 찾지 못했습니다." }, { status: 502 });
    return NextResponse.json({ metadata });
  } catch (error) {
    console.error("BGG API request failed", error);
    return NextResponse.json({ message: "BGG 정보를 가져오지 못했습니다. 토큰과 서비스 상태를 확인해 주세요." }, { status: 502 });
  }
}
