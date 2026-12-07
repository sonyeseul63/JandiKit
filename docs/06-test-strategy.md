# 06. 테스트 전략

| ID | 테스트 | 방법 | 기대 결과 |
|---|---|---|---|
| T01 | seed 재현 | Vitest | 동일 seed의 날짜 및 값 동일 |
| T02 | 0/최대값/단조성 | Vitest | 0 높이, 최대 scale, 비감소 |
| T03 | 결측/부분 주 | Vitest | null 보존, 0과 구분 |
| T04 | 53/54주, 단일 주, 빈 데이터 | Vitest | 고정 52 가정 없음, 명시적 오류/안내 |
| T05 | 좌표 및 index | Vitest | 정점 수, 범위, triangle winding 정상 |
| T06 | UV 및 이미지 방향 | 단위 + 브라우저 | 비대칭 테스트 이미지 정상 방향 |
| T07 | mode 전환 | 브라우저 | 동일 원본 값과 시점 유지 |
| T08 | 카메라/높이 조절 | 브라우저 | 회전, zoom, scale=0 평면 |
| T09 | 보간 | Vitest | smoothing=0 원본 보존, 음수/NaN 없음 |
| T10 | API 오류 | mock fetch | auth/rate limit/GraphQL 오류 명시 |
| T11 | 리소스 | 브라우저 | 모드/이미지 반복 교체 시 무한 증가 없음 |
| T12 | PNG | 브라우저 | 유효한 PNG, 빈 캡처 아님 |
| T13 | 이미지 입력 오류 | 브라우저 | 크기/형식 위반 안내 |

### 구현 위치 (M2 기준)
| ID | 파일 |
|---|---|
| T01 | `tests/sample.test.ts` |
| T02 | `tests/heightmap.test.ts` |
| T03 | `tests/sample.test.ts`, `tests/heightmap.test.ts`, `tests/geometry.test.ts` |
| T04 | `tests/sample.test.ts`(`year`=53, `full52`, `long54`, `singleWeek`, `empty` 프리셋), `tests/geometry.test.ts` |
| T05 | `tests/geometry.test.ts` (`expectContract`) |
| 검증 규칙 | `tests/calendar.test.ts` |
| T11 (Node 부분) | `tests/scene.test.ts`: 모드 전환/데이터 교체/거부/dispose 시 dispose 이벤트 횟수 |

| M3 텍스처 | `tests/patterns.test.ts`: Ocean 색 단조성·텍셀 정렬·높이 비의존, Carpet 결정성·테두리·모티프, 자리표시 |
| M3 이미지 생명주기 | `tests/scene.test.ts`: 모드 전환/데이터 교체 시 이미지 유지, 교체·Remove·dispose 시 폐기, 렌더러 소유 텍스처 폐기 |
| 이미지 경쟁 상태 | `tests/latest.test.ts`: 늦게 끝난 이전 로드 무시, cancel, 오류 전파, 허용 형식 |

| T06 | `tests/image.test.ts`(UV 방향, stretch/cover/contain), 브라우저 GPU 픽셀 판독(수동 스크립트) |
| T09 | `tests/smoothing.test.ts`: s=0 원본 일치, 음수/NaN 없음, 최고점 초과 없음, 결측 비참조, bicubic 범위, 4배 밀도 계약 |
| T13 | `tests/image.test.ts`: 형식, 빈 파일, 10 MiB, 4096 px. 브라우저에서 실제 파일 입력으로도 확인 |

| T10 | `tests/github.test.ts`: mock fetch로 401/403/429/RATE_LIMITED/NOT_FOUND/GraphQL/5xx/네트워크/형식 오류, 토큰이 오류·로그·출력에 없는지, 입력 검증, 공개 JSON 필드 제한, 브라우저 로더(404·HTML fallback·깨진 JSON), 수집 스크립트 로직 |

| F12/F13 | `tests/studio.test.ts`: 최근접 실제 셀(결측은 null), smoothing 중에도 원래 높이에 놓이는 마커, 색 검증, 설정 저장·검증·저장소 장애 |

| T12 | `tests/export.test.ts`: PNG 헤더 판독, 빈 캡처 판정, 크기 프리셋·상한, 파일 이름. 브라우저에서 실제 `exportPng` 결과를 디코딩해 확인 |

개발 빌드에서는 `?sample=<preset>`으로 T04 형태를 브라우저에서 직접 볼 수 있다(프로덕션 빌드는 항상 기본 샘플).

## 실행 및 검증
- 단위 테스트: core/geometry 중심. DOM 또는 GPU를 불필요하게 요구하지 않는다.
- E2E: Playwright를 M1 브라우저 환경이 허용하면 도입. 페이지 로드, 오류 콘솔, 모드 선택, 카메라/높이 변경을 확인한다. 실제 시각적 정확성은 스크린샷 또는 수동 검토와 병행한다.
- 스크린샷 비교는 GPU/OS 차이로 인한 오탐을 고려해 허용 오차 및 고정 viewport, seed, camera를 사용한다.
- WebGL 소프트웨어 렌더링만 가능한 경우 환경을 기록하고 실제 GPU 검증으로 간주하지 않는다.
- CI: npm ci → typecheck → unit test → build. E2E는 별도 job 또는 후속 단계.
- 각 마일스톤 결과에는 실행 명령, 통과/실패 수, 환경, 미검증 사항을 명시한다.
