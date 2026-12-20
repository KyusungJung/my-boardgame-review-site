import { getBoardGameGeekGameById } from "@/lib/boardgamegeek";
import { getBoardlifeGame } from "@/lib/boardlife";
import { searchBoardlife } from "@/lib/boardlife-search";
import { getBoardlifeSearchSnapshot, getBoardlifeSnapshotGame, searchBoardlifeGameCatalog } from "@/lib/boardlife-search-snapshots";
import type { BoardGameMetadata, BoardlifeSearchResult } from "@/lib/types";

const BOARDLIFE_BASE_URL = "https://boardlife.co.kr";

type GameCatalogEntry = BoardlifeSearchResult & {
  bggId?: string;
  bggSlug?: string;
  metadata?: Partial<Pick<BoardGameMetadata, "minPlayers" | "maxPlayers" | "bestPlayers" | "minAge" | "playTime" | "complexity" | "boardlifeRating" | "description" | "autoTags">>;
};

export type GameMetadataSeed = Partial<Pick<BoardlifeSearchResult, "title" | "englishTitle" | "year" | "thumbnail" | "image">>;

// Verified against Boardlife's autocomplete response and the corresponding BGG pages.
const VERIFIED_GAME_CATALOG: GameCatalogEntry[] = [
  {
    id: "22693",
    title: "카탄 카드게임: 길 위에서",
    englishTitle: "Catan: On the Road",
    year: 2026,
    bggId: "464675",
    bggSlug: "catan-on-the-road",
  },
  {
    // Detail fields verified at https://boardlife.co.kr/game/5572 on 2026-09-16.
    id: "5572",
    title: "팬데믹 레거시: 시즌 1",
    englishTitle: "Pandemic Legacy: Season 1",
    year: 2015,
    thumbnail: "https://img.boardlife.co.kr/data/photo/2024/04/07/1712424660-580537_w100.jpg",
    image: "https://img.boardlife.co.kr/data/photo/2024/04/07/1712424660-580537_w300.jpg",
    metadata: {
      minPlayers: 2,
      maxPlayers: 4,
      minAge: 13,
      playTime: "60분",
      complexity: 2.83,
      boardlifeRating: 8.4,
      description: "질병 확산을 막기 위해 함께 행동하는 협력 캠페인 게임입니다. 여러 차례의 플레이에 걸쳐 이야기가 이어지며, 이전 게임의 결과가 다음 게임에 영향을 줍니다. 각자 맡은 역할의 능력을 활용해 도시의 질병을 치료하고 치료제를 연구합니다.",
    },
  },
  {
    id: "18905",
    title: "뒤집어줘! 캡틴",
    englishTitle: "Captain Flip",
    year: 2024,
    thumbnail: "https://img.boardlife.co.kr/data/photo/2024/10/22/1729536110-255312_w100.png",
    image: "https://img.boardlife.co.kr/data/photo/2024/10/22/1729536110-255312_w300.png",
    bggId: "393325",
    bggSlug: "captain-flip",
  },
  {
    id: "19591",
    title: "뒤집어줘! 캡틴: 크라켄의 턱",
    englishTitle: "Captain Flip: In the Jaws of the Kraken",
    year: 2024,
    thumbnail: "https://img.boardlife.co.kr/data/photo/2024/07/08/1720448183-313703_w100.jpg",
    image: "https://img.boardlife.co.kr/data/photo/2024/07/08/1720448183-313703_w300.jpg",
    bggId: "413556",
    bggSlug: "captain-flip-in-the-jaws-of-the-kraken",
  },
  {
    id: "21862",
    title: "뒤집어줘! 캡틴: 폭탄 섬",
    englishTitle: "Captain Flip: Isla Bomba",
    year: 2026,
    thumbnail: "https://img.boardlife.co.kr/data/photo/2026/02/28/1772238774-68621_w100.jpeg",
    image: "https://img.boardlife.co.kr/data/photo/2026/02/28/1772238774-68621_w300.jpeg",
    bggId: "458424",
    bggSlug: "captain-flip-isla-bomba",
  },
  {
    id: "518",
    title: "하나비",
    englishTitle: "Hanabi",
    year: 2010,
    thumbnail: "https://img.boardlife.co.kr/wys2/swf_upload/2022/01/12/1641926946514587_lg_w100.jpg",
    image: "https://img.boardlife.co.kr/wys2/swf_upload/2022/01/12/1641926946514587_lg_w300.jpg",
    bggId: "98778",
    bggSlug: "hanabi",
  },
  {
    id: "8373",
    title: "하나비: 거대한 불꽃",
    englishTitle: "Hanabi: Grands Feux",
    year: 2015,
    thumbnail: "https://img.boardlife.co.kr/wys2/swf_upload/2023/07/31/1690734168223555_lg_w100.jpg",
    image: "https://img.boardlife.co.kr/wys2/swf_upload/2023/07/31/1690734168223555_lg_w300.jpg",
    bggId: "290357",
    bggSlug: "hanabi-deluxe-what-a-show",
  },
  {
    id: "7771",
    title: "하나비: 마스터 장인 확장",
    englishTitle: "Hanabi: Master Artisan Expansion",
    year: 2015,
    thumbnail: "https://img.boardlife.co.kr/wys2/swf_upload/2023/04/21/1682017528336369_lg_w100.jpg",
    image: "https://img.boardlife.co.kr/wys2/swf_upload/2023/04/21/1682017528336369_lg_w300.jpg",
    bggId: "183833",
    bggSlug: "hanabi-master-artisan-expansion",
  },
  {
    id: "21483",
    title: "이레이저",
    englishTitle: "Eraser",
    year: 2024,
    thumbnail: "https://img.boardlife.co.kr/data/photo/2026/07/24/1784828105-519122_w100.png",
    image: "https://img.boardlife.co.kr/data/photo/2026/07/24/1784828105-519122_w300.png",
    metadata: {
      minPlayers: 3,
      maxPlayers: 6,
      minAge: 14,
      playTime: "30분",
      boardlifeRating: 8,
      autoTags: ["의사소통 제한", "추론", "파티 게임"],
    },
  },
  {
    id: "21271",
    title: "죄악의 카니발",
    englishTitle: "Carnival of Sins",
    year: 2025,
    thumbnail: "https://img.boardlife.co.kr/data/photo/2026/07/09/1783555482-972469_w100.png",
    image: "https://img.boardlife.co.kr/data/photo/2026/07/09/1783555482-972469_w300.png",
    bggId: "447379",
    bggSlug: "carnival-of-sins",
    metadata: {
      minPlayers: 2,
      maxPlayers: 5,
      minAge: 14,
      playTime: "10-20분",
      boardlifeRating: 6.6,
      description: "뉴올리언스의 카니발을 배경으로 주사위와 속임수를 활용하는 게임입니다. 7라운드 동안 각자 아직 사용하지 않은 일곱 죄악 카드 중 하나를 비밀리에 선택해 공개하고, 카드의 효과로 주사위를 가져오거나 조작하며 점수를 얻습니다. 마지막 라운드가 끝났을 때 가장 많은 점수를 얻은 플레이어가 카니발의 군주가 됩니다.",
      autoTags: ["주사위 굴림", "핸드 관리", "카드 게임", "블러핑"],
    },
  },
];

function normalizedSearchText(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("ko").replace(/[^\p{L}\p{N}]+/gu, "");
}

function catalogSearchResults(word: string) {
  const query = normalizedSearchText(word);
  if (!query) return [];
  return VERIFIED_GAME_CATALOG.filter((entry) => normalizedSearchText(`${entry.title} ${entry.englishTitle}`).includes(query));
}

// This catalog is also used as a local title/link index for BGG results.
export function searchLocalGameCatalog(word: string): BoardlifeSearchResult[] {
  const correctedWord = word.replace(/\braod\b/gi, "road");
  const verifiedResults = catalogSearchResults(correctedWord).map(({ bggSlug: _bggSlug, metadata: _metadata, ...result }) => result);
  const localResults = [...verifiedResults, ...(getBoardlifeSearchSnapshot(correctedWord) ?? []), ...searchBoardlifeGameCatalog(correctedWord)];
  return localResults.filter((result, index) => localResults.findIndex((candidate) => candidate.id === result.id) === index);
}

export async function searchGameCatalog(word: string): Promise<BoardlifeSearchResult[]> {
  const correctedWord = word.replace(/\braod\b/gi, "road");
  const localResults = searchLocalGameCatalog(correctedWord);
  if (localResults.length) return localResults;

  try {
    return await searchBoardlife(correctedWord);
  } catch (error) {
    console.warn("Boardlife live search unavailable; returning no unverified results.", error);
    return [];
  }
}

function fallbackDescription(entry: GameCatalogEntry) {
  const year = entry.year ? `${entry.year}년작 ` : "";
  return `${entry.title}(${entry.englishTitle})의 Boardlife 등록 정보입니다. ${year}보드게임이며 게임 ID는 ${entry.id}입니다.`;
}

export async function getGameCatalogMetadata(id: string, forceRefresh = false, seed?: GameMetadataSeed): Promise<BoardGameMetadata> {
  const entry: GameCatalogEntry | undefined = VERIFIED_GAME_CATALOG.find((candidate) => candidate.id === id) ?? getBoardlifeSnapshotGame(id);
  if (!entry) return getBoardlifeGame(id, forceRefresh, seed);

  // Search snapshots intentionally contain only the autocomplete fields. They
  // must not become the detail response, or games present in a snapshot will
  // bypass Boardlife's detailed metadata entirely.
  const detailSeed = { ...entry, ...seed };
  try {
    const boardlifeMetadata = await getBoardlifeGame(id, forceRefresh, detailSeed);
    return {
      ...entry,
      ...boardlifeMetadata,
      title: boardlifeMetadata.title === "이름 없음" ? entry.title : boardlifeMetadata.title,
      englishTitle: boardlifeMetadata.englishTitle || entry.englishTitle,
      year: boardlifeMetadata.year ?? entry.year,
      image: boardlifeMetadata.image ?? entry.image ?? entry.thumbnail,
      thumbnail: boardlifeMetadata.thumbnail ?? entry.thumbnail ?? entry.image,
      minPlayers: boardlifeMetadata.minPlayers ?? entry.metadata?.minPlayers,
      maxPlayers: boardlifeMetadata.maxPlayers ?? entry.metadata?.maxPlayers,
      bestPlayers: boardlifeMetadata.bestPlayers ?? entry.metadata?.bestPlayers,
      minAge: boardlifeMetadata.minAge ?? entry.metadata?.minAge,
      playTime: boardlifeMetadata.playTime ?? entry.metadata?.playTime,
      complexity: boardlifeMetadata.complexity ?? entry.metadata?.complexity,
      boardlifeRating: boardlifeMetadata.boardlifeRating ?? entry.metadata?.boardlifeRating,
      description: entry.metadata?.description ?? boardlifeMetadata.description,
      autoTags: boardlifeMetadata.autoTags?.length ? boardlifeMetadata.autoTags : entry.metadata?.autoTags ?? [],
    };
  } catch (error) {
    console.warn(`Boardlife detail metadata failed for game ${id}; using catalog fallbacks.`, error);
  }

  const bggData = entry.bggId && entry.bggSlug
    ? await getBoardGameGeekGameById(entry.bggId, entry.bggSlug).catch((error) => {
      console.warn(`Exact BoardGameGeek metadata failed for Boardlife game ${id}`, error);
      return undefined;
    })
    : undefined;
  const metadata = bggData?.metadata;

  return {
    id: entry.id,
    title: entry.title,
    englishTitle: entry.englishTitle,
    bggId: entry.bggId,
    year: entry.year ?? metadata?.year,
    thumbnail: entry.thumbnail,
    image: entry.image,
    sourceUrl: `${BOARDLIFE_BASE_URL}/game/${entry.id}`,
    minPlayers: entry.metadata?.minPlayers ?? metadata?.minPlayers,
    maxPlayers: entry.metadata?.maxPlayers ?? metadata?.maxPlayers,
    bestPlayers: entry.metadata?.bestPlayers ?? metadata?.bestPlayers,
    minAge: entry.metadata?.minAge ?? metadata?.minAge,
    playTime: entry.metadata?.playTime ?? metadata?.playTime,
    complexity: entry.metadata?.complexity ?? metadata?.complexity,
    boardlifeRating: entry.metadata?.boardlifeRating ?? metadata?.boardlifeRating,
    description: entry.metadata?.description ?? bggData?.description ?? fallbackDescription(entry),
    autoTags: entry.metadata?.autoTags ?? [],
    sourceFetchedAt: new Date().toISOString(),
  };
}
