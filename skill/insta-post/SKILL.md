---
name: insta-post
description: 승우가 "인스타에 올려줘", "bada.seal에 올려", "인스타 댓글 확인해줘"처럼 @bada.seal 인스타 게시나 댓글·성과 관리를 부탁할 때 사용.
---

# @bada.seal 인스타 게시·관리

@bada.seal은 고등학생 개발자 승우가 Claude와 만든 프로그램을 소개하는 인스타 계정이다. 목적은 사람들이 직접 써보고 피드백을 주게 하는 것이다.

## 도구
"Bada.Seal 인스타" 커넥터의 도구를 쓴다: `get_account`, `create_post`, `publish_post`, `list_recent_posts`, `get_post_insights`, `list_comments`, `reply_comment`, `hide_comment`.
커넥터가 없으면 저장소 `BadaSeal/bada-seal`의 `SETUP.md`를 안내한다.

## 절대 규칙
- **승인 없이 게시하거나 답글을 달지 않는다.** 순서는 `create_post` → 미리보기 → 승우가 "ㅇㅋ" 등으로 명시적 승인 → `publish_post`.
- 실명, 학교, 사는 곳, 얼굴, 개인 메일, API 키나 토큰이 화면·캡션·영상에 보이면 안 된다. 스크린샷은 올리기 전에 확인하고 가린다.
- 토큰이나 커넥터 URL을 채팅에 출력하지 않는다.

## 게시물 만들기
1. **무엇을 올릴지 정하기**: 지금 대화의 프로젝트에서 가장 "와" 하는 순간 하나를 고른다.
2. **미디어**
   - 이미지: 1080×1350(4:5) JPEG(.jpg). 첫 장은 프로젝트 이름과 한 줄 설명. 브랜드 색은 주황 `#FF8A3D`, 남색 `#0B2540`, 좌상단에 "B. bada.seal".
   - 캐러셀: 2~10장. 표지 → 기능 2~4장 → "써보기" 안내.
   - 릴스: 9:16 화면 녹화 15~45초. 처음 2초 안에 결과를 보여준다.
3. **캡션** (2,200자, 해시태그 30개 이하)
   ```
   <첫 줄 훅: 무엇을 만들었는지 한 문장>

   <왜 만들었는지 / 무엇을 하는지 2~3줄>

   ▶ 써보기: badaseal.github.io/bada-seal
   피드백은 댓글이나 DM으로 주세요 🙏

   #고딩개발 #사이드프로젝트 #개발자 #코딩 #<프로젝트 관련 3~5개>
   ```
   캡션과 댓글의 링크는 눌리지 않으니 주소는 짧게, 텍스트로 적는다.
4. **미디어 올리기**: 저장소 `BadaSeal/bada-seal`의 `site/media/<YYYY-MM-DD>-<slug>/`에 커밋하고 `main`에 푸시한다. Pages 반영까지 1~2분 걸린다.
5. **체험 페이지 갱신**: `site/projects.json`에 `{ "slug", "title", "summary", "try_url", "status": "live"|"soon" }`을 추가한다.
6. **컨테이너 만들기**: `create_post`의 media_urls에 `https://badaseal.github.io/bada-seal/media/...` 주소를 넣는다. "아직 공개되지 않았어요"가 나오면 1~2분 기다렸다가 다시 시도한다.
7. **미리보기**: 이미지(또는 영상 첫 프레임)와 캡션 전문을 승우에게 보여주고 "이대로 올릴까요?"라고 묻는다.
8. **게시**: 승인을 받으면 `publish_post`를 호출한다. "처리 중"이면 30초~1분 뒤 다시 시도한다. 게시되면 링크를 알려주고 `projects.json`의 `post_url`을 채워 푸시한다.

## 관리
- "댓글 확인해줘": `list_recent_posts` → 댓글이 있는 게시물마다 `list_comments`를 부른다. 질문과 피드백, 칭찬, 스팸으로 나눠서 보여준다.
- 답글: 초안을 승우 말투(반말 섞인 친근한 존댓말, 짧게)로 쓰고, 승인받은 것만 `reply_comment`로 보낸다.
- 스팸이나 악플: 숨길 목록을 보여주고 승인받으면 `hide_comment`를 부른다.
- "성과 알려줘": 최근 게시물의 `get_post_insights`를 표로 정리하고, 잘 된 게시물의 공통점을 한두 줄로 적는다.
