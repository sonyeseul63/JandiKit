# E3a Forest 공간 비율 비교

동일한 Kenney GLB 네 파일과 같은 1년 기여 데이터를 사용했다. 기본 레이아웃은 Width 0.40 / Depth 1.00이며, 프리셋은 Forest에만 적용된다. Existing을 기본값으로 유지했다.

| 프리셋 | Cell Spacing | Plant Scale | Canopy Scale | Grass Density | Influence Radius |
|---|---:|---:|---:|---:|---:|
| Existing | 1.00× | 1.00× | 1.00× | 1.00× | 1.00× |
| Compact | 0.70× | 1.30× | 1.10× | 1.35× | 1.15× |
| Dense Forest | 0.55× | 1.65× | 1.25× | 1.75× | 1.35× |

## 셀 압축과 수관

- 기존 구현에서 셀 압축은 식물 높이와 고립된 식물의 기본 크기를 보존했다. 키가 비슷한 이웃이 가까워지면 두 수평 축의 수관 폭을 함께 줄였다.
- 지금도 날짜의 순서, 셀 인덱스, 기여 횟수를 유지한다. Cell Spacing은 Forest의 주차·요일 간격에만 곱한다. Plant Scale은 높이와 기본 폭을 함께 바꾸며 Canopy Scale은 나무의 가로 수관을 추가 조절한다.
- 압축된 Forest는 가까운 이웃을 향한 축의 수관만 보정한다. 비슷한 크기의 수관이 인접한 경우 중심 간격의 약 1.54배까지 서로 포개질 수 있다. 수관에 공간이 있는 쪽과 고립된 식물에는 같은 제한을 적용하지 않는다.
- Compact와 Dense Forest의 잔디 기여일은 같은 Kenney 풀 모델을 회전·크기가 다른 세 인스턴스로 묶는다. 풀 덩어리의 어느 부분을 조회해도 같은 날짜와 횟수가 표시된다. 지피식물 밀도와 주변 녹화 반경은 각각 조절한다. 장식용 잔디·관목·바위에는 날짜를 매핑하지 않는다. 압축 프리셋에서는 바위를 상대적으로 작게 표현한다.

## 이미지

앱의 메시를 CPU에서 그린 오프라인 비교다. 전체 조망과 README는 각 프리셋의 지형 외곽에 맞춰 프레이밍했다. 근접 구도에는 같은 위치와 카메라를 사용했다.

| 데이터 / 구도 | Existing | Compact | Dense Forest |
|---|---|---|---|
| 혼합 · 전체 | [PNG](../images/forest-proportions/forest-review-existing-overview.png) | [PNG](../images/forest-proportions/forest-review-compact-overview.png) | [PNG](../images/forest-proportions/forest-review-dense-overview.png) |
| 혼합 · 근접 | [PNG](../images/forest-proportions/forest-review-existing-close.png) | [PNG](../images/forest-proportions/forest-review-compact-close.png) | [PNG](../images/forest-proportions/forest-review-dense-close.png) |
| 혼합 · README | [PNG](../images/forest-proportions/forest-review-existing-readme.png) | [PNG](../images/forest-proportions/forest-review-compact-readme.png) | [PNG](../images/forest-proportions/forest-review-dense-readme.png) |
| 저활동 · 전체 | [PNG](../images/forest-proportions/low-existing-overview.png) | [PNG](../images/forest-proportions/low-compact-overview.png) | [PNG](../images/forest-proportions/low-dense-overview.png) |
| 저활동 · 근접 | [PNG](../images/forest-proportions/low-existing-close.png) | [PNG](../images/forest-proportions/low-compact-close.png) | [PNG](../images/forest-proportions/low-dense-close.png) |
| 고활동 · 전체 | [PNG](../images/forest-proportions/high-existing-overview.png) | [PNG](../images/forest-proportions/high-compact-overview.png) | [PNG](../images/forest-proportions/high-dense-overview.png) |
| 고활동 · 근접 | [PNG](../images/forest-proportions/high-existing-close.png) | [PNG](../images/forest-proportions/high-compact-close.png) | [PNG](../images/forest-proportions/high-dense-close.png) |

혼합 샘플에서 Compact는 나무와 바닥 사이 여백이 남고 Dense Forest는 수관이 더 이어진다. 저활동 샘플에서 Dense Forest는 바위보다 풀 군락이 더 눈에 띈다. 고활동 샘플은 날짜가 조밀해 Dense Forest에서 나무 실루엣이 더 자주 겹친다.

## 검증

화면 패스 제출 정점 수에는 지면·장식이 포함된다. 브라우저 컬링과 그림자 패스는 집계에서 빠져 있다.

| 샘플 | Existing | Compact | Dense Forest |
|---|---:|---:|---:|
| 혼합 | 280,026 | 331,188 | 308,814 |
| 저활동 | 89,640 | 197,814 | 235,860 |
| 고활동 | 589,422 | 565,056 | 507,054 |

Vite는 5173에서 수신 중이다. 실행 환경에서 localhost 접속이 제한되어 실제 WebGL 결과와 FPS는 확인 대기 중이다. 브라우저에서는 `/?sample=forest-review`를 열고 Forest, Kenney GLB, Width 0.40, Depth 1.00을 선택한다. **Forest proportions**에서 세 프리셋을 전환하고 **Overview PNG**, **Close-up PNG**, **README PNG**로 캡처할 수 있다. `node --import tsx scripts/forest-preview.ts --proportions`로 오프라인 이미지를 재생성한다. E3b는 시각 검토 결과를 확인할 때까지 보류한다.
