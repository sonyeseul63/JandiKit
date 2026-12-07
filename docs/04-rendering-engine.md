# 04. 3D 렌더링 엔진 설계서

## PNG 내보내기 구현 (M7, 2026-12-02)
- `Viewer.exportPng({ width, height, framing, transparent })`는 같은 task 안에서 이 순서로 처리한다: 마커 숨김 → (투명이면) 배경 제거·clear alpha 0 → pixelRatio 1과 요청 크기로 drawing buffer 변경 → 렌더 → `canvas.toBlob()` 호출 → 즉시 원래 상태로 복구하고 다시 렌더. HTML 명세상 `toBlob`은 호출 시점에 비트맵을 복사하므로 `preserveDrawingBuffer`를 켜지 않아도 되고, 화면에는 내보내기 프레임이 나타나지 않는다.
- 결과 검증: PNG 시그니처와 IHDR 크기가 요청과 일치하는지, 128×64로 줄여 디코딩했을 때 비어 있지 않은지(`isBlankImage`). 실패하면 `ExportError('encode' | 'empty')`.
- framing: `current`(지금 보이는 그대로, 비율이 다르면 좌우가 잘리거나 넓어짐)와 `fit`(현재 시선 방향을 유지하고 1년 전체가 들어오도록 거리 재계산, 화면 맞춤과 같은 `frame3d`). UI는 "Current view"에 `current`, 고정 크기 프리셋에 `fit`을 쓴다.
- 크기: README banner 1280×400, Social 1200×630, Square 1080×1080, Current view(화면 CSS 크기 × 최대 2). 한 변 16–4096px이며 GPU의 MAX_RENDERBUFFER_SIZE와 maxTextureSize도 넘지 않는다.
- 외부 URL 텍스처는 쓰지 않는다(Carpet·Ocean은 생성 텍스처, Image는 로컬 파일). 그래서 canvas가 오염(tainted)되지 않는다.
- 브라우저 검증(Apple M5): 4가지 크기 모두 PNG 시그니처, 디코딩 크기, 가운데 픽셀(바다색), 모서리(배경색 또는 alpha 0)를 확인했다. 내보낸 뒤 카메라와 drawing buffer가 그대로인 것도 확인했다. 소요 시간은 49–342ms.

## 좌표와 높이
`x = weekIndex * spacingX`, `z = weekday * spacingZ`, `y = height(count)`.
원본 값은 별도 배열에 보존한다. 기본 높이 함수는 `maxCount > 0 ? count / maxCount * heightScale : 0`. 높이 scale은 0 이상 유한값. 선형 정규화 기본, 로그 정규화는 후속 옵션. X/Z 중심을 원점에 정렬하고 Y=0을 기준 평면으로 사용한다.

## Geometry
- 실제 관측점: (week, weekday)마다 하나의 좌표. Points 모드는 원본 관측점을 사용한다.
- 표면: 인접한 4개 정점을 두 삼각형으로 연결. index와 winding을 일정하게 유지하고 법선이 위를 향하는지 테스트한다.
- 결측 셀은 데이터상 null로 유지. 초기/마지막 주의 결측점이 포함된 face는 생략한다. 실제 count=0은 정상 표면 데이터.
- `BufferGeometry`에 position, uv, index를 생성하고 `computeVertexNormals()` 호출. 필요 시 bounds를 갱신한다.
- 논리적 높이맵은 모든 모드에서 공유하지만 Points와 보간 표면은 서로 다른 물리적 Geometry를 사용할 수 있다. Points가 중복되거나 보간 가상점이 실제 관측점인 것처럼 표시되지 않게 한다.

### Geometry 계약 (M2 확정)
`buildGridLayout(map, heights)`가 만드는 배열은 아래 불변식을 만족하며 `tests/geometry.test.ts`의 `expectContract`가 모든 샘플 형태(53/52/54주, 단일 주, 중간 결측)에 대해 검증한다.
- 정점: 셀마다 하나(`weeks × 7`), 인덱스 = `week * 7 + weekday`. 결측 셀의 정점도 존재하지만 어떤 삼각형/선/점도 참조하지 않는다.
- 삼각형: 네 꼭짓점이 모두 관측된 사각형만 `(a, b, c)`, `(b, e, c)` 순서로 두 개 생성하며 법선은 +Y.
- Wireframe 선: 가로/세로로 인접한 두 관측 셀 사이에만 생성. 대각선 없음.
- Points: 관측 셀마다 하나. `pointCells`로 원래 셀(날짜/횟수)로 되돌아갈 수 있다.
- UV: `u = week/(weeks-1)`, `v = 1 - weekday/6`, 단일 주는 `u = 0.5`. 모든 값은 0..1.
- 높이 변경은 세 Geometry의 position Y를 제자리에서 갱신하고 법선과 bounds를 다시 계산한다(재할당 없음).
- 결측 셀의 실제 값을 묻는 `observedCell()`은 `null`을 반환하므로 결측을 0으로 오인할 수 없다.

### M3 스타일 구현
| 모드 | 구현 | 소유 리소스 |
|---|---|---|
| Ocean | `MeshStandardMaterial`(roughness 0.28) + 셀당 1텍셀의 색 텍스처. 색은 `count/maxCount`로 깊은 바다 → 얕은 물 → 물마루 거품. heightScale과 무관하므로 높이를 바꿔도 날짜의 색은 그대로다. 텍셀 중심 보정(`texelCentreTransform`)으로 정점과 텍셀을 정확히 맞춘다. | material, 색 텍스처 |
| Carpet | 코드로 직접 생성한 킬림 풍 패턴(남색 테두리, 크림색 선, 계단형 마름모, 능직 질감). 외부 에셋을 쓰지 않으므로 라이선스 확인이 필요 없다. 너비는 주 수 × 16px로 모티프 비율을 유지한다. | material, 패턴 텍스처 |
| Image | 사용자 이미지를 표면 전체에 stretch. sRGB, ClampToEdge. 이미지가 없으면 체커보드 자리표시를 보여준다. 높이는 항상 기여 데이터에서 나오며 이미지 밝기는 높이에 영향을 주지 않는다. | material, 자리표시 텍스처 (사용자 이미지는 Scene 소유) |

- 방향: 기본 카메라에서 이미지 왼쪽 = 0주차, 이미지 위쪽 = 일요일 행(먼 쪽)이며 좌우 반전 없이 읽힌다. 비대칭 테스트 이미지로 브라우저에서 확인했다(자동화된 T06은 M4).
- M4 이미지 맞춤(`RenderOptions.imageFit`, 기본 `stretch`): `stretch`는 전체를 늘리고, `cover`는 비율을 유지한 채 가운데를 잘라 채우며, `contain`은 비율을 유지하고 남는 부분에 중립색 테두리를 보인다. 텍스처의 `repeat/offset`만 바꾸므로 다시 업로드하지 않는다(`src/renderers/imageFit.ts`). 이미지는 로딩 때 32px 중립 테두리를 붙인 canvas로 준비한다. 32px은 mipmap이 32배 축소될 때까지 테두리 색이 이미지 가장자리 색으로 물들지 않게 하는 값이다(2px일 때 실제로 물드는 것을 확인함). 이미지 좌표 0과 1은 첫/마지막 실제 픽셀의 중심에 맞춘다.
- 방향(T06): 이미지 왼쪽 위 = 0주차 일요일, 오른쪽 아래 = 마지막 토요일. 단위 테스트와 함께, 브라우저에서 네 사분면 색 이미지를 위에서 렌더링한 뒤 GPU 픽셀을 읽어 stretch/cover/contain × smoothing on/off 모두 확인했다.
- 단일 주 데이터는 면이 없으므로 Ocean/Carpet/Image에서 아무것도 그려지지 않는다(Points/Wireframe만 보인다).

## 보간
M1은 원본 격자. M4에서는 bilinear interpolation으로 표면 정점을 촘촘하게 생성한다. 선형 보간만으로는 곡률이 부드러워지지 않으므로 필요 시 별도의 완화 필터 또는 bicubic 보간을 도입한다. 초기 smoothing은 이웃 값과 원본 값의 가중 평균이며 결측 이웃 제외, 음수 높이 방지. smoothing=0에서 관측점 높이가 유지되어야 한다. 보간 해상도 상한을 둔다(초기 4배).

### M4 구현 (2026-12-02)
- `smoothing = 0`: 원본 격자 그대로(관측점 높이 정확히 유지, T09).
- `smoothing > 0`: ① 3×3 가중 평균(중심 4, 변 2, 꼭짓점 1)을 관측 이웃에만 적용하고 원래 값과 `s`로 섞는다. 강도에 따라 1–3회 반복. 볼록 결합이라 음수/NaN이 생기지 않고 원래 최고점을 넘지 않는다. ② 4배(`INTERPOLATION_FACTOR`) bicubic Catmull-Rom 보간으로 표면 정점을 촘촘하게 만든다. 결측·범위 밖 이웃은 가장 가까운 사각형 꼭짓점 값으로 대체하고, 결과는 그 사각형 네 꼭짓점의 범위로 제한해 데이터에 없는 봉우리·골짜기를 만들지 않는다. 면은 네 꼭짓점이 모두 관측된 사각형 안에만 생성한다.
- 보간은 Ocean/Carpet/Image의 표면에만 적용한다. Points와 Wireframe은 실제 관측일을 뜻하므로 항상 원본 높이를 쓴다(보간점이 실제 값처럼 보이지 않게).
- 0 ↔ 0 초과 전환 때만 표면 Geometry 객체를 교체(이전 것 폐기)하고 표면 렌더러를 다시 만든다. 강도 변경과 높이 변경은 같은 Geometry를 제자리에서 갱신한다.
- UI는 smoothing이 켜지면 "Display only… real counts are unchanged" 안내를 보여준다. 원본 값은 `Heightmap.counts`와 `observedCell()`로 그대로 조회된다.

## Renderer 계약
| 모드 | 객체/Material | 비고 |
|---|---|---|
| Points | Points + PointsMaterial | 실제 관측점만 |
| Wireframe | Mesh wireframe 또는 LineSegments | 삼각선 노출 여부는 명시; 사각 격자는 별도 edge 생성 |
| Surface/Ocean | Mesh + MeshStandardMaterial | M1은 단색; M3 색/조명, 물 효과 GLSL은 후속 |
| Carpet | Mesh + MeshStandardMaterial + texture | 자체 패턴 또는 허용된 에셋 |
| Custom Image | Mesh + MeshStandardMaterial + texture | 이미지 비율 정책, sRGB 설정 |

텍스처 UV는 `u=xIndex/(weeks-1)`, `v=1-weekday/6` (단일 주 등 분모 0 처리). 이미지 방향은 테스트 패턴으로 검증. 기본은 표면 전체에 stretch, 후속 contain/cover 옵션. 지오메트리 변위는 기여 데이터로 결정하고 이미지 밝기가 높이를 결정하지 않는다. 즉 이미지 자체를 굴곡진 표면에 입힌다.

## 카메라 및 조명
PerspectiveCamera + OrbitControls, bounds 기반 초기 framing, damping, zoom 제한. 카메라 회전만으로 높이맵이 변하지 않아야 한다. Ambient/Hemisphere + Directional light로 입체감을 표현. 그림자와 셰이더 효과는 초기 범위 밖.

## PNG
WebGLRenderer에서 현재 프레임을 렌더링한 직후 canvas.toBlob으로 PNG 생성. 필요 시 별도 render target 또는 전용 export renderer 사용. preserveDrawingBuffer는 무조건 상시 활성화하지 않는다. 외부 URL texture의 CORS 및 투명 배경을 검증한다.
