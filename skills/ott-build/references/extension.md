# 확장 변형과 확장 검사(약속 1)

구간과 내장 변형으로는 슬라이더 항목을 통과시킬 수 없을 때만 쓴다. 고정 코드(`core/`)는 고치지 않는다. 한계 계산·역산·노멀·화면은 계속 고정 코드가 맡는다. 근거: ADR-0001. 정확한 판정은 `node core/ott.mjs check`(파일을 읽어 원본 값에서 두 번 돌려 봄)와 `build.mjs verify`(슬라이더 세 점)가 한다. 이 문서와 검사기가 다르면 검사기를 따른다.

## 설정

```json
"extensions": [
  { "file": "ext/twist-leg.js", "parts": ["다리 1", "다리 2"], "params": { "turns": 0.5 } },
  { "file": "ext/notch.js", "pairs": [["선반", "손잡이"]] }
]
```

- `file`: `ext/<영문·숫자·_·->.js`. 이 밖의 경로는 읽지 않는다.
- `parts`: 확장 변형을 걸 파츠(원래 이름). 한 파츠에 확장 변형은 하나다.
- `pairs`: 확장 검사를 걸 파츠 쌍(원래 이름). 간섭용 상자로 겹칠 때만 불린다.
- `params`: 파일에 넘길 인자(자유). 같은 파일을 인자만 바꿔 여러 항목에 쓸 수 있다.
- `extensions`는 `build.mjs edit`으로만 고친다(설정 블록과 함께 바뀐다). 파일을 먼저 쓰고 항목을 더한다: 항목이 있는데 파일이 없으면 `check`가 오류를 낸다.

## 파일

classic 스크립트이고 `OTT.extension(def)`를 한 번만 부른다. 다른 파일·전역을 보지 않는다(파일마다 따로 돈다).

```js
OTT.extension({
  contract: 1,
  transform: function (part, ctx) {
    var out = ctx.base.slice();          // 기본 결과(구간 → 형상 유지·내장 변형)에서 출발
    var h = ctx.values.height;           // 슬라이더 값(mm)
    // ... out의 좌표를 고친다(OBJ 단위) ...
    return out;                          // part.positions와 같은 길이의 배열
  },
});
```

- `contract`: 약속 번호(정수). 고정 코드의 번호보다 높으면 멈춘다. 지금은 1.
- `transform(part, ctx)`: `parts`의 파츠마다 부른다.
  - `part = { name, positions, box }`: 원본 좌표(삼각형 꼭짓점을 펼친 `[x,y,z, ...]`, 수 9개가 면 하나), 원본 상자 `[[최소], [최대]]`.
  - `ctx = { values, defaults, params, base, parts }`: `values`(슬라이더 id → mm, 모든 슬라이더), `defaults`(원본 값), `params`(설정의 인자), `base`(이 파츠의 기본 결과), `parts`(파츠 이름 → `{ name, positions, box, base }`). 원본과 다른 파츠의 기본 결과는 고칠 수 없다(얼려 둠). 다른 확장의 결과는 보지 않는다.
  - 돌려주는 것: 새 좌표(`part.positions`와 같은 길이), 또는 새 면 `{ vertices: [x,y,z, ...], faces: [[i,j,k], ...] }`.
- `overlap(a, b, ctx)`: `pairs`의 두 파츠가 상자로 겹칠 때만 부른다. `a, b = { name, positions(지금 변형 결과), box }`, `ctx = { values, defaults, params }`. 참이면 간섭이다(한계가 그 값 앞에서 멈춘다).
- 같은 입력에 같은 답을 낸다(난수·시각·바깥 상태 금지). 엔진이 한계를 찾으려고 여러 번 부르고, 검사기가 두 번 돌려 견준다.
- 예외·숫자 아닌 값·길이가 다른 배열은 오류다. 한계 계산은 그 값 앞에서 멈추고, 검사는 파일 이름과 함께 알린다.
- 형상 유지(`keep`) 파츠에 걸면 그 축으로 늘어나지 않아야 한다(검사가 본다).

## 사례에서 출발하기

`config.json`의 `cases`에 `use`(그대로 쓰기)로 고른 사례가 있으면 `~/.ott/cases/<이름>/transform.js`를 `ext/`로 복사해 출발점으로 쓴다(이름은 `ext/` 규칙에 맞게, `params`는 이 OBJ에 맞게). `refer`(참고만)는 읽기만 하고 새로 쓴다. `skip`은 보지 않는다. 이미 사람이 고른 것이라 다시 묻지 않는다. 전역 `cases/`를 프로젝트나 저장소에 통째로 복사하지 않는다(상품 정보가 남아 있다).
