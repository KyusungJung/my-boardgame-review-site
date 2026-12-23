export function boardlifeGameUrl(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    const match = url.pathname.match(/^\/game\/(\d+)\/?$/);
    if (url.protocol !== "https:" || !["boardlife.co.kr", "www.boardlife.co.kr"].includes(url.hostname) || !match) return undefined;
    return `https://boardlife.co.kr/game/${match[1]}`;
  } catch {
    return undefined;
  }
}

export function boardlifeSearchUrl(title: string, englishTitle?: string) {
  const query = /[가-힣]/.test(title) ? title : englishTitle || title;
  return `https://boardlife.co.kr/search.php?${new URLSearchParams({ query })}`;
}

export function bggGameUrl(id: string) {
  const match = id.match(/^bgg-(\d+)$/);
  return match ? `https://boardgamegeek.com/boardgame/${match[1]}` : undefined;
}

export function bggSearchUrl(title: string, englishTitle?: string) {
  return `https://boardgamegeek.com/geeksearch.php?${new URLSearchParams({ action: "search", objecttype: "boardgame", q: englishTitle || title })}`;
}
