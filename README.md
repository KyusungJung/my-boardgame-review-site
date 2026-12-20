# Board Shelf

개인 보드게임 컬렉션을 기록하고, Boardlife 메타데이터로 빠르게 등록하며, 인원과 연령에 맞춰 게임을 추천하는 Next.js 앱입니다.

## 주요 기능

- Boardlife 게임명 자동완성과 상세 메타데이터 입력
- Neon Postgres에 저장되는 게임, 태그, 평점, 리뷰, 플레이 횟수
- 전체 컬렉션 공개 조회와 관리자 전용 등록·수정
- 참가 인원과 최연소 연령을 기준으로 한 게임 추천

## 로컬 실행

```bash
npm install
cp .env.example .env
npm run db:push
npm run dev
```

`.env`의 `DATABASE_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET`을 실제 값으로 바꿔야 합니다.

YouTube 관련 영상 자동 검색을 사용하려면 Google Cloud에서 **YouTube Data API v3**를 활성화하고 `YOUTUBE_API_KEY`를 추가하세요. Vercel에서는 프로젝트 **Settings → Environment Variables**에 Production과 Preview 환경 모두 추가합니다.

## Boardlife 한글명·링크 참고 목록

신규 등록의 검색 결과와 메타데이터는 BGG 공식 API에서 가져옵니다. 기존 Boardlife 카탈로그는 한글명과 상세 링크를 매칭할 때만 사용합니다. Boardlife 서버가 GitHub 호스팅 러너의 요청에 HTTP 403을 반환하여 정기 갱신은 중단했습니다. 접근이 허용되면 GitHub 저장소 **Actions → Boardlife catalog sync → Run workflow**에서 수동 갱신할 수 있습니다.

- 수집은 `npm run catalog:sync-all`로 Boardlife 순위 목록을 조회합니다.
- 수집 실패, 접근 차단, 데이터 급감(기존 ID 또는 총 게임 수의 95% 미만) 시 기존 파일을 보존합니다. 순위 목록에서 제외된 기존 게임도 검색할 수 있도록 유지합니다.
- `npm run catalog:verify-all -- --offline`로 게임 ID, 제목, 중복, 출시 연도를 검사합니다.
- 검증 성공 후 게임 데이터가 변경됐을 때만 `src/data/boardlife-game-catalog.json`을 `main`에 커밋하여 Git 연동으로 Vercel 배포가 시작되도록 합니다.

## BoardGameGeek 연동

1. [BGG 애플리케이션 페이지](https://boardgamegeek.com/applications)에 로그인하고 앱 등록을 신청합니다. 광고나 유료 기능이 없는 개인 사이트라면 Non-commercial을 선택합니다.
2. 승인 후 앱의 **Tokens** 메뉴에서 토큰을 생성합니다. [BGG API 안내](https://boardgamegeek.com/using_the_xml_api)
3. Vercel 프로젝트의 **Settings → Environment Variables**에서 `BGG_API_TOKEN`을 **Secret** 타입으로 등록합니다. 값에는 발급받은 토큰만 입력하고 **Production**을 선택합니다. 미리보기에서도 사용하려면 **Preview**에도 추가합니다.
4. 새 배포부터 설정이 적용됩니다. GitHub Actions Secret은 GitHub 워크플로에 전달되며 이 프로젝트의 Vercel 서버 환경 변수는 Vercel에서 설정합니다.
5. 관리자 로그인 후 게임을 추가하거나 수정할 때 **BGG 검색**에서 후보를 선택하고, 가져온 정보를 확인한 뒤 저장합니다.

로컬에서 확인하려면 Git이 무시하는 `.env.local`에 `BGG_API_TOKEN`을 넣고 개발 서버를 다시 시작합니다.

## Vercel + Neon 배포

1. Vercel에서 이 GitHub 저장소를 Import합니다.
2. 프로젝트의 **Storage** 또는 **Marketplace**에서 [Neon](https://vercel.com/marketplace/neon)을 연결해 Postgres 데이터베이스를 만듭니다. `DATABASE_URL`은 Vercel에 자동으로 추가됩니다.
3. Vercel 프로젝트의 **Settings → Environment Variables**에서 다음 값을 Production과 Preview에 추가합니다.
   - `ADMIN_PASSWORD`: 관리자 로그인에 사용할 긴 비밀번호
   - `SESSION_SECRET`: 32자 이상의 임의 문자열
4. Neon 연결 문자열을 로컬 `.env`에도 복사한 뒤 아래 명령으로 스키마를 적용합니다.

```bash
npm run db:push
```

5. `main`에 푸시하거나 Vercel에서 Redeploy합니다. 배포 빌드는 Prisma 스키마 동기화를 실행해 필요한 테이블을 자동 생성합니다.

Vercel 빌드는 자동으로 `prisma generate`, `prisma db push` 후 Next.js를 빌드합니다. Neon에 연결하지 않은 상태에서는 공개 화면이 예시 컬렉션을 표시하고, 게임 저장 API는 실패합니다.

## 데이터 보안

- 모든 읽기 API는 공개되어 전체 컬렉션을 공유할 수 있습니다.
- 게임 등록과 수정 API는 HTTP 전용 관리자 세션으로 보호합니다.
- `ADMIN_PASSWORD`, `SESSION_SECRET`, `DATABASE_URL`은 절대 Git에 커밋하지 않습니다.
