# 07. 구현 계획 및 마일스톤

| 단계 | 작업 | 완료 조건 |
|---|---|---|
| M1 | Vite 초기화, 고정 샘플 데이터, 기본 높이맵/Geometry, Points/Wireframe/단색 Surface, OrbitControls, 높이 조절 | F01~05의 기본 범위 및 F08~09, T01~02/T05/T07~08 검증 |
| M2 | 달력/결측 처리, Geometry 계약 및 lifecycle 정리 | T03~05, 모드 교체 리소스 정리 |
| M3 | Ocean/Carpet/Image 렌더러 및 이미지 로딩 | 5개 스타일 전환, 사용자 텍스처 정상 |
| M4 | 보간, UV 방향/크기 정책, 이미지 검증 | T06/T09/T13 |
| M5 | GraphQL provider 및 Actions용 데이터 수집 스크립트 | 실제 데이터 JSON 변환, 실패 처리, 토큰 노출 없음 |
| M6 | Studio 설정 UI, 날짜/횟수 조회, 모바일 지원 | F12~13 인수조건 |
| M7 | PNG export 및 프로필 README 사용 예제 | T12 및 README 이미지 검증 |
| M8 | Actions 스케줄, GitHub Pages 배포 구성 | 수동 workflow 검증 후 사용자 승인 하에 배포 |
| M9 | 패키지 분리 및 공개 준비 | 문서/라이선스/예제/외부 앱 사용 검증 |

## M1 상세 체크리스트
- [x] 기존 레포 및 Node 버전 확인. 문서/README 보존하면서 Vue TS scaffold 구성 (필요 시 임시 폴더에 scaffold 생성 후 병합).
- [x] Three.js, @types/three, Vitest 설치. package scripts: dev, build, test, typecheck.
- [x] 고정 seed 샘플 52×7, 타입 정의 및 높이 계산.
- [x] 정점, triangle index, UV 생성 및 Points/Wireframe/Surface 객체 구성.
- [x] Scene, Camera, OrbitControls, resize, cleanup 구현.
- [x] 최소 Vue UI: 모드 선택, 높이 slider, 카메라 reset, 샘플 데이터 표시.
- [x] 단위 테스트 및 build/typecheck 실행, 가능한 환경에서 브라우저 검증.
- [x] 결과 및 미검증 사항 보고. M2 이후 작업은 중단.

## M2 상세 체크리스트
- [x] 달력 검증: anchor 기반 위치 규칙, 실제 요일, from..to 범위, `empty`/`invalid` 오류 구분.
- [x] 부분 주 정규화(`normalizeWeeks`, `groupIntoWeeks`), 고정 52주 가정 제거.
- [x] 샘플을 GitHub 형태(시작/끝이 주 중간인 1년, 53주)로 변경하고 52/54/단일 주/빈 데이터 프리셋 추가.
- [x] Geometry 계약 문서화 및 모든 프리셋에 대한 불변식 테스트.
- [x] `ContributionScene` 분리: 소유권과 폐기 시점을 코드와 문서에 명시, Node에서 생명주기 테스트.
- [x] 입력 검증 후 상태 변경(거부 시 이전 화면 유지), dispose 멱등성과 `DisposedError`.
- [x] UI: 빈 데이터 안내, 잘못된 데이터 오류, 거부된 변경 알림, "Days without data" 표시.
- [x] typecheck/test/build 및 실제 GPU 브라우저 검증.

## M1 구현 결정 기록 (2026-12-02)
- 환경: Node 24.22, npm 11.19, Vite 8, Vue 3.5, TypeScript 6, Three.js r187, Vitest 5.
- `ocean` 모드는 M1에서 단색 Surface(MeshStandardMaterial)로 렌더링하고 UI에는 "Surface"로 표시한다. 파란색/조명 스타일은 M3에서 같은 높이맵 위에 추가한다.
- Wireframe은 삼각형 대각선을 그리지 않는 사각 격자(LineSegments)로 구현한다. 관측된 이웃 사이에만 선을 긋고 결측 날짜로는 선을 긋지 않는다.
- 공유 Geometry(surface, edges, points)는 Viewer가 소유하며 `setData`/`dispose`에서만 폐기한다. 렌더러는 자신이 만든 material만 폐기한다. 높이 변경은 position 속성을 제자리에서 갱신한다.
- `heightScale`가 0~10 범위를 벗어나거나 유한하지 않으면 값을 보정하지 않고 RangeError를 던진다.
- 초기 카메라는 데이터 경계 상자의 8개 꼭짓점이 화면의 88% 안에 들어오는 가장 가까운 거리로 정한다(이분 탐색).
- 개발 모드에서만 `window.__wavesll`로 Viewer를 노출해 브라우저 검증(`getDebugInfo()`)에 사용한다. 프로덕션 번들에는 포함되지 않는다.
- 빌드 시 three.js 때문에 500 kB chunk 경고가 나온다(gzip 168 kB). 코드 분할은 M9 패키지 분리 때 검토한다.

## M2 구현 결정 기록 (2026-12-02)
- 기본 샘플을 52주 고정에서 `2025-12-03..2026-12-02`(53주, 첫 주 앞 3칸과 마지막 주 뒤 3칸 결측)로 바꿨다. GitHub 달력과 같은 부분 주를 기본 화면에서 항상 다루기 위해서다.
- 중간 결측(null)은 오류가 아니라 결측으로 허용한다. 계약상 null이 허용되며, 실제 데이터 공백을 0으로 채우지 않는다는 원칙과 맞다. 반면 주 자체가 빠진 공백은 날짜 위치 규칙으로 거부한다.
- `Viewer.dispose()`에서 `forceContextLoss()`를 호출한다. 컴포넌트를 반복 마운트할 때 브라우저의 WebGL context 개수 제한에 걸리지 않게 하기 위해서다.
- 마운트 직후 컨테이너 크기가 확정되기 전에 계산된 framing이 너무 멀어지는 문제가 있어, 사용자가 카메라를 조작하기 전까지는 resize마다 framing을 다시 계산한다.
- 렌더링 중 WebGL context를 잃는 경우와 GPU 없는 환경은 오류 화면 경로만 있고 실제로 재현해 보지는 않았다.

## M3 상세 체크리스트
- [x] Ocean: 기여 수준 기반 파란 색 램프와 광택 조명. 커스텀 GLSL과 물결 애니메이션은 제외.
- [x] Carpet: 자체 생성 패턴(라이선스 불필요) UV 매핑.
- [x] Image: PNG/JPEG/WebP 선택, 로컬 디코딩, object URL 즉시 revoke, sRGB, 자리표시, 형식·디코딩 오류 안내.
- [x] 사용자 이미지 텍스처를 Scene 소유로 두고 모드 전환 시 유지, 교체·제거·dispose 시 폐기.
- [x] 이미지 로딩 경쟁 상태 처리(`LatestOnly`).
- [x] UI: 5개 스타일 선택, Image 모드 패널(선택/변경/제거, 파일명, 오류).
- [x] typecheck/test/build 및 실제 GPU 브라우저 검증.

## M3 구현 결정 기록 (2026-12-02)
- M1의 "Surface"는 `ocean` 모드의 임시 모습이었으므로 M3에서 Ocean 스타일로 대체했다. 단색 Surface 모드는 더 이상 없다.
- Ocean 색은 vertex color 대신 셀당 1텍셀 텍스처로 구현했다. 공유 Geometry에 스타일 전용 속성을 넣지 않기 위해서다.
- Ocean, Carpet, Image는 `options.color`를 쓰지 않는다. 색 설정은 Points/Wireframe에만 적용된다(색 조절 UI는 M6).
- 이미지 크기 제한(10 MiB, 4096×4096), contain/cover, 자동화된 방향 테스트(T06, T13)는 M4 범위로 남겼다. 지금은 형식 검사와 디코딩 실패만 처리한다.
- EXIF 회전은 브라우저의 기본 `<img>` 처리에 맡긴다(M4에서 검증).

## M4 상세 체크리스트
- [x] smoothing 필터(관측 이웃만, 볼록 결합)와 4배 bicubic 보간, 사각형 범위 제한.
- [x] Points/Wireframe은 원본 유지, 표면만 보간. 0 ↔ >0 전환 시 Geometry 교체와 렌더러 재생성.
- [x] 이미지 검증: 형식, 빈 파일, 10 MiB(디코딩 전), 4096×4096(디코딩 후), 읽을 수 있는 오류 문구.
- [x] 이미지 맞춤 stretch/contain/cover, 테두리와 픽셀 중심 정렬.
- [x] UI: Smoothing 슬라이더와 안내 문구, Image 맞춤 선택, 제한 안내.
- [x] T06/T09/T13 단위 테스트, 브라우저 픽셀 판독과 실제 파일 입력 검증.

## M4 구현 결정 기록 (2026-12-02)
- smoothing을 조금이라도 켜면 바로 4배 보간 표면으로 바뀐다(0 = 원본 각진 격자, >0 = 부드러운 곡면). 강도는 필터에만 영향을 준다.
- bicubic 결과를 사각형 꼭짓점 범위로 제한했다. 곡선이 약간 덜 둥글어지는 대신, 실제 데이터보다 높거나 낮은 값을 절대 만들지 않는다.
- smoothing은 최고점을 낮춘다(예: 높이 3에서 50%일 때 약 2.0). 높이 슬라이더 값은 smoothing 0일 때의 최고점을 뜻한다.
- 이미지 테두리를 2px에서 32px로 늘렸다(위 04 문서 참고). 4096px 이미지는 테두리를 포함하면 4160px이 되어, 최대 텍스처 크기가 4096인 GPU에서는 three.js가 자동으로 축소한다.
- Playwright는 아직 도입하지 않았다. 브라우저 검증은 개발 서버에서 스크립트로 수행했고 CI에는 없다.

## M5 상세 체크리스트
- [x] GraphQL provider(`src/providers/github.ts`): 입력 검증, 1년 범위 제한, 오류 분류, 응답을 `normalizeWeeks`로 변환.
- [x] 수집 스크립트(`npm run fetch:data`, `scripts/fetch-contributions.ts`): `GITHUB_TOKEN` 환경변수만 사용, 로그 redaction, 실패 시 파일 미작성, 저장된 응답 변환(`--response`), Actions용 `GITHUB_REPOSITORY_OWNER` 기본값.
- [x] 공개 JSON 로더와 엄격한 파서, 앱의 출처 배지와 오류 표시.
- [x] T10 단위 테스트, 실제 API 호출(정상, 401, NOT_FOUND)과 브라우저 확인.

## M5 구현 결정 기록 (2026-12-02)
- 수집 로직(`src/providers/collect.ts`)은 I/O를 주입받는 순수 모듈로 두고, 스크립트는 Node I/O만 연결한다. 실행은 `tsx`(devDependency)로 한다.
- 실제 호출 검증은 이미 로그인된 `gh` CLI로 응답을 받아 `--response`로 변환하는 방식으로 했다. 토큰 값을 환경변수로 옮기거나 출력하지 않았다.
- `public/data/*.json`은 커밋하지 않는다. Vite는 `public/`을 빌드에 복사하므로, 로컬에서 `npm run build`를 하면 `dist/data/`에 실제 데이터가 포함된다. 공개 배포 방식(Pages, Actions artifact)은 M8에서 정한다.
- GitHub Actions workflow 파일은 M8 범위라 만들지 않았다. 스크립트는 Actions의 `GITHUB_TOKEN`과 `GITHUB_REPOSITORY_OWNER`로 바로 실행할 수 있다.
- esbuild와 fsevents의 install script는 npm 설정 때문에 실행되지 않았지만, tsx는 플랫폼 바이너리 패키지로 정상 동작했다.

## M6 상세 체크리스트
- [x] Studio 패널: Style, Image, Shape(높이·smoothing), Colour(점·선 색, 배경, 투명), Camera(프리셋 4종, Auto-rotate), Data, Reset settings.
- [x] 날짜/횟수 조회: 마우스 hover, 터치 탭, 실제 관측일만, smoothing 중에는 "Real value · the surface is smoothed" 표시.
- [x] 설정 저장(검증, 실패해도 안전).
- [x] 모바일: 하단 시트(기본 접힘, 큰 터치 영역, 내부 스크롤), 세로 화면 기본 시점, 가로 스크롤 없음.
- [x] 단위 테스트, 데스크톱·모바일(375×812) 브라우저 검증.

## M6 구현 결정 기록 (2026-12-02)
- `options.color`는 Points/Wireframe에만 적용한다(Ocean/Carpet/Image는 자체 색). UI에 "used by Points and Wireframe"라고 표시한다.
- 투명 배경은 계약에 있던 `'transparent'`를 그대로 쓴다. 이때 화면에는 페이지 배경색이 보이며, M7 PNG 내보내기에서 투명 PNG로 쓰는 것을 염두에 두었다.
- 피크 꼭짓점 정확히 한 점을 겨누면 ray가 삼각형 경계에서 빗나가는 경우가 있다(브라우저에서 확인). 실제 손가락이나 마우스는 주변을 누르므로 그대로 두었다. 필요하면 화면 반경 기반 보조 선택을 나중에 추가한다.
- 터치 탭은 모바일 에뮬레이션에서 합성 PointerEvent(pointerType 'touch')로 검증했다. 실제 기기 검증은 하지 않았다.
- 프레임레이트(30fps 목표)는 아직 측정하지 않았다.

## M7 상세 체크리스트
- [x] `Viewer.exportPng`: 요청 크기로 렌더, 투명 배경, 마커 제외, 화면 상태 복구, PNG·크기·빈 캡처 검증.
- [x] Export UI: 크기 프리셋 4종, 투명 옵션, Download PNG, 저장 결과·오류 표시, Image 모드에서 사용자 이미지 포함 경고.
- [x] T12 단위 테스트와 브라우저 검증(버튼 흐름은 다운로드 링크를 가로채서 확인).
- [x] README 사용 예: README "Use it in your profile README" 절, `examples/profile-readme.md`, 샘플 데이터로 만든 예시 이미지 2장(`docs/images/`).

## M7 구현 결정 기록 (2026-12-02)
- 별도 render target 대신 화면 canvas를 잠깐 리사이즈하는 방식을 택했다. render target 출력은 three.js가 linear 색공간으로 내보내 화면과 색이 달라지고, 8bit에서 어두운 영역에 밴딩이 생긴다. 화면 canvas는 sRGB 출력과 MSAA가 화면과 같다.
- README 예시 이미지는 실제 계정이 아니라 샘플 데이터로 만들었다(개인 데이터 공개 방지). 브라우저에서 만든 PNG는 이 작업 중에만 띄운 localhost 전용 수신기로 `docs/images/`에 저장했다. 수신기는 PNG 시그니처와 파일 이름을 검사하고, 작업이 끝난 뒤 종료했다.
- README 예시 링크(`https://<you>.github.io/wavesll/`)는 자리표시자다. 실제 호스팅은 M8에서 정한다.
- 내보낸 PNG에 메타데이터(날짜, 사용자명)를 넣지 않았다. 파일 이름에만 넣는다.

## 초기 의사결정
단일 앱으로 시작하고 안정화 후 엔진 패키지를 분리한다. Ocean의 고급 Shader, SVG/GIF, 실제 움직이는 파도는 MVP에서 제외한다. PNG를 최초 출력 형식으로 사용한다. 별도 백엔드/DB는 초기에는 도입하지 않는다. 이 결정들은 제안이며 사용자 요청 및 검증 결과에 따라 변경 가능하다.
