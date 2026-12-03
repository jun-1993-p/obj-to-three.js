# 화면 파일과 연결 약속(약속 1)

화면은 프로젝트 `screen/`의 HTML·CSS·JS(classic 스크립트, 빌드 없음)다. 기본 레이아웃(D안)도 같은 약속만 쓰는 화면 파일이다. 근거: ADR-0002.

## 파일과 조립

- `node core/ott.mjs build`는 `screen/`이 없을 때만 기본 레이아웃(`core/screen-default/`)을 `screen/`으로 복사하고 알린다. 있으면 건드리지 않는다. 전역 `~/.ott/screen/`(ADR-0003)은 아직 보지 않는다(skill-build 16).
- `screen/`의 파일은 `lib/` 바로 아래로 복사된다. `lib/index.html`은 `screen/index.html`에서 `<!-- ott:core -->` 자리를 고정 코드 `<script>`(`three.min.js`, `engine.js`, `viewer.js`, `model.js`, `config.js`, 설정의 확장 파일 순서, `charset="utf-8"`)로 바꾼 것이다.
- `screen/index.html`이 없거나, 그 자리가 없거나 둘 이상이거나, 화면 파일이 고정 코드가 쓰는 이름(`three.min.js`, `engine.js`, `viewer.js`, `model.js`, `config.js`, `ott-build.json`, `ext`)을 쓰면 `[오류]`이고 `lib/`를 만들지 않는다.
- 화면 스크립트는 `<!-- ott:core -->` 뒤에 둔다. 그때 문서의 요소와 확장이 이미 읽혀 있으므로 `OTT.start`를 바로 부른다.

## 시작

```js
var ott = OTT.start({ contract: 1, view: document.getElementById('view') });
```

- `contract`: 화면이 쓰는 약속 번호. 고정 코드의 번호(`OTT.contract`)보다 높으면 안내를 보이고 예외를 던져 멈춘다(3D를 그리지 않는다). 번호가 없거나 정수가 아니어도 멈춘다.
- `view`: 3D를 그릴 요소 하나. 고정 코드가 그 안 맨 앞에 `canvas`와 이름표 층(`.ott-dims`)을 넣는다. `view`의 CSS 배경이 3D 배경이다(캔버스는 투명).
- 한 페이지에서 한 번만 부른다. WebGL 2가 없거나 `model.js`·`config.js`가 없을 때도 안내 후 멈춘다(`.ott-notice`).

## `ott` 객체

| 구분 | 이름 | 하는 일 |
| --- | --- | --- |
| 읽기 | `state()` | 지금 상태(아래) |
| | `subscribe(f)` | `f(state)`를 바로 한 번, 그 뒤 바뀔 때마다 부른다. 돌려준 함수로 끊는다. |
| 바꾸기 | `set(id, v)` | 슬라이더 값(mm)을 한계 안으로 맞춰 바꾸고 맞춘 값을 돌려준다. 지금 조절하는 슬라이더가 된다. 되돌리기 기록은 남기지 않는다(드래그 중). |
| | `commit()` | 지금 값을 되돌리기 기록에 남긴다(조작 끝). 바뀐 것이 있으면 `true`. |
| | `setActive(id \| null)` | 지금 조절하는 슬라이더를 고른다. |
| | `setFinish(id)` | 마감을 바꾸고 기록에 남긴다. 모르는 id면 `false`. |
| | `highlight(name \| null)` | 파츠(원래 이름) 하나를 강조한다. |
| 버튼 동작 | `undo()`, `redo()` | 되돌리기·다시 하기. 움직였으면 `true`. |
| | `resetView()` | 시점을 처음으로. |
| | `setExploded(on)` | 분해(`true`)·조립(`false`). 바뀌었으면 `true`. 아래 '분해'. |
| | `fullscreen()` | 전체 화면 켜기·끄기(문서 전체). |
| | `share()`, `submit()` | 지금 값의 payload `{ itemId, unit, values, finish, size }`를 통로로 보내고(`share`·`submit` 메시지) 돌려준다. `submit()`은 설정에서 끈 경우 보내지 않고 `null`. 통로 형식은 [channel.md](channel.md). |
| 3D | `setInsets({ top, right, bottom, left })` | 화면이 3D를 덮는 폭(px). 물체가 덮이지 않은 곳 가운데에 오게 시야를 민다. 사용자가 시점을 움직인 뒤에는 거리를 다시 잡지 않는다(`resetView`까지). |
| | `dimensions({ show, text, onClick })` | 치수 이름표(아래). |
| | `three` | `{ THREE, scene, camera, overlay, render() }`. `overlay`(월드 좌표 그룹)에만 덧그린다. 보장 밖. |
| | `contract` | 고정 코드의 약속 번호. |

### `state()`

```js
{
  contract: 1,
  item: { id, name },
  unit: 'mm',            // 값의 단위. 설정 단위가 미정이면 null(값은 OBJ 단위)
  sliders: [{
    id, label, value, step,
    outer: { min, max }, // 설정의 바깥 범위(두께 슬라이더의 min 생략은 원본)
    min, max,            // 지금 갈 수 있는 한계(다른 슬라이더 값 기준)
    minWhy, maxWhy,      // 그 끝을 막은 원인 { kind, label } 또는 null.
                         // kind: range(바깥 범위) | thickness | band | hit | rule | solve
  }],
  size: { w, d, h },     // 전체 치수(폭·깊이·높이, 화면 기준 x·z·y)
  finishes: [{ id, label, color }], finish,   // 마감이 없으면 [] 과 null. 설정은 finishes: [{ id, label, color?, roughness?, metalness? }]
  parts: [{ name, role }], highlight,
  active, exploded, canExplode, canUndo, canRedo, fullscreen,   // canExplode: 파츠가 둘 이상일 때만 true
  options: { partList, submit },               // 설정 screen.partList(기본 false), screen.submit(기본 true)
}
```

값은 소수 넷째 자리로 반올림한다. 드래그 중에는 다른 슬라이더의 `min`·`max`를 조금 늦게(약 60ms) 다시 재고, 다 재면 다시 알린다.

### 치수 이름표

고정 코드가 만들고 위치를 잡는다. 화면은 모양(CSS `.ott-dim`, 지금 조절하는 것은 `[data-active]`), 보일 것, 글자, 클릭만 정한다. 선 색은 이름표의 글자색을 따른다.

- 치수 `d = { id, kind, label, value, active }`. `id`는 전체 치수 `size.w`·`size.d`·`size.h`와 슬라이더 id.
- `show`: id 배열 또는 `(d, state) => 참/거짓`. 기본은 전체 치수 셋.
- `text(d, state)`: 이름표 글자. 기본은 값의 정수.
- `onClick(d, state)`: 누를 때. 없으면 슬라이더 이름표는 `setActive`.
- 이름표는 `<button class="ott-dim" data-ott-dim="<id>">`이고 `.ott-dims` 층 안에 있다.

### 분해

- 분해하면 파츠마다 가장 납작하게 눕는 방향(상자의 가장 얇은 축이 위)으로 돌려 바닥에 겹치지 않게 늘어놓고, 시점을 위에서 내려다보는 곳으로 옮긴다(약 1.4초). 배치는 엔진의 `explodeLayout`이 정하고 같은 모델·값이면 같은 배치다. 비스듬하거나 굽은 파츠도 상자로만 본다.
- 조립하면 파츠와 시점이 분해 직전 자리로 돌아온다. 치수선은 분해하는 순간 숨고 조립이 끝나면 다시 보인다.
- 분해 중 값을 바꾸면 바뀐 모양으로 다시 늘어놓는다(시점은 그대로). `size`는 늘 조립한 모양의 치수다. `resetView()`는 분해 중이면 위에서 내려다보는 시점으로 간다.
- 파츠가 하나(합쳐진 바디)면 `setExploded(true)`는 `false`를 돌려주고 아무것도 옮기지 않으며, 고정 코드가 view 안에 잠깐(약 3초) `.ott-notice[data-ott-brief]` 알림을 보인다. 화면은 `canExplode`로 버튼 모양을 정한다. (skill-build 10의 `setExploded`는 상태만 바꾸고 배치가 없었으므로 이 거절은 뜻 변경이 아니라 첫 정의로 보고 번호를 올리지 않았다.)
- 그리기 프레임이 멈춘 곳(숨은 탭 등)에서도 약 1.4초 뒤에는 끝 자리에 닿는다.

## 화면이 지킬 것

- 값을 보여 주는 곳에 `data-ott-value="<슬라이더 id>"`를 붙인다(`ott-review`가 비교한다).
- `ott` 밖의 것(`OTT_ENGINE`, `OTT_CONFIG`, `OTT_MODEL`, `THREE`)과 외부 통신을 쓰지 않는다. 장면은 `ott.three.overlay`에만 더한다.
- 테마는 `:root[data-ott-theme="dark"]`, 강조색은 CSS 변수 `--ott-accent`로 받는다. 고정 코드가 iframe 주소 인자(`#theme=`, `#accent=`)로 화면 스크립트보다 먼저 채운다([channel.md](channel.md)).
- 값을 내보내는 것은 `share()`·`submit()`뿐이다. `ready`·`change`는 고정 코드가 알아서 보낸다.

## 번호 규칙

같은 번호 안에서는 추가만 한다. 이름을 지우거나 뜻을 바꾸면 번호를 올린다. `ott-` 클래스(`.ott-dim`, `.ott-dims`, `.ott-notice`)와 `data-ott-dim`·`data-ott-brief`·`data-ott-hint` 속성도 약속에 들어간다. `.ott-notice`는 멈출 때의 안내(view를 덮어도 된다), `.ott-notice[data-ott-brief]`는 잠깐 보이는 알림(덮지 않게 둔다), `.ott-notice[data-ott-hint]`는 계속 보이는 안내(덮지 않게 둔다, 예: iframe 주소에 `origin=`이 없어 값을 보내지 않음)다. 통로 `version`(`OTT.channel`)은 이 약속 번호와 따로 센다. `ott.three`는 보장하지 않는다.
