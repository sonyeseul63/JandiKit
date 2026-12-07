# 05. 데이터 계약서

```ts
export type RenderMode = 'points' | 'wireframe' | 'ocean' | 'carpet' | 'image';
export interface ContributionDay {
  date: string; // YYYY-MM-DD, 날짜 자체로 처리 (시간대 변환 금지)
  count: number; // 0 이상의 정수
  weekday: number; // Sunday=0 ... Saturday=6
}
export interface ContributionCalendar {
  schemaVersion: 1;
  source: 'mock' | 'github';
  username?: string;
  from: string;
  to: string;
  weeks: Array<Array<ContributionDay | null>>; // 각 week는 7칸
}
export interface RenderOptions {
  mode: RenderMode;
  heightScale: number; // 초기 기본값 3, 허용 범위 0~10
  smoothing: number; // 0~1. 0 = 원본 격자, >0 = 표시 전용 완화 + 4배 보간 (M4)
  imageFit: 'stretch' | 'contain' | 'cover'; // Image 모드, 기본 'stretch' (M4에서 추가)
  color: string;
  background: string | 'transparent';
}
```

### JandiKit E1 추가 (2026-12-02)
```ts
export interface LayoutOptions {
  weekSpacing: number; // 0.25~2, 기본 1 (X: 주 간격)
  daySpacing: number;  // 0.5~2, 기본 1 (Z: 요일 간격)
}
```
레이아웃은 `RenderOptions`와 따로 둔다(`Viewer.setLayout` / `ContributionScene.setLayout`). 날짜 수·순서·높이·UV·결측 정책을 바꾸지 않는다. 설정 저장 형식은 `jandikit:studio:v2`이며 자세한 내용은 [docs/product/expansion-plan.md](product/expansion-plan.md)의 E1 결과에 있다.

## 매핑 규칙
GitHub API가 제공한 weeks 순서 및 weekday 기준으로 7칸 생성. 배열 길이는 고정 52가 아니라 실제 반환값을 사용. 결측은 null. 유효한 0은 count=0. 중복 날짜/요일, 음수, 비정수, NaN, 잘못된 날짜는 오류 처리. 빈 데이터는 별도 안내. 날짜는 UTC 기준 달력 연산 또는 YYYY-MM-DD로 직접 검증하여 로컬 시간대 변환 오류 방지.

### 검증 규칙 (M2 구현)
- 그리드는 첫 관측일로부터 구한 0주차 일요일(anchor)에 고정된다. 모든 관측일은 정확히 `anchor + week*7 + weekday` 위치에 있어야 한다. 이 규칙 하나로 주 순서 뒤바뀜, 중복 날짜, 주 사이 공백, 잘못된 요일 칸을 모두 거부한다.
- `weekday`는 칸 번호와 같아야 하고, 날짜의 실제 UTC 요일과도 같아야 한다.
- 관측일은 `from..to` 범위 안에 있어야 한다. `from`, `to`는 유효한 YYYY-MM-DD이고 `from <= to`.
- 결측(null)은 부분 주뿐 아니라 중간에도 허용하며, 통계에는 "Days without data"로 따로 집계한다.
- 오류는 `CalendarValidationError`이며 `code`가 `empty`(주가 없거나 관측일이 없음: 안내 표시) 또는 `invalid`(계약 위반: 오류 표시, 아무것도 그리지 않음)이다.

### 소스 정규화
`normalizeWeeks(rawWeeks, meta)`는 7개 미만의 날을 가진 소스 주(GitHub의 첫/마지막 부분 주)를 요일 기준으로 7칸에 배치하고 빈 칸은 null로 둔다. 주 개수와 순서는 입력을 그대로 따른다. 소스가 준 weekday가 날짜와 다르거나, 한 주에 같은 요일이 두 번 나오면 거부한다. 샘플 데이터도 같은 경로(`groupIntoWeeks` → `normalizeWeeks`)를 거친다. M5의 GraphQL provider는 응답을 `RawContributionDay[][]`로 바꾼 뒤 이 함수를 호출한다.

## GraphQL 초안
```graphql
query Contributions($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays { date weekday contributionCount }
        }
      }
    }
  }
}
```
요청 기간은 초기 1년 이내로 제한. 실제 API 스키마, 인증 및 private contribution 표시 조건은 M5에서 공식 문서 및 실호출로 검증한다. `user=null`, HTTP 오류, GraphQL errors, rate limit을 처리하며 데이터 실패를 0건으로 위장하지 않는다. private contribution은 API 권한/공개 설정이 허용하는 범위만 표시하고 전체 활동과 같다고 주장하지 않는다.

### M5 실호출 검증 (2026-12-02)
- `gh api graphql`로 위 쿼리를 실제 호출했다(계정 sonyeseul63, 2025-12-03..2026-12-02). 응답 구조가 초안과 일치했다. 53주이고 첫 주와 마지막 주는 4일씩인 부분 주였다. `weekday`는 Sunday=0이었고, `totalContributions`(357)가 날짜별 합계와 같았다.
- 존재하지 않는 사용자는 `data.user = null`과 함께 `errors[0].type = "NOT_FOUND"`를 돌려준다. 잘못된 토큰은 HTTP 401이다. 둘 다 실제 응답으로 확인했다.
- 요청 범위는 최대 365일(`from`..`to` 양 끝 포함)이다. 기본값은 오늘(UTC)까지의 365일이다.
- 오류 코드(`GitHubApiError.code`): `input`, `auth`(401·토큰 없음), `forbidden`(기타 403), `rate-limit`(403+remaining 0, 429, secondary limit, `RATE_LIMITED`; `resetAt` 포함), `not-found`, `graphql`, `http`, `network`, `invalid-response`. 날짜와 횟수 문제는 `CalendarValidationError`다. 어떤 실패도 0건으로 바꾸지 않으며, 실패하면 파일을 쓰지 않는다.
- 공개 JSON 필드는 `schemaVersion, source, username, from, to, generatedAt, weeks`만 허용한다. 브라우저 파서는 그 밖의 키를 거부한다. `generatedAt`(수집 시각)은 M5에서 선택 필드로 추가했다.
- private contribution: 토큰 소유자가 조회하면 공개 프로필보다 많은 횟수가 포함될 수 있다는 점은 아직 확인하지 못했다. 그래서 실제 데이터 파일(`public/data/*.json`)은 `.gitignore`에 넣었고, 공개 여부는 M8에서 결정한다. UI에는 "Private contributions appear only if GitHub shows them for this account"라고 안내한다.

## 보안
토큰은 Actions secret 또는 로컬 환경변수에 저장. GitHub Pages 정적 번들에 넣지 않는다. JSON 내보내기에는 token, 개인 레포 이름 등의 불필요한 정보 제외. 사용자 이미지의 object URL은 로딩 후 적절한 시점에 revoke. 원본 이미지/데이터를 자동 공개하지 않는다.
