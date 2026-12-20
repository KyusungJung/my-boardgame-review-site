import { load } from "cheerio";
import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { translateToKorean } from "@/lib/boardgamegeek";
import { searchLocalGameCatalog } from "@/lib/game-catalog";

export const dynamic = "force-dynamic";

// Match BGG categories and mechanisms to the collection's Korean tag vocabulary.
const bggTags: Record<string, string> = {
  "Abstract Strategy": "추상전략",
  "Adventure": "모험",
  "Animals": "동물",
  "Bluffing": "블러핑",
  "Card Game": "카드 게임",
  "Children's Game": "어린이게임",
  "Deduction": "추론",
  "Economic": "경제",
  "Educational": "교육",
  "Farming": "농업",
  "Party Game": "파티 게임",
  "Puzzle": "퍼즐",
  "Transportation": "운송",
  "Wargame": "워게임",
  "Campaign / Battle Card Driven": "캠페인",
  "Cooperative Game": "협력 게임",
  "Deck, Bag, and Pool Building": "덱,백,풀 빌딩",
  "Dice Rolling": "주사위 굴림",
  "End Game Bonuses": "게임 종료 보너스",
  "Hand Management": "핸드 관리",
  "Negotiation": "협상",
  "Open Drafting": "오픈 드래프팅",
  "Point to Point Movement": "지점 간 이동",
  "Push Your Luck": "운걸기",
  "Resource to Move": "자원 이동",
  "Rondel": "론델",
  "Set Collection": "셋 컬렉션",
  "Storytelling": "스토리텔링",
  "Tile Placement": "타일 놓기",
  "Track Movement": "트랙 이동",
  "Variable Set-up": "가변 세팅",
  "Worker Placement": "일꾼 놓기",
  "Area Majority / Influence": "영역 영향력",
  "Area Movement": "영역 이동",
  "Action Points": "행동 포인트",
  "Auction/Bidding": "경매",
  "Modular Board": "모듈형 보드",
  "Network and Route Building": "네트워크 및 경로 건설",
  "Engine Building": "엔진 빌딩",
  "Victory Points as a Resource": "자원 승점",
  "Solo / Solitaire Game": "1인 게임",
};

export async function GET(request: NextRequest) {
  if (!isAdmin(request)) return NextResponse.json({ message: "관리자 로그인이 필요합니다." }, { status: 401 });
  const token = process.env.BGG_API_TOKEN;
  if (!token) return NextResponse.json({ message: "서버에 BGG API 토큰이 설정되지 않았습니다." }, { status: 503 });
  let id = request.nextUrl.searchParams.get("id");
  const query = request.nextUrl.searchParams.get("query")?.trim().replace(/\braod\b/gi, "road");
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
      const aliases = searchLocalGameCatalog(query!);
      const exactAlias = aliases.find((game) => normalizeTitle(game.title) === normalizeTitle(query!) && game.englishTitle);
      const bggQuery = exactAlias?.englishTitle || query!;
      const $ = await getXml("search", new URLSearchParams({ query: bggQuery, type: "boardgame,boardgameexpansion" }));
      const candidates = $("items > item").toArray().map((item) => ({
        id: $(item).attr("id") ?? "",
        title: $(item).find("name").first().attr("value") ?? "",
        year: $(item).find("yearpublished").attr("value"),
        type: $(item).attr("type"),
      }));
      const matches = candidates.filter((candidate) => normalizeTitle(candidate.title) === normalizeTitle(bggQuery) && (!expectedYear || candidate.year === expectedYear));
      const uniqueIds = [...new Set(matches.map((candidate) => candidate.id))];
      if (autoMatch && uniqueIds.length === 1 && uniqueIds[0]) {
        id = uniqueIds[0];
      } else {
        const uniqueCandidates = Array.from(new Map(candidates.map((candidate) => [candidate.id, candidate])).values());
        return NextResponse.json({ candidates: uniqueCandidates.slice(0, 30).map((candidate) => {
          // Alias and link only: the BGG ID, release year and metadata come from BGG.
          const matches = [...aliases, ...searchLocalGameCatalog(candidate.title)]
            .filter((game) => game.bggId === candidate.id || (candidate.year && String(game.year) === candidate.year && normalizeTitle(game.englishTitle) === normalizeTitle(candidate.title)));
          const uniqueMatches = [...new Map(matches.map((game) => [game.id, game])).values()];
          const alias = uniqueMatches.length === 1 ? uniqueMatches[0] : undefined;
          return {
            ...candidate,
            koreanTitle: alias?.title,
            boardlifeUrl: alias ? `https://boardlife.co.kr/game/${alias.id}` : undefined,
          };
        }) });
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
    const autoTags = [...new Set(item.find('link[type="boardgamecategory"], link[type="boardgamemechanic"]').toArray()
      .map((link) => bggTags[$(link).attr("value") ?? ""])
      .filter((tag): tag is string => Boolean(tag)))];
    const complexity = number("averageweight");
    const englishDescription = load(item.find("description").first().text()).text().replace(/\s+/g, " ").trim();
    let description: string | undefined;
    if (englishDescription) {
      try {
        const translated = await translateToKorean(englishDescription.slice(0, 1500));
        if (translated && /[\uac00-\ud7a3]/.test(translated)) description = translated;
      } catch (error) {
        console.warn("BGG description translation failed", error);
      }
    }
    const metadata = {
      year: number("yearpublished"), image: item.find("image").first().text() || undefined,
      minPlayers: number("minplayers"), maxPlayers: number("maxplayers"), bestPlayers: bestPlayerPoll[0]?.players, minAge: number("minage"),
      playTime: maxTime ? `${minTime && minTime !== maxTime ? `${minTime}-` : ""}${maxTime}분` : undefined,
      complexity: complexity === undefined ? undefined : Number(complexity.toFixed(2)),
      autoTags: autoTags.length ? autoTags : undefined,
      description,
    };
    if (!Object.values(metadata).some((value) => value !== undefined)) return NextResponse.json({ message: "BGG에서 사용할 수 있는 게임 정보를 찾지 못했습니다." }, { status: 502 });
    return NextResponse.json({ metadata });
  } catch (error) {
    console.error("BGG API request failed", error);
    return NextResponse.json({ message: "BGG 정보를 가져오지 못했습니다. 토큰과 서비스 상태를 확인해 주세요." }, { status: 502 });
  }
}
