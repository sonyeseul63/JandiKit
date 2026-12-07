# JandiKit 확장 실행 계획 (E0–E7)

- 작성일: 2026-12-02
- 입력: [jandikit-expansion-spec.md](jandikit-expansion-spec.md)(제안 명세, 원문 그대로 보관), [08 구현 보고서](../08-implementation-report.md), 실제 소스코드
- 상태: E0 생략, E1 완료, E2·E3a·E3b 구현 및 자동 검증 완료. 브라우저 실측 대기.

## 0. 사용자 결정 기록

| 날짜 | 결정 | 계획에 반영한 곳 |
|---|---|---|
| 2026-12-02 | 제품 이름은 **JandiKit**으로 한다 | E1 리브랜딩, 6장 Q-d |
| 2026-12-02 | GitHub에 올리는 일(push, 원격 CI 활성화, 저장소 이름 변경)은 **사용자가 올릴 때가 됐다고 말할 때까지 하지 않는다**. 로컬 커밋은 진행해도 된다 | E0, 6장 Q-c |
| 2026-12-02 | E0(기준 커밋, CI, E2E)은 **건너뛰고** E1부터 진행한다. GitHub 관련 작업은 나중에 한다 | E1 착수. 커밋·CI·E2E는 미실시(아래 E1 결과 참고) |
| 2026-12-02 | E3 식물은 **코드 기반 절차적 모델링(procedural modeling)을 우선** 채택한다. 외부 GLB/glTF는 절차적 모델의 렌더링 품질을 검증한 뒤에 결정하고, 도입하면 라이선스와 재배포 가능 여부를 검증한다. 식물 생성 방식과 Forest 배치 로직은 분리한다. 단순 기하 도형의 반복이 아닌 시각적 품질을 중시한다. 도시·빌딩 테마는 제외한다 | E3 전면 재작성, 6장 Q-e |

---

## 1. 명세의 전제를 실제 코드와 대조한 결과

명세 §2는 "보고서의 주장이며 소스코드를 독립 검증하지 않았다"고 적고 있다. 2026-12-02 현재 작업 트리에서 직접 확인한 결과는 아래와 같다.

| 명세의 전제 | 실제 상태 | 계획에 주는 영향 |
|---|---|---|
| M1–M7 완료, 테스트 140/140, 타입 검사·빌드 통과 | 보고서 작성 시점에 실행해 확인. E0에서 다시 실행한다 | E0의 회귀 기준선 |
| Git 커밋 없음 | 사실. `main` 브랜치에 커밋 0개, 추적 파일 0개. 원격 `sonyeseul63/Wavesll`도 비어 있음 | E0의 첫 작업 |
| 민감 파일 | `public/data/*.json`(실제 기여 데이터)과 `dist/`는 `.gitignore`에 있음. `.claude/launch.json`(개발 서버 설정)은 ignore 대상이 아님. `.env`나 토큰 파일 없음 | 첫 커밋 전에 포함 여부 결정 |
| `DEFAULT_SPACING(1,1)` 고정 | 사실. `ContributionScene`이 `new ContributionGeometry(map, heights, smoothing)`로 호출해 간격을 넘기지 않는다. `Viewer.inspectAt`의 `nearestObservedCell`도 기본 간격만 쓴다 | E1에서 간격을 한 곳(scene)에서 내려보내도록 연결 |
| 그림자·바닥 없음 | 사실. `castShadow`와 shadowMap 사용 없음. 조명은 Viewer가 소유 | E2에서 "stage"(바닥·그림자) 소유자를 새로 정해야 함 |
| 통계 | `calendarStats`에는 합계, 관측일, 활동일, 최대값만 있음. streak, 월별, 요일별 통계 없음 | E4의 analytics는 새 순수 모듈 |
| 모드 메타데이터 4중 정의, `usesSurface` 동일성 판정, `tick` 없음 | 사실(보고서 D6, 5.3) | Forest(객체 계열)와 Recap(시간 기반) 전에 필요한 만큼만 정리 |
| PNG 프리셋 | 현재 1280×400, 1200×630, 1080×1080, 화면. 명세 예시는 1200×480, 1080×1080, 1080×1350 | E3/E4에서 프리셋 조정. 기존 파일 이름 규칙은 유지 |
| 의존성 | Playwright, vue-router, ESLint 없음 | E0(Playwright)와 E5(라우팅)에서 추가 여부 결정 |
| 이름 | `wavesll`이 26개 파일에 있음: package.json, index.html, UI 제목, 렌더러 객체 이름, `SETTINGS_KEY='wavesll:studio:v1'`, PNG 파일 이름, User-Agent, 개발용 `__wavesll`, 테스트 5곳, 문서 | E1 리브랜딩 범위. 저장된 설정은 키를 옮겨야 함 |

## 2. 명세와 기존 설계·코드 사이의 충돌과 불확실성

결정이 필요한 항목은 **결정 필요**로 표시했다. 그 밖의 항목은 이 계획의 기본안으로 진행하되 구현 단계에서 근거와 함께 기록한다.

| # | 항목 | 충돌 내용 | 기본안 |
|---|---|---|---|
| C1 | 높이 0의 의미 | 기존에는 heightScale=0이면 모든 모드가 완전한 평면(F09). 명세는 Art Mode에서 0회라도 테마 굴곡(Hstyle)을 유지하라고 한다 | Data/Art를 명시적 옵션으로 둔다. Data(기본값)에서는 기존 F09 동작 그대로. Art에서는 슬라이더 이름을 "Data height"로 바꾸고 Hstyle 강도 슬라이더를 따로 둔다 |
| C2 | smoothing과 Hstyle | 기존 smoothing은 표시 전용 필터. Hstyle은 데이터와 무관한 파형 | 둘을 합치지 않는다. `Hrender = smooth(Hdata) + Hstyle + Hoffset` 순서로 계산하고, 조회와 마커는 언제나 원본 Hdata(+Hoffset) 기준 |
| C3 | 마커와 조회 높이 | 부양(Hoffset)이 생기면 실제 높이와 월드 좌표가 달라진다 | `cellPosition`이 Hoffset을 더한 월드 좌표를 돌려주게 하고, 값 표시는 지금처럼 count만 |
| C4 | Forest는 표면이 아님 | 기존 계약은 "렌더러는 공유 geometry(surface, edges, points) 중 하나를 참조". Forest는 날짜별 인스턴스 배치 | 렌더러 capability(`surface`, `points`, `edges`, `placement`)를 모드 레지스트리에 선언한다. Forest는 `PlantPlacement` 결과를 받는다. 공유 geometry 소유권은 그대로 |
| C5 | 날짜 조회 계약 | 지금은 Points만 인덱스로, 나머지는 최근접 셀로 조회 | 렌더러가 선택적 `resolveHit(hit) → cell` 을 제공하게 한다. Forest는 InstancedMesh의 instanceId → 날짜. 장식 오브젝트는 조회 대상에서 빼고 raycast layer로 분리 |
| C6 | 렌더 루프 | 지금은 매 프레임 렌더. 명세는 정적이면 필요할 때만, 애니메이션은 활성 프레임만 렌더하라고 한다 | `tick(dt)`를 가진 렌더러나 Recap, 감쇠·자동 회전 중일 때만 연속 렌더. 그 밖에는 변경이 있을 때만 렌더. `exportPng`의 동기 캡처는 그대로 |
| C7 | 설정 저장 스키마 | `wavesll:studio:v1`은 평면 `RenderOptions` | `jandikit:studio:v2`: 공통(layout, camera, dataArt)과 모드별(ocean, floating, forest) 설정. v1이 있으면 한 번 읽어서 옮긴다(실패하면 기본값) |
| C8 | 연간 Recap 범위 | 지금 공개 JSON은 "최근 365일" 하나뿐 | Recap은 `연도 1월 1일..기준일` 데이터가 필요하다. 수집 스크립트에 `--year` 옵션을 추가하고(`from/to`는 이미 지원), 파일 이름을 `contributions-<year>.json`으로 한다. 미래 날짜는 null(결측)로 두고 0으로 세지 않는다 |
| C9 | 임의 사용자 조회(E5) | 지금 구조는 브라우저가 공개 JSON만 읽는다(토큰은 CLI/Actions에만) | 서버리스(BFF)를 새로 둔다. **결정 필요: 호스팅(Cloudflare Workers, Vercel, Netlify 등)과 비용** |
| C10 | 식물 자산 | 명세는 procedural low-poly 또는 재배포 가능한 GLTF | MVP는 코드로 만드는 low-poly(라이선스 문제 없음, 번들 증가 작음). GLTF는 출처·라이선스 표를 만든 뒤 후속으로 |
| C11 | 리브랜딩과 저장소 | 원격 이름은 `Wavesll`, 명세 저장소 이름은 `jandikit` | 코드·문서 리브랜딩은 E1에서 한다. **결정 필요: GitHub 저장소 이름 변경은 사용자가 직접 할지** |
| C12 | 라우팅 | 지금은 단일 페이지(`App.vue`) | E5에서 홈, `/studio`, `/recap`, `/view`. GitHub Pages라면 hash 라우팅이 가장 단순하다. vue-router 추가 여부는 E5에서 결정 |
| C13 | 투명 PNG와 바닥·그림자 | 투명 배경에서 바닥을 강제하지 않는다(명세 §5) | 투명 내보내기에서는 바닥 메시를 숨기고, 그림자만 그리는 재질(`ShadowMaterial`)을 선택 옵션으로 둔다. 실제 결과는 별도로 검증 |
| C14 | Ocean GLSL | 기존 문서는 "커스텀 GLSL은 후속" | E2에서 먼저 정적 품질(Hstyle 파형, 촘촘한 샘플링, 법선, 깊이 색)을 MeshStandard/Physical 기반으로 시도한다. 부족하면 `onBeforeCompile` → ShaderMaterial 순서로 점진 도입 |

## 3. 재사용할 모듈과 새로 만들 모듈

| 분류 | 모듈 | 비고 |
|---|---|---|
| 그대로 재사용 | `core/{date,calendar,heightmap,color,random}`, `providers/*`, `exporter/png`, `viewer/{imageLoader,latest}`, `renderers/{patterns,imageFit,textureUtils}` | 계약 변경 없음 |
| 확장 | `geometry/{grid,dense,contributionGeometry}` | 간격(weekSpacing, daySpacing), Hstyle·Hoffset 합성 |
| 확장 | `viewer/ContributionScene` | 모드 레지스트리, capability, 레이아웃 전파, stage 소유 |
| 확장 | `viewer/Viewer` | on-demand 렌더, `tick`, 조회 위임, 카메라 연출 연결 지점. 책임 분리는 필요한 만큼만 |
| 확장 | `renderers/{ocean,carpet,image}` | Art Mode, 부양, 그림자 |
| 확장 | `studio/settings`, `components/*` | v2 스키마, 레이아웃·모드별 패널 |
| 신규 | `core/analytics.ts` | 총합, 활동일, streak, 월별·요일별, 동률 정책(순수) |
| 신규 | `core/style.ts`(가칭) | 결정적 Hstyle 파형(seed, 강도) |
| 신규 | `placement/`(plant catalog, bands, PlantPlacement) | 순수 함수, 결정적 배치 |
| 신규 | `renderers/forest.ts`, `renderers/stage.ts` | InstancedMesh, 바닥·그림자 |
| 신규 | `recap/`(timeline, camera director, card composer) | 프레임 시간 기반, snapshot 유지 |
| 신규 | `api/`(E5 서버리스), `.github/workflows/` | E0 CI, E6 Actions |

## 4. 단계별 계획

각 단계는 승인 → 구현 → typecheck/test/build → 브라우저 검증(스크린샷 포함) → 보고 순서로 진행한다. 크기는 상대값이다(S < M < L < XL).

### E0. 기준선 확보 — 크기 S–M (다음에 승인받을 단계)

목표: 지금 동작을 그대로 기록하고 자동으로 지킨다. **기능 변경 없음.**

1. **재검증:** `npm ci`, typecheck, test, build를 다시 실행한다. 빌드 결과와 문서에 토큰·실제 데이터가 없는지 검사한다(`api.github.com`, `GITHUB_TOKEN`, `public/data` 내용).
2. **민감 파일 정리:** `.claude/`를 `.gitignore`에 넣을지(기본안: 넣는다, 개인 개발 설정이므로), `.vscode/extensions.json`은 커밋. `public/data/*.json` 제외 확인. `docs/images/`는 샘플 데이터라 포함.
3. **기준 커밋:** lockfile을 포함해 M1–M7과 문서 01–08, `docs/product/`를 커밋한다. 메시지 예: `feat: M1–M7 3D contribution viewer baseline`. **push는 별도 승인.**
4. **CI:** `.github/workflows/ci.yml`에서 `npm ci → typecheck → test → build`를 실행하고, 빌드 결과물에 토큰 문자열이 없는지 검사한다. CI는 push한 뒤에야 실제로 돈다.
5. **E2E 기반:** Playwright를 도입하고(Chromium 우선) 08 보고서 4.2의 수동 검증 일부를 자동화한다.
   - 페이지 로드에 콘솔 오류 없음
   - 5개 모드 전환과 리소스 수 유지(`__wavesll` 디버그 훅 사용)
   - 높이 0/10
   - 날짜 조회 1건
   - PNG 1건 시그니처와 크기
   - 375×812 레이아웃

   WebGL이 소프트웨어 렌더링으로 돌면 그 사실을 기록하고 GPU 검증으로 간주하지 않는다.
6. **기록:** 브라우저별 검증표(Chromium 자동, Safari·Firefox·실제 모바일은 "미검증" 칸)와 30fps 측정 방법(측정 스크립트로 frame time 기록)을 추가한다.

완료 기준(명세 Q01의 기반): 기존 테스트 140개와 새 E2E 통과, 기능 차이 없음.

### E1. 리브랜딩, 너비/깊이, 공통 설정 — 크기 M

1. **리브랜딩:** UI 제목, `<title>`, package name, PNG 파일 이름 접두사(`jandikit-…`), 객체 이름, User-Agent, 개발용 훅, 테스트 기대값, README·예시를 바꾼다. 기존 01–08 문서는 바꾸지 않고 "이전 이름 wavesll" 주석만 단다.
2. **설정 v2와 마이그레이션(C7):** `wavesll:studio:v1` → `jandikit:studio:v2`.
3. **LayoutOptions:** `weekSpacing` 0.25–2, `daySpacing` 0.5–2, 기본 1/1.
   - Scene → Geometry(coarse, dense) → bounds → `nearestObservedCell` → 마커 → 카메라 fit → imageFit 종횡비까지 한 경로로 전파한다.
   - 간격이 바뀌면 geometry를 다시 만들고 카메라는 강제로 초기화하지 않는다(현재 시선 방향을 유지하고 사용자가 원할 때만 fit).
4. **UI:** Layout 섹션(Original / Compact / Square-ish / Custom). Square-ish는 실제 주 수로 계산한다.
5. **테스트(Q05 일부):** 간격 변경 전후 날짜 수·순서·높이·UV·조회 결과가 같은지, fit의 종횡비가 맞는지.

#### E1 결과 (2026-12-02, 구현 완료)

**변경 사항**
- **리브랜딩:**
  - UI 제목, `<title>`, `package.json` name(`jandikit`)
  - PNG 파일 이름 `jandikit-<who>-<mode>-<date>.png`
  - three 객체 이름 `jandikit-*`, User-Agent `jandikit`
  - 개발용 훅 `window.__jandikit`, `.claude/launch.json`(`jandikit-dev`)
  - README 상단(현재 상태 반영), `examples/profile-readme.md`, `AGENTS.md` 제목
  - 예시 이미지 파일 이름 `docs/images/jandikit-sample-*.png`
  - 01–08 문서는 이력이라 고치지 않았다. 08 보고서의 `wavesll-sample-*.png`는 지금 `jandikit-sample-*.png`다.
- **레이아웃:** `core/layout.ts`
  - `LayoutOptions{weekSpacing 0.25–2, daySpacing 0.5–2}`
  - 프리셋 Original(1×1), Compact(0.5×1), Square(현재 주 수에 맞춘 값. 53주면 0.25×2 = 13×12)
  - 현재 값이 프리셋과 일치하는지 판정, 범위 검증
- **전파:**
  - `ContributionScene`이 레이아웃을 소유한다. `setLayout`은 새 geometry를 먼저 만든 뒤 이전 것을 dispose하고 렌더러를 다시 붙인다. 사용자 이미지는 유지한다.
  - `ContributionGeometry.spacing`을 공개해 coarse·dense 메시, bounds, `cellPosition`, imageFit 종횡비에 반영한다.
  - `Viewer.setLayout`이 날짜 조회(`nearestObservedCell`에 간격 전달)를 갱신한다. 조회 허용 거리, 마커 크기, Points 점 크기는 칸 크기에 비례한다.
  - 카메라는 사용자가 움직이지 않았을 때만 다시 맞춘다. 움직였으면 위치를 유지하고 줌 한계만 새 크기에 맞춘다.
  - PNG fit도 새 bounds를 쓴다.
- **설정 v2:** `jandikit:studio:v2` = `{version, options, layout, autoRotate}`. `wavesll:studio:v1`만 있으면 한 번 변환·저장하고 v1을 지운다. 둘 다 있으면 v2를 우선한다.
- **UI:** Studio에 Layout 섹션(프리셋 3개와 Custom 표시, Width·Depth 슬라이더, 현재 크기 안내).
- **추가 개선:** Points 모드 조회는 허용 거리 안의 점 중 카메라에 가장 가까운 점이 아니라 **포인터 선에 가장 가까운 점**을 고른다(조밀한 레이아웃에서 오선택 방지).

**검증**
- typecheck 통과, 테스트 **153/153**(140 → 153: `layout.test.ts` 신규, 설정 테스트 v2로 갱신), build 성공.
- 번들에 남은 옛 이름은 마이그레이션용 `wavesll:studio:v1` 키 하나뿐이다. 개발 훅은 번들에 없다.
- 브라우저(내장 Chromium, Apple M5):
  - v1 설정(Wireframe, 높이 5, 주황) → v2로 이전되고 v1 키가 삭제됨.
  - Square 프리셋 13×12에서 카메라 자동 맞춤.
  - 카메라를 움직인 뒤 레이아웃을 바꿔도 위치 유지.
  - 레이아웃 40회 변경과 모드 교체를 반복해도 geometry·texture 수가 늘지 않음.
  - PNG: Original·Compact 배너, Square 정사각에서 내용이 가장자리에 닿지 않음(잘림 없음).
  - 날짜 조회(지정 셀 30개 × 레이아웃 4종 × 모드 4종): Points는 전부 정확. 표면과 선은 다른 지형에 가려진 경우를 빼면 정확.
- **알려진 한계:** 행이 매우 얇은 레이아웃(2 × 0.5)에서 Ocean은 30개 중 2–3개가 이웃 칸으로 잡힌다. 포인터 선이 얇은 행을 낮은 각도로 스칠 때 생긴다. smoothing을 켜면 원래 높이와 보이는 표면 높이가 달라 조금 더 생긴다. 화면 공간 보정은 후속 과제다.

**하지 않은 것**
- E0(기준 커밋, CI, E2E)은 사용자 결정으로 건너뛰었다. **여전히 커밋이 하나도 없어서, E1 변경 전 상태로 되돌릴 기준점이 없다.**
- 모바일 화면에서 Layout 섹션은 확인하지 않았다.

### E2. Floating 바닥·그림자와 Ocean 품질 — 크기 L

1. **Data/Art 모드(C1, C2):** `core/style.ts`의 결정적 Hstyle(seed, 강도). Data에서는 0.
2. **stage:** 바닥 평면, 그림자를 받는 재질, 조명의 그림자 설정. 소유자는 Scene(기본안). Carpet과 Image에만 켠다. 그림자 카메라 범위는 bounds에 맞추고, 품질과 비용을 기록한다.
3. **부양(Hoffset):** 최소 바닥 간격 = |최소 Hstyle| + 여유. 마커와 조회 좌표를 반영(C3)한다.
4. **Carpet:** 직물 굴곡(Hstyle 프로파일), 얇은 가장자리, 거칠기 조정. **Image:** 기존 fit 검증 유지.
5. **Ocean:** 저활동·0회에서도 바다로 읽히게 한다. 파형, 촘촘한 샘플링, 법선, 깊이 색, 반사광. 단계적 GLSL(C14).
6. **검증:** 0회·저활동·고활동·극단값·결측 샘플 프리셋을 추가한다. 기본·압축 레이아웃과 웹·README 카메라를 before/after 스크린샷으로 비교하고, 사람이 검토하는 체크리스트를 쓴다(Q02–Q04).

#### E2 구현 결과

- Studio Shape에서 Data/Art를 선택한다. 기본값은 Data다. Art는 고정 seed의 파형과 독립적인 강도(기본 65%)를 적용한다. 높이 0에서도 장식 굴곡이 보인다. Art에서 4× 표면 샘플링을 사용하고 결측 영역은 기존 메시 정책대로 비워 둔다.
- Carpet과 Custom Image에 지면 기준 0.95 단위의 여유와 파형의 최대 진폭을 더해 띄운다. Carpet에는 0.06 단위의 가장자리를 그린다. 마커는 원본 높이에 부양 오프셋을 더하고 조회 값은 실제 날짜와 횟수를 사용한다. 투명 배경과 투명 PNG에서는 지면과 지면 그림자가 빠진다.
- Ocean Art는 기여량 색 램프 위에 다중 파형, 재계산한 법선, 반복 잔물결 범프와 clearcoat 반사를 적용한다. 정적 Physical 재질로 구현했다.
- Scene이 지면의 geometry와 material을 소유하고 Viewer가 방향광과 1024×1024 PCF 그림자 맵을 해제한다. 그림자 투영 카메라는 장면 경계에서 계산한다. 그림자 맵은 데이터·레이아웃·설정 갱신 시 다시 그려 정적 프레임에서 깊이 패스를 반복하는 비용을 줄였다. 투영 품질 및 실제 FPS는 브라우저 확인 대기 중이다.
- Typecheck·build 통과. Vitest 158/158. 0회 표면, 파형 강도의 재현성, 원본 마커 좌표, 부양 간격, 레이아웃 변경과 결측 메시를 자동 검증했다. 빌드는 500 kB 청크 크기 경고를 냈다.

**브라우저 검토 항목**

- 개발 서버에서 `?sample=zero`, `low`, `high`, `extreme`, `missing`으로 접속한다. Original·Compact에서 같은 시점으로 Data/Art를 나란히 캡처한다. Ocean의 0회와 저활동에서 물결과 반사광이 읽히고 고활동과 극단값에서 실제 날짜와 횟수가 조회되는지 확인한다.
- Carpet과 Custom Image의 Default·Front·Angle 및 회전 중 지면과 분리되어 보이는지, 그림자가 잘리는지 확인한다. 사진의 Stretch·Contain·Cover를 Original·Compact에서 비교한다.
- 웹 화면과 README용 배너 PNG를 비교한다. 일반 PNG에서는 그림자가 보이고 투명 PNG에서는 배경과 지면이 투명한지 확인한다.
- 기존 Vite의 5173 수신을 확인했다. 실행 환경에서 localhost HTTP 접속이 제한되었고 헤드리스 Chrome이 종료 코드 134로 종료되어 브라우저 스크린샷과 GPU 성능 수치는 확보하지 못했다.

### E3. Forest — 크기 XL (절차적 모델 우선)

선행 조건: E1의 너비·깊이 간격(식물 간격의 기준)과 E2의 stage(바닥·그림자·조명). E3는 두 단계로 나눈다. **E3a에서 품질을 확인받은 뒤 E3b로 넘어간다.**

#### 구조: 생성과 배치의 분리

```text
ContributionCalendar ─▶ placement/ (순수 TS, three 없음)
                          band 판정 → 종 선택 → 크기 → 위치·회전·변형 seed → 겹침 조정
                          ▼  PlantInstance[]  (date, count, band, speciesId, variant, position, rotation, scale)
plants/ (모델 공급자)       ▼
  PlantModelSource ─▶ ForestRenderer (renderers/forest.ts)
   ├─ procedural (E3)      (species, variant, part)별 InstancedMesh, 인스턴스 색 변형,
   └─ gltf (후속, 승인 후)   instanceId → 날짜 조회, 지면·장식은 조회 제외
```

- **`placement/`**: 어떤 식물을 어디에, 얼마나 크게 둘지만 정한다. 모델이 무엇인지는 모른다. 전부 순수 함수라 Node에서 테스트한다.
- **`plants/`**: 식물의 모양을 만든다. 모든 공급자는 같은 계약을 지킨다.
  - `PlantModelSource.build(variant) → PlantParts[]`
  - 부위마다 geometry와 재질 키(`bark`, `leaf`, `needle`, `petal`, `grass`, …)를 준다.
  - 모델은 **높이 1, 밑동 중심이 원점**으로 정규화한다.
  - 나중에 GLB를 넣을 때 바꾸는 곳은 이 공급자뿐이다. 경계 상자로 정규화하고, 재질 키를 매핑한다.
- **ForestRenderer**: 배치 결과와 모델을 받아 InstancedMesh로 그린다. 기존 `ModeRenderer` 계약을 따르고, 자기가 만든 geometry·재질·텍스처만 dispose한다(공유 geometry는 쓰지 않는다).

#### 식물 카탈로그 (자연물만)

| 구간(실제 count) | 등급 | 고를 수 있는 종(초안) |
|---|---|---|
| 0 | bare | 식물 없음. 흙과 이끼 질감만(장식이며 데이터가 아님) |
| 1–3 | sprout | 새싹, 풀 포기, 작은 고사리, 클로버 |
| 4–9 | shrub | 고사리 덤불, 들꽃 무리, 관목, 어린 나무 |
| 10–19 | tree | 자작나무, 단풍나무, 어린 소나무 |
| 20+ | tall-tree | 소나무, 전나무, 참나무, 큰 단풍나무 |

- 종마다 메타데이터를 둔다: `id`, 라벨, 허용 구간, 기본 크기 계수, footprint 반지름, 색 팔레트(계절 변형 포함), 모델 공급자.
- 프리셋은 Pine Forest, Mixed Woodland, Autumn Forest, Wildflower Meadow(초안). 구간마다 한 종 또는 여러 종을 고른다.

#### 절차적 모델의 품질 기준 ("단순 도형 반복" 금지)

- **나무줄기:** 위로 갈수록 가늘어지고 약간 휘며, 밑동이 넓게 퍼진다. 가지는 재귀 분기(규칙 기반, 깊이 제한)로 만들고, 단면 정점 수는 원거리용과 근거리용을 구분한다.
- **활엽수(자작나무, 단풍, 참나무):** 가지 끝에 잎 덩어리를 둔다. 노이즈로 변형한 구 군집 + 정점 색 그라데이션(안쪽이 어둡게 = 베이크한 AO).
  - 자작나무: 흰 껍질에 검은 띠(정점 색 또는 작은 생성 텍스처).
  - 단풍: 붉은색에서 주황색 팔레트.
- **침엽수(소나무, 전나무):** 층층의 불규칙한 원뿔 링. 아래가 넓고, 링마다 각도·반지름·처짐을 변형하고, 끝을 들쭉날쭉하게 한다.
- **풀, 고사리, 꽃, 새싹:** 곡선 띠(blade, frond)의 다발. 고사리는 작은 잎이 줄지어 달리고, 꽃은 꽃잎·꽃술·줄기로 구성한다.
- **변형(결정적):** 같은 종 안에서 이렇게 변형한다.
  - 미리 만든 변형 3–6개(모양 seed)
  - 인스턴스마다 회전, 기울기, 높이·폭 ±, 색상 미세 변화(instanceColor)
  - seed = hash(date, 종, 전역 seed). 같은 데이터와 설정이면 언제나 같은 숲이 나온다.
- **셰이딩:** 잎과 바늘잎에 약한 반투명 느낌(뒷면 조명 보정), 거칠기를 높게. 껍질은 노멀 변화를 정점 노이즈로 표현한다.
- **비교용 기준선:** E3a 시작 시점에 "단순 원뿔과 구"로 만든 숲을 찍어 두고, 개선 결과와 나란히 비교한다.

#### 크기 규칙 (기여량과 종의 크기를 분리)

- `최종 높이 = 구간 높이(count) × 종 계수(구간 범위 안으로 clamp) × 인스턴스 변형`
  - 구간 높이: 예시 0.15–0.30 / 0.35–0.65 / 0.7–1.1 / 1.2–1.8. 구간 안에서는 count에 따라 단조 증가하고 극단값은 clamp한다.
  - 종 계수: 종의 고유 체형. 예: 고사리는 낮고 넓게, 자작나무는 가늘고 높게.
- 종 계수는 **구간의 높이 범위를 벗어나지 못한다.** 그래서 어떤 종을 골라도 낮은 구간 식물이 높은 구간 식물보다 커지지 않는다(테스트로 보장).
- 폭은 높이와 따로 정한다(종의 footprint 비율).

#### 너비·깊이를 조절할 때 겹침 방지

- 칸 하나의 여유 반지름 = `0.5 × min(weekSpacing, daySpacing) × fill`. fill은 기본 0.9 정도.
- footprint가 여유보다 크면 먼저 **폭(xz)만** 줄인다. 높이까지 함께 줄이는 것은 옵션이다(명세 §4).
- 칸 안의 위치 흔들림(jitter)도 여유 안으로 제한한다.
- 테스트: 모든 레이아웃 프리셋에서 이웃 인스턴스 footprint가 정해진 비율 이상 겹치지 않는다. 날짜마다 정확히 1개(0회는 0개)다.

#### InstancedMesh 구조 검토 (E3a에서 측정)

- 묶음 단위: (종, 변형, 부위)마다 InstancedMesh 하나. 재질은 부위 키마다 공유한다.
- 예산(초안): draw call ≤ 80, 정점 수 ≤ 300k(1년 데이터). 예산을 넘으면 변형 수 축소 → LOD 순서로 줄인다.
- 조회: instanceId → `PlantInstance.date`. 장식(풀 깔개, 돌, 이끼)은 별도 raycast layer에 둬서 날짜로 오인되지 않게 한다.
- 그림자: 나무는 그림자를 드리우고, 지면은 받는다. 작은 풀은 비용 때문에 그림자를 끈다.

#### 지면, 조명, 공간감

- **지면:** 흙에서 초원으로 이어지는 색, 약한 미세 지형(결정적 노이즈, 데이터 높이와 무관). 장식 풀 깔개는 밀도 상한을 두고 조회에서 뺀다. 0회 날짜는 흙과 이끼로만 보여서 활동일처럼 보이지 않게 한다.
- **조명:** 하늘·땅 반구광, 해(방향광)와 부드러운 그림자(PCF soft, 범위는 bounds에 맞춤), 원근감을 위한 옅은 대기 안개, 톤 매핑. SSAO 같은 후처리는 비용을 측정한 뒤 선택 옵션으로만.
- **카메라:** 웹은 자유 회전, 근접, 360°. README는 식물 꼭대기와 그림자가 잘리지 않는 전용 프리셋.

#### 웹 3D와 README PNG

- **웹:** 기존 Viewer의 회전, 줌, 날짜 조회, 카메라 프리셋을 그대로 쓴다. 툴팁에 등급과 종을 추가하고, "날짜당 대표 식물 1개, 식물 수 ≠ 커밋 수"라고 안내한다.
- **PNG:** 기존 `exportPng`를 쓰되 bounds에 식물 높이를 넣어 fit한다. 작은 폭(README에서 400–800px로 보일 때)에서도 식물 구분이 되는지 축소 이미지로 확인한다.

#### 단계 구분

- **E3a — 구조와 품질 시험:**
  - 모드 레지스트리와 capability(C4, C5), `placement/`, `PlantModelSource` 계약
  - 종 4개: 풀, 고사리, 소나무, 자작나무
  - 지면, 조명, 그림자
  - 산출물: 스크린샷(0회, 저활동, 고활동, 극단값, 결측 × Original, Compact × 전체, 근접, README)과 성능 수치(draw call, 정점, FPS)
  - **이 결과를 보고 품질 방향을 확인받는다.** 외부 모델 검토 여부도 이때 판단한다.
- **E3b — 카탈로그와 UI:**
  - 나머지 종(새싹, 꽃, 관목, 단풍나무, 전나무, 참나무 등)
  - 프리셋과 구간별 종 선택 UI
  - 날짜 조회 확장, PNG fit
  - Q06–Q08, Q11 검증

#### E3a 구현 결과

- Studio에서 Forest를 선택하면 관측 활동일마다 풀(1–3), 고사리(4–9), 자작나무(10–19), 소나무(20+)를 하나씩 배치한다. 40회 이상은 소나무 높이 상한에 도달한다. 툴팁은 날짜, 원래 기여 횟수, 등급과 종을 표시한다.
- 순수 TS 배치가 날짜별 변형·회전·미세 위치 차이를 결정한다. 종마다 변형을 세 개 만든다. 간격이 줄면 식물의 폭을 줄여 칸 안에 유지한다.
- 절차적 모델 공급자가 휘어진 풀잎, 잎이 갈라진 고사리, 가지와 수관이 있는 자작나무, 불규칙한 층을 가진 소나무를 만든다. Forest는 종·변형·부위별로 인스턴싱한다. 그림자는 나무가 드리우고 흙과 이끼 질감의 지면이 받는다.
- 범례와 확대·이동, Forest 경계를 사용하는 PNG 프레이밍을 연결했다. 개별 수종 선택과 팔레트 UI는 E3b 범위다.
- 타입 검사와 프로덕션 빌드가 성공했다. Vitest 163개가 통과했다. 1년치 데이터의 화면 패스 메시 수와 인덱스 포함 제출 정점 수를 CPU에서 계산했다. 아래 값에는 지면이 포함되고 그림자 패스는 빠져 있다.

| 샘플 | 메시 | 제출 정점 |
|---|---:|---:|
| 0회 | 1 | 17,448 |
| 저활동 | 4 | 29,712 |
| 기본 1년 | 13 | 87,240 |
| 고활동 | 13 | 217,311 |
| 극단값 | 15 | 87,717 |
| 결측 | 13 | 81,648 |
| 전일 15회(자작나무) | 7 | 249,588 |

5173에서 기존 Vite 프로세스의 수신을 확인했다. 실행 환경에서 localhost HTTP 접속이 제한되어 단순 도형 기준선과 실제 화면을 비교하는 스크린샷, 브라우저 FPS 및 README PNG 결과는 확인 대기 중이다. 시각 검토는 `?sample=zero|low|high|extreme|missing` 각각에서 Original·Compact의 전체 시점, 근접 시점, README 배너로 진행한다.

#### E3a.1 외부 에셋 비교 검증

사용자 요청에 따라 E3b 전에 외부 에셋과 절차적 모델을 비교한다. Ultimate Stylized Nature, Stylized Nature MegaKit 무료판, Kenney Nature Kit의 배포 범위와 CC0 표기를 확인하고 Kenney GLB 네 파일을 비교 대상으로 사용했다. [비교 결과, PNG 8장, 성능 수치](forest-asset-comparison.md)와 [에셋 출처](../../THIRD_PARTY_ASSETS.md)를 기록했다. 브라우저 실측과 시각 품질 결정은 대기 중이며 E3b는 보류한다.

#### E3a 후속 수관·지면 개선

날짜 중심을 뿌리로 유지하고 이웃 수관의 일부 겹침을 허용했다. 기여량 기반 Influence Map으로 지면색과 장식 식생을 연속적으로 바꿨다. [기존 매핑과 Kenney 전후 비교](forest-influence-comparison.md)에 저활동·고활동 PNG 12장과 장면 비용을 기록했다. E3b는 보류한다.

#### E3a 후속 공간 비율 비교

Forest의 셀 간격, 식물 크기, 수관 너비, 풀 밀도, 녹화 반경을 독립 조절한다. [Existing·Compact·Dense Forest 비교](forest-proportions-comparison.md)를 보고 시각 품질을 결정할 때까지 E3b를 보류한다.

#### 외부 GLB/glTF (조건부, 후속)

E3a의 품질 검토 결과 필요하다고 판단될 때만 별도 승인을 받아 진행한다.

- 후보 자산마다 라이선스(CC0, CC-BY 등), 재배포 가능 여부, 저작자 표기 의무, 원본 URL을 `docs/product/asset-licenses.md`에 기록한다.
- 재배포할 수 없거나 출처가 불분명한 자산은 쓰지 않는다.
- 들여올 때는 경계 상자로 정규화하고, 재질 키를 매핑하고, 정점 수 예산을 확인한다.

#### E3b 결과

- Plant palette에서 Original, Mixed Woodland, Pine Forest, Autumn Forest, Wildflower Meadow를 적용한다. 기본값은 기존 네 수종을 사용하는 Original이다. 각 구간마다 허용된 수종을 한 개 이상 선택하며 설정은 브라우저에 저장된다.
- 풀, 들꽃, 잎식물/고사리, 관목, 어린 나무, 활엽수/자작나무, 가을 활엽수, 소나무, 전나무형 침엽수, 참나무 총 10종을 지원한다. Plant lineup의 두 공급자 이미지도 10종으로 갱신했다.
- 여러 수종을 선택하면 날짜 seed와 팔레트로 결정하며, 날짜·기여 횟수·구간별 높이·PNG 카메라 경계를 기존 Forest 경로에서 처리한다. Kenney 신규 GLB 여섯 개의 출처와 파일 해시는 [THIRD_PARTY_ASSETS.md](../../THIRD_PARTY_ASSETS.md)를 참고한다.
- 브라우저 WebGL과 실제 PNG 캡처는 실행 환경의 localhost 접속 제한으로 확인 대기 중이다.

### E4. Analytics와 Recap — 크기 XL

1. **`core/analytics.ts`(Q10):**
   - 총합, 활동일, 최장 streak(결측에서 끊음), 월별, 최다 월·요일, 최고일
   - 동률 정책: 날짜가 앞선 쪽을 우선하고 "외 n개"로 표시
   - 기간 길이와 관측 범위 표시. 연도 진행 중 표시
2. **Recap 데이터:** 연도 데이터 수집(C8). 재생 중에는 snapshot 고정.
3. **`tick(dt)`와 on-demand 렌더(C6):**
   - 성장 타임라인(날짜 순서)
   - 카메라 디렉터(Intro, Growth, Journey, Overview)
   - 사용자 조작이 들어오면 자동 카메라를 멈추는 소유권 규칙
4. **조작:** 재생, 일시정지, 건너뛰기, 재시작. `prefers-reduced-motion`이면 정적 요약.
5. **공유 카드 컴포저:** Canvas 합성("A year of building.", 연도, 사용자명, 캡처, 통계 4개, 기준일, JandiKit). 폰트 로딩 확인 후 내보낸다(Q12).

### E5. 홈페이지, 공개 조회 API, 배포 — 크기 XL, **외부 서비스 결정 필요**

1. **라우팅(C12):** 홈, Studio, Recap, View.
2. **서버리스 조회(C9):**
   - 쿼리 고정, 사용자명·기간 검증, 공개 활동만
   - rate limit, 캐시 TTL, 재시도
   - 토큰은 서버 환경에만 두고 로그에 남기지 않음
   - 기존 `providers/github.ts`를 그대로 서버에서 재사용
3. **배포(Pages와 API):** **push·배포는 단계별로 따로 승인받는다.**

### E6. Add to GitHub — 크기 M(1차) / L(2차)

- **1차(MVP):** README Markdown 복사, 이미지 저장·업로드 안내.
- **2차:** Actions 템플릿. 기존 M8과 같다. 헤드리스 캡처가 필요하다(보고서 5.3: Viewer가 브라우저 전용).
- **3차(GitHub App):** 검토만 한다.

### E7. 패키지 분리와 후속 테마 — 후속

기존 M9, 추가 자연 테마(Meadow, Lunar, Terrain), World 탐험, 1인칭.

**출시 MVP(명세 §13):** E0–E5와 E6 1차.

## 5. 리스크

| 리스크 | 영향 | 대응 |
|---|---|---|
| 절차적 식물이 단순해 보임 | 제품 인상 저하 | E3a에서 기준선 스크린샷과 비교하고 확인받은 뒤 확장. 부족하면 외부 모델 검토(라이선스 검증 조건) |
| 그림자 맵 비용(특히 모바일) | 30fps 미달 | 그림자 해상도와 범위를 bounds에 맞추고 저사양 옵션(근사 그림자)을 둔다. E0의 측정 스크립트로 비교 |
| Forest 인스턴스 수와 draw call | 날짜 365 × 장식 | 종·재질마다 InstancedMesh 하나, 장식 밀도 상한 |
| Art Mode가 데이터를 왜곡해 보이게 함 | 신뢰도 하락 | 기본은 Data. Art일 때 배지 표시, 조회는 원본만. 강도 기본값을 낮게 |
| 헤드리스 캡처(E6)의 WebGL | Actions에서 소프트웨어 렌더링만 가능 | 결과 품질을 따로 검증하고 GPU 결과와 구분해 기록 |
| 서버리스 남용, 비용 | 공개 서비스 위험 | 캐시와 rate limit, 공개 활동만. 출시 전 비용 상한 결정 |
| 리브랜딩 후 기존 설정·링크 | 사용자 설정 유실 | v1 → v2 마이그레이션. 아직 공개 링크가 없으므로 영향은 작음 |

## 6. 결정이 필요한 항목

| # | 결정 | 필요한 시점 | 기본안 |
|---|---|---|---|
| Q-a | E0 착수와 기준 커밋 생성 | 지금 | 로컬 커밋만 |
| Q-b | `.claude/` 커밋 여부 | E0 | ignore |
| Q-c | push와 CI 활성화(원격 `sonyeseul63/Wavesll`) | **결정됨**: 사용자가 올릴 때라고 말할 때까지 하지 않음 | CI 파일은 만들어 두되 원격 실행은 push 이후 |
| Q-d | 제품 이름 | **결정됨**: JandiKit (코드·문서는 E1에서 변경). GitHub 저장소 이름 변경은 업로드 시점에 함께 결정 | — |
| Q-e | 식물 자산 방식 | **결정됨**: 절차적 모델 우선, 외부 모델은 E3a 품질 검토 후 라이선스 검증 조건으로 결정 | — |
| Q-f | 서버리스 호스팅과 비용 상한 | E5 전 | 미정 |
| Q-g | 실제 데이터 공개 범위(public 활동만인지) | E5, E6 전 | 공개 활동만 |
| Q-h | MIT 라이선스 저작권자 표기, 이름 중복 확인 | 공개 전 | 미정 |
