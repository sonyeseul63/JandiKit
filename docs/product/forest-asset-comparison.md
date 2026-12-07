# E3a.1 Forest 에셋 비교

같은 1년치 샘플, Width 0.40, Depth 1.00에서 Procedural과 Kenney의 기여 식물만 바꿨다. 양쪽은 날짜별 높이·배치, 카메라·조명, 지면과 장식을 공유한다. 식물이 없는 날에도 완만한 지형, 흙길, 바위와 지피식물 군락이 남는다. 지형과 장식은 날짜 조회를 받지 않는다. 무료 팩의 검토 범위와 GLB 파일별 출처는 [THIRD_PARTY_ASSETS.md](../../THIRD_PARTY_ASSETS.md)에 기록했다.

## 이미지 비교

두 샘플의 근접 1200×630과 README 1280×400을 생성했다. 앱의 Three.js 장면 메시와 고정 카메라를 사용한 CPU 미리보기다. 브라우저 WebGL의 재질, 그림자 필터 및 안티앨리어싱과 차이가 있다.

| 샘플과 구도 | Procedural | Kenney |
|---|---|---|
| 1년 혼합 활동 · 웹 근접 | [PNG](../images/forest-comparison/forest-review-procedural-close.png) | [PNG](../images/forest-comparison/forest-review-kenney-close.png) |
| 1년 혼합 활동 · README | [PNG](../images/forest-comparison/forest-review-procedural-readme.png) | [PNG](../images/forest-comparison/forest-review-kenney-readme.png) |
| 저활동 · 웹 근접 | [PNG](../images/forest-comparison/low-procedural-close.png) | [PNG](../images/forest-comparison/low-kenney-close.png) |
| 저활동 · README | [PNG](../images/forest-comparison/low-procedural-readme.png) | [PNG](../images/forest-comparison/low-kenney-readme.png) |

Kenney의 활엽수 수관과 큰 잎이 근접 화면의 빈 공간을 더 잘 채운다. 절차적 모델의 흰 자작나무 줄기와 갈라진 고사리 잎은 수종을 더 분명하게 드러낸다. Kenney의 블록형 수관은 미니어처 분위기에 어울리지만 원래 자작나무의 특징이 약하고, README 크기에서 양쪽 모두 작은 초본의 구분이 어렵다. 외부 모델 전체를 교체하기에는 시각적 이점이 구간마다 다르다.

## 수치

화면 패스의 메시 묶음은 프러스텀 컬링 전 draw call 추정치다. 제출 정점은 인스턴스와 인덱스 수를 곱해 계산했다. 장식과 지면을 포함하며 그림자 패스는 제외했다.

| 샘플 | Procedural 묶음 / 제출 정점 | Kenney 묶음 / 제출 정점 |
|---|---:|---:|
| 혼합 | 22 / 96,414 | 10 / 118,875 |
| 저활동 | 7 / 29,577 | 5 / 46,221 |
| 고활동 | 16 / 217,176 | 8 / 352,755 |

- Procedural은 추가 모델 요청 0바이트다. Kenney는 GLB 4개 합계 63,608바이트이며, 비교용 로더 청크는 프로덕션 빌드에서 gzip 14.28 kB다.
- Kenney의 로컬 읽기·파싱·정규화는 Node 단일 실행에서 약 28ms였다. 이 값은 브라우저 네트워크나 최초 GPU 업로드를 포함하지 않는다.
- Kenney는 묶음을 줄였지만 고활동 샘플에서 정점 예산 300,000을 약 18% 초과했다.
- localhost는 기존 Vite가 수신 중이다. 작업 환경에서는 로컬 HTTP 접속이 거부되고 헤드리스 Chrome이 시작 직후 종료됐다. 브라우저 FPS, WebGL draw call, 브라우저 로딩 시간은 실측하지 못했다.

## 브라우저에서 재현

`/?sample=forest-review`에서 Forest를 선택하고 Width 0.40, Depth 1.00으로 맞춘다. Procedural과 Kenney GLB 각각의 **Close-up PNG**, **README PNG** 버튼은 카메라를 동일한 고정 조건으로 맞춰 캡처한다. 같은 시점에서 두 소스를 전환해 FPS를 비교하려면, 창을 전면에 두고 자동 회전을 끈 뒤 개발자 콘솔에서 실행한다.

```js
const viewer = window.__jandikit
await viewer.setForestModel('procedural')
console.log(await viewer.measureForestFrames())
await viewer.setForestModel('kenney')
console.log(await viewer.measureForestFrames())
```

위 미리보기는 E3a.1 렌더러로 생성한 비교 기록이다. 현재 렌더러의 미리보기와 재현 방법은 [Forest 지면과 수관 전후 비교](forest-influence-comparison.md)를 참고한다. 현재 비교 결과에는 라이선스를 확인한 Kenney GLB 네 개와 Procedural 비교만 포함한다. 다음 품질 결정은 브라우저 결과와 사용자의 확인을 거친다.
