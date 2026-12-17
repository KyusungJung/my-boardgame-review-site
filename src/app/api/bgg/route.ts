import { load } from "cheerio";
import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isAdmin(request)) return NextResponse.json({ message: "관리자 로그인이 필요합니다." }, { status: 401 });
  const token = process.env.BGG_API_TOKEN;
  if (!token) return NextResponse.json({ message: "서버에 BGG API 토큰이 설정되지 않았습니다." }, { status: 503 });
  const id = request.nextUrl.searchParams.get("id");
  const query = request.nextUrl.searchParams.get("query")?.trim();
  if (id ? !/^\d+$/.test(id) : !query || query.length < 2 || query.length > 100) {
    return NextResponse.json({ message: "올바른 게임 ID 또는 검색어를 입력하세요." }, { status: 400 });
  }
  const params = id ? new URLSearchParams({ id, stats: "1" }) : new URLSearchParams({ query: query!, type: "boardgame,boardgameexpansion" });
  try {
    const response = await fetch(`https://boardgamegeek.com/xmlapi2/${id ? "thing" : "search"}?${params}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`BGG returned ${response.status}`);
    const $ = load(await response.text(), { xmlMode: true });
    if (!id) {
      const candidates = $("items > item").toArray().slice(0, 30).map((item) => ({ id: $(item).attr("id"), title: $(item).find("name").first().attr("value"), year: $(item).find("yearpublished").attr("value"), type: $(item).attr("type") }));
      return NextResponse.json({ candidates });
    }
    const item = $("items > item").first();
    if (!item.length || item.attr("id") !== id) return NextResponse.json({ message: "BGG 게임 정보를 찾지 못했습니다." }, { status: 404 });
    const number = (selector: string) => {
      const value = item.find(selector).first().attr("value");
      const parsed = value ? Number(value) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    };
    const minTime = number("minplaytime");
    const maxTime = number("maxplaytime") ?? number("playingtime");
    const metadata = {
      year: number("yearpublished"), image: item.find("image").first().text() || undefined,
      minPlayers: number("minplayers"), maxPlayers: number("maxplayers"), minAge: number("minage"),
      playTime: maxTime ? `${minTime && minTime !== maxTime ? `${minTime}-` : ""}${maxTime}분` : undefined,
      complexity: number("averageweight"),
    };
    return NextResponse.json({ metadata });
  } catch (error) {
    console.error("BGG API request failed", error);
    return NextResponse.json({ message: "BGG 정보를 가져오지 못했습니다. 토큰과 서비스 상태를 확인해 주세요." }, { status: 502 });
  }
}
