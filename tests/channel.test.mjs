// 통로(postMessage)와 시작값·테마 주소 인자를 보는 브라우저 시험(skill-build 12). 브라우저가 없으면 건너뛴다.
// 받는 쪽 origin이 있어야 하므로 실제로 올렸을 때처럼 로컬 http로 연다(file:// 부모는 origin이 없다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, ott, browser, runProbe } from './helpers.mjs';

const noBrowser = !browser && '헤드리스 브라우저가 없어 건너뜀';
const FINISHES = [{ id: 'oak', label: '오크', color: '#c9a77c' }, { id: 'walnut', label: '월넛', color: '#6b4a33' }];
const built = (edit) => {
  const dir = project('sized-table', (c) => { c.cfg.finishes = FINISHES; edit?.(c); });
  assert.equal(ott('build', dir).status, 0);
  return dir;
};
// 문자열은 그대로(시험의 {ORIGIN} 자리를 runProbe가 바꾼다), 객체는 JSON을 인코딩해 싣는다
const hashOf = (o) => '#' + Object.entries(o).map(([k, v]) => `${k}=${typeof v === 'string' ? v : encodeURIComponent(JSON.stringify(v))}`).join('&');
const types = (msgs) => msgs.map((m) => m.data.type);

test('브라우저: origin=이 있으면 ready가 한 번, 시작값을 맞춰 적용한 값으로 부모에게 간다', { skip: noBrowser }, async () => {
  const dir = built();
  // width는 한계(1400) 밖, height는 잘못된 값, nope은 모르는 id, top은 바깥 범위 안
  // origin은 정규화해 받는다(끝의 /는 괜찮다)
  const hash = hashOf({ origin: '{ORIGIN}/', values: { width: 5000, height: 'abc', nope: 3, top: 40 }, finish: 'walnut' });
  const out = await runProbe(dir, `
    out.shown = { width: val('width'), height: val('height'), top: val('top') };
  `, { hash, serve: true });
  assert.deepEqual(out.errors, []);
  assert.deepEqual(types(out.host), ['ready']);
  const [ready] = out.host;
  assert.equal(ready.origin, out.origin);
  assert.deepEqual(ready.data, {
    type: 'ready',
    version: 1,
    payload: { itemId: 'test-sized-table', unit: 'mm', values: { width: 1400, height: 700, top: 40 }, finish: 'walnut', size: ready.data.payload.size },
  });
  assert.deepEqual(Object.keys(ready.data.payload.size), ['w', 'd', 'h']);
  assert.equal(ready.data.payload.size.w, 1400);
  assert.deepEqual(out.shown, { width: '1400', height: '700', top: '40' });
  assert.deepEqual(out.warn, []);
  assert.deepEqual(out.self, []);
});

test('브라우저: change는 조작이 끝날 때·되돌리기·다시 하기·마감 변경 때만, share·submit은 버튼으로 같은 payload를 보낸다', { skip: noBrowser }, async () => {
  const dir = built();
  const out = await runProbe(dir, `
    // 부모가 ready를 받자마자 width 600으로 바꾸라고 보냈다. 받지 않아야 한다.
    out.afterParent = val('width');
    out.numbers = { channel: OTT.channel, contract: OTT.contract };
    await drag('width', 1000);
    await press('되돌리기');
    await press('다시 하기');
    var walnut = [].filter.call(document.querySelectorAll('#finishes button'), function (b) { return b.textContent === '월넛'; })[0];
    walnut.click(); await sleep(50);
    walnut.click(); await sleep(50);   // 같은 마감: 바뀐 것이 없으니 보내지 않는다
    await press('공유');
    q('#submit').click(); await sleep(50);
  `, { hash: '#origin={ORIGIN}', serve: true });
  assert.deepEqual(out.errors, []);
  assert.equal(out.afterParent, '900');
  assert.deepEqual(types(out.host), ['ready', 'change', 'change', 'change', 'change', 'share', 'submit']);
  // 통로 version은 연결 약속 번호(OTT.contract)와 따로 센다: 메시지에는 OTT.channel이 실린다
  assert.deepEqual(out.numbers, { channel: 1, contract: 1 });
  assert.ok(out.host.every((m) => m.origin === out.origin && m.data.version === 1));
  const v = (i) => [out.host[i].data.payload.values.width, out.host[i].data.payload.finish];
  assert.deepEqual([1, 2, 3, 4].map(v), [[1000, 'oak'], [900, 'oak'], [1000, 'oak'], [1000, 'walnut']]);
  assert.deepEqual(out.host[5].data.payload, out.host[6].data.payload);
  assert.deepEqual(out.host[5].data.payload.values, { width: 1000, height: 700, top: 30 });
  assert.deepEqual(out.self, []);
});

const ACT = `
  await drag('width', 1000);
  await press('공유');
  q('#submit').click(); await sleep(50);
  out.hint = [].slice.call(document.querySelectorAll('.ott-notice[data-ott-hint]')).map(function (n) { return { text: n.textContent, inView: !!n.closest('#view'), r: rect(n) }; });
  out.otherNotice = document.querySelectorAll('.ott-notice:not([data-ott-hint])').length;
`;

for (const [name, hash, said] of [
  ['origin=이 없으면', '', /origin=\)가 없어/],
  ["origin=*처럼 origin이 아니면", '#origin=*', /origin=\*이 올바른 origin/],
  ['origin=에 경로가 붙으면', '#origin={ORIGIN}/shop', /올바른 origin/],
]) {
  test(`브라우저: ${name} 어떤 메시지도 나가지 않고 조절기 안 안내와 콘솔 경고 하나가 있다`, { skip: noBrowser }, async () => {
    const dir = built();
    const out = await runProbe(dir, ACT, { hash, serve: true });
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.host, []);
    assert.deepEqual(out.self, []);
    assert.equal(out.hint.length, 1);
    assert.match(out.hint[0].text, said);
    assert.equal(out.hint[0].inView, true);
    assert.ok(out.hint[0].r.w > 0 && out.hint[0].r.w < 600, '안내가 3D를 덮어요');
    assert.equal(out.otherNotice, 0);
    assert.equal(out.warn.length, 1);
    assert.match(out.warn[0], /^\[ott\] /);
  });
}

for (const serve of [false, true]) {
  test(`브라우저: 단독으로 열면(${serve ? 'http' : 'file://'}) 같은 메시지가 자기 창에 오고 안내·경고가 없다`, { skip: noBrowser }, async () => {
    const dir = built();
    const out = await runProbe(dir, ACT, { mode: 'self', serve, hash: '#finish=walnut' });
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.self.map((m) => m.type), ['ready', 'change', 'share', 'submit']);
    assert.ok(out.self.every((m) => m.version === 1));
    assert.deepEqual(out.self[3].payload, { itemId: 'test-sized-table', unit: 'mm', values: { width: 1000, height: 700, top: 30 }, finish: 'walnut', size: out.self[3].payload.size });
    assert.deepEqual(out.hint, []);
    assert.deepEqual(out.warn, []);
  });
}

test('브라우저: 밝게·어둡게와 강조색은 주소 인자로 받고, 잘못된 값과 모르는 마감은 무시한다', { skip: noBrowser }, async () => {
  const look = `
    var cs = getComputedStyle(document.documentElement);
    out.look = { theme: document.documentElement.getAttribute('data-ott-theme'), accent: cs.getPropertyValue('--ott-accent').trim(), bg: getComputedStyle(q('#view')).backgroundColor };
    out.finish = [].filter.call(document.querySelectorAll('#finishes button'), function (b) { return b.getAttribute('aria-pressed') === 'true'; })
      .map(function (b) { return b.textContent; });
  `;
  const dark = await runProbe(built(), look, { hash: '#origin={ORIGIN}&theme=dark&accent=c0392b&finish=teak', serve: true });
  assert.deepEqual(dark.errors, []);
  assert.deepEqual(dark.look, { theme: 'dark', accent: '#c0392b', bg: 'rgb(28, 27, 25)' });
  assert.deepEqual(dark.finish, ['오크']);
  assert.equal(dark.host[0].data.payload.finish, 'oak');

  const bad = await runProbe(built(), look, { hash: '#origin={ORIGIN}&theme=neon&accent=red;color:blue', serve: true });
  assert.deepEqual(bad.look, { theme: null, accent: '', bg: 'rgb(243, 242, 239)' });
});
