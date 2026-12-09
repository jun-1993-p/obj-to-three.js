# 화면 파일과 연결 약속(약속 1)

화면은 프로젝트 `screen/`의 HTML·CSS·JS(classic 스크립트, 빌드 없음)다. 기본 레이아웃(D안)도 같은 약속만 쓰는 화면 파일이다. 근거: ADR-0002.

## 파일과 조립

- `node core/ott.mjs build`는 `screen/`이 없을 때만 기본 레이아웃을 `screen/`으로 복사하고 알린다. 있으면 건드리지 않는다. 원본은 전역 `~/.ott/screen/`(ADR-0003, `ott-plan`이 사람이 원할 때 저장)이 쓸 수 있으면 그것이고, 아니면 스킬 기본값(`core/screen-default/`)이다. 전역 화면에 `index.html`이나 `<!-- ott:core -->` 자리가 없거나, 화면 스크립트의 `OTT.start({ contract })` 번호를 못 찾거나 고정 코드와 다르면 알리고 스킬 기본값을 쓴다(skill-build 16). `build --preview`는 같은 조립을 `lib/` 대신 `plan-preview/`에 한다(`ott-plan`의 예시 화면).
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

## 화면 상수(`screen/consts.js`)

화면 코드에 박히는 리터럴(버튼 선택지 값과 개수, 시작값, 색, 문구 등)은 처음부터 `screen/consts.js`에 떼어 둔다. `ott-edit`이 코드를 건드리지 않고 이 값만 고친다. 값은 이 파일 한 곳에만 있다: `ott-plan`은 읽기만 하고(계획과 부딪히면 사람에게 물어 `layout.changes`에 적는다), `ott-build`·`ott-review`는 이미 있는 값을 명세가 바꾸라고 하지 않으면 그대로 둔다(사람이 `ott-edit`으로 고친 값이다).

```js
SCREEN_CONSTS = {
  "thickness": [15, 18, 24],
  "accentColor": "#2b5fb4"
};
```

- 파일 내용은 `SCREEN_CONSTS = { ... };` 한 문장이고, 중괄호 안은 JSON(리터럴만, 키는 큰따옴표)이다. 주석이나 다른 문장을 두지 않는다. 화면이 `file://`에서도 열려야 해서 JSON 파일을 불러오지 않는다.
- `screen/index.html`이 `screen.js`보다 먼저 `<script src="consts.js"></script>`로 읽고, `screen.js`는 `SCREEN_CONSTS`를 읽기만 한다(바꾸지 않는다).
- `config.json`에 이미 있는 값(슬라이더 이름·바깥 범위·간격, 마감 이름·색)은 두지 않는다. 같은 값이 두 곳에 있으면 어긋난다. 화면은 그 값을 `ott.state()`에서 읽는다.
- 슬라이더 id를 키로 한 숫자 목록은 그 슬라이더의 선택지(mm)로 보고, 바깥 범위 안이어야 한다(두께 슬라이더처럼 `min`·`max`를 생략했으면 원본 치수).
- 기본 레이아웃에는 빈 `SCREEN_CONSTS = {};`와 읽는 자리가 있다.
- `build`와 `review`가 이 파일을 본다: 모양이 틀리거나 선택지가 바깥 범위 밖이면 `[오류]`(`build`는 `lib/`를 만들지 않는다). 파일이 없으면 보지 않는다.

## `review`의 화면 검사

`node core/ott.mjs review`가 위 약속을 본다(`core/screen-review.mjs`).

- 정적 검사(늘): `screen/`의 JS·HTML·CSS에서 `ott` 밖의 것(`OTT_ENGINE`·`OTT_CONFIG`·`OTT_MODEL`·`THREE`·`OTT.start` 밖의 `OTT.*`), `three.overlay` 밖의 장면 변경(`three.scene`·`three.camera`, `scene.add` 등), 외부 통신(`fetch`·`XMLHttpRequest`·`postMessage` 등, 밖을 가리키는 주소)을 파일·줄과 함께 `[알림]`한다. 글자만 보므로 막지 않는다. `ott.three.THREE`는 알리지 않는다.
- 브라우저 검사(헤드리스 Chrome/Edge가 있을 때, `OTT_BROWSER`로 경로 지정): `lib/`를 임시 폴더에 복사해 로컬 http로 열고 항목마다 `통과`·`실패`·`확인 못 함`을 `화면 <항목>: <결과>` 줄로 낸다. 실패는 `[오류]`(종료 상태 1)다.
  - `값 표시`: 360×600과 1280×800에서 슬라이더마다 `data-ott-value`가 있고 보이는지.
  - `값·통로`: 1280×800에서 슬라이더마다 최솟값·가운데·최댓값(Node 엔진이 원본 값에서 잰 한계)과 한계 너머 1mm를 `ott.set`·`commit`으로 넣고, 보이는 값(표시 글의 첫 숫자를 mm로 읽음, 0.5mm까지 반올림 허용)과 통로로 나간 값·`itemId`·`unit`(mm)이 기준과 같은지. 너머는 한계로 맞춰져야 하고, 값이 바뀌었는데 메시지가 나가지 않으면 실패다.
  - `360×600`·`넓은 화면`: 스크립트 오류, 고정 코드가 멈춘 안내, 3D 캔버스 크기, 가로 넘침.
  - 스크린샷: 모든 슬라이더를 최솟값·최댓값으로 둔 화면(`#values=`)을 두 크기로 찍어 임시 폴더 경로를 `스크린샷 …: <경로>`로 낸다. 깨졌는지는 AI가 보고 판정한다.
- 브라우저나 `lib/`가 없거나 설정 검사 오류가 있으면 `확인 못 함`이고 실패가 아니다. `lib/`를 만든 뒤 화면 파일이 바뀌었으면 옛 화면으로 봤다고 알린다.

## 번호 규칙

같은 번호 안에서는 추가만 한다. 이름을 지우거나 뜻을 바꾸면 번호를 올린다. `ott-` 클래스(`.ott-dim`, `.ott-dims`, `.ott-notice`)와 `data-ott-dim`·`data-ott-brief`·`data-ott-hint` 속성도 약속에 들어간다. `.ott-notice`는 멈출 때의 안내(view를 덮어도 된다), `.ott-notice[data-ott-brief]`는 잠깐 보이는 알림(덮지 않게 둔다), `.ott-notice[data-ott-hint]`는 계속 보이는 안내(덮지 않게 둔다, 예: iframe 주소에 `origin=`이 없어 값을 보내지 않음)다. 통로 `version`(`OTT.channel`)은 이 약속 번호와 따로 센다. `ott.three`는 보장하지 않는다.
