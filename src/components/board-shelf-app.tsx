"use client";

import {
  Alert,
  App,
  Avatar,
  Button,
  Card,
  Carousel,
  Checkbox,
  Col,
  ConfigProvider,
  Divider,
  Dropdown,
  Drawer,
  Empty,
  Form,
  Image,
  Input,
  InputNumber,
  Layout,
  List,
  Menu,
  Modal,
  Pagination,
  Rate,
  Radio,
  Row,
  Select,
  Slider,
  Space,
  Statistic,
  Steps,
  Tag,
  Tabs,
  Typography,
  Upload,
  message,
} from "antd";
import {
  BookOutlined,
  CompassOutlined,
  CheckCircleOutlined,
  DashboardOutlined,
  EditOutlined,
  HeartOutlined,
  LockOutlined,
  LinkOutlined,
  LogoutOutlined,
  MenuOutlined,
  InboxOutlined,
  OrderedListOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SearchOutlined,
  ShareAltOutlined,
  TeamOutlined,
  UserOutlined,
  YoutubeOutlined,
} from "@ant-design/icons";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { BgtiGuide } from "@/components/bgti-guide";
import { bgtiAxes, bgtiSummary, estimateBgtiWeights, normalizeBgtiWeights } from "@/lib/bgti";
import { hasDisplayableGameDescription, hasUsableGameDescription } from "@/lib/game-description";
import { buildTagRecommendationGroups } from "@/lib/tag-recommendations";
import type { BoardGameMetadata, BoardlifeSearchResult, CollectionGame, GamePlaylist, GameVideo, MeetingRecommendation, MeetingRecommendationResponse, PlayPhoto } from "@/lib/types";

type PendingPlayPhoto = {
  file: File;
  previewUrl: string;
  caption: string;
  blob?: { url: string; pathname: string };
};

const { Header, Content } = Layout;

function normalizedGameTitle(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function gameSourceName(id: string) {
  return id.startsWith("bgg-") ? "BGG" : "Boardlife";
}

const pageMetadata = {
  dashboard: { title: "홈", description: "내 컬렉션에서 오늘 꺼낼 게임을 찾아보세요." },
  collection: { title: "게임 목록", description: "등록한 보드게임과 플레이 기록을 확인하세요." },
  recommend: { title: "모임 추천", description: "참가 인원과 취향에 맞는 게임을 찾아보세요." },
  bgti: { title: "BGTI", description: "보드게임 성향 지표와 16가지 게이머 타입을 살펴보세요." },
  playlists: { title: "플레이리스트", description: "게임을 골라 순서를 정하고, 플레이 계획을 공유하세요." },
  registration: { title: "게임 추가", description: "Boardlife와 BGG에서 게임을 찾아 컬렉션에 등록하세요." },
  detail: { title: "게임 상세", description: "보드게임 정보와 플레이 기록을 확인하세요." },
};
const navigationItems = [
  { key: "dashboard", icon: <DashboardOutlined />, label: "홈" },
  { key: "collection", icon: <BookOutlined />, label: "게임 목록" },
  { key: "recommend", icon: <TeamOutlined />, label: "모임 추천" },
  { key: "bgti", icon: <CompassOutlined />, label: "BGTI" },
  { key: "playlists", icon: <OrderedListOutlined />, label: "플레이리스트" },
];

const statusLabel = { owned: "보유", wishlist: "위시리스트", played: "플레이 완료", disposed: "방출" } as const;
const disposalReasonLabel = {
  resold: "중고 판매",
  gifted: "선물·나눔",
  lack_of_space: "공간 부족",
  not_played: "플레이 빈도 낮음",
  not_for_me: "취향과 맞지 않음",
  other: "기타",
} as const;
const disposalReasonOptions = Object.entries(disposalReasonLabel).map(([value, label]) => ({ value, label }));
const strategyTags = ["전략게임", "자원 승점", "엔진 빌딩", "일꾼 놓기", "덱,백,풀 빌딩", "영역 건설"];
const partyTags = ["파티게임", "파티 게임", "운걸기", "주사위 굴림", "협력 게임", "어린이게임"];
const familyTags = ["가족게임", "가족 게임", "어린이게임", "어린이 게임"];
const mechanismOptions = [
  { value: "일꾼 놓기", tags: ["일꾼 놓기"] },
  { value: "오픈 드래프팅", tags: ["오픈 드래프팅", "드래프팅"] },
  { value: "운과 주사위", tags: ["운걸기", "주사위 굴림", "주사위"] },
  { value: "덱 빌딩", tags: ["덱,백,풀 빌딩"] },
  { value: "타일 놓기", tags: ["타일 놓기", "영역 건설"] },
  { value: "셋 컬렉션", tags: ["셋 컬렉션"] },
  { value: "협력 게임", tags: ["협력 게임"] },
  { value: "카드 게임", tags: ["카드 게임", "핸드 관리"] },
];
const PLAYLIST_SHARE_PREVIEW_VERSION = "3";
const ownerNickname = "스플린이";
const DASHBOARD_CACHE_KEY = "board-shelf:dashboard-cache:v1";

type DashboardSnapshot = {
  games: CollectionGame[];
  playlists: GamePlaylist[];
  featuredGameId: string | null;
};

function readDashboardSnapshot(): DashboardSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const snapshot = JSON.parse(window.sessionStorage.getItem(DASHBOARD_CACHE_KEY) ?? "null") as DashboardSnapshot | null;
    return snapshot && Array.isArray(snapshot.games) && Array.isArray(snapshot.playlists) ? snapshot : null;
  } catch {
    return null;
  }
}

function saveDashboardSnapshot(snapshot: DashboardSnapshot) {
  try {
    window.sessionStorage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // The cache is only a return-navigation enhancement.
  }
}

function hasPersonalRating<T extends Pick<CollectionGame, "personalRating">>(game: T): game is T & { personalRating: number } {
  return typeof game.personalRating === "number" && game.personalRating > 0;
}

function Cover({ game, size = "regular" }: { game: Pick<BoardlifeSearchResult, "title" | "image" | "thumbnail">; size?: "small" | "regular" }) {
  const imageUrl = game.image || game.thumbnail;
  const [failedImageUrl, setFailedImageUrl] = useState<string | undefined>();
  return imageUrl && failedImageUrl !== imageUrl
    ? <img className={`cover ${size}`} src={imageUrl} alt={`${game.title} 표지`} onError={() => setFailedImageUrl(imageUrl)} />
    : <div className={`cover ${size} cover-fallback`} aria-label={`${game.title} 표지 없음`}>{game.title.slice(0, 2)}</div>;
}

function HomeGameRail({ title, games, onGame, onMore }: { title: string; games: CollectionGame[]; onGame: (game: CollectionGame) => void; onMore: () => void }) {
  return <section className="home-rail"><div className="home-rail-heading"><Typography.Title level={4}>{title}</Typography.Title><Button type="link" onClick={onMore}>더보기</Button></div><div className="home-game-rail">{games.map((game) => <button type="button" className="home-game-card" key={game.id} onClick={() => onGame(game)}><Cover game={game} /><span>{game.title}</span></button>)}</div></section>;
}

function HomeTagRail({ groups, onTag }: { groups: Array<{ tag: string; games: CollectionGame[]; rankedGames: CollectionGame[] }>; onTag: (tag: string, games: CollectionGame[]) => void }) {
  return <section className="home-rail"><div className="home-rail-heading"><Typography.Title level={4}>태그별 추천</Typography.Title><Button type="link" onClick={() => onTag(groups[0]?.tag ?? "", groups[0]?.rankedGames ?? [])}>더보기</Button></div><div className="home-tag-rail">{groups.map(({ tag, games, rankedGames }) => <button type="button" key={tag} onClick={() => onTag(tag, rankedGames)}><Cover game={games[0] ?? { title: tag }} /><span>{tag}</span></button>)}</div></section>;
}

function BoardlifeIcon() {
  return <img className="boardlife-favicon" src="/boardlife-icon.svg" alt="" aria-hidden="true" />;
}

function GameStatusTag({ status }: { status: CollectionGame["status"] }) {
  const icon = status === "wishlist" ? <HeartOutlined /> : status === "played" ? <PlayCircleOutlined /> : status === "disposed" ? <InboxOutlined /> : <CheckCircleOutlined />;
  const color = status === "wishlist" ? "magenta" : status === "played" ? "green" : status === "disposed" ? "orange" : "blue";
  return <Tag className="game-status-tag" color={color} icon={icon}>{statusLabel[status]}</Tag>;
}

function estimatePlayTimeMinutes(playTime?: string) {
  const numbers = playTime?.match(/\d+/g)?.map(Number).filter((value) => Number.isFinite(value) && value > 0) ?? [];
  if (numbers.length >= 2) return Math.round((numbers[0] + numbers[1]) / 2);
  return numbers[0] ?? 30;
}

function videoIdFromUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.hostname === "youtu.be") return url.pathname.slice(1) || null;
    if (url.hostname.endsWith("youtube.com")) return url.searchParams.get("v") || url.pathname.match(/\/(?:embed|shorts)\/([^/]+)/)?.[1] || null;
  } catch {
    return null;
  }
  return null;
}

const HERO_SUMMARY_MAX_LENGTH_DESKTOP = 150;
const HERO_SUMMARY_MAX_LENGTH_MOBILE = 86;

function limitTextWithEllipsis(text: string, maxLength: number) {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trimEnd()}…`;
}

function getHomeHeroSummary(featuredGame: CollectionGame) {
  const review = featuredGame.review?.trim();
  if (review) return review;
  const description = featuredGame.description?.trim();
  if (description && hasUsableGameDescription(description)) return description;
  return "게임 정보와 플레이 기록을 확인해 보세요.";
}

function isRecentlyUpdated(game: CollectionGame) {
  return new Date(game.updatedAt).getTime() - new Date(game.createdAt).getTime() > 1000;
}

function pickRandomGame(games: CollectionGame[]) {
  if (!games.length) return null;
  return games[Math.floor(Math.random() * games.length)];
}

function BoardGameLoading() {
  return <section className="boardgame-loading" aria-live="polite" aria-busy="true"><div className="rolling-dice" aria-hidden="true"><span /><span /><span /><span /><span /></div><Typography.Title level={2}>게임장을 준비하고 있어요</Typography.Title><Typography.Paragraph>컬렉션과 플레이 기록을 불러오는 중입니다.</Typography.Paragraph></section>;
}

function HomeLoadingSkeleton() {
  const railLabels = ["최근 업데이트", "최근 등록", "가장 많이 플레이한 게임"];
  return <div className="home-loading-skeleton" aria-hidden="true">
    <section className="home-hero home-hero-skeleton">
      <div className="home-hero-copy">
        <span className="skeleton-line skeleton-title" />
        <span className="skeleton-line skeleton-copy" />
        <span className="skeleton-line skeleton-copy short" />
        <span className="skeleton-button" />
      </div>
      <div className="home-hero-media"><span className="skeleton-cover" /></div>
    </section>
    {railLabels.map((label) => <section className="home-rail skeleton-rail" key={label}>
      <div className="home-rail-heading"><Typography.Title level={4}>{label}</Typography.Title><span className="skeleton-link" /></div>
      <div className="home-game-rail">{Array.from({ length: 5 }, (_, index) => <article className="home-game-card skeleton-card" key={index}><span className="skeleton-card-image" /><span className="skeleton-card-title" /></article>)}</div>
    </section>)}
  </div>;
}

function GameDescriptionLoading() {
  return <div className="game-description-loading" role="status" aria-label="게임 설명을 불러오는 중입니다."><span /><span /><span /></div>;
}

export function BoardShelfApp() {
  const [collection, setCollection] = useState<CollectionGame[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [featuredGameId, setFeaturedGameId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [collectionQuery, setCollectionQuery] = useState("");
  const [collectionStatusFilter, setCollectionStatusFilter] = useState<CollectionGame["status"]>("owned");
  const deferredQuery = useDeferredValue(query);
  const [candidates, setCandidates] = useState<BoardlifeSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BoardGameMetadata | null>(null);
  const [viewingGame, setViewingGame] = useState<CollectionGame | null>(null);
  const [searching, setSearching] = useState(false);
  const [loadingDetail, startDetailTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [loginPassword, setLoginPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [activeMenu, setActiveMenu] = useState("dashboard");
  const activeMenuRef = useRef("dashboard");
  const adminLoginReturnRef = useRef<{ key: string; gameId?: string } | null>(null);
  const editReturnTargetRef = useRef<{ key: string; gameId?: string } | null>(null);
  const skipNextSearchQueryRef = useRef<string | null>(null);
  const sharedGameAppliedRef = useRef(false);
  const descriptionCacheRef = useRef(new Map<string, string | null>());
  const descriptionRequestsRef = useRef(new Set<string>());
  const recommendedGameIdsRef = useRef<string[]>([]);
  const recommendationVariationRef = useRef(0);
  const [navigationStack, setNavigationStack] = useState<string[]>([]);
  const [people, setPeople] = useState(4);
  const [familyGameOnly, setFamilyGameOnly] = useState(false);
  const [recommendationStep, setRecommendationStep] = useState(0);
  const [recommendationLimitMode, setRecommendationLimitMode] = useState<"duration" | "count">("count");
  const [recommendationDuration, setRecommendationDuration] = useState(120);
  const [recommendationGameCount, setRecommendationGameCount] = useState(5);
  const [playStyle, setPlayStyle] = useState<"strategy" | "balanced" | "party">("balanced");
  const [preferredMechanisms, setPreferredMechanisms] = useState<string[]>([]);
  const [recommendations, setRecommendations] = useState<MeetingRecommendation[]>([]);
  const [recommendationSource, setRecommendationSource] = useState<MeetingRecommendationResponse["externalSource"] | null>(null);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [tagGallery, setTagGallery] = useState<{ tag: string; games: CollectionGame[]; sortLabel: string } | null>(null);
  const [loadingGameDescriptionId, setLoadingGameDescriptionId] = useState<string | null>(null);
  const [refreshingGameImage, setRefreshingGameImage] = useState(false);
  const [bggQuery, setBggQuery] = useState("");
  const [bggCandidates, setBggCandidates] = useState<Array<{ id: string; title: string; year?: string; type?: string }>>([]);
  const [loadingBgg, setLoadingBgg] = useState(false);
  const bggRequestRef = useRef<AbortController | null>(null);
  const registrationSearchRequestRef = useRef<AbortController | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [photoCaption, setPhotoCaption] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pendingPlayPhotos, setPendingPlayPhotos] = useState<PendingPlayPhoto[]>([]);
  const photoPreviewUrls = useRef(new Set<string>());
  const photoUploadQueue = useRef(Promise.resolve());
  const [videoCandidates, setVideoCandidates] = useState<GameVideo[]>([]);
  const [videoSearchPage, setVideoSearchPage] = useState(1);
  const [videoSearchPageTokens, setVideoSearchPageTokens] = useState<Array<string | undefined>>([undefined]);
  const [searchingVideos, setSearchingVideos] = useState(false);
  const [videoSearchError, setVideoSearchError] = useState<string | null>(null);
  const [manualVideoUrl, setManualVideoUrl] = useState("");
  const [addingManualVideo, setAddingManualVideo] = useState(false);
  const [playlists, setPlaylists] = useState<GamePlaylist[]>([]);
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [playlistDescription, setPlaylistDescription] = useState("");
  const [playlistQuery, setPlaylistQuery] = useState("");
  const [playlistGameIds, setPlaylistGameIds] = useState<string[]>([]);
  const [editingPlaylistShareId, setEditingPlaylistShareId] = useState<string | null>(null);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [savingRecommendationPlaylist, setSavingRecommendationPlaylist] = useState(false);
  const [draggingPlaylistGameId, setDraggingPlaylistGameId] = useState<string | null>(null);
  const playlistGameIdsRef = useRef<string[]>([]);
  const [shareTargetPlaylist, setShareTargetPlaylist] = useState<GamePlaylist | null>(null);
  const [isHeroMobileViewport, setIsHeroMobileViewport] = useState(false);
  const hasCachedDashboardRef = useRef(false);
  const [form] = Form.useForm<CollectionGame>();
  const selectedVideos = Form.useWatch("videos", form) ?? [];
  const selectedBgtiWeights = Form.useWatch("bgtiWeights", form);
  const selectedStatus = Form.useWatch("status", form);
  const [messageApi, messageContext] = message.useMessage();

  playlistGameIdsRef.current = playlistGameIds;

  useLayoutEffect(() => {
    const snapshot = readDashboardSnapshot();
    if (!snapshot) return;
    hasCachedDashboardRef.current = true;
    setCollection(snapshot.games);
    setFeaturedGameId(snapshot.featuredGameId);
    setPlaylists(snapshot.playlists);
    setInitialLoading(false);
  }, []);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        const [gamesResponse, sessionResponse, playlistsResponse] = await Promise.all([fetch("/api/games", { cache: "no-store" }), fetch("/api/auth/session", { cache: "no-store" }), fetch("/api/playlists", { cache: "no-store" })]);
        const games = gamesResponse.ok ? await gamesResponse.json() as CollectionGame[] : [];
        const session = sessionResponse.ok ? await sessionResponse.json() as { authenticated: boolean; expiresAt?: number | null } : { authenticated: false, expiresAt: null };
        const loadedPlaylists = playlistsResponse.ok ? await playlistsResponse.json() as GamePlaylist[] : [];
        const loadedGames = Array.isArray(games) ? games : [];
        for (const game of loadedGames) {
          if (hasUsableGameDescription(game.description)) descriptionCacheRef.current.set(game.id, game.description ?? null);
        }
        const randomFeaturedGame = pickRandomGame(loadedGames.filter(isRecentlyUpdated));
        setCollection(loadedGames);
        setFeaturedGameId(randomFeaturedGame?.id ?? null);
        setIsAdmin(session.authenticated);
        setSessionExpiresAt(session.authenticated ? session.expiresAt ?? null : null);
        const nextPlaylists = Array.isArray(loadedPlaylists) ? loadedPlaylists : [];
        setPlaylists(nextPlaylists);
        saveDashboardSnapshot({ games: loadedGames, playlists: nextPlaylists, featuredGameId: randomFeaturedGame?.id ?? null });
      } catch {
        if (!hasCachedDashboardRef.current) {
          setCollection([]);
          setPlaylists([]);
        }
        setIsAdmin(false);
        setSessionExpiresAt(null);
      } finally {
        setInitialLoading(false);
      }
    }
    void loadDashboardData();
  }, []);

  useEffect(() => {
    activeMenuRef.current = activeMenu;
  }, [activeMenu, isAdmin]);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 767px)");
    const syncViewport = () => setIsHeroMobileViewport(mobileQuery.matches);
    syncViewport();
    mobileQuery.addEventListener("change", syncViewport);
    return () => mobileQuery.removeEventListener("change", syncViewport);
  }, []);

  useEffect(() => {
    if (activeMenu === "collection") setCollectionQuery("");
  }, [activeMenu]);

  useEffect(() => {
    if (!isAdmin) return;
    if (!sessionExpiresAt) {
      void expireAdminSession();
      return;
    }
    const delay = sessionExpiresAt * 1000 - Date.now();
    if (delay <= 0) {
      void expireAdminSession();
      return;
    }
    const timer = window.setTimeout(() => void expireAdminSession(), delay);
    return () => window.clearTimeout(timer);
  }, [isAdmin, sessionExpiresAt]);

  useEffect(() => {
    window.history.replaceState({ boardShelfView: activeMenuRef.current }, "", window.location.href);
    function handlePopState(event: PopStateEvent) {
      const view = event.state && typeof event.state === "object" ? (event.state as { boardShelfView?: string }).boardShelfView : undefined;
      const fallbackView = new URL(window.location.href).searchParams.has("game") ? "detail" : "dashboard";
      const nextView = view && view in pageMetadata ? view : fallbackView;
      activeMenuRef.current = nextView;
      setActiveMenu(nextView);
      setMobileNavOpen(false);
      setNavigationStack((current) => current.slice(0, -1));
      window.scrollTo({ top: 0, behavior: "auto" });
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (sharedGameAppliedRef.current || !collection.length) return;
    const sharedGameId = new URLSearchParams(window.location.search).get("game");
    sharedGameAppliedRef.current = true;
    if (!sharedGameId) return;
    const sharedGame = collection.find((game) => game.id === sharedGameId);
    if (sharedGame) viewGameDetail(sharedGame, { replaceHistory: true });
  }, [collection]);

  useEffect(() => {
    if (deferredQuery.trim().length < 2) {
      setCandidates([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    if (skipNextSearchQueryRef.current === deferredQuery) {
      skipNextSearchQueryRef.current = null;
      setSearching(false);
      setSearchError(null);
      return;
    }
    const controller = new AbortController();
    registrationSearchRequestRef.current = controller;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      const searchWord = deferredQuery.trim().replace(/\braod\b/gi, "road");
      let boardlifeResults: BoardlifeSearchResult[] = [];
      try {
        const response = await fetch(`/api/catalog/search?word=${encodeURIComponent(searchWord)}`, { signal: controller.signal });
        const result = await response.json() as BoardlifeSearchResult[] | { message?: string };
        if (!response.ok) throw new Error("message" in result ? result.message : "Boardlife 검색에 실패했습니다.");
        boardlifeResults = Array.isArray(result) ? result : [];
        if (controller.signal.aborted) return;
        setCandidates(boardlifeResults);
      } catch {
        if (controller.signal.aborted) return;
        setSearchError("Boardlife 검색에 실패했습니다.");
      }
      try {
        if (!isAdmin || controller.signal.aborted) return;
        const exactBoardlife = boardlifeResults.find((game) => normalizedGameTitle(game.title) === normalizedGameTitle(searchWord));
        const bggWord = exactBoardlife?.englishTitle || searchWord;
        const response = await fetch(`/api/bgg?${new URLSearchParams({ query: bggWord })}`, { signal: controller.signal });
        const result = await response.json() as { candidates?: Array<{ id: string; title: string; year?: string }>; message?: string };
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(result.message ?? "BGG 검색에 실패했습니다.");
        const bggResults = (result.candidates ?? []).map((candidate): BoardlifeSearchResult => ({
          id: `bgg-${candidate.id}`, bggId: candidate.id, title: candidate.title, englishTitle: candidate.title,
          year: candidate.year ? Number(candidate.year) : undefined,
        }));
        const combined = [...boardlifeResults];
        for (const bgg of bggResults) {
          const index = combined.findIndex((game) => game.bggId === bgg.bggId || (game.year === bgg.year && game.year !== undefined && normalizedGameTitle(game.englishTitle) === normalizedGameTitle(bgg.englishTitle)));
          if (index >= 0) combined[index] = { ...combined[index], bggId: bgg.bggId };
          else combined.push(bgg);
        }
        setCandidates(combined);
      } catch (error) {
        if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : "BGG 검색에 실패했습니다.");
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 600);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [deferredQuery, isAdmin]);

  const recommendationProfile = useMemo(() => ({
    strategy: collection.filter((game) => game.tags.some((tag) => strategyTags.includes(tag))).length,
    party: collection.filter((game) => game.tags.some((tag) => partyTags.includes(tag))).length,
  }), [collection]);
  const recommendedPlayTime = useMemo(() => recommendations.reduce((sum, { game }) => sum + estimatePlayTimeMinutes(game.playTime), 0), [recommendations]);

  const collectionTags = useMemo(() => [...new Set(collection.flatMap((game) => game.tags))].toSorted(), [collection]);
  const ownedGameCount = useMemo(() => collection.filter((game) => game.status === "owned").length, [collection]);
  const recentGames = useMemo(() => collection.toSorted((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime()).slice(0, 8), [collection]);
  const updatedGames = useMemo(() => collection
    .filter(isRecentlyUpdated)
    .toSorted((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
    .slice(0, 8), [collection]);
  const mostPlayedGames = useMemo(() => collection
    .toSorted((first, second) => second.plays - first.plays || (second.personalRating ?? 0) - (first.personalRating ?? 0))
    .slice(0, 8), [collection]);
  const filteredCollection = useMemo(() => {
    const normalizedQuery = collectionQuery.trim().toLocaleLowerCase("ko");
    return collection.filter((game) => game.status === collectionStatusFilter && (!normalizedQuery || [game.title, game.englishTitle, ...game.tags].some((value) => value.toLocaleLowerCase("ko").includes(normalizedQuery))));
  }, [collection, collectionQuery, collectionStatusFilter]);
  const hasGamesInSelectedCollectionStatus = collection.some((game) => game.status === collectionStatusFilter);
  const filteredPlaylistGames = useMemo(() => {
    const normalizedQuery = playlistQuery.trim().toLocaleLowerCase("ko");
    if (!normalizedQuery) return collection;
    return collection.filter((game) => [game.title, game.englishTitle, ...game.tags].some((value) => value.toLocaleLowerCase("ko").includes(normalizedQuery)));
  }, [collection, playlistQuery]);
  const selectedPlaylistGames = useMemo(() => playlistGameIds.flatMap((id) => {
    const game = collection.find((item) => item.id === id);
    return game ? [game] : [];
  }), [collection, playlistGameIds]);
  const popularTagGroups = useMemo(() => {
    return buildTagRecommendationGroups(collection).map((group) => ({ ...group, count: group.rankedGames.length }));
  }, [collection]);

  const isEditingSelected = selected ? collection.some((game) => game.id === selected.id) : false;
  const isHome = activeMenu === "dashboard";
  const shouldKeepHomeMounted = isHome || activeMenu === "detail";
  const featuredGame = (featuredGameId ? collection.find((game) => game.id === featuredGameId) : null) ?? updatedGames[0] ?? recentGames[0] ?? mostPlayedGames[0];
  const featuredHeroSummary = featuredGame ? limitTextWithEllipsis(getHomeHeroSummary(featuredGame), isHeroMobileViewport ? HERO_SUMMARY_MAX_LENGTH_MOBILE : HERO_SUMMARY_MAX_LENGTH_DESKTOP) : "";
  const isViewingGameDescriptionLoading = loadingGameDescriptionId === viewingGame?.id;
  // The full-screen loader is reserved for the first collection request. Image
  // preloading must not hide an already rendered home screen after browser back.
  const isHomeVisualLoading = initialLoading;
  const similarGames = useMemo(() => {
    if (!viewingGame) return [];
    const viewingTags = new Set(viewingGame.tags);
    return collection
      .filter((game) => game.id !== viewingGame.id)
      .map((game) => ({
        game,
        score: game.tags.reduce((sum, tag) => sum + (viewingTags.has(tag) ? 1 : 0), 0),
      }))
      .filter(({ score }) => score > 0)
      .toSorted((first, second) => second.score - first.score || (second.game.personalRating ?? 0) - (first.game.personalRating ?? 0) || second.game.plays - first.game.plays)
      .slice(0, 8)
      .map(({ game }) => game);
  }, [collection, viewingGame]);
  const differentGenreGames = useMemo(() => {
    if (!viewingGame) return [];
    const viewingTags = new Set(viewingGame.tags);
    return collection
      .filter((game) => game.id !== viewingGame.id)
      .map((game) => ({
        game,
        overlap: game.tags.reduce((sum, tag) => sum + (viewingTags.has(tag) ? 1 : 0), 0),
      }))
      .toSorted((first, second) => first.overlap - second.overlap || (second.game.personalRating ?? 0) - (first.game.personalRating ?? 0) || second.game.plays - first.game.plays)
      .slice(0, 8)
      .map(({ game }) => game);
  }, [collection, viewingGame]);
  const currentPage = activeMenu === "registration" && isEditingSelected
    ? { title: "게임 수정", description: "등록한 보드게임 정보를 수정하세요." }
    : pageMetadata[activeMenu as keyof typeof pageMetadata] ?? pageMetadata.dashboard;

  function viewUrlFor(key: string, gameId?: string) {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    if (key === "detail" && gameId) url.searchParams.set("game", gameId);
    return `${url.pathname}${url.search}`;
  }

  function changePage(key: string, options: { gameId?: string; replaceHistory?: boolean; skipStack?: boolean; instantScroll?: boolean } = {}) {
    if (!(key in pageMetadata)) return;
    const previous = activeMenuRef.current;
    if (previous !== key && !options.skipStack) {
      setNavigationStack((current) => [...current, previous].slice(-20));
    }
    activeMenuRef.current = key;
    setActiveMenu(key);
    setMobileNavOpen(false);
    const nextUrl = viewUrlFor(key, options.gameId);
    if (options.replaceHistory) window.history.replaceState({ boardShelfView: key }, "", nextUrl);
    else window.history.pushState({ boardShelfView: key }, "", nextUrl);
    window.scrollTo({ top: 0, behavior: options.instantScroll ? "auto" : "smooth" });
  }

  useEffect(() => () => {
    photoPreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    photoPreviewUrls.current.clear();
  }, []);

  function clearPendingPlayPhotos() {
    photoPreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    photoPreviewUrls.current.clear();
    setPendingPlayPhotos([]);
  }

  function resetRegistrationState() {
    clearPendingPlayPhotos();
    registrationSearchRequestRef.current?.abort();
    setSearching(false);
    bggRequestRef.current?.abort();
    setLoadingBgg(false);
    setBggCandidates([]);
    skipNextSearchQueryRef.current = null;
    setQuery("");
    setCandidates([]);
    setSearchError(null);
    setSelected(null);
    setVideoCandidates([]);
    setVideoSearchPage(1);
    setVideoSearchPageTokens([undefined]);
    setVideoSearchError(null);
    setManualVideoUrl("");
    setPhotoCaption("");
    form.resetFields();
  }

  function openRegistrationForNewGame() {
    if (saving) return;
    editReturnTargetRef.current = null;
    resetRegistrationState();
    changePage("registration");
  }

  function openAdminLogin() {
    const key = activeMenuRef.current;
    adminLoginReturnRef.current = key === "registration"
      ? { key: "dashboard" }
      : { key, gameId: key === "detail" ? viewingGame?.id : undefined };
    changePage("registration");
  }

  function mergeGamePatch(gameId: string, patch: Partial<CollectionGame>) {
    setCollection((current) => current.map((game) => game.id === gameId ? { ...game, ...patch } : game));
    setViewingGame((current) => current?.id === gameId ? { ...current, ...patch } : current);
    setSelected((current) => current?.id === gameId ? { ...current, ...patch } : current);
  }

  function isRegisteredCandidate(candidate: BoardlifeSearchResult) {
    return collection.some((game) => game.id === candidate.id
      || (candidate.bggId && game.id === `bgg-${candidate.bggId}`)
      || (gameSourceName(game.id) !== gameSourceName(candidate.id) && candidate.year !== undefined && game.year === candidate.year && normalizedGameTitle(game.englishTitle) === normalizedGameTitle(candidate.englishTitle)));
  }

  function chooseCandidate(candidate: BoardlifeSearchResult) {
    if (saving) return;
    bggRequestRef.current?.abort();
    setLoadingBgg(false);
    setBggCandidates([]);
    if (isRegisteredCandidate(candidate)) {
      messageApi.info("이미 등록되어 있습니다.");
      return;
    }
    clearPendingPlayPhotos();
    registrationSearchRequestRef.current?.abort();
    setSearching(false);
    skipNextSearchQueryRef.current = candidate.title;
    setQuery(candidate.title);
    setCandidates([]);
    startDetailTransition(async () => {
      try {
        if (candidate.id.startsWith("bgg-")) {
          const seed: BoardGameMetadata = { ...candidate, sourceUrl: `https://boardgamegeek.com/boardgame/${candidate.bggId}`, sourceFetchedAt: new Date().toISOString() };
          const metadata = await getMatchingBggMetadata(seed);
          if (!metadata) throw new Error("BGG 상세 정보를 불러오지 못했습니다.");
          const resolved = { ...seed, ...metadata };
          const tags = resolved.autoTags ?? [];
          setSelected(resolved);
          setBggQuery(resolved.englishTitle);
          form.setFieldsValue({ ...resolved, tags, personalRating: 0, recommendationWeight: 1, bgtiWeights: estimateBgtiWeights({ tags, complexity: resolved.complexity, playTime: resolved.playTime }), review: "", plays: 0, status: "owned", videos: [], createdAt: new Date().toISOString() });
          void searchRelatedVideos(resolved, true);
          return;
        }
        const params = new URLSearchParams({ title: candidate.title });
        if (candidate.englishTitle) params.set("englishTitle", candidate.englishTitle);
        if (candidate.image) params.set("image", candidate.image);
        if (candidate.thumbnail) params.set("thumbnail", candidate.thumbnail);
        if (candidate.year) params.set("year", String(candidate.year));
        const response = await fetch(`/api/catalog/games/${candidate.id}?${params.toString()}`);
        const detail = await response.json() as BoardGameMetadata;
        if (!response.ok) throw new Error("상세 조회 실패");
        const resolved = { ...candidate, ...detail, bggId: detail.bggId ?? candidate.bggId, image: detail.image || candidate.image, thumbnail: detail.thumbnail || candidate.thumbnail };
        const bggMetadata = await getMatchingBggMetadata(resolved);
        if (bggMetadata) Object.assign(resolved, bggMetadata, {
          thumbnail: bggMetadata.image ?? resolved.thumbnail,
          autoTags: [...new Set([...(resolved.autoTags ?? []), ...(bggMetadata.autoTags ?? [])])],
        });
        setSelected(resolved);
        setBggQuery(resolved.englishTitle || resolved.title);
        if (!resolved.minPlayers || !resolved.maxPlayers || !resolved.playTime || !resolved.minAge) {
          messageApi.warning("상세정보 일부를 가져오지 못했습니다. 빈 항목을 확인하고 직접 입력해 주세요.");
        }
        const tags = resolved.autoTags ?? [];
        form.setFieldsValue({ ...resolved, tags, personalRating: 0, recommendationWeight: 1, bgtiWeights: estimateBgtiWeights({ tags, complexity: resolved.complexity, playTime: resolved.playTime }), review: "", plays: 0, status: "owned", videos: [], createdAt: new Date().toISOString() });
        void searchRelatedVideos(resolved, true);
      } catch {
        messageApi.error("상세 정보를 읽지 못했습니다. 직접 입력할 수 있습니다.");
        const fallback: BoardGameMetadata = { ...candidate, sourceUrl: candidate.id.startsWith("bgg-") ? `https://boardgamegeek.com/boardgame/${candidate.bggId}` : `https://boardlife.co.kr/game/${candidate.id}`, sourceFetchedAt: new Date().toISOString() };
        const bggMetadata = await getMatchingBggMetadata(fallback);
        if (bggMetadata) Object.assign(fallback, bggMetadata, { thumbnail: bggMetadata.image ?? fallback.thumbnail });
        setSelected(fallback);
        setBggQuery(fallback.englishTitle || fallback.title);
        form.setFieldsValue({ ...fallback, tags: fallback.autoTags ?? [], personalRating: 0, recommendationWeight: 1, bgtiWeights: estimateBgtiWeights({ tags: fallback.autoTags ?? [], complexity: fallback.complexity, playTime: fallback.playTime }), review: "", plays: 0, status: "owned", videos: [], createdAt: new Date().toISOString() });
        void searchRelatedVideos(fallback, true);
      }
    });
  }

  function editGame(game: CollectionGame) {
    if (saving) return;
    clearPendingPlayPhotos();
    registrationSearchRequestRef.current?.abort();
    setSearching(false);
    bggRequestRef.current?.abort();
    setLoadingBgg(false);
    setBggCandidates([]);
    const previousPage = activeMenuRef.current;
    editReturnTargetRef.current = { key: previousPage, gameId: previousPage === "detail" ? game.id : undefined };
    setSelected(game);
    setBggQuery(game.englishTitle || game.title);
    setQuery("");
    form.setFieldsValue({ ...game, recommendationWeight: game.recommendationWeight ?? 1, bgtiWeights: normalizeBgtiWeights(game.bgtiWeights), status: game.status ?? "owned" });
    setVideoCandidates([]);
    setVideoSearchPage(1);
    setVideoSearchPageTokens([undefined]);
    setVideoSearchError(null);
    void searchRelatedVideos(game, false);
    changePage("registration");
  }

  function openGame(game: CollectionGame) {
    if (isAdmin) {
      editGame(game);
      return;
    }
    viewGameDetail(game);
  }

  function viewGameDetail(game: CollectionGame, options: { replaceHistory?: boolean } = {}) {
    const cachedDescription = descriptionCacheRef.current.get(game.id);
    const detailGame = cachedDescription !== undefined && hasUsableGameDescription(cachedDescription)
      ? { ...game, description: cachedDescription ?? undefined }
      : game;
    setViewingGame(detailGame);
    changePage("detail", { gameId: game.id, replaceHistory: options.replaceHistory, instantScroll: true });
    if (hasUsableGameDescription(detailGame.description) || cachedDescription === null || descriptionRequestsRef.current.has(game.id)) return;

    descriptionRequestsRef.current.add(game.id);
    setLoadingGameDescriptionId(game.id);
    void fetch(`/api/games/${game.id}/description`)
      .then(async (response) => response.ok ? response.json() as Promise<{ description?: string | null; source?: "boardlife" | "boardgamegeek" | "metadata"; updatedAt?: string }> : null)
      .then((result) => {
        const description = result?.description ?? null;
        if (result?.source === "metadata") {
          descriptionCacheRef.current.set(game.id, null);
          return;
        }
        descriptionCacheRef.current.set(game.id, description);
        if (hasUsableGameDescription(description)) mergeGamePatch(game.id, { description: description ?? undefined, updatedAt: result?.updatedAt ?? new Date().toISOString() });
      })
      .catch(() => undefined)
      .finally(() => {
        descriptionRequestsRef.current.delete(game.id);
        setLoadingGameDescriptionId((current) => current === game.id ? null : current);
      });
  }

  async function getMatchingBggMetadata(game: BoardGameMetadata) {
    try {
      const bggId = game.bggId ?? (game.id.startsWith("bgg-") ? game.id.slice(4) : undefined);
      const params = bggId ? new URLSearchParams({ id: bggId }) : new URLSearchParams({ query: game.englishTitle || game.title, match: "1" });
      if (!bggId && game.year) params.set("year", String(game.year));
      const response = await fetch(`/api/bgg?${params}`);
      const result = await response.json() as { metadata?: Partial<BoardGameMetadata> };
      return response.ok ? result.metadata : undefined;
    } catch {
      return undefined;
    }
  }

  async function searchBgg() {
    bggRequestRef.current?.abort();
    const controller = new AbortController();
    bggRequestRef.current = controller;
    setLoadingBgg(true);
    setBggCandidates([]);
    try {
      const params = new URLSearchParams({ query: bggQuery.trim() });
      if (selected?.id.startsWith("bgg-") && bggQuery.trim() === selected.englishTitle) params.set("id", selected.id.slice(4));
      if (selected && bggQuery.trim() === (selected.englishTitle || selected.title)) {
        params.set("match", "1");
        if (selected.year) params.set("year", String(selected.year));
      }
      const response = await fetch(`/api/bgg?${params}`, { signal: controller.signal });
      const result = await response.json() as { candidates?: Array<{ id: string; title: string; year?: string; type?: string }>; metadata?: Partial<BoardGameMetadata>; message?: string };
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(result.message);
      if (result.metadata && selected) {
        form.setFieldsValue({
          ...result.metadata,
          tags: [...new Set([...(form.getFieldValue("tags") ?? []), ...(result.metadata.autoTags ?? [])])],
        });
        setSelected((current) => current?.id === selected.id ? { ...current, ...result.metadata, thumbnail: result.metadata?.image ?? current.thumbnail } : current);
        messageApi.success("BGG 정보를 불러왔습니다. 확인 후 저장해 주세요.");
        return;
      }
      setBggCandidates(result.candidates ?? []);
      if (!result.candidates?.length) messageApi.info("BGG 검색 결과가 없습니다. 영문 이름을 확인해 주세요.");
    } catch (error) {
      if (controller.signal.aborted) return;
      messageApi.error(error instanceof Error ? error.message : "BGG 검색에 실패했습니다.");
    } finally {
      if (!controller.signal.aborted) setLoadingBgg(false);
    }
  }

  async function applyBggMetadata(id: string) {
    if (!selected) return;
    const selectedId = selected.id;
    bggRequestRef.current?.abort();
    const controller = new AbortController();
    bggRequestRef.current = controller;
    setLoadingBgg(true);
    try {
      const response = await fetch(`/api/bgg?${new URLSearchParams({ id })}`, { signal: controller.signal });
      const result = await response.json() as { metadata?: Partial<BoardGameMetadata>; message?: string };
      if (controller.signal.aborted) return;
      if (!response.ok || !result.metadata) throw new Error(result.message ?? "BGG 정보를 가져오지 못했습니다.");
      const metadata = Object.fromEntries(Object.entries(result.metadata).filter(([, value]) => value !== undefined));
      form.setFieldsValue({
        ...metadata,
        tags: [...new Set([...(form.getFieldValue("tags") ?? []), ...(result.metadata.autoTags ?? [])])],
      });
      setSelected((current) => current?.id === selectedId ? { ...current, ...metadata, thumbnail: result.metadata?.image ?? current.thumbnail } : current);
      setBggCandidates([]);
      messageApi.success("BGG 정보를 불러왔습니다. 확인 후 수정 저장을 눌러 주세요.");
    } catch (error) {
      if (controller.signal.aborted) return;
      messageApi.error(error instanceof Error ? error.message : "BGG 정보를 가져오지 못했습니다.");
    } finally {
      if (!controller.signal.aborted) setLoadingBgg(false);
    }
  }

  async function refreshGameImage() {
    if (!selected) return;
    setRefreshingGameImage(true);
    try {
      if (!isEditingSelected) {
        const params = new URLSearchParams({ title: selected.title, refresh: "1" });
        if (selected.englishTitle) params.set("englishTitle", selected.englishTitle);
        if (selected.year) params.set("year", String(selected.year));
        if (selected.image) params.set("image", selected.image);
        if (selected.thumbnail) params.set("thumbnail", selected.thumbnail);

        const response = await fetch(`/api/catalog/games/${selected.id}?${params.toString()}`, { cache: "no-store" });
        const metadata = await response.json() as BoardGameMetadata | { message?: string };
        if (!response.ok || !("sourceUrl" in metadata)) throw new Error("message" in metadata ? metadata.message : "최신 게임 정보를 가져오지 못했습니다.");

        const image = metadata.image ?? metadata.thumbnail;
        if (!image) throw new Error("새 표지 사진을 찾지 못했습니다.");
        form.setFieldValue("image", image);
        setSelected((current) => current?.id === selected.id ? { ...current, image, thumbnail: metadata.thumbnail ?? image } : current);
        messageApi.success("표지 사진을 불러왔습니다. 컬렉션에 저장하면 반영됩니다.");
        return;
      }

      const response = await fetch(`/api/games/${selected.id}/metadata`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: ["image"] }) });
      const result = await response.json() as { game?: CollectionGame; message?: string };
      if (!response.ok || !result.game) throw new Error(result.message ?? "최신 게임 정보를 저장하지 못했습니다.");
      const refreshedGame = result.game;
      mergeGamePatch(refreshedGame.id, refreshedGame);
      messageApi.success("표지 사진을 최신 정보로 저장했습니다.");
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "게임 정보를 갱신하지 못했습니다.");
    } finally {
      setRefreshingGameImage(false);
    }
  }

  function isSupportedPhoto(file: File) {
    return ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) && file.size <= 10 * 1024 * 1024;
  }

  async function uploadPhotoBlob(gameId: string, file: File) {
    const pathname = `game-photos/${gameId}/${Date.now()}-${Math.random().toString(36).slice(2)}-${file.name}`;
    return upload(pathname, file, { access: "public", handleUploadUrl: "/api/blob/upload" });
  }

  async function attachPlayPhoto(gameId: string, blob: { url: string; pathname: string }, caption: string) {
    const response = await fetch(`/api/games/${gameId}/photos`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: blob.url, pathname: blob.pathname, caption }),
    });
    const { updatedAt, message, ...photo } = await response.json() as PlayPhoto & { updatedAt?: string; message?: string };
    if (!response.ok) throw new Error(message ?? "사진을 업로드하지 못했습니다.");
    return { photo, updatedAt: updatedAt ?? new Date().toISOString() };
  }

  async function uploadPlayPhoto(gameId: string, file: File, caption: string) {
    setUploadingPhoto(true);
    try {
      const blob = await uploadPhotoBlob(gameId, file);
      const { photo, updatedAt } = await attachPlayPhoto(gameId, blob, caption);
      setSelected((current) => current?.id === gameId ? { ...(current as CollectionGame), photos: [photo, ...((current as CollectionGame).photos ?? [])], updatedAt } : current);
      setCollection((current) => current.map((game) => game.id === gameId ? { ...game, photos: [photo, ...game.photos], updatedAt } : game));
      setPhotoCaption("");
      messageApi.success("플레이 사진을 추가했습니다.");
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "사진을 업로드하지 못했습니다.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  function queuePlayPhotoUpload(file: File) {
    if (!selected || saving) return;
    if (!isSupportedPhoto(file)) {
      messageApi.error("10MB 이하의 JPG, PNG, WebP, GIF 파일만 업로드할 수 있습니다.");
      return;
    }
    if (!isEditingSelected) {
      const previewUrl = URL.createObjectURL(file);
      photoPreviewUrls.current.add(previewUrl);
      setPendingPlayPhotos((current) => [...current, { file, previewUrl, caption: photoCaption }]);
      return;
    }
    const gameId = selected.id;
    const caption = photoCaption;
    photoUploadQueue.current = photoUploadQueue.current
      .catch(() => undefined)
      .then(() => uploadPlayPhoto(gameId, file, caption));
  }

  function removePendingPlayPhoto(previewUrl: string) {
    URL.revokeObjectURL(previewUrl);
    photoPreviewUrls.current.delete(previewUrl);
    setPendingPlayPhotos((current) => current.filter((photo) => photo.previewUrl !== previewUrl));
  }

  async function deletePlayPhoto(photoId: string) {
    if (!selected) return;
    try {
      const response = await fetch(`/api/games/${selected.id}/photos?photoId=${encodeURIComponent(photoId)}`, { method: "DELETE" });
      const result = await response.json() as { updatedAt?: string; message?: string };
      if (!response.ok) throw new Error("사진을 삭제하지 못했습니다.");
      const updated = { ...(selected as CollectionGame), photos: (selected as CollectionGame).photos.filter((photo) => photo.id !== photoId), updatedAt: result.updatedAt ?? new Date().toISOString() };
      setSelected(updated);
      setCollection((current) => current.map((game) => game.id === updated.id ? updated : game));
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "사진을 삭제하지 못했습니다.");
    }
  }

  async function searchRelatedVideos(game: Pick<BoardGameMetadata, "title" | "englishTitle">, autoAdd: boolean, pageToken?: string, page = 1) {
    setSearchingVideos(true);
    setVideoSearchError(null);
    try {
      const searchParams = new URLSearchParams({ title: game.title, englishTitle: game.englishTitle ?? "" });
      if (pageToken) searchParams.set("pageToken", pageToken);
      const response = await fetch(`/api/youtube/search?${searchParams}`, pageToken ? { cache: "no-store" } : undefined);
      const result = await response.json() as { videos?: GameVideo[]; nextPageToken?: string; message?: string };
      if (!response.ok) throw new Error("message" in result ? result.message : "YouTube 영상 검색에 실패했습니다.");
      const videos = result.videos ?? [];
      setVideoCandidates(videos);
      setVideoSearchPage(page);
      setVideoSearchPageTokens((current) => {
        const next = current.slice(0, page);
        next[page - 1] = pageToken;
        if (result.nextPageToken) next[page] = result.nextPageToken;
        return next;
      });
      if (autoAdd && videos.length) form.setFieldValue("videos", videos.slice(0, 3));
    } catch (error) {
      setVideoCandidates([]);
      setVideoSearchPage(1);
      setVideoSearchPageTokens([undefined]);
      setVideoSearchError(error instanceof Error ? error.message : "YouTube 영상 검색에 실패했습니다.");
    } finally {
      setSearchingVideos(false);
    }
  }

  function toggleVideo(video: GameVideo) {
    const hasVideo = selectedVideos.some((item) => item.youtubeId === video.youtubeId);
    form.setFieldValue("videos", hasVideo ? selectedVideos.filter((item) => item.youtubeId !== video.youtubeId) : [...selectedVideos, video]);
  }

  async function addManualVideo() {
    const youtubeId = videoIdFromUrl(manualVideoUrl);
    if (!youtubeId) {
      messageApi.error("올바른 YouTube 영상 링크를 입력하세요.");
      return;
    }
    if (selectedVideos.some((video) => video.youtubeId === youtubeId)) {
      messageApi.info("이미 연결한 영상입니다.");
      return;
    }
    setAddingManualVideo(true);
    try {
      const response = await fetch(`/api/youtube/video?youtubeId=${encodeURIComponent(youtubeId)}`, { cache: "no-store" });
      const video = await response.json() as GameVideo | { message?: string };
      if (!response.ok || !("youtubeId" in video)) throw new Error("message" in video ? video.message : "YouTube 영상 정보를 가져오지 못했습니다.");
      form.setFieldValue("videos", [...selectedVideos, video]);
      setManualVideoUrl("");
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "YouTube 영상 정보를 가져오지 못했습니다.");
    } finally {
      setAddingManualVideo(false);
    }
  }

  function adjustPlayCount(delta: number) {
    const current = Number(form.getFieldValue("plays") ?? 0);
    form.setFieldValue("plays", Math.max(0, (Number.isFinite(current) ? current : 0) + delta));
  }

  function applyAutoBgtiWeights() {
    form.setFieldValue("bgtiWeights", estimateBgtiWeights({
      tags: form.getFieldValue("tags") ?? [],
      complexity: form.getFieldValue("complexity"),
      playTime: form.getFieldValue("playTime"),
    }));
    messageApi.success("태그와 난이도를 기준으로 BGTI 가중치를 다시 계산했습니다.");
  }

  async function saveGame(values: CollectionGame) {
    if (!selected) return;
    const wasEditing = isEditingSelected;
    const editReturnTarget = wasEditing ? editReturnTargetRef.current : null;
    const playCount = Number(values.plays);
    const game: CollectionGame = { ...selected, ...values, plays: Number.isFinite(playCount) ? Math.max(0, playCount) : 0, id: selected.id, title: values.title.trim(), sourceUrl: selected.sourceUrl, sourceFetchedAt: selected.sourceFetchedAt, createdAt: new Date().toISOString() };
    setSaving(true);
    try {
      const response = await fetch("/api/games", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(game) });
      const savedGame = await response.json() as CollectionGame | { message: string };
      if (!response.ok) throw new Error("message" in savedGame ? savedGame.message : "저장에 실패했습니다.");
      let persistedGame = savedGame as CollectionGame;
      const failedPhotos: PendingPlayPhoto[] = [];
      for (const pending of pendingPlayPhotos) {
        let blob = pending.blob;
        try {
          blob = blob ?? await uploadPhotoBlob(persistedGame.id, pending.file);
          const { photo, updatedAt } = await attachPlayPhoto(persistedGame.id, blob, pending.caption);
          persistedGame = { ...persistedGame, photos: [photo, ...persistedGame.photos.filter((entry) => entry.id !== photo.id)], updatedAt };
          URL.revokeObjectURL(pending.previewUrl);
          photoPreviewUrls.current.delete(pending.previewUrl);
        } catch {
          failedPhotos.push({ ...pending, blob });
        }
      }
      setPendingPlayPhotos(failedPhotos);
      descriptionCacheRef.current.set(persistedGame.id, hasUsableGameDescription(persistedGame.description) ? persistedGame.description ?? null : null);
      setCollection((current) => [persistedGame, ...current.filter((item) => item.id !== persistedGame.id)]);
      setViewingGame((current) => current?.id === persistedGame.id ? persistedGame : current);
      const snapshot = readDashboardSnapshot();
      if (snapshot) {
        saveDashboardSnapshot({ ...snapshot, games: [persistedGame, ...snapshot.games.filter((item) => item.id !== persistedGame.id)] });
      }
      if (failedPhotos.length) {
        setSelected(persistedGame);
        messageApi.warning(`게임은 저장했지만 사진 ${failedPhotos.length}장을 연결하지 못했습니다. 수정 저장을 눌러 다시 시도하세요.`);
        return;
      }
      messageApi.success(wasEditing ? `${persistedGame.title} 수정이 완료되었습니다.` : `${persistedGame.title}을(를) 저장했습니다.`);
      resetRegistrationState();
      editReturnTargetRef.current = null;
      if (editReturnTarget) {
        changePage(editReturnTarget.key, { gameId: editReturnTarget.gameId, replaceHistory: true, skipStack: true, instantScroll: true });
      } else {
        changePage("registration");
      }
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "게임을 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function login() {
    setLoggingIn(true);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: loginPassword }) });
      if (!response.ok) throw new Error("관리자 비밀번호가 올바르지 않습니다.");
      const session = await response.json() as { authenticated: boolean; expiresAt?: number | null };
      if (!session.authenticated || !session.expiresAt) throw new Error("관리자 세션을 시작하지 못했습니다.");
      setIsAdmin(true);
      setSessionExpiresAt(session.expiresAt ?? null);
      setLoginPassword("");
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      const returnTarget = adminLoginReturnRef.current;
      adminLoginReturnRef.current = null;
      if (returnTarget && returnTarget.key !== "registration") {
        changePage(returnTarget.key, { gameId: returnTarget.gameId, replaceHistory: true, skipStack: true, instantScroll: true });
      }
      messageApi.success("관리자 모드로 전환했습니다.");
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "로그인에 실패했습니다.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setIsAdmin(false);
    setSessionExpiresAt(null);
    resetRegistrationState();
  }

  async function expireAdminSession() {
    await fetch("/api/auth/logout", { method: "POST" });
    setIsAdmin(false);
    setSessionExpiresAt(null);
    resetRegistrationState();
    changePage("dashboard", { replaceHistory: true, instantScroll: true });
    messageApi.info("관리자 세션이 만료되어 로그아웃했습니다.");
  }

  async function shareCollection() {
    const url = window.location.origin;
    const shareData = { title: "Board Shelf 컬렉션", text: `보드게임 컬렉션 ${collection.length}개를 확인해 보세요.`, url };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await navigator.clipboard.writeText(url);
      messageApi.success("컬렉션 주소를 클립보드에 복사했습니다.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      messageApi.error("공유 주소를 복사하지 못했습니다.");
    }
  }

  function gameShareUrl(game: Pick<CollectionGame, "id">) {
    return `${window.location.origin}/games/${encodeURIComponent(game.id)}`;
  }

  async function shareGame(game: CollectionGame) {
    const url = gameShareUrl(game);
    const shareData = {
      url,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await copyShareUrl(url);
      messageApi.success("게임 공유 주소를 복사했습니다.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      messageApi.error("게임 공유를 완료하지 못했습니다.");
    }
  }

  function startNewPlaylist() {
    setEditingPlaylistShareId(null);
    setPlaylistTitle("");
    setPlaylistDescription("");
    setPlaylistQuery("");
    setPlaylistGameIds([]);
    changePage("playlists");
  }

  function editPlaylist(playlist: GamePlaylist) {
    setEditingPlaylistShareId(playlist.shareId);
    setPlaylistTitle(playlist.title);
    setPlaylistDescription(playlist.description ?? "");
    setPlaylistQuery("");
    setPlaylistGameIds(playlist.games.map((game) => game.id));
    changePage("playlists");
  }

  function togglePlaylistGame(gameId: string) {
    setPlaylistGameIds((current) => current.includes(gameId) ? current.filter((id) => id !== gameId) : [...current, gameId]);
  }

  function movePlaylistGame(targetGameId: string) {
    if (!draggingPlaylistGameId || draggingPlaylistGameId === targetGameId) return;
    setPlaylistGameIds((current) => {
      const sourceIndex = current.indexOf(draggingPlaylistGameId);
      const targetIndex = current.indexOf(targetGameId);
      if (sourceIndex < 0 || targetIndex < 0) return current;
      const reordered = [...current];
      reordered.splice(sourceIndex, 1);
      reordered.splice(targetIndex, 0, draggingPlaylistGameId);
      return reordered;
    });
    setDraggingPlaylistGameId(null);
  }

  useEffect(() => {
    if (activeMenu !== "playlists") return;
    const list = document.querySelector<HTMLElement>(".playlist-order-list");
    if (!list) return;

    let draggedItem: HTMLElement | null = null;
    let pointerId: number | null = null;
    const positionOf = (item: HTMLElement) => Array.from(list.querySelectorAll<HTMLElement>("article[draggable]")).indexOf(item);

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      const handle = event.target instanceof Element ? event.target.closest<HTMLElement>(".playlist-position") : null;
      const target = handle?.closest<HTMLElement>("article[draggable]");
      if (!target || !list.contains(target)) return;
      draggedItem = target;
      pointerId = event.pointerId;
      list.setPointerCapture(event.pointerId);
      setDraggingPlaylistGameId(playlistGameIdsRef.current[positionOf(target)] ?? null);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!draggedItem || event.pointerId !== pointerId) return;
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("article[draggable]");
      if (!target || !list.contains(target) || target === draggedItem) return;
      const sourceIndex = positionOf(draggedItem);
      const targetIndex = positionOf(target);
      if (sourceIndex < 0 || targetIndex < 0) return;
      setPlaylistGameIds((current) => {
        const reordered = [...current];
        const [gameId] = reordered.splice(sourceIndex, 1);
        if (!gameId) return current;
        reordered.splice(targetIndex, 0, gameId);
        playlistGameIdsRef.current = reordered;
        return reordered;
      });
    };
    const finishDrag = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      draggedItem = null;
      pointerId = null;
      setDraggingPlaylistGameId(null);
    };

    list.addEventListener("pointerdown", onPointerDown);
    list.addEventListener("pointermove", onPointerMove, { passive: false });
    list.addEventListener("pointerup", finishDrag);
    list.addEventListener("pointercancel", finishDrag);
    return () => {
      list.removeEventListener("pointerdown", onPointerDown);
      list.removeEventListener("pointermove", onPointerMove);
      list.removeEventListener("pointerup", finishDrag);
      list.removeEventListener("pointercancel", finishDrag);
    };
  }, [activeMenu]);

  async function savePlaylist() {
    const title = playlistTitle.trim();
    if (!title) {
      messageApi.error("플레이리스트 이름을 입력하세요.");
      return;
    }
    if (!playlistGameIds.length) {
      messageApi.error("게임을 하나 이상 선택하세요.");
      return;
    }
    setSavingPlaylist(true);
    try {
      const response = await fetch(editingPlaylistShareId ? `/api/playlists/${editingPlaylistShareId}` : "/api/playlists", {
        method: editingPlaylistShareId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description: playlistDescription, gameIds: playlistGameIds }),
      });
      const result = await response.json() as GamePlaylist | { message?: string };
      if (!response.ok) throw new Error("message" in result ? result.message : "플레이리스트를 저장하지 못했습니다.");
      const savedPlaylist = result as GamePlaylist;
      setPlaylists((current) => [savedPlaylist, ...current.filter((playlist) => playlist.shareId !== savedPlaylist.shareId)]);
      messageApi.success(editingPlaylistShareId ? "플레이리스트를 수정했습니다." : "플레이리스트를 만들었습니다.");
      startNewPlaylist();
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "플레이리스트를 저장하지 못했습니다.");
    } finally {
      setSavingPlaylist(false);
    }
  }

  async function refreshMeetingRecommendations(excludePrevious = true) {
    setLoadingRecommendations(true);
    setRecommendationError(null);
    try {
      const response = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          refresh: true,
          options: { people, familyGameOnly, playStyle, preferredMechanisms, limitMode: recommendationLimitMode, duration: recommendationDuration, count: recommendationGameCount },
          excludeGameIds: excludePrevious ? recommendedGameIdsRef.current : [],
          variation: excludePrevious ? recommendationVariationRef.current + 1 : 0,
        }),
      });
      const result = await response.json() as MeetingRecommendationResponse | { message?: string };
      if (!response.ok) throw new Error("message" in result ? result.message : "추천을 갱신하지 못했습니다.");
      const recommendationResult = result as MeetingRecommendationResponse;
      setRecommendations(recommendationResult.recommendations);
      setRecommendationSource(recommendationResult.externalSource);
      const currentIds = recommendationResult.recommendations.map(({ game }) => game.id);
      recommendedGameIdsRef.current = excludePrevious ? [...new Set([...recommendedGameIdsRef.current, ...currentIds])].slice(-60) : currentIds;
      recommendationVariationRef.current = excludePrevious ? recommendationVariationRef.current + 1 : 0;
    } catch (error) {
      setRecommendations([]);
      setRecommendationSource(null);
      setRecommendationError(error instanceof Error ? error.message : "추천을 갱신하지 못했습니다.");
    } finally {
      setLoadingRecommendations(false);
    }
  }

  function showMeetingRecommendations() {
    setRecommendationStep(3);
    recommendedGameIdsRef.current = [];
    recommendationVariationRef.current = 0;
    void refreshMeetingRecommendations(false);
  }

  async function saveRecommendationPlaylist() {
    if (!isAdmin) {
      messageApi.info("관리자 로그인 후 플레이리스트로 등록할 수 있습니다.");
      openAdminLogin();
      return;
    }
    if (!recommendations.length) {
      messageApi.error("플레이리스트로 등록할 추천 게임이 없습니다.");
      return;
    }

    setSavingRecommendationPlaylist(true);
    try {
      const title = `${people}명 ${familyGameOnly ? "가족 " : ""}모임 추천 리스트`;
      const limitDescription = recommendationLimitMode === "duration"
        ? `총 ${recommendationDuration}분 안팎으로 맞춘 추천입니다.`
        : `추천 게임 ${recommendationGameCount}개로 구성했습니다.`;
      const styleDescription = playStyle === "strategy" ? "전략형 성향" : playStyle === "party" ? "파티형 성향" : "균형 잡힌 성향";
      const response = await fetch("/api/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: `${limitDescription} ${styleDescription}${preferredMechanisms.length ? `과 ${preferredMechanisms.join(", ")} 취향` : ""}을 반영했습니다.`,
          gameIds: recommendations.map(({ game }) => game.id),
        }),
      });
      const result = await response.json() as GamePlaylist | { message?: string };
      if (!response.ok) throw new Error("message" in result ? result.message : "추천 리스트를 플레이리스트로 저장하지 못했습니다.");
      const savedPlaylist = result as GamePlaylist;
      setPlaylists((current) => [savedPlaylist, ...current.filter((playlist) => playlist.shareId !== savedPlaylist.shareId)]);
      messageApi.success("추천 리스트를 플레이리스트로 등록했습니다.");
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "추천 리스트를 플레이리스트로 저장하지 못했습니다.");
    } finally {
      setSavingRecommendationPlaylist(false);
    }
  }

  async function deletePlaylist(shareId: string) {
    try {
      const response = await fetch(`/api/playlists/${shareId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("플레이리스트를 삭제하지 못했습니다.");
      setPlaylists((current) => current.filter((playlist) => playlist.shareId !== shareId));
      if (editingPlaylistShareId === shareId) startNewPlaylist();
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : "플레이리스트를 삭제하지 못했습니다.");
    }
  }

  function openSharedPlaylist(shareId: string) {
    window.location.assign(`/playlists/${encodeURIComponent(shareId)}`);
  }

  function playlistShareUrl(shareId: string) {
    return `${window.location.origin}/playlists/${encodeURIComponent(shareId)}?preview=${PLAYLIST_SHARE_PREVIEW_VERSION}`;
  }

  async function copyShareUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      return;
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = url;
      textArea.setAttribute("readonly", "");
      textArea.style.position = "fixed";
      textArea.style.opacity = "0";
      document.body.append(textArea);
      textArea.select();
      const copied = document.execCommand("copy");
      textArea.remove();
      if (!copied) throw new Error("공유 주소를 복사하지 못했습니다.");
    }
  }

  async function copyPlaylistShareUrl(playlist: GamePlaylist) {
    const url = playlistShareUrl(playlist.shareId);
    try {
      await copyShareUrl(url);
      messageApi.success("소개 페이지 주소를 복사했습니다.");
    } catch (error) {
      messageApi.error("공유 주소를 복사하지 못했습니다.");
    }
  }

  async function sharePlaylistWithApps() {
    if (!shareTargetPlaylist) return;
    const playlist = shareTargetPlaylist;
    const url = playlistShareUrl(playlist.shareId);
    try {
      if (!navigator.share) {
        await copyPlaylistShareUrl(playlist);
        messageApi.info("이 기기에서는 앱 공유를 지원하지 않아 주소를 복사했습니다.");
        return;
      }
      await navigator.share({ title: playlist.title, url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) messageApi.error("앱 공유를 완료하지 못했습니다.");
    } finally {
      setShareTargetPlaylist(null);
    }
  }

  function sharePlaylist(playlist: GamePlaylist) {
    const isMobileViewport = window.matchMedia("(max-width: 767px)").matches;
    const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (isMobileDevice || isMobileViewport) {
      setShareTargetPlaylist(playlist);
      return;
    }
    void copyPlaylistShareUrl(playlist);
  }

  const profileMenuItems = [
    { key: "status", label: isAdmin ? "관리자 모드 활성화" : "관리자 로그인이 필요합니다", disabled: true },
    ...(!isAdmin ? [{ key: "login", icon: <LockOutlined />, label: "관리자 로그인" }] : []),
    ...(isAdmin ? [{ key: "logout", icon: <LogoutOutlined />, label: "관리자 로그아웃" }] : []),
  ];

  return (
    <ConfigProvider theme={{ token: { colorPrimary: "#1677ff", borderRadius: 8, fontFamily: "var(--font-sans)" } }}>
      <App>{messageContext}
        <Layout className="app-shell home-shell">
          <Layout>
            <Header className="home-header"><div className="home-header-start"><Button className="mobile-nav-trigger" type="text" icon={<MenuOutlined />} aria-label="메뉴 열기" onClick={() => setMobileNavOpen(true)} /><button className="home-brand" type="button" onClick={() => changePage("dashboard")}>Board <span>Shelf</span></button></div><nav className="home-navigation" aria-label="주요 메뉴">{navigationItems.map((item) => <Button key={item.key} type="text" className={activeMenu === item.key ? "active" : undefined} onClick={() => changePage(item.key)}>{item.label}</Button>)}</nav><div className="home-header-actions"><div className="home-owner-summary" aria-label={`${ownerNickname}의 보유 게임 ${ownedGameCount}개`}><Typography.Text>{ownerNickname}</Typography.Text><strong>{ownedGameCount}개 보유</strong></div><Button type="text" icon={<SearchOutlined />} aria-label="게임 검색" onClick={() => changePage("collection")} /><Button type="text" icon={<ShareAltOutlined />} onClick={() => void shareCollection()}>공유</Button>{isAdmin ? <Button className="header-add-game" type="primary" icon={<PlusOutlined />} aria-label="게임 추가" onClick={openRegistrationForNewGame}><span className="header-add-game-label">게임 추가</span></Button> : null}<Dropdown trigger={["hover", "click"]} menu={{ items: profileMenuItems, onClick: ({ key }) => { if (key === "logout") void logout(); else if (key === "login") openAdminLogin(); } }}><button className={`profile-trigger ${isAdmin ? "active" : "inactive"}`} type="button" aria-label={isAdmin ? "관리자 프로필 메뉴" : "관리자 로그인 메뉴"} onClick={(event) => event.preventDefault()}><Avatar icon={isAdmin ? undefined : <UserOutlined />}>{isAdmin ? "KJ" : null}</Avatar></button></Dropdown></div></Header>
            {!isHome && <section className="app-page-title"><div className="page-title-row"><div><Typography.Title level={2}>{currentPage.title}</Typography.Title><Typography.Text type="secondary">{currentPage.description}</Typography.Text></div></div></section>}
            <Content id="dashboard" className={`home-content${isHome ? "" : " app-content"}`}>
              <Row gutter={[20, 20]}>
                {activeMenu !== "registration" && <Col xs={24} xl={24}>
                  <div hidden={!shouldKeepHomeMounted} className={`home-page ${isHome ? "is-active" : "is-preserved"}`} aria-hidden={!isHome}>
                    {isHomeVisualLoading ? <div className="home-loading-state"><HomeLoadingSkeleton /><BoardGameLoading /></div> : featuredGame ? <section className="home-hero">
                      <div className="home-hero-copy">
                        <Typography.Title>{featuredGame.title}</Typography.Title>
                        <Typography.Text className="home-hero-mobile-meta">{featuredGame.tags.slice(0, 3).join(" · ")}</Typography.Text>
                        <Typography.Paragraph className="home-hero-description" type="secondary">{featuredHeroSummary}</Typography.Paragraph>
                        {hasPersonalRating(featuredGame) && <Space size={8} className="home-hero-rating"><Rate disabled allowHalf value={featuredGame.personalRating} /><Typography.Text>{featuredGame.personalRating.toFixed(1)}</Typography.Text></Space>}
                        <div className="home-hero-actions">
                          <Space>
                            <Button type="primary" onClick={() => viewGameDetail(featuredGame)}>상세 보기</Button>
                            {isAdmin && <Button onClick={() => editGame(featuredGame)}>수정하기</Button>}
                          </Space>
                        </div>
                      </div>
                      <div className="home-hero-media"><Cover game={featuredGame} /></div>
                    </section>
                    : <section className="home-empty-hero"><Typography.Title>{ownerNickname}의 첫 보드게임을 컬렉션에 추가해 보세요.</Typography.Title><Typography.Paragraph>등록한 게임이 쌓일수록 최근 업데이트와 태그별 추천을 홈에서 바로 만날 수 있습니다.</Typography.Paragraph>{isAdmin && <Button type="primary" onClick={openRegistrationForNewGame}>게임 추가</Button>}</section>}
                    {!isHomeVisualLoading && updatedGames.length > 0 && <HomeGameRail title="최근 업데이트" games={updatedGames} onGame={viewGameDetail} onMore={() => changePage("collection")} />}
                    {!isHomeVisualLoading && recentGames.length > 0 && <HomeGameRail title="최근 등록" games={recentGames} onGame={viewGameDetail} onMore={() => changePage("collection")} />}
                    {!isHomeVisualLoading && mostPlayedGames.length > 0 && <HomeGameRail title="가장 많이 플레이한 게임" games={mostPlayedGames} onGame={viewGameDetail} onMore={() => changePage("collection")} />}
                    {!isHomeVisualLoading && popularTagGroups.length > 0 && <HomeTagRail groups={popularTagGroups} onTag={(tag, games) => tag && setTagGallery({ tag, games, sortLabel: "분류 태그와 인원·난이도·플레이 시간 적합도순" })} />}
                  </div>
                  <div hidden><Card className="section-card" title="컬렉션 요약">
                    <Row gutter={[12, 12]}>
                      <Col xs={24} sm={8}><Statistic title="보유 게임" value={collection.length} suffix="개" /></Col>
                      <Col xs={24} sm={8}><Statistic title="총 플레이" value={collection.reduce((sum, game) => sum + game.plays, 0)} suffix="회" /></Col>
                      <Col xs={24} sm={8}><Statistic title="태그" value={collectionTags.length} suffix="개" /></Col>
                      </Row>
                    </Card>{updatedGames.length > 0 && <Card className="section-card updated-games-card" title="업데이트된 게임"><div className="updated-game-masonry">{updatedGames.map((game) => <button type="button" key={game.id} aria-label={`${game.title} 상세 보기`} onClick={() => viewGameDetail(game)}><Cover game={game} /></button>)}</div></Card>}<Card className="section-card recent-games-card" title="최근 등록" extra={<Typography.Text type="secondary">최근 추가한 5개 게임</Typography.Text>}>{recentGames.length ? <Carousel className="recent-game-carousel" arrows draggable dots={false} slidesToShow={5} slidesToScroll={1} responsive={[{ breakpoint: 1200, settings: { slidesToShow: 4 } }, { breakpoint: 900, settings: { slidesToShow: 3 } }, { breakpoint: 640, settings: { slidesToShow: 2 } }]}>{recentGames.map((game) => <div className="recent-game-slide" key={game.id}><button type="button" onClick={() => viewGameDetail(game)}><Cover game={game} /><Typography.Text strong ellipsis>{game.title}</Typography.Text><Typography.Text type="secondary">등록 {game.createdAt.slice(0, 10)}</Typography.Text></button></div>)}</Carousel> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="최근 등록한 게임이 없습니다." />}</Card>{popularTagGroups.length ? <div className="tag-dashboard">{popularTagGroups.map(({ tag, count, games, rankedGames }) => <Card className="section-card tag-game-card" key={tag} title={<Space size={8}><Tag color="blue">{tag}</Tag><Typography.Text type="secondary">{count}개 게임 · 메타데이터 적합도순</Typography.Text></Space>} extra={count > 5 ? <Button type="link" onClick={() => setTagGallery({ tag, games: rankedGames, sortLabel: "분류 태그와 인원·난이도·플레이 시간 적합도순" })}>더보기</Button> : null}><div className="tag-game-row">{games.map((game) => <article className="tag-game-item" key={game.id}><button className="tag-game-cover" type="button" onClick={() => viewGameDetail(game)}><Cover game={game} /></button><Typography.Text strong ellipsis>{game.title}</Typography.Text><Typography.Text type="secondary">플레이 {game.plays}회</Typography.Text>{hasPersonalRating(game) && <Space size={3}><Rate disabled allowHalf value={game.personalRating} /><Typography.Text type="secondary">{game.personalRating.toFixed(1)}</Typography.Text></Space>}</article>)}</div></Card>)}</div> : <Card className="section-card" title="시작하기"><Typography.Paragraph type="secondary">관리자 로그인 후 첫 보드게임을 등록하면 태그별 게임 목록이 표시됩니다.</Typography.Paragraph></Card>}</div>
                  <div hidden={activeMenu !== "detail"}><Card className="section-card" title={viewingGame?.title ?? "게임 상세"}>{viewingGame ? <><div className="selected-game game-detail-header"><Cover game={viewingGame} /><div><Typography.Title level={4}>{viewingGame.title}</Typography.Title><Typography.Text type="secondary">{viewingGame.englishTitle} {viewingGame.year ? `(${viewingGame.year})` : ""}</Typography.Text><div className="game-detail-status"><GameStatusTag status={viewingGame.status} /></div></div><div className="game-detail-actions">{isAdmin && <Button type="primary" icon={<EditOutlined />} onClick={() => editGame(viewingGame)}>수정하기</Button>}<Button className="game-share-icon-button" type="text" shape="circle" icon={<ShareAltOutlined />} onClick={() => void shareGame(viewingGame)} aria-label={`${viewingGame.title} 공유하기`} title="게임 공유" /><Button className="boardlife-link-button" type="text" shape="circle" icon={gameSourceName(viewingGame.id) === "BGG" ? <LinkOutlined /> : <BoardlifeIcon />} href={viewingGame.sourceUrl} target="_blank" rel="noreferrer" aria-label={`${viewingGame.title} ${gameSourceName(viewingGame.id)} 게임 정보 열기`} title={`${gameSourceName(viewingGame.id)} 게임 정보 열기`} /></div></div><Space wrap>{viewingGame.tags.map((tag) => <Tag key={tag}>{tag}</Tag>)}</Space><section className="game-description"><Typography.Title level={5}>게임 설명</Typography.Title>{isViewingGameDescriptionLoading ? <GameDescriptionLoading /> : <Typography.Paragraph>{hasDisplayableGameDescription(viewingGame.description) ? viewingGame.description : "등록된 게임 설명이 없습니다."}</Typography.Paragraph>}</section><div className="personal-review-panel"><div className="personal-review-heading"><div><Typography.Text strong>개인 평가</Typography.Text><Typography.Text type="secondary">내가 남긴 평점과 플레이 기록</Typography.Text></div>{hasPersonalRating(viewingGame) && <div className="personal-rating"><Rate disabled allowHalf value={viewingGame.personalRating} /><Typography.Text strong>{viewingGame.personalRating.toFixed(1)}</Typography.Text></div>}</div><Typography.Paragraph>{viewingGame.review || "아직 작성한 한줄 리뷰가 없습니다."}</Typography.Paragraph><Typography.Text type="secondary">플레이 {viewingGame.plays}회</Typography.Text></div><div className="game-metadata"><Typography.Text type="secondary">{viewingGame.minPlayers}-{viewingGame.maxPlayers}명 · {viewingGame.minAge}세 이상 · {viewingGame.playTime ?? "시간 미입력"}</Typography.Text></div>{viewingGame.videos.length > 0 && <section className="game-video-section"><Typography.Title level={5}><YoutubeOutlined /> 관련 YouTube 영상</Typography.Title><div className="game-video-grid">{viewingGame.videos.map((video) => <a key={video.id ?? video.youtubeId} href={video.url} target="_blank" rel="noreferrer"><img src={video.thumbnail} alt="" /><span><strong>{video.title}</strong><small>{video.channelName ?? "YouTube"}</small></span></a>)}</div></section>}{viewingGame.photos.length > 0 && <section className="play-photo-gallery-section"><Typography.Title level={5}>플레이 기록</Typography.Title><Image.PreviewGroup><div className="play-photo-grid">{viewingGame.photos.map((photo) => <figure key={photo.id}><Image src={photo.url} alt={photo.caption || `${viewingGame.title} 플레이 사진`} preview={{ mask: "확대 보기" }} /><figcaption>{photo.caption || "플레이 기록"}</figcaption></figure>)}</div></Image.PreviewGroup></section>}{similarGames.length > 0 && <section className="similar-games-section"><div className="similar-games-heading"><Typography.Title level={5}>비슷한 게임 추천</Typography.Title><Typography.Text type="secondary">내 평점을 기준으로 골랐어요.</Typography.Text></div><div className="home-game-rail similar-games-rail">{similarGames.map((game) => <button type="button" className="home-game-card" key={game.id} onClick={() => viewGameDetail(game)}><Cover game={game} /><span>{game.title}</span></button>)}</div></section>}{differentGenreGames.length > 0 && <section className="similar-games-section different-genre-section"><div className="similar-games-heading"><Typography.Title level={5}>전혀 다른 장르 추천</Typography.Title><Typography.Text type="secondary">이런 게임들은 어때요?</Typography.Text></div><div className="home-game-rail similar-games-rail">{differentGenreGames.map((game) => <button type="button" className="home-game-card" key={game.id} onClick={() => viewGameDetail(game)}><Cover game={game} /><span>{game.title}</span></button>)}</div></section>}</> : <Empty description="게임을 찾지 못했습니다." />}</Card></div>
                  <div hidden={activeMenu !== "collection"}><Card id="collection" className="section-card collection-card" title={<Tabs className="collection-status-tabs" activeKey={collectionStatusFilter} onChange={(key) => setCollectionStatusFilter(key as CollectionGame["status"])} items={(Object.keys(statusLabel) as CollectionGame["status"][]).map((status) => ({ key: status, label: statusLabel[status] }))} />}>
                    <div className="collection-toolbar"><Input.Search value={collectionQuery} onChange={(event) => setCollectionQuery(event.target.value)} allowClear placeholder="게임명, 영문명, 태그 검색" prefix={<SearchOutlined />} /><Typography.Text type="secondary">{filteredCollection.length}개 결과</Typography.Text></div>
                    <div className="game-grid">
                      {filteredCollection.map((game) => <button className="game-item editable" key={game.id} type="button" onClick={() => openGame(game)}><Cover game={game} /><div className="game-info"><Typography.Text strong ellipsis>{game.title}</Typography.Text><Typography.Text type="secondary" className="english" ellipsis>{game.englishTitle}</Typography.Text>{hasPersonalRating(game) && <Space size={4}><Rate disabled allowHalf value={game.personalRating} count={1} /><Typography.Text>{game.personalRating.toFixed(1)}</Typography.Text></Space>}<div className="game-tags"><Tag color={game.status === "owned" ? "blue" : "default"}>{statusLabel[game.status]}</Tag>{game.tags.slice(0, 2).map((tag) => <Tag key={tag}>{tag}</Tag>)}</div><Typography.Text type="secondary">플레이 {game.plays}회</Typography.Text></div></button>)}
                    </div>
                    {!filteredCollection.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={!collection.length ? "아직 등록한 보드게임이 없습니다." : hasGamesInSelectedCollectionStatus ? "검색 결과가 없습니다." : `${statusLabel[collectionStatusFilter]} 게임이 없습니다.`} />}
                  </Card></div>
                  <div hidden={activeMenu !== "recommend"}><Card id="recommend" className="recommendation-card" title="모임 추천"><Typography.Paragraph type="secondary">보유 게임, 개인 기록, 게임별 추천 가중치와 BoardGameGeek Hotness를 함께 반영합니다.</Typography.Paragraph><Steps className="recommendation-steps" current={Math.min(recommendationStep, 2)} size="small" items={[{ title: "참가 인원" }, { title: "플레이 성향" }, { title: "게임 방식" }]} /><div className="recommendation-wizard" key={recommendationStep}>{recommendationStep === 0 && <section className="recommendation-slide"><Typography.Title level={4}>몇 명이 얼마나 플레이하나요?</Typography.Title><Typography.Paragraph type="secondary">플레이 가능한 인원, 가족 게임 여부, 총 진행 시간 또는 게임 개수를 기준으로 먼저 걸러냅니다.</Typography.Paragraph><div className="recommendation-number-fields"><label>참가 인원<InputNumber min={1} max={12} value={people} onChange={(value) => setPeople(value ?? 1)} addonAfter="명" /></label><div className="recommendation-field"><Typography.Text>가족 게임 필터</Typography.Text><Space className="family-game-options" wrap><Button type={familyGameOnly ? "primary" : "default"} aria-pressed={familyGameOnly} onClick={() => setFamilyGameOnly(true)}>가족 게임만 보기</Button><Button type={familyGameOnly ? "default" : "primary"} aria-pressed={!familyGameOnly} onClick={() => setFamilyGameOnly(false)}>전체 게임 보기</Button></Space></div><div className="recommendation-field recommendation-limit-field"><Typography.Text>추천 분량</Typography.Text><div className="limit-mode-options" role="group" aria-label="추천 분량 선택"><button type="button" className={recommendationLimitMode === "duration" ? "active" : undefined} aria-pressed={recommendationLimitMode === "duration"} onClick={() => setRecommendationLimitMode("duration")}><strong>총 진행 시간</strong><span>시간 안에 끝날 수 있게 게임 수를 맞춥니다.</span></button><button type="button" className={recommendationLimitMode === "count" ? "active" : undefined} aria-pressed={recommendationLimitMode === "count"} onClick={() => setRecommendationLimitMode("count")}><strong>게임 개수</strong><span>정한 개수만큼 가장 적합한 게임을 고릅니다.</span></button></div><div className="limit-value-panel">{recommendationLimitMode === "duration" ? <label><span>진행 시간</span><InputNumber min={30} max={600} step={30} value={recommendationDuration} onChange={(value) => setRecommendationDuration(value ?? 120)} addonAfter="분" /></label> : <label><span>추천 게임 수</span><InputNumber min={1} max={12} value={recommendationGameCount} onChange={(value) => setRecommendationGameCount(value ?? 5)} addonAfter="개" /></label>}</div></div></div></section>}{recommendationStep === 1 && <section className="recommendation-slide"><Typography.Title level={4}>어떤 분위기를 좋아하나요?</Typography.Title><Typography.Paragraph type="secondary">컬렉션에는 전략형 태그 게임 {recommendationProfile.strategy}개, 파티형 태그 게임 {recommendationProfile.party}개가 있습니다.</Typography.Paragraph><Radio.Group className="play-style-options" value={playStyle} onChange={(event) => setPlayStyle(event.target.value)}><Radio.Button value="strategy"><strong>전략형</strong><span>생각할 거리와 선택의 재미</span></Radio.Button><Radio.Button value="balanced"><strong>균형</strong><span>전략과 가벼움의 적당한 조합</span></Radio.Button><Radio.Button value="party"><strong>파티형</strong><span>웃음과 즉흥적인 재미</span></Radio.Button></Radio.Group></section>}{recommendationStep === 2 && <section className="recommendation-slide"><Typography.Title level={4}>좋아하는 게임 방식을 골라주세요.</Typography.Title><Typography.Paragraph type="secondary">여러 개를 선택하면 해당 형식을 적절히 섞어 추천합니다. 선택하지 않아도 성향에 맞춰 추천합니다.</Typography.Paragraph><Checkbox.Group className="mechanism-options" value={preferredMechanisms} onChange={(values) => setPreferredMechanisms(values as string[])} options={mechanismOptions.map((option) => ({ label: option.value, value: option.value }))} /></section>}{recommendationStep === 3 && <section className="recommendation-slide recommendation-result"><Typography.Title level={4}>{people}명을 위한 추천 게임 {recommendations.length}개</Typography.Title><Typography.Paragraph type="secondary">{recommendationLimitMode === "duration" ? `예상 ${recommendedPlayTime}분 / 목표 ${recommendationDuration}분 · ` : `목표 ${recommendationGameCount}개 · `}{familyGameOnly ? "가족 게임 · " : ""}{playStyle === "strategy" ? "전략 중심" : playStyle === "party" ? "파티 중심" : "균형 잡힌"} 성향{preferredMechanisms.length ? ` · ${preferredMechanisms.join(", ")}` : ""}을 반영했습니다.</Typography.Paragraph>{recommendationSource && <Typography.Text type="secondary">{recommendationSource.available ? `${recommendationSource.name} 반영` : "외부 인기 목록 없이 보유 게임 기준으로 추천"}</Typography.Text>}{recommendationError && <Alert type="error" showIcon message={recommendationError} />}{loadingRecommendations ? <Empty description="추천을 갱신하는 중입니다." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : <><div className="recommendation-list">{recommendations.map(({ game, reasons }) => <button className="recommendation-item" type="button" key={game.id} onClick={() => viewGameDetail(game)}><Cover game={game} size="small" /><span><Typography.Text strong>{game.title}</Typography.Text><Typography.Text type="secondary">{game.playTime ?? "시간 미입력"} · 플레이 {game.plays}회</Typography.Text><Space size={[3, 3]} wrap>{reasons.slice(0, 3).map((reason) => <Tag key={reason} color="blue">{reason}</Tag>)}</Space></span></button>)}</div>{!recommendations.length && <Empty description="조건에 맞는 보유 게임이 없어요. 인원이나 가족 게임 조건을 조정해 보세요." image={Empty.PRESENTED_IMAGE_SIMPLE} />}</>}</section>}</div><div className="recommendation-actions">{recommendationStep > 0 && <Button onClick={() => setRecommendationStep((step) => step - 1)}>이전</Button>}{recommendationStep < 3 ? <Button type="primary" onClick={() => recommendationStep === 2 ? showMeetingRecommendations() : setRecommendationStep((step) => step + 1)}>{recommendationStep === 2 ? "추천 게임 보기" : "다음"}</Button> : <><Button loading={loadingRecommendations} onClick={() => void refreshMeetingRecommendations()}>다시 추천하기</Button><Button type="primary" loading={savingRecommendationPlaylist} disabled={!recommendations.length} onClick={() => void saveRecommendationPlaylist()}>플레이리스트로 등록</Button></>}</div></Card></div>
                  <div hidden={activeMenu !== "bgti"}><BgtiGuide /></div>
                  <div hidden={activeMenu !== "playlists"}>{isAdmin && <Card className="section-card playlist-editor-card" title={editingPlaylistShareId ? "플레이리스트 수정" : "새 플레이리스트"} extra={<Button type="link" onClick={startNewPlaylist}>새로 만들기</Button>}><><div className="playlist-metadata"><Input value={playlistTitle} onChange={(event) => setPlaylistTitle(event.target.value)} placeholder="플레이리스트 이름" maxLength={80} /><Input.TextArea value={playlistDescription} onChange={(event) => setPlaylistDescription(event.target.value)} placeholder="이 리스트를 만든 이유를 짧게 적어주세요." rows={2} maxLength={300} /></div><div className="playlist-builder"><section><Typography.Text strong>게임 찾기</Typography.Text><Input.Search value={playlistQuery} onChange={(event) => setPlaylistQuery(event.target.value)} allowClear placeholder="게임명, 영문명, 태그 검색" prefix={<SearchOutlined />} /><div className="playlist-game-picker">{filteredPlaylistGames.map((game) => <label key={game.id}><Checkbox checked={playlistGameIds.includes(game.id)} onChange={() => togglePlaylistGame(game.id)} /><Cover game={game} size="small" /><span><Typography.Text strong ellipsis>{game.title}</Typography.Text><Typography.Text type="secondary">{game.tags.slice(0, 2).join(" · ") || "태그 없음"}</Typography.Text></span></label>)}</div></section><section><Typography.Text strong>플레이 순서 <Typography.Text type="secondary">({selectedPlaylistGames.length}개 · 드래그로 변경)</Typography.Text></Typography.Text><div className="playlist-order-list">{selectedPlaylistGames.map((game, index) => <article draggable key={game.id} className={draggingPlaylistGameId === game.id ? "dragging" : undefined} onDragStart={() => setDraggingPlaylistGameId(game.id)} onDragEnd={() => setDraggingPlaylistGameId(null)} onDragOver={(event) => event.preventDefault()} onDrop={() => movePlaylistGame(game.id)}><span className="playlist-position">{index + 1}</span><Cover game={game} size="small" /><Typography.Text strong ellipsis>{game.title}</Typography.Text><Button type="text" danger size="small" onClick={() => togglePlaylistGame(game.id)}>제거</Button></article>)}{!selectedPlaylistGames.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="왼쪽에서 게임을 선택하세요." />}</div></section></div><div className="form-actions"><Button type="primary" loading={savingPlaylist} onClick={() => void savePlaylist()}>플레이리스트 저장</Button></div></></Card>}<Card className="section-card" title="내 플레이리스트" extra={<Typography.Text type="secondary">내가 즐기는 게임들 플레이 리스트로 공유하세요</Typography.Text>}><div className="playlist-library">{playlists.map((playlist) => <article key={playlist.shareId} className="playlist-library-item" role="link" tabIndex={0} aria-label={`${playlist.title} 소개 페이지 열기`} onClick={() => openSharedPlaylist(playlist.shareId)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openSharedPlaylist(playlist.shareId); } }}><div><Typography.Title level={5}>{playlist.title}</Typography.Title><Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }}>{playlist.description || "소개가 없습니다."}</Typography.Paragraph><Typography.Text type="secondary">게임 {playlist.games.length}개</Typography.Text></div><div className="playlist-library-games">{playlist.games.slice(0, 5).map((game) => <Cover game={game} size="small" key={game.id} />)}</div><Space wrap><Button size="small" onClick={(event) => { event.stopPropagation(); openSharedPlaylist(playlist.shareId); }}>소개 페이지 열기</Button><Button size="small" icon={<ShareAltOutlined />} onClick={(event) => { event.stopPropagation(); void sharePlaylist(playlist); }}>소개 페이지 공유</Button>{isAdmin && <Button size="small" onClick={(event) => { event.stopPropagation(); editPlaylist(playlist); }}>수정</Button>}{isAdmin && <Button size="small" danger onClick={(event) => { event.stopPropagation(); void deletePlaylist(playlist.shareId); }}>삭제</Button>}</Space></article>)}{!playlists.length && <Empty description="아직 만든 플레이리스트가 없습니다." image={Empty.PRESENTED_IMAGE_SIMPLE} />}</div></Card></div>
                </Col>}
                {activeMenu === "registration" && <Col xs={24} xl={24}>
                  {isAdmin ? <Card id="registration" className="registration-card" title={isEditingSelected ? "게임 수정" : "게임 등록"} extra={<Tag color="blue">Boardlife · BGG</Tag>}>
                    <Typography.Paragraph type="secondary">게임명을 검색해 후보를 고른 뒤, 자동으로 채워진 정보를 확인하세요.</Typography.Paragraph>
                    <Input value={query} prefix={<SearchOutlined />} placeholder="예: 스플랜더, Splendor" onChange={(event) => { skipNextSearchQueryRef.current = null; setQuery(event.target.value); }} suffix={searching ? "검색 중" : null} />
                    {(candidates.length > 0 || searching) && <List className="search-results" loading={searching} dataSource={candidates} renderItem={(candidate) => { const isRegistered = isRegisteredCandidate(candidate); return <List.Item className={isRegistered ? "already-registered" : undefined} onClick={isRegistered ? undefined : () => chooseCandidate(candidate)}><List.Item.Meta avatar={<Cover game={candidate} size="small" />} title={<Space size={6}><span>{candidate.title}</span><Tag color={candidate.bggId ? "blue" : "default"}>{candidate.id.startsWith("bgg-") ? "BGG" : candidate.bggId ? "Boardlife · BGG" : "Boardlife"}</Tag>{isRegistered && <Tag color="default">이미 등록되어 있습니다</Tag>}</Space>} description={`${candidate.englishTitle || "영문명 없음"} · ${candidate.year ?? "연도 미상"}`} /></List.Item>; }} />}
                    {searchError && <Alert className="search-error" type="warning" showIcon message="일부 검색을 완료하지 못했습니다." description={searchError} />}
                    <Divider />
                    {selected ? <Form form={form} layout="vertical" onFinish={saveGame} requiredMark={false}>
                      <div className="selected-game"><Cover game={selected} /><div><Typography.Title level={4}>{selected.title}</Typography.Title><Typography.Text type="secondary">{selected.englishTitle} {selected.year ? `(${selected.year})` : ""}</Typography.Text><br /><Typography.Link href={selected.sourceUrl} target="_blank">{gameSourceName(selected.id)} 원본 보기</Typography.Link></div></div>
                      {!loadingDetail && <div className="metadata-refresh-actions"><Typography.Text strong>BGG 메타데이터 가져오기</Typography.Text><Input.Search value={bggQuery} onChange={(event) => setBggQuery(event.target.value)} onSearch={() => void searchBgg()} enterButton="BGG 검색" loading={loadingBgg} placeholder="영문 게임명" /><Typography.Text type="secondary">일치하는 게임의 메타데이터와 한글 설명을 자동으로 채웁니다. 후보가 여러 개면 게임을 직접 선택하세요.</Typography.Text>{bggCandidates.length > 0 && <List size="small" dataSource={bggCandidates} renderItem={(candidate) => <List.Item actions={[<Button key="select" size="small" loading={loadingBgg} onClick={() => void applyBggMetadata(candidate.id)}>선택</Button>]}>{candidate.title} · {candidate.year || "연도 미상"}{candidate.type === "boardgameexpansion" ? " · 확장" : ""}</List.Item>} />}</div>}
                      <Form.Item name="title" label="게임명" rules={[{ required: true, whitespace: true, message: "게임명을 입력하세요." }]}>
                        <Input />
                      </Form.Item>
                      <Row gutter={10}><Col span={12}><Form.Item name="minPlayers" label="최소 인원"><InputNumber min={1} max={20} className="full-width" /></Form.Item></Col><Col span={12}><Form.Item name="maxPlayers" label="최대 인원"><InputNumber min={1} max={20} className="full-width" /></Form.Item></Col><Col span={12}><Form.Item name="bestPlayers" label="베스트 인원"><InputNumber min={1} max={20} className="full-width" /></Form.Item></Col><Col span={12}><Form.Item name="minAge" label="권장 연령"><InputNumber min={0} max={99} className="full-width" /></Form.Item></Col></Row>
                      <Row gutter={10}><Col span={12}><Form.Item name="playTime" label="플레이 시간"><Input placeholder="예: 30-45분" /></Form.Item></Col><Col span={12}><Form.Item name="complexity" label="난이도"><InputNumber min={0} max={5} step={0.01} precision={2} className="full-width" /></Form.Item></Col></Row>
                      <Form.Item name="tags" label="태그"><Select mode="tags" placeholder="태그를 입력하세요" options={collectionTags.map((tag) => ({ value: tag }))} /></Form.Item>
                      <Form.Item name="description" label="게임 설명" extra="BGG 검색으로 불러오거나 직접 수정할 수 있습니다. 저장 버튼을 눌러 반영하세요."><Input.TextArea rows={6} placeholder="게임 설명을 입력하세요." /></Form.Item>
                      <Space wrap className="metadata-refresh-actions">{!selected.id.startsWith("bgg-") && <Button loading={refreshingGameImage} onClick={() => void refreshGameImage()}>표지 사진 검색·갱신</Button>}</Space>
                      <Form.Item name="status" label="상태" initialValue="owned"><Radio.Group optionType="button" buttonStyle="solid"><Radio.Button value="owned">보유</Radio.Button><Radio.Button value="wishlist">위시리스트</Radio.Button><Radio.Button value="played">플레이 완료</Radio.Button><Radio.Button value="disposed">방출</Radio.Button></Radio.Group></Form.Item>
                      {selectedStatus === "disposed" ? <Form.Item name="disposalReason" label="방출 사유"><Select allowClear placeholder="방출한 이유를 선택하세요" options={disposalReasonOptions} /></Form.Item> : null}
                      <section className="personal-review-form"><div className="personal-review-form-heading"><Typography.Text strong>개인 기록</Typography.Text><Typography.Text type="secondary">공개 메타데이터와 별도로 내 평가를 남겨보세요.</Typography.Text></div><Form.Item name="personalRating" label="나의 평점"><Rate allowHalf /></Form.Item><Form.Item name="recommendationWeight" label="추천 가중치"><InputNumber min={0.25} max={3} step={0.25} precision={2} className="full-width" /></Form.Item><div className="bgti-weight-editor"><div className="bgti-weight-heading"><div><Typography.Text strong>BGTI 가중치</Typography.Text><Typography.Text type="secondary">{bgtiSummary(selectedBgtiWeights as CollectionGame["bgtiWeights"])}</Typography.Text></div><Button size="small" onClick={applyAutoBgtiWeights}>태그/난이도로 자동 계산</Button></div><div className="bgti-weight-grid">{bgtiAxes.map((axis) => <Form.Item key={axis.key} name={["bgtiWeights", axis.key]} label={`${axis.code} ${axis.label}`} extra={axis.description}><Slider min={1} max={5} step={0.1} marks={{ 1: "1", 3: "3", 5: "5" }} /></Form.Item>)}</div></div><Form.Item name="review" label="한줄 리뷰"><Input.TextArea rows={2} placeholder="내가 느낀 재미와 추천 이유를 남겨보세요." /></Form.Item><Form.Item label="플레이 횟수"><div className="play-count-control"><Button htmlType="button" onClick={() => adjustPlayCount(-1)} aria-label="플레이 횟수 줄이기">-</Button><Form.Item name="plays" noStyle><Input type="number" min={0} inputMode="numeric" /></Form.Item><Button htmlType="button" onClick={() => adjustPlayCount(1)} aria-label="플레이 횟수 늘리기">+</Button></div></Form.Item></section>
                      <Form.Item name="videos" hidden getValueProps={() => ({})}><span /></Form.Item>
                      <div className="video-section"><div className="video-section-heading"><div><Typography.Text strong><YoutubeOutlined /> 관련 YouTube 영상</Typography.Text><Typography.Text type="secondary">한 페이지에 최대 12개 영상을 보여 줍니다.</Typography.Text></div></div>{videoSearchError && <Alert type="info" showIcon message={videoSearchError} />}{videoCandidates.length > 0 && <><div className="video-candidate-grid">{videoCandidates.map((video) => { const isSelected = selectedVideos.some((item) => item.youtubeId === video.youtubeId); return <button className={`video-candidate ${isSelected ? "selected" : ""}`} key={video.youtubeId} type="button" onClick={() => toggleVideo(video)}><img src={video.thumbnail} alt="" /><span><strong>{video.title}</strong><small>{video.channelName}</small></span><Tag color={isSelected ? "blue" : "default"}>{isSelected ? "연결됨" : "선택"}</Tag></button>; })}</div>{videoSearchPageTokens.length > 1 && <div className="video-pagination"><Typography.Text type="secondary">검색 결과 {videoSearchPage}페이지</Typography.Text><Pagination size="small" current={videoSearchPage} total={videoSearchPageTokens.length} pageSize={1} showSizeChanger={false} onChange={(page) => selected && void searchRelatedVideos(selected, false, videoSearchPageTokens[page - 1], page)} /></div>}</>}{!searchingVideos && !videoSearchError && videoCandidates.length === 0 && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="검색된 YouTube 영상이 없습니다. 다른 영상 링크를 직접 추가할 수 있습니다." />}<Space.Compact className="manual-video-input"><Input value={manualVideoUrl} onChange={(event) => setManualVideoUrl(event.target.value)} placeholder="YouTube 영상 링크를 직접 추가" onPressEnter={() => void addManualVideo()} /><Button loading={addingManualVideo} onClick={() => void addManualVideo()}>링크 추가</Button></Space.Compact>{selectedVideos.length > 0 && <div className="selected-video-list">{selectedVideos.map((video) => <Tag closable key={video.youtubeId} onClose={() => toggleVideo(video)}>{video.title}</Tag>)}</div>}</div>
                      <div className="play-photo-section">
                        <Typography.Text strong>플레이 사진</Typography.Text>
                        <Input value={photoCaption} onChange={(event) => setPhotoCaption(event.target.value)} disabled={saving} placeholder="사진에 남길 한마디 (선택)" />
                        <Upload.Dragger accept="image/jpeg,image/png,image/webp,image/gif" multiple showUploadList={false} disabled={uploadingPhoto || saving} beforeUpload={(file) => { queuePlayPhotoUpload(file); return false; }}>
                          <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                          <p className="ant-upload-text">플레이 사진 추가</p>
                          <p className="ant-upload-hint">여러 장 선택할 수 있습니다. 각 파일은 최대 10MB까지 지원합니다.</p>
                        </Upload.Dragger>
                        {(pendingPlayPhotos.length > 0 || (isEditingSelected && !!(selected as CollectionGame).photos?.length)) && (
                          <Image.PreviewGroup>
                            <div className="play-photo-grid">
                              {pendingPlayPhotos.map((photo) => (
                                <figure key={photo.previewUrl}>
                                  <Image src={photo.previewUrl} alt={photo.file.name} />
                                  <Input size="small" value={photo.caption} disabled={saving} placeholder="사진 설명" aria-label="사진 설명" onChange={(event) => setPendingPlayPhotos((current) => current.map((entry) => entry.previewUrl === photo.previewUrl ? { ...entry, caption: event.target.value } : entry))} />
                                  <Button size="small" danger disabled={saving} onClick={() => removePendingPlayPhoto(photo.previewUrl)}>제거</Button>
                                </figure>
                              ))}
                              {isEditingSelected && (selected as CollectionGame).photos.map((photo) => (
                                <figure key={photo.id}>
                                  <Image src={photo.url} alt={photo.caption || `${selected.title} 플레이 사진`} />
                                  <figcaption>{photo.caption || "플레이 기록"}</figcaption>
                                  <Button size="small" danger disabled={saving} onClick={() => void deletePlayPhoto(photo.id)}>삭제</Button>
                                </figure>
                              ))}
                            </div>
                          </Image.PreviewGroup>
                        )}
                        {!isEditingSelected && pendingPlayPhotos.length > 0 && <Typography.Text type="secondary">게임을 저장하면 선택한 사진 {pendingPlayPhotos.length}장도 함께 등록됩니다.</Typography.Text>}
                      </div>
                      <Space className="form-actions"><Button disabled={saving} onClick={resetRegistrationState}>취소</Button><Button type="primary" htmlType="submit" loading={loadingDetail || saving}>{isEditingSelected ? "수정 저장" : "컬렉션에 저장"}</Button></Space>
                    </Form> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={loadingDetail ? "게임 정보를 불러오는 중…" : "검색 결과에서 게임을 선택하세요."} />}
                  </Card> : <Card id="registration" className="registration-card" title="관리자 로그인" extra={<LockOutlined />}><Typography.Paragraph type="secondary">컬렉션은 누구나 볼 수 있지만, 등록과 수정은 관리자만 할 수 있습니다.</Typography.Paragraph><Input.Password value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} onPressEnter={() => void login()} placeholder="관리자 비밀번호" /><Button type="primary" block loading={loggingIn} onClick={() => void login()} style={{ marginTop: 12 }}>관리자 로그인</Button></Card>}
                </Col>}
              </Row>
            </Content>
          </Layout>
        </Layout>
        <Drawer className="mobile-navigation" title={<button className="drawer-brand-button" type="button" onClick={() => changePage("dashboard")}>Board <span>Shelf</span></button>} placement="left" open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} styles={{ body: { padding: 12 } }}>
          <Menu mode="inline" selectedKeys={[activeMenu]} onClick={({ key }) => changePage(key)} items={navigationItems} />
          <div className="mobile-navigation-actions">{isAdmin && <Button type="primary" block icon={<PlusOutlined />} onClick={openRegistrationForNewGame}>게임 추가</Button>}<Button block icon={<ShareAltOutlined />} onClick={() => void shareCollection()}>전체 컬렉션 공유</Button></div>
        </Drawer>
        <Modal title={tagGallery ? `${tagGallery.tag} 게임` : "태그 게임"} open={Boolean(tagGallery)} footer={null} onCancel={() => setTagGallery(null)}><Typography.Paragraph type="secondary">{tagGallery?.sortLabel}</Typography.Paragraph><List dataSource={tagGallery?.games ?? []} renderItem={(game) => <List.Item className="tag-gallery-item" onClick={() => viewGameDetail(game)}><List.Item.Meta avatar={<Cover game={game} size="small" />} title={game.title} description={`${hasPersonalRating(game) ? `평점 ${game.personalRating.toFixed(1)} · ` : ""}플레이 ${game.plays}회`} /></List.Item>} /></Modal>
        <Modal title="플레이리스트 공유" open={Boolean(shareTargetPlaylist)} footer={null} onCancel={() => setShareTargetPlaylist(null)}><Typography.Paragraph type="secondary">카카오톡이 설치된 모바일 기기에서는 앱 공유를 누른 뒤 카카오톡을 선택할 수 있습니다.</Typography.Paragraph><Space direction="vertical" size={10} style={{ display: "flex" }}><Button block type="primary" onClick={() => void sharePlaylistWithApps()}>카카오톡 등 앱으로 공유</Button><Button block onClick={() => { if (shareTargetPlaylist) void copyPlaylistShareUrl(shareTargetPlaylist); setShareTargetPlaylist(null); }}>공유 주소 복사</Button></Space></Modal>
      </App>
    </ConfigProvider>
  );
}
