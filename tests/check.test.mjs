// `node core/ott.mjs check`를 통해서만 보는 시험: 출력 문장과 종료 상태.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ott = path.join(root, 'core', 'ott.mjs');
const fixtures = path.join(root, 'tests', 'fixtures');

const check = (dir) => {
  const r = spawnSync(process.execPath, [ott, 'check', dir], { encoding: 'utf8' });
  return { status: r.status, lines: r.stdout.split('\n').filter(Boolean), out: r.stdout, err: r.stderr };
};

// 정상 쌍을 임시 폴더에 복사하고 고치는 함수를 적용한다.
function project(fixture, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-'));
  fs.cpSync(path.join(fixtures, fixture), dir, { recursive: true });
  const cfgPath = path.join(dir, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const objPath = path.join(dir, cfg.model.obj);
  const ctx = {
    cfg,
    obj: fs.readFileSync(objPath, 'utf8'),
  };
  edit?.(ctx);
  fs.writeFileSync(cfgPath, JSON.stringify(ctx.cfg, null, 2));
  fs.writeFileSync(objPath, ctx.obj);
  return dir;
}

const findings = (r) => r.lines.filter((l) => l.startsWith('['));

for (const name of ['table', 'chair', 'sized-table']) {
  test(`정상 쌍(${name})은 오류 0개이고 종료 상태 0`, () => {
    const r = check(path.join(fixtures, name));
    assert.deepEqual(findings(r), []);
    assert.match(r.out, /오류 0개/);
    assert.equal(r.status, 0);
  });
}

test('필수 항목이 빠지면 경로가 적힌 [오류]', () => {
  const dir = project('table', ({ cfg }) => { delete cfg.item; delete cfg.parts; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(r.lines.includes('[오류] /item: 필수 항목이 없어요. 추가하세요.'));
  assert.ok(r.lines.includes('[오류] /parts: 필수 항목이 없어요. 추가하세요.'));
});

test('파츠 이름이 OBJ와 다르면 양쪽 모두 경로가 적힌 [오류]', () => {
  const dir = project('table', ({ cfg }) => {
    cfg.parts['다리 9'] = cfg.parts['다리 4'];
    delete cfg.parts['다리 4'];
  });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith("[오류] /parts: OBJ의 파츠 '다리 4'이 빠졌어요")));
  assert.ok(findings(r).some((l) => l.startsWith("[오류] /parts/다리 9: OBJ에 '다리 9'이 없어요")));
});

test('바운딩박스가 OBJ와 어긋나면 고칠 값을 알려 준다', () => {
  const dir = project('table', ({ cfg }) => { cfg.parts['상판'].box[1][0] = 50; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith('[오류] /parts/상판/box: OBJ와 어긋나요. [[-45,-30,67],[45,30,70]]로 적으세요')));
});

test('역할 이름이 겹치면 [오류]', () => {
  const dir = project('table', ({ cfg }) => { cfg.parts['다리 2'].role = cfg.parts['다리 1'].role; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith('[오류] /parts/다리 2/role:')));
});

test('marks가 없는 경로를 가리키면 [오류], 있는 경로면 통과', () => {
  const bad = check(project('table', ({ cfg }) => { cfg.marks = { '/parts/없는 파츠/role': { open: '이유' } }; }));
  assert.equal(bad.status, 1);
  assert.ok(findings(bad).some((l) => l.startsWith('[오류] /marks/~1parts~1없는 파츠~1role: 가리키는 항목')));

  const good = check(project('table', ({ cfg }) => { cfg.marks = { '/parts/상판/role': { user: '상판으로 확정' } }; }));
  assert.deepEqual(findings(good), []);
  assert.equal(good.status, 0);
});

test('config.json이 없거나 JSON이 아니면 [오류]로 멈춘다', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ott-'));
  assert.equal(check(empty).status, 1);
  assert.match(check(empty).out, /\[오류\] \/: config\.json: 파일이 없어요/);

  fs.writeFileSync(path.join(empty, 'config.json'), '{ 깨진');
  assert.match(check(empty).out, /\[오류\] \/: config\.json: JSON으로 읽을 수 없어요/);
});

test('OBJ 파일이 없으면 [오류]', () => {
  const dir = project('table', ({ cfg }) => { cfg.model.obj = 'obj/없음.obj'; });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /\[오류\] \/model\/obj: OBJ 'obj\/없음\.obj'를 읽을 수 없어요/);
});

// ---- 파서 보강 3건: 예외 없이 읽히고 설정과 맞는다 ----

test('보강1: g보다 앞의 면은 예외 없이 읽히고 [알림]만 낸다', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  // 맨 앞에 꼭짓점 3개와 그룹 없는 면을 두고, 뒤 면 번호를 3씩 민다
  const shifted = base.replace(/^f (.*)$/gm, (_, nums) => 'f ' + nums.split(' ').map((n) => +n + 3).join(' '));
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n' + shifted);
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(findings(r).every((l) => l.startsWith('[알림]')));
  assert.ok(findings(r).some((l) => l.includes('이름 없는 그룹')));
});

test('보강2: `\\` 줄 이음으로 이어진 면을 읽는다', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), base.replace(/^f (\d+) (\d+) (\d+) (\d+)$/gm, 'f $1 $2 \\\n  $3 $4'));
  const r = check(dir);
  assert.deepEqual(findings(r), []);
  assert.equal(r.status, 0);
});

test('보강3: 범위 밖 꼭짓점 번호는 예외 없이 그 면만 건너뛰고 [알림]', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), base + 'f 1 2 9999\nf -9999 1 2\n');
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
  assert.ok(findings(r).some((l) => l === '[알림] /model/obj: 범위 밖 꼭짓점 번호나 3개 미만 꼭짓점 때문에 읽지 못한 면이 2개 있어요.'));
});

// ---- 같은 이름 합침, 음수 인덱스 ----

test('같은 이름 그룹은 하나의 파츠로 합쳐져 바운딩박스가 둘을 아우른다', () => {
  const dir = project('table', ({ cfg }) => { cfg.parts['다리 1'].box = [[-45, -30, 0], [-39, -20, 67]]; });
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  // 다리 1 뒤에 같은 이름 그룹이 다시 나온다(y를 -24 → -20까지 늘리는 상자)
  const extra = 'g 다리 1\nv -45 -24 0\nv -39 -24 0\nv -39 -20 0\nf -3 -2 -1\n';
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), base + extra);
  const r = check(dir);
  assert.deepEqual(findings(r), []);
  assert.equal(r.status, 0);
});

test('음수 인덱스는 지금까지 나온 꼭짓점 기준으로 읽는다', () => {
  const dir = project('table');
  const base = fs.readFileSync(path.join(fixtures, 'table', 'obj', 'test-table.obj'), 'utf8');
  // 상판 상자를 음수 인덱스로 다시 쓴다: 첫 상자 꼭짓점 8개를 지우고 새로 만든다
  const lines = base.split('\n');
  const i0 = lines.findIndex((l) => l === 'g 상판');
  const fEnd = lines.findIndex((l, i) => i > i0 && l.startsWith('g '));
  const box = [[-45, -30, 67], [45, 30, 70]];
  const v = [];
  for (const z of [box[0][2], box[1][2]]) for (const [x, y] of [[-45, -30], [45, -30], [45, 30], [-45, 30]]) v.push(`v ${x} ${y} ${z}`);
  // 음수 인덱스는 파일 끝(다리들 뒤)에서 센다. 이 파일에서 그룹 순서를 바꿔 상판을 마지막에 둔다.
  const withoutTop = [...lines.slice(0, i0), ...lines.slice(fEnd)];
  const maxV = withoutTop.filter((l) => l.startsWith('v ')).length;
  // 다리의 면 번호는 상판 꼭짓점 8개가 앞에 있었으므로 8씩 당긴다
  const shifted = withoutTop.map((l) => (l.startsWith('f ') ? 'f ' + l.slice(2).split(' ').map((n) => +n - 8).join(' ') : l));
  assert.equal(maxV, 32);
  const top = ['g 상판', ...v, 'f -8 -7 -6 -5', 'f -4 -3 -2 -1', 'f -8 -7 -3 -4', 'f -7 -6 -2 -3', 'f -6 -5 -1 -2', 'f -5 -8 -4 -1'];
  fs.writeFileSync(path.join(dir, 'obj', 'test-table.obj'), [...shifted, ...top].join('\n') + '\n');
  const r = check(dir);
  assert.deepEqual(findings(r), []);
  assert.equal(r.status, 0);
});

// ---- 늘이는 구간·슬라이더·따라 바뀌는 치수 ----

test('폭 0 구간이 파츠 면이 지나는 곳에 있으면 [오류]', () => {
  const dir = project('sized-table', ({ cfg }) => {
    cfg.bands.gap = { axis: 'x', range: [0, 0], grow: 'width', moves: 'after', label: '가운데' };
  });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith("[오류] /bands/gap/range: 폭 0 구간(x=0)이 면이 지나는 곳에 있어요(파츠 '상판', '에이프런 1').")), r.out);
});

test('폭 0 구간이 면의 가장자리에 닿아도 [오류]', () => {
  const dir = project('sized-table', ({ cfg }) => {
    cfg.bands.gap = { axis: 'x', range: [39, 39], grow: 'width', moves: 'after', label: '다리 옆' };
  });
  const r = check(dir);
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith("[오류] /bands/gap/range: 폭 0 구간(x=39)이 면이 지나는 곳에 있어요(파츠 '상판', '다리 2', '다리 4', '에이프런 1').")), r.out);
});

test('폭 0 구간이 파츠 사이 빈 곳에 있으면 통과한다', () => {
  // 상자 둘 사이(x=0)는 비어 있다
  const obj = ['g 왼쪽', 'v -10 0 0', 'v -1 0 0', 'v -1 5 0', 'v -10 5 0', 'f 1 2 3 4', 'g 오른쪽', 'v 1 0 0', 'v 10 0 0', 'v 10 5 0', 'v 1 5 0', 'f 5 6 7 8'].join('\n') + '\n';
  const dir = project('table', (ctx) => {
    ctx.obj = obj;
    ctx.cfg.parts = { 왼쪽: { role: '왼쪽', box: [[-10, 0, 0], [-1, 5, 0]] }, 오른쪽: { role: '오른쪽', box: [[1, 0, 0], [10, 5, 0]] } };
    ctx.cfg.bands = { gap: { axis: 'x', range: [0, 0], grow: 'gap', moves: 'after', label: '사이' } };
    ctx.cfg.sliders = { length: { label: '길이', measure: { axis: 'x', from: -10, to: 10 }, adjust: 'gap', min: 100, max: 400 } };
  });
  const r = check(dir);
  assert.deepEqual(findings(r), []);
  assert.equal(r.status, 0);
});

test('슬라이더의 adjust가 없는 늘이는 양이면 [오류]와 있는 이름', () => {
  const r = check(project('sized-table', ({ cfg }) => { cfg.sliders.height.adjust = 'hieght'; }));
  assert.equal(r.status, 1);
  assert.ok(findings(r).includes("[오류] /sliders/height/adjust: 'hieght'만큼 늘어나는 구간이 없어요. 있는 이름을 쓰세요: width, depth, height, top"), r.out);
});

test('조절하는 슬라이더가 없는 늘이는 구간은 [오류]', () => {
  const r = check(project('sized-table', ({ cfg }) => { delete cfg.sliders.top; }));
  assert.equal(r.status, 1);
  assert.ok(findings(r).includes("[오류] /bands/top/grow: 'top'을 조절하는 슬라이더가 없어요. 슬라이더의 adjust에 넣거나 구간을 지우세요."), r.out);
});

test('구간을 늘여도 잰 치수가 안 바뀌면 [오류]', () => {
  const r = check(project('sized-table', ({ cfg }) => { cfg.sliders.top.measure = { axis: 'x', from: -45, to: -39 }; }));
  assert.equal(r.status, 1);
  assert.ok(findings(r).includes("[오류] /sliders/top/measure: 'top'을 늘여도 잰 치수가 안 바뀌어요. 재는 곳이나 구간을 고치세요."), r.out);
});

test('두 슬라이더가 같은 치수를 정해 풀 수 없으면 [오류]', () => {
  const r = check(project('sized-table', ({ cfg }) => { cfg.sliders.top.measure = { axis: 'z', from: 0, to: 70 }; }));
  assert.equal(r.status, 1);
  assert.ok(findings(r).some((l) => l.startsWith('[오류] /sliders: 슬라이더끼리 같은 치수를 정해서 풀 수 없어요.')), r.out);
});

test('구간과 슬라이더 모양이 틀리면 고칠 곳을 알려 준다', () => {
  const r = check(project('sized-table', ({ cfg }) => {
    cfg.bands.width.axis = 'w';
    cfg.bands.depth.moves = 'left';
    cfg.bands.height.range = [50, 10];
    cfg.sliders.width.also[0].measure = { axis: 'y', from: -30 };
  }));
  assert.equal(r.status, 1);
  const f = findings(r);
  assert.ok(f.some((l) => l.startsWith("[오류] /bands/width/axis: 'w'를 몰라요. x, y, z 중 하나를 쓰세요.")), r.out);
  assert.ok(f.some((l) => l.startsWith("[오류] /bands/depth/moves: 'left'를 몰라요. after, both, before 중 하나를 쓰세요.")), r.out);
  assert.ok(f.some((l) => l.startsWith('[오류] /bands/height/range: [시작, 끝] 숫자 두 개를 시작 ≤ 끝으로 적으세요.')), r.out);
  assert.ok(f.some((l) => l.startsWith('[오류] /sliders/width/also/0/measure: { "axis": ..., "from": ..., "to": ... } 모양으로 적으세요.')), r.out);
});

// ---- 한계: 두께 하한, 간섭용 상자, 부착 관계 ----

test('두께 하한이 원본보다 낮은데 사람 확인(marks의 user)이 없으면 [오류], 있으면 통과', () => {
  // 상판 두께 원본은 30mm이고 min은 20mm
  const bad = check(project('sized-table', ({ cfg }) => { cfg.sliders.top.thickness = true; }));
  assert.equal(bad.status, 1);
  assert.ok(findings(bad).includes('[오류] /sliders/top/min: 두께 하한 20이 원본 30보다 낮아요. min을 지우거나, 사람이 확인했으면 /marks에 user로 적으세요.'), bad.out);

  const open = check(project('sized-table', ({ cfg }) => {
    cfg.sliders.top.thickness = true;
    cfg.marks = { '/sliders/top/min': { open: 'AI가 추측' } };
  }));
  assert.equal(open.status, 1, open.out);

  const good = check(project('sized-table', ({ cfg }) => {
    cfg.sliders.top.thickness = true;
    cfg.marks = { '/sliders/top/min': { user: '상판 두께는 20mm까지 얇게 해도 돼요' } };
  }));
  assert.deepEqual(findings(good), []);
  assert.equal(good.status, 0);
});

test('바깥 범위: max는 늘 적고, min은 두께 슬라이더만 생략할 수 있다', () => {
  const r = check(project('sized-table', ({ cfg }) => {
    delete cfg.sliders.height.max;
    delete cfg.sliders.width.min;
    cfg.sliders.height.min = 'abc';
  }));
  assert.equal(r.status, 1);
  const f = findings(r);
  assert.ok(f.includes('[오류] /sliders/height/max: 바깥 범위의 최댓값(mm)을 숫자로 적으세요.'), r.out);
  assert.ok(f.includes('[오류] /sliders/height/min: 바깥 범위의 최솟값(mm)을 숫자로 적으세요.'), r.out);
  assert.ok(f.includes('[오류] /sliders/width/min: 바깥 범위의 최솟값(mm)을 숫자로 적으세요.'), r.out);

  const thin = check(project('sized-table', ({ cfg }) => { cfg.sliders.top.thickness = true; delete cfg.sliders.top.min; }));
  assert.deepEqual(findings(thin), []);
});

test('바깥 범위가 원본 값을 담지 않으면 [오류]', () => {
  const r = check(project('sized-table', ({ cfg }) => { cfg.sliders.height.max = 650; }));
  assert.equal(r.status, 1);
  assert.ok(findings(r).includes('[오류] /sliders/height: 원본 700이 바깥 범위 500~650 밖이에요. 범위를 넓히세요.'), r.out);
});

test('간섭용 상자(hitboxes): 모양이 틀리거나 파츠의 꼭짓점이 하나도 없으면 [오류]', () => {
  const r = check(project('sized-table', ({ cfg }) => {
    cfg.parts['상판'].hitboxes = [[1, 2, 3]];
    cfg.parts['다리 1'].hitboxes = [[[-45, -30, 0], [-39, -24, 30]], [[100, 100, 100], [101, 101, 101]]];
  }));
  assert.equal(r.status, 1);
  const f = findings(r);
  assert.ok(f.includes('[오류] /parts/상판/hitboxes/0: [[x0,y0,z0],[x1,y1,z1]] 모양으로 시작 ≤ 끝이 되게 적으세요.'), r.out);
  assert.ok(f.includes("[오류] /parts/다리 1/hitboxes/1: 상자 안에 '다리 1'의 꼭짓점이 없어요. 파츠의 속 빈 곳을 피해 벽을 감싸게 적으세요."), r.out);
  assert.ok(!f.some((l) => l.startsWith('[오류] /parts/다리 1/hitboxes/0')), r.out);
});

test('부착 관계(rules): 모르는 종류·없는 파츠·원본에서부터 어긋난 관계는 [오류], 맞으면 통과', () => {
  const r = check(project('sized-table', ({ cfg }) => {
    cfg.rules = [
      { kind: 'glue', part: '상판', of: '다리 1' },
      { kind: 'inside', part: '없음', of: '상판', axis: 'q' },
      { kind: 'inside', part: '에이프런 1', of: '다리 1', axis: 'x' },
    ];
  }));
  assert.equal(r.status, 1);
  const f = findings(r);
  assert.ok(f.includes("[오류] /rules/0/kind: 'glue'를 몰라요. inside 중 하나를 쓰세요."), r.out);
  assert.ok(f.includes("[오류] /rules/1/part: 파츠 '없음'이 없어요. /parts에 있는 원래 이름을 쓰세요."), r.out);
  assert.ok(f.includes("[오류] /rules/1/axis: 'q'를 몰라요. x, y, z 중 하나를 쓰세요."), r.out);
  assert.ok(f.includes('[오류] /rules/2: 원본에서부터 지켜지지 않아요. 파츠나 축을 고치세요.'), r.out);

  const good = check(project('sized-table', ({ cfg }) => {
    cfg.rules = [{ kind: 'inside', part: '에이프런 1', of: '상판', axis: 'x', label: '에이프런은 상판 아래' }];
  }));
  assert.deepEqual(findings(good), []);
});

test('따라 바뀌는 치수의 재는 곳이 틀리면 [오류]', () => {
  const r = check(project('sized-table', ({ cfg }) => { cfg.follows.apron.measure = { axis: 'x', to: 39 }; }));
  assert.equal(r.status, 1);
  assert.ok(findings(r).includes('[오류] /follows/apron/measure: { "axis": ..., "from": ..., "to": ... } 모양으로 적으세요.'), r.out);
});
