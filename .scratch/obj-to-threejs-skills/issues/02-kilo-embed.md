# kilo.nl 조절기의 삽입·값 전달 방식 조사

Type: research
Status: resolved

## Question

https://www.kilo.nl/product/kilonewton/ 의 3D 조절기는 상품 페이지에 어떻게 들어가 있는가 (iframe, 웹 컴포넌트, 외부 SaaS 등)? `configurationKey`는 무엇을 담고, 고른 구성을 장바구니·주문으로 어떻게 넘기는가? 비슷한 상용 조절기들이 쓰는 일반적인 삽입·값 전달 패턴은 무엇인가?

## Answer

상세: 브랜치 `research/kilo-embed`의 `research/kilo-embed.md` ([확인]/[추정] 표시).

- kilo.nl은 iframe이 아니라 호스트 DOM(`div`)에 React + three.js 앱을 직접 마운트한다 (외부 업체 Salsita). 호스트 설정은 전역 객체로 넘긴다.
- `configurationKey`는 서버에 저장된 구성의 키다. 구성 값(폭·길이·색)은 서버에 있고 URL에는 키만 있다. 장바구니에는 키와 상품 ID만 보낸다.
- 범용 SaaS 조절기(Zakeke, Expivi, Roomle)는 iframe + postMessage가 주류다. 이벤트 예: `loaded`, `price-changed`, `add-to-cart`, `save-config`. Threekit은 호스트 DOM 직접 렌더.
- 제안 (1) 삽입: iframe 기본. 남의 페이지에 들어가는 상황이 범용 SaaS와 같고 호스트 CSS·JS와 격리된다. 초기값은 URL 쿼리·해시에 값 자체를 담으면 서버 없이 된다.
- 제안 (2) 통로: `parent.postMessage`로 `{type, version, payload}`. 이벤트는 `ready` / `change` / `submit`. 서버가 없으니 payload에 값 자체(`{productId, values, unit: "mm"}`)를 싣는다. `targetOrigin`은 설정으로 받고, 받는 쪽이 서버에서 다시 검증해야 한다고 문서에 적는다.
