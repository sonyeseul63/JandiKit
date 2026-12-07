# AGENTS.md — JandiKit (구 wavesll)

## 작업 규칙
- 작업 전 `docs/01-project-overview.md`부터 `07-implementation-plan.md`까지 읽는다. 요구사항과 인수조건을 기준으로 구현한다.
- TypeScript strict, Vue 3 + Vite, Three.js를 사용한다. core와 renderer는 Vue에 의존하지 않는다.
- 첫 작업은 M1만 수행한다. 이후 단계는 사용자 승인 없이 구현하지 않는다.
- 기존 파일과 Git 변경사항을 확인하고 사용자 변경사항을 덮어쓰지 않는다. 의존성 버전은 설치 환경과 호환되는 안정 버전으로 선택하고 lockfile을 커밋 대상으로 유지한다.
- 실제 기여 데이터와 샘플 데이터를 명확히 구분한다. 비밀 토큰은 브라우저 번들, 로그, 저장소에 넣지 않는다.
- Geometry, Material, Texture, Controls, Renderer의 소유권과 dispose 시점을 명시한다. 모드 전환마다 공유 Geometry를 폐기하지 않는다.
- 변경 후 typecheck, unit test, build를 실행한다. 브라우저 검증은 실제 실행 가능할 때 수행하고 미실행이면 명시한다. WebGL 실패를 성공으로 보고하지 않는다.
- 범위 변경이나 설계 변경은 문서에 근거와 함께 기록한다. 외부 서비스 배포, push, npm publish는 별도 승인 없이 수행하지 않는다.

## 첫 작업 지시
1. 현재 레포 및 Node/npm 환경을 확인한다.
2. 문서와 기존 코드의 충돌을 확인하고 필요한 경우 최소 변경안을 설명한다.
3. Vue 3 + Vite + TS + Three.js 초기화 및 M1 구현.
4. 샘플 데이터로 Points, Wireframe, Surface 전환, OrbitControls, 높이 조절을 검증한다.
5. 변경 파일, 실행 명령, 테스트 결과, 미해결 사항을 보고한다.
