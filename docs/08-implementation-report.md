# 08. 구현 완료 보고서 (M1–M7)

- 작성일: 2026-12-02
- 기준: 작업 트리의 실제 소스코드(`src/`, `scripts/`, `tests/`)와 이 날짜에 실행한 검사 결과. 설계 문서(01–07)는 비교 대상으로만 사용했다.
- 기준 커밋: **없음**. 저장소에 커밋이 하나도 없으며 모든 파일이 untracked 상태다(→ 6장 D1).
- 환경: macOS, Node 24.22.3, three 0.187.0, Vue 3.5.46, Vite 8.4.0, TypeScript 6.0.3, Vitest 5.1.2, tsx 4.23.15. 브라우저 검증은 Claude 데스크톱 앱의 내장 브라우저(Chromium 계열, GPU: Apple M5 / ANGLE Metal)에서 했다.

---

## 1. 마일스톤별 실제 구현 현황

| 단계 | 상태 | 실제 코드 근거 | 비고 |
|---|---|---|---|
| M1 초기화·샘플·기본 3모드·카메라·높이 | 완료 | `core/{types,date,random,heightmap}.ts`, `geometry/grid.ts`, `renderers/{points,wireframe}.ts`, `viewer/Viewer.ts` | M1의 단색 Surface는 M3에서 Ocean으로 대체되어 지금 코드에는 없다 |
| M2 달력·결측·Geometry 계약·생명주기 | 완료 | `core/calendar.ts`(anchor 위치 규칙, `normalizeWeeks`, `groupIntoWeeks`), `viewer/ContributionScene.ts`(WebGL 없는 생명주기 계층), `providers/mock.ts`(53/52/54/단일 주/빈 데이터 프리셋) | 생명주기는 Node 단위 테스트로 검증 |
| M3 Ocean·Carpet·Image | 완료 | `renderers/{ocean,carpet,image,patterns,textureUtils}.ts`, `viewer/{imageLoader,latest}.ts` | Ocean은 셀당 1텍셀 색 텍스처(GLSL 없음), Carpet은 코드로 생성한 패턴 |
| M4 보간·UV 정책·이미지 검증 | 완료 | `core/smoothing.ts`(3×3 필터 + Catmull-Rom), `geometry/dense.ts`(4배 메시), `renderers/imageFit.ts`(stretch/contain/cover), `viewer/imageLoader.ts`(10 MiB, 4096 px, 32 px 테두리) | 표면 계열(Ocean/Carpet/Image)에만 보간 적용 |
| M5 GraphQL provider·수집 스크립트 | 완료 | `providers/github.ts`(오류 분류 9종), `providers/collect.ts`(I/O 주입), `providers/published.ts`(브라우저용 엄격한 파서), `scripts/fetch-contributions.ts` | 브라우저 번들은 GitHub API를 호출하지 않는다. Actions workflow 파일은 없다(M8) |
| M6 Studio·날짜 조회·모바일 | 완료 | `components/{StudioPanel,DayTooltip,ContributionViewer}.vue`, `Viewer.inspectAt/setCameraPreset/setAutoRotate`, `geometry/grid.nearestObservedCell`, `studio/settings.ts` | 터치는 에뮬레이션과 합성 PointerEvent로만 검증 |
| M7 PNG 내보내기·README 예시 | 완료 | `Viewer.exportPng`, `exporter/png.ts`, `examples/profile-readme.md`, `docs/images/wavesll-sample-*.png`, README 사용법 절 | 캡처 방식은 설계 문서와 다르다(2장) |
| M8 Actions 스케줄·Pages 배포 | 미착수 | — | 실제 데이터 공개 여부를 먼저 결정해야 함 |
| M9 패키지 분리·공개 준비 | 미착수 | — | LICENSE 파일 없음 |

### 요구사항(02 문서) 충족 현황

| ID | 상태 | 코드 기준 판단 |
|---|---|---|
| F01 샘플 재현 | 충족 | mulberry32(`core/random.ts`), 고정 날짜 범위 |
| F02 높이 변환 | 충족 | `heightFor`: count 0 → 0, 비감소, NaN 없음, 범위 밖 scale은 RangeError |
| F03 Points | 충족 | 관측일당 1점(`layout.pointCells`), 결측 제외 |
| F04 Wireframe | 충족 | 대각선 없는 사각 격자 `LineSegments`, 결측으로는 선을 긋지 않음 |
| F05 Surface/Ocean | 충족 | 기여 수준 색 램프 + 광택 재질, 높이맵 공유 |
| F06 Carpet | 충족 | 라이선스가 필요 없는 생성 패턴 |
| F07 Custom Image | 충족 | 형식·크기·디코딩 오류 안내, 굴곡을 따라 표시 |
| F08 카메라 | 충족 | 360° 수평 회전, zoom 범위 제한, 초기 시점 복원, 프리셋 4종 |
| F09 높이 제어 | 충족 | 0이면 평면, 제자리 갱신, 원본 counts 불변 |
| F10 보간 | 충족 | smoothing 0이면 원본, 안내 문구, 원본 값은 조회로 확인 |
| F11 GitHub 데이터 | 충족(CLI) | 오류·rate limit 안내는 수집 스크립트 출력에 나온다. 브라우저는 결과 JSON만 읽는다 |
| F12 Studio | 충족 | 모드, 높이, 보간, 색, 배경, 카메라, 내보내기 |
| F13 날짜 조회 | 충족 | 언제나 실제 관측일만 반환. 보간 표면에서는 "Real value" 표시 |
| F14 PNG | 충족 | 4종 크기, 투명 옵션, 크기·내용 검증 |
| F15 자동 갱신 | 미구현 | M8 |
| F16 라이브러리 | 미구현 | M9 |

비기능 요구사항 중 **30fps 성능 목표는 측정하지 않았다**(4장 U1).

---

## 2. 기존 설계 문서와 실제 코드의 차이

01–07 문서는 단계마다 "구현 결정 기록"을 뒤에 덧붙이는 방식으로 갱신했다. 그래서 **원래 본문 문장이 고쳐지지 않은 채 남아 있는 곳**이 있다. 아래 표는 본문과 코드가 실제로 다른 곳이다.

| # | 문서·위치 | 문서 내용 | 실제 코드 | 판단 |
|---|---|---|---|---|
| 1 | README.md 상단 | "Status: design / pre-implementation… not yet shipped" | M1–M7이 동작한다 | 문서가 낡음 |
| 2 | 03 §인터페이스 `interface Viewer` | setData, setOptions, setMode, resetCamera, dispose 5개 | 21개 공개 멤버: 위 5개와 `inspectAt`, `clearInspect`, `inspectedDay`, `setCameraPreset`, `cameraPreset`, `setAutoRotate`, `getOptions`, `loadImage`, `clearImage`, `hasImage`, `exportPng`, `getViewportSize`, `getDebugInfo`, `renderNow`, `isDisposed`. `setOptions`는 `Partial<RenderOptions>`를 받음 | 문서 갱신 필요 |
| 3 | 03 §생명주기 51행 | "viewer가 공유 Geometry를 소유" | `ContributionScene`이 소유하고 Viewer는 WebGL, 카메라, 입력만 소유. M2 절에는 반영됐지만 본문은 그대로 | 본문 낡음 |
| 4 | 03 §의존성 34행 | "exporter는 viewer의 렌더링 결과를 캡처" | 캡처는 `Viewer.exportPng`가 한다. `exporter/png.ts`에는 크기·검증·파일 이름 같은 순수 함수만 있다 | 책임 위치가 다름 |
| 5 | 03 §의존성 | "Vue는 viewer facade만 호출" | UI가 facade 밖의 모듈도 import한다: `core`(상수·검증), `providers/*`, `renderers`(`AVAILABLE_MODES`), `viewer/imageLoader`(제한 상수), `exporter/png`, `studio/settings` | 부분 위반(상수·순수 함수 위주) |
| 6 | 03 §디렉터리 | `src/{core,geometry,providers,renderers,viewer,exporter,components}`, `public/textures/` | `src/studio/`, `scripts/`, `examples/`, `tests/fixtures/`, `tsconfig.scripts.json`이 추가됨. `public/textures/`는 없다(텍스처를 코드로 생성). `public/data/`(gitignore 대상)가 생김 | 문서 갱신 필요 |
| 7 | 04 §PNG | "별도 render target 또는 전용 export renderer" | 화면 canvas를 한 task 안에서 잠깐 리사이즈하고 toBlob한 뒤 복구. render target은 linear 색공간 출력과 8bit 밴딩 문제 때문에 쓰지 않았다 | 의도된 변경(M7 기록에 근거) |
| 8 | 04 §보간 45행 | "bilinear interpolation… 필요 시 bicubic" | 3×3 가중 필터 후 bicubic Catmull-Rom. 결과를 사각형 꼭짓점 범위로 제한 | 의도된 변경, 본문 미수정 |
| 9 | 04 §좌표 13행 | "로그 정규화는 후속 옵션" | 선형만 구현 | 미구현(후속) |
| 10 | 04 §Renderer 계약 표 | Wireframe "Mesh wireframe 또는 LineSegments" | `LineSegments` 사각 격자로 확정 | 문서보다 구체화됨 |
| 11 | 04 §Renderer 계약 표 | Ocean "M1은 단색" | 단색 Surface 모드는 더 이상 없음(M3에서 대체) | 이력으로만 의미 있음 |
| 12 | 02 F05 | "M1 기본 면" | 위와 같음 | 이력으로만 의미 있음 |
| 13 | 05 데이터 계약 | `RenderOptions` 5필드, `ContributionCalendar`에 생성 시각 없음 | `imageFit`(M4), `generatedAt?`(M5)가 추가됨. `color`/`background`는 `#rrggbb` 또는 `'transparent'`만 허용(`core/color.ts`) | 05 본문은 반영됐고, 색 형식 제약은 문서에 없음 |
| 14 | 05 §보안 | "토큰은 Actions secret 또는 로컬 환경변수" | 그대로 구현. 추가로 로그 redaction, 공개 JSON 필드 화이트리스트, 브라우저 파서가 알 수 없는 키를 거부 | 문서보다 강화됨 |
| 15 | 06 §실행 및 검증 | Playwright E2E, CI(`npm ci → typecheck → test → build`) | 둘 다 없음. 브라우저 검증은 개발 서버에서 수동 스크립트로 수행 | 미구현(6장 D3) |
| 16 | 06 T07/T08/T11/T12 | "브라우저" 테스트 | 자동 테스트 없음. Node 단위 테스트(생명주기, 순수 함수)와 수동 브라우저 확인의 조합 | 부분 충족 |
| 17 | 01 §결정 상태 | "MIT 예정" | LICENSE 파일 없음 | 미착수(M9) |
| 18 | 07 §초기 의사결정 | "단일 앱으로 시작하고 안정화 후 엔진 패키지 분리" | 단일 앱. 다만 core·geometry·renderers·viewer는 Vue에 의존하지 않아 분리 가능한 구조 | 일치 |

---

## 3. 구현된 모듈 및 책임

전체 규모: 소스(`src/`, `scripts/`) 4,055행, 테스트 1,709행(fixture 포함). 행 수는 2026-12-02의 `wc -l` 기준이다.

### 3.1 계층과 의존 방향 (실제 import 기준)

```mermaid
flowchart TD
  subgraph Node["Node 전용"]
    S[scripts/fetch-contributions.ts]
  end
  subgraph Pure["순수 TS (three·Vue·DOM 없음)"]
    C[core]
    P[providers]
    E[exporter/png]
    ST[studio/settings]
  end
  G[geometry] --> C
  R[renderers] --> G
  R --> C
  V[viewer] --> R
  V --> G
  V --> C
  V --> E
  P --> C
  ST --> C
  S --> P
  UI[App.vue + components] --> V
  UI --> P
  UI --> C
  UI --> E
  UI --> ST
  UI --> R
```

확인한 사항:
- `src/core`는 three도 Vue도 import하지 않는다.
- `providers`, `exporter`, `studio`는 three를 import하지 않는다.
- 순환 import는 없다.
- 타입 우회(`as unknown as`)는 `providers/published.ts`의 1곳뿐이다(구조 검증 뒤의 캐스트).
- `any`와 `@ts-` 지시문은 없다.

### 3.2 모듈별 책임

| 모듈 | 행 | 책임 | 주요 공개 API |
|---|---|---|---|
| `core/types.ts` | 57 | 데이터·옵션 계약, 상수 | `ContributionCalendar`, `RenderOptions`, `RENDER_MODES`, `IMAGE_FITS`, `DEFAULT_RENDER_OPTIONS` |
| `core/date.ts` | 31 | 시간대와 무관한 YYYY-MM-DD 연산 | `parseDate`, `addDays`, `weekdayOf` |
| `core/calendar.ts` | 176 | 달력 검증(anchor 위치 규칙), 부분 주 정규화, 통계 | `validateCalendar`, `normalizeWeeks`, `groupIntoWeeks`, `calendarStats`, `CalendarValidationError(code: empty·invalid)` |
| `core/heightmap.ts` | 96 | 원본 counts 보존 격자, 높이 함수, 실제 셀 조회 | `buildHeightmap`, `computeHeights`, `heightFor`, `observedCell` |
| `core/smoothing.ts` | 100 | 표시 전용 필터, bicubic 샘플링 | `smoothHeights`, `sampleBicubic`, `INTERPOLATION_FACTOR=4` |
| `core/color.ts`, `core/random.ts` | 14 / 14 | 색 형식 검증 / 결정적 PRNG | `assertColor`, `createRandom` |
| `geometry/grid.ts` | 125 | 원본 격자 배열(정점, UV, 삼각형, 선, 점), 최근접 실제 셀 | `buildGridLayout`, `nearestObservedCell` |
| `geometry/dense.ts` | 89 | 4배 보간 메시 배열 | `buildDenseLayout`, `writeDenseHeights` |
| `geometry/contributionGeometry.ts` | 143 | three BufferGeometry 3종(surface, edges, points) 생성과 제자리 갱신 | `setHeights`, `setSmoothing → 교체 여부` |
| `renderers/*` | 448 | 모드별 Object3D와 재질·텍스처(자체 소유분만 dispose) | `RendererFactory(ctx) → ModeRenderer{object, update, dispose}`, `RENDERERS` |
| `renderers/patterns.ts` | 167 | Ocean 색 램프, Carpet·자리표시 픽셀 생성(순수) | `createOceanLevelPixels`, `createCarpetPixels`, `texelCentreTransform` |
| `renderers/imageFit.ts` | 53 | stretch·contain·cover UV 변환(순수) | `imageUvTransform` |
| `viewer/ContributionScene.ts` | 242 | 데이터·Geometry·활성 렌더러·사용자 이미지의 소유와 교체. 검증한 뒤에만 상태 변경. WebGL 없음 | `setData`, `setOptions`, `setImage`, `cellPosition`, `getBounds`, `dispose` |
| `viewer/Viewer.ts` | 578 | WebGLRenderer, 카메라·OrbitControls, 조명, 렌더 루프, resize, 포인터 조회, 마커, 카메라 프리셋, PNG 캡처, 이미지 로딩 연결 | 2장 #2의 공개 멤버 21개 |
| `viewer/imageLoader.ts` | 98 | 파일 검증(형식, 크기, 차원), 디코딩, 32 px 테두리 canvas | `loadImageFile`, `validateImageFile`, `validateImageDimensions` |
| `viewer/latest.ts` | 26 | 비동기 결과의 최신 요청 우선 처리 | `LatestOnly` |
| `providers/mock.ts` | 87 | 샘플 달력과 프리셋 | `createSampleCalendar`, `loadSamplePreset` |
| `providers/github.ts` | 224 | GraphQL 요청, 범위·입력 검증, 오류 9종 분류, 응답 변환 | `fetchGitHubCalendar`, `parseContributionsResponse`, `GitHubApiError` |
| `providers/collect.ts` | 88 | 수집 로직(I/O 주입), 공개 JSON 직렬화, redaction | `collect`, `toPublishedJson`, `redact` |
| `providers/published.ts` | 74 | 공개 JSON 엄격 파싱, 미발행(404·HTML fallback)과 오류 구분 | `loadPublishedCalendar`, `parseCalendarJson` |
| `exporter/png.ts` | 104 | 크기 프리셋, PNG 헤더 판독, 빈 이미지 판정, 파일 이름 | `resolveExportSize`, `readPngSize`, `isBlankImage` |
| `studio/settings.ts` | 78 | 설정 저장(localStorage), 필드별 검증, 저장소 장애 허용 | `loadSettings`, `saveSettings`, `sanitizeSettings` |
| `scripts/fetch-contributions.ts` | 66 | Node 인자·환경변수·파일 I/O 연결 | `npm run fetch:data` |
| `App.vue` | 225 | 데이터 소스 결정, 설정 저장, 이미지·내보내기 상태, 화면 조립 | — |
| `components/StudioPanel.vue` | 690 | 설정 UI(스크립트 104행, 템플릿 175행, 스타일 약 410행) | `v-model:options`, `v-model:autoRotate`, 이벤트 6종 |
| `components/ContributionViewer.vue` | 99 | Viewer 생성·폐기, props → Viewer 반영 | expose: `resetCamera`, `setCameraPreset`, `loadImage`, `exportPng` 등 |
| `components/DayTooltip.vue` | 71 | 실제 날짜 카드, 화면 경계 처리 | — |

### 3.3 리소스 소유권 (코드 기준)

| 리소스 | 소유자 | 폐기 시점 |
|---|---|---|
| WebGLRenderer, WebGL context, canvas, 카메라, OrbitControls, 조명, ResizeObserver, rAF, 포인터 리스너, 조회 마커 | `Viewer` | `Viewer.dispose()` (멱등, `forceContextLoss` 포함) |
| 공유 Geometry(surface, edges, points) | `ContributionScene` → `ContributionGeometry` | 새 데이터 검증 성공 후, smoothing 0 ↔ >0 전환 시(surface만), `dispose()` |
| 사용자 이미지 Texture | `ContributionScene` | 교체, Remove, `dispose()` |
| 모드별 Material, Ocean 색 텍스처, Carpet 패턴, Image 자리표시 | 활성 `ModeRenderer` | 모드 전환, 데이터 교체, surface 교체, `dispose()` |

예외가 하나 있다. Image 렌더러는 Scene이 소유한 사용자 이미지 텍스처의 `repeat/offset`을 바꾼다(6장 D7).

---

## 4. 테스트 결과 및 미해결 문제

### 4.1 자동 검사 (2026-12-02 실행)

| 검사 | 결과 |
|---|---|
| `npm run typecheck` (vue-tsc, app·node·scripts 세 설정) | 통과(exit 0) |
| `npm run test` (Vitest, Node 환경) | **140 / 140 통과**, 12개 파일 |
| `npm run build` | 성공. JS 678.83 kB(gzip 181.79 kB), CSS 7.18 kB. 500 kB 초과 chunk 경고 |
| 빌드 결과물 검사 | `api.github.com`, `GITHUB_TOKEN`, `__wavesll` 문자열 0건 |

| 테스트 파일 | 통과/전체 | 다루는 범위 |
|---|---|---|
| `calendar.test.ts` | 13/13 | 검증 규칙, `normalizeWeeks`, `groupIntoWeeks` |
| `export.test.ts` | 8/8 | T12: PNG 헤더, 빈 캡처 판정, 크기 프리셋·상한, 파일 이름 |
| `geometry.test.ts` | 13/13 | T03–T05: 격자 계약(모든 프리셋), winding, UV, 중간 결측 |
| `github.test.ts` | 22/22 | T10: 오류 9종, 토큰 비노출, 공개 JSON, 브라우저 로더, 수집 로직 |
| `heightmap.test.ts` | 9/9 | T02, 주 시작일, 셀 조회, 결측과 0의 구분 |
| `image.test.ts` | 8/8 | T13 제한, T06 방향·fit 수식 |
| `latest.test.ts` | 4/4 | 이미지 로드 경쟁 상태, 허용 형식 |
| `patterns.test.ts` | 10/10 | Ocean 램프·텍셀 정렬, Carpet 결정성·테두리·모티프 |
| `sample.test.ts` | 11/11 | T01, T03, T04(53/52/54/단일 주/빈 데이터) |
| `scene.test.ts` | 16/16 | 생명주기: 모드·데이터 교체, 거부 시 상태 유지, 이미지 소유, smoothing 교체 |
| `smoothing.test.ts` | 16/16 | T09, bicubic 범위, 4배 메시 계약 |
| `studio.test.ts` | 10/10 | F13 최근접 셀·마커 높이, 색 검증, 설정 저장 |

### 4.2 브라우저 검증 (수동, 재현 스크립트는 자동화되지 않음)

M1–M7 동안 개발 서버에서 JavaScript로 확인한 항목이다. 지금 CI나 테스트 파일에는 들어 있지 않다.

- **모드 전환:** 반복 전환해도 GPU geometry 3개, texture 1–2개로 유지(T07, T11).
- **입력:** 높이 0/10, 회전, 줌, 리셋(T08).
- **이미지 방향:** 사분면 색 이미지를 그린 뒤 GPU 픽셀 판독. stretch/contain/cover × smoothing on/off 모두 정상(T06).
- **이미지 거부:** 11 MiB, 4200 px, 빈 파일, GIF, 깨진 PNG 거부(T13).
- **PNG 내보내기:** 4종 크기의 시그니처·디코딩 크기·내용, 투명 모서리 alpha 0, 내보낸 뒤 화면 상태 유지(T12).
- **날짜 조회:** 5개 모드와 smoothing에서 지정한 셀과 정확히 일치. 375×812 모바일 에뮬레이션에서 합성 터치 탭 동작.
- **실제 API:** `gh api graphql`로 응답 구조 확인. 잘못된 토큰 → 401, 없는 사용자 → NOT_FOUND.

### 4.3 미해결 문제

| # | 문제 | 영향 | 근거 |
|---|---|---|---|
| U1 | 30fps 성능 목표 미측정 | 저사양·모바일 성능을 알 수 없음 | 측정 코드와 기록 없음 |
| U2 | 실제 모바일 기기, Safari, Firefox 미검증 | 터치·toBlob 동작 차이 가능 | 검증은 Chromium 계열 내장 브라우저에서만 |
| U3 | `exportPng`가 "toBlob은 호출 시점에 비트맵을 복사한다"는 명세 동작에 의존 | 구현이 다른 브라우저에서 빈 이미지나 잘못된 이미지가 나올 수 있음(빈 캡처 검사가 일부 방어) | `Viewer.exportPng` |
| U4 | 뾰족한 봉우리 꼭짓점을 정확히 겨누면 ray가 빗나감 | 꼭짓점 한 점에서만 조회 실패 | M6 브라우저 확인 |
| U5 | WebGL context 손실 경로를 실제로 재현하지 않음 | 오류 화면이 뜨는지 미확인 | `handleContextLost`는 있으나 시험 안 함 |
| U6 | private contribution 포함 범위 미확인 | 실제 데이터를 공개하면 비공개 활동 횟수가 드러날 수 있음 | `public/data/*.json`을 gitignore로 보류 |
| U7 | 4096 px 이미지에 32 px 테두리를 붙이면 4160 px | 최대 텍스처가 4096인 GPU에서 three.js가 자동 축소(화질 저하, 경고) | `IMAGE_PAD_PX=32` |
| U8 | EXIF 회전 이미지 미검증 | 휴대폰 사진이 돌아가 보일 가능성 | 브라우저 기본 처리에 의존 |
| U9 | StudioPanel의 `lastBackground`가 Reset settings 뒤에 갱신되지 않음 | 사용자 배경색 → Transparent → Reset → Transparent 해제 순서로 조작하면 초기화 전 배경색으로 돌아감 | `StudioPanel.vue` `lastBackground` ref |
| U10 | Viewer와 Vue 컴포넌트에 자동 테스트 없음 | WebGL·입력·내보내기 회귀를 자동으로 잡지 못함 | 4.2가 수동 |

---

## 5. 렌더링 엔진의 확장 가능성

### 5.1 새 스타일(모드) 추가 경로 — 현재 코드 기준

1. `src/renderers/<name>.ts`에 `RendererFactory`를 구현한다. `ctx.geometry.surface`, `edges`, `points` 중 하나를 참조하고, 자신이 만든 재질·텍스처만 `dispose`한다.
2. `renderers/index.ts`의 `RENDERERS`에 등록한다.
3. `core/types.ts`의 `RenderMode` 유니온과 `RENDER_MODES` 배열에 추가한다.
4. `StudioPanel.vue`의 `MODE_LABELS`에 라벨을 추가한다.

추가 작업 없이 자동으로 동작하는 것:
- 높이 슬라이더(Geometry 제자리 갱신)
- smoothing(표면을 쓰는 렌더러면 `usesSurface` 판정으로 재생성)
- 날짜 조회(Mesh·Line은 `nearestObservedCell`)
- PNG 내보내기, 설정 저장 검증(`RENDER_MODES` 기반), 모드 전환 시 리소스 정리

### 5.2 확장에 유리한 구조

- **분리된 계층:** 데이터 → 높이맵 → 배열 레이아웃 → three Geometry → 렌더러가 단방향이다. 순수 계층(core, geometry 배열, patterns, imageFit)은 Node에서 테스트할 수 있다.
- **공유 Geometry:** 렌더러는 Geometry를 공유하고 외형만 책임진다. 새 스타일이 높이·결측·보간 규칙을 다시 구현할 필요가 없다.
- **WebGL 없는 생명주기:** `ContributionScene`이 WebGL 없이 생명주기를 담당하므로, 새 렌더러의 리소스 정리를 `scene.test.ts` 방식으로 바로 검증할 수 있다.
- **패키지 분리 준비:** core·geometry·renderers·viewer는 Vue에 의존하지 않는다(M9).
- **데이터 소스 확장:** 새 소스는 `RawContributionDay[][]`를 만든 뒤 `normalizeWeeks`를 쓰면 된다(GitLab 등).

### 5.3 현재 구조의 한계

| 한계 | 위치 | 영향 |
|---|---|---|
| 모드 메타데이터가 4곳에 흩어짐(`RenderMode`, `RENDER_MODES`, `RENDERERS`, `MODE_LABELS`) | core, renderers, StudioPanel | 하나를 빠뜨려도 타입 검사가 모두 잡지는 못한다(`RENDERERS`가 `Partial`) |
| `ModeRenderer`에 프레임 단위 hook(`tick(dt)`)이 없음 | `renderers/types.ts` | 물결 애니메이션 같은 시간 기반 효과를 넣으려면 계약 확장이 필요 |
| `RenderOptions`가 평면 구조이고 모드 전용 필드가 섞여 있음(`imageFit`, `color`는 일부 모드만 사용) | `core/types.ts` | 모드가 늘수록 전역 옵션이 비대해짐 |
| Points 조회가 `geometry.points`의 인덱스 순서에 의존 | `Viewer.inspectAt` | 다른 점 Geometry를 쓰는 렌더러는 조회가 맞지 않을 수 있다 |
| `usesSurface`가 Geometry 동일성으로 판정 | `ContributionScene.usesSurface` | 렌더러가 Geometry를 복제하거나 감싸면 smoothing 전환 때 재생성이 누락될 수 있다 |
| 격자 간격 `DEFAULT_SPACING(1,1)` 고정, 외부 설정 API 없음 | `geometry/grid.ts`, `ContributionGeometry` | 종횡비를 바꾸는 스타일은 어려움 |
| 높이 함수가 선형 하나뿐 | `core/heightmap.ts` | 로그 정규화 같은 매핑을 추가하려면 옵션과 계약 확장이 필요 |
| Viewer가 브라우저 전용(document, createImageBitmap, ResizeObserver) | `viewer/Viewer.ts` | 서버(Actions)에서 PNG를 만들려면(F15) 헤드리스 브라우저 같은 별도 경로가 필요 |

---

## 6. 현재 기술 부채

우선순위: **높음** = M8 전에 처리 권장, **중간** = 기능 확장 전에 처리 권장, **낮음** = 기회가 될 때.

| # | 우선순위 | 부채 | 위치 | 제안 |
|---|---|---|---|---|
| D1 | 높음 | 커밋이 하나도 없음. lockfile도 커밋되지 않았다(AGENTS.md는 lockfile 커밋을 요구) | 저장소 전체 | 단계별 또는 한 번에 커밋. `.claude/` 포함 여부 결정 |
| D2 | 높음 | 실제 데이터 공개 정책 미정. 로컬 `npm run build`가 `public/data/contributions.json`을 `dist/`에 복사 | `.gitignore`, Vite `public/` | M8에서 공개 범위를 정하고 빌드 포함 방식을 명시 |
| D3 | 높음 | CI 없음, Playwright 없음. 브라우저 검증이 수동 | `.github/` 없음 | `npm ci → typecheck → test → build` CI. 4.2의 확인 스크립트를 E2E로 옮김 |
| D4 | 중간 | `Viewer.ts` 578행에 책임이 몰림(렌더 루프, 카메라 맞춤, 프리셋, 입력·조회, 마커, PNG 캡처, 이미지 로딩 연결) | `viewer/Viewer.ts` | 카메라 맞춤, 조회(입력), 캡처를 별도 클래스로 분리(동작 변경 없이) |
| D5 | 중간 | 렌더 루프가 매 프레임 항상 렌더한다(정지 상태도 포함) | `Viewer.loop` | 변경·감쇠·자동 회전이 있을 때만 렌더해 전력과 발열 절감 |
| D6 | 중간 | 모드 메타데이터 4중 정의(5.3) | core, renderers, StudioPanel | 모드 레지스트리 한 곳(id, 라벨, 팩토리, 표면 사용 여부)으로 통합 |
| D7 | 중간 | Image 렌더러가 Scene 소유 텍스처의 `repeat/offset`을 변경한다(소유권 규칙의 예외) | `renderers/image.ts` | 렌더러 소유 material의 UV 변환으로 옮기거나 Scene이 fit을 적용 |
| D8 | 중간 | 빌드 크기 679 kB(gzip 182 kB), 코드 분할 없음 | Vite 설정 | three 하위 경로 import나 동적 import 검토(M9와 함께) |
| D9 | 중간 | `exportPng`가 브라우저의 toBlob 동기 스냅샷 동작에 의존(U3) | `Viewer.exportPng` | 다른 브라우저에서 검증하고, 실패하면 render target과 sRGB 변환 경로 마련 |
| D10 | 낮음 | 문서 본문이 낡음(2장 #1–6, #8). 결정은 뒤에 덧붙이기만 했다 | README, 03, 04 | 본문을 현재 코드에 맞게 정리 |
| D11 | 낮음 | lint·format 도구 없음(ESLint, Prettier) | 저장소 | 도입 후 CI에 포함 |
| D12 | 낮음 | 할당이 반복됨: `smoothHeights`가 pass마다 배열 생성, smoothing 0↔>0 전환마다 dense layout 재생성, Ocean·Carpet 텍스처를 모드에 들어올 때마다 재생성 | core, geometry, renderers | 1년 데이터 규모에서는 문제없음. 데이터가 커질 때 캐시 |
| D13 | 낮음 | `StudioPanel.vue` 690행 중 약 60%가 스타일 | components | 공용 스타일이나 하위 컴포넌트로 분리 |
| D14 | 낮음 | UI는 영어, 문서는 한국어. i18n 구조 없음 | 전반 | 대상 사용자를 정한 뒤 결정 |
| D15 | 낮음 | 키보드로는 날짜 조회 불가(hover·탭만). 3D 영역의 접근성이 제한적 | Viewer, DayTooltip | 표 형태 대체 보기나 키보드 탐색 |
| D16 | 낮음 | LICENSE 파일 없음, 패키지명·상표 미확인 | 저장소 | M9 |
| D17 | 낮음 | npm `allowScripts` 정책 때문에 `esbuild`·`fsevents` install script가 실행되지 않음(현재는 동작) | npm 설정 | 환경이 바뀌면 tsx 동작을 다시 확인 |
| D18 | 낮음 | 미해결 버그 U9(배경색 복원) | `StudioPanel.vue` | Reset 시 `lastBackground` 동기화 |

---

## 7. 요약

- M1–M7의 기능 요구사항 F01–F14가 코드로 구현돼 있다. 자동 테스트 140개가 모두 통과한다.
- 순수 계층과 WebGL 계층의 분리, 리소스 소유권, 데이터 무결성(결측 ≠ 0, 보간 ≠ 실제 값, 토큰 비노출)이 코드와 테스트로 뒷받침된다.
- 가장 큰 공백은 세 가지다.
  - **기록:** 커밋이 없다.
  - **자동 검증:** CI와 브라우저 E2E가 없다.
  - **공개 정책:** 실제 데이터를 어디까지 공개할지 정하지 않았다.
- 셋 다 M8(자동 갱신·배포)과 직접 연결되므로 M8 착수 전에 정리하는 것이 좋다.
