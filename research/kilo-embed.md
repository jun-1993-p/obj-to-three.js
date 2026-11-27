# kilo.nl 조절기의 삽입·값 전달 방식 조사

조사일: 2026-11-27
대상: https://www.kilo.nl/product/kilonewton/?productId=KILONEWTON&configurationKey=8defb733c725b12ac884672aeec6843b&subSection=GENERAL_GROUP&lang=en

표기: **[확인]** = 페이지 HTML, 번들 JS, API 응답, 공식 문서에서 직접 봄. **[추정]** = 확인한 사실에서 끌어낸 해석.

## 요약

- kilo.nl의 조절기는 **iframe이 아니다.** WordPress/WooCommerce 상품 페이지에 빈 `div`를 두고, 외부 JS 번들이 그 안에 React + react-three-fiber(three.js) 앱을 직접 마운트한다. 만든 곳은 Salsita(외부 SaaS 겸 에이전시)다.
- `configurationKey`는 **서버에 저장된 구성 레코드의 키**다. 내용은 `{productId, spicyRoot: {width, length, surfaceColor}}` 같은 작은 JSON이다. URL에 값이 들어 있는 게 아니라 키만 들어 있다.
- 장바구니로 넘길 때는 **키만 보낸다.** 조절기가 WordPress `admin-ajax.php`에 `action=salsita_configurator_add_to_cart` + `configurationKey` + `configurationProduct`를 POST한다. 서버(플러그인)가 키로 구성을 조회해서 가격과 장바구니 항목을 만든다고 보는 게 자연스럽다 [추정].
- 상용 조절기의 삽입 방식은 크게 두 갈래다. (1) **iframe + postMessage**: Zakeke, Expivi, Roomle, Sketchfab. (2) **호스트 DOM에 JS SDK 직접 렌더**: Threekit, kilo/Salsita. 어느 쪽이든 "구성 ID(서버 저장) + 이벤트(장바구니 버튼, 가격 변경)" 조합이 표준이다.

## 1. kilo.nl: 어떻게 들어가 있나

### 1.1 호스트 페이지 [확인]

상품 페이지 HTML(위 URL을 curl로 받은 것)에 다음이 있다.

```html
<div id="salsita-configurator-root" data-configuration-product="KILONEWTON" data-language="en">
  <span id="configurator-placeholder">Something beautiful is loading here.<br />Please wait a second.</span>
</div>
```

```js
var salsitaConfigurator = {"ajaxUrl":"https://www.kilo.nl/wp-admin/admin-ajax.php","cartUrl":"https://www.kilo.nl/cart/", ...};
```

이어서 인라인 스크립트가 `fetch('https://configurator-router.salsita.co/wwwkilonl')`를 부르고, 응답 URL을 `<script>`로 붙인다. WordPress 플러그인 이름은 `wp-content/plugins/salsita-configurator/`다.

- 상품 식별자와 언어는 `div`의 `data-*` 속성으로 넘긴다.
- 장바구니 엔드포인트와 장바구니 페이지 URL은 전역 객체 `window.salsitaConfigurator`로 넘긴다.

### 1.2 로더 → 번들 [확인]

`https://configurator-router.salsita.co/wwwkilonl`은 JS를 돌려준다. 이 JS는 `https://dashboard.kilo.nl/994.js`, `296.js`, `231.js`, `configurator.js`를 `<script>`로 붙인다. 번들은 고객사 서브도메인(`dashboard.kilo.nl`)에서 서빙된다. 라우터는 사이트별로 어느 빌드를 실을지 고르는 간접 계층이다 [추정].

번들 안에서 확인한 것:
- `WebGLRenderer`, `https://docs.pmnd.rs/react-three-fiber/...`, `three.js/pull/23228` 문자열이 있다. 즉 React + react-three-fiber + three.js다.
- `salsita-configurator-root`를 찾아 `render(...)`한다. `configurator.js`는 `cartUrl`과 `ajaxUrl` 전역값이 있을 때만 마운트한다.
- `api.sanity.io`, `cdn.sanity.io` 문자열이 있다. 상품과 콘텐츠 데이터는 Sanity CMS에서 오는 것으로 보인다 [추정].
- `postMessage`는 워커(troika 텍스트)와 React 스케줄러 내부에서만 쓰인다. 호스트와 통신하는 데는 쓰이지 않는다.

**결론: iframe이 아니라 호스트 DOM에 직접 마운트하는 JS 앱이다** (웹 컴포넌트도 아님, 일반 `div` 루트).

### 1.3 URL 상태 [확인]

라우터가 다루는 쿼리 파라미터 목록(`231.js`):
`productId, configurationKey, masterSection, subSection, optionGroup, option, cameraPreset, cameraPosition, cameraTarget, cameraZoom, designerMode, diagnosticMode, activeToggles`

상품 페이지 URL 자체가 조절기 상태(구성 키, 열린 탭, 카메라)를 담는다. 공유 다이얼로그는 현재 라우트 파라미터에 `configurationKey`를 바꿔 끼운 `window.location.origin + path`를 공유 링크로 만든다.

### 1.4 `configurationKey`의 정체 [확인]

API 클라이언트(`296.js`)의 기준 경로는 `https://dashboard.kilo.nl/api`이고, 엔드포인트는 다음과 같다.

| 메서드 | 경로 | 용도 |
|---|---|---|
| GET | `/products/{productId}/configurations/{key}` | 구성 조회 |
| POST | `/products/{productId}/configurations` | 새 구성 저장(사본). 응답 `readWriteKey` |
| PUT | `/products/{productId}/configurations/{key}` | 구성 갱신 |
| POST | `/products/{productId}/configurations/{key}/lock` | 구성 잠금(읽기 전용) |

대상 URL의 키로 GET하면 다음이 온다 (`GET https://dashboard.kilo.nl/api/products/KILONEWTON/configurations/8defb733c725b12ac884672aeec6843b`).

```json
{"productConfiguration":{"productId":"KILONEWTON","spicyRoot":{"width":725,"length":1936,"surfaceColor":"PORT"}},"readOnly":false}
```

- 키는 32자 hex 불투명 ID다. 값 자체는 서버 JSON(`spicyRoot`)에 있다.
- 조절기는 값이 바뀔 때마다 저장한다. 키가 읽기 전용이면 `saveConfigurationAsCopy`로 새 키를 받고, 아니면 `PUT`으로 덮어쓴다. 마지막 키는 `localStorage`에도 `{configurationKey, productId, timestamp}`로 남긴다.
- 공유 링크를 만들 때는 사본 저장 후 `lock`해서 받는 사람이 원본을 못 바꾸게 한다.
- 위 키는 `readOnly:false`로 응답했다. URL에 실린 키가 쓰기 가능한 키라는 뜻이다. PUT은 시험하지 않았다.

### 1.5 장바구니·주문으로 넘기는 방식 [확인 + 일부 추정]

"Add to cart" 처리(`231.js`)는 이렇다.

1. 현재 구성을 저장하고 `readWriteKey`를 받는다.
2. `window.salsitaConfigurator.ajaxUrl`이 없으면 Salsita API의 `finalize(productId, key)`만 부르고 끝낸다(독립 실행 모드).
3. 있으면 `admin-ajax.php`에 `application/x-www-form-urlencoded`로 POST한다.
   - `action=salsita_configurator_add_to_cart`
   - `configurationKey=<key>`
   - `configurationProduct=<productId>`
   - `finalizationPayload={"productId":..., "readWriteKey":...}`
4. 응답 JSON의 `cartContentsCount`로 헤더의 `.cart-contents` 숫자를 직접 고치고, `window.dataLayer.push({event:"add-to-cart"})`로 GTM 이벤트를 쏜다. 실패하면 `errorMessage`를 보여준다.

PHP 쪽(플러그인 서버 코드)은 공개돼 있지 않다. 다만 클라이언트가 가격이나 치수를 보내지 않으니 **서버가 키로 Salsita API를 조회해 가격과 메타를 정하고 WooCommerce 장바구니 항목에 키를 붙인다**고 보는 게 맞다 [추정]. 클라이언트가 보낸 값을 믿지 않는 구조다.

## 2. 상용 조절기들의 패턴

| 제품 | 삽입 | 호스트로 값 전달 | 구성 식별 |
|---|---|---|---|
| Zakeke 3D | iframe (`portal.zakeke.com/Configurator/index.html?clientId=..&productCode=..`) | postMessage. 호스트→`{type:"load", parameters:{...}}`, iframe→`loaded`, `Price`(가격 질의, 호스트가 답함), `AddToCart{composition, preview, quantity, moqInfo}` | `compositionId`. 선택 속성은 메시지에 없고 서버 간 Cart API로 조회 |
| Expivi | iframe + `@expivi/iframe-client` (postMessage 래퍼) | 이벤트 `v1.ready`, `v1.add-to-cart`(데이터 없음, 트리거만), `v1.price-changed`(float). 명령 `v1.save-current-config` → 전체 구성 JSON | 저장된 구성 JSON |
| Roomle Rubens | `@roomle/embedding-lib`가 컨테이너 `div` 안에 iframe 생성 | `configurator.ui.callbacks.onRequestProduct = (configurationId, image, partlist, price, labels, configuration) => …`. 호출 시점에 구성이 Roomle 백엔드에 저장됨 | `configurationId` |
| Threekit | `threekit-player.js` + `window.threekitPlayer({el, authToken, assetId, initialConfiguration, ...})`, 호스트 `div`에 직접 렌더(iframe 아님) | `player.getConfigurator().getConfiguration()`(속성/값 객체), saveConfiguration → ID/shortId | `tkcsid` 쿼리 파라미터 또는 `configurationId` |
| Sketchfab | 빈 iframe + `new Sketchfab(iframe).init(uid, {success(api){...}})` | `api` 객체 메서드와 `addEventListener('viewerready', …)` | 모델 UID (조절기라기보다 뷰어) |

출처:
- Zakeke: https://docs.zakeke.com/docs/API/Integration/3D-product-configurator/configurator-UI-API , https://docs.zakeke.com/docs/API/Integration/3D-product-configurator/cart-API-configurator
- Expivi: https://docs.expivi.com/docs/integration/iframe/api-library
- Roomle: https://docs.roomle.com/rubens/rubens-products/rubens-configurator/integration/setup-the-configurator.md , https://docs.roomle.com/rubens/rubens-products/rubens-configurator/integration/listen-to-events/request-a-product.md
- Threekit: https://developer.threekit.com/reference/embedding-the-threekit-player , https://developer.threekit.com/reference/configurator-api
- Sketchfab: https://sketchfab.com/developers/viewer
- Salsita(kilo를 고객 사례로 소개, WooCommerce 등 통합 언급): https://salsita.ai

참고:
- Roomle과 Sketchfab의 SDK가 내부에서 postMessage를 쓴다는 것은 iframe 구조에서 끌어낸 추정이다. 문서에 transport가 명시돼 있지는 않다 [추정].
- Zakeke 문서 예제는 `loaded` 리스너에서만 `event.origin`을 검사하고 보낼 때는 `'*'`를 쓴다. 모든 리스너에서 origin을 검사하는 게 맞다 [확인: 문서 예제 / 권고는 추정].

## 3. 공통 패턴 정리 [추정, 위 사실의 종합]

1. **삽입**: "호스트가 컨테이너 하나 + 스크립트 한 줄을 넣는다"는 겉모습은 같다. 안쪽이 iframe(격리, 독립 배포, CSS/JS 충돌 없음)이냐 직접 DOM 렌더(빠르고 통합이 쉽지만 호스트 CSS/JS와 섞임)냐가 갈린다. 남의 사이트에 들어가는 범용 SaaS(Zakeke, Expivi, Roomle)는 iframe을 쓴다. 고객사 한 곳 전용으로 만든 kilo/Salsita는 직접 렌더를 썼다.
2. **입력**: 상품 ID, 언어, 초기 구성(ID 또는 값)을 URL 쿼리, `data-*` 속성, init 메시지로 넘긴다.
3. **출력 채널**: 공통 이벤트는 "준비됨", "값/가격 변경", "장바구니 요청" 세 가지다. 장바구니 요청에 실리는 것은 대개 **구성 ID**다. 값 전체 JSON을 같이 주는 곳도 있다(Roomle, Expivi save).
4. **신뢰 경계**: 가격과 주문은 호스트나 벤더 서버가 ID로 다시 조회해 결정한다. 브라우저가 보낸 값을 그대로 쓰지 않는다(Zakeke Cart API, kilo admin-ajax).
5. **URL 상태**: 공유와 재편집을 위해 구성 ID를 URL에 싣는다(kilo `configurationKey`, Threekit `tkcsid`, Zakeke 재편집 시 `compositionId`).

## 4. 우리 프로젝트에 주는 시사점 [추정]

우리 산출물은 서버 없는 정적 파일이고, 호스트가 값을 받아 알아서 쓴다. 그러니 다음이 맞아 보인다.

- **삽입은 iframe을 기본으로 한다.** 우리 박스는 남의 상품 페이지에 들어가므로 Zakeke, Expivi, Roomle 쪽 상황과 같다. CSS/JS 격리와 three.js 전역 충돌 회피가 이득이다. 크기 조절(높이)도 메시지로 알리면 좋다.
- **값 채널은 `window.parent.postMessage`로 한다.** 메시지 모양은 `{type, version, payload}` 정도면 된다. 최소 이벤트는 `ready`, `change`(현재 값), `submit`(고객 확정, Zakeke `AddToCart`나 Roomle `onRequestProduct`에 해당).
- **payload에는 값 자체를 싣는다.** 우리는 서버 저장소가 없어서 kilo처럼 키만 줄 수 없다. 예: `{productId, values:{width, depth, height, ...}, unit:"mm"}`. kilo의 `spicyRoot`도 결국 이런 평평한 치수 객체다.
- **초기값과 공유는 URL 쿼리나 해시로 한다.** kilo의 `configurationKey` 자리에 값을 직접 직렬화하면 서버 없이 공유와 재편집이 된다.
- **신뢰 경계를 문서에 적는다.** 브라우저에서 온 값이므로 호스트가 가격과 범위를 서버에서 다시 검증해야 한다고 안내한다.
- **origin을 지정한다.** `targetOrigin`을 설정으로 받을 수 있게 하고(기본 `'*'`는 값 유출 위험), 호스트에서 오는 명령을 받는다면 `event.origin`을 검사한다.
