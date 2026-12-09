# 폰트 라이선스 기록 (세이프비즈)

> 아래 판정은 참고용이며 법률 자문이 아닙니다.

## 나눔스퀘어 네오 (NanumSquare Neo) — 디스플레이

| 항목 | 내용 |
|---|---|
| 제작 | NAVER Corp. (디자인: Sandoll Inc.), © 2022 |
| 라이선스 | 네이버 나눔글꼴 라이선스 (SIL OFL 아님) |
| 공식 페이지 | https://hangeul.naver.com/font |
| 라이선스 원문 | https://help.naver.com/support/contents/contents.nhn?serviceNo=1074&categoryNo=3497 |
| 받은 파일 | https://hangeul.pstatic.net/hangeul_static/webfont/NanumSquareNeo/ (네이버 공식 웹폰트 CDN), woff2 6종 (Light, Regular, Bold, ExtraBold, Heavy, Variable) |
| 받은 날짜 | 2026-12-09 |
| 앱에 넣은 파일 | `public/fonts/nanumsquareneo/` 에 Bold(700), ExtraBold(800) |
| 검증 (fontTools) | 패밀리명 `NanumSquare Neo`, 한글 11,172자 전체 지원, Variable은 wght 100–900, `tnum`(고정폭 숫자) 기능 없음 |

| 용도 | 판정 |
|---|---|
| 인쇄 | O |
| 웹 임베딩 | O |
| 앱 임베딩 | O |
| 영상 | O |
| 포장/제품 | O |
| BI/CI (로고) | O |
| 수정 | O (폰트 파일 자체의 유료 판매만 금지) |

라이선스 본문(눈누 font_page/1053에 인용된 내용)의 요지:
- 지적 재산권은 네이버와 네이버문화재단에 있다.
- 개인과 기업을 포함한 모든 사용자에게 무료이며, 자유롭게 수정·재배포할 수 있다.
- 글꼴 자체를 유료로 판매하는 것은 금지된다.
- 라이선스 전문을 포함하기 어려우면 출처 표기를 권장한다. 예: "이 페이지에는 네이버에서 제공한 나눔글꼴이 적용되어 있습니다."
- 나눔글꼴을 쓴 인쇄물과 광고물 이미지는 네이버가 프로모션에 쓸 수 있고, 사용자는 제외를 요청할 수 있다.

**확인 필요:** help.naver.com과 hangeul.naver.com은 이 환경에서 열리지 않았습니다. 그래서 공식 원문은 직접 읽지 못했고, 위 내용은 눈누에 인용된 본문을 기준으로 했습니다. 폰트 파일의 name 테이블에도 라이선스 항목이 없습니다. 배포 전에 위의 원문 URL을 브라우저로 열어 한 번 확인해 주세요. 공식 원문을 `fonts/nanumsquareneo/LICENSE.txt`로 저장해 두는 것을 권장합니다.

## Pretendard — 본문 (1단계 기본 폰트)
- SIL OFL 1.1, https://github.com/orioncactus/pretendard
- jsDelivr dynamic subset CSS(v1.3.9)로 불러온다. 파일은 따로 받지 않았다.
