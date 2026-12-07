# Forest 지면과 수관 전후 비교

## 기존 매핑

| 실제 기여 횟수 | 모델 ID | Kenney 파일 | 높이 범위 | 정규화한 모델의 최대 반지름 |
|---|---|---|---:|---:|
| 0 | 없음 | 없음 | 0 | 0 |
| 1–3 | `grass` | `grass.glb` | 0.15–0.30 | 0.55 |
| 4–9 | `fern` | `plant_flatTall.glb` | 0.35–0.65 | 0.82 |
| 10–19 | `birch` | `tree_detailed.glb` | 0.70–1.10 | 0.52 |
| 20+ | `pine` | `tree_pineDefaultA.glb` | 1.20–1.80 | 0.38 |

기존 모델의 정규화 높이는 1이었다. 실제 높이는 각 구간에서 `low + (high - low) × (min(count, max) - min) / (max - min)`으로 보간했고, 소나무는 40회부터 높이 상한을 사용했다. X와 Z는 각각 주차와 요일의 간격을 따랐다. Original은 1 × 1, Compact는 0.5 × 1, 아래 비교는 Width 0.40 × Depth 1.00이다.

이전 X/Z 스케일은 `min(plantHeight, 0.49 × 0.90 × min(weekSpacing, daySpacing) / modelRadius)`였다. 뿌리의 날짜별 흔들림은 최소 간격의 4.9% 이내였고 모델 전체가 셀 안에 머물렀다. 지면·바위·장식 풀은 기여량과 무관한 고정 환경이고, 데이터 조회는 활동일 식물 인스턴스에 연결되어 있었다.

## 개선 후

- `plantSpecies`와 `plantHeight`는 기존 구간을 사용한다. 뿌리는 주차·요일 셀 중심에 고정한다.
- `canopyWidth`는 구간별 0.10–0.19, 0.23–0.39, 0.36–0.67, 0.52–0.84에서 보간한 뒤 날짜 seed로 조정한다. 실제 거리가 가까우며 높이가 비슷한 이웃 수관 쌍에만 폭 보정을 적용한다. 두 반지름 합의 약 35%까지 평면 겹침을 허용한다. 모델별 실제 폴리곤 교차 검사는 이 근사에 포함되지 않는다.
- `grassDensity`, `groundGreenness`, `influenceRadius`는 높이·수관 너비와 독립적이다. 활동일에서 시작한 가중치는 거리에 따라 부드럽게 0으로 줄고 이웃의 영향과 겹친다. 어떤 활동일의 영향도 닿지 않는 곳은 흙색이다. 0회 날짜도 주변 녹화의 영향은 받을 수 있다.
- Kenney가 Forest의 기본 모델이다. 기존 Kenney 풀과 잎식물 모델을 장식에도 재사용했다. 장식 풀·관목과 바위는 날짜 조회에서 제외된다. 데이터를 대표하는 식물만 실제 날짜와 기여 횟수를 반환한다.

## Kenney 개선 전후 이미지

같은 저활동·고활동 샘플과 레이아웃에서 동일한 이름의 카메라 프리셋을 사용했다. 웹 조망은 1200×720, 근접은 1200×630, README 배너는 1280×400이다. 앱 메시를 CPU에서 그린 미리보기이며 브라우저 WebGL의 조명·그림자 필터 및 안티앨리어싱과 차이가 있다.

| 샘플 | 구도 | 개선 전 | 개선 후 |
|---|---|---|---|
| 저활동 | 전체 | [PNG](../images/forest-influence/low-before-overview.png) | [PNG](../images/forest-influence/low-after-overview.png) |
| 저활동 | 근접 | [PNG](../images/forest-influence/low-before-close.png) | [PNG](../images/forest-influence/low-after-close.png) |
| 저활동 | README | [PNG](../images/forest-influence/low-before-readme.png) | [PNG](../images/forest-influence/low-after-readme.png) |
| 고활동 | 전체 | [PNG](../images/forest-influence/high-before-overview.png) | [PNG](../images/forest-influence/high-after-overview.png) |
| 고활동 | 근접 | [PNG](../images/forest-influence/high-before-close.png) | [PNG](../images/forest-influence/high-after-close.png) |
| 고활동 | README | [PNG](../images/forest-influence/high-before-readme.png) | [PNG](../images/forest-influence/high-after-readme.png) |

오프라인에서 저활동은 흙과 연두색 지피가 불규칙하게 이어지고, 고활동은 나무 사이로 바닥이 보이던 간격이 줄어 수관이 이어진다. 배열이 규칙적인 고활동 샘플에서는 뿌리의 날짜 격자가 조망에서 여전히 읽힌다.

## 렌더링 비용

메시 묶음과 인덱스 포함 제출 정점의 CPU 집계다. 지면과 장식을 포함하며 그림자 패스와 브라우저 컬링은 제외한다.

| 샘플 | 개선 전 묶음 / 정점 | 개선 후 묶음 / 정점 |
|---|---:|---:|
| 저활동 | 5 / 46,221 | 5 / 89,640 |
| 고활동 | 8 / 352,755 | 9 / 589,422 |

고활동 개선판은 장식 후보를 줄이기 전 약 71만 정점이었다. 장식 후보 상한을 조정해 59만 수준으로 줄였으며, 이전 E3a의 30만 기준은 여전히 넘는다. 에셋은 기존 Kenney GLB 네 개 63,608바이트를 재사용한다. 5173의 Vite 프로세스는 수신 중이며 이 실행 환경은 localhost HTTP 접속을 거부했다. 브라우저 WebGL 캡처, 실측 draw call, FPS는 확인 대기 중이다.

브라우저에서는 `/?sample=low` 또는 `/?sample=high`에서 Forest, Width 0.40, Depth 1.00으로 맞추고 **Overview PNG**, **Close-up PNG**, **README PNG**로 캡처한다. `node --import tsx scripts/forest-preview.ts`로 개선 후 오프라인 이미지와 수치만 다시 만든다. 기존 버전에서 캡처한 개선 전 이미지는 보존한다.
