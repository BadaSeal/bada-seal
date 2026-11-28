# Bada.Seal 인스타 커넥터 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Claude 어느 대화에서든 @bada.seal 인스타에 게시하고 댓글을 관리할 수 있는 원격 MCP 서버(Cloudflare Workers)와, 미디어·체험 페이지를 담는 GitHub Pages 사이트, 게시 규칙 스킬을 만든다.

**Architecture:** 저장소 `BadaSeal/bada-seal` 하나에 `worker/`(MCP 서버), `site/`(GitHub Pages: 체험 페이지 + `/media`), `skill/`(insta-post 스킬 원본)을 둔다. Worker는 의존성 없는 순수 ES 모듈로, MCP Streamable HTTP(JSON 응답)를 직접 구현하고 Instagram Graph API(Instagram Login)를 `fetch`로 호출한다. 토큰은 KV에 두고 Cron으로 갱신한다. 배포는 GitHub Actions(wrangler)로 한다.

**Tech Stack:** JavaScript (ES2022 modules), Cloudflare Workers + KV + Cron Triggers, Node 22 내장 `node:test`(테스트, 외부 패키지 없음), GitHub Pages, GitHub Actions.

**Spec:** `docs/2026-11-28-bada-seal-insta-connector-design.md`

## Global Constraints

- 런타임 의존성 0개. 테스트도 `node --test`만 쓴다(이 작업 환경은 npm 설치 불가).
- 비용 0원: Workers 무료, KV 무료, GitHub Pages 무료.
- 게시는 두 단계: `create_post`(컨테이너만 생성) → 사용자 승인 → `publish_post`. 한 번의 호출로 게시하는 도구는 만들지 않는다.
- 비밀값(IG 토큰, 커넥터 경로 비밀키)은 Workers Secret/KV에만 둔다. 응답, 로그, 오류 메시지, 저장소에 절대 넣지 않는다.
- 커넥터 인증: URL 경로 비밀키 `/mcp/<MCP_PATH_SECRET>`. 그 밖의 경로는 404. (OAuth는 다음 단계)
- Instagram API 베이스: `https://graph.instagram.com/<IG_API_VERSION>`, `IG_API_VERSION = "v23.0"`을 `worker/src/config.js` 한 곳에만 둔다.
- 미디어 URL은 `https://badaseal.github.io/bada-seal/` 아래만 허용한다(다른 호스트를 거부해 서버가 임의 URL을 끌어오지 못하게).
- 게시물·저장소에 실명, 학교, 개인 메일을 넣지 않는다.

## Review Focus

1. **미디어가 아직 Pages에 반영되지 않음** (푸시 직후 404) → `create_post`가 HEAD로 각 URL을 확인하고 "아직 공개되지 않음, 1~2분 뒤 재시도" 오류를 낸다. → Task 4 테스트 `rejects media that is not live yet`.
2. **릴스 컨테이너가 처리 중(IN_PROGRESS)인데 게시 시도** → `publish_post`가 상태를 조회해 `FINISHED`가 아니면 게시하지 않고 상태를 알린다. → Task 4 `publish waits for FINISHED`.
3. **토큰 만료/무효(IG 오류 code 190)** → 원문 토큰 없이 "토큰 만료, 재발급 필요" 메시지. → Task 2 `maps OAuth error 190 without leaking token`.
4. **게시 한도 초과** → `create_post` 전에 `content_publishing_limit` 확인, 초과면 거부. → Task 4 `refuses when quota used up`.
5. **캐러셀 개수/캡션 길이 위반** (캐러셀 2~10개, 캡션 2,200자, 해시태그 30개) → 호출 전에 검증. → Task 4 `validates carousel size and caption limits`.

---

## File Structure

```
bada-seal/
  worker/
    wrangler.toml            # 이름, KV 바인딩, cron
    src/index.js             # fetch/scheduled 엔트리, 경로 인증, 라우팅
    src/config.js            # 상수 (API 버전, 허용 미디어 호스트, 한도)
    src/mcp.js               # JSON-RPC: initialize / tools/list / tools/call
    src/ig.js                # Instagram API 클라이언트 (fetch 주입 가능)
    src/tools.js             # MCP 도구 정의 + 검증 + ig.js 호출
    src/token.js             # KV 토큰 읽기/갱신
    test/*.test.js
    package.json             # "type":"module", scripts.test = "node --test"
  site/
    index.html               # 체험 페이지 (projects.json 렌더)
    projects.json
    media/.gitkeep
  skill/insta-post/SKILL.md
  .github/workflows/deploy-worker.yml
  .github/workflows/pages.yml
  SETUP.md                   # 승우가 할 일: 토큰 넣기, 커넥터 추가
```

---

### Task 1: 저장소 뼈대 + 설정

**Files:**
- Create: `worker/package.json`, `worker/wrangler.toml`, `worker/src/config.js`, `.gitignore`

**Interfaces:**
- Produces: `config.js` exports `IG_API_VERSION`, `IG_BASE` (`https://graph.instagram.com/v23.0`), `MEDIA_HOST_PREFIX` (`https://badaseal.github.io/bada-seal/`), `LIMITS = { captionChars: 2200, hashtags: 30, carouselMin: 2, carouselMax: 10 }`, `SERVER_INFO = { name: "bada-seal-insta", version: "0.1.0" }`.

- [ ] Step 1: `wrangler.toml` — `name = "bada-seal-insta"`, `main = "src/index.js"`, `compatibility_date = "2026-11-01"`, `[[kv_namespaces]] binding = "TOKENS"`(id는 SETUP에서 채움), `[triggers] crons = ["0 3 * * 1"]`(매주 월 12:00 KST).
- [ ] Step 2: `node --test` 실행 → "0 tests" 로 통과 확인.
- [ ] Step 3: Commit `chore: scaffold worker`.

### Task 2: Instagram API 클라이언트 (`ig.js`)

**Files:** Create `worker/src/ig.js`, Test `worker/test/ig.test.js`

**Interfaces:**
- Consumes: `IG_BASE`
- Produces: `createIg({ token, fetch }) → { me(), publishingLimit(), createContainer(params), containerStatus(id), publish(creationId), listMedia(limit), insights(mediaId), listComments(mediaId), reply(commentId, text), hide(commentId, hidden) }`. 모든 메서드는 JSON을 반환하거나 `IgError { code, message, userMessage }`를 throw.
- `createContainer(params)`: `params = { image_url? , video_url?, media_type?: "REELS"|"CAROUSEL", is_carousel_item?, children?: string[], caption? }` → `{ id }`.

- [ ] Step 1: 테스트 작성 (fetch 목):
  - `me()`가 `GET ${IG_BASE}/me?fields=user_id,username,followers_count,media_count&access_token=T`를 호출
  - `createContainer`가 `POST ${IG_BASE}/me/media`에 form body로 보냄, `children`은 콤마로 join
  - `publish("C1")` → `POST /me/media_publish` with `creation_id=C1`
  - `maps OAuth error 190 without leaking token`: 응답 `{error:{code:190,message:"...T..."}}` → `IgError.userMessage === "인스타 토큰이 만료됐거나 잘못됐어요. 토큰을 다시 넣어 주세요."`, 그리고 `String(err)`와 `userMessage` 어디에도 `"T"` 토큰 문자열이 없음
- [ ] Step 2: `node --test test/ig.test.js` → FAIL
- [ ] Step 3: 구현. 토큰은 쿼리 `access_token`으로, 오류 메시지에서 토큰 문자열을 `***`로 치환.
- [ ] Step 4: PASS 확인
- [ ] Step 5: Commit `feat: instagram api client`

### Task 3: 토큰 저장/갱신 (`token.js`)

**Files:** Create `worker/src/token.js`, Test `worker/test/token.test.js`

**Interfaces:**
- Produces: `getToken(env) → string` (KV `TOKENS` 키 `ig_token`, 없으면 `env.IG_TOKEN` 시드를 KV에 복사 후 반환, 둘 다 없으면 throw `"토큰이 아직 없어요"`), `refreshToken(env, fetch) → { expiresInDays }` (`GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=...` → KV 갱신).

- [ ] Step 1: 테스트: 시드 복사, KV 우선, 갱신 시 새 토큰 저장(가짜 KV 객체).
- [ ] Step 2: FAIL 확인 → Step 3: 구현 → Step 4: PASS → Step 5: Commit `feat: token storage and refresh`

### Task 4: MCP 도구 (`tools.js`)

**Files:** Create `worker/src/tools.js`, Test `worker/test/tools.test.js`

**Interfaces:**
- Consumes: `createIg`, `LIMITS`, `MEDIA_HOST_PREFIX`
- Produces: `TOOLS` (MCP tool descriptor 배열: name, description(한국어), inputSchema) 와 `callTool(name, args, { ig, fetch }) → { content: [{type:"text", text}], isError? }`.

도구:
| name | args | 동작 |
|---|---|---|
| `get_account` | – | `me()` + `publishingLimit()` 요약 |
| `create_post` | `type: "image"|"carousel"|"reel"`, `media_urls: string[]`, `caption: string` | 검증 → URL HEAD 확인 → 컨테이너 생성(캐러셀은 자식 먼저) → `{container_id, status}` 반환. **게시 안 함.** 설명에 "사용자가 미리보기를 승인하기 전에는 publish_post를 부르지 말 것" 명시 |
| `publish_post` | `container_id` | 상태 `FINISHED`일 때만 publish → permalink 반환 |
| `list_recent_posts` | `limit?=10` | id, caption 앞 40자, 좋아요/댓글 수, permalink |
| `get_post_insights` | `media_id` | views, reach, likes, comments, saved, shares |
| `list_comments` | `media_id` | id, username, text, timestamp |
| `reply_comment` | `comment_id`, `text` | 설명에 "사용자 승인 후에만" |
| `hide_comment` | `comment_id`, `hidden: boolean` | |

- [ ] Step 1: 테스트:
  - `validates carousel size and caption limits`: 캐러셀 1개/11개, 캡션 2,201자, 해시태그 31개 → 각각 `isError` + 한국어 사유
  - `rejects non-allowed media host`: `https://evil.com/a.png` → isError
  - `rejects media that is not live yet`: HEAD 404 → isError, text에 "아직 공개되지 않았어요" 포함, 컨테이너 생성 호출 0회
  - `refuses when quota used up`: `quota_usage >= config.quota_total` → isError, 생성 호출 0회
  - `publish waits for FINISHED`: status `IN_PROGRESS` → publish 호출 0회, text에 "처리 중" 포함; `FINISHED` → publish 1회, permalink 반환
  - `carousel creates children then parent`: 호출 순서 검증
- [ ] Step 2: FAIL → Step 3: 구현 → Step 4: PASS → Step 5: Commit `feat: mcp tools`

### Task 5: MCP 프로토콜 + 엔트리 (`mcp.js`, `index.js`)

**Files:** Create `worker/src/mcp.js`, `worker/src/index.js`, Test `worker/test/mcp.test.js`

**Interfaces:**
- Consumes: `TOOLS`, `callTool`, `getToken`, `refreshToken`, `createIg`, `SERVER_INFO`
- Produces: `export default { fetch(request, env), scheduled(event, env, ctx) }`

- [ ] Step 1: 테스트:
  - `POST /mcp/<secret>` `initialize` → `protocolVersion`(요청값 그대로, 없으면 `"2025-06-18"`), `capabilities.tools`, `serverInfo`
  - `tools/list` → 8개 이름
  - `tools/call` 미지의 도구 → JSON-RPC error `-32602`
  - `notifications/initialized` (id 없음) → 202 빈 응답
  - 잘못된 비밀 경로, `/`, `GET /mcp/<secret>` → 각각 404 / 404 / 405
  - 비밀 비교는 길이 무관 상수시간 비교 함수 `safeEqual(a,b)` 사용
- [ ] Step 2: FAIL → Step 3: 구현 (`scheduled`는 `refreshToken` 호출) → Step 4: PASS → Step 5: Commit `feat: mcp endpoint`

### Task 6: 체험 페이지 + 미디어 폴더 (`site/`)

**Files:** Create `site/index.html`, `site/projects.json`, `site/media/.gitkeep`, `.github/workflows/pages.yml`

**Interfaces:**
- Produces: `projects.json` 형식 `[{ "slug", "title", "summary", "try_url", "post_url"?, "status": "live"|"soon" }]`. 스킬과 Claude가 새 프로젝트를 여기에 한 줄 추가한다.

- [ ] Step 1: `index.html`: C2 톤(배경 `#FF8A3D`, 글자 `#0B2540`), 상단 "B. bada.seal", 프로젝트 카드 목록(`projects.json` fetch), 피드백 버튼(인스타 DM 링크 `https://ig.me/m/bada.seal`). 빈 목록이면 "첫 프로젝트 준비 중".
- [ ] Step 2: `pages.yml`: `site/`를 Pages로 배포(actions/upload-pages-artifact, deploy-pages).
- [ ] Step 3: 로컬에서 `python3 -m http.server -d site` + 헤드리스 크롬 스크린샷으로 확인.
- [ ] Step 4: Commit `feat: try page and media folder`

### Task 7: Worker 배포 워크플로 + SETUP.md

**Files:** Create `.github/workflows/deploy-worker.yml`, `SETUP.md`

- [ ] Step 1: 워크플로: `worker/**` 변경 시 `npm test` → `npx wrangler deploy` (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).
- [ ] Step 2: `SETUP.md` (승우가 직접 할 일, 한국어, 순서대로): Cloudflare API 토큰 만들기 → GitHub Secrets 등록 → KV 만들고 id 알려주기 → `npx wrangler secret put IG_TOKEN` 대신 Cloudflare 대시보드 Workers › Settings › Variables에서 Secret `IG_TOKEN`, `MCP_PATH_SECRET` 입력 → Claude 설정 › 커넥터 › 커스텀 커넥터 추가에 `https://bada-seal-insta.<계정>.workers.dev/mcp/<비밀>` 입력. 모든 단계에 "토큰을 채팅에 붙이지 말 것".
- [ ] Step 3: Commit `ci: deploy worker`

### Task 8: insta-post 스킬

**Files:** Create `skill/insta-post/SKILL.md`, 그리고 `propose_skills`로 승우 계정에 제안

- [ ] Step 1: 내용: 트리거("인스타에 올려줘"), 게시물 만들기(1080×1350 이미지 또는 릴스, 데모 캡처), 캡션 규칙(첫 줄 훅, 무엇을 만들었는지 2~3줄, "써보기: <짧은 주소>", 해시태그 5~10개 `#고딩개발 #사이드프로젝트 …`), 미디어를 `site/media/<yyyy-mm-dd-slug>/`에 푸시 → Pages 반영 대기 → `create_post` → **미리보기와 캡션을 보여주고 승인 대기** → `publish_post` → `projects.json`에 `post_url` 추가. 댓글 관리 흐름(답글은 초안 → 승인). 개인정보 금지 규칙.
- [ ] Step 2: Commit `docs: insta-post skill`

### Task 9: 실계정 연결 확인 (승우와 함께)

- [ ] 배포 후 커넥터 추가 → `get_account` 호출해서 username `bada.seal` 확인 → 첫 소개 게시물(`BadaSeal_intro_post.png`)을 `create_post`로 만들고 승인받아 `publish_post`.
