# 코딩 표준

리뷰(`code-review`의 Standards 축)가 읽는 판단 기준이다. 기계로 잡을 수 있는 것은 여기 적지 않고 시험이나 CI로 잡는다.
결정의 근거는 `docs/adr/`, 실행 환경과 출력 형식은 `.scratch/obj-to-threejs-skills/spec.md`의 Implementation Decisions·Testing Decisions를 따른다.

## 브라우저 고정 코드(`core/viewer.js` 등)

- 입력·드래그·`emit`처럼 자주 도는 경로에서 만든 three.js 자원(geometry, material, texture)은 버릴 때 `dispose`한다. 왜: 버리지 않으면 드래그마다 GPU 메모리가 쌓인다.
- 화면과 통로에 함께 나가는 값(`unit`, `size`, `itemId` 등)은 한 함수에서 만들고 양쪽이 그것을 쓴다. 왜: 두 곳에서 따로 만들면 경계 조건(단위 미정 등)에서 값이 갈라진다.
- 사용자가 만든 상태(움직인 시점, 고른 마감)는 크기 변화 같은 자동 동작이 덮어쓰지 않는다. 왜: 화면이 사용자의 조작을 되돌리면 고장으로 보인다.
