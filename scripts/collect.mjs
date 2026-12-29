// 베프 - 정부 혜택 자동 수집 (행정안전부 대한민국 공공서비스(혜택) 정보)
import fs from 'node:fs';
const KEY = process.env.DATA_GO_KR_KEY;
const BASE = 'https://api.odcloud.kr/api/gov24/v3/';
const SIDO = ['서울특별시','부산광역시','대구광역시','인천광역시','광주광역시','대전광역시','울산광역시','세종특별자치시','경기도','강원특별자치도','충청북도','충청남도','전북특별자치도','전라남도','경상북도','경상남도','제주특별자치도','전남광주통합특별시'];
const OLD = {'강원도':'강원특별자치도','전라북도':'전북특별자치도','광주광역시':'전남광주통합특별시','전라남도':'전남광주통합특별시'};
const STRONG = /임신|임산부|임부|출산|산모|신생아|난임|영유아|영아|육아|첫만남|부모급여|산후|태아|기저귀|분유|아이돌봄|다자녀|다둥이|출생아|출생 ?축하|출생 ?지원|해산|모유|수유|태교|예비 ?부모|예비맘|가임기|셋째|둘째|첫째|미숙아|선천성|카시트|유축기|장난감|세 ?자녀|두 ?자녀|3자녀|2자녀|돌봄수당|생후/;
const WEAK = /어린이집|보육|양육|예방접종/;
const WEAK2 = /영유아|어린이|아동|임신부|임산부|백일해|입학|보육료|양육수당|양육비/;
const EXCL = /장수|노인|어르신|경로|효도|참전|보훈|장례|화장장|광견병|한우|가축|구제역|축산|창업|승강기|채용|북한이탈|자립준비|가정위탁|아동양육시설|그룹홈|퇴소|대상포진|폐렴구균|65세|HPV|교직원|종사자|운영비|차량운영|기능보강|환경개선|인건비|처우개선|캠핑장|문화강좌|조호물품|치매|식기|소년소녀|소년·소녀|장학|등록금|대학|설치비용|설치 및 운영|실내환경|보육시설|식생활교육|상병급여|고용안정장려금/;
const ALLOW = new Set(['135200000115','134200005031','326000000053']);
export function keep(s) {
  const n = s['서비스명'] || '', sm = s['서비스목적요약'] || '', t = n + ' ' + sm;
  if (ALLOW.has(s['서비스ID'])) return true;
  if (EXCL.test(t)) return false;
  if (STRONG.test(n) || s['서비스분야'] === '임신·출산') return true;
  if (STRONG.test(sm)) return true;
  return WEAK.test(n) && WEAK2.test(t);
}
const FLAGS = ['JA0101','JA0102','JA0201','JA0202','JA0203','JA0204','JA0205','JA0301','JA0302','JA0303','JA0326','JA0327','JA0401','JA0403','JA0411','JA0412'];

async function all(ep) {
  let out = [];
  for (let p = 1; p <= 40; p++) {
    let j;
    for (let t = 0; ; t++) {
      try {
        const r = await fetch(`${BASE}${ep}?page=${p}&perPage=1000&serviceKey=${encodeURIComponent(KEY)}`);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        j = await r.json(); break;
      } catch (e) { if (t >= 3) throw e; await new Promise(r => setTimeout(r, 3000 * (t + 1))); }
    }
    if (!j.data || !j.data.length) break;
    out = out.concat(j.data);
    if (out.length >= j.totalCount) break;
  }
  return out;
}
const cut = (s, n) => { s = (s || '').replace(/\r/g, '').replace(/\n{2,}/g, '\n').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
export function region(org, type) {
  if (type === '중앙행정기관') return ['전국', ''];
  let o = org || '';
  for (const k in OLD) if (o.startsWith(k)) o = o.replace(k, OLD[k]);
  const sd = SIDO.find(s => o.includes(s));
  if (!sd) return [type === '공공기관' ? '전국' : '기타', ''];
  const rest = o.replace(sd, '').replace(/교육청$/, '').trim().split(/\s+/)[0] || '';
  return [sd, /[시군구]$/.test(rest) ? rest : ''];
}
export function build(list, conds) {
  const C = new Map(conds.map(c => [c['서비스ID'], c]));
  const out = [];
  for (const s of list) {
    if (!keep(s)) continue;
    const c = C.get(s['서비스ID']) || {};
    const [sido, sgg] = region(s['소관기관명'], s['소관기관유형']);
    out.push({
      id: s['서비스ID'], n: s['서비스명'], s: cut(s['서비스목적요약'], 120), f: s['서비스분야'], t: s['지원유형'],
      o: s['소관기관명'], ot: s['소관기관유형'], sido, sgg,
      who: cut(s['지원대상'], 400), what: cut(s['지원내용'], 500), crit: cut(s['선정기준'], 300),
      due: cut(s['신청기한'], 120), how: cut(s['신청방법'], 80), at: cut(s['접수기관'], 60), tel: cut(s['전화문의'], 80),
      url: 'https://www.gov.kr/portal/rcvfvrSvc/dtlEx/' + s['서비스ID'],
      mod: (s['수정일시'] || '').slice(0, 8), v: s['조회수'] || 0,
      a0: c.JA0110 ?? null, a1: c.JA0111 ?? null,
      c: FLAGS.filter(k => c[k] === 'Y').join(',')
    });
  }
  return out;
}
function write(p, o) { fs.mkdirSync(p.split('/').slice(0, -1).join('/'), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); }

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!KEY) { console.error('DATA_GO_KR_KEY 없음'); process.exit(1); }
  const [list, conds] = [await all('serviceList'), await all('supportConditions')];
  if (list.length < 5000) { console.error('목록이 비정상적으로 적음: ' + list.length); process.exit(1); }
  const items = build(list, conds);
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  let prev = {};
  try { prev = JSON.parse(fs.readFileSync('data/index.json', 'utf8')).mods || {}; } catch {}
  const mods = Object.fromEntries(items.map(i => [i.id, i.mod]));
  const added = items.filter(i => !(i.id in prev)).map(i => i.id);
  const changed = items.filter(i => i.id in prev && prev[i.id] !== i.mod).map(i => i.id);
  const removed = Object.keys(prev).filter(id => !(id in mods));
  const groups = {};
  for (const i of items) (groups[i.sido] ||= []).push(i);
  const counts = {};
  for (const [sd, arr] of Object.entries(groups)) { arr.sort((a, b) => b.v - a.v); write(`data/${sd}.json`, { date: today, items: arr }); counts[sd] = arr.length; }
  const hasPrev = Object.keys(prev).length > 0;
  write('data/index.json', { date: today, source: '행정안전부 대한민국 공공서비스(혜택) 정보', total: list.length, count: items.length, counts,
    added: hasPrev ? added : [], changed: hasPrev ? changed : [], removed: hasPrev ? removed : [], mods });
  console.log(`전체 ${list.length} / 수집 ${items.length} / 새로 ${added.length} / 바뀜 ${changed.length} / 사라짐 ${removed.length}`);
}
