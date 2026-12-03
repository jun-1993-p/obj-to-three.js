# 06: 확장 변형과 확장 검사 계약

**What to build:** `ext/`의 classic 스크립트가 `OTT.extension({contract:1, transform(part, ctx)})`로 등록하는 확장 변형과, 같은 형식의 `overlap(a, b, ctx)` 확장 검사를 엔진이 부른다. `part`·`ctx`로 모든 파츠의 원본과 기본 결과를 읽을 수 있고, 새 좌표 또는 새 좌표와 새 면을 돌려줄 수 있다. 예외·형식 오류·숫자 아닌 값이 나오면 마지막 멀쩡한 값에서 멈추고 오류에 파일 이름을 보인다. 스펙 사용자 스토리 62, 67, 68. 인자·반환의 정확한 이름은 이 티켓에서 확정하고 스펙 열린 결정에도 반영한다. ADR-0001.

**Blocked by:** 04 한계 자동 계산, 05 형상 유지, 내장 변형, 노멀

**Status:** resolved

- [x] 합성 확장 변형(좌표만 바꾸는 것, 새 면을 만드는 것)이 변형 결과에 반영되고 한계 계산·역산·노멀이 그대로 동작한다. — `tests/extension.test.mjs`
- [x] 확장 검사 `overlap`이 상자가 겹칠 때만 불리고 간섭 한계에 반영된다.
- [x] 예외·좌표 수 불일치·숫자 아닌 값·면 형식 오류가 마지막 멀쩡한 값에서 멈추며 오류에 파일 이름이 나온다.
- [x] 확장은 같은 입력에 같은 답을 내야 하고, 어긋나면 `review`가 잡을 수 있게 두 번 실행 비교 훅이 있다.
- [x] 약속 번호(`contract`)가 높으면 알리고 멈춘다.

## 구현 메모

- 확장 파일 `ext/<영문 이름>.js`는 classic 스크립트이고 `OTT.extension(def)`를 한 번 부른다. `def = { contract, transform?(part, ctx), overlap?(a, b, ctx) }`. 엔진은 확장 묶음 `exts = { [설정의 file]: def }`를 받는다: `deform(config, model, values, exts)`, `limits(…, values, exts)`, `clampValues(…, values, exts)`.
- 설정: `extensions: [{ file, parts?, pairs?, params? }]`. `parts`의 파츠마다 `transform`, `pairs`(`[["파츠", "파츠"], …]`)의 쌍마다 `overlap`. 한 파츠에 확장 변형 하나, 한 쌍에 확장 검사 하나. `params`는 `{ }`. 형상 유지·내장 변형 파츠에도 걸 수 있다(그 결과가 `base`).
- `transform(part, ctx)`: `part = { name, positions, box }`(원본, 삼각형 꼭짓점을 펼친 좌표라 9개 수가 면 하나), `ctx = { values, defaults, params, base, parts }`. `values`는 모든 슬라이더 값(mm), `defaults`는 원본 값, `base`는 이 파츠의 기본 결과(고쳐서 돌려줘도 됨), `parts`는 파츠 이름 → `{ name, positions, box, base }`(모든 파츠의 원본·기본 결과, `base`는 읽을 때 계산). 원본·`parts`·`params`는 얼려 둔다.
- 반환: 같은 길이의 새 좌표 배열(typed array도 됨), 또는 새 면 `{ vertices: [x,y,z,…], faces: [[i,j,k], …] }`(삼각형만, 번호는 0부터).
- `overlap(a, b, ctx)`: `a, b = { name, positions(지금 변형 결과), box }`(설정의 쌍 순서), `ctx = { values, defaults, params }`, 답은 참/거짓. 간섭용 상자가 겹칠 때만 부른다. 상자가 원래 겹쳐 있던 쌍도 확장 검사가 원본 값에서 "안 겹침"이라고 하면 간섭을 본다.
- 오류(예외, 좌표 수 다름, 숫자 아님·문자열, 면 형식, 반환 없음, 참/거짓 아님, 등록 안 됨, 약속 번호 높음)는 `ExtensionError`(`file`, 메시지는 `ext/x.js: (파츠 '…') …`). `deform`은 던지고, 한계는 막은 원인 `{ kind: 'ext', label: '확장 오류: …', file }`로 보아 마지막 멀쩡한 값에서 멈춘다(`clampValues`도). 약속 번호가 높으면 원본 값부터 막혀 슬라이더가 움직이지 않는다.
- 약속 번호 `EXTENSION_CONTRACT = 1`. `extensionProblem(def)`가 쓸 수 없는 이유를 돌려준다.
- 두 번 실행 비교 훅: `extensionTrial(config, model, values, exts)` → `[{ file, kind: 'differs' | 'error', msg }]`. 확장 변형은 파츠마다, 확장 검사는 쌍마다(상자와 상관없이) 따로 두 번 불러 견준다. 변형이 오류를 내거나 어긋난 파츠의 확장 검사는 같은 원인을 다시 알리므로 건너뛴다. 08(`review`)이 값마다 부른다.
- Node 로더 `core/ext-load.mjs`의 `loadExtensions(dir, config)` → `{ exts, errors: [{ file, path, msg }] }`. 파일마다 따로 된 `vm` 문맥에서 돌린다. `ext/<영문 이름>.js`(엔진의 `EXTENSION_FILE`)가 아닌 경로는 읽지도 돌리지도 않는다(경로 오류는 `check`가 알린다). 파일 없음·문법/실행 오류·등록 안 함·두 번 등록·약속 번호 문제를 알린다.
- `check`: `extensions` 모양(파일 경로, 없는 파츠, 한 파츠 두 확장, 쌍 모양·중복, parts/pairs 없음, params 모양), 로더 오류, 필요한 함수 없음, 원본 값에서 `extensionTrial`(오류·두 번 실행 어긋남)을 `[오류]`로 낸다.
- 한계: 확장 변형 파츠는 매 값마다 확장 결과 전체로 상자를 만든다. 간섭용 상자가 있으면 원본 꼭짓점 번호로 고르고, 새 면(`{ vertices, faces }`)을 돌려주면 결과 전체 상자를 쓴다.

## 남긴 것

- 브라우저에서 `OTT.extension`을 받아 파일 이름(`document.currentScript`)과 묶는 일은 09(뷰어)·10(연결 약속)이 한다. 엔진은 `exts` 묶음만 받는다.
- 화면이 "마지막 멀쩡한 결과"를 붙잡아 두는 일도 09가 한다(`deform`이 던지면 이전 결과 유지).
- 확장 변형은 선형이 아닐 수 있어 한계 탐색 걸음 수 어림(양 끝 이동 거리)이 얇은 파츠를 지나칠 수 있다.
- 확장 변형 파츠는 한계 계산 때 값마다 확장을 부르므로 무거운 확장은 느리다(큰 OBJ 성능은 스펙 범위 밖).
- 로더의 `vm`은 읽을 때만 시간 제한(5초)이 있다. `transform`·`overlap`이 끝나지 않으면 막지 못한다.
- 꼭짓점 수가 달라져도 형상 비교가 안 깨지는지는 08(`review`)이 본다.
- 상자가 원래 겹쳐 있던 두 파츠도 확장 검사가 원본 값에서 "안 겹침"이라고 하면 간섭을 본다(속 빈 파츠·비스듬한 파츠가 확장 검사를 쓰는 이유, 스토리 66). 계약 17번에는 없던 해석이라 적어 둔다.
- `part`의 면은 펼친 삼각형 좌표뿐이고 OBJ의 꼭짓점 공유(면 번호)는 주지 않는다. 용접된 모서리를 알아야 하는 확장이 나오면 약속에 추가한다(같은 번호 안에서 추가).
- `vm`은 보안 경계가 아니다. 확장 파일은 프로젝트의 AI가 쓴 코드로 믿는다.
- "약속 번호"는 `GLOSSARY.md`에 없다(연결 약속만 있다). 용어 정리 때 넣는다.
