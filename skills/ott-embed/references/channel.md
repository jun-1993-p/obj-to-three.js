# 통로(통로 version 1)

조절기가 바뀐 값을 박스 밖으로 내보내는 길이다. `postMessage` 하나뿐이고, 값 자체를 싣는다(서버도 구성 코드도 없다). 고정 코드 `core/viewer.js`가 보내고, 화면 파일은 `ott.share()`·`ott.submit()`을 부르기만 한다([screen.md](screen.md)).

## 메시지

```js
{ type, version: 1, payload }
```

| type | 언제 |
| --- | --- |
| `ready` | 조절기가 뜨고 값이 정해졌을 때 한 번. 시작값을 맞춰 실제로 적용한 값을 담는다. |
| `change` | 슬라이더 조작이 끝났을 때(`ott.commit()`이 바뀐 것을 기록했을 때), 되돌리기·다시 하기, 마감 변경. 드래그 중(`ott.set`)에는 보내지 않는다. 바뀐 것이 없으면 보내지 않는다. |
| `share` | 공유 버튼(`ott.share()`) |
| `submit` | 보내기 버튼(`ott.submit()`). 설정 `screen.submit: false`면 보내지 않는다. |

`share`와 `submit`의 payload는 같다. 받는 쪽이 다르게 처리하라고 `type`만 다르다.

### payload

모든 메시지가 같은 모양이다.

```js
{
  itemId: 'ostrich-table',            // 설정 item.id(물체ID)
  unit: 'mm',                          // 설정 단위가 미정이면 null(값은 OBJ 단위)
  values: { <슬라이더 id>: 값, ... },  // 슬라이더의 잰 치수, 소수 넷째 자리
  finish: 'oak' | null,                // 마감 id, 마감이 없으면 null
  size: { w, d, h },                   // 전체 치수(폭·깊이·높이), 참고용
}
```

시점·분해 상태·되돌리기 기록은 싣지 않는다.

## 받는 쪽이 지킬 것

- `event.origin`이 조절기를 올린 곳인지 먼저 확인한다.
- `version`이 모르는 높은 번호면 처리하지 않는다. 모르는 필드는 무시한다.
- **`values`와 `finish`는 받는 쪽이 다시 검증해야 한다.** 메시지는 누구나 꾸며 보낼 수 있다. 범위·마감 목록을 서버에서 다시 본다. `size`는 믿지 않아도 된다(참고용).

## 조절기 주소 인자

부모가 조절기에 주는 것은 iframe 주소의 `#` 뒤 인자뿐이다. `k=v&k=v` 꼴이고 값은 `encodeURIComponent`로 싼다. 열린 뒤 부모가 보내는 메시지는 받지 않는다.

| 인자 | 뜻 |
| --- | --- |
| `origin` | 받는 쪽 origin 하나(`https://shop.example`, 포트 포함 가능). 대소문자·기본 포트·끝의 `/`는 정규화하고, 경로·질의·`#`가 붙으면 받지 않는다. 설정 JSON에 넣지 않는다(같은 폴더를 여러 사이트에 올릴 수 있다). |
| `values` | 시작값. 출력 `values`와 같은 모양의 JSON. 한계 밖은 가장 가까운 한계로 맞추고, 모르는 슬라이더 id와 수가 아닌 값은 무시한다. JSON이 아니면 통째로 무시하고 콘솔에 알린다. |
| `finish` | 시작 마감 id. 모르는 id면 무시한다(첫 마감). |
| `theme` | `light` 또는 `dark`. `:root[data-ott-theme]`로 건다. 다른 값은 무시한다. |
| `accent` | 강조색 `#rgb`·`#rrggbb`(`#`는 생략 가능). CSS 변수 `--ott-accent`로 건다. 다른 값은 무시한다. |

예:

```html
<iframe src="https://cdn.example/table/lib/index.html#origin=https://shop.example&theme=dark&accent=c0392b&values=%7B%22width%22%3A1200%7D&finish=walnut"
        allow="fullscreen" style="width:100%;min-height:600px;border:0"></iframe>
```

`origin=`과 테마를 채운 iframe 코드와 받는 예시 스크립트는 붙이기 마법사(`node core/ott.mjs embed`, `ott-embed` 스킬)가 써 준다.

## 보낼 곳

- iframe 안이면 `origin=`의 origin으로만 보낸다. 없거나 origin 꼴이 아니면(`*` 포함) 아무 데도 보내지 않고, view 안에 `.ott-notice[data-ott-hint]` 안내를 계속 두며 콘솔에 한 번 경고한다. `'*'`로는 보내지 않는다.
- 단독으로 열면(`parent === window`) 같은 메시지를 자기 창(`'/'`, 자기 origin)에 보낸다. 안내·경고는 없다. `ott-review`와 미리보기가 이렇게 받는다.

## 번호 규칙

`version`은 정수이고 처음은 1이다(`OTT.channel`). 화면 연결 약속 번호(`OTT.contract`)와 따로 센다. 같은 번호 안에서는 payload에 필드만 더한다. 필드를 지우거나 뜻을 바꾸거나 `type` 이름을 바꾸면 번호를 올린다. 고정 코드는 지금 번호만 보낸다.
