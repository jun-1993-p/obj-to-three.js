// 화면 상수 파일(screen/consts.js): 모양 읽기·쓰기와, build·review가 모양과 선택지 범위를 보는 것.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_BROWSER, ott, project } from './helpers.mjs';
import { constsChoiceProblems, formatScreenConsts, parseScreenConsts } from '../core/screen-consts.mjs';

test('parseScreenConsts: `SCREEN_CONSTS = { JSON };` 한 문장만 읽고, 주석·다른 문장·JSON 아닌 값은 이유와 함께 거절한다', () => {
  assert.deepEqual(parseScreenConsts('SCREEN_CONSTS = { "top": [20, 30], "color": "#fff" };\n'), { consts: { top: [20, 30], color: '#fff' } });
  assert.deepEqual(parseScreenConsts('﻿SCREEN_CONSTS = {}'), { consts: {} });
  assert.match(parseScreenConsts('// 선택지\nSCREEN_CONSTS = {};').error, /한 문장/);
  assert.match(parseScreenConsts('SCREEN_CONSTS = {};\nvar x = 1;').error, /JSON이 아니에요|한 문장/);
  assert.match(parseScreenConsts("SCREEN_CONSTS = { top: [20] };").error, /JSON이 아니에요/);
  assert.match(parseScreenConsts('var SCREEN_CONSTS = {};').error, /한 문장/);
  // 쓴 글을 다시 읽으면 같은 값
  const v = { top: [20, 30], label: '상판' };
  assert.deepEqual(parseScreenConsts(formatScreenConsts(v)), { consts: v });
});

test('constsChoiceProblems: 슬라이더 id 키의 숫자 목록만 선택지로 보고 바깥 범위(생략하면 원본) 밖을 알린다', () => {
  const config = {
    model: { unit: 'cm' },
    sliders: {
      top: { measure: { axis: 'z', from: 67, to: 70 }, min: 20, max: 60 },
      thick: { measure: { axis: 'z', from: 67, to: 70 }, max: 60 }, // min 생략: 원본 30mm
    },
  };
  assert.deepEqual(constsChoiceProblems({ top: [20, 40, 60], thick: [30, 45], color: [1, 999], other: 'x' }, config), []);
  const bad = constsChoiceProblems({ top: [10, 40, 70], thick: [25] }, config);
  assert.deepEqual(bad.map((p) => p.key), ['top', 'thick']);
  assert.match(bad[0].msg, /선택지 10, 70가 바깥 범위\(20~60mm\) 밖이에요/);
  assert.match(bad[1].msg, /바깥 범위\(30~60mm\)/);
});

test('build: 기본 레이아웃은 빈 consts.js를 screen.js보다 먼저 읽고, 그대로 lib/에 들어간다', () => {
  const dir = project('sized-table');
  const r = ott('build', dir);
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.readFileSync(path.join(dir, 'screen', 'consts.js'), 'utf8'), 'SCREEN_CONSTS = {};\n');
  assert.ok(fs.existsSync(path.join(dir, 'lib', 'consts.js')));
  const html = fs.readFileSync(path.join(dir, 'lib', 'index.html'), 'utf8');
  assert.ok(html.indexOf('src="consts.js"') > 0 && html.indexOf('src="consts.js"') < html.indexOf('src="screen.js"'));
});

test('build·review: consts.js 모양이 틀리거나 선택지가 바깥 범위 밖이면 오류이고 build는 lib/를 다시 만들지 않는다', () => {
  const dir = project('sized-table');
  assert.equal(ott('build', dir).status, 0);
  const consts = path.join(dir, 'screen', 'consts.js');
  const lib = fs.readFileSync(path.join(dir, 'lib', 'config.js'), 'utf8');

  fs.writeFileSync(consts, '// 두께\nSCREEN_CONSTS = { "top": [20, 30] };\n');
  let r = ott('build', dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] screen\/consts\.js: .*한 문장/);
  assert.match(r.out, /lib\/를 만들지 않았어요/);

  fs.writeFileSync(consts, 'SCREEN_CONSTS = { "top": [20, 30, 80] };\n');
  r = ott('build', dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] screen\/consts\.js#\/top: 슬라이더 'top'의 선택지 80가 바깥 범위\(20~60mm\) 밖이에요/);
  assert.equal(fs.readFileSync(path.join(dir, 'lib', 'config.js'), 'utf8'), lib);
  const review = ott('review', dir, { OTT_BROWSER: NO_BROWSER });
  assert.equal(review.status, 1);
  assert.match(review.out, /\[오류\] screen\/consts\.js#\/top: /);

  fs.writeFileSync(consts, 'SCREEN_CONSTS = { "top": [20, 30, 60] };\n');
  assert.equal(ott('build', dir).status, 0);
});
