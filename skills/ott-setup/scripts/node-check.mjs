// Node 버전 판정. setup.mjs가 무엇이든 쓰기 전에 부른다. 고정 코드는 Node 20 이상에서 돈다.
export const MIN_NODE = 20;

// 모자라면 설치 안내 문장, 괜찮으면 null
export function nodeProblem(version) {
  const major = Number(String(version).replace(/^v/, '').split('.')[0]);
  if (major >= MIN_NODE) return null;
  return `Node ${MIN_NODE} 이상이 필요해요(지금 ${version}). https://nodejs.org 에서 LTS를 설치한 뒤 다시 부르세요. 아무 파일도 만들지 않았어요.`;
}
