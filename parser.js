// town.js 의 배치 읽기. 틀린 줄은 건너뛰고 몇 번째 줄이 왜 틀렸는지 모아서 돌려준다.
export const TILES = '=P.ThkK';
export const TEXT_THINGS = ['전광판', '간판'];
const DIR = { 남: 0, 동: 1, 북: 2, 서: 3 };
const SETTINGS = ['이름', '인사말', '방송국', '시작'];

export function parseTown(text, thingNames) {
  const town = { set: { 이름: '마을', 인사말: '', 방송국: '', 시작: null }, map: [], things: [], errors: [] };
  const rows = [], later = [];
  let section = '';
  text.split(/\r?\n/).forEach((raw, i) => { // trim 이 메모장이 붙이는 BOM 도 지운다
    const line = raw.trim(), no = i + 1, bad = why => town.errors.push(`${no}번째 줄: ${why}`);
    if (!line || line.startsWith('#')) return;
    const head = line.match(/^\[(.+)\]$/);
    if (head) { section = head[1].trim(); if (!['설정', '지도', '물건'].includes(section)) bad(`[${section}] 은 없는 칸이에요`); return; }
    if (section === '설정') {
      const eq = line.indexOf('='), key = line.slice(0, eq).trim(), val = line.slice(eq + 1).trim();
      if (eq < 1) return bad('"이름 = 값" 모양으로 써 주세요');
      if (!SETTINGS.includes(key)) return bad(`"${key}" 설정은 없어요`);
      if (key === '방송국' && val && !/^https?:\/\//.test(val)) return bad('방송국 주소는 https:// 로 시작해야 해요');
      if (key === '시작') {
        const p = val.split(/[\s,]+/).map(Number);
        if (p.length !== 2 || !p.every(Number.isFinite)) return bad('시작은 "10 11" 처럼 숫자 두 개로 써 주세요');
        town.set.시작 = p;
      } else town.set[key] = val;
    } else if (section === '지도') {
      rows.push([...line].map((ch, c) => { if (TILES.includes(ch)) return ch; bad(`지도 ${c + 1}번째 글자 "${ch}" 는 없는 글자라 잔디로 바꿨어요`); return '.'; }));
    } else if (section === '물건') later.push([line, bad]);
    else if (!section) bad('[설정] 보다 위에 있어서 못 읽었어요');
  });
  const W = Math.max(0, ...rows.map(r => r.length)), H = rows.length;
  if (!H) town.errors.push('[지도] 가 비어 있어요');
  town.map = rows.map(r => r.concat(Array(W - r.length).fill('.')).join('')); // 짧은 줄은 잔디로 채움
  for (const [line, bad] of later) { // 지도 크기를 안 뒤에 검사
    const [name, a, b, ...rest] = line.split(/\s+/), x = Number(a), y = Number(b);
    if (!thingNames.includes(name) && !TEXT_THINGS.includes(name)) { bad(`"${name}" 은(는) 없는 물건이에요`); continue; }
    if (a === undefined || b === undefined || !Number.isFinite(x) || !Number.isFinite(y)) { bad(`"${name}" 뒤에 가로 세로 숫자가 필요해요`); continue; }
    if (x < 0.5 || y < 0.5 || x > W + 0.5 || y > H + 0.5) { bad(`가로 ${x}, 세로 ${y} 는 지도 밖이에요 (지도는 가로 ${W}, 세로 ${H})`); continue; }
    const t = { name, x, y, k: 0, size: 1, text: '' };
    if (TEXT_THINGS.includes(name)) { t.text = rest.join(' ').replace(/^"|"$/g, ''); if (!t.text) { bad(`${name} 에 넣을 글자가 없어요`); continue; } }
    else {
      const wrong = rest.find(w => !(w in DIR) && !(Number(w) > 0 && Number(w) <= 10));
      if (wrong !== undefined) { bad(`"${wrong}" 을 모르겠어요. 방향은 동 서 남 북, 크기는 10 이하 숫자예요`); continue; }
      for (const w of rest) if (w in DIR) t.k = DIR[w]; else t.size = Number(w);
    }
    town.things.push(t);
  }
  return town;
}
