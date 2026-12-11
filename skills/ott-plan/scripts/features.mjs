// 고정 코드(core/viewer.js)와 기본 화면에 이미 있는 기능 목록. facts가 builtin으로 내보내, 계획이 지시를
// 새로 만들기 전에 이미 있는 것과 맞춰 보게 한다. ott 객체에 기능을 더하면 여기에도 적는다(시험이 본다).
//  name·aka: 기능 이름과 지시에 나올 수 있는 다른 말
//  api: 화면이 부르는 ott 이름. read: 화면이 읽는 state 항목. mark: 기본 화면에만 있는 기능을 알아보는 글자
//  셋 다 없으면 화면 코드와 상관없이 고정 코드가 늘 한다.
//  look: 기본 화면에서의 모습
import fs from 'node:fs';
import path from 'node:path';

export const FEATURES = [
  { name: '분해·조립', aka: ['펼쳐 배치', '펼치기', '분해도', '해체'], api: ['setExploded'], look: '왼쪽 아이콘 버튼(글자 없음, 이름 "분해"). 파츠를 바닥에 늘어놓고 위에서 내려다본다. 파츠가 하나면 못 쓴다.' },
  { name: '되돌리기·다시 하기', aka: ['실행 취소', 'undo', 'redo'], api: ['undo', 'redo'], look: '왼쪽 아이콘 버튼 둘' },
  { name: '시점 처음으로', aka: ['시점 초기화', '카메라 리셋', '정면 보기'], api: ['resetView'], look: '왼쪽 아이콘 버튼. 시점만 돌리고 치수 값은 그대로다.' },
  { name: '전체 화면', aka: ['크게 보기'], api: ['fullscreen'], look: '왼쪽 아이콘 버튼' },
  { name: '공유', aka: ['값 전달', '내보내기'], api: ['share'], look: '왼쪽 아이콘 버튼. 지금 값을 바깥 페이지로 보낸다.' },
  { name: '치수 보내기', aka: ['주문', '제출', '완료 버튼'], api: ['submit'], look: '패널 아래 "이 치수로 보내기" 버튼. screen.submit(기본 켬)로 끈다.' },
  { name: '치수 조절', aka: ['슬라이더', '크기 조절'], api: ['set'], look: '오른쪽 패널의 슬라이더(값, 단위, 범위)' },
  { name: '지금 조절하는 치수 강조', aka: ['선택한 슬라이더 표시'], api: ['setActive'], look: '슬라이더를 누르면 그 줄과 치수선이 강조된다.' },
  { name: '한계 이유 안내', aka: ['왜 안 늘어나는지', '최소·최대 안내'], read: ['minWhy', 'maxWhy'], look: '값이 끝에 닿으면 슬라이더 아래 한 줄' },
  { name: '전체 치수 글', aka: ['폭×깊이×높이 표시', '크기 표시'], read: ['size'], look: '패널 위 "폭 × 깊이 × 높이"' },
  { name: '치수선', aka: ['치수 표시', '길이 표시', '3D 위 숫자'], api: ['dimensions'], look: '전체 치수와 지금 조절하는 치수의 선·이름표. 이름표를 누르면 그 슬라이더로 간다.' },
  { name: '마감 선택', aka: ['색상 변경', '색 바꾸기', '재질'], api: ['setFinish'], look: '패널의 "마감" 버튼(config.finishes가 있을 때만). 물체 전체를 한 색·질감으로 칠한다.' },
  { name: '파츠 목록·강조', aka: ['부품 목록', '부품 하이라이트'], api: ['highlight'], look: '패널의 "파츠" 목록(screen.partList, 기본 끔). 올리거나 누르면 그 파츠가 빛난다.' },
  { name: '패널 접기', aka: ['메뉴 숨기기'], mark: '패널 접기', look: '좁은 화면에서만 보이는 왼쪽 아이콘 버튼' },
  { name: '좁은 화면 배치', aka: ['모바일 대응', '반응형'], mark: 'max-width', look: '좁은 화면에서는 패널이 아래로 가고, 물체는 가려지지 않는 곳 가운데에 온다.' },
  { name: '돌려 보기', aka: ['회전', '확대·축소', '줌', '이동'], look: '3D를 끌어 돌리고 휠·두 손가락으로 확대한다.' },
  { name: '주소로 시작 상태 지정', aka: ['같은 상태 링크', '처음 값 지정'], look: '주소의 #values=, #finish=' },
  { name: '테마·강조색', aka: ['다크 모드', '어두운 화면', '포인트 색'], look: '주소의 #theme=, #accent=. 기본 화면이 두 값을 따른다.' },
  { name: '바깥 페이지 연동', aka: ['iframe', '값 실시간 전달'], look: 'iframe 주소에 origin=이 있으면 ready·change 메시지를 보낸다.' },
];

const usedBy = (f, text) => (f.api ?? []).some((n) => new RegExp(`\\bott\\.${n}\\b`).test(text))
  || (f.read ?? []).some((n) => new RegExp(`\\.${n}\\b`).test(text))
  || (f.mark !== undefined && text.includes(f.mark));

// source: core.screenSource(dir)의 결과. onScreen: 지금 쓰는 화면이 이미 보여 주는지('always'는 화면과 상관없이 동작).
export function builtinFeatures(source) {
  const text = fs.readdirSync(source.dir, { recursive: true })
    .filter((f) => /\.(js|mjs|html|css)$/.test(f))
    .map((f) => fs.readFileSync(path.join(source.dir, f), 'utf8'))
    .join('\n');
  return {
    screen: { from: source.from, dir: source.dir },
    features: FEATURES.map((f) => ({
      name: f.name,
      aka: f.aka,
      onScreen: f.api || f.read || f.mark ? usedBy(f, text) : 'always',
      look: f.look,
    })),
  };
}
