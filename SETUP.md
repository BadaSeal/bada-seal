# 설정 가이드 (승우가 직접 할 일)

> **토큰과 비밀값은 절대 채팅, 코드, 메모장에 붙여 넣지 마세요.** 생성한 화면에서 바로 Cloudflare 입력칸으로 옮기세요.

## 1. GitHub Pages 켜기
저장소 **Settings → Pages → Source: GitHub Actions** 로 바꿔요.
몇 분 뒤 `https://badaseal.github.io/bada-seal/` 에 체험 페이지가 떠요.

## 2. Cloudflare 준비
1. Cloudflare 대시보드 → **Workers & Pages → KV → Create**
   이름: `bada-seal-tokens` → 만들어진 **ID**를 Claude에게 알려주기 (ID는 비밀 아님)
2. 오른쪽 위 프로필 → **My Profile → API Tokens → Create Token**
   템플릿 **"Edit Cloudflare Workers"** → 만들기 → 토큰 복사
3. 대시보드 첫 화면 오른쪽의 **Account ID** 복사

## 3. GitHub Secrets 등록
저장소 **Settings → Secrets and variables → Actions → New repository secret**
- `CLOUDFLARE_API_TOKEN` = 2-2에서 만든 토큰
- `CLOUDFLARE_ACCOUNT_ID` = 2-3의 Account ID

이제 `worker/` 가 바뀔 때마다 자동으로 테스트 후 배포돼요.

## 4. Worker 비밀값 넣기 (첫 배포가 끝난 뒤)
Cloudflare → **Workers & Pages → bada-seal-insta → Settings → Variables and Secrets → Add**
- `MCP_PATH_SECRET` (Secret): 아무도 못 맞출 긴 문자열. 예: 비밀번호 생성기로 32자
- `IG_TOKEN` (Secret): Meta 앱 → Instagram → API setup → **액세스 토큰 생성** 에서 나온 토큰
- `IG_USER_ID` (Text): 토큰이 `EAA`로 시작하면 필요. Meta 앱 화면에서 bada.seal 옆에 보이는 **Instagram 계정 ID**(숫자)

## 5. Claude에 커넥터 추가
claude.ai → **설정 → 커넥터 → 커스텀 커넥터 추가**
- 이름: `Bada.Seal 인스타`
- URL: `https://bada-seal-insta.<내-서브도메인>.workers.dev/mcp/<MCP_PATH_SECRET>`

이 URL 자체가 비밀번호예요. 다른 사람에게 보여주지 마세요. 새어 나갔다면 `MCP_PATH_SECRET`을 바꾸고 커넥터 URL도 바꾸면 돼요.

## 6. 확인
아무 Claude 대화에서 "인스타 계정 정보 보여줘" → `@bada.seal` 이 나오면 끝!

## 토큰 갱신
인스타 토큰은 60일마다 만료되는데, 서버가 매주 월요일 자동으로 갱신해요.
혹시 "토큰이 만료됐어요" 메시지가 나오면 4번의 `IG_TOKEN` 을 새로 만들어 넣고,
Cloudflare KV `bada-seal-tokens` 에서 `ig_token` 키를 지워 주세요.
