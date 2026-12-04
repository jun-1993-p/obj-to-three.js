// 전역 기본값 폴더(~/.ott, ADR-0003)를 쓰는 고정 코드: build가 screen/을 처음 만들 때 고르는 원본.
// 시험은 OTT_HOME으로 임시 폴더를 가리킨다(helpers.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, project, ott, ottHome, filesUnder } from './helpers.mjs';

const DEFAULT = path.join(root, 'core', 'screen-default');
const page = '<!DOCTYPE html><html><body><div id="v"></div><!-- ott:core --><script src="mine.js"></script></body></html>\n';
const script = (n) => `OTT.start({ contract: ${n}, view: document.getElementById("v") });\n`;
const sameAsDefault = (dir) => {
  assert.deepEqual(filesUnder(path.join(dir, 'screen')).sort(), filesUnder(DEFAULT).sort());
};

test('build: 전역 화면의 약속 번호가 고정 코드와 같으면 그것을 screen/으로 복사하고 알린다', () => {
  const home = ottHome({ 'screen/index.html': page, 'screen/mine.js': script(1) });
  const dir = project('table');
  const r = ott('build', dir, { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(filesUnder(path.join(dir, 'screen')).sort(), ['index.html', 'mine.js']);
  assert.ok(r.lines.some((l) => l.startsWith('[알림] screen/:') && l.includes('전역')), r.out);
});

test('build: 전역 화면의 약속 번호가 다르면 알리고 스킬 기본 레이아웃을 쓴다', () => {
  const home = ottHome({ 'screen/index.html': page, 'screen/mine.js': script(2) });
  const dir = project('table');
  const r = ott('build', dir, { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  sameAsDefault(dir);
  assert.ok(r.lines.some((l) => l.startsWith('[알림]') && l.includes('약속') && l.includes('2')), r.out);
});

test('build: 전역 화면이 깨졌으면(약속 번호나 ott:core 자리가 없음) 알리고 스킬 기본 레이아웃을 쓴다', () => {
  for (const files of [
    { 'screen/index.html': page, 'screen/mine.js': 'console.log(1);\n' },
    { 'screen/index.html': '<html></html>', 'screen/mine.js': script(1) },
    { 'screen/mine.js': script(1) },
  ]) {
    const dir = project('table');
    const r = ott('build', dir, { OTT_HOME: ottHome(files) });
    assert.equal(r.status, 0, r.out);
    sameAsDefault(dir);
    assert.ok(r.lines.some((l) => l.startsWith('[알림]') && l.includes('전역')), r.out);
  }
});

test('build: 전역 화면이 없으면 전역 이야기 없이 스킬 기본 레이아웃을 쓴다', () => {
  const dir = project('table');
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  sameAsDefault(dir);
  assert.doesNotMatch(r.out, /전역/);
});

test('build: 약속 번호 앞에 { } 인자가 있어도 전역 화면의 번호를 읽는다', () => {
  const js = 'var opts = { a: 1 };\nOTT.start({ view: document.getElementById("v"), extra: { x: 1 }, contract: 1 });\n';
  const home = ottHome({ 'screen/index.html': page, 'screen/mine.js': js });
  const dir = project('table');
  const r = ott('build', dir, { OTT_HOME: home });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(filesUnder(path.join(dir, 'screen')).sort(), ['index.html', 'mine.js']);
});
