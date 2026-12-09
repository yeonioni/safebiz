# 세이프비즈

매장별 월간 자료를 입력하고 경영 진단·액션플랜 추천 리포트를 발행하는 웹 앱입니다. 액션 목록과 추천 규칙은 전달받은 엑셀 v3를 바탕으로 합니다.

## 실행과 검증

Node.js 22 이상에서 `npm run dev`를 실행한 뒤 표시된 주소를 엽니다. 로컬에서 Supabase 환경변수를 설정하지 않으면 현재 브라우저에 자료가 저장됩니다. `npm test`는 엑셀의 검증 사례 4건과 경계 조건을 확인합니다.

- **월별 자료**에서 매장·월을 선택하고 매출·비용·고민을 편집합니다.
- **저장하고 리포트 생성**을 누르면 경영 지표, 신호 판정, 후보 선정 근거를 확인할 수 있습니다.
- **경영 리포트**에서 발행 당시 자료를 다시 조회하거나 브라우저의 인쇄 대화상자로 PDF를 저장합니다.
- **매칭 설정**에서 편집한 기준은 이후 발행에 적용되며, 변경 전후 값은 변경 이력에 기록됩니다.

로컬 시연 작업공간에는 2026년 9·10월의 네 매장 자료가 등록됩니다. 각각 엑셀의 검증 사례에 대응합니다. 새 Supabase 작업공간은 첫 매장 등록에서 시작합니다. D05는 요일 평균 자료를 사용합니다. G6는 공통 후보를 우선 적용하며, 여러 고민을 보정할 때는 코드 순서대로 확인하고 이미 충족된 고민의 후보를 가능한 한 보존합니다.

## 공유 Supabase와 Vercel

1. 공유 Supabase 프로젝트에 [`00136_safebiz_workspaces.sql`](../supabase-shared/supabase/migrations/00136_safebiz_workspaces.sql)을 적용합니다. 앱의 자료는 `app_id = 'safebiz'`와 Supabase Auth 사용자 ID별로 격리됩니다.
2. Supabase Auth의 이메일 가입을 활성화하고, 가입 확인에 사용할 앱 URL(`https://서비스-주소/?confirm=signup`)을 Redirect URLs에 추가합니다. 가입 확인 이메일에는 Supabase의 확인 링크(`{{ .ConfirmationURL }}`)를 사용합니다. 일반 사용자에게 인증 메일을 보내려면 운영용 SMTP를 설정합니다.
3. Vercel 프로젝트에 `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`를 등록합니다. 기존 공개 키는 `NEXT_PUBLIC_SUPABASE_ANON_KEY`로 설정할 수 있습니다. Vercel 기본 빌드는 `npm run build`를 실행해 `dist/`를 배포합니다.

카드·홈택스 자료는 사전 등록 방식으로 제공되며, 저장 이후의 진단·추천·리포트 발행은 앱에서 수행합니다. 엑셀 데이터의 버전을 다시 가져오려면 `openpyxl`이 설치된 Python으로 `scripts/import-workbook.py`를 실행합니다. 이미 생성된 작업공간의 해당 버전과 관리자가 편집한 규칙을 보존합니다.

## 시연과 운영 기능

- `/` 또는 `/#welcome`에서 서비스 소개와 공개 샘플 리포트를 볼 수 있고, `/#overview`에서 매장 작업공간으로 들어갑니다. 매출·비용·손익 화면은 매장과 기준 월에 맞춰 최근 6개월을 조회합니다.
- 리포트에서 고른 액션과 완료 단계는 내 액션에 저장됩니다. 액션 라이브러리의 변경은 이후 리포트에 반영됩니다.
- 문의·건의와 관리자 운영 화면을 켜려면 작업공간 마이그레이션 이후 [`00137_safebiz_operations.sql`](../supabase-shared/supabase/migrations/00137_safebiz_operations.sql)을 적용합니다. 운영 또는 검수 계정의 Supabase Auth `app_metadata.safebiz_role`에는 각각 `admin` 또는 `reviewer`를 지정합니다. `reviewer`는 검수 화면에만 접근할 수 있으며 일반 계정은 본인 문의만 볼 수 있습니다.
- 매월 5일 오전 6시(서울)에 전월 리포트를 생성하는 Vercel Cron이 설정돼 있습니다. 운영 환경에 서버 전용 `CRON_SECRET`과 `SUPABASE_SERVICE_ROLE_KEY`를 설정해야 합니다. 전월 자료에 매출이 있고 같은 매장·월 리포트가 아직 없을 때, 발행 설정에 따라 자동 발행하거나 관리자 검수 목록에 넣습니다.
- 랜딩페이지의 요금제 섹션(`/#welcome/plans`)에서 무료 테스트 기간과 준비 중인 유료 선택지를 비교할 수 있습니다.
