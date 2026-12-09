# ott-plan이 쓰는 config.json 항목

정확한 판정은 `node core/ott.mjs check`가 한다. 이 문서와 검사기가 다르면 검사기를 따른다. 좌표·늘이는 양은 OBJ 단위, 슬라이더 값·범위는 mm다.

```json
{
  "instruction": "높이와 폭만 조절",
  "model": { "unit": "cm", "up": "z", "front": 0 },
  "parts": {
    "본체3": { "role": "다리 1", "box": [[x0, y0, z0], [x1, y1, z1]], "keep": "xyz", "anchor": [x, y, z], "hitboxes": [[[...], [...]]] }
  },
  "bands": {
    "height": { "axis": "z", "range": [10, 30], "grow": "height", "moves": "after", "label": "다리 가운데" }
  },
  "builtins": [{ "use": "quadrant-affine", "part": "...", "points": [{ "a": [...], "b": [...], "c": [...] }] }],
  "sliders": {
    "height": {
      "label": "높이", "measure": { "axis": "z", "from": 0, "to": 85 }, "adjust": "height",
      "also": [{ "measure": { ... }, "adjust": "..." }],
      "min": 700, "max": 1100, "step": 10, "thickness": false
    }
  },
  "follows": { "rail": { "label": "가로대 길이", "measure": { "axis": "x", "from": -39, "to": 39 } } },
  "rules": [{ "kind": "inside", "part": "...", "of": "...", "axis": "x" }],
  "cases": { "twist-leg": "use" },
  "layout": { "from": "skill", "changes": ["슬라이더 패널을 왼쪽에 둔다."] },
  "screen": { "partList": false, "submit": true },
  "marks": {
    "/model/unit": { "open": "높이 85가 cm면 의자 높이로 맞아요.", "options": ["cm", "mm"] },
    "/parts/본체3/role": { "open": "네 귀퉁이 기둥이라 다리로 봤어요.", "options": ["다리", "기둥"], "group": "legs" },
    "/sliders/top/min": { "user": { "q": "상판을 원본보다 얇게 해도 돼요?", "a": "15mm까지 돼요" } }
  }
}
```

- `parts.<원래 이름>`: `role`(역할 이름), `box`(`facts`의 상자), 선택 `keep`(유지할 축 글자)·`anchor`(유지 기준점)·`hitboxes`(속 빈 파츠의 간섭 상자 목록).
- `bands.<id>`: `axis`, `range`(시작 ≤ 끝, 폭 0은 면이 없는 빈 곳에만), `grow`(같은 이름은 같은 양), `moves`(`after`·`both`·`before`: 늘어날 때 밀려나는 쪽), `label`(한계 원인으로 보일 이름).
- `sliders.<id>`: `label`, `measure`(잰 치수), `adjust`(조절할 늘이는 양, 슬라이더마다 다름), 선택 `also`(연동), `min`·`max`(바깥 범위), `step`, `thickness`(두께: `min`을 생략하면 원본이 하한).
- `follows.<id>`: 따라 바뀌는 치수. 슬라이더가 아니고 화면에 보이기만 한다.
- `cases.<사례 이름>`: `use`(그대로 쓰기)·`refer`(참고만)·`skip`(안 쓰기). `case` 명령만 쓰고, `marks`의 `/cases/<이름>`에 사람이 정한 값으로 남는다.
- `layout`: `from`(출발점: `skill` 스킬 기본값, `global` 전역 `~/.ott/screen/`), `changes`(출발점에서 바꾼 점을 확인할 수 있는 문장, 그대로면 `[]`. `ott-build`가 `screen/`에 반영한다). 기본값을 그대로 둬도 적고 미정으로 표시하지 않는다. `screen`: `partList`(파츠 목록, 기본 `false`), `submit`(보내기 버튼, 기본 `true`). 둘 다 `layout` 명령만 쓴다(`merge`는 추측에 있어도 쓰지 않는다).
- `plan`: `lines`(지시 원문의 줄마다 `{ "text": 그 줄, "where": 반영한 곳 또는 정한 대안 }`. 추측에 담아 `merge`한다), `effects`(사람이 확인한 부수 효과 표의 지문. `/plan/effects` 답의 `value`로 `answer`가 쓴다), `done`(완료 표시. `finish`만 쓴다).
- `marks.<JSON 경로>`: `open`(미정 이유) 또는 `user`(사람이 정함: `{ "q", "a" }`, `ott-edit`이 고친 값은 `"by": "ott-edit"`도 붙는다) 중 하나. 미정에는 선택 `options`(후보, 카드에 3개까지. 값 그대로이거나, 목록·객체 값이면 `{ "label", "value" }`), `group`(한 카드로 묶음), `q`(카드 질문, 없으면 경로로 만듦)를 붙인다. 진행 상태에는 쓰지 않는다.
