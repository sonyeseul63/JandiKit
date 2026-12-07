# 03. 아키텍처 설계서

## 구성
```mermaid
flowchart TD
  P[Data Provider] --> C[Core: calendar + heightmap]
  C --> G[Geometry Engine]
  G --> R[Renderers]
  R --> V[Viewer: scene + camera + controls]
  V --> E[PNG Exporter]
  UI[Vue Studio] --> V
  UI --> C
```

## 디렉터리
```text
src/
  core/          # 순수 TS: 타입, 달력 정렬, 높이, 보간
  geometry/      # Three.js BufferGeometry 및 UV
  providers/     # mock, GitHub/JSON adapter
  renderers/     # points, wireframe, ocean, carpet, image
  viewer/        # Scene, Camera, OrbitControls, lifecycle
  exporter/      # PNG 캡처, 후속 자동화
  components/    # Vue UI
  App.vue
tests/
public/textures/
```

## 의존성 및 인터페이스
- core는 Three.js 및 Vue 의존성 없음. geometry는 core 및 Three.js를 사용.
- provider는 core의 데이터 계약으로 변환. 렌더러는 네트워크 호출을 하지 않는다.
- viewer는 Geometry 및 renderer를 조립하고 camera와 WebGL lifecycle을 관리한다. Vue는 viewer facade만 호출하도록 한다.
- exporter는 viewer의 렌더링 결과를 캡처하며 계산 로직을 중복하지 않는다.

```ts
interface ContributionProvider {
  load(): Promise<ContributionCalendar>;
}
interface Viewer {
  setData(calendar: ContributionCalendar): void;
  setOptions(options: RenderOptions): void;
  setMode(mode: RenderMode): void;
  resetCamera(): void;
  dispose(): void;
}
```
타입의 구체적인 계약은 05 문서 참조. 실제 시그니처는 구현 단계에서 검증 후 문서와 동기화한다.

## 생명주기
- viewer가 공유 Geometry를 소유한다. 모드 변경 시 기존 객체를 scene에서 제거하고 해당 렌더러 소유 material/texture만 dispose한다.
- 높이/보간 변경 시 Geometry 갱신 또는 재생성 후 이전 리소스 dispose. 이미지 변경 시 이전 비동기 요청의 완료가 새 상태를 덮어쓰지 않도록 generation ID 등을 사용한다.
- unmount 시 animation frame, 이벤트, ResizeObserver, OrbitControls, textures, geometries, materials, renderer를 정리한다.

### M2 구현된 소유권 (2026-12-02)
| 객체 | 소유자 | 폐기 시점 |
|---|---|---|
| WebGLRenderer, canvas, WebGL context | `Viewer` | `Viewer.dispose()` (`dispose()` 후 `forceContextLoss()`) |
| Camera, OrbitControls, lights, ResizeObserver, animation frame | `Viewer` | `Viewer.dispose()` |
| 공유 Geometry (surface, edges, points) | `ContributionScene` | 새 데이터 검증 성공 후 교체할 때, 또는 `dispose()` |
| 모드별 Material/Texture (Ocean 색 텍스처, Carpet 패턴, Image 자리표시) | 활성 `ModeRenderer` | 모드 전환 시, 데이터 교체 시, `dispose()` |
| 사용자 이미지 Texture | `ContributionScene` | 새 이미지로 교체, Remove, `dispose()` (모드 전환·데이터 교체에는 유지) |

- `ContributionScene`(`src/viewer/ContributionScene.ts`)은 WebGL/DOM 없이 데이터, Geometry, 렌더러 교체를 담당하므로 Node 단위 테스트로 생명주기를 검증한다. `Viewer`는 여기에 WebGL, 카메라, 컨트롤, 렌더 루프만 더한다.
- 모든 입력(달력, 모드, 높이)은 상태를 바꾸기 전에 검증한다. 거부된 호출은 이전 화면을 그대로 둔다.
- `dispose()`는 여러 번 호출해도 안전하다. 이후의 `setData`/`setOptions`는 `DisposedError`를 던진다.
- 이미지 로딩은 `LatestOnly`(`src/viewer/latest.ts`)로 감싼다. 겹친 요청 중 가장 나중에 시작한 것만 적용되고, 늦게 끝난 이전 요청은 `superseded`로 버려진다. Remove는 진행 중인 요청도 무효화한다.
- 사용자가 카메라를 조작하기 전에는 컨테이너 크기가 바뀔 때마다 초기 framing을 다시 계산한다(마운트 직후 레이아웃이 확정되기 전의 잘못된 비율 방지).

### M6 Studio와 조회 (2026-12-02)
- UI는 `StudioPanel.vue`(설정), `DayTooltip.vue`(날짜 카드), `ContributionViewer.vue`(Viewer 연결)로 나눴다. `App.vue`는 데이터 로딩, 설정 저장, 이미지 상태만 맡는다.
- Viewer는 캔버스의 pointer 이벤트를 직접 받는다. 마우스는 hover(프레임당 최대 1회 raycast), 터치는 탭(이동 8px 이하, 400ms 이하)으로 조회하고, 빈 곳을 탭하면 카드를 닫는다. 드래그하는 동안에는 조회하지 않는다.
- 조회 결과는 언제나 실제 관측일이다. Points는 맞은 점의 인덱스를, 표면과 선은 맞은 위치에서 가장 가까운 격자 셀(`nearestObservedCell`)을 쓴다. 결측 셀은 null이다. 강조 마커는 smoothing과 관계없이 그 날의 원래 높이에 놓는다. 마커 Geometry와 Material은 Viewer가 소유하고 `dispose()`에서 정리한다.
- 카메라 프리셋은 Default/Top/Front/Angle이며 모두 같은 경계 맞춤을 쓴다. 세로 화면(가로/세로 비율 < 0.8)의 Default는 주 방향으로 바라보는 시점을 써서 긴 띠가 화면을 채우게 한다. Auto-rotate는 OrbitControls의 autoRotate를 쓴다.
- 설정은 `localStorage`의 `wavesll:studio:v1`에 브라우저별 편의 기능으로 저장한다. 읽을 때 필드마다 검증하고 잘못된 값은 기본값으로 바꾼다. 저장소가 막혀 있어도 오류 없이 동작한다. 데이터와 이미지는 저장하지 않는다.

### M5 데이터 흐름 (2026-12-02)
```text
GitHub GraphQL ──(GITHUB_TOKEN, Actions/로컬만)──> scripts/fetch-contributions.ts
   └─ src/providers/github.ts (요청·오류 분류) → normalizeWeeks → src/providers/collect.ts
        └─ public/data/contributions.json  (토큰 없는 공개 JSON, 계약 필드만)
             └─ 브라우저: src/providers/published.ts → 검증 → Viewer
```
- 브라우저 번들은 GitHub API를 호출하지 않는다. 빌드 결과에 `api.github.com`과 `GITHUB_TOKEN` 문자열이 없음을 확인했다.
- 앱은 `data/contributions.json`이 있으면 그것을, 없으면(404 또는 Vite 개발 서버의 HTML fallback) 샘플을 보여준다. 파일이 있는데 잘못된 경우에는 샘플로 바꾸지 않고 오류를 보인다.
- 배지로 출처를 구분한다: "GitHub data · @login"(수집 시각 표시) / "Sample data · seed …".

## 배포 경계
정적 웹 뷰어는 GitHub Pages 후보. GraphQL 인증은 Actions에서 처리하고 공개 가능한 JSON만 게시하는 방식이 초기 권장안. 사용자 이름만으로 임의 계정 데이터를 실시간 조회하는 공개 서비스는 인증 백엔드 또는 별도 승인된 공급자가 필요하므로 후속 결정한다.
