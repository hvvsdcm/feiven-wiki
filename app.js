// 페이븐 위키 화면. data.json(tools/wiki/build.ts가 게임 데이터에서 만든다)만 읽어 해시 라우팅으로 그린다.

const main = document.getElementById('main');

// ── 도움 함수 ──
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 2 });
/** 0~1 확률 → 사람이 읽는 % (작은 값은 유효숫자 3자리) */
function pct(p) {
  const v = p * 100;
  if (v === 0) return '0%';
  const s = v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toPrecision(3);
  return `${parseFloat(s)}%`;
}
/** 사냥 곡선 양 끝 확률 { from, to, fromLevel, toLevel } → "0.1%(Lv50) ~ 0.2%(Lv700)" (사이 레벨은 선형 보간) */
const spanPct = (s) => `${pct(s.from)}(${fmtLevel(s.fromLevel)}) ~ ${pct(s.to)}(${fmtLevel(s.toLevel)})`;
const oneIn = (p) => (p > 0 ? `약 ${fmt(Math.round(1 / p))}번에 1번` : '—');
const icon = (name, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const KIND = { weapon: '무기', helmet: '투구', armor: '갑옷', gloves: '장갑', boots: '신발', accessory: '목걸이', ring: '반지', potion: '회복 물약', mp_potion: '마나 물약', scroll: '두루마리', material: '재료', box: '상자', ticket: '이용권', boost: '부스트', food: '음식', rune: '룬', collectible: '수집품' };
const EQUIP = ['weapon', 'helmet', 'armor', 'gloves', 'boots', 'accessory', 'ring'];
const ROLE = { chief: '촌장(전직)', quest: '퀘스트', shop: '상인', smith: '대장장이(강화)', sailor: '뱃사공(이동)', raid: '선술집(레이드·던전·원정)', gem: '젬 상인', storage: '창고', tavern: '의뢰 중개인', cook: '요리사(생활)', smelter: '광부 반장(생활)', fishmonger: '어물전 주인(생활)', farmer: '농장 관리인(생활)', shipwright: '선주(배낚시 배)', carpenter: '목수', logger: '나무꾼', woodcutter: '나무꾼(도끼)', flavor: '주민' };
const MOB_KIND = { field: '일반', elite: '정예', boss: '필드 보스', raid: '레이드 보스', raidAdd: '레이드 소환수', worldBoss: '원정 필드 보스', worldBossAdd: '원정 소환수' };
/** 몬스터 종류 이름. 탐험 던전 보스는 보스 스크립트가 있어 kind가 boss지만 필드 보스가 아니다 */
const mobKind = (m) => (m.explore && m.kind === 'boss' ? '던전 보스' : MOB_KIND[m.kind]);
const PASSIVE = { patkPct: ['물리 공격력', '%'], matkPct: ['마법 공격력', '%'], maxHpPct: ['최대 HP', '%'], maxMpPct: ['최대 MP', '%'], critPct: ['치명타 확률', '%p'], bossPct: ['보스에게 주는 피해', '%'], mobPct: ['일반 몬스터에게 주는 피해', '%'] };
const DMG = { phys: '물리', magic: '마법' };
const RARITIES = ['common', 'rare', 'saga', 'epic', 'legendary', 'unique', 'absolute'];

let D; // data.json
const M = {}; // id → 정의

/** build.ts가 shared fmtLevel로 만든 글. 기존 위키의 공백·점 표기도 꺼졌을 때 보존한다. */
const fmtLevel = (level, prefix = 'Lv') => D.levelBands
  ? D.levelBands.labels[Math.max(0, Math.min(D.levelBands.labels.length - 1, Math.floor(level)))]
  : `${prefix}${level}`;
const levelRange = (from, to, prefix = 'Lv', sep = '~') => D.levelBands
  ? `${fmtLevel(from)}${sep}${fmtLevel(to)}` : `${prefix}${from}${sep}${to}`;
const levelValue = (level) => D.levelBands ? fmtLevel(level).slice(3) : level;
const inputLevel = (value) => {
  const level = Math.min(D.levelBands?.starts.length ?? D.meta.maxLevel, Math.max(1, Math.floor(Number(value) || 1)));
  return D.levelBands ? D.levelBands.starts[level - 1] : level;
};

function rarName(r) { return D.constants.rarityName[r] ?? r; }
/** 레이드 세트 장비 등급별 확률(등급마다 따로 굴림 — 낮은 등급부터, 등급 색). gearRates가 없는 커밋으로 만든 데이터면 '' */
function raidRatesHtml(r) {
  const rates = r.rewards.gearRates;
  return rates ? D.constants.grades.list.filter((g) => rates[g.id]).map((g) => `<span class="rar-${g.id}" style="white-space:nowrap">${esc(g.name)} ${pct(rates[g.id])}</span>`).join(' · ') : '';
}
/** 레이드가 주는 장비 세트(gearPool 첫 부위가 든 세트 — 여러 레이드가 한 세트를 함께 쓴다) */
const raidGearSet = (r) => D.raidSets.find((s) => s.pieces.includes(r.rewards.gearPool[0]));
/** 퀘스트 장비 보상 한 줄: "직업 무기(희귀, 내 레벨 티어 · 귀속)" — 티어는 완료할 때 내 레벨로 정해진다 */
function questGearText(g) { return `${g.part === 'weapon' ? '직업 무기' : esc(KIND[g.part] ?? g.part)}(${esc(rarName(g.rarity))}, 내 레벨 티어 · 귀속)`; }
/** 필드 보스 경험치 문구: 레벨별 1회 기본 경험치 표본 × 내 몫(build.ts worldBosses expSamples) */
function fbossExp(w) {
  return `레벨별 표 — ${w.expSamples.map((s) => `${fmtLevel(s.level)} ${fmt(s.exp)}`).join(' · ')} × 내 기여 지분(최대 10%)`;
}
function itemIcon(it, size = 'sm') {
  const cls = `ico ${size} rb-${it.rarity}`;
  return it.icon ? `<img class="${cls}" src="${esc(it.icon)}" alt="" loading="lazy" width="40" height="40"${it.tint ? ` style="filter:${esc(it.tint)}"` : ''}>` : `<span class="${cls} ph">${icon('backpack')}</span>`;
}
function itemLink(id, size = 'sm') {
  const it = M.items.get(id);
  if (!it) return esc(D.itemNames?.[id] ?? id);
  return `<span class="name-cell rar-${it.rarity}">${itemIcon(it, size)}<a href="#/items/${esc(id)}">${esc(it.name)}</a></span>`;
}
function costText(spec) {
  return [
    ...[['berry', '베리'], ['coreGold', '골드']].filter(([id]) => spec?.currencies[id] > 0).map(([id, name]) => `${fmt(spec.currencies[id])} ${name}`),
    ...(spec?.materials ?? []).filter((m) => m.qty > 0).map((m) => `${itemLink(m.itemId)} ×${fmt(m.qty)}`),
  ].join(' + ');
}
function mobLink(id) {
  const m = M.mobs.get(id);
  return m ? `<a href="#/mobs/${esc(id)}">${esc(m.name)}</a> <span class="muted small">${fmtLevel(m.level)}</span>` : esc(id);
}
const islandName = (id) => M.islands.get(id)?.name ?? M.raids.get(id)?.name ?? M.wbIsland.get(id)?.name ?? M.dungeons.get(id)?.name ?? (id === D.infinite.id ? D.infinite.name : id === D.dungeons.hidden.id ? D.dungeons.hidden.name : id);
const islandLink = (id) => (D.hills && id === D.hills.id ? `<a href="#/hills#chests">${esc(D.hills.name)}</a>` : M.islands.has(id) ? `<a href="#/world#isl-${esc(id)}">${esc(islandName(id))}</a>` : M.raids.has(id) || id === D.infinite.id ? `<a href="#/world#raid-${esc(id)}">${esc(islandName(id))}</a>` : M.dungeons.has(id) ? `<a href="#/world#dungeons">${esc(islandName(id))}</a>` : id === D.dungeons.hidden.id ? `<a href="#/world#hidden">${esc(islandName(id))}</a>` : M.wbIsland.has(id) ? `<a href="#/world#wb-${esc(M.wbIsland.get(id).id)}">${esc(islandName(id))}</a>` : esc(id));
/** 모항(노을마을) 젬 NPC 이름: gem = 젬 상인, storage = 창고지기 */
const npcNameOfRole = (role) => D.npcNames?.[role === 'gem' ? 'vg_gem' : 'vg_storage'] ?? (role === 'gem' ? '젬 상인' : '창고지기');
const RUBY_NOTE = '루비는 계정에 귀속되는 재화로 상점에서 씁니다. 편지·거래로 다른 계정에 보낼 수 없고, 친구 선물은 충전한 루비로만 보낼 수 있습니다.';
/** 무료 루비 얻는 곳 한 줄(콘텐츠 굴림 · 선술집 의뢰 · 하루 상한) */
function freeRubyText() {
  const tiers = D.tavern.tiers;
  return `사냥·보스·레이드·던전·채굴·낚시에서 확률로 · 선술집 의뢰 완료 때 난이도별 ${Math.min(...tiers.map((t) => t.ruby))}~${Math.max(...tiers.map((t) => t.ruby))}개 확정 — 계정 합산 하루(한국 시간) ${D.ruby.dailyCap}개까지`;
}
function skillIcon(s, size = '') {
  return s?.icon ? `<img class="ico ${size}" src="${esc(s.icon)}" alt="" loading="lazy" width="40" height="40">` : `<span class="ico ${size} ph">${icon('sparkles')}</span>`;
}
function table(head, rows, opts = {}) {
  const th = head.map((h) => (typeof h === 'string' ? `<th>${h}</th>` : `<th class="${h.c ?? ''}">${h.t}</th>`)).join('');
  const body = rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="muted">없음</td></tr>`;
  return `<div class="table-wrap ${opts.scroll ? 'scroll-y' : ''}"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}
const tr = (cells, cls = '') => `<tr class="${cls}">${cells.map((c) => (typeof c === 'object' && c !== null ? `<td class="${c.c ?? ''}">${c.t}</td>` : `<td>${c}</td>`)).join('')}</tr>`;
const R = (t) => ({ t, c: 'r' });
const note = (html) => `<div class="note">${icon('info')}<div>${html}</div></div>`;
function head(title, sub = '') {
  return `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div></div>`;
}
function crumb(href, label) {
  return `<a class="crumb" href="${href}">${icon('arrow-left')}${label}</a>`;
}
function classOf(id) { return M.classes.get(id); }

// ── 공식(서버와 같은 식) ──
/** shared/sim/combatMath.ts damage */
function damage(atk, coef, roll) {
  return Math.max(1, Math.round(atk * coef * (0.9 + roll * 0.2)));
}
/** 편차 0.9~1.1 균등 분포에서 반올림한 피해의 평균 */
function avgDamage(atk, coef) {
  let sum = 0;
  const N = 200;
  for (let i = 0; i <= N; i++) sum += damage(atk, coef, i / N);
  return sum / (N + 1);
}
/** 장비 1점 수치(shared/sim/gearStats.ts gearStatsOf): ceil(등급 기본값 × 강화 배율 × 초월 배율). enh 0~enhanceMax+1(각성), tr 0~transcend.max */
function gearStats(it, enh, rarity = it.rarity, tr = 0) {
  const b = it.bases?.[rarity] ?? { atk: it.atk, hp: it.hp };
  const mul = (v) => Math.ceil(v * D.constants.enhanceMul[enh] * D.transcend.mul[tr]);
  return { atk: mul(b.atk), hp: mul(b.hp) };
}
/** 레벨·장비·전직으로 능력치(GameServer.recomputeStats와 같은 순서: 직업 기본 + 레벨 성장(HP·공격력·MP) → 장비 합 + 올스탯 → 전직 패시브(1차 + 2차 + 3차 합산) → 직업 계수 classMul(공격력·HP 전체)) */
function playerStats(cls, level, gear, branch, second = false, third = false) {
  const ae = D.constants.allStatEffect;
  const grown = Math.max(0, level - 1);
  const baseAtk = Math.round(cls.baseAtk + cls.atkPerLevel * grown);
  const s = { patk: baseAtk, matk: baseAtk, maxHp: Math.round(cls.baseHp + cls.hpPerLevel * grown), maxMp: Math.round(cls.baseMp + cls.mpPerLevel * grown) };
  let gearAtk = 0, gearHp = 0;
  for (const g of gear) {
    const st = gearStats(g.item, g.enh);
    gearAtk += st.atk;
    gearHp += st.hp;
    const all = g.item.allStat ?? 0;
    s.patk += ae.atk * all;
    s.matk += ae.atk * all;
    s.maxHp += ae.maxHp * all;
    s.maxMp += ae.maxMp * all;
  }
  s.maxHp += gearHp;
  const p = { ...(branch?.passive ?? {}) };
  if (second && branch) for (const [k, v] of Object.entries(branch.second.passive)) p[k] = (p[k] ?? 0) + v;
  if (third && branch?.third) for (const [k, v] of Object.entries(branch.third.passive)) p[k] = (p[k] ?? 0) + v;
  if (p.patkPct) s.patk *= 1 + p.patkPct / 100;
  if (p.matkPct) s.matk *= 1 + p.matkPct / 100;
  if (p.maxHpPct) s.maxHp = Math.round(s.maxHp * (1 + p.maxHpPct / 100));
  if (p.maxMpPct) s.maxMp *= 1 + p.maxMpPct / 100;
  const m = cls.classMul;
  const patk = Math.round((s.patk + gearAtk) * m.atk);
  const matk = Math.round((s.matk + gearAtk) * m.atk);
  return { patk, matk, atk: cls.dmgType === 'magic' ? matk : patk, maxHp: Math.round(s.maxHp * m.hp), maxMp: Math.max(0, Math.round(s.maxMp)), crit: cls.critPct + (p.critPct ?? 0), gearAtk: Math.round(gearAtk) };
}
/** 슬롯 1~4 스킬(shared/data/branches.ts skillsFor). 2차 전직이면 네 칸 모두 2차 스킬, 3차 전직이면 네 칸 모두 3차 스킬. 슬롯 5 궁극기는 branch.third.ult */
function skillsFor(cls, branch, awakened, second = false, third = false) {
  if (!branch) return cls.skills;
  if (second && third && branch.third) return branch.third.skills;
  if (second) return branch.second.skills;
  return [branch.skill1 ?? cls.skills[0], branch.skills[0], branch.skills[1], awakened ? branch.awaken : branch.skills[2]];
}

/** 상점·출석·패스 보상 한 줄: 아이템 ×수량 · 꾸미기 · 베리 · 젬 */
function rewardText(r) {
  if (r.cosmeticId) return `꾸미기 <a href="#/drops#cosmetics">${esc(D.cosmetics.list.find((c) => c.id === r.cosmeticId)?.name ?? r.cosmeticId)}</a>`;
  if (r.gold !== undefined) return `${fmt(r.gold)} 베리`;
  if (r.gems !== undefined) return `${esc(D.gems.name)} ${fmt(r.gems)}개`;
  return `${itemLink(r.itemId)} ×${fmt(r.qty)}${r.bound ? ' <span class="muted small">귀속</span>' : ''}`;
}
/** 한국 시간 오늘 'YYYY-MM-DD' */
const kstToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
/** 'YYYY-MM-DD' → '10/4' */
const monthDay = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// ── 페이지: 홈 ──
/** 홈 타일: [경로, 게임 메뉴 아이콘(img/menu), 제목, 설명] */
function homeTiles() {
  const tiles = [
    ['guide', 'quest', '모험 길잡이', '레벨마다 갈 사냥터 · 열리는 콘텐츠 · 다음 목표'],
    ['classes', 'character_select', '직업·전직', `직업 ${D.classes.length - 2}개 · 히든 직업 3개 · 전직 ${D.branches.length}갈래 · 3차 전직`],
    ['skills', 'skills', '스킬 도감', `스킬 ${D.skills.length}개 · 계수 · 재사용 대기`],
    ['damage', 'relic_atk', '데미지 공식', '피해식과 직접 넣어 보는 계산기'],
    ['items', 'inventory', '아이템 도감', `아이템 ${D.items.length}개 · 얻는 곳`],
    ['mobs', 'duel', '몬스터 도감', `몬스터 ${D.mobs.length}종 · 드랍표`],
    ['drops', 'cashshop', '드랍률·상점', '등급 · 장비 · 루비 상점 · 치장 뽑기 · 젬 · 출석'],
    ['world', 'attendance', '지역·레이드', `지역 ${D.islands.length}곳 · 레이드 ${D.raids.filter((r) => !r.closed).length}개 · 던전 · 생활 · 결투장 · 길드전`],
    ['growth', 'stats', '성장·강화', '레벨 해금 · 강화 · 초월 · 유물 · 펫 · 항해 등급'],
    ['world#village', 'friends', `${D.village.name} 놀거리`, '밤 폭죽놀이 · 체스 · 오목 · 날씨'],
    ['news', 'patch', '업데이트 소식', `최근 패치노트 ${D.news.length}개`],
    ['feedback', 'feedback', '피드백 게시판', '버그 제보 · 건의 · 위키 오류를 익명으로'],
  ];
  const extra = [];
  if (D.lanes) extra.push(['lanes', D.lanes.icon ?? 'quest', '뱃길', `배 직접 몰기 · 부두 ${D.lanes.ports.length}곳 · 떠다니는 것 건지기`]);
  if (D.hills) extra.push(['hills', D.hills.icon ?? 'quest', D.hills.name, '나무 베기 · 돌·광석 캐기 · 숨은 상자']);
  if (D.homes) extra.push(['homes', D.homes.icon ?? 'quest', '집 짓기', `집 ${D.homes.stages.at(-1).stage}단계 · 가구 · 마당 농사`]);
  tiles.splice(tiles.findIndex((t) => t[0] === 'world') + 1, 0, ...extra);
  return tiles;
}
function pageHome() {
  const c = D.constants;
  const tries = ['전직', '치장 뽑기', '강화 성공률', '합성', '크라켄', 'ㅎㄱㅅ'];
  const kv = [
    ['만렙', `${fmtLevel(D.meta.maxLevel, "Lv ")}`], ['1차 전직', `${fmtLevel(c.advanceLevel, "Lv ")}`], ['각성', `${fmtLevel(c.awakenLevel, "Lv ")}`], ['치명타 배율', `×${c.critMul}`],
    ['강화 한계', `+${c.enhanceMax}`], ['장비 티어', `T1~T${D.tiers.length}`], ['사망 후 부활', `${c.respawnSec}초`],
  ];
  const news = D.news.slice(0, 3);
  return `
    <section class="hero" style="background-image:url('${esc(D.meta.hero ?? '')}')">
      <div class="hero-in">
        <img class="hero-logo" src="${esc(D.meta.logo ?? 'img/brand/logo.webp')}" alt="FEIVEN" width="210" height="116">
        <h1>${esc(D.meta.game)} 위키</h1>
        <p>모험에 필요한 공식·확률·도감을 실서버 게임 값 그대로 담았습니다.</p>
        <div class="search" role="search">${icon('search')}<input id="hq" type="search" placeholder="아이템, 스킬, 몬스터, 공식 검색" autocomplete="off" spellcheck="false" aria-label="위키 검색" role="combobox" aria-autocomplete="list" aria-controls="hq-results" aria-expanded="false"><div id="hq-results" class="search-results" role="listbox" hidden></div></div>
        <div class="chips hero-try"><span>이렇게 찾아보세요</span>${tries.map((t) => `<a class="chip" href="${searchHref(t)}">${esc(t)}</a>`).join('')}</div>
      </div>
    </section>
    <div class="home-sec"><h2>처음이라면</h2></div>
    <div class="path">
      <a href="#/guide"><b>모험 길잡이</b><span>레벨마다 어느 섬에서 사냥하고 무엇이 열리는지 차례대로 봅니다.</span></a>
      <a href="#/classes"><b>직업 고르기</b><span>직업 ${D.classes.length - 2}개의 역할과 전직 갈래를 견줘 봅니다.</span></a>
      <a href="#/growth#unlocks"><b>레벨 해금</b><span>펫·선술집 의뢰·전직처럼 레벨마다 열리는 시스템 ${D.unlocks.length}개.</span></a>
    </div>
    <div class="home-sec"><h2>둘러보기</h2></div>
    <div class="grid tiles">${homeTiles().map(([r, img, t, s]) => `<a class="tile" href="#/${r}"><span class="ti"><img src="${img.includes('/') ? esc(img) : `img/menu/${img}.png`}" alt="" width="44" height="44"></span><div><b>${esc(t)}</b><span>${esc(s)}</span></div></a>`).join('')}</div>
    ${news.length ? `<div class="home-sec"><h2>최근 업데이트</h2><a href="#/news">모두 보기</a></div>
    <div class="news-list">${news.map((n) => `<a class="news-item" href="#/news#${esc(n.id)}"><span class="ver">${esc(n.version)}</span><div><b>${esc(n.title)}</b><span class="date">${esc(n.date)}</span></div><ul>${n.summary.slice(0, 4).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></a>`).join('')}</div>` : ''}
    <div class="home-sec"><h2>핵심 수치</h2></div>
    <dl class="kv">${kv.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

// ── 페이지: 업데이트 소식(실서버에 나간 패치노트, build.ts news) ──
function pageNews() {
  const list = D.news;
  return `${head('업데이트 소식', `실서버에 나간 패치노트 최근 ${list.length}개입니다. 게임 안 패치노트와 같은 내용입니다.`)}
    <nav class="chips" aria-label="버전 바로가기">${list.map((n) => `<a class="chip" href="#/news#${esc(n.id)}">${esc(n.version || n.date)}</a>`).join('')}</nav>
    <div class="stack" style="margin-top:16px">${list.map((n) => `
      <section class="card patch" id="${esc(n.id)}">
        <div class="patch-head"><span class="chip accent">${esc(n.version)}</span><h2>${esc(n.title)}</h2><span class="muted small">${esc(n.date)}</span></div>
        ${n.summary.length ? `<ul class="small" style="margin:0 0 14px">${n.summary.map((l) => `<li><b>${esc(l)}</b></li>`).join('')}</ul>` : ''}
        ${n.sections.map((s) => `<div class="patch-sec"><h3>${esc(s.head)}</h3><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('')}
      </section>`).join('')}</div>`;
}

// ── 페이지: 모험 길잡이 ──
/** 레벨 해금 id → 그 콘텐츠 문서 */
function unlockHref(id) {
  const raid = D.raids.find((r) => !r.guild);
  const guildRaid = D.raids.find((r) => r.guild);
  const map = {
    pets: '#/growth#pets', tavernJobs: '#/world#tavern', duel: '#/world#duel', guildWar: '#/world#guild-war', exchange: '#/world#exchange', guild: '#/world#guild-rank',
    advance1: '#/classes', advance2: '#/classes', advance3: '#/classes', raid: raid ? `#/world#raid-${raid.id}` : '#/world', life: '#/world#life',
    infinite: `#/world#raid-${D.infinite.id}`, worldboss: D.worldBosses[0] ? `#/world#wb-${D.worldBosses[0].id}` : '#/world', guildRaid: guildRaid ? `#/world#raid-${guildRaid.id}` : '#/world',
    relics: '#/growth#relics', codex: '#/growth#codex', sunkenTrace: '#/growth#sunken-trace', treasureDungeon: '#/world#dungeons', transcend: '#/growth#transcend', runes: '#/growth#runes',
    lanes: D.lanes ? '#/lanes' : '#/growth#unlocks', hills: D.hills ? '#/hills' : '#/growth#unlocks', homes: D.homes ? '#/homes' : '#/growth#unlocks', castle: xdList().length ? '#/explore' : '#/growth#unlocks',
  };
  return map[id] ?? '#/growth#unlocks';
}
/** 사냥터(필드 섬) 레벨 구간마다 그 구간에 열리는 시스템·레이드·퀘스트 줄기를 모은다 */
function pageGuide() {
  const max = D.meta.maxLevel;
  const field = D.islands.filter((i) => !i.hub);
  const events = [];
  const push = (lv, html) => events.push({ lv, html });
  for (const u of D.unlocks) push(u.level, `<a href="${unlockHref(u.id)}"><b>${esc(u.name)}</b></a> — ${esc(u.desc)}`);
  push(D.constants.awakenLevel, '<a href="#/classes"><b>각성</b></a> — 선택 없이 4번 스킬이 강해집니다.');
  for (const r of D.raids) if (!r.ladder && !r.guild && !r.closed) push(r.minLevel, `레이드 <a href="#/world#raid-${esc(r.id)}"><b>${esc(r.name)}</b></a> 입장 · ${r.minParty === 1 ? '혼자' : r.minParty}~${r.size}인`);
  const hd = D.dungeons.hidden;
  push(hd.minLevel, `<a href="#/world#hidden"><b>${esc(hd.name)}</b></a> — ${hd.periodHours}시간에 한 번 필드 어딘가에 입구가 열립니다.`);
  const call = M.quests.get(D.questLines.raidCall);
  if (call) push(call.minLevel, `곁가지 퀘스트 <a href="#/world#quest-lines"><b>${esc(call.name)}</b></a> — 첫 레이드로 이끄는 의뢰`);
  const bounty = M.quests.get(D.questLines.bountyRaid[0]);
  if (bounty) push(bounty.minLevel, `<a href="#/world#quest-lines"><b>성역 토벌 의뢰</b></a> — ${esc(bounty.npc)}의 레이드·사냥 의뢰 줄기`);
  const within = (a, b) => events.filter((e) => e.lv >= a && e.lv < b).sort((x, y) => x.lv - y.lv);
  const evList = (list) => (list.length ? `<ul class="plain small">${list.map((e) => `<li><span class="chip">${fmtLevel(e.lv)}</span> ${e.html}</li>`).join('')}</ul>` : '');
  const hub = D.islands.find((i) => i.hub);
  // 사냥 의뢰(반복) — 그 전 커밋으로 만든 데이터에는 없다(null)
  const hb = D.huntBoard ?? null;
  const huntLine = (id) => {
    const rows = hb ? hb.rows.filter((r) => r.island === id) : [];
    return rows.length ? `<p class="small"><a href="#/growth#hunt-board"><b>${esc(hb.name)}</b></a> · ${rows.map((r) => `${mobLink(r.mob)} ${fmt(r.n)}마리${r.coreGold > 0 ? ` · ${fmt(r.coreGold)} 골드` : ''}`).join(' · ')}</p>` : '';
  };
  const ladder = D.raids.filter((r) => r.ladder && !r.closed);
  const steps = [
    `<div class="card road-step" id="step-start"><span class="lv">시작</span><h3><a href="#/world#prologue">서막 — ${esc(D.prologue.island)}</a></h3><p class="small">새 캐릭터는 서막(건너뛸 수 있음)을 치른 뒤 ${fmtLevel(1)}로 <a href="#/world#isl-${esc(hub?.id ?? '')}">${esc(D.village.name)}</a> 부두에서 깨어나고, 깨어나는 컷신이 끝나면 하린의 배로 곧장 태초마을에 닿아 첫 사냥 퀘스트 「해안의 무덤 거미」를 받은 채 시작합니다(${esc(D.village.name)} 도입 퀘스트의 보상은 그대로 받고, 첫 무기는 바로 손에 쥡니다). ${esc(D.village.name)}은 모든 항로가 모이는 중심 마을로, 대장간·잡화점·창고·젬 상점이 있고 레이드·일일 던전·필드 보스 원정은 선술집 주인에게서 출발합니다. ${D.lanes ? '섬 사이는 <a href="#/lanes">뱃길</a>에서 배를 직접 몰아 오갑니다.' : '섬 사이는 뱃사공의 배로 옮겨 다닙니다.'}</p></div>`,
    ...field.map((isl, i) => {
      const [a, b] = isl.levelRange;
      const mobs = isl.mobs.map((id) => M.mobs.get(id)).filter((m) => m?.kind === 'field');
      const boss = isl.bossId ? M.mobs.get(isl.bossId) : null;
      return `<div class="card road-step" id="step-${esc(isl.id)}"><span class="lv">${levelRange(a, b, "Lv ", " ~ ")}</span><h3><a href="#/world#isl-${esc(isl.id)}">${esc(isl.name)}</a> <span class="chip">입장 ${fmtLevel(isl.minLevel)}</span></h3><p class="small muted">사냥터 · 몬스터 ${mobs.length}종${boss ? ` · 섬 보스 ${esc(boss.name)}` : ''} · 퀘스트 ${isl.quests.length}개 · 상점 ${isl.shopTiers.map((t) => `T${t}`).join('·')}</p>${huntLine(isl.id)}${evList(within(i === 0 ? 0 : a, i === field.length - 1 ? max : b))}</div>`;
    }),
    `<div class="card road-step" id="step-max"><span class="lv">${fmtLevel(max, "Lv ")} · 만렙</span><h3>만렙 뒤에도</h3>${evList(within(max, Infinity))}<ul class="plain small">${ladder.length ? `<li><a href="#/world#raid-${esc(ladder[0].id)}"><b>${esc(ladder[0].name.replace(/\s*\(.*\)$/, ''))}</b></a> — 레이드 사다리 ${ladder.length}단계(${ladder.map((r) => esc(r.ladder.stepName)).join(' → ')}), 단계마다 입장 전투력이 오르고 그보다 전투력이 낮으면 들어갈 수 없습니다.</li>` : ''}<li><a href="#/growth#season"><b>시즌 보물</b></a> — 날마다 바뀌는 시즌 임무, 주간 보물과 교환소</li></ul></div>`,
  ];
  return `${head('모험 길잡이', '레벨에 맞는 사냥터와 그때 열리는 콘텐츠를 차례대로 모았습니다. 이름을 누르면 자세한 문서로 갑니다.')}
    <div class="road">${steps.join('')}</div>`;
}

// ── 페이지: 데미지 ──
function pageDamage() {
  const c = D.constants;
  const classRows = D.classes.map((k) => tr([
    `<a href="#/classes/${k.id}">${esc(k.name)}</a>`, DMG[k.dmgType], esc(k.styleName), R(k.skillMul === 1 ? '—' : `×${k.skillMul}`), R(k.baseAtk), R(`×${k.classMul.atk}`), R(k.growth.find((g) => g.level === 100)?.atk ?? '-'), R(k.growth.find((g) => g.level === D.meta.maxLevel)?.atk ?? '-'), R(`${k.critPct}%`),
  ]));
  const rarRows = c.grades.list.map((r) => tr([`<span class="rar-${r.id}">${esc(r.name)}</span>`, ...c.grades.mulExamples.map((ex) => R(`×${ex.mul.find((x) => x.rarity === r.id).mul}`))]));
  const enhRows = c.enhanceMul.map((m, lv) => tr([R(lv > c.enhanceMax ? '각성' : `+${lv}`), R(`×${m}`)]));
  return `
    ${head('데미지 공식', '게임 서버가 쓰는 식 그대로입니다.')}
    <div class="stack">
      <div class="formula">피해 = max(1, 반올림(<b>공격력</b> × <b>계수</b> × <b>편차</b>))
편차 = 0.9 ~ 1.1 사이 균등 난수
치명타면 피해 × ${c.critMul} (다시 반올림)</div>
      <ul class="plain">
        <li><b>계수</b>: 기본 공격·스킬마다 정해진 배율입니다(스킬 도감의 "계수"). 도적 기본 공격처럼 여러 번 때리는 공격은 타마다 따로 계산합니다.</li>
        <li><b>직업 계열</b>: 근접 직업은 기본 공격 계수가 크고 스킬 피해가 줄며, 마법 직업은 기본 공격 계수가 작은 대신 스킬 피해가 늘어납니다(아래 표 "스킬 피해"). 스킬 피해 배율은 스킬·소환수·지속 피해에 곱하고 기본 공격·회복·보호막에는 곱하지 않습니다.</li>
        <li>대상의 능력치와 상관없이 같은 공격은 같은 피해를 줍니다. 아무리 약해도 최소 1은 들어갑니다.</li>
        <li><b>받는 피해 감소 버프</b>(도발 등 guard)는 받는 피해에 (1 − %)를 곱합니다.</li>
        <li><b>받는 피해 감소 합산 상한</b>: guard 버프·유물 수호·3차 변신의 감소를 모두 곱해도 최대 <b>${c.guardMaxPct}%</b>까지만 줄어듭니다. 약화·황혼 침식처럼 받는 피해를 늘리는 효과는 그 위에 곱합니다.</li>
        <li><b>보스 기절 저항</b>: 보스는 기절이 풀린 뒤 <b>${c.bossStunImmuneSec}초</b> 동안 새 기절에 걸리지 않고, 걸려 있는 기절에 다시 걸어도 시간이 늘어나지 않습니다. 잠·졸음은 보스에게 듣지 않습니다.</li>
        <li><b>다음 공격 강화</b>: dmgNext 버프는 공격력에 배율을 곱하고, critNext는 치명타를 확정합니다. 한 번 쓰면 사라집니다.</li>
        <li>중독 피해와 지속 장판(연기 장판·먹물 등의 틱)은 치명타가 없고, 중독은 건 사람의 공격력으로 정해지는 고정 피해입니다(걸 때 건 사람 공격력 × 초당 계수).</li>
        <li><b>중독 중첩</b>: 서로 다른 스킬(또는 다른 사람)의 중독은 따로 쌓여 함께 들어갑니다(대상 하나에 최대 16개). 같은 스킬로 다시 걸면 남은 시간만 늘어나고 틱 박자는 그대로입니다. 화염술사의 화상은 0.1초마다, 나머지는 1초마다 들어갑니다.</li>
      </ul>
    </div>

    <h2 id="calc">계산기</h2>
    <div id="calc-root"></div>

    <h2>공격력은 어떻게 정해지나</h2>
    <div class="formula">공격력 = (직업 기본값(${fmtLevel(1)}) + 레벨당 공격력 × (레벨 − 1) + 장비 공격력 합) × 직업 계수
전직 패시브(공격력 %)는 직업 기본값(레벨 성장 포함) 쪽에만 곱함 (+ 올스탯)
장비 수치 = 올림(등급별 기본값 × 강화 배율 × 초월 배율)</div>
    <p class="muted small">전직 공격력 %는 장비 공격력(무기·장갑·반지)에는 붙지 않습니다. 물리·마법 공격력은 같은 값에서 출발하고, 직업 피해 종류(물리/마법)에 맞는 쪽을 씁니다.</p>
    ${table(['직업', '계열', '직업 계열', { t: '스킬 피해', c: 'r' }, { t: `기본 공격력(${fmtLevel(1)}, 계수 전)`, c: 'r' }, { t: '직업 공격 계수', c: 'r' }, { t: `${fmtLevel(100)} 일반 장비 공격력`, c: 'r' }, { t: `${fmtLevel(D.meta.maxLevel)} 일반 장비 공격력`, c: 'r' }, { t: '치명타', c: 'r' }], classRows)}
    <div class="grid g2" style="margin-top:12px">
      <div>${table(['등급', ...c.grades.mulExamples.map((ex) => ({ t: `T${ex.tier} 검 일반 대비`, c: 'r' }))], rarRows)}<p class="muted small" style="margin-top:6px">등급별 기본값은 장비마다 다릅니다. <a href="#/drops#grades">장비 등급</a>에서 자세히 봅니다.</p></div>
      <div>${table(['단계', { t: '수치 배율', c: 'r' }], enhRows)}</div>
    </div>

    <h2>HP·MP</h2>
    <div class="formula">최대 HP = (직업 기본 + 레벨당 HP × (레벨 − 1) + 장비 HP 합) → 전직 HP % 곱 → × 직업 계수(반올림)
최대 MP = 직업 기본 + 레벨당 MP × (레벨 − 1) → 전직 MP % 곱</div>
    <p class="muted small">레벨이 오르면 HP·공격력·MP가 조금씩 오르지만, 큰 몫은 장비입니다 — 더 높은 티어 장비·등급·강화가 곧 성장입니다. 직업 계수와 올스탯은 <a href="#/growth">성장·강화</a>에서 봅니다.</p>

    <h2>치명타</h2>
    <p>치명타 확률 = 직업 기본값 + 전직 패시브(%p). 치명타가 뜨면 피해 × ${c.critMul}. 활잽이는 기본 15%, 나머지 직업은 10%에서 시작합니다. 몬스터 공격은 치명타가 없습니다.</p>

    <h2>치유량·보호막</h2>
    <div class="formula">치유량(보호막) = 대상 최대 HP × 스킬 HP % + 스킬 쓴 사람의 마법 공격력 × 스킬 마법 공격력 %</div>
    <p class="muted small">힐러 스킬은 마법 공격력 비중이 커서 장비로 마법 공격력을 올려야 회복량이 늡니다(예: 치유의 빛 = 마법 공격력 150% + 대상 최대 HP 12%). 기사의 자가 회복·성역 보호막은 최대 HP만 탑니다. 스킬 도감의 수치 줄에 스킬마다 두 비율이 나옵니다. 회복 물약·마나 물약은 티어마다 정해진 양을 회복합니다(아이템 도감 참고, 쿨 회복 ${c.potionCdSec}초·마나 ${c.mpPotionCdSec}초 따로). 엘릭서는 HP·MP를 함께 채우고 회복 물약 쿨을 같이 씁니다.</p>

    <h2 id="support">서포터 장비 보너스</h2>
    <div class="formula">보너스 b = log₂(내 공격력 × 치명타 피해 배율 ÷ (표준 장비 공격력 × ${c.critMul})) ÷ log₂(${c.supportScale.fullRatio})   (0 ~ 1)
치유량·보호막·받는 피해 감소·부활 HP × (1 + ${pct(c.supportScale.defMax)} × b)
노래 세기 × (1 + ${pct(c.supportScale.songMax)} × b)</div>
    <ul class="plain">
      <li><b>대상</b>: 기사 수호자 갈래(수호자·불멸의 수호자·성채의 거신)와 힐러·바드 모든 갈래(전직 전 포함)입니다.</li>
      <li><b>표준 장비</b> = 내 레벨 지역 장비 일반 등급 +0 일곱 칸. 내 공격력(수호자는 물리, 힐러·바드는 마법)과 치명타 피해가 그보다 높을수록 커지고, 같거나 낮으면 0입니다. 공격력이 두 배가 될 때마다 최대치의 ${pct(1 / Math.log2(c.supportScale.fullRatio))}씩 오르고 ${c.supportScale.fullRatio}배에서 최대입니다. 치명타 피해 배율은 유물·증강을 더한 값이고, 노래로 오른 주는 피해는 셈하지 않습니다.</li>
      <li><b>노래</b>(주는 피해·공격 속도·이동 속도·재사용 대기 감소)는 파티 전체 피해를 곱하므로 방어 쪽의 절반만 커집니다. 바드 「시간의 변주」류의 돌고 있는 재사용 대기 즉시 단축도 노래 배율을 씁니다.</li>
      <li><b>상한</b>: 받는 피해 감소 ${c.supportScale.guardCap}% · 재사용 대기 감소 노래 ${c.supportScale.songCdrCap}% · 즉시 단축 ${c.supportScale.cdCutCap}% · 부활 HP ${c.supportScale.hpPctCap}%. 지속 시간·스킬 피해·무적·황금 성채(받는 피해 90% 감소)는 그대로입니다.</li>
      <li>결투장에서는 붙지 않습니다. 캐릭터 창 세부 능력치의 "서포트 효과"(바드는 "노래 효과"도)에 지금 붙는 %가 나옵니다.</li>
    </ul>

    <h2>몬스터가 주는 피해</h2>
    <div class="formula">받는 피해 = max(1, 반올림(몬스터 공격력 × 공격 계수 × 편차))</div>
    <ul class="plain">
      <li>몬스터는 치명타가 없습니다. 근접 공격은 휘두르기 시작 뒤 조금 있다 판정되어 대시로 피할 수 있습니다. 보스의 공격(즉사 제외)은 대시가 시작되는 ${c.dashIframeSec}초 동안 빗나갑니다 — 맞는 순간에 딱 맞춰야 합니다.</li>
      <li>정예 몬스터는 구역마다 따로 정한 HP·공격력을 가지며(몬스터 도감에 표시) 레벨은 기준 몬스터 +${c.elite.levelBonus}입니다.</li>
      <li>레이드 보스는 제한 시간 안에 못 잡으면 격노해 피해가 커집니다(지역·레이드 참고).</li>
      <li><b>고레벨 사냥터</b>(${fmtLevel(c.hunt.fromLevel)}~ 일반·정예 몬스터)는 레벨이 오를수록 HP·공격력이 커져 ${fmtLevel(c.hunt.hp[1][0])}부터 HP ×${c.hunt.hp[1][1]}, 공격력 ×${c.hunt.atk[1][1]}입니다. 대신 경험치를 더 주고(<a href="#/growth">성장·강화</a>), <b>특수 공격</b>을 씁니다 — 근접 몬스터는 ${c.hunt.skill.melee.cdSec}초마다 '${esc(c.hunt.skill.melee.name)}'(제자리 반경 ${c.hunt.skill.melee.r}, ${c.hunt.skill.melee.warnSec}초 예고, 계수 ${Math.round(c.hunt.skill.melee.coef * 100)}%), 원거리 몬스터는 ${c.hunt.skill.proj.cdSec}초마다 '${esc(c.hunt.skill.proj.name)}'(대상 발밑 반경 ${c.hunt.skill.proj.r}, ${c.hunt.skill.proj.warnSec}초 예고, 계수 ${Math.round(c.hunt.skill.proj.coef * 100)}%). 바닥 표시를 보고 피하거나, 예고 중에 잡으면 취소됩니다. 정예는 재사용 대기 ×${c.hunt.skill.eliteCdMul}, 반경 +${c.hunt.skill.eliteR}.</li>
    </ul>`;
}

const calc = { cls: 'knight', branch: '', level: 100, gear: {}, mob: '' };
function defaultGear(cls, level) {
  const out = {};
  for (const kind of EQUIP) {
    const best = D.items
      .filter((it) => it.kind === kind && it.rarity === 'common' && (!it.classId || it.classId === cls.id) && it.reqLevel <= level && it.sources.some((s) => s.type === 'shop'))
      .sort((a, b) => b.reqLevel - a.reqLevel)[0];
    out[kind] = best ? { id: best.id, enh: 0 } : { id: '', enh: 0 };
  }
  return out;
}
function resetCalcFor(clsId) {
  const cls = classOf(clsId);
  calc.cls = clsId;
  calc.branch = '';
  calc.gear = defaultGear(cls, calc.level);
}
function renderCalc() {
  const root = document.getElementById('calc-root');
  if (!root) return;
  const cls = classOf(calc.cls);
  const branches = D.branches.filter((b) => b.classId === cls.id);
  const canAdvance = calc.level >= D.constants.advanceLevel;
  const branch = canAdvance ? M.branches.get(calc.branch) : undefined;
  const gear = EQUIP.map((k) => calc.gear[k]).filter((g) => g && g.id).map((g) => ({ item: M.items.get(g.id), enh: g.enh })).filter((g) => g.item);
  const second = !!branch && calc.level >= D.constants.secondLevel;
  const third = second && calc.level >= D.constants.thirdLevel;
  const st = playerStats(cls, calc.level, gear, branch, second, third);
  const mob = M.mobs.get(calc.mob);
  const awakened = !!branch && calc.level >= D.constants.awakenLevel;
  const slots = skillsFor(cls, branch, awakened, second, third).map((id) => M.skills.get(id));
  const crit = Math.min(100, st.crit) / 100;
  const rowsFor = (label, iconHtml, coefs, locked, mul = 1) => coefs.map((cf, i) => {
    const mn = damage(st.atk, cf.coef * mul, 0);
    const mx = damage(st.atk, cf.coef * mul, 1);
    const avg = avgDamage(st.atk, cf.coef * mul);
    const exp = avg * (1 - crit) + Math.round(avg * D.constants.critMul) * crit;
    const perUse = exp * (cf.hits ?? 1);
    const kill = mob ? Math.ceil(mob.hp / perUse) : null;
    const name = i === 0 ? `<span class="name-cell">${iconHtml}<span>${label}${locked ? ` <span class="chip">${fmtLevel(locked)} 해금</span>` : ''}</span></span>` : `<span class="muted small">└ ${esc(cf.note ?? '')}</span>`;
    return tr([name, R(`${Math.round(cf.coef * 100)}%${cf.hits > 1 ? ` ×${cf.hits}` : ''}${mul !== 1 ? ` <span class="muted small">×${mul}</span>` : ''}`), R(`${fmt(mn)} ~ ${fmt(mx)}`), R(`${fmt(Math.round(mn * D.constants.critMul))} ~ ${fmt(Math.round(mx * D.constants.critMul))}`), R(fmt(Math.round(perUse))), R(kill ?? '—')]);
  }).join('');
  const basicCoefs = [{ coef: cls.basic.coef, hits: cls.basic.hits ?? 1 }];
  let rows = rowsFor('기본 공격', skillIcon({ icon: cls.basicIcon }, 'sm'), basicCoefs, 0);
  slots.forEach((s, i) => {
    if (!s || !s.coefs.length) return;
    rows += rowsFor(`<a href="#/skills/${s.id}">${esc(s.name)}</a> <span class="slot">${i + 1}</span>`, skillIcon(s, 'sm'), s.coefs, calc.level < s.unlockLevel ? s.unlockLevel : 0, cls.skillMul);
  });
  const mobHit = mob ? { mn: damage(mob.atk, mob.attack.coef, 0), mx: damage(mob.atk, mob.attack.coef, 1) } : null;

  const gearOptions = (kind) => D.items.filter((it) => it.kind === kind && (!it.classId || it.classId === cls.id)).sort((a, b) => a.reqLevel - b.reqLevel || RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity));
  const mobGroups = [...D.islands.map((isl) => [isl.name, D.mobs.filter((m) => m.islands.includes(isl.id))]), ...D.raids.map((r) => [r.name, D.mobs.filter((m) => m.islands.includes(r.id))]), ...D.worldBosses.map((w) => [w.name, D.mobs.filter((m) => m.islands.includes(w.islandId))])];

  root.innerHTML = `
  <div class="calc">
    <div class="card calc-form">
      <div class="row">
        <label class="f">직업<select data-k="cls">${D.classes.map((k) => `<option value="${k.id}" ${k.id === cls.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>
        <label class="f">레벨<input type="number" min="1" max="${levelValue(D.meta.maxLevel)}" value="${levelValue(calc.level)}" data-k="level"></label>
        <label class="f">전직<select data-k="branch" ${canAdvance ? '' : 'disabled'}><option value="">견습${canAdvance ? '' : ` (${fmtLevel(D.constants.advanceLevel)}부터)`}</option>${branches.map((b) => `<option value="${b.id}" ${b.id === calc.branch && canAdvance ? 'selected' : ''}>${esc(b.name)}${calc.level >= D.constants.secondLevel ? ` → ${esc(b.second.name)}` : ''}</option>`).join('')}</select></label>
      </div>
      <div>
        <div class="row" style="justify-content:space-between;margin-bottom:6px"><b class="small">장비 <span class="muted">(오른쪽은 강화 단계)</span></b><button class="chip accent" type="button" data-act="gear">레벨에 맞는 상점 장비</button></div>
        <div class="stack" style="--gap:6px">${EQUIP.map((kind) => {
          const g = calc.gear[kind] ?? { id: '', enh: 0 };
          return `<div class="gear-row"><span class="muted">${KIND[kind]}</span><select data-gear="${kind}"><option value="">없음</option>${gearOptions(kind).map((it) => `<option value="${it.id}" ${it.id === g.id ? 'selected' : ''}>${esc(it.name)} · ${rarName(it.rarity)} · ${fmtLevel(it.reqLevel)}${it.reqLevel > calc.level ? ' (착용 불가)' : ''}</option>`).join('')}</select><select data-enh="${kind}" aria-label="${KIND[kind]} 강화">${Array.from({ length: D.constants.enhanceMax + 2 }, (_, i) => `<option value="${i}" ${i === g.enh ? 'selected' : ''}>${i > D.constants.enhanceMax ? '각성' : `+${i}`}</option>`).join('')}</select></div>`;
        }).join('')}</div>
      </div>
      <div class="row">
        <label class="f" style="flex:1;min-width:200px">때릴 대상<select data-k="mob"><option value="">대상 지정 안 함</option>${mobGroups.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((m) => `<option value="${m.id}" ${m.id === calc.mob ? 'selected' : ''}>${esc(m.name)} (${fmtLevel(m.level)})</option>`).join('')}</optgroup>`).join('')}</select></label>
      </div>
    </div>
    <div class="stack">
      <div class="card">
        <h3>내 능력치</h3>
        <dl class="stats">
          <div class="stat"><dt>${cls.dmgType === 'magic' ? '마법' : '물리'} 공격력</dt><dd>${fmt(st.atk)}</dd></div>
          <div class="stat"><dt>최대 HP</dt><dd>${fmt(st.maxHp)}</dd></div>
          <div class="stat"><dt>최대 MP</dt><dd>${fmt(st.maxMp)}</dd></div>
          <div class="stat"><dt>치명타</dt><dd>${st.crit}%</dd></div>
          <div class="stat"><dt>장비 공격력</dt><dd>${fmt(st.gearAtk)}</dd></div>
        </dl>
      </div>
      ${mob ? `<div class="card"><h3>${esc(mob.name)}에게 받는 피해</h3><p class="result-big">${fmt(mobHit.mn)} ~ ${fmt(mobHit.mx)}</p><p class="muted small" style="margin:0">${mob.attack.cdSec}초마다 한 번 · HP ${fmt(st.maxHp)} 기준 약 ${Math.ceil(st.maxHp / ((mobHit.mn + mobHit.mx) / 2))}대 버팀 · 대상 HP ${fmt(mob.hp)}</p></div>` : ''}
    </div>
  </div>
  <div style="margin-top:12px">${table(['공격', { t: '계수', c: 'r' }, { t: '피해', c: 'r' }, { t: '치명타', c: 'r' }, { t: '1회 기대값', c: 'r' }, { t: mob ? '처치 횟수' : '처치', c: 'r' }], [rows])}</div>
  <p class="muted small" style="margin-top:8px">기대값은 편차와 치명타 확률(${st.crit}%)을 반영한 평균입니다. 여러 타를 치는 공격은 모든 타를 합한 값입니다. 스킬 조건(처형 HP 조건·장판 틱 수·다발 명중 수)은 따로 곱하세요.</p>`;
}
function bindCalc() {
  const root = document.getElementById('calc-root');
  if (!root) return;
  root.addEventListener('change', (e) => {
    const t = e.target;
    const k = t.dataset.k;
    if (k === 'cls') resetCalcFor(t.value);
    else if (k === 'level') {
      calc.level = inputLevel(t.value);
    } else if (k) calc[k] = t.value;
    if (t.dataset.gear) calc.gear[t.dataset.gear] = { id: t.value, enh: calc.gear[t.dataset.gear]?.enh ?? 0 };
    if (t.dataset.enh) calc.gear[t.dataset.enh] = { id: calc.gear[t.dataset.enh]?.id ?? '', enh: Number(t.value) };
    renderCalc();
  });
  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'gear') calc.gear = defaultGear(classOf(calc.cls), calc.level);
    else return;
    renderCalc();
  });
  renderCalc();
}

// ── 페이지: 드랍률 ──
function pageDrops() {
  const c = D.constants;
  const g = c.grades;
  const gearAll = (mob) => {
    const gearIds = mob.loot.entries.filter((e) => EQUIP.includes(M.items.get(e.itemId)?.kind));
    return 1 - gearIds.reduce((m, e) => m * (1 - e.chance), 1);
  };
  // 탐험 던전 몬스터는 떨어뜨리는 것이 없다(보상은 완주 때)
  const fieldMobs = D.mobs.filter((m) => m.kind !== 'raidAdd' && m.kind !== 'worldBossAdd' && !m.explore).sort((a, b) => a.level - b.level);
  const mobRows = fieldMobs.map((m) => {
    const other = m.loot.entries.filter((e) => !EQUIP.includes(M.items.get(e.itemId)?.kind)).map((e) => `${esc(M.items.get(e.itemId)?.name ?? e.itemId)} ${pct(e.chance)}`).join(', ');
    const gear = gearAll(m);
    return tr([mobLink(m.id), MOB_KIND[m.kind], R(`${fmt(m.loot.gold[0])}~${fmt(m.loot.gold[1])}`), R(gear ? pct(gear) : '—'), R(gear ? `T${m.gearTier}` : '—'), gear ? `<a href="#/mobs/${esc(m.id)}">등급표</a>` : '—', `<span class="small">${other || '—'}</span>`]);
  });
  const chestRows = (D.hills ? [D.hills] : []).map((isl) => {
    const loot = isl.chests.loot;
    const gearIds = loot.entries.filter((e) => EQUIP.includes(M.items.get(e.itemId)?.kind));
    const gearP = 1 - gearIds.reduce((m, e) => m * (1 - e.chance), 1);
    const potion = loot.entries.find((e) => M.items.get(e.itemId)?.kind === 'potion');
    const potionMin = potion?.qty?.[0] ?? 1;
    const potionMax = potion?.qty?.[1] ?? potionMin;
    const potionText = potion ? `${pct(potion.chance)} · ${potionMin === potionMax ? fmt(potionMin) : `${fmt(potionMin)}~${fmt(potionMax)}`}개` : '—';
    const scroll = loot.entries.find((e) => e.itemId === D.scrolls.id);
    const gearTier = M.items.get(gearIds[0]?.itemId)?.tier;
    return tr([islandLink(isl.id), R(`${fmt(loot.gold[0])}~${fmt(loot.gold[1])}`), R(potionText), R(pct(loot.entries.find((e) => e.itemId === 'scroll_return')?.chance ?? 0)), R(`${pct(gearP)}${gearTier ? ` · T${gearTier}` : ''}`), R(scroll ? pct(scroll.chance) : '—')]);
  });
  const gradeRows = g.list.map((r) => tr([`<span class="rar-${r.id}">${esc(r.name)}</span>`, R(`${r.step}칸`), ...g.mulExamples.map((ex) => R(`×${ex.mul.find((x) => x.rarity === r.id).mul}`))]));
  const tierRows = D.tiers.map((t) => tr([R(`T${t.tier}`), esc(t.set), R(`${fmtLevel(t.fromLevel)}`), R(t.band), t.shops.map(islandLink).join(', ') || '—', t.bosses.map(mobLink).join(', ') || '—']));
  const raidSetRows = D.raidSets.map((s) => tr([R(s.rank), s.raidId ? islandLink(s.raidId) : esc(s.raidName), R(`${fmtLevel(s.reqLevel)}`), esc(`${s.prefix} 세트`), s.bossId ? mobLink(s.bossId) : '—']));
  const inf = D.infinite;
  // 파티 베리 나눔 섬(처치 베리를 경험치처럼 인원 몫만 — 잠긴 섬은 D.islands에 없다)
  const goldSplit = D.islands.filter((isl) => isl.partyGoldSplit).map((isl) => islandLink(isl.id)).join(', ');
  const raidRows = D.raids.filter((r) => !r.closed).map((r) => {
    const set = raidGearSet(r);
    const rates = raidRatesHtml(r), first = r.rewards.firstClear;
    return tr([islandLink(r.id), R(`${fmtLevel(r.minLevel)}`), `${set ? `${esc(set.prefix)} 세트` : '보스 세트'}${rates ? ` ${rates}` : ''}${first ? ` · 캐릭터 첫 클리어 때 원하는 부위 1개를 <span class="rar-${first}">${esc(rarName(first))}</span> 등급으로(히든 직업 제외)` : ''}${r.dawn ? ` · ${itemLink(r.dawn)} 1명(파티장 지정 또는 무작위)` : ''}`, r.rewards.items.map((i) => `${esc(M.items.get(i.itemId)?.name)} ×${i.qty}`).join(', ') || '—']);
  });
  const wbRows = D.worldBosses.map((w) => tr([islandLink(w.islandId), R(`지분만큼(최소 ${w.floorSharePct}%)`), [w.rewards.legendaryChance ? `전설 등급 min(100%, ${pct(w.rewards.legendaryChance)} × 몫)(내 레벨 티어 장비 부위)` : '', `${itemLink(w.rareDrop.itemId)} ${pct(w.rareDrop.chance)} × 내 기여 ÷ 1위`].filter(Boolean).join(' · '), `풀 ${[w.rewards.gold > 0 ? `${fmt(w.rewards.gold)} 베리` : '', `${esc(D.gems.name)} ${w.rewards.gems[0]}~${w.rewards.gems[1]}개`, w.rewards.items.map((i) => `${esc(M.items.get(i.itemId)?.name)} ${i.qty[0]}~${i.qty[1]}개`).join(', ')].filter(Boolean).join(' · ')} · 경험치(${fbossExp(w)})`]));
  return `
    ${head('드랍률', '게임 서버의 전리품 규칙 그대로입니다.')}
    <h2 style="margin-top:0">몬스터 한 마리를 잡으면</h2>
    <ol class="plain">
      <li><b>베리</b>: 처치에 함께한 사람마다 따로 굴려 바로 들어옵니다(줍지 않아도 됨).${goldSplit ? ` 단, ${goldSplit}에서는 경험치처럼 인원수로 나눠 받습니다 — 1인당 (1 + ${c.partyExpBonus} × (인원 − 1)) ÷ 인원(2명 ${Math.round(((1 + c.partyExpBonus) / 2) * 100)}%, 4명 ${Math.round(((1 + c.partyExpBonus * 3) / 4) * 100)}%).` : ''}</li>
      <li><b>전리품</b>: 몬스터 드랍표의 항목마다 <b>독립적으로</b> 한 번씩 굴립니다. 몬스터당 한 번이며, 바닥에 떨어진 뒤 ${c.dropOwnerSec}초 동안은 처치에 함께한 사람(파티 포함)만 보고 주울 수 있고(다른 사람 화면에는 보이지 않음), ${c.dropDespawnSec}초 뒤 사라집니다. ${itemLink(D.scrolls.id)}도 몬스터마다 정해진 확률로 나옵니다.</li>
      <li><b>장비</b>: 몬스터마다 정해진 장비가 떨어지면 <a href="#/drops#grades">등급</a>을 한 번 굴립니다. 정예는 레벨 보너스를 뺀 원종 레벨의 티어입니다.</li>
    </ol>

    <h2 id="grades">장비 등급</h2>
    <p>장비의 등급은 아이템 종류가 아니라 <b>얻을 때 굴려서</b> 정해집니다. 등급은 ${g.list.map((r) => `<span class="rar-${r.id}">${esc(r.name)}</span>`).join(' → ')} 6단계입니다. 티어 장비·레이드 세트 모두 ${esc(g.mergeCaps.name)}까지 합성할 수 있고, ${esc(rarName('unique'))}는 레이드 보스 드랍으로만 나옵니다.</p>
    ${table(['등급', { t: '칸', c: 'r' }, ...g.mulExamples.map((ex) => ({ t: `T${ex.tier} (${esc(ex.name)}) 검 일반 대비`, c: 'r' }))], gradeRows)}
    <p class="muted small" style="margin-top:8px">등급별 기본값은 장비마다 표로 정해져 있습니다(아이템 페이지 「등급별 수치」). 위 배율은 태초의 검(T1)·T5 검 기준 일반 대비 비율입니다.</p>
    ${table(['어디서', '등급'], [
      tr(['일반 필드 몬스터의 티어 장비', '몬스터마다 다릅니다. 몬스터 이름을 누르면 등급별 확률을 볼 수 있습니다.']),
      tr(['정예의 티어 장비', esc(g.fieldText)]),
      tr(['섬 보스의 티어 장비', esc(g.fieldBossText)]),
      ...(chestRows.length ? [tr(['노을 언덕 보물상자의 티어 장비', esc(g.chestText)])] : []),
      tr([`${esc(inf.name)} — 티어 장비`, `${esc(g.infiniteText)} · 웨이브 클리어마다 ${pct(g.infiniteChance.wave)}(보스 웨이브 ${pct(g.infiniteChance.boss)}) · ${inf.gear.floorsPerTier}층마다 한 티어씩(1~${inf.gear.floorsPerTier}층 T1, ${inf.gear.floorsPerTier + 1}~${inf.gear.floorsPerTier * 2}층 T2 …), 내 레벨 티어까지`]),
      tr([`${esc(inf.name)} — 레이드 세트`, `${g.infiniteRaidRoll.fromWave}웨이브부터 웨이브 클리어마다 ${rarName('legendary')} ${pct(g.infiniteRaidRoll.legendary)} · ${rarName('unique')} ${pct(g.infiniteRaidRoll.unique)}(10웨이브마다 +${pct(g.infiniteRaidRoll.uniquePer10)}) (내가 입장할 수 있는 가장 높은 레이드 세트)`]),
      tr(['레이드 클리어', '레이드마다 등급별 확률을 따로 굴려, 나온 등급마다 그 보스 전용 세트 1점(<a href="#/drops#raid-rewards">레이드 보상</a>)']),
    ])}
    <p class="muted small" style="margin-top:8px">같은 장비·같은 등급 세 개를 <a href="#/growth#merge">합성</a>하면 한 등급 위가 됩니다. 등급 개편 전의 전설·영웅·유니크 전용 장비는 가진 것은 그대로 쓰지만 더 이상 나오지 않습니다.</p>
    <h3 id="absolute"><span class="rar-absolute">${esc(g.absolute.name)}</span> 장비</h3>
    <p>굴려서 나오는 등급 위에 따로 있는 최상위 장비입니다. 부위마다 지금 얻을 수 있는 가장 센 ${esc(rarName('unique'))} 장비(+0)의 <b>${g.absolute.overUnique}배</b> 수치에 모든 능력치 +${g.absolute.allStat}이 붙고, 착용 ${fmtLevel(g.absolute.reqLevel)}입니다. 귀속이 아니라 거래·거래소 등록·계정 창고 보관을 할 수 있습니다.</p>
    <p>${g.absolute.raids.map((r) => `${islandLink(r.raid)} <b>${+(r.chance * 100).toFixed(5)}%</b>`).join(' · ')} — 클리어마다 참가자 각자 그 확률로 자기 직업이 낄 수 있는 ${esc(g.absolute.name)} 장비 1점이 나옵니다(이벤트 배율 없음, 나오면 서버 전체 공지). 후보: ${g.absolute.items.map((id) => itemLink(id)).join(' ')}</p>
    ${note(`처치에 함께한 사람: 막타를 친 사람과 한 대라도 때린 사람, 그리고 그 파티원 중 같은 맵(같은 채널)에 있는 사람 모두입니다. 가상 유저(봇) 파티 덕에만 함께한 경우 베리·경험치가 ${pct(c.botCarryShare)}로 줄어듭니다.`)}

    <h2 id="tiers">장비 티어 (T1~T${D.tiers.length})</h2>
    <p class="muted small">티어는 레벨 구간입니다. 티어 장비는 <b>그 티어 시작 레벨</b>부터 낄 수 있고, 한 티어에 장비 11종(직업 무기 5 + 공용 6부위)이 있습니다. 섬 상점은 그 섬 레벨대에 걸친 티어를 모두 팝니다.</p>
    ${table([{ t: '티어', c: 'r' }, '장비 세트', { t: '착용', c: 'r' }, { t: '레벨 구간', c: 'r' }, '파는 상점', '떨어뜨리는 섬 보스'], tierRows)}

    <h2 id="raid-sets">레이드 세트</h2>
    <p class="muted small">레이드 보스마다 전용 세트가 하나씩 있습니다. 레이드를 클리어하면 레이드마다 정해진 등급별 확률을 따로 굴려, 나온 등급마다 그 세트 중 쓸 수 있는 부위 1점을 받습니다(<a href="#/drops#raid-rewards">레이드 보상</a>). 순위는 티어 곡선 위의 기준점이라 수치와 제련 비용에 쓰입니다. 강화·각성 비용은 장비 등급으로 정해집니다.</p>
    ${table([{ t: '순위', c: 'r' }, '레이드', { t: '입장', c: 'r' }, '장비 세트', '보스'], raidSetRows)}

    <h2>몬스터별 드랍</h2>
    <p class="muted small">장비 칸은 해당 몬스터의 장비 중 하나 이상이 떨어질 확률입니다. 몬스터 이름을 누르면 품목별 획득 확률과 획득 후 등급표를 볼 수 있습니다.</p>
    ${table(['몬스터', '종류', { t: '베리', c: 'r' }, { t: '장비', c: 'r' }, { t: '티어', c: 'r' }, '등급표', '기타'], mobRows, { scroll: true })}

    ${chestRows.length ? `<h2 id="chests">노을 언덕 보물상자</h2>
    <p class="muted small">아주 드물게 ${itemLink('primal_sword')}도 나옵니다.</p>
    ${table(['섬', { t: '베리', c: 'r' }, { t: '회복 물약', c: 'r' }, { t: '귀환 두루마리', c: 'r' }, { t: '장비(아무거나)', c: 'r' }, { t: '강화서', c: 'r' }], chestRows)}` : ''}

    <h2 id="ruby">루비</h2>
    <p>${RUBY_NOTE} 1루비는 ${D.ruby.krw}원 기준입니다.</p>
    <ul class="plain small">
      <li><b>무료 루비</b>: ${freeRubyText()}. 같은 계정의 모든 캐릭터가 한 상한을 나눠 쓰고, 한국 시간 0시에 다시 채워집니다. 상점 루비 탭과 지갑 줄에 오늘 남은 양이 보입니다.</li>
      <li>농사·결투장 정식 경기 말고 모든 콘텐츠에서 나옵니다. 몬스터 처치는 필드·레이드·던전 어디서나 굴리고, 봇이 대신 잡아 준 처치와 후원자 추가·면제 회차는 받지 않습니다. 충전·운영자 지급·출석 이벤트 루비는 상한과 따로입니다.</li>
    </ul>
    ${table(['출처', { t: '확률', c: 'r' }, { t: '개수', c: 'r' }], [
      ...D.ruby.drops.map((d) => tr([esc(d.label), R(d.chance >= 1 ? '확정' : pct(d.chance)), R(`${d.qty[0]}~${d.qty[1]}개`)])),
      ...D.tavern.tiers.map((t) => tr([`선술집 의뢰 · ${esc(t.name)}`, R('확정'), R(`${t.ruby}개`)])),
    ])}
    ${cashShopSection()}
    ${cosGachaSection()}
    ${cosmeticsSection()}

    <h2 id="gems">${esc(D.gems.name)} · 고급 상자</h2>
    <p><b>${esc(D.gems.name)}</b>은 ${[D.gems.drop.raid && '레이드', esc(D.infinite.name), D.gems.drop.elite && '필드 정예 몬스터'].filter(Boolean).join(' · ')}에서 낮은 확률로, 필드 보스 원정에서는 확정으로 나오는 재화입니다(<b>계정 공용</b> — 같은 계정의 모든 캐릭터가 한 잔액을 함께 씁니다). 노을마을의 ${esc(npcNameOfRole('gem'))}에게서 쓸 수 있습니다(한 번에 ${D.gems.buyMax}개까지). ${fmtLevel(D.relics.level, "Lv ")}부터는 <a href="#/growth#relics">유물</a> 뽑기에도 씁니다.</p>
    <div class="grid g2">
      <div class="card">
        <h3>얻는 곳</h3>
        <ul class="plain small">
          ${D.gems.drop.raid ? `<li>레이드 클리어 1회: ${pct(D.gems.drop.raid.chance)} 확률로 ${D.gems.drop.raid.qty[0]}~${D.gems.drop.raid.qty[1]}개(참가자마다 따로)</li>` : ''}
          <li>${esc(D.infinite.name)} 웨이브 클리어: ${pct(D.gems.drop.wave.chance)} 확률로 ${D.gems.drop.wave.qty[0]}개, <b>${D.gems.drop.wave.highFromWave}웨이브부터 ${pct(D.gems.drop.wave.high)}</b> 확률로 ${D.gems.drop.wave.highQty[0]}~${D.gems.drop.wave.highQty[1]}개. 보스 웨이브는 확률 ×${D.gems.drop.wave.bossMul}</li>
          ${D.gems.drop.elite ? `<li>필드 정예 몬스터 처치: ${pct(D.gems.drop.elite.chance)} 확률로 ${D.gems.drop.elite.qty[0]}개(처치에 함께한 사람마다 따로, 레이드 · 던전 안 제외)</li>` : ''}
          <li>생활 행동(채굴 · 낚시 1회, 농사 거두기 1칸): 채굴 ${pct(D.gems.drop.life.mine)} · 낚시 ${pct(D.gems.drop.life.fish)} · 농사 ${pct(D.gems.drop.life.farm)} 확률로 ${D.gems.drop.life.qty[0]}개</li>
          ${D.worldBosses.map((w) => `<li><a href="#/world#wb-${esc(w.id)}">${esc(w.name)}</a>: 기여한 사람 모두 풀 ${w.rewards.gems[0]}~${w.rewards.gems[1]}개 × 내 몫(최소 ${w.floorSharePct}%, 확률 반올림)</li>`).join('')}
          <li>선술집 의뢰 보상: ${D.tavern.tiers.map((t) => `${esc(t.name)} ${t.gems}개`).join(' · ')} — <a href="#/world#tavern">선술집 의뢰</a></li>
          <li>게스트 계정 연동(이름·비밀번호 또는 Google): <b>계정당 한 번</b> ${D.gems.link.gems}개 — 연동 뒤 처음 입장할 때 계정에 들어옵니다. 게스트 캐릭터가 ${fmtLevel(D.gems.link.promptLevel, "Lv.")}에 오르면 연동을 권하는 창이 뜹니다</li>
        </ul>
        <h3 style="margin-top:12px">젬 상점</h3>
        ${table(['물건', { t: '젬', c: 'r' }, '효과'], D.gems.shop.map((e) => tr([itemLink(e.itemId), R(`<span style="white-space:nowrap">${e.gems}</span>`), `<span class="small">${esc(M.items.get(e.itemId)?.desc ?? '')}</span>`])))}
        <p class="muted small" style="margin-top:8px">가방 확장권 1장 = 가방 +${D.gems.bag.step}칸(제한 없이 계속, 캐릭터마다). 계정 창고는 누구나 기본 ${D.gems.storage.base}칸을 쓰고, 창고 구매권 1장마다 +${D.gems.storage.step}칸(구매분 최대 ${D.gems.storage.max}칸) 늘어납니다. 창고는 노을마을 ${esc(npcNameOfRole("storage"))}에게서 열며 같은 계정의 모든 캐릭터(부캐릭터 포함)가 아이템과 베리를 함께 씁니다. 귀속 아이템은 넣을 수 없습니다.</p>
        <p class="muted small">캐릭터 칸: 계정마다 기본 ${D.charSlots.base}칸이고, 캐릭터 선택 화면의 「칸 늘리기」에서 ${esc(D.gems.name)} ${D.charSlots.gems}개로 1칸씩 최대 ${D.charSlots.buyMax}번 늘립니다(늘린 칸은 계정에 영구히 남습니다).</p>
      </div>
      <div class="card">
        <h3>${itemLink('premium_box')}</h3>
        <p class="small muted"><b>2026-10-09부터 더 이상 얻을 수 없습니다</b>(젬 상점 판매·출석 보상 종료). 이미 가진 상자는 열 수 있고, 여는 사람의 직업·레벨 티어에 맞춰 아래 중 하나가 나옵니다(장비는 내 레벨 티어 장비 부위).</p>
        ${table(['결과', { t: '확률', c: 'r' }], [
          tr([`<span class="rar-unique">유니크 등급</span> 레이드 세트 장비(들어갈 수 있는 가장 높은 레이드, 아직 없으면 첫 레이드)`, R(pct(D.gems.premium.unique))]),
          tr([`<span class="rar-legendary">전설 등급</span> 장비(들어갈 수 있는 레이드가 있으면 ${pct(D.gems.premium.raidShare)}는 가장 높은 레이드 세트, 나머지는 레벨 티어 장비)`, R(pct(D.gems.premium.legendary))]),
          tr([`<span class="rar-epic">영웅 등급</span> 장비(전설과 같은 방식)`, R(pct(D.gems.premium.epic))]),
          tr([`베리 ${fmt(D.gems.premium.gold[0])}~${fmt(D.gems.premium.gold[1])} + 강화서 ${D.gems.premium.scrolls[0]}~${D.gems.premium.scrolls[1]}장`, R(pct(1 - D.gems.premium.unique - D.gems.premium.legendary - D.gems.premium.epic))]),
        ])}
        <p style="margin-top:10px">천장은 없습니다 — 매번 위 확률로만 나옵니다.</p>
      </div>
    </div>

    ${attendanceSection()}

    ${playtimeSection()}

    ${halloweenSection()}

    <h2 id="raid-rewards">레이드 보상</h2>
    ${table(['레이드', { t: '입장', c: 'r' }, '장비', '고정 보상'], raidRows)}
    <p class="muted small" style="margin-top:8px">레이드 장비는 참가자마다, 등급마다 따로 굴리며(한 번에 여러 등급이 나올 수 있음) 내 직업이 쓸 수 있는 부위 중에서만 뽑힙니다.${D.gems.drop.raid ? ` 클리어마다 ${pct(D.gems.drop.raid.chance)} 확률로 ${esc(D.gems.name)}도 나옵니다.` : ''}</p>

    <h2>필드 보스 원정 보상</h2>
    ${table(['전장', { t: '기여 지분', c: 'r' }, '장비', '고정 보상'], wbRows)}
    <p class="muted small" style="margin-top:8px">기여(보스에게 넣은 피해 + 지원·치유 점수)가 있는 사람 모두가 보상 풀을 지분만큼(최소 보장 몫까지) 나눠 받습니다. 지원은 내 강화(전투의 노래·3차 동료 버프·받는 피해 증가)로 아군 피해가 늘어난 몫 × ${c.worldBossSupWeight}(가장 많이 때린 사람 피해의 ${Math.round(c.worldBossSupCap * 100)}%까지), 치유는 보스와 싸우는 동안 다른 사람을 채운 양 × ${c.worldBossHealWeight}(자기 회복은 빼고)이며, 둘을 합쳐 가장 많이 때린 사람 피해의 ${Math.round(c.worldBossAssistCap * 100)}%까지만 셉니다. 모두 쓰러지거나 떠나도 보스 체력과 기여도는 그대로 남습니다. 시간이 다 되어 보스가 물러나면 깎은 HP 비율만큼만 받고, 전설 장비 · 희귀 드랍은 처치 때만 나옵니다. 전장을 떠나 다른 곳에 있어도 받고, 접속을 끊었으면 그 캐릭터로 다음에 들어올 때 받습니다. 처치 경험치와 전리품은 없습니다.</p>`;
}
const CASH_KIND = { starter: '스타터 팩', subscription: '월정액', rubyMonthly: '월간 루비', pass: '레벨 패스', pet: '펫', blessing: '서버 축복', bundle: '아이템', cosmetic: '꾸미기' };
/** 루비 상점: 상품 표(꾸미기 상품은 꾸미기 표로) · 월정액·월간 루비·자석펫·축복·패스·선물 규칙 · 레벨 패스 단계별 보상 */
function cashShopSection() {
  const cs = D.cashShop;
  const mp = cs.magnetPet;
  const sup = cs.supporter;
  const bl = cs.blessing;
  const rm = cs.rubyMonthly;
  const STEP_NAME = { relic: '유물', pet: '펫' };
  const limit = (p) => (p.perAccountMax ? `계정당 ${p.perAccountMax}번` : p.perWeekMax ? `계정당 주 ${p.perWeekMax}번(월요일 0시 초기화)` : p.perDayMax ? `계정당 하루 ${p.perDayMax}번` : p.step ? `${STEP_NAME[p.step.line] ?? p.step.line} 스텝업 ${p.step.n}단계 · 순서대로, 5단계 다음 주 월요일부터 다시` : '');
  const rows = cs.products.filter((p) => p.kind !== 'cosmetic').map((p) => tr([
    `<b>${esc(p.name)}</b><div class="muted small">${[CASH_KIND[p.kind] ?? p.kind, limit(p)].filter(Boolean).map(esc).join(' · ')}</div>`,
    R(`${fmt(p.priceRuby)}루비<div class="muted small">${fmt(p.priceKrw)}원</div>`),
    `<span class="small">${p.contents.map(esc).join('<br>')}</span><div class="muted small">${esc(p.desc)}</div>`,
  ]));
  const passes = cs.passes.map((p) => `<details style="margin-top:12px"><summary>${esc(p.name)} 단계별 보상 (Lv${p.from}~${p.to} · ${p.steps.length}단계)</summary>${table([{ t: '단계', c: 'r' }, '무료 줄', '유료 줄'], p.steps.map((s) => tr([R(`Lv${s.level}`), `<span class="small">${s.free.map(rewardText).join('<br>')}</span>`, `<span class="small">${s.paid.map(rewardText).join('<br>')}</span>`])))}</details>`).join('');
  return `
    <h2 id="cash-shop">루비 상점</h2>
    <p>메뉴(ESC) › <b>상점</b>에서 루비로 삽니다. 루비는 계정 공용(계정 귀속)이고 1루비는 ${D.ruby.krw}원 기준입니다. 무료 루비 얻는 곳은 <a href="#/drops#ruby">루비</a>를 보세요. 꾸미기 상품은 아래 <a href="#/drops#cosmetics">꾸미기</a> 표에 있습니다.</p>
    ${table(['상품', { t: '값', c: 'r' }, '구성'], rows)}
    <ul class="plain small" style="margin-top:12px">
      <li><b>모험가 월정액</b>: 계정의 모든 캐릭터에 ${sup.days}일 동안 혜택이 붙습니다. 쓰는 중에 또 사면 ${sup.days}일이 더해집니다(최대 ${sup.maxDays}일). 경험치 +${pct(sup.expBonus)}는 다른 경험치 보너스와 더합니다(<a href="#/growth#exp-bonus">경험치 배율</a>). 생활 경험치(채굴·낚시·농사) +${pct(sup.lifeExpBonus)}도 다른 생활 경험치 보너스와 더하고, 수확량·행운은 그대로입니다. 가방 뒤에 생활 아이템만 들어가는 <b>생활 가방 ${sup.lifeBagSlots}칸</b>이 붙고 생활 아이템은 이 칸부터 채웁니다(구독이 끝나면 꺼내기만 됩니다). 전용 오라·궤적과 밀짚모자·낚싯대 외형 꾸미기는 구독 중에만 장착합니다.</li>
      ${rm ? `<li><b>${esc(rm.name)}</b>: 충전한 루비로만 삽니다(무료 루비는 쓸 수 없습니다). 산 날부터 ${rm.days}일 동안 매일 루비 ${rm.daily}개, 모두 ${fmt(rm.daily * rm.days)}개를 받습니다(한국 시간 0시 기준). 접속하지 않은 날 몫은 다음 접속 때 한꺼번에 들어옵니다. 받는 루비는 무료 루비라 선물에 쓸 수 없고, 하루 무료 루비 상한과는 따로 셉니다. 받는 중에 또 사면 ${rm.days}일이 더해집니다(남은 기간 최대 ${rm.maxDays}일).</li>` : ''}
      <li><b>${esc(mp.name)}</b>: 계정의 모든 캐릭터 곁을 떠다니며 주변 드랍을 끌어와 줍습니다. 자동 줍기 거리가 기본 ${mp.basePickup}의 ${mp.pickupRadius}배가 됩니다. 계정에 영구로 남고, 모험가 월정액을 사면 함께 받습니다. ${esc(mp.name)}을 이미 가진 계정은 월정액을 ${fmt(mp.priceRuby)}루비 싸게 삽니다.</li>
      <li><b>서버 축복</b>: 받는 순간 서버 전체에 ${bl.minutes / 60}시간 동안 경험치 +${pct(bl.expBonus)}가 붙습니다. 축복 중에 또 받으면 시간이 늘어납니다(남은 시간 최대 ${bl.maxQueueMinutes / 60}시간). 계정당 하루 ${bl.perAccountPerDay}번까지 삽니다.</li>
      <li><b>레벨 패스</b>: 무료 줄은 누구나, 유료 줄은 패스를 산 계정만 받습니다. 캐릭터마다 그 단계 레벨에 닿으면 상점 창에서 각자 받고, 지난 단계도 받을 수 있습니다. 유료 줄 보상은 강화서 말고는 귀속입니다.</li>
      ${(() => { const sp = cs.passes.find((p) => p.line === 'style'); const prod = sp && cs.products.find((p) => p.id === sp.id); return sp && prod ? `<li><b>${esc(sp.name)}</b>: 꾸미기만 주는 패스로 값은 모험가 월정액과 같고(${fmt(prod.priceRuby)}루비) 계정당 한 번 삽니다. Lv${sp.from}~${sp.to} ${sp.steps.length}단계 모두 유료 줄에 꾸미기가 하나씩 있고, 마지막 Lv${sp.steps[sp.steps.length - 1].level}은 이 패스에서만 나오는 ${rewardText(sp.steps[sp.steps.length - 1].paid[0])}입니다. 무료 줄도 몇 단계는 꾸미기, 나머지는 물약입니다. 꾸미기는 계정 소유라 한 캐릭터가 받으면 모든 캐릭터가 쓰고 능력치 효과는 없습니다. 레벨 패스와 진행이 따로입니다.</li>` : ''; })()}
      <li><b>친구 선물</b>: 충전한 루비로 산 상품을 <a href="#/world#friends">친구</a>에게 선물할 수 있습니다(게임에서 얻은 무료 루비는 계정 귀속이라 선물에 쓸 수 없습니다). 선물은 친구 우편함으로 가고 친구가 받는 캐릭터에서 열립니다. 구매 제한은 받는 계정 기준입니다.</li>
    </ul>
    ${passes}`;
}
/** 꾸미기: 능력치 없음 · 계정 소유 · 칸마다 하나 장착. 얻는 곳은 build.ts가 붙인다 */
function cosmeticsSection() {
  const cm = D.cosmetics;
  const slotName = (id) => cm.slots.find((s) => s.id === id)?.name ?? id;
  const rows = cm.list.map((c) => tr([
    `<span class="name-cell">${c.img ? `<img class="ico sm" src="${esc(c.img)}" alt="" loading="lazy" width="40" height="40">` : ''}<b style="color:${esc(c.color)}">${esc(c.name)}</b></span><div class="muted small">${esc(c.desc)}</div>`,
    esc(slotName(c.slot)),
    `<span class="small">${c.sources.map(esc).join('<br>')}</span>`,
  ]));
  return `
    <h2 id="cosmetics">꾸미기</h2>
    <p>꾸미기는 능력치 효과 없이 모양만 바꿉니다. 계정이 가지며, 캐릭터마다 ${cm.slots.map((s) => esc(s.name)).join(' · ')} 칸에 하나씩 장착합니다. 장착한 꾸미기는 주변 사람에게도 보입니다.</p>
    ${table(['꾸미기', '칸', '얻는 곳'], rows)}`;
}
/** 치장 뽑기: 회차별 상품표 · 값 · 천장 · 뽑기권 얻는 곳 */
function cosGachaSection() {
  const G = D.cosGacha;
  const now = Date.now();
  const kst = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10).replace(/-/g, '.');
  const prize = (p) => (p.cosmeticId ? `꾸미기 <a href="#/drops#cosmetics"><b>${esc(p.name)}</b></a>` : p.itemId ? `${itemLink(p.itemId)} ×${p.qty}` : `${fmt(p.gold)} 베리`);
  const seasonTable = (s) => table(['등급', '상품', { t: '확률', c: 'r' }], s.prizes.map((p) => tr([`<span class="rar-${p.grade}">${esc(rarName(p.grade))}</span>`, prize(p), R(`${p.rate}%`)])));
  const seasonHead = (s) => `<h3>${esc(s.name)} ${now < s.start ? '<span class="chip">예정</span>' : now < s.end ? '<span class="chip accent">진행 중</span>' : ''} <span class="chip">${kst(s.start)} ~ ${esc(s.endText)}</span></h3>`;
  const seasons = [...G.seasons].sort((a, b) => b.start - a.start);
  const live = seasons.filter((s) => now < s.end);
  const past = seasons.filter((s) => now >= s.end);
  const tk = G.tickets;
  const raidName = (id) => esc(M.raids.get(id)?.name ?? id);
  return `
    <h2 id="cos-gacha">치장 뽑기</h2>
    <p>상점의 「치장 뽑기」에서 회차마다 바뀌는 <b>뽑기 전용 꾸미기</b>를 뽑습니다. 1회에 ${itemLink(G.ticketId)} 1장을 쓰고, 모자란 회차는 루비로 냅니다: <b>1회 ${G.ruby.one}루비 · ${G.multi}회 ${G.ruby.multi}루비</b>(10회는 회당 ${G.ruby.multi / G.multi}루비).</p>
    <ul class="plain small">
      <li><b>가진 꾸미기는 나오지 않습니다.</b> 그 몫은 같은 등급의 아직 없는 꾸미기가 나눠 갖고, 한 등급을 모두 가졌으면 남은 등급이 원래 비율대로 나눕니다. 그 회차 꾸미기를 모두 가지면 더 뽑을 수 없습니다.</li>
      <li><b>천장</b>: 전설 없이 ${G.pity - 1}번을 뽑으면 ${G.pity}번째는 <b>아직 없는 전설 꾸미기</b>가 확정입니다. 전설이 나오면 처음부터 다시 셉니다. 뽑기권·루비 회차를 모두 세고, 회차가 바뀌어도 이어서 셉니다.</li>
      <li>회차가 끝나면 그 회차 꾸미기는 더 얻을 수 없습니다. 회차 사이에는 뽑을 수 없고, 뽑기권은 계속 모아 다음 회차에 씁니다.</li>
      <li><b>뽑기권 얻는 곳</b>: <a href="#/world#tavern">선술집 의뢰</a> 매우 어려움 ${tk.requestVeryHard}장 · 지옥 ${tk.requestHell}장 · ${raidName('twilight_spire_hell')} ${tk.twilightHell}장 · ${raidName('twilight_spire_doom')} ${tk.twilightDoom}장(클리어) · 필드 사냥 ${pct(G.huntChance)}(${oneIn(G.huntChance)}, 레이드·던전·봇 처치 제외)</li>
    </ul>
    ${live.map((s) => `${seasonHead(s)}${seasonTable(s)}`).join('')}
    ${past.length ? `<details style="margin-top:12px"><summary>지난 회차 ${past.length}개</summary>${past.map((s) => `${seasonHead(s)}${seasonTable(s)}`).join('')}</details>` : ''}`;
}
/** 출석 이벤트: 기간 · 규칙 · 칸별 보상(진행 단계는 보는 날 기준) */
function attendanceSection() {
  const a = D.attendance;
  const today = kstToday();
  const phase = today < a.start ? '시작 전' : today <= a.end ? '진행 중' : today <= a.claimUntil ? '놓친 날 채우기 기간' : '끝남';
  return `
    <h2 id="attendance">출석 이벤트</h2>
    <p><b>${esc(a.name)}</b> <span class="chip">${monthDay(a.start)}~${monthDay(a.end)}</span> <span class="chip">놓친 날 채우기 ~${monthDay(a.claimUntil)}</span> <span class="chip accent">${phase}</span></p>
    <ul class="plain small">
      <li>메뉴(ESC) › <b>이벤트</b> › <b>출석 이벤트</b> 탭(또는 왼쪽 아래 「이벤트」 칩)에서 받습니다. 계정마다 하루(한국 시간) 한 칸이고, 그날 처음 「받기」를 누른 캐릭터가 다음 칸 보상을 받습니다. 같은 계정의 다른 캐릭터는 그날 더 받을 수 없습니다.</li>
      <li>날마다 이어서 오지 않아도 됩니다. 출석 기간이 끝난 뒤에도 ${monthDay(a.claimUntil)}까지는 접속한 날마다 놓친 칸을 하나씩 채울 수 있습니다(모두 ${a.days}칸).</li>
      <li>아이템은 받는 캐릭터에 귀속되고, 베리는 받는 캐릭터에게, ${esc(D.gems.name)}은 계정에 들어옵니다. 가방이 모자라면 아무것도 받지 않으니, 가방을 비우고 그날 다시 받으면 됩니다.</li>
      ${a.magnetDay ? `<li>${a.magnetDay}일째 칸에는 <b>${esc(a.magnetName)}</b>(${a.magnetDays}일 기간제)이 붙습니다. 이미 ${esc(a.magnetName)}을 영구로 가진 계정은 대신 루비 ${a.magnetRuby}개를 받습니다(하루 무료 루비 상한과 따로).</li>` : ''}
    </ul>
    ${table([{ t: '칸', c: 'r' }, '보상'], a.rewards.map((list, i) => tr([R(`${i + 1}일째`), `<span class="small">${[...list.map(rewardText), ...(i + 1 === a.magnetDay ? [`${esc(a.magnetName)} ${a.magnetDays}일 (이미 있으면 루비 ${a.magnetRuby}개)`] : [])].join('<br>')}</span>`])))}`;
}
/** 접속 이벤트: 하루(한국 시간) 누적 접속 시간 단계 보상 — 상시 */
function playtimeSection() {
  const tiers = D.playtime.tiers;
  const hm = (min) => (min % 60 === 0 ? `${min / 60}시간` : min >= 60 ? `${Math.floor(min / 60)}시간 ${min % 60}분` : `${min}분`);
  return `
    <h2 id="playtime">접속 이벤트</h2>
    <p><span class="chip accent">상시</span> <span class="chip">하루 최대 ${hm(tiers[tiers.length - 1].min)}</span></p>
    <ul class="plain small">
      <li>그날(한국 시간) 게임 안에 있던 시간을 계정마다 모아, 단계 시간에 닿을 때마다 보상을 받습니다. 메뉴(ESC) › <b>이벤트</b> › <b>접속 이벤트</b> 탭(또는 왼쪽 아래 「이벤트」 칩)에서 단계마다 「받기」를 누릅니다.</li>
      <li>같은 계정의 캐릭터를 바꿔 들어가도 시간은 이어집니다. 캐릭터 선택 화면에 있는 시간은 세지 않습니다.</li>
      <li>한국 시간 자정에 시간과 받은 단계가 처음으로 돌아갑니다. 받지 않은 보상은 그날이 지나면 사라집니다.</li>
      <li>보상은 「받기」를 누른 캐릭터가 받습니다. 아이템은 귀속이고, ${esc(D.gems.name)}은 계정에 들어옵니다. 가방이 모자라면 아무것도 받지 않으니, 가방을 비우고 다시 누르면 됩니다.</li>
    </ul>
    ${table([{ t: '접속 시간', c: 'r' }, '보상'], tiers.map((t) => tr([R(hm(t.min)), `<span class="small">${t.rewards.map(rewardText).join('<br>')}</span>`])))}`;
}
/** 할로윈 사탕 모으기: 기간(시각 ms — 끝 시각은 포함하지 않는다) · 사탕 얻는 곳 · 교환소(계정당 한도 · 시즌 보물은 한 번에 1단계) */
function halloweenSection() {
  const h = D.halloween;
  const day = (ms) => { const d = new Date(ms + 9 * 3_600_000); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  const now = Date.now();
  const phase = now < h.start ? '시작 전' : now < h.end ? '사탕 모으는 중' : now < h.claimUntil ? '교환만 가능' : '끝남';
  const d = h.drop;
  const reward = (s) => {
    const r = s.reward;
    if (s.treasure) return `<span class="name-cell"><img class="ico sm" src="${esc(s.treasure.icon)}" alt="" loading="lazy" width="40" height="40"><b>보물 「${esc(s.treasure.name)}」 1단계</b></span><br><span class="muted">${esc(s.treasure.desc)} 1단계마다 ${esc(s.treasure.per)} · ${s.limit}단계 ${esc(s.treasure.max)}</span>`;
    return r.title ? `칭호 <a href="#/growth#titles">${esc(D.titles.find((t) => t.id === r.title)?.name ?? r.title)}</a>`
      : rewardText(r.cosmetic ? { cosmeticId: r.cosmetic } : r);
  };
  return `
    <h2 id="halloween">할로윈 사탕 모으기</h2>
    <p><b>${esc(h.name)}</b> <span class="chip">사탕 모으기 ${day(h.start)}~${day(h.end - 1)}</span> <span class="chip">교환 ~${day(h.claimUntil - 1)}</span> <span class="chip accent">${phase}</span></p>
    <ul class="plain small">
      <li>기간 안에 ${itemLink(h.candyId)}을 모아 메뉴(ESC) › <b>이벤트</b> › <b>할로윈</b> 탭의 교환소에서 보상으로 바꿉니다. 사탕은 귀속이고 팔 수 없습니다.</li>
      <li>사탕 얻는 곳(사탕 모으기 기간에만): 필드 사냥 처치 ${pct(d.huntChance)}(레이드·던전·봇 처치 제외) · 채굴·낚시 ${pct(d.gatherChance)} · 레이드 클리어 ${h.raidCandy[0]}~${h.raidCandy[1]}개(레이드마다 다름) · 일일·보물·히든 던전 완주 ${d.dungeon}개 · 필드 보스 처치 ${d.worldBoss}개 · <a href="#/world#tavern">선술집 의뢰</a> 난이도별 ${d.tavern.join('·')}개. 가방이 가득이면 우편(사냥은 바닥)으로 옵니다.</li>
      <li>교환 한도는 계정마다 셉니다. 아이템은 바꾼 캐릭터에 귀속되고, 가방이 모자라면 바꾸지 않습니다. 이미 가진 꾸미기·칭호는 바꿀 수 없습니다.</li>
      <li>보물은 <a href="#/growth#season">시즌 보물</a>과 같은 계정 공용·영구 효과입니다. 한 번 바꿀 때마다 1단계씩 올라 최고 단계까지 갑니다. 보물 지도 조각으로는 팔지 않습니다.</li>
    </ul>
    ${table(['보상', { t: '사탕', c: 'r' }, { t: '계정당', c: 'r' }], h.shop.map((s) => tr([`<span class="small">${reward(s)}</span>`, R(`${fmt(s.candy)}개`), R(`${s.limit}번`)])))}`;
}


// ── 페이지: 직업·전직 ──
function passiveText(p) {
  return Object.entries(p).map(([k, v]) => `<span class="chip accent">${PASSIVE[k][0]} +${v}${PASSIVE[k][1]}</span>`).join(' ');
}
function pageClasses() {
  return `
    ${head('직업·전직', `기본 직업 ${D.classes.length - 2}개와 히든 직업 2개(${esc(classOf(D.blacksmith.id)?.name ?? '')} · ${esc(classOf(D.alchemist.id)?.name ?? '')}), 전직 갈래 ${D.branches.length}개, 2차 전직 ${D.branches.length}개, 3차 전직 ${D.branches.filter((b) => b.third).length}개`)}
    <div class="grid g3">${D.classes.map((k) => `
      <a class="card class-card" href="#/classes/${k.id}" style="--c:${k.color}">
        ${k.icon ? `<img class="ico lg" src="${esc(k.icon)}" alt="" style="width:64px;height:64px">` : ''}
        <div><b style="font-size:18px;color:var(--text)">${esc(k.name)}</b><div class="muted small">${esc(k.role)}</div>
        <div class="chips" style="margin-top:6px"><span class="chip">${DMG[k.dmgType]}</span><span class="chip">${esc(k.styleName)} 계열</span>${k.id === D.blacksmith.id || k.id === D.alchemist.id ? '<span class="chip accent">히든 직업</span>' : `<span class="chip">갈래 ${D.branches.filter((b) => b.classId === k.id).length}개</span>`}</div></div>
      </a>`).join('')}
    </div>
    <h2>전직 흐름</h2>
    <div class="steps">
      <span class="step"><b>견습</b> ${levelRange(1, D.constants.advanceLevel - 1)} · 직업 기본 스킬 4개</span>${icon('chevron-right')}
      <span class="step"><b>1차 전직</b> ${fmtLevel(D.constants.advanceLevel)} · 섬의 촌장에게 갈래 선택(되돌릴 수 없음)</span>${icon('chevron-right')}
      <span class="step"><b>각성</b> ${fmtLevel(D.constants.awakenLevel)} · 선택 없이 4번 스킬 강화</span>${icon('chevron-right')}
      <span class="step"><b>2차 전직</b> ${fmtLevel(D.constants.secondLevel)} · 촌장에게 의식(갈래마다 정해진 상위 직업)</span>${icon('chevron-right')}
      <span class="step"><b>3차 전직</b> ${fmtLevel(D.constants.thirdLevel)} · 촌장에게 의식, 1~5번 칸 3차 스킬 · 3차 기본 공격 · 직업 기믹</span>
    </div>
    <p class="muted small" style="margin-top:10px">전직하면 2·3·4번 스킬이 갈래 전용 스킬로 바뀌고(공허술사·합주가·전투 시인처럼 1번 스킬까지 바뀌는 갈래도 있습니다) 패시브 능력치가 붙습니다. 2차 전직하면 1~4번 스킬이 모두 훨씬 강한 2차 스킬로 바뀌고 2차 패시브가 1차 패시브에 더해집니다. 3차 전직하면 1~4번 스킬이 모두 3차 스킬로 바뀌고 5번 칸에 궁극기가 생기며, 기본 공격이 갈래 전용 3차 기본 공격으로 바뀌고 걸음·주기·자동 사격으로 터지는 직업 기믹이 늘 켜집니다. 3차 패시브도 더해집니다. 궁극기 가운데 변신은 해골술사의 태고의 골신 하나뿐입니다(켜 둔 동안 거인이 되어 기본 공격이 훨씬 넓어지고 MP가 빠르게 닳습니다).</p>
    ${table(['직업', '갈래', '콘셉트', '패시브', '2차 전직', '2차 패시브', '3차 전직', '3차 패시브'], D.branches.map((b) => tr([esc(classOf(b.classId).name), `<a href="#/classes/${b.classId}#br-${b.id}" style="color:${esc(b.color)}">${esc(b.name)}</a>`, `<span class="small">${esc(b.concept)}</span>`, passiveText(b.passive), `<a href="#/classes/${b.classId}#br2-${b.id}" style="color:${esc(b.second.color)}">${esc(b.second.name)}</a>`, passiveText(b.second.passive), b.third ? `<a href="#/classes/${b.classId}#br3-${b.id}" style="color:${esc(b.third.color)}">${esc(b.third.name)}</a>` : '—', b.third ? passiveText(b.third.passive) : '—'])))}`;
}
function skillRow(s, compareTo) {
  if (!s) return '';
  const chips = [`<span class="chip">${fmtLevel(s.unlockLevel)} 해금</span>`, `<span class="chip">${icon('clock')}${s.cdSec}초</span>`, `<span class="chip">${icon('droplet')}MP ${s.mpCost}</span>`];
  if (s.castSec) chips.push(`<span class="chip">캐스팅 ${s.castSec}초</span>`);
  if (s.toggle) chips.push(`<span class="chip accent">켜기/끄기</span>`, `<span class="chip">${icon('droplet')}지속 마나 ${s.toggle.mpPctPerSec}%/초</span>`);
  if (s.awaken) chips.push('<span class="chip accent">각성</span>');
  if (s.second) chips.push('<span class="chip accent">2차</span>');
  if (s.third) chips.push(`<span class="chip accent">${s.slot === 5 ? (s.toggle ? '3차 궁극 변신' : '3차 궁극기') : '3차'}</span>`);
  const base = compareTo && compareTo.id !== s.id ? `<div class="muted small">기본: ${esc(compareTo.name)}</div>` : '';
  return `<div class="skill-row" id="sk-${esc(s.id)}">${skillIcon(s)}<div><b>${esc(s.name)}</b> <span class="slot" title="슬롯">${s.slot}</span>${base}<div class="meta">${chips.join('')}</div><div class="small">${esc(s.desc)}</div><ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div></div>`;
}
/** 가호(힐러 「치유의 가호」 · 바드 「선율의 가호」): 함께 잡으면 모두가 받는 경험치·강화서 드랍. 가호가 없는 직업은 빈 글 */
function blessSection(k) {
  const b = D.bless.classes.find((x) => x.id === k.id);
  if (!b) return '';
  const n = D.bless.classes.length;
  return `<h2 id="bless">${esc(b.name)}</h2>
    <p>살아 있는 ${esc(k.name)}가 처치에 함께하면 처치를 인정받은 사람 모두가 경험치 +${pct(D.bless.exp)}를 더 받고, 필드 몬스터의 ${itemLink(D.scrolls.id)} 드랍 확률이 ×${D.bless.scrollMul}가 됩니다(혼자 사냥해도, 파티가 아니어도 같습니다). 경험치는 <a href="#/growth#exp-bonus">다른 경험치 보너스</a>에 더합니다.</p>
    <p class="muted small">가호는 직업마다 하나만 셉니다. 가호를 주는 직업은 ${D.bless.classes.map((x) => `${esc(classOf(x.id)?.name ?? x.id)}(<b>${esc(x.name)}</b>)`).join(' · ')}입니다. 모두 함께 있으면 경험치 +${pct(D.bless.exp * n)}, 강화서 드랍 ×${1 + (D.bless.scrollMul - 1) * n}이고, 같은 직업이 여럿이어도 그대로입니다. 쓰러진 사람은 세지 않습니다.</p>`;
}
function pageClass(id) {
  const k = classOf(id);
  if (!k) return notFound();
  if (id === D.blacksmith.id) return pageBlacksmith(k);
  if (id === D.alchemist.id) return pageAlchemist(k);
  const brs = D.branches.filter((b) => b.classId === id);
  const basicLine = k.basic.kind === 'melee' ? `근접 ${k.basic.arc}° · 사거리 ${k.basic.range}` : `투사체 사거리 ${k.basic.range}`;
  const growthRows = k.growth.map((g) => tr([R(`${fmtLevel(g.level)}`), R(`T${g.tier}`), R(fmt(g.atk)), R(fmt(g.maxHp)), R(fmt(g.maxMp))]));
  return `
    ${crumb('#/classes', '직업 목록')}
    <div class="detail-head">${k.icon ? `<img class="ico lg" src="${esc(k.icon)}" alt="">` : ''}<div><h1 style="color:${esc(k.color)}">${esc(k.name)}</h1>
      <div class="chips"><span class="chip">${esc(k.role)}</span><span class="chip">${esc(k.styleName)} 계열</span><span class="chip">${DMG[k.dmgType]} 피해</span><span class="chip">치명타 ${k.critPct}%</span><span class="chip">직업 계수 공격 ×${k.classMul.atk} · HP ×${k.classMul.hp}</span></div></div></div>
    <div class="grid g2">
      <div class="card"><h3>레벨별 능력치(그 티어 일반 장비 7칸)</h3><p class="muted small">레벨마다 HP +${k.hpPerLevel} · 공격력 +${k.atkPerLevel} · MP +${k.mpPerLevel}씩 오릅니다. 표는 그 레벨 성장분에 그 레벨 티어의 일반 장비 7칸을 모두 끼고 직업 계수를 곱한 능력치입니다(강화·등급 제외).</p>${table([{ t: '레벨', c: 'r' }, { t: '장비 티어', c: 'r' }, { t: '공격력', c: 'r' }, { t: '최대 HP', c: 'r' }, { t: '최대 MP', c: 'r' }], growthRows)}</div>
      <div class="card"><h3>기본 공격</h3>
        <div class="skill-row">${skillIcon({ icon: k.basicIcon })}<div><b>기본 공격</b><div class="meta"><span class="chip">${icon('clock')}${k.basic.cdSec}초</span><span class="chip">MP 0</span></div><ul><li>${basicLine} · 계수 ${Math.round(k.basic.coef * 100)}%${k.basic.hits > 1 ? ` × ${k.basic.hits}타` : ''}</li><li>${esc(k.styleLine)}</li></ul></div></div>
        <h3 style="margin-top:14px">견습 스킬</h3>
        ${k.skills.map((sid) => skillRow(M.skills.get(sid))).join('')}
      </div>
    </div>
    ${D.summons.list.some((s) => s.classId === k.id) ? summonSection(k) : ''}${k.id === 'bard' ? songSection() : ''}
    ${blessSection(k)}
    <h2>전직 갈래</h2>
    <div class="tree">
      <div class="tree-root card"><b>견습 ${esc(k.name)}</b><div class="muted small">${fmtLevel(D.constants.advanceLevel)}에 하나 선택</div></div>
      <div class="tree-lines" aria-hidden="true"></div>
      <div>${brs.map((b) => `
        <div class="card branch" id="br-${b.id}" style="--c:${esc(b.color)}">
          <h3><span style="color:${esc(b.color)}">${esc(b.name)}</span> ${passiveText(b.passive)}</h3>
          <p class="muted small">${esc(b.concept)}</p>
          ${traitRow(b)}
          ${[...(b.skill1 ? [b.skill1] : []), ...b.skills, b.awaken].map((sid) => { const s = M.skills.get(sid); return skillRow(s, M.skills.get(k.skills[s.slot - 1])); }).join('')}
        </div>
        ${secondCard(k, b)}${thirdCard(b)}`).join('')}</div>
    </div>`;
}
/** 히든 직업 대장장이: 레벨 대신 숙련도, 제련 옵션, 증강. 되는 방법은 싣지 않는다 */
function pageBlacksmith(k) {
  const B = D.blacksmith;
  const top = B.ranks[B.ranks.length - 1];
  const bodyRows = k.growth.map((g) => tr([R(`${fmtLevel(g.level)}`), R(`T${g.tier}`), R(fmt(g.atk)), R(fmt(g.maxHp)), R(fmt(g.maxMp))]));
  const rankRows = B.ranks.map((r) => tr([`<b>${esc(r.name)}</b>`, R(fmt(r.score)), esc(r.spec), R(`${r.lines}줄`), r.band, R(`${r.cost}%`), R(`×${r.reqMul}`), R(`${r.augs}개`), R(`${r.odds.silver}% · ${r.odds.gold}% · ${r.odds.prism}%`)]));
  const optRows = B.options.map((o) => tr([`<b>${esc(o.name)}</b>`, ...o.bands.map((b) => R(`${b.min}~${b.max}${o.unit}`)), `<span class="small">${o.slots.map((s) => KIND[s]).join(' · ')}</span>`]));
  const C = B.craft;
  const itemLink = (id) => `<a href="#/items/${id}">${esc(M.items.get(id)?.name ?? id)}</a>`;
  const lineRows = C.lines.map((l) => tr([itemLink(l.itemId), R(fmt(l.qty)), l.keep ? '남음' : '사라짐']));
  const weaponRows = C.weapons.map((w) => tr([`<b>${esc(classOf(w.cls)?.name ?? w.cls)}</b>`, itemLink(w.outId), R(fmt(w.atk)), R(`${fmt(w.stormAtk)}<div class="muted small">${itemLink(w.stormId)}</div>`)]));
  const T = B.target;
  const targetRows = Object.keys(KIND).filter((s) => T.rows[s]).map((s) => tr([`<b>${KIND[s]}</b>`, R(`${T.rows[s].pity}회`), R(fmt(T.rows[s].gold)), R(`${fmt(T.rows[s].scrolls)}장`), R(`${fmt(T.rows[s].matQty)}개`)]));
  return `
    ${crumb('#/classes', '직업 목록')}
    <div class="detail-head">${k.icon ? `<img class="ico lg" src="${esc(k.icon)}" alt="">` : ''}<div><h1 style="color:${esc(k.color)}">${esc(k.name)}</h1>
      <div class="chips"><span class="chip accent">히든 직업</span><span class="chip">${esc(k.role)}</span><span class="chip">${DMG[k.dmgType]} 피해</span><span class="chip">레벨 없음 · 숙련도 랭크</span></div></div></div>
    <p>망치로 동료의 장비를 제련하고 전투 중 증강 카드를 벼려 주는 지원 직업입니다. 서버에 한 사람씩 조용히 나타나는 히든 직업이며, 한 계정에 한 명만 될 수 있습니다.</p>
    <div class="grid g2">
      <div class="card"><h3>몸(레벨 없음)</h3><p class="muted small">레벨과 경험치가 없습니다. 레이드·던전은 입장 레벨, 필드는 그 섬의 기준 레벨에 맞춘 몸이 됩니다(그 티어 일반 장비 7칸 기준). 입장 레벨 제한을 받지 않고, 드랍과 레이드 보상은 그대로 받습니다. 결투는 하지 않고, 직접 주는 피해는 낮습니다.</p>${table([{ t: '기준 레벨', c: 'r' }, { t: '장비 티어', c: 'r' }, { t: '공격력', c: 'r' }, { t: '최대 HP', c: 'r' }, { t: '최대 MP', c: 'r' }], bodyRows)}</div>
      <div class="card"><h3>스킬</h3>
        ${k.skills.map((sid) => skillRow(M.skills.get(sid))).join('')}
        <p class="muted small" style="margin-top:8px">장비는 대장장이의 망치 하나뿐이고, 다른 장비는 낄 수 없습니다.</p>
      </div>
    </div>
    <h2 id="mastery">숙련도</h2>
    <p class="muted small">제련할 때마다 그 장비 티어 숫자만큼 오르고, 다른 사람의 장비(의뢰)는 랭크별 의뢰 배율을 곱합니다(낮은 랭크일수록 큽니다). 전문 구간보다 낮은 티어 장비는 한 랭크 아래 ×${B.overCap[1]}, 두 랭크 이상 아래 ×${B.overCap[2]}만 오릅니다. 레이드를 클리어하면 이 대장장이의 증강을 지닌 파티원 수만큼 더 오릅니다. 랭크 이름은 이름표 앞에 붙습니다.</p>
    <p class="muted small">전문 구간: 장비 티어마다 제련이 닿는 랭크 한도가 있어, 한도보다 높은 랭크가 제련해도 결과는 한도 랭크와 같습니다. 낮은 랭크일수록 제련 비용(베리·강화서·지역 재료)이 싸므로 낮은 티어 장비는 그 구간 대장장이에게 맡기는 편이 이득입니다.</p>
    ${table(['랭크', { t: '숙련도', c: 'r' }, '전문 구간', { t: '제련 줄 수', c: 'r' }, '옵션 값', { t: '비용', c: 'r' }, { t: '의뢰 숙련도', c: 'r' }, { t: '1인 증강', c: 'r' }, { t: '카드 은 · 금 · 프리즘', c: 'r' }], rankRows)}
    <h2 id="refine">제련 옵션</h2>
    <p class="muted small">장비 7칸 어디든 무작위 옵션을 1줄~랭크 최대 줄 수만큼 붙이고 각인을 남깁니다. 실패는 없고 강화·각성과는 따로입니다. 한 장비에 같은 옵션은 겹치지 않습니다. 이미 옵션이 있는 장비는 새 결과와 비교해 유지·교체를 고릅니다. 비용은 장비 순위 × ${fmt(B.cost.goldPerRank)} 베리, 강화서 ${B.cost.scrolls}장, 그 티어 지역 재료 ${B.cost.matQty}개에 위 표의 랭크별 비용 비율을 곱합니다(강화서·재료는 올림). ${esc(top.name)}는 ${esc(top.spec)} 장비에서 ${B.masterworkPct}% 확률로 줄 수·값이 모두 최대인 걸작 제련이 되고 서버 전체에 알려집니다. 공격 속도는 유물과 합쳐 ${B.fxCap.aspdPct}%, 재사용 대기 감소는 ${B.fxCap.cdrPct}%까지입니다.</p>
    ${table(['옵션', ...['하', '중', '상'].map((t) => ({ t: `값 ${t}`, c: 'r' })), '붙는 장비'], optRows)}
    <p class="muted small" style="margin-top:8px">제련 의뢰: 1:1 거래 거리 안에서 의뢰인이 장비 하나를 골라 신청하면, 대장장이가 회당 수고비와 최대 횟수를 먼저 제시하고 의뢰인이 받아들여야 시작됩니다. 신청 창과 제시 카드에서 그 대장장이가 붙일 수 있는 옵션과 값의 최소~최대를 볼 수 있습니다. 제련비·강화서·재료는 대장장이가 내고(한 번 할 만큼은 있어야 제시할 수 있습니다), 의뢰인은 실제로 제련한 횟수만큼 수고비만 냅니다(수고비에는 거래 수수료가 붙습니다). 장비는 의뢰인 가방에 잠긴 채로 남습니다. 의뢰가 시작되면 의뢰인과 대장장이가 같은 제련 창(의뢰인은 보기만)과 오른쪽 1:1 채팅을 씁니다. 횟수를 다 쓰면 장비 잠금이 풀리고, 어느 쪽이든 창을 닫을 때 의뢰가 끝나며 상대에게 알림이 갑니다. 대장장이가 한 의뢰를 시작하면 그 대장장이를 기다리던 다른 신청은 닫히고 알림이 갑니다. 제련한 장비는 거래소에 올릴 수 있고 옵션이 툴팁·살펴보기·매물에 보입니다.</p>
    <h3 id="refine-target">목표 제련</h3>
    <p class="muted small">T${T.minTier} 이상 장비는 붙일 옵션을 최대 ${T.maxKeys}개 골라 제련할 수 있습니다. 굴림은 일반 제련과 같고, 고른 옵션이 모두 그 랭크 값 구간의 아래에서 ${Math.round(T.quality * 100)}% 지점 이상으로 붙으면 목표 달성입니다. 같은 장비·같은 목표로 실패한 횟수를 세어 부위별 확정 회차째 시도는 반드시 달성되고, 달성하거나 목표를 바꾸면 처음부터 셉니다. 비용은 일반 제련 대신 아래 표(${esc(top.name)} 기준)에 랭크별 비용 비율을 곱합니다(강화서·재료는 올림).</p>
    ${table(['부위', { t: '확정 회차', c: 'r' }, { t: '1회 베리', c: 'r' }, { t: '강화서', c: 'r' }, { t: itemLink(T.mat), c: 'r' }], targetRows)}
    <h2 id="craft">명장 제작</h2>
    <p class="muted small">노을마을 대장장이 NPC의 「명장 제작」에서 만들 무기의 직업을 고르고, 레이드 보스 재료 ${C.lines.filter((l) => l.keep).length}종과 강화서·광석·베리를 들여 「명장의 무기」를 벼립니다. 성공 확률은 ${C.rate}%이고, 성공하면 늘 유니크 등급이 나옵니다. 실패하면 보스 재료는 그대로 남고 강화서·광석·베리만 사라집니다. 성공하든 실패하든 숙련도가 ${C.score} 오릅니다. 이름은 「명장 대장장이 이름의 무기 종류」가 됩니다(예: 「명장 철수의 대검」). 공격력은 같은 직업 폭풍신 무기 유니크의 ${Math.round(C.atkPct * 100)}%이고, 다시 강화·제련할 수 있으며 귀속되지 않습니다. 초월할 때는 같은 직업 폭풍신 무기와 같은 무기로 칩니다.</p>
    <p class="muted small">보스 재료는 각 레이드를 클리어할 때 한 사람마다 ${pct(C.drop)} 확률로 1개 떨어지고(핫타임·드랍 이벤트 배율 없음) 귀속되지 않습니다. 예전 「무기 제작」으로 만든 무기(「철수의 대검」 등)는 그대로 쓸 수 있습니다.</p>
    ${table(['재료', { t: '개수', c: 'r' }, '실패하면'], [...lineRows, tr(['베리', R(fmt(C.gold)), '사라짐'])])}
    <h3>직업별 명장 무기(유니크 +0)</h3>
    ${table(['직업', '무기', { t: '공격력', c: 'r' }, { t: '폭풍신 유니크', c: 'r' }], weaponRows, { scroll: true })}
    <h2 id="buff">장비 손질</h2>
    <p class="muted small">「장비 손질」은 플레이어 대장장이에게 맡기는 일시 효과입니다. 대장장이를 눌러 플레이어 메뉴에서 「장비 손질」을 신청하면 대장장이가 수고비를 제시하고, 받아들이면 바로 손질됩니다. 손질 비용인 베리(받는 사람 레벨 티어 × ${fmt(B.buff.goldPerTier)})와 그 티어 지역 재료 ${B.buff.matQty}개는 대장장이가 내고, 받는 사람은 수고비만 냅니다(거래 수수료를 떼고 대장장이에게). 대장장이는 손질 한 번에 받는 사람 레벨 티어 장비의 의뢰 제련 한 번 숙련도의 ×${B.buff.scoreMul}을 얻습니다(전문 구간보다 낮은 티어면 제련처럼 깎입니다). 같은 손질을 다시 받으면 시간이 새로 채워지고(겹치지 않음), 두 가지는 함께 걸 수 있습니다. 죽거나 결투해도 사라지지 않고, 접속을 끊어도 시간은 흐릅니다.</p>
    ${table(['손질', '효과', { t: '지속', c: 'r' }], B.buff.list.map((b) => tr([`<b>${esc(b.name)}</b>`, b.kind === 'atk' ? `공격력 +${b.pct}%` : `경험치 +${b.pct}%`, R(`${b.min}분`)])))}
    <h2 id="augments">증강</h2>
    <p class="muted small">벼리기와 걸작은 무한 웨이브의 증강 카드 표를 씁니다. 카드 ${B.aug.choices}장 중 하나를 고르고, ${B.aug.pickSec}초 안에 고르지 않으면 가장 높은 등급이 자동으로 골라집니다. 증강은 레이드·던전을 나갈 때까지, 필드에서는 ${Math.round(B.aug.fieldSec / 60)}분 동안 남습니다. 한 사람이 같은 증강을 두 번 받을 수 없고, 무한 웨이브 증강 칸과는 따로입니다. 한 파티에는 대장장이 한 명의 증강만 적용됩니다. 망치질은 ${B.vuln.sec}초 동안 받는 피해를 ${B.vuln.pct}% 늘립니다.</p>
    <p class="muted small">대장장이는 거래소에서 살 수는 있지만 올릴 수는 없습니다. 베리는 자유롭게 오갑니다.</p>`;
}
/** 히든 직업 연금술사: 레벨 대신 숙련도, 플라스크 하나. 되는 방법은 싣지 않는다 */
function pageAlchemist(k) {
  const A = D.alchemist;
  const bodyRows = k.growth.map((g) => tr([R(`${fmtLevel(g.level)}`), R(`T${g.tier}`), R(fmt(g.atk)), R(fmt(g.maxHp)), R(fmt(g.maxMp))]));
  const rankRows = A.ranks.map((r) => tr([`<b>${esc(r.name)}</b>`, R(fmt(r.score))]));
  return `
    ${crumb('#/classes', '직업 목록')}
    <div class="detail-head">${k.icon ? `<img class="ico lg" src="${esc(k.icon)}" alt="">` : ''}<div><h1 style="color:${esc(k.color)}">${esc(k.name)}</h1>
      <div class="chips"><span class="chip accent">히든 직업</span><span class="chip">${esc(k.role)}</span><span class="chip">${DMG[k.dmgType]} 피해</span><span class="chip">레벨 없음 · 숙련도 랭크</span><span class="chip">캐릭터 칸 차지 안 함</span></div></div></div>
    <p>물약을 빚고 플라스크를 던져 동료를 돕는 지원 직업입니다. 자격을 얻은 계정은 새 캐릭터를 만들 때 연금술사를 고를 수 있고, 원래 캐릭터는 그대로 남습니다.</p>
    <div class="grid g2">
      <div class="card"><h3>몸(레벨 없음)</h3><p class="muted small">대장장이처럼 레벨과 경험치가 없습니다. 레이드·던전은 입장 레벨, 필드는 그 섬의 기준 레벨에 맞춘 몸이 됩니다(그 티어 일반 장비 7칸 기준). 입장 레벨 제한을 받지 않습니다. 결투는 하지 않고, 직접 주는 피해는 낮습니다.</p>${table([{ t: '기준 레벨', c: 'r' }, { t: '장비 티어', c: 'r' }, { t: '공격력', c: 'r' }, { t: '최대 HP', c: 'r' }, { t: '최대 MP', c: 'r' }], bodyRows)}</div>
      <div class="card"><h3>스킬</h3>
        ${k.skills.map((sid) => skillRow(M.skills.get(sid))).join('')}
        <p class="muted small" style="margin-top:8px">장비는 <a href="#/items/${esc(A.flask)}">${esc(M.items.get(A.flask)?.name ?? A.flask)}</a> 하나뿐이고, 다른 장비는 낄 수 없습니다.</p>
      </div>
    </div>
    <h2 id="mastery">숙련도</h2>
    <p class="muted small">물약을 빚을 때마다 숙련도가 오릅니다. 랭크 이름은 이름표 앞에 붙습니다(예: 「견습 연금술사」).</p>
    ${table(['랭크', { t: '숙련도', c: 'r' }], rankRows)}
    <h2 id="brew">물약 제조</h2>
    <p class="muted small">연금술사는 어느 섬이든 잡화상과 대화해 「물약 제조」를 고릅니다. 한 번에 최대 ${A.brew.max}병까지 빚고, 재료와 베리는 병 수만큼 한꺼번에 듭니다. 성공은 병마다 따로 굴립니다. 실패한 병의 재료·베리는 돌려받지 못하고 숙련도만 ×${A.brew.failScore} 오릅니다. 필요 랭크보다 한 랭크 높을 때마다 성공률이 ${A.brew.perRank}%p 오르고, 마스터는 ${A.brew.masterBonus}%p를 더 받습니다. 가방이 가득 차면 성공한 물약은 우편으로 갑니다.</p>
    <p class="muted small">생명의 비약은 최대 HP의 비율만큼, 마력의 비약은 최대 MP의 비율만큼 채우고 일반 물약과 같은 재사용 대기를 씁니다. 현자의 엘릭서는 HP·MP를 가득 채우고, 물약과 따로 ${Math.round(A.brew.elixirCdSec / 60)}분 대기를 씁니다. 레이드에서는 비약의 HP 회복이 절반입니다. 만든 물약은 거래할 수 있습니다.</p>
    ${table(['물약', '효과', '필요 랭크', '재료', { t: '베리', c: 'r' }, { t: '숙련도', c: 'r' }, ...A.ranks.map((r) => ({ t: r.name, c: 'r' }))], A.brew.recipes.map((r) => {
      const it = M.items.get(r.id);
      const fx = [it?.healPct && `최대 HP ${it.healPct}%`, it?.mpPct && `최대 MP ${it.mpPct}%`].filter(Boolean).join(' · ');
      return tr([itemLink(r.id), `<span class="small">${fx}</span>`, esc(A.ranks[r.rank].name), `<span class="small">${r.inputs.map((x) => `${itemLink(x.itemId)} ${fmt(x.qty)}`).join(' · ')}</span>`, R(fmt(r.gold)), R(fmt(r.score)), ...r.rates.map((p) => R(p ? `${p}%` : '—'))]);
    }), { scroll: true })}`;
}
/** 소환수를 부리는 직업(네크로맨서·사냥꾼): 그 직업 소환수 표와 공통 규칙 */
function summonSection(k) {
  const S = D.summons;
  const atk = (a) => `${a.kind === 'melee' ? `근접 ${a.arc === 360 ? '전방위' : `${a.arc}°`}` : `투사체${a.aoeR ? ` · 착탄 반경 ${a.aoeR} 폭발` : ''}`} · 사거리 ${a.range} · ${a.cdSec}초마다 · 계수 ${Math.round(a.coef * 100)}%`;
  const empowers = S.empowers.filter((e) => e.classId === k.id);
  const rows = S.list.filter((s) => s.classId === k.id).map((s) => tr([
    `<b>${esc(s.name)}</b>`, `<span class="small">${atk(s.attack)}</span>`, R(`${s.hpPct}%`), R(`${s.lifeSec}초`),
    s.taunt ? `<span class="small">${s.taunt.everySec}초마다 반경 ${s.taunt.r} 적 ${s.taunt.sec}초 도발</span>` : '<span class="muted small">-</span>',
    `<span class="small">${s.callers.map((c) => `<a href="#/skills/${c.id}">${esc(c.name)}</a> ${c.n}기 <span class="muted">(${esc(c.stage)})</span>`).join('<br>')}</span>`,
  ]));
  return `
    <h2 id="summons">소환수</h2>
    <div class="card">
      <p class="muted small">소환수의 공격 한 번은 주인 ${DMG[k.dmgType]} 공격력 × 계수, 최대 HP는 주인 최대 HP × 비율입니다. 피해식과 치명타는 주인과 같습니다.</p>
      ${table(['소환수', '공격', { t: '최대 HP(주인 HP 대비)', c: 'r' }, { t: '유지 시간', c: 'r' }, '도발', '부르는 스킬'], rows)}
      <ul class="small" style="margin-top:10px">
        <li>한 사람이 부릴 수 있는 소환수는 <b>최대 ${S.max}기</b>입니다. ${S.max + 1}번째를 부르면 가장 오래된 소환수가 무너지고 새 소환수로 바뀝니다.</li>
        <li>주인이 쓰러지거나 다른 섬으로 옮기거나 접속을 끊으면 소환수가 모두 사라집니다. 유지 시간이 끝나거나 HP가 다해도 사라집니다.</li>
        <li>소환수가 준 피해와 처치, 경험치·드랍·퀘스트·레이드 지분은 모두 <b>주인에게</b> 갑니다.</li>
        <li>주인에게서 ${S.leash} 넘게 떨어지면 주인 곁으로 순간이동하고, 주인 반경 ${S.aggroR} 안의 적만 노립니다.</li>
        <li>소환수 피해는 일반 몬스터에게 ×${S.fieldMul}, 보스에게 ×${S.bossMul}입니다(주인 곁을 지키는 전투용, 서 있기만 해서 사냥터를 덮지 못하게).</li>
        <li>일반 몬스터는 도발을 당했을 때만 소환수를 노립니다. 보스는 도발이 통하지 않지만 광역 공격과 투사체에는 소환수도 맞습니다.</li>
        <li>소환수는 버프·디버프를 받지 않습니다.</li>
      </ul>
      ${empowers.length ? `<h3 style="margin-top:14px">소환수 강화</h3>${empowers.map((e) => `<div class="small"><a href="#/skills/${e.id}"><b>${esc(e.name)}</b></a> <span class="muted">(${esc(e.stage)})</span> — ${e.lines.map(esc).join(' · ')}</div>`).join('')}` : ''}
    </div>`;
}
/** 바드: 노래 표와 겹침 규칙·궁극기 */
function songSection() {
  const Sg = D.songs;
  const amt = (so, c) => (so.id === 'songCdr' ? `−${c.pct}%${c.cdCut ? ` · 즉시 ${c.cdCut}%` : ''}` : `+${c.pct}%`);
  const cards = Sg.list.map((so) => `
    <div class="card">
      <h3>${so.icon ? `<img class="ico sm" src="${esc(so.icon)}" alt=""> ` : ''}${esc(so.name)}</h3>
      <p class="muted small">${esc(so.effect)}</p>
      ${table(['스킬', '단계', { t: '수치', c: 'r' }, { t: '지속', c: 'r' }, { t: '반경', c: 'r' }], so.casts.map((c) => tr([`<a href="#/skills/${c.skillId}">${esc(c.skillName)}</a>`, `<span class="small">${esc(c.stage)}</span>`, R(amt(so, c)), R(`${c.sec}초`), R(c.r)])))}
    </div>`).join('');
  const ult = Sg.ultimates.map((u) => `<div class="skill-row" id="sk-${esc(u.id)}">${u.icon ? `<span class="ico lg"><img src="${esc(u.icon)}" alt=""></span>` : ''}<div><b><a href="#/skills/${u.id}">${esc(u.name)}</a></b> <span class="muted small">(${esc(u.stage)})</span><div class="meta"><span class="chip">${icon('clock')}${u.cdSec}초</span><span class="chip">${icon('droplet')}MP ${u.mpCost}</span></div><div class="small">${esc(u.desc)}</div><ul>${u.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div></div>`).join('');
  return `
    <h2 id="songs">노래</h2>
    <p class="muted small">노래는 바드 자신을 포함해 반경 안 아군 플레이어 전원에게 걸리는 버프입니다. 슬롯마다 노래가 하나씩이고, 노래를 부르면 주변 적에게 음파 피해도 줍니다. 아래 표는 원래 값이고, 바드의 공격력·치명타 피해가 표준 장비보다 높을수록 최대 +${pct(D.constants.supportScale.songMax)}까지 커집니다(<a href="#/damage#support">서포터 장비 보너스</a> — 재사용 대기 감소는 ${D.constants.supportScale.songCdrCap}%, 즉시 단축은 ${D.constants.supportScale.cdCutCap}%까지).</p>
    <div class="grid g2">${cards}</div>
    ${note('<b>겹침 규칙</b> — 같은 노래는 하나만 걸립니다. 바드 둘이 같은 노래를 불러도 쌓이지 않고 더 센 쪽만 남으며(같거나 더 세면 지속 시간만 갱신), 더 센 노래가 걸려 있는 동안 약한 노래는 덮어쓰지 못합니다. 서로 다른 노래끼리는 함께 걸리고, 다른 버프와도 곱해집니다. 재사용 대기 노래의 <b>즉시 단축</b>은 이미 재사용 대기 감소 노래를 받고 있는 아군에게는 다시 걸리지 않고, 재사용 대기 노래가 든 칸(자기 것·다른 바드나 방랑자의 것)은 줄이지 않습니다.')}
    <h3 style="margin-top:14px">궁극기</h3>
    <div class="card">${ult}</div>`;
}
/** 갈래 특색(1차부터 늘 켜짐) 한 줄 — 없는 갈래는 빈 문자열 */
function traitRow(b) {
  return b.traitName ? `<div class="skill-row"><span class="ico ph">${icon('sparkles')}</span><div><b>${esc(b.traitName)}</b><div class="meta"><span class="chip accent">갈래 특색 · 늘 켜짐</span></div><div class="small">${esc(b.traitDesc)}</div></div></div>` : '';
}
/** 2차 전직 카드: 이름·콘셉트·추가 패시브·스킬 4개(이전 단계 스킬과 비교) */
function secondCard(k, b) {
  const before = skillsFor(k, b, true);
  return `<div class="card branch" id="br2-${b.id}" style="--c:${esc(b.second.color)}">
    <h3><span class="muted small">${fmtLevel(D.constants.secondLevel)} 2차</span> <span style="color:${esc(b.second.color)}">${esc(b.second.name)}</span> ${passiveText(b.second.passive)}</h3>
    <p class="muted small">${esc(b.second.concept)}</p>
    ${b.second.skills.map((sid, i) => skillRow(M.skills.get(sid), M.skills.get(before[i]))).join('')}
  </div>`;
}
/** 3차 전직 카드: 이름·콘셉트·추가 패시브·스킬 4개(2차 스킬과 비교)·슬롯 5 궁극기·3차 기본 공격·직업 기믹 */
function thirdCard(b) {
  if (!b.third) return '';
  const t = b.third;
  return `<div class="card branch" id="br3-${b.id}" style="--c:${esc(t.color)}">
    <h3><span class="muted small">${fmtLevel(D.constants.thirdLevel)} 3차</span> <span style="color:${esc(t.color)}">${esc(t.name)}</span> ${passiveText(t.passive)}</h3>
    <p class="muted small">${esc(t.concept)}</p>
    ${t.skills.map((sid, i) => skillRow(M.skills.get(sid), M.skills.get(b.second.skills[i]))).join('')}
    ${skillRow(M.skills.get(t.ult))}
    <div class="skill-row"><span class="ico ph">${icon('swords')}</span><div><b>${esc(t.basicName)}</b><div class="meta"><span class="chip accent">3차 기본 공격</span></div><div class="small">${esc(t.basicDesc)}</div></div></div>
    <div class="skill-row"><span class="ico ph">${icon('sparkles')}</span><div><b>${esc(t.gimmickName)}</b><div class="meta"><span class="chip accent">직업 기믹 · 늘 켜짐</span></div><div class="small">${esc(t.gimmickDesc)}</div></div></div>
  </div>`;
}

// ── 페이지: 스킬 ──
const skillState = { cls: 'knight' };
function pageSkills(focusId) {
  const focus = focusId ? M.skills.get(focusId) : null;
  if (focus) skillState.cls = focus.classId;
  const k = classOf(skillState.cls);
  const brs = D.branches.filter((b) => b.classId === k.id);
  const html = `
    ${head('스킬 도감', `스킬 ${D.skills.length}개. 계수는 공격력에 곱하는 배율입니다.`)}
    <div class="filters"><div class="seg" role="group" aria-label="직업">${D.classes.map((c) => `<button type="button" data-cls="${c.id}" aria-pressed="${c.id === k.id}">${esc(c.name)}</button>`).join('')}</div></div>
    <div class="grid g2">
      <div class="card"><h3>견습 (${esc(k.name)})</h3>${k.skills.map((sid) => skillRow(M.skills.get(sid))).join('')}</div>
      ${brs.map((b) => `<div class="card branch" style="--c:${esc(b.color)}"><h3><a href="#/classes/${k.id}#br-${b.id}" style="color:${esc(b.color)}">${esc(b.name)}</a> ${passiveText(b.passive)}</h3>${traitRow(b)}${[...(b.skill1 ? [b.skill1] : []), ...b.skills, b.awaken].map((sid) => { const s = M.skills.get(sid); return skillRow(s, M.skills.get(k.skills[s.slot - 1])); }).join('')}</div>${secondCard(k, b)}${thirdCard(b)}`).join('')}
    </div>`;
  return html;
}
function bindSkills(focusId) {
  main.querySelector('.seg')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cls]');
    if (!b) return;
    skillState.cls = b.dataset.cls;
    location.hash = '#/skills';
    render();
  });
  if (focusId) {
    const el = document.getElementById(`sk-${focusId}`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('focus'); }
  }
}

// ── 페이지: 아이템 ──
const ITEM_GROUPS = { all: ['전체', null], weapon: ['무기', ['weapon']], armor: ['방어구', ['armor', 'helmet', 'gloves', 'boots']], acc: ['장신구', ['accessory', 'ring']], col: ['수집품', ['collectible']], use: ['소모품', ['potion', 'mp_potion', 'scroll', 'boost', 'box', 'ticket', 'food']], mat: ['재료', ['material']], rune: ['룬', ['rune']] };
const itemState = { group: 'all', rarity: 'all', cls: 'all', q: '', sort: 'default', src: 'all' };
/** 얻는 곳 한 줄 요약(도감 목록 칸). 레이드 출처는 무한의 던전·레이드를 가른다 */
const SRC_LABEL = { shop: '상점', mob: '몬스터', rare: '등급 드랍', chest: '보물상자', worldBoss: '필드 보스', quest: '퀘스트', questDrop: '퀘스트 수집', premium: '고급 상자', gemShop: '젬 상점', legacy: '옛 장비', grant: '운영자 지급', cash: '현금 상점', guildRank: '길드 랭킹', craft: '대장장이 제작', alchemy: '연금술사 제조', life: '생활', levelMail: '레벨 달성' };
function srcLabel(s) {
  if (s.type === 'sunset') return { hills: '노을 언덕', lanes: '뱃길', explore: '탐험 던전' }[s.page];
  if (s.type === 'raid') return s.raid === D.infinite.id ? '무한의 던전' : M.dungeons.has(s.raid) ? '일일 던전' : s.raid === D.dungeons.hidden.id ? '히든 던전' : '레이드';
  return SRC_LABEL[s.type] ?? s.type;
}
const obtainable = (it) => it.sources.some((s) => s.type !== 'legacy' && s.type !== 'grant');
function pageItems() {
  const gone = D.items.filter((it) => !obtainable(it)).length;
  return `
    ${head('아이템 도감', `아이템 ${D.items.length}개 · 지금 얻을 수 있는 것 ${D.items.length - gone}개. 이름을 누르면 강화 수치와 얻는 곳이 나옵니다.`)}
    <div class="filters">
      <div class="seg" role="group" aria-label="종류" data-f="group">${Object.entries(ITEM_GROUPS).map(([k, [n]]) => `<button type="button" data-v="${k}" aria-pressed="${itemState.group === k}">${n}</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="등급" data-f="rarity"><button type="button" data-v="all" aria-pressed="${itemState.rarity === 'all'}">전 등급</button>${RARITIES.map((r) => `<button type="button" data-v="${r}" aria-pressed="${itemState.rarity === r}" class="rar-${r}">${rarName(r)}</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="얻는 곳" data-f="src">${[['all', '모두'], ['now', '지금 얻을 수 있음'], ['gone', '옛 장비·운영자 지급']].map(([k, n]) => `<button type="button" data-v="${k}" aria-pressed="${itemState.src === k}">${n}</button>`).join('')}</div>
    </div>
    <div class="filters">
      <select data-f="cls" aria-label="직업"><option value="all">모든 직업</option>${D.classes.map((c) => `<option value="${c.id}" ${itemState.cls === c.id ? 'selected' : ''}>${esc(c.name)}이 쓸 수 있는</option>`).join('')}</select>
      <select data-f="sort" aria-label="정렬"><option value="default">기본 순서</option><option value="level">착용 레벨 순</option><option value="atk">공격력 순</option><option value="hp">HP 순</option><option value="price">가격 순</option></select>
      <input class="field" type="text" data-f="q" placeholder="이름으로 거르기" value="${esc(itemState.q)}" aria-label="아이템 이름으로 거르기">
      <span class="count" id="item-count"></span>
    </div>
    <div id="item-list"></div>`;
}
function renderItemList() {
  const kinds = ITEM_GROUPS[itemState.group][1];
  let list = D.items.filter((it) => (!kinds || kinds.includes(it.kind)) && (itemState.rarity === 'all' || it.rarity === itemState.rarity) && (itemState.cls === 'all' || !it.classId || it.classId === itemState.cls) && (itemState.src === 'all' || (itemState.src === 'now') === obtainable(it)) && nameMatches(it.name, itemState.q));
  const key = itemState.sort;
  if (key === 'level') list = [...list].sort((a, b) => (a.reqLevel ?? 0) - (b.reqLevel ?? 0));
  else if (key !== 'default') list = [...list].sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0));
  document.getElementById('item-count').textContent = `${list.length}개`;
  const rows = list.map((it) => {
    const st = [it.atk && `공격 ${it.atk}`, it.hp && `HP ${it.hp}`, it.allStat && `올스탯 ${it.allStat}`, it.heal && `HP 회복 ${it.heal}`, it.mp && `MP 회복 ${it.mp}`, it.healPct && `HP 회복 ${it.healPct}%`, it.mpPct && `MP 회복 ${it.mpPct}%`].filter(Boolean).join(' · ');
    const where = [...new Set(it.sources.map(srcLabel))];
    return tr([itemLink(it.id), KIND[it.kind], `<span class="rar-${it.rarity}">${rarName(it.rarity)}</span>`, R(it.reqLevel ? `${fmtLevel(it.reqLevel)}` : '—'), it.classId ? esc(classOf(it.classId).name) : '<span class="muted">공용</span>', `<span class="small">${st || '—'}</span>`, `<span class="small${obtainable(it) ? '' : ' muted'}">${where.length ? where.slice(0, 3).map(esc).join(' · ') + (where.length > 3 ? ` <span class="muted">외 ${where.length - 3}곳</span>` : '') : '—'}</span>`, R(it.price ? fmt(it.price) : '—')]);
  });
  document.getElementById('item-list').innerHTML = list.length ? table(['이름', '종류', '등급', { t: '착용', c: 'r' }, '직업', '능력치', '얻는 곳', { t: '가격', c: 'r' }], rows) : '<div class="empty-state">조건에 맞는 아이템이 없습니다.</div>';
}
function bindItems() {
  main.querySelectorAll('.seg[data-f]').forEach((seg) => seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    itemState[seg.dataset.f] = b.dataset.v;
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderItemList();
  }));
  main.querySelector('select[data-f="sort"]').value = itemState.sort;
  main.querySelectorAll('select[data-f], input[data-f]').forEach((el) => el.addEventListener('input', () => { itemState[el.dataset.f] = el.value; renderItemList(); }));
  renderItemList();
}
function sourceBlock(it) {
  const by = (t) => it.sources.filter((s) => s.type === t);
  const out = [];
  const shop = by('shop');
  if (shop.length) out.push(`<div class="card"><h3>${icon('coins', 'i')} 상점</h3><p>${shop.map((s) => islandLink(s.island)).join(', ')} 상인 · ${fmt(it.price)} 베리</p></div>`);
  const mob = by('mob').sort((a, b) => b.chance - a.chance);
  if (mob.length) {
    const hasGrades = mob.some(s => s.grades);
    out.push(`<div class="card"><h3>몬스터 드랍</h3>${table(['몬스터', { t: '확률', c: 'r' }, { t: '개수', c: 'r' }], mob.map((s) => tr([mobLink(s.mob), R(pct(s.chance)), R(s.qty ? `${s.qty[0]}~${s.qty[1]}` : 1)])), { scroll: mob.length > 10 })}${hasGrades ? '<p class="muted small">몬스터 이름을 누르면 획득 후 등급별 확률을 볼 수 있습니다.</p>' : ''}</div>`);
  }
  const chest = by('chest');
  if (chest.length) out.push(`<div class="card"><h3>보물상자</h3>${table(['섬', { t: '확률', c: 'r' }], chest.map((s) => tr([islandLink(s.island), R(`${pct(s.chance)}${s.qty ? ` · ${s.qty[0]}~${s.qty[1]}개` : ''}`)])))}</div>`);
  const raid = by('raid');
  if (raid.length) out.push(`<div class="card"><h3>레이드</h3><ul class="plain">${raid.map((s) => `<li>${islandLink(s.raid)} — ${esc(s.note)}</li>`).join('')}</ul></div>`);
  const wb = by('worldBoss');
  if (wb.length) out.push(`<div class="card"><h3>필드 보스 원정</h3><ul class="plain">${wb.map((s) => `<li>${islandLink(M.worldBosses.get(s.boss)?.islandId ?? s.boss)} — ${esc(s.note)}</li>`).join('')}</ul></div>`);
  const quest = by('quest');
  if (quest.length) out.push(`<div class="card"><h3>퀘스트 보상</h3><ul class="plain">${quest.map((s) => `<li>${esc(M.quests.get(s.quest)?.name ?? s.quest)} ${s.note ? `— ${esc(s.note)}` : `×${s.qty}`}</li>`).join('')}</ul></div>`);
  const qdrop = by('questDrop');
  if (qdrop.length) out.push(`<div class="card"><h3>퀘스트 수집품</h3><ul class="plain">${qdrop.map((s) => `<li>${esc(M.quests.get(s.quest)?.name ?? s.quest)} 진행 중 ${mobLink(s.mob)}에게서 ${pct(s.chance)} (${s.n}개 필요)</li>`).join('')}</ul></div>`);
  const gemShop = by('gemShop');
  if (gemShop.length) out.push(`<div class="card"><h3>${esc(npcNameOfRole('gem'))} (노을마을)</h3><ul class="plain">${gemShop.map((s) => `<li>${esc(D.gems.name)} ${s.gems}개</li>`).join('')}</ul></div>`);
  const premium = by('premium');
  if (premium.length) out.push(`<div class="card"><h3>고급 상자</h3><ul class="plain">${premium.map((s) => `<li>${pct(s.chance)} — ${esc(s.note)}</li>`).join('')}</ul></div>`);
  if (by('legacy').length) out.push(`<div class="card"><h3>더 이상 얻을 수 없음</h3><p>등급 개편 전 장비입니다. 이미 가진 사람을 위해 남아 있을 뿐, 드랍·상점·상자 어디에서도 나오지 않습니다. 지금은 티어 장비·레이드 세트의 같은 부위가 일반~유니크 등급으로 굴려져 나옵니다(<a href="#/drops">드랍률</a>).</p></div>`);
  const grant = by('grant');
  if (grant.length) out.push(`<div class="card"><h3>운영자 지급</h3><ul class="plain">${grant.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul><p class="muted small" style="margin:8px 0 0">드랍·상점·상자에서는 나오지 않습니다.</p></div>`);
  const cash = by('cash');
  if (cash.length) out.push(`<div class="card"><h3>현금 상점</h3><ul class="plain">${cash.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul><p class="muted small" style="margin:8px 0 0">드랍·상점·상자에서는 나오지 않습니다.</p></div>`);
  const guildRank = by('guildRank');
  if (guildRank.length) out.push(`<div class="card"><h3><a href="#/world#guild-rank">길드 랭킹 일일 보상</a></h3><ul class="plain">${guildRank.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul></div>`);
  const levelMail = by('levelMail');
  if (levelMail.length) out.push(`<div class="card"><h3><a href="#/growth#ego">레벨 달성 우편</a></h3><ul class="plain">${levelMail.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul></div>`);
  const life = by('life');
  if (life.length) out.push(`<div class="card"><h3><a href="#/world#life">생활${D.hills ? '' : ` (${esc(D.life.islands.village)} 동쪽)`}</a></h3><ul class="plain">${life.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul></div>`);
  const SUNSET_SRC = { hills: ['#/hills', '노을 언덕'], lanes: ['#/lanes', '뱃길'], explore: ['#/explore', '탐험 던전'] };
  for (const [page, [href, label]] of Object.entries(SUNSET_SRC)) {
    const list = it.sources.filter((s) => s.type === 'sunset' && s.page === page);
    if (list.length) out.push(`<div class="card"><h3><a href="${href}">${label}</a></h3><ul class="plain">${list.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul></div>`);
  }
  const alchemy = by('alchemy');
  if (alchemy.length) out.push(`<div class="card"><h3><a href="#/classes/${D.alchemist.id}#brew">연금술사 물약 제조</a></h3><ul class="plain">${alchemy.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul><p class="muted small" style="margin:8px 0 0">잡화상에서 연금술사만 빚습니다. 상점에서는 팔지 않습니다.</p></div>`);
  const craft = by('craft');
  if (craft.length) {
    const master = it.id.startsWith('mastercraft_');
    out.push(`<div class="card"><h3><a href="#/classes/${D.blacksmith.id}#craft">${master ? '대장장이 명장 제작' : '옛 대장장이 무기 제작'}</a></h3><ul class="plain">${craft.map((s) => `<li>${esc(s.note)}</li>`).join('')}</ul><p class="muted small" style="margin:8px 0 0">${master ? `가방에서는 「명장」과 만든 대장장이의 이름이 붙습니다(예: 「명장 철수의 ${esc(it.name.replace(/^명장의 /, ''))}」). 초월할 때는 같은 직업 폭풍신 무기와 같은 무기로 칩니다.` : `이름 앞에 만든 대장장이의 이름이 붙습니다(예: 「철수의 ${esc(it.name)}」). 이 제작은 지금 없고, 초월할 때는 같은 레이드·같은 직업의 레이드 무기와 같은 무기로 칩니다.`}</p></div>`);
  }
  if (!out.length) out.push('<div class="empty-state">지금은 게임 안에서 얻는 곳이 없습니다.</div>');
  return out.join('');
}
function pageItem(id) {
  const it = M.items.get(id);
  if (!it) return notFound();
  const c = D.constants;
  const equip = EQUIP.includes(it.kind);
  const tier = it.gearTier ? D.tiers[it.gearTier - 1] : undefined;
  const chips = [`<span class="chip">${KIND[it.kind]}</span>`, `<span class="chip rar-${it.rarity}">${rarName(it.rarity)}</span>`];
  if (tier) chips.push(`<span class="chip">T${tier.tier} ${esc(tier.set)}</span>`);
  else if (it.raidTier) chips.push(`<span class="chip" title="착용 레벨 티어보다 강한 레이드 세트">${esc(it.raidTier)}</span>`);
  if (equip && it.rank !== null) chips.push(`<span class="chip">장비 순위 ${it.rank}</span>`);
  if (it.reqLevel) chips.push(`<span class="chip">착용 ${fmtLevel(it.reqLevel)}</span>`);
  chips.push(`<span class="chip">${it.classId ? `${esc(classOf(it.classId).name)} 전용` : '공용'}</span>`);
  if (it.bound) chips.push(it.noSell ? '<span class="chip accent">귀속 · 거래·판매 불가(버리기·계정 창고 가능)</span>' : it.disposable ? '<span class="chip accent">귀속 · 거래 불가(판매·버리기 가능)</span>' : '<span class="chip accent">귀속</span>');
  const stats = [['공격력', it.atk], ['HP', it.hp], ['올스탯', it.allStat], ['HP 회복', it.heal || (it.healPct && `최대의 ${it.healPct}%`)], ['MP 회복', it.mp || (it.mpPct && `최대의 ${it.mpPct}%`)], ['구매가', it.price && fmt(it.price)], ['판매가', it.sell && fmt(it.sell)]].filter(([, v]) => v);
  let enh = '';
  if (equip) {
    const keys = [['atk', '공격력'], ['hp', 'HP']].filter(([k]) => it[k]);
    const cost = D.enhance.byGrade.find((g) => g.id === it.rarity) ?? D.enhance.byGrade.find((g) => g.id === 'common');
    const extra = [...cost.steps, cost.awaken].map((row) => costText(row.extra));
    const hasExtra = extra.some(Boolean);
    const rows = Array.from({ length: c.enhanceMax + 2 }, (_, lv) => {
      const g = gearStats(it, lv);
      return tr([R(lv > c.enhanceMax ? '<span style="color:var(--bad)">각성</span>' : `+${lv}`), ...keys.map(([k]) => R(fmt(g[k]))), R(lv < c.enhanceMax ? `${D.enhance.steps[lv].rate}%` : lv === c.enhanceMax ? `각성 ${D.awaken.rate}% (실패마다 +${D.awaken.step}%)` : '—'), R(lv < c.enhanceMax ? `${fmt(cost.steps[lv].gold)} 베리 + 강화서 ${cost.steps[lv].scrolls}장` : lv === c.enhanceMax ? `${fmt(cost.awaken.gold)} 베리 + 강화서 ${cost.awaken.scrolls}장` : '—'), ...(hasExtra ? [extra[lv] || '—'] : [])]);
    });
    const gradeRows = it.bases && it.maxGrade ? c.grades.list.map((r) => { const g = gearStats(it, 0, r.id); return tr([`<span class="rar-${r.id}">${esc(r.name)}</span>`, ...keys.map(([k]) => R(fmt(g[k])))]); }) : [];
    const gradeTable = gradeRows.length ? `<h3>등급별 수치 (+0)</h3>${table(['등급', ...keys.map(([, n]) => ({ t: n, c: 'r' }))], gradeRows)}<p class="muted small">이 장비는 ${esc(rarName(it.maxGrade))} 등급까지 합성할 수 있습니다. 같은 장비·같은 등급 세 개를 대장장이에게서 <a href="#/growth#merge">합성</a>하면 한 등급 위가 됩니다.</p>` : '';
    enh = `<h2>강화 수치</h2><p class="muted small">${rarName(it.rarity)} 등급 기준. 단계별 배율은 <a href="#/damage">데미지 공식</a> 표, 각성은 ×${c.enhanceMul[c.enhanceMax + 1]}. 비용·성공률은 그 단계에서 다음 단계로 올릴 때 값입니다.</p>${table([{ t: '단계', c: 'r' }, ...keys.map(([, n]) => ({ t: n, c: 'r' })), { t: '다음 성공률', c: 'r' }, { t: '비용', c: 'r' }, ...(hasExtra ? ['추가 비용'] : [])], rows)}${gradeTable}`;
  }
  return `
    ${crumb('#/items', '아이템 도감')}
    <div class="detail-head">${itemIcon(it, 'lg')}<div><h1 class="rar-${it.rarity}">${esc(it.name)}</h1><div class="chips">${chips.join('')}</div></div></div>
    <p>${esc(it.desc)}</p>
    ${it.priorWeapon ? `<p>새로 받은 무기는 ${fmtLevel(it.reqLevel)}부터 착용합니다. 예전에 받은 같은 이름의 무기는 착용 ${fmtLevel(it.priorWeapon.reqLevel)}이고, ${esc(rarName(it.rarity))} +0 공격력은 ${fmt(it.priorWeapon.atk)}입니다.</p>` : ''}
    ${it.namesake ? `<p class="muted small" style="margin-top:-8px;text-align:right">— ${esc(it.namesake)}</p>` : ''}
    ${stats.length ? `<dl class="stats">${stats.map(([k, v]) => `<div class="stat"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    <h2>얻는 곳</h2>
    <div class="grid g3 src-grid">${sourceBlock(it)}</div>
    ${enh}`;
}

// ── 페이지: 몬스터 ──
const mobState = { island: 'all', kind: 'all', q: '' };
function pageMobs() {
  const places = [...D.islands.map((i) => [i.id, i.name]), ...D.raids.map((r) => [r.id, r.name]), ...D.worldBosses.map((w) => [w.islandId, w.name]), ...xdList().map((d) => [`xd:${d.id}`, d.name])];
  return `
    ${head('몬스터 도감', `몬스터 ${D.mobs.length}종`)}
    <div class="filters">
      <select data-f="island" aria-label="지역"><option value="all">모든 지역</option>${places.map(([id, n]) => `<option value="${id}" ${mobState.island === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <div class="seg" role="group" aria-label="종류" data-f="kind"><button type="button" data-v="all" aria-pressed="${mobState.kind === 'all'}">전체</button>${Object.entries(MOB_KIND).map(([k, n]) => `<button type="button" data-v="${k}" aria-pressed="${mobState.kind === k}">${n}</button>`).join('')}</div>
      <input class="field" type="search" data-f="q" placeholder="이름으로 거르기 (초성 가능)" value="${esc(mobState.q)}" aria-label="몬스터 이름으로 거르기">
      <span class="count" id="mob-count"></span>
    </div>
    <div id="mob-list"></div>`;
}
function renderMobList() {
  const inPlace = (m) => mobState.island === 'all' || m.islands.includes(mobState.island) || (m.explore && mobState.island === `xd:${m.explore}`);
  const list = D.mobs.filter((m) => inPlace(m) && (mobState.kind === 'all' || m.kind === mobState.kind) && nameMatches(m.name, mobState.q)).sort((a, b) => a.level - b.level);
  document.getElementById('mob-count').textContent = `${list.length}종`;
  document.getElementById('mob-list').innerHTML = table(['이름', '종류', { t: 'HP', c: 'r' }, { t: '공격력', c: 'r' }, { t: '경험치', c: 'r' }, '지역', '선공'], list.map((m) => tr([mobLink(m.id), mobKind(m), R(fmt(m.hp)), R(fmt(m.atk)), R(fmt(m.exp)), [...m.islands.map(islandLink), ...(m.explore ? [xdLink(m.explore)] : [])].join(', '), m.aggro === 'aggressive' ? '<span style="color:var(--bad)">선공</span>' : '<span class="muted">비선공</span>'])));
}
function bindMobs() {
  main.querySelector('select[data-f="island"]').addEventListener('input', (e) => { mobState.island = e.target.value; renderMobList(); });
  main.querySelector('input[data-f="q"]').addEventListener('input', (e) => { mobState.q = e.target.value; renderMobList(); });
  const seg = main.querySelector('.seg[data-f="kind"]');
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    mobState.kind = b.dataset.v;
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderMobList();
  });
  renderMobList();
}
function pageMob(id) {
  const m = M.mobs.get(id);
  if (!m) return notFound();
  const c = D.constants;
  const atk = m.attack;
  const stats = [['레벨', levelValue(m.level)], ['HP', fmt(m.hp)], ['공격력', fmt(m.atk)], ['공격 계수', `${Math.round(atk.coef * 100)}%`], ['공격 간격', `${atk.cdSec}초`], ['공격 방식', atk.kind === 'melee' ? `근접 ${atk.range}` : `원거리 ${atk.range}`], ...(m.skill ? [['특수 공격', `${esc(m.skill.name)} · ${m.skill.at === 'self' ? '제자리' : '대상 발밑'} 반경 ${Math.round(m.skill.r * 10) / 10} · ${m.skill.warnSec}초 예고 · 계수 ${Math.round(m.skill.coef * 100)}% · ${Math.round(m.skill.cdSec * 10) / 10}초마다`]] : []), ['이동 속도', m.speed], ['경험치', fmt(m.exp)], ...(m.explore ? [] : [['리스폰', m.respawnSec ? `${m.respawnSec >= 60 ? `${m.respawnSec / 60}분` : `${m.respawnSec}초`}` : '—']])];
  const lootRows = [...m.loot.entries].sort((a, b) => b.chance - a.chance).map((e) => tr([itemLink(e.itemId), R(pct(e.chance)), R(e.qty ? `${e.qty[0]}~${e.qty[1]}` : 1), R(`<span class="muted small">${oneIn(e.chance)}</span>`)]));
  const gearIds = m.loot.entries.filter((e) => EQUIP.includes(M.items.get(e.itemId)?.kind));
  const gearP = 1 - gearIds.reduce((p, e) => p * (1 - e.chance), 1);
  const gearNote = gearIds.length ? `<p class="small" style="margin-top:10px">장비: T${m.gearTier} ${esc(D.tiers[m.gearTier - 1]?.set ?? '')} ${gearIds.length}종 중 하나 이상 ${pct(gearP)}(항목마다 따로 굴림). 떨어질 때 등급을 굴립니다: ${esc(m.gearGradeText ?? (m.gearGrades === 'fieldBoss' ? D.constants.grades.fieldBossText : D.constants.grades.fieldText))}</p>` : '';
  const raid = D.raids.find((r) => r.bossId === m.id);
  const wb = D.worldBosses.find((w) => w.bossId === m.id);
  const xd = m.explore ? M.explore.get(m.explore) : null;
  const xdRole = !xd ? '' : xd.boss.id === m.id ? '최종 보스입니다.' : xd.midBoss.id === m.id ? '중간 보스입니다. 쓰러뜨리면 열쇠가 나옵니다.' : '몬스터입니다.';
  return `
    ${crumb('#/mobs', '몬스터 도감')}
    <div class="detail-head"><span class="ico lg ph">${icon(m.kind === 'field' ? 'skull' : 'crown', 'i')}</span><div><h1>${esc(m.name)}</h1><div class="chips"><span class="chip">${mobKind(m)}</span><span class="chip" ${m.aggro === 'aggressive' ? 'style="color:var(--bad)"' : ''}>${m.aggro === 'aggressive' ? '선공' : '비선공'}</span>${m.islands.map((i) => `<span class="chip">${islandLink(i)}</span>`).join('')}${xd ? `<span class="chip">${xdLink(xd.id)}</span>` : ''}</div></div></div>
    <dl class="stats">${stats.map(([k, v]) => `<div class="stat"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${raid ? `<p style="margin-top:12px">${islandLink(raid.id)}의 보스입니다. 보상은 레이드 클리어 보상으로 나옵니다.</p>${gimmickBlock(raid.gimmicks, raid.phases, true)}` : ''}
    ${wb ? `<p style="margin-top:12px">${islandLink(wb.islandId)}의 원정 필드 보스입니다. ${wb.periodSec / 60}분마다 ${wb.activeSec / 60}분 동안 나타나고, 기여(피해 + 지원 + 치유)한 사람 모두가 지분만큼 <a href="#/world#wb-${esc(wb.id)}">원정 보상</a>을 나눠 받습니다.</p>${gimmickBlock(wb.gimmicks, wb.phases, true)}` : ''}
    ${D.seaBoss?.mobId === m.id ? seaBossBlock(D.seaBoss) : ''}
    ${D.charybdis?.mobId === m.id ? charybdisBlock(D.charybdis) : ''}
    ${D.jormungandr?.mobId === m.id ? jormungandrBlock(D.jormungandr) : ''}
    ${(D.seaGuides ?? []).filter((g) => g.mobs.includes(m.id)).map((g) => `<p style="margin-top:12px">깊은 바다 <a href="#/world#sea-${esc(g.id)}">${esc(g.name)}</a> — ${esc(g.line)}</p>`).join('')}
    ${xd ? `<p style="margin-top:12px">탐험 던전 ${xdLink(xd.id)}의 ${xdRole} 레벨·HP·공격력은 들어온 사람 가운데 가장 높은 레벨과 인원에 맞춰 바뀝니다. 잡아도 경험치·전리품이 없고, 보상은 <a href="#/explore/${esc(xd.id)}#reward">깼을 때</a> 받습니다.</p>` : `
    <h2>드랍표 <span class="muted small">베리 ${fmt(m.loot.gold[0])}~${fmt(m.loot.gold[1])}</span></h2>
    ${table(['아이템', { t: '확률', c: 'r' }, { t: '개수', c: 'r' }, { t: '', c: 'r' }], lootRows)}
    ${gearNote}
    <p class="muted small" style="margin-top:10px">경험치는 몬스터와 레벨이 같을 때 값입니다. 내 레벨이 높을수록 받는 경험치가 줄어듭니다.</p>`}`;
}

/** 깊은 바다 보스(심연 크라켄): 레벨·HP는 곁 선원에 맞춰 정해진다 — 위 표의 수치는 기본값. 배 위 규칙 · 배 크기 · 기믹 */
function seaBossBlock(s) {
  return `<p style="margin-top:12px">깊은 바다 배낚시 보스입니다. 위 레벨·HP·공격력은 기본값이고, 나올 때 곁 선원에 맞춰 다시 정해집니다.</p>
    <ul class="plain">${s.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    <p class="small muted">배 크기: ${s.boats.map((b) => `${esc(b.name)}(${b.seats}명) ×${b.scale}`).join(' · ')}</p>
    <h3 style="margin-top:12px">기믹</h3>
    <ul class="plain">${s.gimmicks.map((g) => `<li><span class="chip">페이즈 ${g.phase}부터</span> <b>${esc(g.name)}</b> — ${esc(g.text)}</li>`).join('')}</ul>`;
}

/** 항해사 시련 보스(카리브디스, 2026-10-20): 레벨·HP는 배에 탄 선원에 맞춰 정해진다 — 위 표의 수치는 기본값. 선체 · 잠수 · 기믹. 그 전 커밋 데이터에는 없다 */
function charybdisBlock(s) {
  return `<p style="margin-top:12px">위 레벨·HP·공격력은 기본값이고, 나올 때 배에 탄 선원에 맞춰 다시 정해집니다.</p>
    <ul class="plain">${s.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    <h3 style="margin-top:12px">기믹</h3>
    <ul class="plain">${s.gimmicks.map((g) => `<li><b>${esc(g.name)}</b> — ${esc(g.text)}</li>`).join('')}</ul>`;
}

/** 항해사 바다 레이드 보스(세계뱀 요르문간드, 2026-10-21): 부르는 법 · 레벨·HP 보정 · 선체 · 함께 싸우기 · 보상 · 페이즈별 기믹. 그 전 커밋 데이터에는 없다 */
function jormungandrBlock(s) {
  return `<p style="margin-top:12px">항해사 바다 레이드 보스입니다. 위 레벨·HP·공격력·베리는 기본값이고, 나올 때(배가 더 붙으면 다시) 선원에 맞춰 정해집니다.</p>
    <ul class="plain">${s.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    <h3 style="margin-top:12px">기믹</h3>
    <ul class="plain">${s.gimmicks.map((g) => `<li><span class="chip">페이즈 ${g.phase}부터</span> <b>${esc(g.name)}</b> — ${esc(g.text)}</li>`).join('')}</ul>`;
}

/** 바다 이벤트(2026-10-20): 깊은 바다가 열린 동안 배 곁에 생기는 이벤트 · 보상 · 항해사 이점 · 해역. 그 전 커밋 데이터에는 없다(빈 문자열) */
function seaEventsCard() {
  const S = D.seaEvents;
  if (!S) return '';
  const evRows = S.events.map((e) => tr([
    `<b>${esc(e.name)}</b><div class="muted small">${esc(e.desc)}</div><ul class="plain small">${e.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><div class="small"><span class="chip">항해사</span> ${esc(e.nav)}</div>`,
    esc(e.from), R(`${e.sec}초`), R(e.reward ? `×${e.reward}` : '—'),
  ]));
  return `
    <section class="card" id="sea-events">
      <h2 style="margin-top:0">바다 이벤트 <span class="chip">깊은 바다가 열린 동안</span></h2>
      <p>깊은 바다를 항해하면 배 곁에 이벤트가 생깁니다. 배가 처음 나오고 30초 뒤부터, 배가 많을수록 자주·많이 생깁니다. 바다 화면 위쪽 줄에 가장 가까운 이벤트의 방향·거리·남은 시간이 보입니다(${S.sight}칸 안).</p>
      <p>보상 베리는 한 사람 기준 ${S.berry.map((b) => `${esc(b.name)} ${fmt(b.berry)}`).join(' · ')} × 이벤트 배율입니다. 바다가 한 번 열린 동안 이벤트 베리는 한 계정 ${fmt(S.cap)}(항해사 ${fmt(S.capNav)})까지 받고(같은 계정의 다른 캐릭터로 바꿔 타도 합쳐 셉니다), 그 뒤는 전리품만 받습니다.</p>
      ${table(['이벤트', '나오는 곳', { t: '지속', c: 'r' }, { t: '베리 배율', c: 'r' }], evRows)}
      <h3>전리품</h3>
      <p>${S.loot.map((id) => itemLink(id)).join(' · ')}</p>
      <h3>항해사</h3>
      <ul class="plain">${S.nav.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <h3>바다 지역</h3>
      ${table(['지역', '구역'], S.regions.map((r) => tr([`<b>${esc(r.name)}</b>`, esc(r.band)])))}
    </section>`;
}

/** 깊은 바다 절 첫머리: 바다 이벤트와 깊은 바다 콘텐츠로 바로 가는 칩(항해사만 쓰는 것은 금색) */
function seaGuideIndex() {
  const G = D.seaGuides ?? [];
  if (!G.length) return '';
  const chip = (href, name, nav) => `<a class="chip${nav ? ' accent' : ''}" href="${href}">${esc(name)}</a>`;
  return `
    <section class="card" id="sea-index">
      <p style="margin-top:0">깊은 바다는 매시 ${D.seaEvents?.openMin}분부터 정각까지 열립니다. 배를 띄워 나가면 아래 일들을 할 수 있습니다. 금색은 항해사만 쓸 수 있는 기능입니다.</p>
      <div class="chips">${D.seaEvents ? chip('#/world#sea-events', '바다 이벤트', false) : ''}${G.map((g) => chip(`#/world#sea-${esc(g.id)}`, g.name, g.navOnly)).join('')}</div>
    </section>`;
}

/** 깊은 바다 콘텐츠 안내 한 장(build.ts seaGuides): 한 줄 소개 · 언제·어디서 · 하는 법 · (표) · 보상 · 주의 · 관련 아이템·몬스터·칭호·꾸미기 */
function seaGuideCard(g) {
  const list = (tag, rows) => `<${tag} class="plain">${rows.map((r) => `<li>${esc(r)}</li>`).join('')}</${tag}>`;
  const related = [
    ...g.items.map((id) => itemLink(id)),
    ...g.mobs.map((id) => mobLink(id)),
    ...g.titles.map((id) => `칭호 <a href="#/growth#titles">${esc(D.titles.find((t) => t.id === id)?.name ?? id)}</a>`),
    ...g.cosmetics.map((id) => `꾸미기 <a href="#/drops#cosmetics">${esc(D.cosmetics.list.find((c) => c.id === id)?.name ?? id)}</a>`),
  ];
  return `
    <section class="card sea-guide" id="sea-${esc(g.id)}">
      <h2 style="margin-top:0">${esc(g.name)} <span class="chip">${esc(g.tag)}</span>${g.navOnly ? ' <span class="chip accent">항해사</span>' : ''}</h2>
      <p>${esc(g.line)}</p>
      <h3>언제·어디서</h3>
      ${list('ul', g.when)}
      <h3>하는 법</h3>
      ${list('ol', g.steps)}
      ${g.table ? `<h3>${esc(g.table.title)}</h3>${table(g.table.head.map(esc), g.table.rows.map((r) => tr(r.map(esc))))}` : ''}
      ${g.rewards.length ? `<h3>보상</h3>${list('ul', g.rewards)}` : ''}
      <h3>주의</h3>
      ${list('ul', g.cautions)}
      ${related.length ? `<div class="sea-related small"><span class="muted">관련</span>${related.map((r) => `<span>${r}</span>`).join('')}</div>` : ''}
    </section>`;
}

/** 기믹 영상: 화면에 들어올 때 처음 불러 재생하고, 벗어나면 멈춘다(접힌 상자 안 영상은 크기가 0이라 펼칠 때 들어온다) */
const clipObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const { target: v, isIntersecting } of entries) {
    if (isIntersecting) {
      if (!v.src) v.src = v.dataset.src;
      v.play().catch(() => {});
    } else v.pause();
  }
}, { rootMargin: '120px' }) : null;
function playClips(root) {
  for (const v of root.querySelectorAll('video.gclip')) {
    if (clipObserver) clipObserver.observe(v);
    else { v.src = v.dataset.src; v.autoplay = true; }
  }
}

/** 보스 기믹 접기 상자: 패턴 간격·순서 · 같은 기믹 연속 피격 감쇠 · 맵 기믹 · 페이즈별 기믹(페이즈 시작 · 즉사 · 맞으면 걸리는 약화) */
function gimmickBlock(g, phases, open = false) {
  if (!g) return '';
  const rg = D.bossRules.repeatGuard;
  const video = (x) => (x.clip ? `<video class="gclip" data-src="${esc(x.clip)}" muted loop playsinline preload="none" aria-label="${esc(x.name)} 화면 예시"></video>` : '');
  const line = (x) => `<li class="${x.clip ? 'has-clip' : ''}">${video(x)}<div><b>${esc(x.name)}</b>${x.start ? ' <span class="chip">페이즈 시작</span>' : ''}${x.lethal ? ' <span class="chip" style="color:var(--bad)">즉사</span>' : ''} — ${esc(x.text)}${x.debuff ? `<br><span class="muted">맞으면: ${esc(x.debuff)}</span>` : ''}</div></li>`;
  const map = g.map.map((m) => `<li><b>${esc(m.name)}</b><ul class="plain">${m.stages.map((s) => `<li>페이즈 ${s.fromPhase}부터: ${esc(s.text)}</li>`).join('')}</ul></li>`).join('');
  const count = new Set(g.phases.flat().map((x) => x.name)).size + g.map.length;
  return `<details style="margin-top:12px"${open ? ' open' : ''}><summary>보스 기믹 ${count}가지 (페이즈별 패턴)</summary>
    <p class="small">패턴 간격 ${g.cdSec}초${g.jitterSec ? `(+0~${g.jitterSec}초 무작위)` : ''} · ${g.random ? '매번 무작위 순서' : '정해진 순서대로'} — 방금 쓴 패턴·같은 기믹은 잇달아 오지 않습니다. 다음 기믹은 ${rg.sec}초 안에 다시 맞으면 피해 ×${rg.mul}: ${rg.names.map(esc).join(' · ')}</p>
    ${map ? `<h3 style="margin-top:12px">맵 기믹 (전투 내내)</h3><ul class="plain small">${map}</ul>` : ''}
    ${phases.map((p, i) => `<h3 style="margin-top:12px">페이즈 ${p.phase} · 보스 HP ${p.fromHpPct}% 이하 <span class="muted small">${esc(p.label)}</span></h3><ul class="plain small">${(g.phases[i] ?? []).map(line).join('')}</ul>`).join('')}
  </details>`;
}

// ── 페이지: 지역·레이드 ──
function objectiveText(o) {
  switch (o.k) {
    case 'kill': return `${mobLink(o.mobId)} ${o.n}마리 처치`;
    case 'killBoss': return `${mobLink(o.mobId)} 처치`;
    case 'talk': return `${esc(D.npcNames[o.npcId] ?? o.npcId)}와 대화`;
    case 'collect': return `${itemLink(o.itemId)} ${o.n}개 모으기(${mobLink(o.fromMob)}에게서 ${pct(o.chance)})`;
    case 'deliver': return `${itemLink(o.itemId)} ${o.n}개 건네기`;
    case 'reach': return o.label ? esc(o.label) : `${islandLink(o.islandId)} 목적지 (${fmt(o.x)}, ${fmt(o.y)}) 가기 · 반경 ${fmt(o.r)}칸`;
    case 'travel': return `${islandLink(o.islandId)}로 이동`;
    case 'level': return D.levelBands ? '한 칸 더 성장' : `${fmtLevel(o.n, "Lv ")} 달성`;
    case 'sellTrade': return `다른 계정 모험가에게 1:1 거래로 ${itemLink(o.itemId)} ${o.n}개 팔기(상대가 같은 거래에서 베리를 내야 셈)`;
    case 'act': return `${esc(o.label ?? o.act)} ${o.n}번`;
    case 'power': return `전투력 ${fmt(o.n)} 달성`;
    default: return esc(o.k);
  }
}
/** 퀘스트 표(장 번호·이름·NPC · 최소 레벨 · 목표 · 보상) — 섬 카드와 고양이 의뢰가 쓴다. 본 퀘스트 장 번호(「1-3」)는 이름 앞 옅은 글자 */
function questTable(quests) {
  return table(['퀘스트', { t: 'Lv', c: 'r' }, '목표', '보상'], quests.map((q) => tr([`${q.chapter ? `<span class="muted">${esc(q.chapter)}</span> ` : ''}${esc(q.name)}${q.side ? ' <span class="chip">곁가지</span>' : ''}${q.guide ? ' <span class="chip accent">길잡이</span>' : ''}${q.bottle ? ' <span class="chip">병 편지</span>' : ''}${q.cine ? ` <span class="chip accent" title="완료하면 컷신이 나옵니다">컷신 · ${esc(q.cine)}</span>` : ''}<div class="muted small">${esc(q.npc)}</div>`, R(levelValue(q.minLevel)), `<span class="small">${q.objectives.map(objectiveText).join('<br>')}</span>`, `<span class="small">경험치 ${fmt(q.rewards.exp)} · ${fmt(q.rewards.gold)} 베리${q.rewards.coreGold > 0 ? ` · ${fmt(q.rewards.coreGold)} 골드` : ''}${(q.rewards.items ?? []).map((i) => `<br>${esc(M.items.get(i.itemId)?.name ?? D.itemNames?.[i.itemId] ?? i.itemId)} ×${i.qty}`).join('')}${(q.rewards.bound ?? []).map((i) => `<br>${esc(M.items.get(i.itemId)?.name ?? D.itemNames?.[i.itemId] ?? i.itemId)}${i.enh ? ` +${i.enh}` : ''} ×${i.qty} · 귀속`).join('')}${q.rewards.gear ? `<br>${questGearText(q.rewards.gear)}` : ''}</span>`])));
}
function pageWorld() {
  const islands = D.islands.map((isl) => {
    const elite = isl.mobs.map((id) => M.mobs.get(id)).find((m) => m?.kind === 'elite');
    const normal = isl.mobs.map((id) => M.mobs.get(id)).filter((m) => m && m.kind === 'field');
    const quests = isl.quests.map((q) => M.quests.get(q));
    return `
      <section class="card" id="isl-${isl.id}">
        <h2 style="margin-top:0">${esc(isl.name)} ${isl.hub ? '<span class="chip accent">시작 마을</span> <span class="chip">사냥터 없음</span>' : `<span class="chip">${levelRange(isl.levelRange[0], isl.levelRange[1], "Lv", "~")}</span> <span class="chip">입장 ${fmtLevel(isl.minLevel)}</span>`}${isl.partyGoldSplit ? ' <a class="chip" href="#/drops">파티 베리 나눔</a>' : ''} <span class="chip">상점 ${isl.shopTiers.map((t) => `T${t}`).join('·')}</span></h2>
        <div class="grid g2">
          <div>
            ${isl.hub ? `<p class="small">새 캐릭터가 처음 서는 마을입니다. 대장간·잡화점·창고·젬 상점이 모여 있고, 레이드·일일 던전·필드 보스 원정은 모두 <b>선술집 주인</b>에게서 출발합니다. 귀환 두루마리를 쓰면 이 마을 부두로 돌아옵니다.${D.village.channels ? ` 마을 #1~#${fmt(D.village.channels.town)} 채널로 나뉩니다.${D.village.channels.rich > 0 ? ` 부자동네 #1~#${fmt(D.village.channels.rich)}은 ${fmt(D.village.channels.richBerry)} 베리를 한 번 내면 계정의 모든 캐릭터가 들어갑니다.` : ''}` : ''} 광장 모닥불가에 둘러앉을 수 있고, 음유시인은 류트 연주를 할 수 있습니다. 매일 밤 ${D.village.fireworks.hourKst}시 폭죽놀이, 체스·오목, 날씨(눈·꽃비·풍등 밤)는 <a href="#/world#village">${esc(D.village.name)} 놀거리</a>를 보세요.</p>` : `<h3>몬스터</h3>
            <ul class="plain">${normal.map((m) => `<li>${mobLink(m.id)}</li>`).join('')}
              ${elite ? `<li><span class="chip">정예</span> ${mobLink(elite.id)} · ${D.constants.elite.respawnSec / 60}분마다</li>` : ''}
              ${isl.bossId ? `<li><span class="chip accent">필드 보스</span> ${mobLink(isl.bossId)} · ${D.constants.bossRespawnSec}초마다</li>` : ''}</ul>`}
            <h3 style="margin-top:12px">NPC</h3>
            <p class="small">${isl.npcs.map((n) => `${esc(n.name)} <span class="muted">(${ROLE[n.role] ?? n.role})</span>`).join(' · ')}</p>
            ${isl.sights ? `<p class="small">볼거리: ${isl.sights.map(esc).join(' · ')}</p>` : ''}
          </div>
          <div>
            <h3>상점</h3>
            <div class="chips">${isl.shop.map((id) => { const it = M.items.get(id); return `<a class="chip" href="#/items/${id}">${esc(it?.name ?? id)}</a>`; }).join('')}</div>
          </div>
        </div>
        ${quests.length ? `<details style="margin-top:12px"><summary>퀘스트 ${quests.length}개 (곁가지 의뢰 ${quests.filter((q) => q.side).length}개 — ${quests.some((q) => q.flag) ? '선택 퀘스트, 한 번씩' : '섬 안내인이 주는 선택 퀘스트, 한 번씩'})</summary>${questTable(quests)}</details>` : ''}
      </section>`;
  }).join('');
  // 사다리 단계 순번은 운영 중인 단계만 센다(2026-11-08 — 보통 1 · 어려움 2 · 지옥 3)
  const ladderOpen = D.raids.filter((x) => x.ladder && !x.closed);
  const ladderNo = (r) => ladderOpen.filter((x) => x.ladder.group === r.ladder.group && x.ladder.step <= r.ladder.step).length;
  const closedCard = (r) => `
    <section class="card" id="raid-${r.id}">
      <h2 style="margin-top:0">${esc(r.name)} <span class="chip">운영 종료</span></h2>
      <p class="small">새로 들어갈 수 없습니다. 가진 장비·기록·칭호는 그대로입니다.</p>
    </section>`;
  const raids = D.raids.map((r) => r.closed ? closedCard(r) : `
    <section class="card" id="raid-${r.id}">
      <h2 style="margin-top:0">${esc(r.name)} <span class="chip">입장 ${fmtLevel(r.minLevel)}</span>${r.guild ? ' <span class="chip">길드 레이드</span>' : ''} <span class="chip">${r.minParty === 1 ? '혼자' : r.minParty}~${r.size}인</span> <span class="chip">제한 ${r.timeLimitSec / 60}분</span></h2>
      <p>보스: ${mobLink(r.bossId)} · HP ${fmt(M.mobs.get(r.bossId)?.hp ?? 0)}${r.bossHpScale ? ` × (${r.bossHpScale.base} + ${r.bossHpScale.perExtra} × (입장 인원 − ${r.bossHpScale.from ?? 1}${(r.bossHpScale.from ?? 1) > 1 ? ', 0 미만이면 0' : ''}))` : ''}${r.guideIsland ? ` · ${r.guideIsland === D.tavern.islandId ? `<a href="#/world#tavern">${esc(D.tavern.hall)}</a>` : islandLink(r.guideIsland)}의 레이드 안내인에게서 출발` : ''}</p>
      ${r.ladder ? `<p><b>만렙 사다리 ${ladderNo(r)}단계(${esc(r.ladder.stepName)})</b> · <b>입장 전투력 ${fmt(r.ladder.power)}</b> — 파티원 각자의 지금 전투력(레이드 창 「내 전투력」)이 이 값 이상이어야 출발·입장합니다(레벨이 없는 대장장이·연금술사는 면제). ${ladderOpen.filter((x) => x.ladder.group === r.ladder.group).map((x) => esc(x.ladder.stepName)).join(' → ')} 순서로 페이즈와 기믹이 늘어나고 보스가 세집니다.</p>` : ''}
      ${r.guild ? '<p class="small">길드원 누구나 출발을 요청하면 접속한 길드원 가운데 입장 레벨 이상이고 오늘 입장이 남은 사람 모두에게 준비 확인이 갑니다. 어느 섬에 있든 준비 완료를 누르면 바로 들어가고, 끝나면 각자 있던 섬으로 돌아옵니다. 보스는 뛰어올라 내리꽂고(도약) 직선으로 돌진하며, 보스 품이 안전한 고리(도넛) 패턴이 있습니다.</p>' : '<p class="small">레이드 창의 <b>레이드 파티</b>에서 이 레이드를 함께 갈 사람을 따로 모으거나(모집 글) 다른 사람의 레이드 파티에 참가할 수 있습니다. 레이드 파티에 있으면 출발할 때 필드 파티 대신 레이드 파티로 가고, 필드 파티는 그대로 남습니다. 레이드 파티가 없으면 필드 파티(없으면 혼자)로 출발합니다. 일일 던전·무한의 던전도 같습니다.</p>'}
      <p class="small">혼자 들어가도, 여럿이 들어가도 클리어 보상은 같습니다. 같은 네트워크(IP)로 접속한 캐릭터 둘은 함께 들어갈 수 없습니다.</p>
      ${table(['페이즈', { t: '보스 HP', c: 'r' }, '패턴'], r.phases.map((p) => tr([`${p.phase}`, R(`${p.fromHpPct}% 이하`), esc(p.label) + (p.lethal ? ' <span class="small">· 즉사 기믹(HP 채우기)</span>' : '') + (p.debuffs?.length ? `<br><span class="small">맞으면: ${p.debuffs.map(esc).join(' · ')}</span>` : '')])))}
      ${r.enrage ? `<p class="small" style="margin-top:8px">격노: 시작 ${r.enrage.afterSec / 60}분 뒤 보스 피해 ×${r.enrage.damageMultiplier}</p>` : ''}
      ${r.lastStand ? `<p class="small">발악 「${esc(r.lastStand.name)}」: 보스 HP ${r.lastStand.hpPct}% 이하에서 한 번 — ${r.lastStand.freezeSec}초 동안 시간이 멈춘 뒤 참가자 전원의 HP가 1이 되고, 이어 보스가 ${r.lastStand.recoverSec}초 동안 지쳐 있습니다</p>` : ''}
      ${r.rewind ? `<p class="small">발악 2막 「${esc(r.rewind.name)}」: 보스 HP ${r.rewind.hpPct}% 이하부터 전투가 끝날 때까지 ${r.rewind.everySec}초마다 참가자 전원이 ${r.rewind.everySec}초 전 자리로 되돌아가고, HP는 그때와 지금 중 낮은 쪽이 됩니다(그 사이 받은 치유만 없던 일이 됩니다). 돌아갈 자리는 ${r.rewind.warnSec}초 전에 흐린 원으로 보입니다</p>` : ''}
      ${gimmickBlock(r.gimmicks, r.phases)}
      <h3>보상 (참가자 전원)</h3>
      <ul class="plain small">
        <li>${[`경험치 ${fmt(r.rewards.exp)}`, `${fmt(r.rewards.gold)} 베리`, ...r.rewards.items.map((i) => `${esc(M.items.get(i.itemId)?.name)} ×${i.qty}`)].join(' · ')}</li>
        ${r.egoSouls ? `<li>${itemLink(D.ego.soul.id)} ×${fmt(r.egoSouls)}(한 사람마다 확정 · 핫타임·이벤트 배율 없음 · 에고소드 성장 재료)</li>` : ''}
        ${raidRatesHtml(r) ? `<li>${esc(raidGearSet(r)?.prefix ?? '이 보스')} 세트(${r.rewards.gearPool.length}종 중 내가 쓸 수 있는 것, 첫 클리어는 자기 직업 무기) — 등급마다 따로 굴려 나온 등급마다 1점: ${raidRatesHtml(r)}</li>` : ''}
        ${r.milestones?.length ? `<li>계정 누적 90크레딧 주기 · ${r.guild ? '유효 승리당 2크레딧' : '유효 승리당 1크레딧'} · ${r.milestones.map(row => row.credits.join('·') + '회 ' + esc(rarName(row.grade))).join(' / ')} 장비 선택</li>` : ''}
        ${r.rewards.firstClear ? `<li><b>캐릭터마다 처음 깰 때 한 번</b>: 이 레이드 세트 중 내 직업 무기 + 직업 무관 부위에서 원하는 1개를 골라 <b class="rar-${r.rewards.firstClear}">${esc(rarName(r.rewards.firstClear))} 등급의 캐릭터 귀속 장비</b>로 받습니다. 가방이 차 있거나 창을 닫아도 다음에 접속할 때 다시 고를 수 있습니다. 히든 직업은 받지 못합니다.</li>` : ''}
        ${r.dawn ? `<li><b>클리어마다 1명</b>: ${itemLink(r.dawn)}(<span class="rar-legendary">전설</span> 목걸이, 각성 상태로 받음)을 레이드 안 참가자 중 한 명이 받습니다. 파티장이 출발 전에 레이드 창 ${esc(r.ladder?.stepName ?? '')} 단계의 「황혼의 아침 받을 사람」에서 정할 수 있고, 정하지 않으면(또는 정한 사람이 클리어 때 레이드 안에 없으면) 무작위입니다. 받으면 레이드 참가자에게 알리고, 가방이 차 있으면 우편으로 갑니다. 귀속이라 거래할 수 없지만 상점에 팔거나 버릴 수 있습니다.</li>` : ''}
      </ul>
    </section>`).join('');
  const worldBosses = D.worldBosses.map((w) => `
    <section class="card" id="wb-${w.id}">
      <h2 style="margin-top:0">${esc(w.name)} <span class="chip">${fmtLevel(w.minLevel)}+</span> <span class="chip">누구나 참여</span> <span class="chip">${w.periodSec / 60}분마다(정각 기준) · ${w.activeSec / 60}분 동안</span></h2>
      <p>보스: ${mobLink(w.bossId)} · HP ${fmt(M.mobs.get(w.bossId)?.hp ?? 0)} · 노을마을 선술집 주인에게서 「원정」으로 건너갑니다. 파티 · 인원 제한이 없습니다.</p>
      <p><b>출현 시간</b>: 매시 정각과 30분(${w.periodSec / 60}분 간격)에 나타나 <b>${w.activeSec / 60}분 동안</b> 머뭅니다. 그 안에 쓰러뜨리지 못하면 물러나고, 기여한 사람은 깎은 HP 비율만큼 줄어든 보상을 받습니다. 1인 피해 한도는 없습니다.</p>
      ${table(['페이즈', { t: '보스 HP', c: 'r' }, '패턴'], w.phases.map((p) => tr([`${p.phase}`, R(`${p.fromHpPct}% 이하`), esc(p.label)])))}
      ${w.enrage ? `<p class="small" style="margin-top:8px">격노: 교전 ${w.enrage.afterSec / 60}분 뒤 보스 피해 ×${w.enrage.damageMultiplier}</p>` : ''}
      ${gimmickBlock(w.gimmicks, w.phases)}
      <h3>보상 (기여한 사람 모두 — 기여 = 피해 + min(min(지원 × ${D.constants.worldBossSupWeight}, 1위 피해의 ${Math.round(D.constants.worldBossSupCap * 100)}%) + 다른 사람 치유 × ${D.constants.worldBossHealWeight}, 1위 피해의 ${Math.round(D.constants.worldBossAssistCap * 100)}%))</h3>
      <p class="small">아래 보상 풀을 기여 지분만큼 나눠 받습니다. 한 번이라도 기여했으면 최소 ${w.floorSharePct}% 몫을 보장하고, 그만큼 모두의 몫을 다시 나눠 몫의 합이 보상 풀을 넘지 않습니다(내 몫 = max(내 지분, ${w.floorSharePct}%) ÷ 모두의 max(지분, ${w.floorSharePct}%) 합). 시간이 다 되어 물러나면 몫 × 깎은 HP 비율. 낱개 보상(강화서·젬)은 몫을 곱한 기대값으로 확률 반올림합니다.</p>
      <ul class="plain small">
        <li>보상 풀: ${[w.rewards.gold > 0 ? `${fmt(w.rewards.gold)} 베리` : '', w.rewards.items.map((i) => `${esc(M.items.get(i.itemId)?.name)} ${i.qty[0]}~${i.qty[1]}개`).join(', '), `젬 ${w.rewards.gems[0]}~${w.rewards.gems[1]}개`].filter(Boolean).join(' · ')}</li>
        <li>경험치(${fbossExp(w)})</li>
        ${w.rewards.legendaryChance ? `<li>처치 때만: min(100%, ${pct(w.rewards.legendaryChance)} × 내 몫) 확률로 내 레벨 티어 장비 부위 1점을 전설 등급으로</li>` : ''}
        <li>처치 때만: ${itemLink(w.rareDrop.itemId)} — ${pct(w.rareDrop.chance)} × (내 기여 ÷ 1위 기여). 1위는 ${pct(w.rareDrop.chance)}, 1위의 절반을 기여했으면 그 절반</li>
        <li>전투 중 보스 바 아래에 내 지분·순위와 물러나기까지 남은 시간이 보입니다.</li>
      </ul>
    </section>`).join('');
  const inf = D.infinite;
  const infCard = `
    <section class="card" id="raid-${inf.id}">
      <h2 style="margin-top:0">${esc(inf.name)} <span class="chip">입장 ${fmtLevel(inf.minLevel)}</span> <span class="chip">혼자~${inf.size}인</span> <span class="chip">최대 ${inf.maxWave}웨이브</span></h2>
      <p>노을마을 선술집 주인의 레이드 목록에서 출발합니다(파티 없이 혼자도 가능). ${inf.firstWaveSec}초 뒤 1웨이브가 몰려오고, 투기장의 몬스터를 모두 쓰러뜨리면 웨이브 클리어 → ${inf.breakSec}초 쉬고 다음 웨이브. ${inf.bossEvery}웨이브마다 보스(호위 ${inf.bossEscorts})가 나옵니다. <b>${inf.maxWave}웨이브를 넘기면 완주</b>로 도전이 끝나고 잠시 뒤 원래 자리로 돌아갑니다.</p>
      <p class="small">몬스터 수치는 웨이브마다 곱으로 커집니다: HP ${fmt(inf.scaling.hp)} × ${inf.scaling.hpGrowth}^(웨이브−1), 공격력 ${inf.scaling.atk} × ${inf.scaling.atkGrowth}^(웨이브−1). 보스 = HP ×${inf.scaling.bossHpMul} · 공격력 ×${inf.scaling.bossAtkMul}. 처치 경험치·처치 드랍은 없습니다(보상은 웨이브 클리어 때).</p>
      ${inf.bossTimeSec ? `<p class="small"><b>보스 웨이브 제한 시간 ${Math.round(inf.bossTimeSec / 60)}분</b>: 보스가 나온 순간부터 화면 위 웨이브 표시에 남은 시간이 흐릅니다. 그 안에 웨이브를 정리하지 못하면 남은 몬스터가 사라지고 도전이 끝납니다(그 보스 웨이브는 기록·보상에 들지 않고, 앞 웨이브까지의 보상·기록은 그대로).${inf.finalBoss ? ` 마지막 ${inf.maxWave}웨이브 보스는 천공의 왕좌의 ${mobLink(inf.finalBoss)}(같은 패턴, 수치는 웨이브 공식)입니다.` : ''}</p>` : ''}
      ${table([{ t: '웨이브', c: 'r' }, { t: '몬스터', c: 'r' }, { t: 'HP', c: 'r' }, { t: '공격력', c: 'r' }, '보스', { t: '클리어 베리', c: 'r' }, { t: '경험치', c: 'r' }, { t: '강화서', c: 'r' }, { t: esc(D.gems.name), c: 'r' }], inf.waves.map((w) => tr([R(w.wave), R(w.count), R(fmt(w.mob.hp)), R(fmt(w.mob.atk)), w.bossId ? `${mobLink(w.bossId)} <span class="muted small">HP ${fmt(w.bossStats.hp)} · 공격력 ${fmt(w.bossStats.atk)}</span>` : '', R(fmt(w.gold)), R(pct(w.expPct)), R(w.scrolls || ''), R(pct(w.gem.chance))])), { scroll: true })}
      <h3>보상 (웨이브를 넘길 때마다 그 웨이브에 싸운 사람)</h3>
      <ul class="plain small">
        <li>${fmt(inf.rewards.gold)} × ${inf.rewards.goldGrowth}^(웨이브−1) 베리 · 캐릭터 경험치 0 · 보스 웨이브는 ${itemLink(D.scrolls.id)}(${inf.bossEvery}웨이브마다 ${inf.rewards.scrollsPerBoss}장씩 늘어남)</li>
        <li>${esc(D.gems.name)}: 웨이브마다 ${pct(D.gems.drop.wave.chance)}, <b>${D.gems.drop.wave.highFromWave}웨이브부터 ${pct(D.gems.drop.wave.high)}</b>(보스 웨이브는 ×${D.gems.drop.wave.bossMul})</li>
        <li>지역 재료: 웨이브마다 ${pct(inf.mat.wave)}, 보스 웨이브 ${pct(inf.mat.boss)} 확률로 ${inf.mat.qty[0]}~${inf.mat.qty[1]}개(보스 웨이브는 2배, 한 명마다 따로). 층 티어(${inf.gear.floorsPerTier}층마다 한 티어, 내 레벨 티어까지)에서 <b>아래로 ${inf.mat.spread}티어 사이</b> 무작위 티어의 지역 재료(대장장이 제련 재료)가 나옵니다.</li>
        <li>티어 장비: 웨이브마다 ${pct(inf.gear.chance.wave)}, 보스 웨이브 ${pct(inf.gear.chance.boss)} 확률로 1점(한 명마다 따로). <b>${inf.gear.floorsPerTier}층마다 한 티어씩</b> 올라갑니다: 1~${inf.gear.floorsPerTier}층은 T1(${esc(D.tiers[0].set)}), ${inf.gear.floorsPerTier + 1}~${inf.gear.floorsPerTier * 2}층은 T2(${esc(D.tiers[1].set)}) … T${D.tiers.length}까지. 다만 <b>내 레벨 티어를 넘지 않습니다</b>. 등급: ${esc(inf.gear.gradesText)}</li>
        <li>레이드 세트 장비: <b>${inf.gear.raidRoll.fromWave}웨이브부터</b> 웨이브 클리어마다 내가 입장할 수 있는 가장 높은 레이드 세트에서 ${rarName('legendary')} ${pct(inf.gear.raidRoll.legendary)} · ${rarName('unique')} ${pct(inf.gear.raidRoll.unique)}를 따로 굴립니다. <b>유니크는 10웨이브마다 ${pct(inf.gear.raidRoll.uniquePer10)}씩 오릅니다</b>(${inf.gear.raidRoll.fromWave + 10}웨이브 ${pct(inf.gear.raidRoll.unique + inf.gear.raidRoll.uniquePer10)} …).</li>
        <li><b>서버 최초로 ${inf.firstClearWave}웨이브를 넘긴 파티 전원</b>에게 내 레벨 티어 장비 부위 1점을 유니크 등급으로(한 번뿐)</li>
        ${inf.completeTitle ? `<li><b>서버 최초로 ${inf.maxWave}웨이브를 완주한 파티 전원</b>에게 칭호 <b style="color:${esc(inf.completeTitle.color)}">「${esc(inf.completeTitle.name)}」</b>(한 번뿐 · 랭킹에 최초 완주 기록이 남습니다)</li>` : ''}
        <li>라이프 토큰 ${inf.lifeTokens}개 · 투기장 안 전원이 한꺼번에 쓰러지면 도전이 끝납니다. 웨이브 보상과 기록은 웨이브마다 바로 남습니다.</li>
        <li>웨이브 보상·기록은 <b>그 웨이브에 몬스터를 공격했거나, 다른 사람을 치유했거나, 강화로 아군 피해를 늘린 사람</b>만 받습니다(쓰러져 있어도 그 전에 싸웠으면 받음). 같은 네트워크(IP)로 접속한 캐릭터 둘은 같은 던전에 함께 들어갈 수 없습니다(일일·히든 던전·레이드도 같음).</li>
        <li>싸우다 접속이 끊겨도 ${Math.round(inf.rejoinSec / 60)}분 안에 다시 들어오면 그 던전으로 돌아갑니다(남은 토큰·증강·보상 합계 그대로, 레이드도 같습니다).</li>
        <li>랭킹: 메뉴 › 랭킹 › 무한의 던전 — 같은 파티 구성마다 최고 기록(웨이브 → 걸린 시간 순)</li>
      </ul>
    </section>`;
  const aug = D.augment;
  const augCard = `
    <section class="card" id="raid-${aug.id}">
      <h2 style="margin-top:0">${esc(aug.name)} <span class="chip">베타</span> <span class="chip">입장 ${fmtLevel(inf.minLevel)}</span> <span class="chip">혼자~${inf.size}인</span></h2>
      <p>${esc(inf.name)}와 같은 투기장·웨이브·보상 규칙(${inf.maxWave}웨이브에서 완주)에 <b>${aug.every}웨이브를 넘길 때마다 증강 카드 3장 중 1장</b>을 고릅니다(${aug.pickSec}초 안에, 다시 뽑기 ${aug.rerolls}회, 시간이 지나면 무작위). 모두 고를 때까지 다음 웨이브를 기다립니다. 증강은 이번 도전 동안만 유지되고 투기장을 나가면 사라집니다. 같은 증강은 한 번만 가질 수 있습니다.</p>
      <p class="small">베타: 랭킹·서버 최초 돌파 보상·완주 칭호는 없고 개인 최고 기록만 따로 남습니다.</p>
      ${table(['선택', ...Object.values(aug.tierNames).map((n) => ({ t: esc(n), c: 'r' }))], aug.odds.map((o, i) => tr([`${(i + 1) * aug.every}웨이브${i === aug.odds.length - 1 ? '부터' : ''}`, R(`${o.silver}%`), R(`${o.gold}%`), R(`${o.prism}%`)])))}
      ${table(['증강', '등급', '효과'], aug.list.map((a) => tr([esc(a.name), esc(aug.tierNames[a.tier]), esc(a.desc)])))}
    </section>`;
  const du = D.duel;
  const ruleOf = (id) => du.rules.find((r) => r.id === id);
  const full = ruleOf('full');
  const eq = ruleOf('equal');
  const mulCell = (v) => R(v === 1 ? '<span class="muted">×1</span>' : `<b>×${v}</b>`);
  const duelCard = `
    <section class="card" id="duel">
      <h2 style="margin-top:0">${esc(du.name)} ${du.enabled === false ? '<span class="chip">잠시 닫힘</span>' : ''} <span class="chip">PvP</span> ${du.rules.map((r) => `<span class="chip">${esc(r.name)} ${fmtLevel(r.minLevel)}+</span>`).join(' ')} ${du.modes.map((m) => `<span class="chip">${esc(m.name)}</span>`).join(' ')}</h2>
      <p>메뉴(ESC) › 결투장에서 규칙과 모드를 골라 <b>매칭</b>을 시작하거나, 다른 플레이어에게 <b>결투 신청</b>을 보냅니다(우클릭 메뉴 · 접속자 목록 · 채팅 <code>/결투 이름</code>, 3 대 3은 <code>/결투3 이름</code>, 동등 조건은 <code>/동등결투 이름</code> · <code>/동등결투3 이름</code>).</p>
      ${table(['규칙', { t: '참가', c: 'r' }, '몸·장비·스킬', { t: '피해', c: 'r' }, { t: '치유·보호막', c: 'r' }], [
        tr([`<b>${esc(full.name)}</b>`, R(`${fmtLevel(full.minLevel)}+`), '내 레벨·장비·유물·도감·전직 그대로', R(pct(full.damageMul)), R(pct(full.healMul))]),
        tr([`<b>${esc(eq.name)}</b>`, R(`${fmtLevel(eq.minLevel)}+ (전직 후)`), `모두 ${fmtLevel(du.equal.level)} 몸 + 그 티어 일반 +0 장비 7칸, 내 갈래의 2차 전직 스킬(각성)과 1·2차 패시브. 3차 스킬·유물·도감·증강·제련·강화는 빠집니다`, R(pct(eq.damageMul)), R(pct(eq.healMul))]),
      ])}
      <ul class="plain small">
        <li>점수: 규칙·모드마다 따로, 처음 ${du.ratingStart}점. 매칭 경기만 점수가 바뀝니다(Elo, K=${du.eloK}, 편 평균 점수끼리 · 최저 ${du.ratingMin}점). 같은 두 계정끼리는 하루(한국 시간)에 <b>${du.repeatRatedPerDay}판</b>까지만 점수·전적이 바뀌고, 그다음 판부터는 바뀌지 않습니다.</li>
        <li>매칭: 같은 규칙·모드에서 점수 차 <b>${du.matchRange}점 이내</b>끼리만 잡힙니다(기다려도 범위가 넓어지지 않습니다). ${esc(full.name)}은 레벨 차도 <b>${du.fullLevelGap}레벨 이내</b>여야 합니다. 3 대 3은 혼자 또는 파티장이 3명 이하 파티째로 들어가고, 한 경기에 든 모든 대기 묶음(파티는 파티원 평균)이 서로 이 범위 안이어야 합니다.</li>
        <li>결투 신청(친선): 점수·레벨 차와 무관하게 싸우고 점수·전적이 바뀌지 않습니다. 1 대 1은 누구에게나, 3 대 3은 3명 파티의 파티장이 상대 3명 파티에게(상대 파티장이 받습니다). 응답 시간 ${du.challengeSec}초.</li>
        <li>경기: 입장하면 HP·MP가 가득 차고 버프가 지워지며 스킬 재사용 대기가 모두 풀립니다. ${du.countdownSec}초 뒤 시작, 제한 시간 ${du.modes.map((m) => `${esc(m.name)} ${m.timeLimitSec / 60}분`).join(' · ')}.</li>
        <li>승패: 상대 편 전원을 쓰러뜨리면 승리. 제한 시간이 끝나면 남은 HP 비율 합이 큰 편이 이기고, 같으면 무승부. 도중에 나가거나 접속을 끊으면 그 사람은 패배로 처리됩니다. 단 시작 전 카운트다운 중에 나가면 무효로, 나간 사람(그 때문에 경기가 끝나면 모두)의 점수·전적이 바뀌지 않습니다.</li>
        <li>규칙: 플레이어끼리 주는 피해와 치유·보호막은 위 표의 비율만 들어갑니다. 기절·잠은 최대 <b>${du.stunMaxSec}초</b>만 걸립니다(시공 정지도 ${du.stunMaxSec}초만 멈춥니다). 기절·잠에 걸려 있는 동안 다시 걸어도 늘어나지 않고, 풀린 뒤 ${D.guildWar.combat.stunImmuneSec}초 동안은 기절·잠에 걸리지 않습니다(길드전 전장과 같습니다). 물약과 자연 회복은 없습니다. 쓰러지면 경기가 끝날 때까지 부활할 수 없고 관전합니다.</li>
        <li>끝나면 ${du.resultSec}초 뒤 모두 원래 자리로 돌아가고, 쓰러진 사람도 되살아납니다.</li>
        <li>PvP 랭킹: 랭킹 창의 「PvP 랭킹」 탭(또는 결투장 창 각 모드의 「랭킹」 단추)에서 규칙·모드마다 점수 순 상위 ${du.rankTop}명을 봅니다. 점수가 같으면 승이 많은 순, 그다음 패가 적은 순입니다. 그 규칙·모드의 매칭 경기를 한 번 이상 한 캐릭터만 오르고, ${du.rankRefreshSec / 60}분마다 갱신됩니다.</li>
      </ul>
      <h3>직업별 결투장 피해 보정</h3>
      <p class="small">결투장에서 플레이어에게 주는 피해(스킬·기본 공격·소환수·장판·중독)에 위 피해 비율과 함께 곱합니다. 기술 묶음 단계(1차·각성, 2차, 3차)마다 따로이고, ${esc(eq.name)}은 모두 2차 값을 씁니다. 전직 전(견습)은 ×1입니다.</p>
      ${table(['갈래', '2차 직업', { t: '1차·각성', c: 'r' }, { t: '2차', c: 'r' }, { t: '3차', c: 'r' }], du.branchMuls.map((b) => tr([esc(b.name), esc(b.second), mulCell(b.first), mulCell(b.secondMul), mulCell(b.third)])))}
    </section>`;
  const gw = D.guildWar;
  const hm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const ms = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  /** 길드전 시작 기준 분(음수 = 전) → 「30분 전」·「시작」·「15분 뒤」 */
  const off = (m) => (m < 0 ? `${-m}분 전` : m === 0 ? '시작' : `${m}분 뒤`);
  const gwTimes = gw.clock.sessionMin.map(hm).join(' · ');
  const [rift, abyss] = gw.maps;
  const mn = gw.mobName;
  const sn = gw.structureName;
  const cn = Object.fromEntries(gw.camps.map((c) => [c.id, c.name]));
  const ec = gw.economy;
  const st = gw.structure;
  // 판 시계: 같은 초의 일은 한 줄로 묶는다
  const gwClockRows = [
    [0, `입장 · 문 닫힘(${gw.match.gateSec}초 동안 서로 못 때림) · 시작 골드 ${fmt(ec.startGold)} · 상점 열림 · 판 레벨 1`],
    [gw.match.gateSec, '문 열림'],
    [gw.wave.firstSec, `첫 일꾼 웨이브(그 뒤 ${gw.wave.everySec}초마다 모든 라인에서)`],
    [ec.passiveFromSec, `저절로 들어오는 골드(초당 ${ec.passivePerSec})`],
    [gw.camp.atSec, '정글 캠프 등장'],
    [gw.dragon.atSec, `${esc(mn.dragon)} 등장(잡히면 ${ms(gw.dragon.respawnSec)} 뒤 다시)`],
    [gw.surrender.fromSec, '항복 투표 가능'],
    [gw.baron.atSec, `${esc(mn.baron)} 등장(잡히면 ${ms(gw.baron.respawnSec)} 뒤 다시)`],
    [gw.respawn.lateFromSec, `부활 대기 ×${gw.respawn.lateMul}`],
    [gw.match.finaleSec, `<b>결전</b> — 새 웨이브가 모두 ${esc(mn.super)}(HP ×${gw.wave.finaleHpMul}), 구조물이 받는 피해 ×${st.finaleTakenMul}. ${esc(abyss.name)}은 ${ms(gw.abyss.finaleSec)}부터`],
    [gw.match.totalSec, '시간 종료 — 아래 동점 규칙으로 승패'],
  ].reduce((m, [sec, text]) => m.set(sec, [...(m.get(sec) ?? []), text]), new Map());
  const lastStreak = gw.streakTitles[gw.streakTitles.length - 1];
  const bountyAt = ec.bountyByStreak.map((g, i) => [i, g]).filter(([, g]) => g > 0);
  const gwCard = `
    <section class="card" id="guild-war">
      <h2 style="margin-top:0">${esc(gw.name)} ${gw.enabled === false ? '<span class="chip">잠시 닫힘</span>' : ''} ${gw.beta ? '<span class="chip">베타</span>' : ''} <span class="chip">매일 ${gwTimes}</span> <span class="chip">${gw.starters.base} 대 ${gw.starters.base}</span> <span class="chip">${fmtLevel(gw.minLevel)}+</span> <span class="chip">한 판 ${gw.match.totalSec / 60}분</span></h2>
      <p>매일 ${gwTimes}에 열리고, 길드전마다 따로 신청합니다. 길드 창의 「길드전」 탭에서 길드장·부길드장이 참가를 신청하고, 길드원은 <b>출전 희망</b>을 누릅니다. 두 길드가 <b>${esc(rift.name)}</b>(${rift.lanes.length}라인 전장)에서 일꾼과 함께 라인을 밀고, 판 안에서 레벨·골드·아이템을 키워 <b>상대 ${esc(sn.nexus)}를 먼저 깨면</b> 이깁니다. 보상은 없고 결과와 길드전 점수만 남습니다.</p>
      ${table(['시각(길드전 시작 기준)', '하는 일'], [
        tr([`앞 길드전이 끝난 뒤 ~ ${off(gw.clock.closeOff)}`, '참가 신청 · 출전 희망(조건: ' + fmtLevel(gw.minLevel) + ' 이상, 그 길드에 가입한 지 ' + gw.memberMinHours + '시간 이상, 길드전마다 한 계정 한 캐릭터)']),
        tr([off(gw.clock.closeOff), '마감 · 대진 발표(길드전 점수가 가까운 길드끼리, 바로 앞 길드전 상대는 피함). 짝이 없는 길드는 쉬고 다음 길드전에서 먼저 짝지어집니다']),
        tr([`~ ${off(gw.clock.readyOff)}`, `명단(선발 · 교대 ${gw.subs}명 · 지휘관)과 인원 제안`]),
        tr([off(gw.clock.readyOff), '출전 확인 — 명단에 든 사람은 「입장 준비」를 누릅니다']),
        tr([gw.clock.roundOff.map(off).join(' · '), `회차 시작(한 회차 최대 ${gw.perRoundMax}판, 넘치면 다음 회차)`]),
      ])}
      <h3>지도</h3>
      <ul class="plain small">
        <li><b>${esc(rift.name)}</b>(${rift.w}×${rift.h}칸): 남서쪽이 갑, 북동쪽이 을 본진이고 두 본진은 거울처럼 같습니다. ${rift.lanes.map(esc).join(' · ')} ${rift.lanes.length}라인 사이에 정글(캠프 ${rift.camps}곳)이 있고, 강이 가운데를 대각선으로 가로지릅니다. 강 북서쪽 둥지에 ${esc(mn.baron)}, 남동쪽 둥지에 ${esc(mn.dragon)}이 나옵니다.</li>
        <li><b>${esc(abyss.name)}</b>(${abyss.w}×${abyss.h}칸): ${esc(D.factionWar.name)}에서 큰 편이 ${D.factionWar.abyssMaxPerSide}명 이하일 때 여는 ${abyss.lanes.length}라인 전장입니다. 라인 포탑 ${abyss.turretsPerLane}개 · ${esc(sn.inhib)} · ${esc(sn.nexusTurret)} ${abyss.nexusTurrets}개 · ${esc(sn.nexus)}만 있고, 정글·강·${esc(mn.dragon)}·${esc(mn.baron)}이 없으며 귀환을 쓸 수 없습니다. 구조물 HP ×${gw.abyss.structureHpMul}, 결전 ${ms(gw.abyss.finaleSec)}. 가운데 <b>치유의 샘</b>: 둘레 ${gw.abyss.well.r}칸에 들어온 다친 선수가 최대 HP ${gw.abyss.well.healPct}%를 회복하고, 빈 샘은 ${gw.abyss.well.refillSec}초 뒤 다시 찹니다.</li>
        <li>추천 자리(입장 때 알려 줄 뿐 정해지지 않습니다): ${gw.laneRoles.map((r) => `${esc(r.cls)} ${esc(r.role)}`).join(' · ')}</li>
      </ul>
      <h3>판 시계</h3>
      ${table(['판 시각', '일어나는 일'], [...gwClockRows].sort((a, b) => a[0] - b[0]).map(([sec, texts]) => tr([ms(sec), texts.join(' · ')])))}
      <h3>구조물·일꾼</h3>
      <ul class="plain small">
        <li>라인마다 ${gw.turretTiers.map(esc).join(' → ')} → ${esc(sn.inhib)}, 본진에 ${esc(sn.nexusTurret)} ${rift.nexusTurrets}개와 ${esc(sn.nexus)}가 있습니다. 앞 포탑이 서 있으면 뒤 포탑은 피해를 받지 않습니다. 맞는 차례: ${esc(sn.inhib)} — 그 라인 포탑이 모두 깨진 뒤 · ${esc(sn.nexusTurret)} — ${esc(sn.inhib)}가 하나라도 깨진 뒤 · ${esc(sn.nexus)} — ${esc(sn.nexusTurret)}까지 모두 깨진 뒤.</li>
        <li>${esc(mn.turret)}: 사거리 ${st.turretR}칸. 선수를 1초마다 최대 HP ${st.turretPct[0]}%로 치고, 같은 사람을 이어 맞히면 한 번마다 +${st.turretPct[1]}%(최대 ${st.turretPct[2]}%). 노리는 순서: 포탑 곁에서 우리 편 선수를 때린 적 선수(${st.focusSec}초) → ${esc(mn.cannon)} → ${esc(mn.melee)}·${esc(mn.super)} → ${esc(mn.caster)} → 가까운 적 선수.</li>
        <li>구조물 HP(판 시작 때 잰 평균 선수 한 명이 혼자 칠 때 걸리는 초): 라인 포탑 ${st.hpSec.turret.join(' · ')}초 · ${esc(sn.nexusTurret)} ${st.hpSec.nexusTurret}초 · ${esc(sn.inhib)} ${st.hpSec.inhib}초 · ${esc(sn.nexus)} ${st.hpSec.nexus}초. 깨진 ${esc(sn.inhib)}는 ${st.inhibRespawnSec / 60}분 뒤 다시 서고, 그동안 상대 편 그 라인 웨이브에 ${esc(mn.super)}도 나옵니다.</li>
        <li>일꾼 웨이브: ${gw.wave.everySec}초마다 라인마다 ${esc(mn.melee)} ${gw.wave.melee} · ${esc(mn.caster)} ${gw.wave.caster}, ${gw.wave.cannonEvery}번째 웨이브마다 ${esc(mn.cannon)} 1. HP는 1분마다 +${pct(gw.wave.hpGrowPerMin)}. 선수를 최대 HP %로 칩니다(${esc(mn.melee)} ${gw.minion.pct.melee}% · ${esc(mn.caster)} ${gw.minion.pct.caster}% · ${esc(mn.cannon)} ${gw.minion.pct.cannon}% · ${esc(mn.super)} ${gw.minion.pct.super}%). 포탑에 주는 피해: ${esc(mn.cannon)} ×${gw.minion.cannonTurretMul}. ${esc(mn.super)} 둘레 ${gw.minion.superAura.r}칸 아군 일꾼 피해 +${gw.minion.superAura.pct}%.</li>
      </ul>
      <h3>판 레벨·골드·상점</h3>
      <ul class="plain small">
        <li>판 레벨 1~${gw.xp.maxLevel}(판이 끝나면 사라집니다): 공격력·최대 HP ×${gw.levelMulRange[0]}에서 최고 레벨 ×${gw.levelMulRange[1]}까지 오릅니다. 스킬 칸은 ${gw.xp.unlock.map((lv, i) => `${i + 1}번 Lv${lv}`).join(' · ')}에 열립니다. 다음 레벨까지 XP ${gw.levelXp.map(fmt).join(' · ')}.</li>
        <li>XP: 일꾼이 쓰러지면 둘레 ${gw.xp.shareR}칸 아군 선수가 나눠 받습니다(${esc(mn.melee)} ${gw.xp.minion.melee} · ${esc(mn.caster)} ${gw.xp.minion.caster} · ${esc(mn.cannon)} ${gw.xp.minion.cannon} · ${esc(mn.super)} ${gw.xp.minion.super}). 캠프 막타 ${esc(cn.wolf)} ${gw.xp.camp.wolf} · ${esc(cn.toad)} ${gw.xp.camp.toad} · 정령 ${gw.xp.camp.buff}, 처치 = 쓰러진 사람 레벨 × ${gw.xp.kill}(도움은 절반), 포탑 둘레 아군 ${gw.xp.turret}, ${esc(mn.dragon)} ${gw.xp.dragon} · ${esc(mn.baron)} ${gw.xp.baron}(편 전원).</li>
      </ul>
      ${table(['골드 원천', { t: '골드', c: 'r' }], [
        tr(['판 시작', R(fmt(ec.startGold))]),
        tr([`저절로(${ms(ec.passiveFromSec)}부터, 초당)`, R(fmt(ec.passivePerSec))]),
        tr([`일꾼 막타(CS): ${esc(mn.melee)} · ${esc(mn.caster)} · ${esc(mn.cannon)} · ${esc(mn.super)}`, R([ec.cs.melee, ec.cs.caster, ec.cs.cannon, ec.cs.super].map(fmt).join(' · '))]),
        tr([`캠프 막타: ${esc(cn.wolf)} · ${esc(cn.toad)} · 정령(${esc(cn.blue)}·${esc(cn.red)})`, R([ec.camp.wolf, ec.camp.toad, ec.camp.buff].map(fmt).join(' · '))]),
        tr(['처치 · 판 첫 처치 덤 · 도움(사람마다)', R([ec.kill, ec.firstBlood, ec.assist].map(fmt).join(' · '))]),
        tr([`현상금 덤(쓰러진 사람이 이어 가던 연속 처치 ${bountyAt.map(([i], k) => `${i}${k === bountyAt.length - 1 ? '+' : ''}`).join(' · ')})`, R(bountyAt.map(([, g]) => fmt(g)).join(' · '))]),
        tr([`포탑 파괴: 둘레 ${gw.xp.shareR}칸 아군 · 편 전원`, R(`${fmt(ec.turret.local)} · ${fmt(ec.turret.global)}`)]),
        tr([`${esc(sn.inhib)} 파괴 · ${esc(mn.dragon)} · ${esc(mn.baron)}(편 전원)`, R([ec.inhib, ec.dragon, ec.baron].map(fmt).join(' · '))]),
      ])}
      <p class="small" style="margin-top:8px">일꾼·포탑에 쓰러져도 조금 전에 그 사람을 때린 적 선수가 있으면 그 선수의 처치(처형)로 셉니다. 상점은 <b>우리 부활실 안이나 쓰러져 있는 동안</b>(쓰러진 자리 어디서든) 열리고, 아이템은 ${gw.itemSlots}칸까지 듭니다. 2단계는 같은 줄 1단계를 들고 있으면 차액만 내고, 되팔면 값의 ${ec.sellPct}%를 돌려받습니다. 직업과 상관없이 누구나 같은 아이템을 삽니다.</p>
      ${table(['아이템', '단계', { t: '값', c: 'r' }, '재료', '효과'], gw.items.map((it) => tr([esc(it.name), `${it.tier}단계`, R(it.from ? `${fmt(it.cost)} <span class="muted">(재료 있으면 ${fmt(it.cost - it.fromCost)})</span>` : fmt(it.cost)), it.from ? esc(it.from) : '<span class="muted">—</span>', esc(it.desc)])))}
      <h3>목표물·정글</h3>
      <ul class="plain small">
        <li>${esc(mn.dragon)}(${ms(gw.dragon.atSec)}~, 잡히면 ${ms(gw.dragon.respawnSec)} 뒤 다시): 쓰러뜨린 순간 최근 ${gw.dragon.windowSec}초 동안 피해를 더 준 편이 잡습니다. 잡은 편 전원 <b>해룡의 가호</b> 1중첩(판 끝까지, 최대 ${gw.dragon.stackMax}중첩): 중첩마다 공격력 +${gw.dragon.stackAtk}% · 최대 HP +${gw.dragon.stackHp}%, ${gw.dragon.stackMax}중첩째에 <b>용의 영혼</b> 공격력 +${gw.dragon.soulAtk}%.</li>
        <li>${esc(mn.baron)}(${ms(gw.baron.atSec)}~, 잡히면 ${ms(gw.baron.respawnSec)} 뒤 다시): 둘레 ${gw.baron.r}칸 모든 선수를 ${gw.baron.cdSec}초마다 최대 HP ${gw.baron.pct}%로 치고, 둥지에서 ${gw.baron.leash}칸 넘게 쫓지 않습니다. 잡은 편의 살아 있는 선수에게 <b>심해의 손길</b> ${gw.baron.buffSec}초: 공격력 +${gw.baron.atk}% · 초당 최대 HP ${gw.baron.regenPct}% 회복 · 둘레 ${gw.baron.r}칸 아군 일꾼 HP·피해 +${pct(gw.baron.minionMul)}. 쓰러지면 사라집니다.</li>
        <li>정글 캠프(${ms(gw.camp.atSec)}~): ${gw.camps.map((c) => `${esc(c.name)}${c.count > 1 ? ` ${c.count}마리` : ''}`).join(' · ')}. 잡히면 다시 나오는 때: 정령 ${ms(gw.camp.respawnSec.buff)} · ${esc(cn.wolf)} ${ms(gw.camp.respawnSec.wolf)} · ${esc(cn.toad)} ${ms(gw.camp.respawnSec.toad)}. 막타 선수가 골드·XP를 받습니다.</li>
        <li><b>${esc(cn.red)}</b>(막타 선수 ${gw.camp.buffSec}초): 공격력 +${gw.camp.red.atk}%, 기본 공격이 맞으면 ${gw.camp.red.slowSec}초 동안 ${gw.camp.red.slowPct}% 감속. <b>${esc(cn.blue)}</b>(${gw.camp.buffSec}초): MP 가득 + 재사용 −${gw.camp.blue.cdr}%. 정령 버프를 가진 채 쓰러지면 남은 시간째 처치한 적 선수에게 넘어갑니다.</li>
      </ul>
      <h3>규칙</h3>
      <ul class="plain small">
        <li>인원: 기본 <b>${gw.starters.base} 대 ${gw.starters.base}</b>. 두 길드가 같은 수(${gw.starters.base}~${gw.starters.max})를 제안하면 그 수로 합니다. 교대 ${gw.subs}명(한 판 ${gw.swapMax}번, 결전에는 못 함), 관전 최대 ${gw.watchMax}명. 모자란 편은 모자란 채로 싸우고, 시작 때 들어온 선수가 ${gw.forfeitBelow}명 미만이면 기권패입니다. 끊긴 선수는 ${gw.rejoinSec}초 기다린 뒤 준비한 교대로 바뀝니다.</li>
        <li>전투: 플레이어끼리 피해 ${pct(gw.combat.damageMul)} · 치유·보호막 ${pct(gw.combat.healMul)}만 들어갑니다(일꾼·포탑의 최대 HP % 피해는 그대로). 기절·잠은 결투장처럼 최대 ${D.duel.stunMaxSec}초이고 걸려 있는 동안 다시 걸어도 늘어나지 않으며, 풀리면 ${gw.combat.stunImmuneSec}초 기절·잠 면역입니다. 기사 도발에 맞으면 ${gw.combat.taunt.sec}초 동안 기사 아닌 대상에게 주는 피해 −${gw.combat.taunt.pct}%. 공격력·최대 HP는 전장 평균 전투력에 맞춰 ×${gw.compress.min}~×${gw.compress.max} 사이로 보정됩니다. 탈것·귀환 주문서는 쓸 수 없습니다.</li>
        <li>물약: 처음 ${gw.combat.potion.start}개, 부활실에서 ${gw.combat.potion.cost}골드에 하나씩 사서 최대 ${gw.combat.potion.max}개(판 전체 — 쓰러져도 채워지지 않음). ${gw.combat.potion.overSec}초에 걸쳐 최대 HP ${gw.combat.potion.pct}% 회복, 맞아도 끊기지 않고 재사용 ${gw.combat.potion.cdSec}초.</li>
        <li>부활: 우리 부활실에서만. 대기 = ${gw.respawn.baseSec}초 + 판 레벨 × ${gw.respawn.perLevelSec}초, ${ms(gw.respawn.lateFromSec)}부터 ×${gw.respawn.lateMul}, 최대 ${gw.respawn.maxSec}초. 부활실 안에서는 초당 최대 HP ${gw.respawn.roomRegenPctPerSec}%가 차고, 적은 들어올 수 없습니다. 힐러는 쓰러진 지 ${gw.revive.windowSec}초 안의 같은 편을 ${gw.revive.castSec}초 동안 붙잡고 있으면 HP ${gw.revive.hpPct}%로 일으킬 수 있습니다.</li>
        <li>귀환(PC <kbd>B</kbd> · 모바일 귀환 단추): ${gw.recall.sec}초 기다린 뒤 부활실로 돌아갑니다. 움직이거나 맞으면 끊깁니다(${esc(abyss.name)}에서는 못 씀).</li>
        <li>항복: ${ms(gw.surrender.fromSec)}부터 편 안에서 투표를 열 수 있습니다. ${gw.surrender.voteSec}초 안에 편 인원의 ${gw.surrender.pct}%(올림) 이상이 찬성하면 그 편이 집니다. 실패하면 ${ms(gw.surrender.retrySec)} 동안 다시 못 엽니다.</li>
        <li>핑: 누구나 ${gw.pings.map(esc).join(' · ')} 핑을 찍습니다(같은 종류 ${gw.ping.cdSec}초에 한 번, 10초에 ${gw.ping.perTenSec}개까지). 표적 표시는 지휘관만. 우리 편 선수·일꾼·포탑 둘레 ${gw.visionR}칸 안의 적만 지도에 보입니다.</li>
        <li>점수판(PC <kbd>Tab</kbd> · 위 처치 수 누르기): 처치/쓰러짐/도움 · CS · 골드 · 판 레벨 · 아이템. 처치 알림: 연속 처치 ${gw.streakTitles.map((s) => `${s.n}${s === lastStreak ? '+' : ''} 「${esc(s.name)}」`).join(' · ')}, ${gw.kill.multiSec}초 안에 이어 잡으면 ${gw.multiNames.map(esc).join(' · ')}, ${gw.shutdownAt}연속 이상을 끊으면 저지, 상대 편을 모두 쓰러뜨리면 에이스.</li>
        <li>승패: <b>${esc(sn.nexus)}를 깨면 바로 승리</b>. ${gw.match.totalSec / 60}분이 되면 깬 구조물 수 → ${esc(sn.nexus)} HP % → 처치 수 순으로 앞선 편이 이기고, 그래도 같으면 무승부. 결과 창의 진척 점수(${gw.sources.map((s) => `${esc(s.name)} ${gw.score[s.id]}`).join(' · ')} · ${esc(sn.nexusTurret)} ${gw.score.nexusTurret})는 보기용입니다. 길드전 점수는 처음 ${gw.elo.start}점(Elo, K=${gw.elo.k}).</li>
      </ul>
    </section>`;
  const fwar = D.factionWar;
  const fwCard = `
    <section class="card" id="faction-war">
      <h2 style="margin-top:0">${esc(fwar.name)} ${fwar.enabled === false ? '<span class="chip">잠시 닫힘</span>' : ''} <span class="chip">매일 ${hm(fwar.startMin)}</span> <span class="chip">인원 제한 없음</span> <span class="chip">이긴 팀 젬 ${fwar.winGems}개</span></h2>
      <p>기본으로 매일 ${hm(fwar.startMin)}에 열리는 서버 전체 PvP입니다(운영 사정에 따라 시각·보상이 바뀔 수 있고, 지금 값은 게임 안 「${esc(fwar.name)}」 카드에 나옵니다). 화면 왼쪽 아래 「${esc(fwar.name)}」를 눌러 <b>누구나</b> 신청합니다(레벨 제한 없음, 한 계정에 한 캐릭터). 신청한 사람을 전투력으로 반씩 나눠 <b>${esc(fwar.teamName.a)}</b>과 <b>${esc(fwar.teamName.b)}</b>으로 싸우고, 이긴 팀은 판에 들어온 사람 <b>모두</b> 젬 ${fwar.winGems}개를 받습니다(접속이 끊겼으면 우편).</p>
      ${table(['시각', '하는 일'], [
        tr([`~ ${hm(fwar.startMin + fwar.closeOff)}`, '신청 · 취소']),
        tr([hm(fwar.startMin + fwar.closeOff), '신청 마감']),
        tr([hm(fwar.startMin + fwar.splitOff), `편 나누기 · 발표 — 전투력 높은 순으로 한 명씩 전투력 합이 작은 편에 넣고, 한 편은 절반(올림)까지만이라 인원 차는 많아야 1명입니다. 신청이 ${fwar.minPlayers}명이 안 되면 열리지 않습니다`]),
        tr([hm(fwar.startMin), '시작 — 필드에서 살아 있는 신청자를 전장으로 옮깁니다. 늦게 접속하거나 레이드·던전에서 나온 신청자도 판 중에 들어옵니다']),
      ])}
      <ul class="plain small">
        <li>판 규칙(${esc(rift.name)} · 라인 · 판 레벨·골드·상점 · ${esc(mn.dragon)} · ${esc(mn.baron)} · 전투 보정 · 부활)은 아래 <a href="#/world#guild-war">길드전</a>과 같습니다. 정원은 큰 편 인원이고, 큰 편이 ${fwar.abyssMaxPerSide}명 이하면 <b>${esc(abyss.name)}</b>(${abyss.lanes.length}라인)에서 엽니다.</li>
        <li>${fwar.loseGems > 0 ? `진 팀도 판에 들어온 사람마다 젬 ${fwar.loseGems}개를 받습니다.` : '보상은 이긴 팀만 받습니다.'} 무승부 · 무효 · 한 편이 아무도 들어오지 못해 시작하지 못한 판은 보상이 없고, 길드전 점수도 바뀌지 않습니다.</li>
        <li>${esc(fwar.teamName.b)}은 전장에서 주황색으로 보입니다.</li>
      </ul>
    </section>`;
  const gr = D.guildRank;
  const sc = gr.score;
  const gsh = D.guildShop;
  const lv = (r) => `${r.base} + 레벨 × ${r.perLevel}`;
  const guildRankCard = `
    <section class="card" id="guild-rank">
      <h2 style="margin-top:0">길드 점수·랭킹 일일 보상 <span class="chip">매일 0시(한국 시간)</span> <span class="chip">우편 + 길드 금고</span></h2>
      <p>길드원이 아래 활동을 하면 <b>오늘 길드 점수</b>가 쌓입니다. 메뉴(ESC) › 랭킹 › 길드 랭킹은 <b>오늘 길드 점수 → 길드원 레벨 합 → 인원 → 이름</b> 순입니다. 매일 0시에 그날 점수 순위로 아래 보상을 <b>길드원 모두</b>에게 우편으로, ${esc(gr.coinName)}는 <b>길드 금고</b>로 보낸 뒤 점수는 0부터 다시 셉니다. 점수가 0인 길드는 받지 않습니다. 강화서는 우편을 받은 캐릭터에 귀속되고, 유물 소환권은 계정 창고에 넣을 수 있습니다.</p>
      ${table(['순위', { t: '베리', c: 'r' }, '아이템(우편)', { t: esc(gr.coinName), c: 'r' }], gr.rewards.map((r) => tr([`<b>${r.from === r.to ? `${r.from}위` : `${r.from}~${r.to}위`}</b>`, R(fmt(r.gold)), r.items.map((i) => `${itemLink(i.itemId)} ×${i.qty}`).join(' '), R(fmt(r.coins))])))}
      <h3>길드 점수 얻는 법 <span class="chip">레벨은 소수점 버림</span></h3>
      ${table(['활동', '점수'], [
        ['일반 몬스터 처치', `${lv(sc.hunt)} (몬스터 레벨)`],
        ['정예 몬스터 처치', `${lv(sc.elite)} (몬스터 레벨)`],
        ['섬 보스 처치', `${lv(sc.islandBoss)} (몬스터 레벨)`],
        ['필드 보스(보상을 받은 사람마다)', fmt(sc.fieldBoss)],
        ['일일 던전 완주', `${lv(sc.dungeon)} (내 레벨)`],
        ['무한의 던전 보스 웨이브', fmt(sc.infiniteBoss)],
        ['파티 레이드 클리어', `${lv(sc.raid)} (레이드 입장 레벨)`],
        ['길드 레이드 클리어', fmt(sc.guildRaid)],
        ['생활 행동 1회(채굴 · 낚시 성공 · 작물 거두기 한 칸)', `${lv(sc.life)} (그 생활 레벨)`],
      ].map(([a, b]) => tr([a, b])))}
      <ul class="plain small" style="margin-top:12px">
        <li>한 계정이 하루(한국 시간)에 쌓는 점수는 캐릭터를 바꿔도 합쳐서 <b>${fmt(sc.dailyCap)}점</b>까지, 그중 사냥(일반·정예·섬 보스) 몫은 <b>${fmt(sc.huntDailyCap)}점</b>, 생활(채굴·낚시·농사) 몫은 <b>${fmt(sc.lifeDailyCap)}점</b>까지입니다.</li>
        <li>내 레벨보다 ${sc.greyGap}레벨 넘게 낮은 몬스터, 봇 파티원이 대신 잡은 처치, 훈련장·결투장은 점수가 없습니다.</li>
        <li>점수 <b>${sc.scorePerCoin}점마다 ${esc(gr.coinName)} 1개</b>가 길드 금고에 들어옵니다. 주화는 0시에 초기화되지 않습니다(길드가 해체되면 사라집니다).</li>
        <li>길드는 <b>계정 단위</b>입니다. 계정의 모든 캐릭터가 같은 길드 소속이고(나중에 만든 캐릭터도), 길드장·부길드장 직책도 계정에 붙습니다. 길드원 목록과 정원은 계정마다 한 명입니다.</li>
        <li>길드를 탈퇴하거나 추방되면 그 계정의 모든 캐릭터가 함께 나가고, <b>${gr.rejoinHours}시간</b> 동안 어느 길드에도 들어갈 수 없습니다(새 길드를 만드는 것은 됩니다).</li>
        <li>보상 우편은 길드원 계정마다 한 통입니다. 접속하지 않은 길드원도 받습니다.</li>
        <li>서버가 0시에 꺼져 있었다면 다시 켜진 뒤 바로 지급합니다(하루 한 번).</li>
        <li>개인 랭킹은 전체와 직업별 탭, 전투력 랭킹, PvP 랭킹으로 볼 수 있습니다.</li>
        <li>머리 위 랭킹 배지: 레벨 랭킹(전체·직업별), 전투력 랭킹, PvP 랭킹(스펙 적용 1 대 1) 중 하나라도 <b>${gr.badgeTop}위</b> 안이면 이름 위에 「아이콘 N위」가 뜹니다(레벨 전체 왕관, 직업별 방패, 전투력 번개, PvP 엇갈린 칼). 여러 랭킹에 들면 가장 높은 순위 하나만, 순위가 같으면 레벨 › 전투력 › PvP 순(레벨은 전체가 직업별보다 먼저)으로 보입니다. ${gr.rankRefreshSec / 60}분마다 갱신됩니다.</li>
      </ul>
    </section>
    <section class="card" id="guild-shop">
      <h2 style="margin-top:0">길드 상점 <span class="chip">${esc(gr.coinName)}</span> <span class="chip">길드장·부길드장만 구매</span></h2>
      <p>메뉴(ESC) › 길드 › <b>상점</b> 탭. 길드 금고의 ${esc(gr.coinName)}로 길드 전체에 적용되는 강화와 축복을 삽니다. 길드원은 누구나 볼 수 있습니다.</p>
      <h3>영구 강화 <span class="chip">단계마다 값이 오릅니다</span></h3>
      ${table(['강화', '효과', { t: '단계', c: 'r' }, `단계별 값(${esc(gr.coinName)})`], gsh.upgrades.map((u) => tr([`<b>${esc(u.name)}</b>`, esc(u.effect), R(u.costs.length), u.costs.map(fmt).join(' → ')])))}
      <p class="small">길드 정원은 기본 ${gr.maxMembers}명에서 정원 확장 한 단계마다 늘어납니다.</p>
      <h3>길드 축복 <span class="chip">${gsh.buffHours}시간</span> <span class="chip">최대 ${gsh.buffMaxHours}시간까지 쌓임</span></h3>
      ${table(['축복', { t: '효과', c: 'r' }, { t: '값', c: 'r' }], gsh.buffs.map((b) => tr([`<b>${esc(b.name)}</b>`, R(`+${b.pct}%`), R(fmt(b.cost))])))}
      <ul class="plain small" style="margin-top:12px">
        <li>경험치 축복은 다른 경험치 배율(이벤트·사료)에 더해지고, 베리 축복은 처치 베리에, 전리품 축복은 아이템이 떨어질 확률에 곱해집니다.</li>
        <li>이미 켜진 축복을 또 사면 남은 시간에 ${gsh.buffHours}시간이 더해집니다(남은 시간이 ${gsh.buffMaxHours}시간을 넘으면 살 수 없습니다). 접속하지 않아도 시간은 흐릅니다.</li>
      </ul>
    </section>`;
  const gs = D.guildStorage;
  const guildStorageCard = `
    <section class="card" id="guild-storage">
      <h2 style="margin-top:0">길드 창고 <span class="chip">길드 공용</span> <span class="chip">공개 · 잠금 두 곳</span> <span class="chip">각 기본 ${gs.base}칸 · 최대 ${gs.base + gs.maxLevel * gs.perLevel}칸</span></h2>
      <p>메뉴(ESC) › 길드 › <b>창고</b> 탭에서 어디서나 엽니다. 길드원 모두가 함께 쓰는 아이템 창고로, <b>공개 창고</b>와 <b>잠금 창고</b> 두 곳이 있습니다. 두 곳 모두 기본 ${gs.base}칸이고, 길드 상점의 <b>창고 확장</b>을 한 단계 살 때마다 함께 +${gs.perLevel}칸(최대 ${gs.maxLevel}단계) 늘어납니다.</p>
      <ul class="plain small">
        <li><b>넣기</b>: 두 창고 모두 길드원 누구나. 귀속·잠근 아이템, 거래에 올린 아이템, 제련 결과를 고르지 않은 장비는 넣을 수 없습니다(개인 거래와 같은 규칙). 겹치는 아이템은 수량을 정해 일부만 넣을 수 있습니다.</li>
        <li><b>공개 창고 꺼내기</b>: 언제나 열려 있어 모든 길드원이 횟수 제한 없이 꺼냅니다.</li>
        <li><b>잠금 창고 꺼내기</b>: 길드장·부길드장이 잠그고 엽니다. 잠겨 있으면 길드장·부길드장만, 열려 있으면 일반 길드원도 하루(한국 시간) ${gs.memberTakeDay}번까지 꺼냅니다. 길드장·부길드장은 언제나 꺼냅니다.</li>
        <li>최근 ${gs.logMax}건의 입출고 기록(어느 창고 · 누가 · 무엇을 · 몇 개 · 언제)을 창고 탭에서 볼 수 있습니다.</li>
        <li>길드가 해체되면 두 창고에 남은 아이템은 마지막 길드원에게 우편으로 돌아갑니다(우편 한 통에 ${gs.returnPerMail}칸씩).</li>
      </ul>
    </section>`;
  const tv = D.tavern;
  const tvTier = (id) => tv.tiers.find((t) => t.id === id);
  const tvChip = (id) => `<span class="chip" style="color:${tvTier(id).color}">${esc(tvTier(id).name)}</span>`;
  const tvItemText = (list) => list.map((i) => `${esc(M.items.get(i.itemId)?.name ?? i.itemId)} ×${i.qty}`).join(' · ');
  const tvLevelItem = (i) => (tv.levelItems ?? []).includes(i.itemId);
  const tvReward = (r) => {
    const lv = r.items.filter(tvLevelItem);
    return `${r.exp ? `경험치 ${fmt(r.exp)}<div class="muted small">` : '<div>'}${fmt(r.gold)} 베리</div>${lv.length ? `<div class="muted small">${tvItemText(lv)}</div>` : ''}`;
  };
  const tvItems = (t) => tvItemText(t.items.filter((i) => !tvLevelItem(i)));
  const tvHigh = tv.levelItems ? ' 강화서·유물 소환권은 난이도와 수락 레벨에 따라 아래 표처럼 늘어납니다.' : '';
  const tavernCard = `
    <section class="card" id="tavern">
      <h2 style="margin-top:0">선술집 의뢰 <span class="chip">메뉴에서 열기</span> <span class="chip">${tv.rotateHours}시간마다 교체</span></h2>
      <p>메뉴의 「선술집 의뢰」에서 어디서나 의뢰를 받을 수 있습니다. 노을마을 선술집 <b>${esc(tv.hall)}</b>에 들렀다면 <b>${esc(tv.broker)}</b>에게 말을 걸어도 같은 게시판이 열립니다. 의뢰는 한국 시간 0시부터 <b>${tv.rotateHours}시간마다</b>(0·4·8·12·16·20시) 새로 들어옵니다. 보상은 모두 <b>받는 캐릭터의 레벨</b> 기준입니다. 경험치는 난이도와 상관없이 캐릭터마다 <b>하루(한국 시간) 첫 ${tv.xpSlots.length}건</b>에만 그 레벨 하루 의뢰 경험치의 ${tv.xpSlots.map((x) => pct(x)).join('·')}를 차례로 주고, 그 뒤 완료는 경험치가 없습니다(경험치 이벤트·사료 배율 없음, 만렙은 경험치 없음).</p>
      <h3>개인 의뢰 <span class="chip">캐릭터마다 ${tv.personalCount}개</span> <span class="chip">동시에 ${tv.maxActive}개까지</span></h3>
      <ul class="plain small">
        <li>캐릭터마다 다른 의뢰 ${tv.personalCount}개가 게시판에 붙습니다. 목표는 <b>내 레벨에 맞는 사냥터</b>의 몬스터·정예·섬 보스 처치이고, 지옥 의뢰는 레이드 클리어를 요구하기도 합니다.</li>
        <li>한 의뢰는 교체 시간마다 한 번만 받을 수 있습니다. 받은 의뢰는 교체 뒤에도 남아 있어 천천히 깨도 되고, 포기하면 그 칸은 이번 시간대에 다시 받을 수 없습니다.</li>
        <li>목표를 채우면 메뉴의 「선술집 의뢰」에서 「완료」를 눌러 보상을 받을 수 있습니다. 선술집으로 돌아갈 필요는 없습니다.</li>
      </ul>
      ${table(['난이도', { t: '등장 비율', c: 'r' }, { t: esc(D.gems.name), c: 'r' }, { t: '루비', c: 'r' }, '아이템'], tv.tiers.map((t) => tr([tvChip(t.id), R(pct(t.share)), R(t.gems), R(t.ruby), tvItems(t)])))}
      <p class="muted small" style="margin-top:8px">루비는 난이도별 고정이고 <a href="#/drops#ruby">하루 무료 루비 상한</a>(계정 합산 ${D.ruby.dailyCap}개) 안에서 들어옵니다. 상한을 채운 뒤에는 루비 없이 나머지 보상만 받습니다.</p>
      <p class="muted small" style="margin-top:8px">아래 표의 경험치는 그날 첫 완료 기준입니다. 물약은 내 레벨 사냥터 등급의 회복·마나 물약으로 나옵니다(위 표는 ${fmtLevel(1)} 기준 이름).${tvHigh}</p>
      <h3>레벨별 보상 예시 (경험치 · 베리 · 강화서 · 유물 소환권)</h3>
      ${table(['레벨 (사냥터)', { t: '하루 의뢰 경험치', c: 'r' }, ...tv.tiers.map((t) => ({ t: tvChip(t.id), c: 'r' }))], tv.levels.map((l) => tr([`<b>${fmtLevel(l.level)}</b><div class="muted small">${esc(l.island)}</div>`, R(l.dailyExp ? fmt(l.dailyExp) : '—'), ...l.rewards.map((r) => R(tvReward(r)))])))}
    </section>`;
  const cq = D.catQuests;
  const catQuests = cq.ids.map((id) => M.quests.get(id)).filter(Boolean);
  const catCard = `
    <section class="card" id="cat-quests">
      <h2 style="margin-top:0">고양이 의뢰 <span class="chip">${esc(cq.hall)} · ${esc(cq.npc)}</span> <span class="chip">${fmtLevel(catQuests[0]?.minLevel ?? 1)}부터</span> <span class="chip">곁가지 ${catQuests.length}개 · 한 번씩</span></h2>
      <p>${esc(cq.hall)} 술대 위에 앉은 <b>${esc(cq.npc)}</b>가 주는 곁가지 퀘스트입니다. 앞 의뢰를 끝내야 다음 의뢰를 받고, 하나씩 한 번만 할 수 있습니다.</p>
      ${questTable(catQuests)}
    </section>`;
  const ql = D.questLines;
  const qs = (ids) => ids.map((id) => M.quests.get(id)).filter(Boolean);
  const bRaid = qs(ql.bountyRaid);
  const bHunt = qs(ql.bountyHunt);
  const bAll = [...bRaid, ...bHunt];
  const call = M.quests.get(ql.raidCall);
  const callBoss = call?.objectives.find((o) => o.k === 'killBoss')?.mobId;
  const callRaid = D.raids.find((r) => r.bossId === callBoss);
  const questLineCard = `
    <section class="card" id="quest-lines">
      <h2 style="margin-top:0">레이드로 이끄는 곁가지 퀘스트</h2>
      ${call ? `<h3>${esc(call.name)} <span class="chip">${esc(islandName(call.island))} · ${esc(call.npc)}</span> <span class="chip">${fmtLevel(call.minLevel)}부터</span></h3>
      <p class="small">첫 레이드에 들 만한 때 받는 곁가지 퀘스트입니다. ${esc(D.village.name)}으로 돌아가 ${callRaid ? `레이드 <a href="#/world#raid-${esc(callRaid.id)}">${esc(callRaid.name)}</a>의 보스 ` : ''}${mobLink(callBoss)}를 쓰러뜨리면 완료됩니다.</p>
      ${questTable([call])}` : ''}
      ${bAll.length ? `<h3 style="margin-top:14px">성역 토벌 의뢰 <span class="chip">${esc(islandName(bAll[0].island))} · ${esc(bAll[0].npc)}</span> <span class="chip">${levelRange(Math.min(...bAll.map((q) => q.minLevel)), Math.max(...bAll.map((q) => q.minLevel)), "Lv", "~")}</span></h3>
      <p class="small">레이드 줄기 ${bRaid.length}개(레이드 보스 토벌 · 파티로)와 사냥 줄기 ${bHunt.length}개(혼자도 됨)가 따로 이어집니다. 앞 의뢰를 끝내야 다음 의뢰를 받습니다.</p>
      <details><summary>레이드 줄기 ${bRaid.length}개</summary>${questTable(bRaid)}</details>
      <details style="margin-top:8px"><summary>사냥 줄기 ${bHunt.length}개</summary>${questTable(bHunt)}</details>` : ''}
    </section>`;
  const lf = D.life;
  const lfRecipe = (r) => `${r.inputs.map((i) => `${itemLink(i.itemId)} ×${i.qty}`).join(' + ')}${r.gold ? ` + ${fmt(r.gold)} 베리` : ''} → ${itemLink(r.output.itemId)} ×${r.output.qty}`;
  const lfTools = (kind) => lf.tools.filter((t) => t.kind === kind).map((t) => tr([`<b>${itemLink(t.id)}</b>`, R(t.tier), ...(kind === 'fish' ? [R(t.luck > 0 ? `+${t.luck}` : '—')] : []), R(t.timePct > 0 ? `−${t.timePct}%` : '—'), t.req.length > 0 ? t.req.map((r) => `${itemLink(r.itemId)} ${fmt(r.n)}`).join(' + ') : '—', R(won(t.price))]));
  const lfMerchant = (kind) => ['common', 'rare', 'epic'].map((g) => `${itemLink(lf.kinds.find((k) => k.id === kind).items[g])} ${won(lf.merchantPrice[g])}`).join(' · ');
  const GRADE_KO = { common: '일반', rare: '희귀', epic: '영웅' };
  const lfFish = () => lf.fish.map((f) => tr([`<b>${itemLink(f.id)}</b>`, `<span class="rar-${f.grade}">${GRADE_KO[f.grade]}</span>`, ...f.pct.map((p) => R(p > 0 ? `${Math.round(p * 100) / 100}%` : '—')), R(won(f.price))]));
  const lfNodes = (kind) => lf.nodes.filter((n) => n.kind === kind).map((n) => tr([`<b>${esc(n.name)}</b>`, R(`Lv${n.lv}`), R(`${100 - n.rare - n.epic}%`), R(`${n.rare}%`), R(`${n.epic}%`), R(n.exp)]));
  const won = (v) => `${fmt(v)} 베리`;
  // 언덕(hills)·집(homes)이 켜진 빌드: 광산·나무는 나루 건너 언덕, 농사는 숲 동네 내 집 마당(옛 농장 부지·업그레이드 없음)
  const lfVillage = esc(lf.islands.village), lfMine = esc(lf.islands.mine), lfFarm = esc(lf.islands.farm), lfCove = esc(lf.islands.cove);
  const yardStage = D.homes?.stages.find((s) => s.plotCells > 0)?.stage;
  const lfWhere = D.hills || D.homes
    ? `${D.hills ? `광산·나무 베기는 <b>${lfVillage}</b> 나루의 「${esc(D.hills.from.door)}」로 건너가는 <a href="#/hills"><b>${lfMine}</b></a>` : `광산은 <b>${lfVillage}</b> 동쪽 광장 이정표에서 북쪽 갱도로 가는 <b>${lfMine}</b>`}, ${D.homes ? `농사는 ${lfVillage} 동쪽 문 「${esc(D.homes.from.door)}」 너머 <a href="#/homes#yard"><b>${lfFarm}</b>의 내 집 마당</a>` : `농사는 ${lfVillage} 동쪽 문 너머 <b>${lfFarm}</b>`}, 낚시는 마을 남쪽 <b>${lfCove}</b>(물가·잔교·바위 여울)과 강가에서 합니다.`
    : `<b>${lfVillage}</b> 동쪽 광장 이정표에서 북쪽 갱도 → <b>${lfMine}</b>, 동쪽 문 → <b>${lfFarm}</b>으로 가고, 낚시는 마을 남쪽 <b>${lfCove}</b>(물가·잔교·바위 여울)과 강가에서 합니다.`;
  const lifeCard = `
    <section class="card" id="life">
      <h2 style="margin-top:0">생활 — 농사·광산·낚시${D.hills ? '' : ` <span class="chip">${esc(lf.islands.village)} 동쪽 거리</span>`} <span class="chip">${fmtLevel(lf.unlockLevel)}부터</span> <span class="chip">콘텐츠마다 생활 Lv${lf.maxLevel}까지</span></h2>
      <p>${lfWhere} 모두 <b>직접 가서 하는</b> 콘텐츠입니다 — 떠나 있거나 접속하지 않으면 아무것도 쌓이지 않습니다. 행동 1회마다 자원·작물이 정한 생활 경험치가 들어오고(유물 경험치 보너스만 곱함), 생활 Lv1→${lf.maxLevel}에는 광산 ${fmt(lf.totalExp.mine)} · 낚시 ${fmt(lf.totalExp.fish)} · 농사 ${fmt(lf.totalExp.farm)}이 듭니다. <a href="#/drops#cash-shop">모험가 월정액</a> 중에는 생활 경험치 +${pct(D.cashShop.supporter.lifeExpBonus)}(다른 보너스와 더함)와 생활 가방 ${D.cashShop.supporter.lifeBagSlots}칸이 붙습니다.</p>
      ${D.hills ? `<p class="small">나무 베기·돌무더기·언덕 광맥 표는 <a href="#/hills">${esc(D.hills.name)}</a>에 있습니다.</p>` : ''}
      <div class="grid g2">
        <div class="card"><h3>광산 <span class="chip">곡괭이 ${lf.mineSec}초</span></h3>
          <p class="small">가방에 <b>곡괭이</b>가 있어야 캘 수 있습니다(가장 높은 단계가 저절로 쓰임). 광맥 곁에서 F. ${lf.mineSec}초 채널(숙련으로 짧아짐) 동안 자리를 지키면 광석이 들어오고 광맥은 사라졌다가 <b>${lf.mineRespawnSec}초</b> 뒤 같은 자리에 다시 생깁니다. 여럿이 같은 광맥을 캐면 먼저 끝낸 사람 것입니다.</p>
          ${table(['광맥', { t: '필요', c: 'r' }, { t: '일반', c: 'r' }, { t: '희귀', c: 'r' }, { t: '영웅', c: 'r' }, { t: 'EXP', c: 'r' }], lfNodes('mine'))}
          <p class="small"><b>광부 반장</b>이 광석을 사 줍니다: ${lfMerchant('mine')}. 곡괭이 다섯 단계도 팝니다(2단계부터는 광석과 베리로 만들 수도 있습니다). 곡괭이 옵션은 <b>채굴 시간 단축</b>(숙련과 곱해집니다) 하나입니다. 2단계부터는 그 등급 광석을 <b>누적으로</b> 캐 모아야 사거나 만들 수 있습니다(진행은 상인 창에 보입니다). 곡괭이는 한 번 사면 끝입니다 — <b>상점에 팔 수 없고</b> 거래도 안 됩니다(버리기·계정 창고는 됩니다).</p>
          ${table(['곡괭이', { t: '단계', c: 'r' }, { t: '채굴 시간', c: 'r' }, '살 조건(누적)', { t: '값', c: 'r' }], lfTools('mine'))}
        </div>
        <div class="card"><h3>낚시 <span class="chip">입질 ${lf.fishWaitSec[0]}~${lf.fishWaitSec[1]}초</span></h3>
          <p class="small">가방에 <b>낚싯대</b>가 있어야 합니다(가장 높은 단계가 저절로 쓰임). 물가 낚시 자리에서 F로 던지면 ${lf.fishWaitSec[0]}~${lf.fishWaitSec[1]}초(숙련으로 짧아짐) 뒤 <b>「!」</b>가 뜹니다(기다리는 동안 대기 범위가 보입니다). 그다음 <b>낚아채기</b>: 화면에 ${lf.fishSeq.keys.join('·')} 키 <b>${lf.fishSeq.len}개</b>가 키보드 모양으로 뜨면 왼쪽부터 순서대로 누릅니다(모바일은 화면 키를 누름). 순서는 매번 바뀌고, ${lf.fishSeq.ms / 1000}초 안에 다 누르면 물고기, 틀린 키를 누르거나 시간이 지나면 빈손입니다. 낚시 자리는 없어지지 않고, 물가·잔교 끝·바위 여울 어느 자리든 똑같습니다.</p>
          ${table(['낚시 자리', { t: '필요', c: 'r' }, { t: '일반', c: 'r' }, { t: '희귀', c: 'r' }, { t: '영웅', c: 'r' }, { t: 'EXP', c: 'r' }], lfNodes('fish'))}
          <p class="small">낚시에 성공할 때마다 ${pct(D.ruby.fish.chance)} 확률로 <b>루비 ${D.ruby.fish.qty[0]}~${D.ruby.fish.qty[1]}개</b>가 계정에 들어옵니다(<a href="#/drops#ruby">하루 무료 루비 상한</a> 계정 합산 ${D.ruby.dailyCap}개 안에서).</p>
          <p class="small"><b>어물전 주인</b>이 물고기를 종류마다 다른 값에 사 줍니다. 등급을 굴린 뒤 그 등급 안에서 <b>낚시 레벨</b>로 열린 종류가 가중 추첨됩니다(표는 낡은 낚싯대·행운 0 기준, 1회 확률). 낚싯대도 팝니다 — 높은 단계일수록 <b>행운</b>이 커 좋은 물고기가 잘 물고, <b>입질 대기</b>도 짧아집니다. 2단계부터는 그 종류 물고기를 <b>누적으로</b> 낚아야 살 수 있습니다(거대 물고기도 그 종류로 셉니다). 낚싯대도 한 번 사면 끝입니다 — <b>상점에 팔 수 없고</b> 거래도 안 됩니다(버리기·계정 창고는 됩니다).</p>
          ${table(['물고기', '등급', ...lf.fishBands.map((n) => ({ t: n, c: 'r' })), { t: '매입가', c: 'r' }], lfFish())}
          ${table(['낚싯대', { t: '단계', c: 'r' }, { t: '행운', c: 'r' }, { t: '입질 대기', c: 'r' }, '살 조건(누적)', { t: '값', c: 'r' }], lfTools('fish'))}
        </div>
      </div>
      ${D.homes ? `<h3>농사 <span class="chip">내 집 마당 · 집 ${fmt(yardStage)}단계부터</span> <span class="chip">한 칸 씨앗 ${fmt(D.homes.farmBundle)}개</span> <span class="chip">풍작 ${lf.farm.bumperBase}% = 2배</span></h3>
      <p class="small">${lfFarm} 광장의 농장 관리인에게 씨앗을 삽니다. 집을 ${fmt(yardStage)}단계까지 올리면 마당에 밭을 놓고, 빈 밭 칸에 F로 심고 다 자라면(칸이 황금빛) F로 거둡니다. 한 칸에 씨앗 ${fmt(D.homes.farmBundle)}개를 함께 심고 그만큼 거둡니다. 밭 칸 수는 <a href="#/homes#yard">집 단계</a>를 따릅니다. 자라는 동안은 다른 일을 보셔도 됩니다(심은 시각 기준).</p>` : `<h3>농사 <span class="chip">내 농장 · 부지 ${won(lf.farm.lotPrice)}</span> <span class="chip">풍작 ${lf.farm.bumperBase}% = 2배</span></h3>
      <p class="small">${esc(lf.islands.farm)} 관리인에게 <b>부지</b>를 사면 동쪽 울타리 문 너머 <b>${esc(lf.islands.lot)}</b>(캐릭터마다 하나)이 생깁니다. 관리인에게 산 씨앗을 생활 창에서 손에 들고 빈 밭 칸에 F로 심고, 다 자라면(칸이 황금빛) F로 거둡니다. 자라는 동안은 다른 일을 보셔도 됩니다(심은 시각 기준).</p>`}
      ${table(['작물', '씨앗', { t: '농사 Lv', c: 'r' }, { t: '씨앗 값', c: 'r' }, { t: '자라는 시간', c: 'r' }, '수확물', { t: 'EXP', c: 'r' }], lf.crops.map((c) => tr([`<b>${esc(c.name)}</b>`, itemLink(c.seed), R(c.lv), R(won(c.seedPrice)), R(`${c.growMin}분`), itemLink(c.item), R(c.exp)])))}
      <ul class="plain small">
        ${D.homes ? `<li><b>${itemLink(D.tractor.id)}</b>(농장 관리인 ${won(D.tractor.price)}, 집 ${fmt(yardStage)}단계부터): 가방에 있으면 내 땅에 세워 두고 F로 탑니다. 타면 이동 속도 ×${D.tractor.speedMul}, 지나가는 길의 내 마당 다 자란 작물을 바로 거둡니다(거두기 한 번과 보상이 같음). ${tractorVillages().map(esc).join('·')}에서 몰 수 있고, 다른 한 사람이 뒷자리에 함께 탑니다. 운전석에서 경적을 울릴 수 있습니다.</li>` : `<li><b>밭 넓히기</b>: ${lf.farm.sizes.map((s, i) => `${s}×${s}${i < lf.farm.sizePrices.length ? ` → ${won(lf.farm.sizePrices[i])}` : ''}`).join(' · ')}</li>
        <li><b>토양 개량</b>(단계당 성장 +${lf.farm.soilPct}%): ${lf.farm.soilPrices.map(won).join(' · ')}</li>
        <li><b>허수아비</b>(단계당 수확량 +${lf.farm.scarePct}%): ${lf.farm.scarePrices.map(won).join(' · ')}</li>
        <li><b>${itemLink(D.tractor.id)}</b>(농장 관리인 ${won(D.tractor.price)}): 가방에 있으면 내 농장 밭 옆에 세워 두고 F로 탑니다. 타면 이동 속도 ×${D.tractor.speedMul}, 지나가는 길의 다 자란 작물을 바로 거둡니다(거두기 한 번과 보상이 같음). ${D.tractor.villages.map(esc).join('·')}으로 몰고 나가 돌아다닐 수 있고, 마을에서는 다른 한 사람이 뒷자리에 함께 탑니다(내 농장 안은 혼자). 운전석에서 경적을 울릴 수 있습니다.</li>`}
      </ul>
      <h3>포인트 <span class="chip">생활 레벨 − 1 · 만렙 ${lf.pointsAtMax}점</span> <span class="chip">스탯마다 ${lf.statMax}까지</span></h3>
      <ul class="plain small">
        <li><b>${esc(lf.stats[0].name)}</b>: 포인트당 행동 1회의 아이템 +${lf.yieldPct}% (소수는 다음 번으로 이월)</li>
        <li><b>${esc(lf.stats[1].name)}</b>: 포인트당 채굴·입질 대기·작물 성장 시간 −${lf.speedPct}%</li>
        <li><b>${esc(lf.stats[2].name)}</b>: 포인트당 희귀 +${lf.luckRarePp}%p · 영웅 +${lf.luckEpicPp}%p(광산·낚시) · 풍작 +${lf.luckBumperPp}%p(농사)</li>
        <li><b>초기화</b>: 생활 창(Z)에서 농사·광산·낚시마다 따로, 나눈 포인트를 모두 되돌립니다(${esc(D.gems.name)} ${lf.respecGems}개).</li>
        <li>행동 1회마다 <b>${itemLink(lf.rare.itemId)}</b>이 ${pct(lf.rare.chance)} × (생활 Lv ÷ ${lf.maxLevel}) 확률로 나옵니다.</li>
      </ul>
      <h3>조합법 <span class="chip">${esc(lf.islands.farm)} 요리사 · ${esc(lf.islands.mine)} 광부 반장</span> <span class="chip">한 번에 ${lf.craftMax}묶음까지</span></h3>
      <p class="small">요리사에게서는 물고기·작물로 음식(최종 공격력·최대 HP·경험치·베리를 한동안 올려 주는 버프, 같은 종류는 효과가 큰 쪽만)을, 광부 반장에게서는 광석과 베리로 다음 단계 곡괭이를 만듭니다.</p>
      ${table(['요리', '재료 → 결과', '효과'], lf.recipes.filter((r) => r.role === 'cook').map((r) => { const f = (D.items.find((it) => it.id === r.output.itemId) || {}).food || {}; return tr([`<b>${esc(r.name)}</b>`, lfRecipe(r), `${[f.atk ? `최종 공격력 +${f.atk}%` : '', f.hp ? `최대 HP +${f.hp}%` : '', f.exp ? `경험치 +${f.exp}%(생활 제외)` : '', f.gold ? `베리 +${f.gold}%` : ''].filter(Boolean).join(' · ')} · ${f.min}분`]); }))}
      ${table(['곡괭이 제작', '재료 → 결과'], lf.recipes.filter((r) => r.role === 'smelter').map((r) => tr([`<b>${esc(r.name)}</b>`, lfRecipe(r)])))}
    </section>`;
  const pr = D.prologue;
  const prologueCard = `
    <section class="card" id="prologue">
      <h2 style="margin-top:0">서막 — 황혼에 오른 자 <span class="chip accent">새 캐릭터 첫 입장</span> <span class="chip">${esc(pr.island)}</span> <span class="chip">건너뛸 수 있음</span></h2>
      <p>새로 만든 캐릭터는 노을마을이 아니라 <b>${esc(pr.island)}</b>에서 시작합니다. 기억을 잃기 전의 자신 — <b>${fmtLevel(pr.level)} · 3차 전직 · ${esc(pr.gear.setName)} 세트 에픽 +${pr.gear.enh}</b> — 으로 홀로 ${esc(pr.boss.name)}와 싸우고, 반드시 집니다. 패배 뒤에는 본래의 몸(${fmtLevel(1)})으로 노을마을 부두에서 깨어나고, 깨어나는 컷신이 끝나면 하린의 배로 곧장 태초마을에 닿아 첫 사냥 퀘스트 「해안의 무덤 거미」를 받은 채 모험이 시작됩니다.</p>
      <ul class="plain small">
        <li>빌린 3차 전직: ${pr.branches.map((b) => `${esc(b.className)} ${esc(b.branch)}`).join(' · ')}</li>
        <li>싸움은 보스 HP가 ${pr.defeatPct}% 아래로 떨어지거나 ${pr.fightSec}초가 지나면 끝나고 패배 컷신으로 넘어갑니다. 서막에서는 죽지 않고, 경험치·레벨 보상도 없습니다.</li>
        <li>서막 중에는 전투·가방·채팅만 됩니다(상점·퀘스트·섬 이동 불가). 빌린 장비와 물약은 서막이 끝나면 사라지고, 얻은 베리는 남습니다.</li>
        <li>도중에 접속이 끊기면 다음 입장 때 서막을 처음부터 다시 합니다. 화면 왼쪽 위 「서막 건너뛰기」로 언제든 건너뛸 수 있고, 건너뛴 서막은 다시 볼 수 없습니다.</li>
        <li>서막을 치르는 동안에는 접속 알림·접속자 목록·친구 접속·랭킹에 나오지 않습니다. 서막이 끝나 ${fmtLevel(1)}로 들어올 때 접속 알림이 한 번 나갑니다.</li>
        <li>노을마을 도입 퀘스트(노을이 머무는 항구 · 모닥불가 두 사람 · 태초마을로 가는 배)와 태초마을의 표류자는 보상(베리·경험치·물약·귀환 두루마리·첫 무기)과 함께 끝난 것으로 칩니다. 첫 무기(희귀 · 귀속)는 무기 칸이 비어 있으면 바로 장착됩니다.</li>
      </ul>
      <h3>스토리 컷신</h3>
      <p class="small">컷신은 Esc 또는 Space 두 번으로 건너뜁니다. 본편 컷신은 그 퀘스트를 완료하는 순간 나옵니다.</p>
      ${table(['컷신', { t: '길이', c: 'r' }, '나오는 때'], pr.cutscenes.map((c) => tr([`<b>${esc(c.name)}</b>`, R(`${c.sec}초`), c.prologue ? '서막' : c.quest ? `${esc(M.quests.get(c.quest)?.name ?? c.quest)} 완료` : '—'])))}
    </section>`;
  const tg = D.training;
  const trainingCard = `
    <section class="card" id="training">
      <h2 style="margin-top:0">${esc(tg.name)} <span class="chip">누구나 · 레벨 제한 없음</span> <span class="chip">DPS 측정</span></h2>
      <p>어느 섬의 뱃사공에게서든 목록 맨 끝의 「훈련장」으로 건너갑니다. 허수아비는 움직이지도 반격하지도 않고, HP가 바닥나도 그 자리에서 다시 가득 찹니다. 경험치·전리품·퀘스트 진행은 없습니다.</p>
      ${table(['허수아비', '판정', { t: '레벨', c: 'r' }, { t: 'HP', c: 'r' }], tg.dummies.map((d) => tr([`<b>${esc(d.name)}</b>`, d.boss ? '<b>보스</b>' : '일반', R(levelValue(d.level)), R(fmt(d.hp))])))}
      <ul class="plain small" style="margin-top:12px">
        <li>허수아비를 때리면 화면 위쪽에 <b>DPS 측정판</b>이 뜹니다: DPS · 총 피해 · 시간 · 타격 수 · 치명타 비율 · 최고 한 방 · 최고 DPS.</li>
        <li>마지막으로 때린 뒤 ${tg.resetSec}초가 지나면 한 판이 끝나고 허수아비 HP가 다시 가득 찹니다. 다시 때리면 새 판이 시작됩니다.</li>
        <li>허수아비끼리 ${tg.gap}칸씩 떨어져 있어 광역기·튕기는 기술이 다른 허수아비에 같이 맞지 않습니다.</li>
        <li><b>보스 허수아비</b>(맨 뒷줄)는 보스로 판정됩니다: 보스 대상 피해 배율 · 3차 보스전 특색이 들어가고, 궁극기는 즉사 대신 보스 피해를 주며, 경직 면역 · 기절 저항도 실제 보스와 같습니다. 보스 패턴·보스 체력 바는 없습니다.</li>
        <li>내 공격이 실제로 얼마나 아픈지 순수 피해량을 잽니다(<a href="#/damage">데미지 공식</a>).</li>
      </ul>
    </section>`;
  const dg = D.dungeons;
  const lvDg = dg.list.find((d) => d.kind === 'levelup');
  const trDg = dg.list.find((d) => d.kind === 'treasure');
  const roomFlow = (d) => d.rooms.map((k, i) => `${i + 1}구역 ${k === 'mid' ? '<b>중간 보스</b>' : k === 'boss' ? '<b>최종 보스</b>' : `몬스터 ${d.packSize}마리`}`).join(' → ');
  const midNo = lvDg.rooms.indexOf('mid') + 1;
  const dungeonCards = `
    <section class="card" id="dungeons">
      <h2 style="margin-top:0">일일 던전 <span class="chip">던전마다 하루(KST) 횟수</span> <span class="chip">혼자~${lvDg.size}인</span> <span class="chip">${lvDg.maxWave}구역</span></h2>
      <p>노을마을 선술집 주인의 레이드 목록에서 출발합니다. 입장할 때마다 1회로 세고, 파티로 가면 <b>파티원 모두</b> 남은 횟수가 있어야 출발합니다. 랭킹·서버 최초 보상은 없습니다.</p>
      <p><b>방을 뚫고 나아가는 던전</b>입니다. 입구에서 회랑을 따라 방 ${lvDg.maxWave}곳을 차례로 지나며, <b>파티가 방에 들어서야</b> 그 방 몬스터가 나타납니다(방을 정리해야 다음 방이 열립니다). ${midNo}구역에는 <b>중간 보스</b>(한 단계 아래 지역의 섬 보스 · 최종 보스 수치 대비 HP ${pct(lvDg.midBoss?.hp ?? 0)} · 공격력 ${pct(lvDg.midBoss?.atk ?? 0)} · 호위 ${lvDg.midBoss?.escorts ?? 0}), 마지막 ${lvDg.maxWave}구역에는 <b>최종 보스</b>(그 레벨 지역의 섬 보스 · 호위 ${lvDg.bossEscorts})가 기다립니다. 진행 창의 화살표가 다음 방 쪽을 가리킵니다.</p>
      <p class="small">몬스터는 구역 번호가 아니라 <b>입장한 파티의 평균 레벨과 인원</b>에 맞춰집니다(그 레벨 지역의 몬스터를 기준으로 인원이 늘 때마다 HP가 불어납니다). 순서: ${roomFlow(lvDg)}</p>
      <div class="grid g2">
        <div class="card">
          <h3>${esc(lvDg.name)}</h3>
          <ul class="plain small">
            <li>경험치: 입장 레벨마다 정해진 양을 줍니다(아래 표). 구역마다 ${pct(dg.levelupWaveShare)}씩, 나머지는 최종 보스를 쓰러뜨릴 때 들어옵니다.</li>
            <li>최종 보스 처치 때 ${itemLink(D.scrolls.id)}, 본인·파티 평균 중 낮은 입장 레벨로 수량을 정합니다. 계정 첫 완주에 귀속 4장 추가, 하루 첫 3승 반복분은 거래 가능하고 이후 캐릭터 귀속입니다.</li>
            <li>몬스터 HP: 파티원 1명 늘 때마다 +${pct(lvDg.partyHpMul)}.</li>
          </ul>
          ${table([{ t: '입장 레벨', c: 'r' }, { t: '한 번에 오르는 양', c: 'r' }], dg.levelup.map((l) => tr([R(`${fmtLevel(l.level)}`), R(esc(l.text))])))}
          ${table([{ t: '강화서 기준 레벨', c: 'r' }, { t: '강화서', c: 'r' }, { t: '완주 베리', c: 'r' }], lvDg.crypt.map((c) => tr([R(`${fmtLevel(c.level)}`), R(`${fmt(c.scrolls)}장`), R(c.berry > 0 ? fmt(c.berry) : '—')])))}
        </div>
        ${trDg ? `<div class="card">
          <h3>${esc(trDg.name)} <span class="chip">${fmtLevel(trDg.minLevel)}+</span> <span class="chip">계정당 하루 ${trDg.dailyLimit}번</span> <span class="chip">힐러 필수</span></h3>
          <ul class="plain small">
            <li><b>황금 저주</b>: 들어오고 ${trDg.curse.graceSec}초 뒤부터 끝날 때까지 1초마다 살아 있는 참가자 모두 최대 HP의 일정 비율을 잃습니다(보호막이 먼저 막고, 쓰러지면 사인 「황금 저주」). 구역별: ${trDg.curse.pcts.map((p, i) => `${i + 1}구역 ${fmt(p)}%`).join(' · ')}. 다음 구역으로 가는 길에서는 다음 구역 비율입니다.</li>
            <li>던전 안은 레이드 규칙이라 물약이 절반만 듣고 HP가 저절로 차지 않습니다. 물약만으로는 저주를 따라잡지 못해 <b>힐러의 치유·보호막</b>이 있어야 완주합니다.</li>
            <li>보상은 <b>베리뿐</b>: 최종 보스가 아닌 구역마다 고정 베리, 최종 보스 처치에 무작위 베리(한 사람마다 따로). <b>입장한 파티의 평균 레벨</b>이 높을수록 많습니다(아래 표). 경험치·강화서는 없습니다.</li>
            <li>월정액 추가 입장은 레벨업 던전에만 쓰고, 보물 던전은 하루 ${trDg.dailyLimit}번 그대로입니다.</li>
            <li>몬스터 HP: 파티원 1명 늘 때마다 +${pct(trDg.partyHpMul)}.</li>
          </ul>
          ${table([{ t: '파티 평균 레벨', c: 'r' }, { t: '구역마다', c: 'r' }, { t: '최종 보스', c: 'r' }, { t: '완주 합계', c: 'r' }], trDg.treasure.map((t) => tr([R(`${fmtLevel(t.level)}`), R(fmt(t.room)), R(`${fmt(t.bossMin)}~${fmt(t.bossMax)}`), R(`${fmt(t.min)}~${fmt(t.max)}`)])))}
        </div>` : ''}
      </div>
    </section>`;
  const hd = dg.hidden;
  const hiddenCard = `
    <section class="card" id="hidden">
      <h2 style="margin-top:0">${esc(hd.name)} <span class="chip">${fmtLevel(hd.minLevel)}+</span> <span class="chip">인원 제한 없음</span> <span class="chip">제한 시간 ${hd.timeLimitMin}분</span> <span class="chip">계정 하루 보상 2승</span></h2>
      <p>${hd.periodHours}시간에 한 번, 그 사이 무작위 때에 <b>필드 섬 어딘가</b>에 작은 입구(보랏빛 소용돌이 우물)가 열립니다. 서버 전체에 <b>어느 섬인지</b> 알리고 자리는 알려 주지 않습니다 — 직접 찾아야 합니다. 마을·인스턴스 섬에는 열리지 않고, 채널마다 같은 자리에 섭니다.</p>
      <ul class="plain small">
        <li>입구는 <b>${hd.lifetimeMin}분 동안</b> 열려 있습니다. 그동안 ${fmtLevel(hd.minLevel)} 이상이면 <b>누구나</b> 입구 곁에서 F(모바일은 「들어가기」)로 들어갑니다 — 파티·준비 확인·인원 제한이 없고, <b>모두 같은 던전</b>에 모입니다. 늦게 온 사람도 진행 중인 도전에 합류합니다(한 사람이 들어올 때마다 남은 몬스터 HP가 인원만큼 늘어납니다).</li>
        <li>한 캐릭터는 입구 하나에 한 번만 들어갑니다. ${hd.lifetimeMin}분이 지나거나 안의 도전이 끝나면(완주·전멸·모두 나감) 입구가 닫힙니다.</li>
        <li>안은 허공에 뜬 <b>공허의 군도</b>입니다 — 다리로 이어진 섬 넷을 차례로 지나며, 섬마다 기믹이 있습니다. 라이프 토큰 ${hd.lifeTokens}개 · 들어가고 ${hd.timeLimitMin}분이 지나면 보상 없이 나옵니다.
          <ol>${hd.rooms.map((r) => `<li><b>${esc(r.name)}</b> — ${esc(r.text)}</li>`).join('')}</ol></li>
        <li>난이도는 <b>${hd.refRaid}급</b>으로 파티 레벨과 상관없이 고정입니다. 최종 보스는 HP ${fmt(hd.bossHp)}·공격력 ${fmt(hd.bossAtk)}(6명부터 인원마다 HP가 늘어납니다)이고, 앞 섬 몬스터와 중간 보스도 그에 맞춰 강합니다.</li>
        <li>보상은 <b>최종 보스를 쓰러뜨릴 때만</b>: 참가자마다 베리 레벨 × ${fmt(hd.goldPerLevel)} · ${hd.ores.map((o) => `${itemLink(o.itemId)} ${o.min === o.max ? o.min : `${o.min}~${o.max}`}개${o.chance < 1 ? `(${pct(o.chance)})` : ''}`).join(' · ')}. ${itemLink(hd.swordId)}은 <b>한 판에 한 번 ${pct(hd.swordChance)}</b>(${oneIn(hd.swordChance)}, 핫타임 드랍 배율 적용)로 굴려, 당첨되면 보상 횟수가 남은 계정 중 <b>무작위 한 명</b>이 받습니다. 룬 직업의 개인 룬 확률은 ${pct(hd.runeChance ?? 0.17)}입니다. 룬 해금 때 계정당 한 번, 보상을 받은 승리 40회마다 희귀 룬 하나를 고릅니다.</li>
      </ul>
    </section>`;
  const so = D.social;
  const ex = so.exchange;
  const td = so.trade;
  const lt = so.letter;
  const fr = so.friends;
  const bb = D.boombox;
  const hof = D.hallOfFame;
  const socialCards = `
    <section class="card" id="exchange">
      <h2 style="margin-top:0">거래소 <span class="chip">수수료 ${ex.feePct}%</span> <span class="chip">동시 등록 ${ex.maxListings}개 (월정액 +${ex.supporterBonus})</span></h2>
      <p>메뉴(ESC) › <b>거래소</b>에서 엽니다. 가방의 물건에 값을 붙여 올리면 누구나 사 갈 수 있습니다. 판매할 때 받을 통화(베리·골드)를 고릅니다. 팔리면 값에서 수수료 ${ex.feePct}%를 뗀 대금이 판매자에게 들어갑니다(예: ${fmt(ex.example.price)} 베리 → ${fmt(ex.example.payout)} 베리). 판매자가 접속해 있지 않아도 팔리고, 대금은 다음에 들어올 때 받습니다.</p>
      <ul class="plain small">
        <li>매물 하나의 값은 최대 ${fmt(ex.priceMax)}입니다(베리·골드). 귀속·잠금 아이템은 올릴 수 없습니다.</li>
        <li>캐릭터마다 동시에 ${ex.maxListings}개까지 올립니다. 모험가 월정액 중에는 +${ex.supporterBonus}개이고, 월정액이 끝나도 올려 둔 물건은 그대로입니다.</li>
        <li>거래 동향(팔린 기록)은 ${ex.salesKeepDays}일, 내 거래 기록은 ${ex.logKeepDays}일 동안 남습니다.</li>
        <li>대장장이는 거래소에서 살 수는 있지만 올릴 수는 없습니다.</li>
      </ul>
    </section>
    <section class="card" id="trade">
      <h2 style="margin-top:0">1:1 거래 <span class="chip">거리 ${td.range} 안</span> <span class="chip">한쪽 ${td.slots}칸 + 베리</span></h2>
      <p>가까이 있는 플레이어에게 거래를 신청하면 상대가 ${td.requestSec}초 안에 받아들여야 열립니다. 양쪽이 물건과 베리를 올리고 「준비」와 「확인」을 모두 누르는 순간 한꺼번에 맞바꿉니다. 귀속·잠금 아이템은 올릴 수 없습니다.</p>
      <ul class="plain small">
        <li>건넨 베리는 받는 쪽이 수수료 ${td.feePct}%를 떼고 받습니다(예: ${fmt(td.example.gold)} 베리 → ${fmt(td.example.gold - td.example.fee)} 베리). 거래소 수수료와 같은 값입니다.</li>
        <li>거리가 ${td.range}을 넘거나, 다른 곳으로 옮기거나, 접속이 끊기거나, 쓰러지면 거래가 취소되고 아무것도 옮겨지지 않습니다.</li>
      </ul>
    </section>
    <section class="card" id="letter">
      <h2 style="margin-top:0">편지·우편함 <span class="chip">계정당 하루 ${lt.perDay}통</span> <span class="chip">첨부 ${lt.attachMax}칸 + 베리</span></h2>
      <p>메뉴(ESC) › <b>우편함</b>에서 캐릭터 이름으로 편지를 보냅니다. 친구가 아니어도, 상대가 접속해 있지 않아도 됩니다(내 계정 캐릭터에게는 보낼 수 없습니다). 제목은 ${lt.titleMax}자, 본문은 ${lt.bodyMax}자까지입니다.</p>
      <ul class="plain small">
        <li>가방 아이템 ${lt.attachMax}칸과 베리(최대 ${fmt(lt.goldMax)})를 붙일 수 있습니다. 1:1 거래와 같은 규칙으로 귀속·잠금·장착 아이템은 안 되고, 강화 단계는 그대로 따라갑니다. 루비는 계정에 귀속되어 보낼 수 없습니다.</li>
        <li>우표값은 보내는 사람이 냅니다: ${fmt(lt.postageBase)} 베리 + 첨부 칸마다 ${fmt(lt.postagePerItem)} 베리 + 보내는 베리의 ${lt.feePct}%. 받는 사람은 보낸 베리를 그대로 받습니다.</li>
        <li>받지 않은 첨부 우편은 지워지지 않습니다. 첨부를 받은 우편과 첨부 없는 우편은 ${lt.keepDays}일 뒤 지워집니다.</li>
        <li>상점 상품·운영자 지급, 가방이 가득 차 못 받은 레이드·던전 보상도 우편으로 옵니다. 아이템은 「받기」를 누른 캐릭터 가방에 들어갑니다.</li>
      </ul>
      ${table([{ t: '첨부 칸', c: 'r' }, { t: '보내는 베리', c: 'r' }, { t: '우표값', c: 'r' }], lt.examples.map((e) => tr([R(e.stacks), R(fmt(e.gold)), R(`${fmt(e.postage)} 베리`)])))}
    </section>
    <section class="card" id="friends">
      <h2 style="margin-top:0">친구 <span class="chip">계정끼리</span> <span class="chip">최대 ${fr.max}명</span></h2>
      <p>친구는 캐릭터가 아니라 계정끼리 맺습니다. 메뉴(ESC) › <b>친구</b>나 접속자 목록에서 요청하고 상대가 받아들이면 친구가 됩니다. 친구 목록에서는 친구의 지금 캐릭터(접속 중이 아니면 마지막으로 들어온 캐릭터)와 레벨·있는 곳·파티 상태를 봅니다.</p>
      <ul class="plain small">
        <li>요청은 ${fr.requestDays}일 뒤 사라지고, 받은 요청은 ${fr.requestInMax}개까지 쌓입니다.</li>
        <li>친구에게는 <a href="#/drops#cash-shop">루비 상점</a> 상품을 충전한 루비로 선물할 수 있습니다.</li>
      </ul>
    </section>
    <section class="card" id="boombox">
      <h2 style="margin-top:0">파티 붐박스 <span class="chip">${esc(D.gems.name)} ${bb.gemPrice}개 = ${bb.passMinutes}분</span> <span class="chip">대기열 ${bb.queueMax}곡</span></h2>
      <p>파티원끼리 같은 유튜브 곡을 같은 위치로 함께 듣습니다. 곡을 틀거나 넘기려면 이용권이 있어야 하고, 듣기만 하는 파티원은 이용권이 없어도 됩니다.</p>
      <ul class="plain small">
        <li>이용권: ${esc(D.gems.name)} ${bb.gemPrice}개로 ${bb.passMinutes}분(캐릭터마다). 남은 시간에 이어 붙고 최대 ${bb.maxPassMinutes / 60}시간까지 쌓입니다. 예전에 판매한 「붐박스 무제한」을 산 계정은 모든 캐릭터가 계속 씁니다.</li>
        <li>유튜브 주소(youtube.com/watch · youtu.be · shorts · live 등)나 영상 id를 넣습니다. 지금 곡 말고 ${bb.queueMax}곡까지 대기열에 올리고, 곡이 끝나면 다음 곡으로 넘어갑니다. 한 곡은 최대 ${bb.maxDurationSec / 3600}시간까지만 틉니다.</li>
        <li>이용권이 있는 파티원이 한 명이라도 남아 있는 동안 곡이 이어집니다. 마지막 이용권 보유자가 나가거나 이용권이 끝나면 곡과 대기열이 지워집니다.</li>
        <li>설정의 「파티 붐박스 듣기」와 볼륨으로 끄거나 줄일 수 있습니다.</li>
      </ul>
    </section>
    <section class="card" id="hall-of-fame">
      <h2 style="margin-top:0">명예의 전당 <span class="chip">${esc(hof.season)}</span> <span class="chip">노을마을 동상 ${hof.legends.length}개</span></h2>
      <p>${esc(hof.season)} 레벨 랭킹 상위 ${hof.legends.length}명의 동상이 노을마을 북서쪽 명예의 광장에 서 있습니다. 동상 받침에 순위와 이름이 새겨져 있습니다.</p>
      ${table([{ t: '순위', c: 'r' }, '이름', '직업'], hof.legends.map((l) => tr([R(`${l.rank}위`), `<b>${esc(l.name)}</b>`, `<a href="#/classes/${esc(l.classId)}">${esc(classOf(l.classId)?.name ?? l.classId)}</a>`])))}
      <h3 id="hall-lv300">${esc(hof.lv300.title)} 직업별 1~10위 <span class="chip">~${esc(hof.lv300.until)}</span></h3>
      <p>최고 레벨이 350으로 오르기 직전의 직업별 레벨 랭킹 1~10위가 노을마을 명예의 광장 북쪽 끝 명예의 전당 청동판에 새겨져 있습니다. 판마다 그 직업의 돌 조각상이 서 있습니다.</p>
      ${table([{ t: '순위', c: 'r' }, ...Object.keys(hof.lv300.ranks).map((id) => `<a href="#/classes/${esc(id)}">${esc(classOf(id)?.name ?? id)}</a>`)], Array.from({ length: 10 }, (_, i) => tr([R(`${i + 1}위`), ...Object.values(hof.lv300.ranks).map((rows) => rows[i] ? `<b>${esc(rows[i].name)}</b> <span class="muted small">${fmtLevel(rows[i].level)}</span>` : '—')])))}
      <p class="muted small" style="margin-top:8px">이름의 X는 금칙어를 가린 글자입니다.</p>
    </section>`;
  const vg = D.village;
  const fw = vg.fireworks;
  const wx = vg.weather;
  const villageCard = `
    <section class="card" id="village">
      <h2 style="margin-top:0">${esc(vg.name)} 놀거리 <span class="chip">누구나</span> <span class="chip">레벨 제한 없음</span></h2>
      <div class="grid g3">
        <div class="card"><h3>폭죽놀이 <span class="chip">매일 ${fw.hourKst}시</span></h3>
          <p class="small">매일 밤 ${fw.hourKst}시(한국 시간)에 ${esc(fw.island)} 해변 앞바다 하늘에서 ${fw.durationMin}분 동안 폭죽이 터집니다. ${fw.leadMin}분 전부터 하늘이 밤으로 저물고 「곧 시작」 알림이 뜹니다. 늦게 들어와도 모두와 같은 폭죽을 남은 부분부터 봅니다.</p>
          <p class="small">순서: 오프닝 → 무지개 물결 → 황금 커튼(물 위 분수) → 「연인의 하늘」(하트·별·나비·꽃·토성 모양) → 피날레(9줄 수상 분수·엇갈려 솟는 은빛 혜성·황금 왕관). 국화·버들·가무로 말고도 비단·색 바뀜·물고기 떼·천 송이·물 위 혜성 같은 폭죽이 터집니다.</p>
          <p class="small">쇼 동안 해변 관람 자리에서 F <b>「폭죽놀이 보기」</b>(모바일 「폭죽 보기」)를 누르면 캐릭터 어깨 뒤에서 바다 위 하늘을 올려다봅니다. 다시 누르면 그만 봅니다.</p></div>
        <div class="card"><h3>체스 <span class="chip">탁자 ${vg.chess.tables}개</span></h3>
          <ul class="plain small">
            <li>탁자 곁에서 F 「체스」로 체스 창을 엽니다.</li>
            <li><b>모험가와 대국</b>: 각자 ${vg.chess.clockMin}분 + 한 수마다 ${vg.chess.incSec}초. 첫 수를 ${vg.chess.firstMoveSec}초 안에 두지 않으면 대국이 무효가 됩니다. 무승부를 제안할 수 있습니다.</li>
            <li><b>컴퓨터와 대국</b>: 쉬움·보통·어려움, 시간 제한 없음, 한 수 무르기.</li>
            <li>곁에 있는 사람은 관전하며 훈수 채팅을 할 수 있습니다. 전적은 남지만 보상은 없습니다.</li>
          </ul></div>
        <div class="card"><h3>오목 <span class="chip">${vg.omok.size}×${vg.omok.size}</span></h3>
          <ul class="plain small">
            <li>오목판 곁에서 F 「오목」으로 오목 창을 엽니다.</li>
            <li>흑이 먼저 둡니다. <b>정확히 다섯</b>을 이으면 이깁니다(여섯 이상은 승리가 아님).</li>
            <li>흑만 삼삼(3-3)이 금지입니다.</li>
            <li>한 수 ${vg.omok.turnSec}초.</li>
          </ul></div>
        <div class="card" id="village-weather"><h3>날씨 · 밤하늘 <span class="chip">${wx.slotMin}분마다</span></h3>
          <p class="small">${esc(wx.island)} 날씨는 ${wx.slotMin}분마다 ${wx.kinds.map((k) => `${esc(k.name)}(${k.pct}%)`).join(' · ')} 가운데 하나로 바뀝니다. 서버 시각으로 정해져 모두가 같은 날씨를 봅니다.</p>
          <ul class="plain small">
            <li><b>눈</b>: 하늘과 햇빛이 흐려지고 땅에 눈이 천천히 쌓입니다. 그치면 몇 분에 걸쳐 녹습니다.</li>
            <li><b>꽃비</b>: 꽃잎이 흩날리고 땅에 깔립니다.</li>
            <li><b>풍등 밤</b>: 밤의 ${wx.lanternPct}%쯤은 해 질 녘부터 새벽까지 풍등이 떠올라 바다 쪽으로 흘러갑니다. 날씨와 따로 정해져 눈·꽃비가 오는 밤에도 오릅니다.</li>
            <li><b>밤하늘</b>: 별·은하수·달·별똥별이 뜹니다. 폭죽놀이 보기나 사진 모드(기본 H)로 하늘을 올려다보면 보이고, 눈 오는 밤에는 별이 구름에 가려 흐려집니다.</li>
          </ul></div>
      </div>
    </section>`;
  const index = `<nav class="isl-index" aria-label="지역 바로가기">${D.islands.map((isl) => `<a href="#/world#isl-${isl.id}"><b>${esc(isl.name)}</b><span>${isl.hub ? "시작 마을" : `${levelRange(isl.levelRange[0], isl.levelRange[1], "Lv", "~")}`}${isl.shopTiers.length ? ` · ${isl.shopTiers.map((t) => `T${t}`).join('·')}` : ''}</span></a>`).join('')}<a href="#/world#training"><b>${esc(tg.name)}</b><span>DPS 측정</span></a><a href="#/world#village"><b>${esc(vg.name)} 놀거리</b><span>폭죽 · 체스 · 오목 · 날씨</span></a></nav>`;
  return `${head('지역·레이드', `${D.lanes ? '지역(섬)은 <a href="#/lanes">뱃길</a>에서 배를 직접 몰아 옮겨 다닙니다. 입장 레벨이 되어야 내릴 수 있습니다.' : '지역(섬)은 뱃사공의 배로 옮겨 다닙니다. 입장 레벨이 되어야 갈 수 있습니다.'} 노을마을은 모든 항로가 모이는 중심 마을입니다.`)}<h2>서막</h2><div class="stack">${prologueCard}</div><h2>지역 (${D.islands.length}곳)</h2>${index}<div class="stack">${islands}${questLineCard}</div><h2>훈련장</h2><div class="stack">${trainingCard}</div><h2>레이드</h2>${D.constants.raidDaily ? `<p class="muted small">보스 레이드는 계정마다 하루 ${D.constants.raidDaily}번(자정 초기화) 들어갈 수 있고, 전멸하거나 중간에 나와도 1번을 씁니다.</p>` : ''}<div class="stack">${raids}${infCard}${augCard}</div><h2>일일 던전</h2><div class="stack">${dungeonCards}</div><h2>히든 던전</h2><div class="stack">${hiddenCard}</div><h2>필드 보스 원정</h2><div class="stack">${worldBosses}</div><h2>선술집 의뢰</h2><div class="stack">${tavernCard}${catCard}</div><h2>생활</h2><div class="stack">${lifeCard}</div><h2>깊은 바다</h2><div class="stack">${seaGuideIndex()}${seaEventsCard()}${(D.seaGuides ?? []).map(seaGuideCard).join('')}</div><h2>결투장 (PvP)</h2><div class="stack">${duelCard}</div><h2>${esc(fwar.name)} (PvP)</h2><div class="stack">${fwCard}</div><h2>길드전 (PvP)</h2><div class="stack">${gwCard}</div><h2>길드</h2><div class="stack">${guildRankCard}${guildStorageCard}</div><h2>${esc(vg.name)} 놀거리</h2><div class="stack">${villageCard}</div><h2>교류·편의</h2><div class="stack">${socialCards}</div>`;
}

// ── 페이지: 탐험 던전(build.ts exploreDungeons — 성 스위치가 꺼진 빌드·옛 커밋 데이터에는 빈 배열이거나 없다) ──
const xdList = () => D.exploreDungeons ?? [];
const xdLink = (id) => (M.explore.has(id) ? `<a href="#/explore/${esc(id)}">${esc(M.explore.get(id).name)}</a>` : esc(id));
/** 무력화(그로기)된 보스가 받는 피해 배율 — server/systems/combat/runtime.ts GROGGY_TAKEN_MUL(data.json에 없다) */
const GROGGY_TAKEN = 1.5;
const XD_TRAP = {
  spike: ['가시 바닥', '바닥에서 가시가 박자 맞춰 솟습니다.'],
  arrow: ['화살 길', '벽에서 화살이 일정한 간격으로 날아옵니다. 멈춘 틈에 지나갑니다.'],
  boulder: ['굴러오는 바위', '바위에 치이면 다치고 뒤로 밀려납니다.'],
  crumble: ['무너지는 바닥', '밟으면 곧 꺼져 아래층으로 떨어집니다.'],
};
const xdIcon = (size = 'lg') => `<img class="ico ${size}" src="img/menu/guild.png" alt="" width="64" height="64">`;
/** 보상 아이템: 위키에 문서가 있으면(page) 문서 링크, 숨긴 아이템은 이름만. 문장 안에 들어가므로 아이콘은 달지 않는다 */
const xdThing = (x) => (x.page && M.items.has(x.id) ? `<a href="#/items/${esc(x.id)}">${esc(x.name)}</a>` : esc(x.name));
function pageExploreList() {
  const list = xdList();
  return `
    ${head('탐험 던전', `던전 ${list.length}곳`)}
    <div class="grid g3">${list.map((d) => `
      <a class="card class-card" href="#/explore/${esc(d.id)}">
        ${xdIcon()}
        <div><b style="font-size:18px;color:var(--text)">${esc(d.name)}</b><div class="muted small">${esc(d.entrance.island)} · ${esc(d.entrance.npc)}</div>
        <div class="chips" style="margin-top:6px"><span class="chip">${fmtLevel(d.minLevel)}+</span><span class="chip">1~${d.partyMax}인</span><span class="chip">제한 ${Math.round(d.limitSec / 60)}분</span></div></div>
      </a>`).join('')}
    </div>`;
}
function pageExplore(id) {
  const d = M.explore.get(id);
  if (!d) return notFound();
  const r = d.daily;
  const title = r.title ? D.titles.find((t) => t.id === r.title.id) : null;
  const stats = [['입장 레벨', levelValue(d.minLevel)], ['인원', `1~${d.partyMax}명`], ['제한 시간', `${Math.round(d.limitSec / 60)}분`], ['목표 시간', `${Math.round(d.goalSec / 60)}분`], ['다시 일어나기', `${d.reviveSec}초`]];
  return `
    ${crumb('#/explore', '탐험 던전')}
    <div class="detail-head">${xdIcon()}<div><h1>${esc(d.name)}</h1><div class="chips"><span class="chip">${esc(d.entrance.island)} · ${esc(d.entrance.npc)}</span><span class="chip accent">계정마다 하루 한 번 보상</span></div></div></div>
    <dl class="stats">${stats.map(([k, v]) => `<div class="stat"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <p style="margin-top:12px">${esc(d.entrance.island)}의 <b>${esc(d.entrance.npc)}</b>에게 말을 걸고 「탐험 던전 · ${esc(d.name)}」을 고르면 들어갑니다. 나오면 선술집으로 돌아옵니다. 쓰러지면 ${d.reviveSec}초 뒤 마지막으로 지난 구간에서 일어납니다. 목표 시간 안에 깨면 결과에 표시됩니다.</p>
    <h2 id="route">길</h2>
    <div class="steps">${d.areas.map((a, i) => `${i ? icon('chevron-right') : ''}<span class="step">${esc(a.name)} <b>높이 ${a.floor}</b></span>`).join('')}</div>
    <h2 id="traps">함정</h2>
    <ul class="plain">${d.traps.map((k) => `<li><b>${esc(XD_TRAP[k]?.[0] ?? k)}</b> — ${esc(XD_TRAP[k]?.[1] ?? '')}</li>`).join('')}</ul>
    <h2 id="mobs">몬스터</h2>
    <ul class="plain">${d.mobs.map((m) => `<li>${mobLink(m)}</li>`).join('')}
      <li><span class="chip">중간 보스</span> ${mobLink(d.midBoss.id)} — 쓰러뜨리면 열쇠가 나옵니다. 잠긴 문을 엽니다.</li></ul>
    <h2 id="boss">최종 보스</h2>
    <section class="card">
      <h3>${mobLink(d.boss.id)}</h3>
      <ul class="plain">
        <li>방의 손잡이 ${d.boss.levers}개 가운데 하나에 가끔 불이 켜집니다. 그 손잡이를 당기면 샹들리에가 떨어져 보스가 <b>${d.boss.groggySec}초 기절</b>합니다. 그동안 보스가 받는 피해 ×${GROGGY_TAKEN}.</li>
        <li>체력 ${d.boss.collapseAt.map((p) => `${p}%`).join('·')}에서 바닥 일부가 무너집니다. 그 위에 있으면 아래층으로 떨어집니다.</li>
        <li>파티원이 모두 쓰러지면 보스가 처음으로 돌아갑니다.</li>
      </ul>
    </section>
    <h2 id="reward">보상</h2>
    <p>계정마다 하루 한 번, 깼을 때 받습니다. 베리와 ${xdThing(r.scroll)}은 들어온 사람의 평균 레벨로 정합니다.</p>
    ${table([{ t: '평균 레벨', c: 'r' }, { t: '베리', c: 'r' }, { t: esc(r.scroll.name), c: 'r' }], r.byLevel.map((l, i, all) => tr([R(i + 1 < all.length ? levelRange(l.level, all[i + 1].level - 1) : `${fmtLevel(l.level)}~`), R(fmt(l.berries)), R(`${fmt(l.scrolls)}장`)])))}
    <ul class="plain" style="margin-top:12px">
      <li>숨은 상자를 하나 찾을 때마다 베리 +${r.chestBonusPct}%</li>
      ${r.blueprints.length ? `<li>도안 하나(무작위): ${r.blueprints.map(xdThing).join(' · ')}</li>` : ''}
    </ul>
    ${r.title ? `<p style="margin-top:12px">칭호 ${r.title.page ? `<a href="#/growth#titles"><b${title?.color ? ` style="color:${esc(title.color)}"` : ''}>「${esc(r.title.name)}」</b></a>` : `<b>「${esc(r.title.name)}」</b>`}은 캐릭터마다 처음 깰 때 받습니다.</p>` : ''}`;
}

// ── 페이지: 뱃길·노을 언덕·집 짓기(데이터가 있는 쪽만 연다) ──
const WON = (v) => `${fmt(v)} 베리`;
const questCount = (flag) => D.quests.filter((q) => q.flag === flag).length;
const guideName = (flag) => D.quests.find((q) => q.flag === flag && q.guide)?.name;
/** 집 가구 효과 이름 — 게임 집 짓기 창·루비 상점 가구 상품 글과 같다 */
const HOME_FX = { gold: '처치 베리', exp: '사냥 경험치', life: '생활 경험치' };
const homeFxText = (fx) => Object.entries(HOME_FX).filter(([k]) => fx[k]).map(([k, name]) => `${name} +${fmt(fx[k])}%`).join(' · ');
/** 가구 값(글): 루비 가구는 루비 상점 상품(상품 이름 = 가구 이름) 값, 나머지는 베리 */
const homePrice = (p) => {
  if (!p.keep) return WON(p.cost.berry);
  const prod = D.cashShop.products.find((x) => x.name === p.name);
  return prod ? `${fmt(prod.priceRuby)}루비` : '루비 상점';
};
/** 트랙터를 모는 마을: 집(homes)이 켜지면 옛 농장 마을은 닫히고 숲 동네·노을마을(server lifeskills/tractor.ts inVillage) */
const tractorVillages = () => (D.homes ? [D.homes.name, D.life.islands.village] : D.tractor.villages);
function pageLanes() {
  const l = D.lanes;
  const { ports, drift, sights } = l;
  const stats = [['부두', `${fmt(ports.length)}곳`], ['기본 배', `${fmt(l.freeSeats)}인승`], ['떠다니는 것', `하루 ${fmt(drift.perDay)}개`], ['볼거리', `${fmt(sights.length)}곳`]];
  return `${head('뱃길', `배를 직접 몰아 섬 사이를 오갑니다 · 부두 ${fmt(ports.length)}곳`)}
    <p>뱃사공에게 말을 걸어도 섬으로 바로 옮겨 주지 않습니다. ${esc(l.sea)}에는 낚시·바다 이벤트·크라켄이 없습니다. 이용권도 들지 않습니다.</p>
    <dl class="stats">${stats.map(([k, v]) => `<div class="stat"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <h2 id="sail">배 띄우기와 내리기</h2>
    <ul class="plain">
      <li>선착장 끝에서 배를 띄웁니다. 배가 없어도 ${fmt(l.freeSeats)}인승 작은 배를 탈 수 있습니다. 가방에 배가 있으면 그 배를 고를 수 있습니다.</li>
      <li>전투 중이거나 쓰러졌을 때는 띄울 수 없습니다.</li>
      <li>선장이 초대하면 선착장 가까이(${fmt(l.joinR)}칸 안)에 있는 파티원이 ${fmt(l.joinSec)}초 안에 수락해 함께 탑니다.</li>
      <li>뱃길 지도에서 섬을 고르면 배가 그 섬까지 스스로 갑니다.</li>
      <li>가려는 섬의 부두에서 선장이 속도를 줄인 뒤 「내리기」를 누릅니다. 그 섬의 입장 레벨이 되어야 합니다.</li>
    </ul>
    <h2 id="ports">부두</h2>
    ${table(['섬', { t: '입장', c: 'r' }], ports.map((p) => tr([M.islands.has(p.island) ? islandLink(p.island) : esc(p.name), R(fmtLevel(p.minLevel))])))}
    <h2 id="drift">떠다니는 것</h2>
    <p>선장이 가까이 가면 건집니다. 계정마다 하루 ${fmt(drift.perDay)}개까지입니다. 지도로 섬을 골라 가는 중에는 건지지 못합니다.</p>
    ${table(['떠다니는 것', { t: '확률', c: 'r' }, '받는 것'], drift.rows.map((r) => tr([esc(r.name), R(`${fmt(r.pct)}%`), r.bottle ? '서브 이야기 하나를 받습니다. 받을 이야기가 없으면 상자와 같습니다.' : [r.gold ? WON(r.gold) : '', ...r.items.map((i) => `${itemLink(i.itemId)} ×${fmt(i.qty)}`)].filter(Boolean).join(' · ')])))}
    <h2 id="sights">볼거리</h2>
    <p>병 편지와 서브 이야기가 이곳으로 안내합니다.</p>
    <div class="chips">${sights.map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>
    <h2 id="back">돌아가기</h2>
    <p>레이드·던전·필드 보스에 다녀오면 떠나온 섬 앞바다로 돌아갈 수 있습니다. 선술집으로 돌아온 뒤나 필드 보스가 끝난 뒤 ${fmt(l.backSec)}초 안에 고릅니다.</p>
    ${questCount('lanes') > 0 ? `<h2 id="quests">퀘스트</h2><p>뱃길 이야기 ${fmt(questCount('lanes'))}개는 <a href="#/world">지역·레이드</a>의 섬마다 퀘스트 표에 있습니다. 길잡이 「${esc(guideName('lanes'))}」부터 시작합니다.</p>` : ''}`;
}
function pageHills() {
  const h = D.hills;
  const stats = [['입장 레벨', levelValue(h.minLevel)], [esc(h.kindName), `Lv1~${fmt(h.maxLevel)}`], ['베는 시간', `${fmt(h.chopSec)}초`], ['다시 자라기', `${fmt(h.respawnSec)}초`], ['숨은 상자', `하루 ${fmt(h.chests.perDay)}곳`]];
  const ores = D.life.kinds.find((k) => k.id === 'mine').items;
  const oreHead = ['common', 'rare', 'epic'].map((g) => ({ t: `<span class="rar-${g}">${esc(M.items.get(ores[g])?.name ?? ores[g])}</span>`, c: 'r' }));
  return `${head(esc(h.name), `${fmtLevel(h.minLevel)}부터 · ${esc(h.from.island)}의 문 「${esc(h.from.door)}」`)}
    <p>${esc(h.name)}은 나무를 베고 돌과 광석을 캐는 생활 지역입니다. 모은 통나무·돌·광석은 ${D.homes ? '<a href="#/homes">집</a>' : '집'}을 올리는 데 씁니다.</p>
    <dl class="stats">${stats.map(([k, v]) => `<div class="stat"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <h2 id="chop">나무 베기</h2>
    <p>가방에 도끼가 있어야 합니다. 나무 곁에서 F를 누르고 ${fmt(h.chopSec)}초 동안 자리를 지키면 통나무가 들어옵니다. 숙련 포인트를 올리면 시간이 줄어듭니다. 수확량 포인트를 올리면 통나무가 더 나옵니다. 행운 포인트는 나무 베기에 쓰이지 않습니다. 벤 나무는 ${fmt(h.respawnSec)}초 뒤 같은 구역의 빈자리에 다시 자랍니다. ${esc(h.kindName)} Lv1에서 Lv${fmt(h.maxLevel)}까지 경험치 ${fmt(h.totalExp)}이 듭니다.</p>
    ${table(['나무', { t: '필요', c: 'r' }, { t: '도끼', c: 'r' }, '나오는 것', { t: 'EXP', c: 'r' }], h.nodes.filter((n) => n.kind === 'wood').map((n) => tr([esc(n.name), R(`Lv${fmt(n.lv)}`), R(`${fmt(n.toolTier)}단계`), `${itemLink(n.itemId)} ×${fmt(n.qty)}`, R(fmt(n.exp))])))}
    ${table(['도끼', { t: '단계', c: 'r' }, { t: '값', c: 'r' }], h.axes.map((a) => tr([itemLink(a.id), R(fmt(a.tier)), R(WON(a.price))])))}
    <p>도끼는 ${esc(h.seller)}에게 삽니다. 앞 단계 도끼가 없어도 살 수 있습니다. 상점에 팔 수 없습니다.</p>
    <h2 id="quarry">돌·광석 캐기</h2>
    ${h.nodes.filter((n) => n.kind === 'mine').map((n) => `<p>가방에 곡괭이가 있어야 합니다. 돌무더기 곁에서 F를 누르면 ${itemLink(n.itemId)} ${fmt(n.qty)}개와 광산 경험치 ${fmt(n.exp)}를 받습니다. 젬·루비·희귀 드랍은 나오지 않습니다.</p>`).join('')}
    <p>광맥은 <a href="#/world#life">광산</a>과 같은 방법으로 캡니다. 광석 확률은 행운 포인트 0 기준입니다.</p>
    ${table(['광맥', { t: '필요', c: 'r' }, ...oreHead, { t: 'EXP', c: 'r' }], h.ores.map((o) => tr([`<b>${esc(o.name)}</b>`, R(`Lv${fmt(o.lv)}`), R(`${100 - o.rare - o.epic}%`), R(`${o.rare}%`), R(`${o.epic}%`), R(fmt(o.exp))])))}
    <h2 id="zones">구역</h2>
    <div class="chips">${h.places.map((p) => `<span class="chip">${esc(p)}</span>`).join('')}</div>
    ${table(['구역', '나는 것'], h.zones.map((z) => tr([esc(z.name), z.nodes.map((n) => `${esc(n.name)} ${fmt(n.count)}`).join(' · ')])))}
    <h2 id="chests">숨은 상자</h2>
    <p>후보 ${fmt(h.chests.spots)}곳 중 ${fmt(h.chests.perDay)}곳에 놓입니다. 자리는 한국 시간 자정에 바뀌며, 상자 하나는 캐릭터마다 하루 한 번 F로 엽니다. <a href="#/drops#chests">상자 보상 확률</a></p>
    ${questCount('hills') > 0 ? `<h2 id="quests">퀘스트</h2><p><a href="#/world#isl-sunset_village">${esc(h.from.island)}</a> 퀘스트 표에 언덕 이야기 ${fmt(questCount('hills'))}개가 실려 있습니다. 길잡이 「${esc(guideName('hills'))}」부터 시작합니다.</p>` : ''}`;
}
function pageHomes() {
  const h = D.homes;
  const { grove, rules, land } = h;
  const ups = h.stages.filter((s) => s.stage > 0);
  const top = ups.at(-1);
  const yard = ups.filter((s, i) => s.plotCells > 0 && (s.plotCells !== ups[i - 1]?.plotCells || s.crops.length !== ups[i - 1]?.crops.length));
  const furniture = h.pieces.filter((p) => p.fx);
  const stats = [['동네 터', `${fmt(grove.lots)}곳`], ['터 크기', `${fmt(grove.lotW)}×${fmt(grove.lotH)}`], ['집 단계', `${fmt(top.stage)}단계`], ['가구 칸', `최대 ${fmt(top.furniture)}칸`], ['마당 밭', `최대 ${fmt(top.plotCells)}칸`], ['땅 값', WON(land.berry)]];
  const HOME_USE = { bench: '도안 배우기', chest: '재료 보관', bed: '쉬기', plot: '밭', gate: '여닫는 문', seat: '앉기', shelf: '칭호 올리기', plaque: '레벨 기념', sign: '집 이름' };
  const cost = (c) => [...c.items.map((i) => `${itemLink(i.itemId)} ×${fmt(i.n)}`), ...(c.berry ? [WON(c.berry)] : [])].join(' + ') || '재료 없음';
  const mats = (c) => c.items.map((i) => `<a href="#/items/${esc(i.itemId)}">${esc(M.items.get(i.itemId)?.name ?? i.itemId)}</a> ${fmt(i.n)}`).join('<br>');
  /** 앞 단계와 같은 값은 흐리게 — 그 단계에서 늘어나는 것만 눈에 띄게 */
  const step = (s, key, text) => (s.stage > 1 && h.stages[s.stage - 1][key] === s[key] ? `<span class="muted">${text}</span>` : text);
  const pieceName = (p, sub = p.minStage ? `${fmt(p.minStage)}단계부터` : '') => `<span class="name-cell">${p.icon ? `<img class="ico sm" src="${esc(p.icon)}" alt="" loading="lazy" width="40" height="40">` : `<span class="ico sm ph">${icon('house')}</span>`}<span><b>${esc(p.name)}</b>${sub ? `<br><span class="muted small">${sub}</span>` : ''}</span></span>`;
  const titles = D.titles.filter((t) => t.id.startsWith('home_shelf_') || t.id.startsWith('home_like_'));
  return `${head('집 짓기', `${esc(h.name)} · ${fmtLevel(h.minLevel)}부터 · 계정마다 집 하나`)}
    <p>${esc(h.name)}에 땅을 사고 움집부터 한 단계씩 올립니다. 2단계부터 드는 재료는 <a href="#/hills">노을 언덕</a>의 통나무·돌·광석입니다.</p>
    <dl class="stats">${stats.map(([k, v]) => `<div class="stat"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <h2 id="lot">땅 사기</h2>
    <ul class="plain">
      <li>${esc(h.name)} 입구의 ${esc(h.from.keeper)}에게 말을 걸어 「땅 사기」를 고르면 ${WON(land.berry)}를 내고 빈 터 하나가 내 땅이 됩니다. ${esc(h.name)}는 ${esc(h.from.island)}의 문 「${esc(h.from.door)}」로 들어갑니다.</li>
      <li>한 동네에 터가 ${fmt(grove.lots)}곳 있습니다. 자리는 지금 있는 동네의 빈 터 가운데 무작위로 정해지고 옮길 수 없습니다. 동네가 꽉 찼으면 빈 터가 있는 다른 동네에 받습니다.</li>
      <li>내 땅은 땅 위 빛기둥과 지도 표식으로 보입니다. ${esc(h.name)} 안에서는 「내 집으로」로 내 땅 앞에 바로 갑니다(${fmt(rules.goCdSec)}초에 한 번).</li>
      <li>집 이름은 ${fmt(rules.nameMax)}자까지입니다. 들어올 수 있는 사람은 모두·친구·나만 가운데 고릅니다.</li>
    </ul>
    <h2 id="stages">집 단계</h2>
    <p>첫 단계 「움집 사기」는 베리만 냅니다. 집 짓기 창 「집」 탭에서 「올리기」를 누르면 재료와 베리를 내고 바로 한 단계 오릅니다. 사냥 경험치는 계정의 모든 캐릭터에 어디서나 붙습니다.</p>
    ${table(['단계', '재료', { t: '베리', c: 'r' }, { t: '가구 칸', c: 'r' }, { t: '상자', c: 'r' }, { t: '밭 칸', c: 'r' }, { t: '사냥 경험치', c: 'r' }], ups.map((s) => tr([`<b>${esc(s.name)}</b><br><span class="muted small">${fmt(s.stage)}단계</span>`, mats(s.cost), R(s.cost.berry ? fmt(s.cost.berry) : '—'), R(step(s, 'furniture', fmt(s.furniture))), R(step(s, 'chests', fmt(s.chests))), R(step(s, 'plotCells', s.plotCells ? fmt(s.plotCells) : '—')), R(step(s, 'exp', s.exp ? `+${fmt(s.exp)}%` : '—'))])))}
    <h2 id="furniture">가구</h2>
    <p>집 짓기 창 「가구」 탭에서 사서 집 안에 놓습니다. 놓여 있는 동안 계정의 모든 캐릭터에 효과가 붙고, 집 단계의 가구 칸만큼 놓습니다. 베리 가구는 치우면 사라집니다. 루비 가구는 <a href="#/drops#cash-shop">루비 상점</a>에서 사고, 치우면 가방으로 돌아옵니다.</p>
    <dl class="stats">${Object.entries(HOME_FX).map(([k, name]) => `<div class="stat"><dt>${name} 상한</dt><dd>+${fmt(h.fxCap[k])}%</dd></div>`).join('')}</dl>
    <p class="muted small">상한은 가구 효과의 합에만 걸립니다. 집 단계 사냥 경험치는 따로 더해집니다.</p>
    ${table(['가구', '효과', { t: '값', c: 'r' }, { t: '한도', c: 'r' }, { t: '집 단계', c: 'r' }], furniture.map((p) => tr([pieceName(p, p.keep ? '루비 가구' : ''), homeFxText(p.fx), R(homePrice(p)), R(`${fmt(p.limit)}개`), R(`${fmt(p.minStage ?? 1)}단계부터`)])))}
    <h2 id="yard">마당 농사</h2>
    <p>집 ${fmt(yard[0].stage)}단계부터 마당에 밭을 놓습니다. 한 칸에 씨앗 ${fmt(h.farmBundle)}개를 함께 심고, 다 자라면 그만큼 거둡니다.</p>
    ${table(['집 단계', '작물', { t: '밭 칸', c: 'r' }], yard.map((s) => tr([`<b>${fmt(s.stage)}단계</b>`, s.crops.map(esc).join(' · '), R(`${fmt(s.plotCells)}칸`)])))}
    <h2 id="pieces">마당 조각</h2>
    <p>집 짓기 창 「마당」 탭에서 짓습니다. 도안 조각은 작업대 곁에서 도안을 써서 먼저 배웁니다. 도안은 쓰면 사라지고, 한 번 배우면 계속 지을 수 있습니다.</p>
    <h3 style="margin-top:20px">기본 조각</h3>
    ${table(['조각', { t: '크기', c: 'r' }, { t: '한도', c: 'r' }, '쓰임', '재료'], h.pieces.filter((p) => !p.auto && !p.fx && p.blueprint === null).map((p) => tr([pieceName(p), R(`${fmt(p.w)}×${fmt(p.h)}`), R(fmt(p.limit)), HOME_USE[p.use] ?? '꾸미기', cost(p.cost)])))}
    <h3 style="margin-top:28px">도안 조각</h3>
    ${table(['조각', { t: '크기', c: 'r' }, { t: '한도', c: 'r' }, '재료', '도안', '도안 얻는 곳'], h.pieces.filter((p) => !p.auto && !p.fx && p.blueprint !== null).map((p) => tr([pieceName(p), R(`${fmt(p.w)}×${fmt(p.h)}`), R(fmt(p.limit)), cost(p.cost), itemLink(p.blueprint.itemId), esc(p.blueprint.from)])))}
    <h2 id="perks">집에서 할 수 있는 것</h2>
    <ul class="plain">
      <li><b>보관 상자</b>: 상자 하나에 ${fmt(rules.chestSlots)}칸이고, 놓을 수 있는 상자 수는 집 단계를 따릅니다(최대 ${fmt(top.chests)}개). 통나무·돌·광석·작물·씨앗·도안만 넣습니다.</li>
      <li><b>아늑함</b>: 침대에서 ${fmt(rules.restSec)}초 쉬면 ${fmt(rules.cozyMin)}분 동안 생활 행동에 걸리는 시간이 ${fmt(rules.cozyPct)}% 줄어듭니다(씨앗 심기 제외).</li>
      <li><b>기념품 선반</b>: 선반 하나에 가진 칭호 ${fmt(rules.shelfTitles)}개를 올려 둡니다.</li>
      <li><b>레벨 기념패</b>: 재료 없이 놓습니다. ${fmt(rules.plaqueStep)}레벨마다 하나씩, 계정이 닿은 레벨까지입니다.</li>
      <li><b>좋아요</b>: 다른 사람의 집에 하루 ${fmt(rules.likesPerDay)}번 누릅니다. 같은 집에는 하루 한 번입니다.</li>
    </ul>
    ${titles.length ? `<h3 style="margin-top:28px"><a href="#/growth#titles">집 칭호</a></h3>${table(['칭호', '받는 법'], titles.map((t) => tr([`<b>「${esc(t.name)}」</b>`, esc(t.how)])))}` : ''}
    ${questCount('homes') > 0 ? `<h2 id="quests">퀘스트</h2><p><a href="#/world#isl-sunset_village">${esc(h.from.island)}</a> 퀘스트 표에 집 이야기 ${fmt(questCount('homes'))}개가 실려 있습니다. 길잡이 「${esc(guideName('homes'))}」부터 시작합니다.</p>` : ''}`;
}

// ── 페이지: 성장·강화 ──
const growthState = { grade: 'common', level: 1 };
/** 주간 시즌 「시즌 보물」: 일차별 임무 · 완주 보상 · 조각 얻는 곳 · 보물 일정 · 교환소 · 길잡이 */
function seasonSection() {
  const S = D.season;
  const G = S.guide;
  const tok = `<img class="ico sm" src="${esc(S.tokenIcon)}" alt="" width="40" height="40"> <b>${esc(S.token)}</b>`;
  const scheduleRows = S.schedule.flatMap((w) => w.treasures.map((t, i) => tr([
    i === 0 ? `<b>시즌 ${w.season}</b><br><span class="muted small">${esc(w.start)} 주</span>` : '',
    `<span class="name-cell"><img class="ico sm" src="${esc(t.icon)}" alt="" loading="lazy" width="40" height="40"><b>${esc(t.name)}</b></span><br><span class="muted small">${esc(t.desc)}</span>`,
    R(esc(t.per)), R(`<b>${esc(t.max)}</b>`),
  ])));
  const exRows = S.exchange.map((e) => tr([
    e.gems ? `<b>${esc(D.gems.name)} ${fmt(e.gems)}개</b>` : `${itemLink(e.itemId)} × ${e.qty}`,
    R(`${fmt(e.cost)}개`), R(`주 ${e.weekly}번`),
  ]));
  const questRows = S.quests.map((d) => tr([
    `<b>${d.day}일차</b>`,
    `<ul class="plain small" style="margin:0">${d.list.map((q) => `<li><b>${esc(q.name)}</b></li>`).join('')}</ul>`,
    R(`${d.list.map((q) => q.tokens).join(' + ')} + ${S.dayClear}`),
  ]));
  return `
    <h2 id="season">시즌 보물(주간 시즌)</h2>
    <p>매주 <b>월요일 0시(한국 시간)</b>에 새 시즌이 열립니다. 시즌은 <b>1일차~${S.days}일차</b>로 나뉘고 날마다 <b>임무 세 가지</b>가 바뀝니다. 임무로 모은 ${tok}으로 그 주에만 파는 <b>보물 2개</b>를 삽니다. 화면 왼쪽 아래 <b>시즌 보물</b> 칩으로 엽니다.</p>
    <h3>시즌 임무</h3>
    <p>임무 진행은 <b>그날(한국 시간)에만</b> 셉니다 — 놓친 날의 임무는 더 채울 수 없습니다. 다 채운 임무의 보상은 시즌이 끝나기 전까지 창에서 받습니다. 임무 하나에 <b>${S.quests[0].list[0].tokens}개</b>, 그날 셋을 다 받으면 일일 완주로 <b>${S.dayClear}개</b>를 더 줍니다. 진행은 계정의 모든 캐릭터가 함께 셉니다.</p>
    ${table(['일차', '임무', { t: '조각', c: 'r' }], questRows)}
    <p>일일 완주한 날 수가 ${S.milestones.map((m) => `<b>${m.days}일</b>(${m.tokens}개)`).join(' · ')}에 닿으면 바로 더 받습니다. 한 주를 빠짐없이 하면 <b>${S.weekTokens}개</b>입니다.</p>
    <h3>${esc(S.token)} 따로 얻는 곳</h3>
    <ul class="plain">
      <li><b>레이드 초행</b>: 그 계정의 어느 캐릭터도 깬 적 없는 레이드(사다리 레이드는 단계마다)가 초행입니다. 초행과 함께 깨면 아래 길잡이 보상을 받습니다.</li>
      <li><b>길잡이</b>: 초행인 사람과 함께 레이드를 깨면, 함께 깬 초행 1명당 조각 <b>${G.perNewbieTokens}개</b>와 그 판 클리어 베리 <b>+${G.perNewbieGoldPct}%</b>(한 판에 초행 ${G.maxNewbies}명까지). 계정마다 시즌에 <b>${G.weeklyRuns}판</b>, 같은 초행 계정과는 시즌에 ${G.perAccountWeekly}판까지 셉니다. 일반·사다리 레이드만 해당하고 길드 레이드는 빠집니다.</li>
      <li><b>항해 등급</b>: 아래 항해 등급 절을 보세요.</li>
    </ul>
    <h3>보물</h3>
    <p>보물은 한 단계씩 <b>${S.levels}단계</b>까지 삽니다. 단계 값은 ${S.costs.map((c) => `${c}`).join(' · ')}개(합 <b>${S.costTotal}개</b>)입니다. 산 보물은 <b>계정 공용 · 영구</b>라 같은 계정의 모든 캐릭터가 효과를 받고, 시즌이 지나도 남습니다. 남은 조각도 다음 시즌으로 그대로 넘어갑니다.</p>
    <p>지난 시즌 보물은 시즌 임무를 <b>${S.catchupEvery}번</b> 받을 때마다 생기는 구매권 1장과 그 단계 조각으로 한 단계씩 올릴 수 있습니다.</p>
    ${table(['시즌', '보물', { t: '1단계', c: 'r' }, { t: `${S.levels}단계`, c: 'r' }], scheduleRows)}
    <h3>교환소</h3>
    <p>보물을 다 사고 남은 조각은 교환소에서 씁니다. 받은 아이템은 모두 귀속입니다. 한도는 시즌(주)마다 다시 채워집니다.</p>
    ${table(['받는 것', { t: '값', c: 'r' }, { t: '한도', c: 'r' }], exRows)}
    ${note('무과금으로도 한 시즌에 임무만으로 보물 두 개를 모두 5단계까지 살 수 있게 맞췄습니다(보물 두 개 합 ' + S.costTotal * 2 + '개 < 한 주 임무 ' + S.weekTokens + '개).')}`;
}
/** 켜진 사냥 경험치 보너스(연속 처치 · 사냥터 폭주) 이름. 2026-11-02 둘 다 꺼졌다 — 스위치가 없는 옛 데이터는 켜짐 */
function huntBonusNames() {
  const h = D.constants.hunt;
  return [h.comboOn !== false && '연속 처치', h.frenzyOn !== false && '사냥터 폭주'].filter(Boolean);
}
/** 항해 등급(2026-11-08 성장 종료): 이미 받은 등급·찍은 점수 · 네 갈래 · 다시 찍기 */
function voyageSection() {
  const V = D.voyage;
  const branchRows = V.branches.map((b) => tr([`<b>${esc(b.name)}</b>`, esc(b.stat), R(`+${b.per}${b.unit}`), R(`<b>+${b.max}${b.unit}</b>`)]));
  return `
    <h2 id="voyage">항해 등급</h2>
    <p><b>${fmtLevel(300, "Lv ")}</b>부터 항해 등급과 찍은 점수가 그대로 유지됩니다(2026-11-08부터 등급은 더 오르지 않습니다). 능력치 창(C)의 <b>항해 등급</b> 탭에서 봅니다. 항해 등급은 캐릭터마다 따로입니다.</p>
    <p>등급마다 1점을 받아 네 갈래 중 하나에 찍습니다(갈래마다 ${V.branchMax}점, 합 ${V.pointCap}점). 다시 찍기는 하루(한국 시간) 1번 무료, 그 뒤로는 ${fmt(V.respecCost)}베리입니다.</p>
    ${table(['갈래', '오르는 것', { t: '1점', c: 'r' }, { t: `${V.branchMax}점`, c: 'r' }], branchRows)}`;
}
/** 등급별 같은 문장들 → 숫자 자리만 "희귀/서사/영웅/전설"로 합친 한 문장(모든 등급이 같은 숫자면 하나만, 문장 모양이 다르면 첫 문장) */
function gradeNums(texts) {
  const parts = texts.map((t) => t.split(/(\d+(?:\.\d+)?)/));
  if (parts.some((p) => p.length !== parts[0].length || p.some((s, i) => i % 2 === 0 && s !== parts[0][i]))) return texts[0];
  return parts[0].map((s, i) => (i % 2 === 0 || parts.every((p) => p[i] === s) ? s : parts.map((p) => p[i]).join('/'))).join('');
}
/** 룬(D.runes — 그 전 커밋으로 만든 데이터에는 없다): 규칙 · 등급·합성 · 고정 수치(공격력%) · 레벨업 비용 · 룬 목록(스킬 룬 · 공용 룬 · 대궁극기 룬) */
function runesSection() {
  const ru = D.runes;
  if (!ru) return '';
  const gradeHead = ru.grades.map((g) => ({ t: `<span class="rar-${g}">${esc(rarName(g))}</span>`, c: 'r' }));
  const mulAt = (lv) => Math.round((1 + ru.levelStep * (lv - 1)) * 100) / 100;
  const drop = new Map(ru.dropGrades.map((g) => [g.id, g.rate]));
  const src = [
    ...ru.sources.raids.map((r) => `${islandLink(r.id)} 클리어 ${pct(r.chance)}`),
    ...(ru.sources.hidden ? [`${islandLink(ru.sources.hidden.id)} 최종 보스 ${pct(ru.sources.hidden.chance)}`] : []),
  ];
  // 효과 칸: Lv1 문장(숫자 = 희귀/서사/영웅/전설) + 아래에 Lv최대 숫자
  const effect = (lv1, lvMax) => {
    const a = gradeNums(lv1);
    const b = gradeNums(lvMax);
    return `${esc(a)}${a === b ? '' : `<br><span class="muted small">Lv${ru.levelMax}: ${esc(b)}</span>`}`;
  };
  const target = (r) => r.skills.map((s) => `${s.slot ? `${s.slot}번 ` : ''}<a href="#/skills/${esc(s.id)}">${esc(s.name)}</a>`).join(', ') || '—';
  const classRunes = D.classes.flatMap((k) => ru.list.filter((r) => r.cls === k.id && !r.ult));
  const ultRunes = D.classes.flatMap((k) => ru.list.filter((r) => r.cls === k.id && r.ult));
  return `
    <h2 id="runes">룬</h2>
    <p><b>${fmtLevel(ru.level, "Lv ")}</b>부터 <b>무기</b>에 룬을 하나 끼웁니다. 끼우기·빼기·합성·레벨업은 대장장이 강화 창의 <b>룬</b> 탭에서 합니다(끼운 채로도 레벨업 가능).</p>
    <p><b>스킬 룬</b>은 자기 직업 스킬 하나의 모양이나 작동을 바꿉니다(2차·3차 전직 스킬에도). <b>공용 룬</b>은 모든 직업이 쓰는 조건부 효과, <b>대궁극기 룬</b>은 직업별로 3차 대궁극기를 갈래마다 다르게 바꿉니다(3차 전직 전에는 고정 수치만). 결투(동등 조건)에서는 룬이 꺼집니다.</p>
    <p>룬은 계정 귀속이라 거래·거래소에 올릴 수 없고, 룬을 낀 무기는 룬을 빼기 전까지 거래·거래소·편지로 보낼 수 없습니다. 빼기는 <b>${fmt(ru.unsocketGold)}베리</b>가 들고 룬은 깨지지 않고 가방으로 돌아옵니다(가방 빈 칸 1개 필요).</p>
    ${src.length ? `<p>얻는 곳: ${src.join(' · ')} — 참가자마다 따로 굴려 자기 직업 룬·공용 룬 중 하나가 나옵니다(${ru.dropGrades.map((g) => `<span class="rar-${g.id}">${esc(rarName(g.id))}</span> ${pct(g.rate)}`).join(' · ')}, 언제나 Lv1).</p>` : ''}
    <div class="grid g2">
      <div class="card">
        <h3>등급 · 합성</h3>
        ${table(['등급', { t: '드랍', c: 'r' }, { t: `합성(같은 룬 ${ru.mergeCount}개 → 이 등급)`, c: 'r' }], ru.grades.map((g) => tr([`<span class="rar-${g}">${esc(rarName(g))}</span>`, R(drop.has(g) ? pct(drop.get(g)) : '합성만'), R(ru.mergeGold[g] ? `${fmt(ru.mergeGold[g])}베리 · ${fmt(ru.mergeCore?.[g] ?? 0)}골드` : '—')])))}
        <p class="muted small" style="margin-top:8px">합성은 같은 룬·같은 등급 ${ru.mergeCount}개(잠근 룬 제외)를 다음 등급 1개로 바꿉니다. 결과 레벨은 재료 중 가장 높은 레벨입니다.</p>
      </div>
      <div class="card">
        <h3>레벨업 (Lv ${ru.levelMax}까지)</h3>
        ${table(['레벨', { t: '배율', c: 'r' }, { t: '재화', c: 'r' }, { t: esc(ru.scroll.name), c: 'r' }, { t: esc(ru.mat.name), c: 'r' }], ru.levelCost.map((cost, i) => tr([`Lv${i + 1} → ${i + 2}`, R(`×${mulAt(i + 2)}`), R(`${fmt(cost.gold)}베리 · ${fmt(ru.levelCore?.[i] ?? 0)}골드`), R(`${fmt(cost.scroll)}개`), R(`${fmt(cost.mat)}개`)])))}
        <p class="muted small" style="margin-top:8px">레벨이 오를수록 룬 수치가 ×${mulAt(1)}에서 ×${mulAt(ru.levelMax)}까지 커집니다. 곱하는 값(×1.2 같은)은 늘어나는 몫에만 배율이 붙고, 발 수·마리 수와 여러 발로 나뉠 때의 발당 피해는 레벨과 상관없습니다(아래 표의 회색 줄이 Lv${ru.levelMax} 값). 재료는 가방에 있는 것만 씁니다.</p>
      </div>
    </div>
    <h3>고정 수치 (Lv1, 등급마다)</h3>
    ${table(['능력치', ...gradeHead], [tr(['공격력', ...ru.atkPct.map((v) => R(`+${v}%`))])])}
    <p class="muted small" style="margin-top:8px">어떤 룬이든 이 수치를 함께 받고 레벨 배율이 곱해집니다. 전투력에 들어가는 룬 수치는 이것뿐입니다.</p>
    <h3>스킬 룬 (직업별)</h3>
    <p class="muted small">숫자는 ${ru.grades.map((g) => `<span class="rar-${g}">${esc(rarName(g))}</span>`).join('/')} 순서입니다(숫자가 하나면 등급과 관계없음). 회색 줄은 Lv${ru.levelMax} 값입니다.</p>
    ${table(['룬', '직업', '대상 스킬', '효과'], classRunes.map((r) => tr([`<b>${esc(r.name)}</b>`, esc(classOf(r.cls)?.name ?? r.cls), target(r), effect(r.descByGrade, r.descLv5)])))}
    <h3>공용 룬 (모든 직업)</h3>
    ${table(['룬', '효과'], ru.list.filter((r) => !r.cls).map((r) => tr([`<b>${esc(r.name)}</b>`, effect(r.descByGrade, r.descLv5)])))}
    <h3>대궁극기 룬 (직업별 · 3차 갈래마다)</h3>
    ${table(['룬', '3차 전직', '대궁극기', '효과'], ultRunes.flatMap((r) => r.ult.map((u, i) => tr([i === 0 ? `<b>${esc(r.name)}</b><br><span class="muted small">${esc(classOf(r.cls)?.name ?? r.cls)}</span>` : '', esc(u.name), esc(u.skill), effect(u.descByGrade, u.descLv5)]))))}`;
}
/** 일반 장비 도감(2026-11-25): 등급 칸 · 티어 완성 · 묶음 */
function gearCodexSection(g) {
  return `<h3 id="codex-gear">일반 장비 도감</h3>
    <p>태초~천공 티어 장비를 등록합니다. 티어마다 7부위(무기는 자기 직업 1종) × ${g.rarities.length}등급, 모두 <b>${g.total}칸</b>이며 같은 장비라도 등급이 다르면 다른 칸입니다. 막히는 장비는 레이드 도감과 같습니다.</p>
    ${table(['등급', { t: '칸 하나', c: 'r' }], g.rarities.map((r) => tr([esc(r.name), R('+' + r.value + '%')])))}
    <p>부위별 효과: ${g.parts.map((p) => `${esc(p.name)} <b>${esc(p.stat)}</b>`).join(' · ')}</p>
    <h4>티어 완성</h4>
    ${table(['티어', '7부위 채움', `7부위 모두 ${esc(g.high)} 이상`], g.tiers.map((t) => tr([`<b>${esc(t.name)}</b> <span class="muted small">${fmtLevel(t.level, 'Lv ')}</span>`, esc(t.all), esc(t.high)])))}
    <h4>묶음</h4>
    <p>조건에 맞는 장비를 한꺼번에 내고 한 번 받습니다. 무기는 어느 직업 것이든 됩니다. 낸 장비는 사라집니다.</p>
    ${table(['묶음', '조건', { t: '효과', c: 'r' }], g.bundles.map((b) => tr([`<b>${esc(b.name)}</b>`, b.reqs.map(esc).join('<br>'), R(b.bonus.map(esc).join(' · '))])))}
    <p>일반 장비 도감을 모두 채우면 <b>${g.full.map(esc).join(' · ')}</b>입니다.</p>`;
}

function pageGrowth() {
  const c = D.constants;
  const mulRows = D.classes.map((k) => tr([`<a href="#/classes/${k.id}">${esc(k.name)}</a>`, R(`×${k.classMul.atk}`), R(`×${k.classMul.hp}`), R(`+${k.atkPerLevel}`), R(`+${k.hpPerLevel}`), R(`+${k.mpPerLevel}`)]));
  const ae = c.allStatEffect;
  // 펫 도감 보너스(2026-10-19) — 그 전 커밋으로 만든 데이터에는 없다(null)
  const petCol = D.pets.collection;
  const petColTop = petCol ? petCol[petCol.length - 1] : null;
  // 사냥 의뢰(반복) — 그 전 커밋으로 만든 데이터에는 없다(null)
  const hb = D.huntBoard ?? null;
  const awakenExtra = D.enhance.byGrade.map((g) => costText(g.awaken.extra));
  const hasAwakenExtra = awakenExtra.some(Boolean);
  const trace = D.sunkenTrace;
  const conditionTable = (entries) => table(['대상', '필요 강화', '필요 초월', '등록 효과'], entries.map((e) => tr([itemLink(e.itemId), e.minEnh > c.enhanceMax ? '각성' : `+${e.minEnh} 이상`, e.minTr > 0 ? `★${e.minTr} 이상` : '—', e.bonus.map(esc).join(' · ')])));
  return `
    ${head('성장·강화')}
    <h2 style="margin-top:0">장비 성장</h2>
    <p>스탯 점수는 없습니다. 레벨이 오르면 <b>공격력·최대 HP·최대 MP가 조금씩</b> 오르고, 나머지는 <b>장비</b>가 정합니다. 더 높은 티어 장비, 더 높은 등급, 더 높은 강화가 곧 성장입니다. 장비 수치는 모든 직업이 같고, 직업마다 다른 <b>직업 계수</b>가 (기본값 + 레벨 성장 + 장비)로 얻은 공격력·HP 전체에 곱해집니다.</p>
    ${table(['직업', { t: '공격 계수', c: 'r' }, { t: 'HP 계수', c: 'r' }, { t: '레벨당 공격력(계수 전)', c: 'r' }, { t: '레벨당 HP(계수 전)', c: 'r' }, { t: '레벨당 MP', c: 'r' }], mulRows)}
    <p class="muted small" style="margin-top:8px">「모든 능력치 +1」(올스탯) 1점: 공격력 +${ae.atk}, 최대 HP +${ae.maxHp}, 최대 MP +${ae.maxMp}. 다른 능력치와 함께 직업 계수가 곱해집니다(MP 제외).</p>

    <h2 id="unlocks">레벨 해금</h2>
    <p>레벨이 오르면 시스템이 하나씩 열립니다. 새로 열리면 화면 왼쪽 아래(모바일은 아래 가운데)에 「새 시스템」 알림이 뜨고, 누르면 짧은 안내와 「바로 가기」 「백과사전」 단추가 나옵니다. 경험치 줄 오른쪽에 다음에 열리는 시스템을 보여 주고, 아직 열리지 않은 시스템은 메뉴에 「Lv N」으로 표시합니다. <b>잠금</b> 표시가 붙은 시스템은 그 레벨 전에는 쓸 수 없습니다(길드는 초대받는 사람도 그 레벨이어야 합니다).</p>
    ${table([{ t: '레벨', c: 'r' }, '시스템', '설명', '잠금'], D.unlocks.map((u) => tr([R(`${fmtLevel(u.level)}`), `<b>${esc(u.name)}</b>`, esc(u.desc), u.gated ? '잠금' : ''])))}
    <h2>경험치</h2>${D.levelBands ? `${D.levelBands.storyUntilSecond ? `<p>일반 직업은 2차 전직(${fmtLevel(D.levelBands.storyUntilSecond)})까지 메인 퀘스트를 마치며 레벨이 오릅니다. 사냥으로 경험치가 차면 다음 보고를 위해 모아 두며, 남은 경험치는 2차 전직 때 받습니다.</p>` : ''}<h3 id="level-bands">레벨 대응표</h3><p class="muted small">경험치 계산과 표는 안쪽 한 칸 기준입니다.</p>${table(['화면 레벨', '안쪽 시작 레벨'], D.levelBands.starts.map((start) => tr([fmtLevel(start), R(start)])), { scroll: true })}` : ''}
    <div class="formula">필드 처치 기본 경험치 = (10 + 6 × 몬스터 안쪽 레벨) × 종류 배율(일반 1, 정예 3, 섬 보스 15) × ${fmt((c.hunt.fieldKillXpMul ?? 1) * 100)}%
내 안쪽 레벨이 더 높으면 ((몬스터 레벨 + 50) ÷ (내 레벨 + 50))⁴를 곱합니다.</div>
    <ul class="plain">
      <li>처치에 기여한 사람과 같은 맵(같은 채널)에 있는 파티원이 거리와 상관없이 나눠 받습니다 — 1인당 (1 + ${c.partyExpBonus} × (인원 − 1)) ÷ 인원(2명 ${Math.round(((1 + c.partyExpBonus) / 2) * 100)}%, 4명 ${Math.round(((1 + c.partyExpBonus * 3) / 4) * 100)}%). 퀘스트 처치 수는 모두 함께 오릅니다.</li>
      <li>메인·서브 퀘스트 경험치는 퀘스트마다 정해져 있습니다. 사냥 의뢰와 선술집 의뢰는 수락 시점의 보상을 받습니다. 레이드에서는 승리할 때 경험치를 받으며, 낮은 단계의 레이드를 다시 돌면 경험치가 줄어듭니다.</li>
      ${hb ? `<li id="hunt-board"><b>${esc(hb.name)}</b>: 본 퀘스트 레벨이 모자라면 저절로 들어옵니다. 그 레벨 사냥터 몬스터를 다 잡으면 그 자리에서 끝납니다. 처치 경험치의 ${hb.expSharePct}%를 더 받고 같은 의뢰가 바로 다시 들어옵니다. 섬별 몬스터와 마릿수는 <a href="#/guide">모험 길잡이</a>에 있습니다.</li>` : ''}
      <li>HP는 교전이 끝나고 ${c.hpRegen.delaySec}초 뒤부터 초당 ${c.hpRegen.pctPerSec}%씩 찹니다. MP는 전투 밖 초당 ${c.mpRegenPct}%, 전투 중 ${c.mpRegenCombatPct}% 찹니다.</li>
      <li>노을마을(선술집·청문회장 안 포함)에서는 HP가 교전과 상관없이 초당 ${c.hpRegen.villagePctPerSec}%씩 찹니다. 또 노을마을로 레이드·던전에서 돌아오거나 노을마을에서 장비·유물·펫을 바꾸면 기본 공격과 스킬 재사용 대기가 바로 끝납니다(물약은 그대로).</li>
    </ul>
    <h3>고레벨 사냥터 (${fmtLevel(c.hunt.fromLevel)}~)</h3>
    <ul class="plain">
      ${c.hunt.comboOn !== false ? `<li><b>연속 처치</b>(모든 레벨 필드 사냥터): ${c.hunt.combo.windowSec}초 안에 다음 필드 몬스터(일반·정예)를 잡으면 이어집니다. ${c.hunt.combo.step}마리마다 처치 경험치 +${Math.round(c.hunt.combo.stepBonus * 100)}%(최대 +${Math.round(c.hunt.combo.maxBonus * 100)}%). 쓰러지면 끊깁니다.</li>` : ''}
      ${c.hunt.frenzyOn !== false ? `<li><b>사냥터 폭주</b>(모든 레벨 필드 사냥터): 같은 채널에서 함께 ${c.hunt.frenzy.kills}마리를 잡으면 ${c.hunt.frenzy.sec}초 동안 일반 몬스터가 ×${c.hunt.frenzy.countMul}로 몰려오고 거의 바로 다시 나오며, 처치 경험치 +${Math.round(c.hunt.frenzy.expBonus * 100)}%입니다. 체력 막대 바로 위 칩에서 연속 처치 수와 「열기」 게이지를 봅니다.</li>` : ''}
      <li><b>사냥터 채널</b>: 한 사냥터 정원이 차면 다음 사람은 채널 2·3…으로 나뉘고, 사람이 줄면 자동으로 합쳐집니다. 미니맵 이름표(모바일은 큰 지도 머리줄)의 「채널 N」을 누르면 채널마다 인원을 보고 자리가 남은 채널이나 <b>새 채널</b>(혼자 사냥)을 직접 고를 수 있습니다. 직접 고른 채널은 자동 조정으로 옮겨지지 않고, 마을로 돌아가거나 섬을 옮기면 풀립니다. 전투 중에는 못 고르고 10초마다 한 번 바꿀 수 있습니다. 다른 채널에 있는 파티에 들어가면 전투 중이어도 바로 파티장 채널로 옮겨집니다. 마을·부두 가장자리를 잠깐(2초 안) 스치기만 하면 채널은 그대로입니다.</li>
      ${huntBonusNames().length ? `<li>${huntBonusNames().join('·')} 보너스는 서버 이벤트·사료·축복과 더합니다(합연산).</li>` : ''}
    </ul>
    <div class="filters" style="margin-top:12px"><label class="f">레벨로 이동<input type="number" id="exp-jump" min="1" max="${levelValue(D.meta.maxLevel)}" value="${levelValue(growthState.level)}"></label></div>
    <div class="table-wrap scroll-y" id="exp-wrap"><table><thead><tr><th class="r">레벨</th><th class="r">다음 레벨까지</th><th class="r">누적 경험치</th><th class="r">같은 레벨 몬스터</th></tr></thead><tbody>
      ${D.expTable.map((e) => tr([R(levelValue(e.level)), R(e.toNext ? fmt(e.toNext) : '만렙'), R(fmt(e.total)), R(e.mobs ? `${fmt(e.mobs)}마리` : '—')], e.level === growthState.level ? 'hl' : '').replace('<tr', `<tr id="lv-${e.level}"`)).join('')}
    </tbody></table></div>

    ${expBonusSection()}

    <h2 id="currency">골드</h2>
    <p>골드는 계정의 모든 캐릭터가 함께 쓰는 화폐입니다. 베리와 따로 셉니다. 레이드·월드 보스를 처치하거나 출석, 황금 금고 완주, 선술집 개인 의뢰로 얻습니다. 레벨이 높을수록 많이 받습니다.</p>

    <h2>강화</h2>
    <p>대장장이에게서 +${c.enhanceMax}까지 올립니다. <b>장비가 부서지지는 않습니다.</b> 목표가 +4 이하면 실패해도 그대로, +5~+${c.enhanceMax - 1}이면 한 단계 내려갑니다. <b>마지막 +${c.enhanceMax} 도전은 실패해도 그대로</b>입니다. 재료는 <b>베리와 ${itemLink(D.scrolls.id)}뿐</b>입니다.</p>
    <div class="filters"><label class="f">장비 등급(비용 기준)<select id="enh-tier">${enhGradeOptions()}</select></label></div>
    <div id="enh-table">${enhanceTable()}</div>
    <p class="muted small" style="margin-top:8px">기대값은 +0에서 시작해 그 단계에 처음 닿을 때까지의 평균입니다(실패로 내려간 뒤 다시 올리는 비용 포함). 베리는 장비 등급과 목표 단계로 정해지며, 등급이 높을수록 많이 듭니다. 강화서는 목표 +1~+4에 ${D.scrolls.perEnhance[0].scrolls}장, +5~+7에 ${D.scrolls.perEnhance[1].scrolls}장, +8~+10에 ${D.scrolls.perEnhance[2].scrolls}장입니다.</p>

    <h2>각성</h2>
    <p>+${c.enhanceMax} 장비는 대장장이에게서 각성에 도전할 수 있습니다. 성공률은 ${D.awaken.rate}%에서 시작해 <b>실패할 때마다 그 장비의 성공률이 ${D.awaken.step}%씩 오릅니다</b>. 실패해도 강화 단계는 +${c.enhanceMax} 그대로입니다(베리·강화서만 듭니다). 성공하면 칸 테두리가 붉게 빛나는 각성 장비가 되고 수치 배율이 ×${c.enhanceMul[c.enhanceMax + 1]}이 됩니다(+${c.enhanceMax}은 ×${c.enhanceMul[c.enhanceMax]}). 각성 장비는 그대로 거래·경매장 등록이 됩니다. 1회 비용은 베리와 강화서 ${D.scrolls.awaken}장입니다.</p>
    ${table(['등급', { t: '각성 베리', c: 'r' }, { t: '강화서', c: 'r' }, ...(hasAwakenExtra ? ['추가 비용'] : [])], D.enhance.byGrade.map((g, i) => tr([`<span class="rar-${g.id}">${esc(g.name)}</span>`, R(fmt(g.awaken.gold)), R(g.awaken.scrolls), ...(hasAwakenExtra ? [awakenExtra[i] || '—'] : [])])))}

    <h2 id="transcend">초월</h2>
    <p><b>${fmtLevel(D.transcend.level, "Lv ")}</b>부터 대장장이 강화 창에 <b>초월</b> 탭이 열립니다(그 전에는 보이지 않습니다). <b>각성한 장비</b>(무기·투구·갑옷·장갑·신발·목걸이·반지 모두)에 <b>같은 장비·같은 등급·같은 별 수의 각성 장비</b> 하나를 재료로 넣으면 별이 하나 붙어 초월 등급이 됩니다. 별 n은 별 n−1 장비 둘을 합칩니다(별이 없으면 각성 장비, 최대 ★${D.transcend.max}). 단계마다 <b>강화서·베리·골드</b>가 들고(아래 표), 결과는 대상 장비의 등급·제련 옵션·손질을 그대로 두며 재료 장비는 사라집니다. 귀속은 두 장비가 모두 귀속일 때만 남습니다.</p>
    <p>초월하면 장비의 <b>기본 능력치(공격력·최대 HP)</b>가 아래 표만큼 오릅니다. 대장장이 제작 무기는 <b>같은 레이드·같은 직업의 레이드 무기와 같은 무기</b>로 칩니다(예: 제작 전설 활 + 그 레이드 전설 활). 결과는 대상 장비 그대로 남습니다.</p>
    <p>초월 장비는 이름 옆에 별이 붙고, 무기는 손에 든 색이 바뀝니다(${D.transcend.colors.slice(1).map((col, i) => `<b style="color:${esc(col)}">★${i + 1}</b>`).join(' · ')}, ★3·★5는 무지갯빛으로 돕니다). 초월 장비는 등급 합성·도감 등록에 쓸 수 없습니다.</p>
    ${table([{ t: '별', c: 'r' }, '재료', { t: '강화서', c: 'r' }, { t: '재화', c: 'r' }, { t: '장비 기본 능력치', c: 'r' }], D.transcend.mul.slice(1).map((mul, i) => tr([R(`<span style="color:${esc(D.transcend.colors[i + 1])}">${'★'.repeat(i + 1)}</span>`), i === 0 ? '각성 장비 2개' : `★${i} 장비 2개`, R(`${fmt(D.transcend.cost[i].scrolls)}개`), R(`${fmt(D.transcend.cost[i].gold)}베리 · ${fmt(D.transcend.core?.[i] ?? 0)}골드`), R(`×${mul} (+${Math.round((mul - 1) * 100)}%)`)])))}

    <h2 id="ego">에고소드</h2>
    <p>캐릭터가 <b>${fmtLevel(D.ego.unlock, "Lv ")}</b>에 닿으면 우편으로 <b>에고소드</b> 한 자루가 옵니다(캐릭터마다 한 번). 모든 직업이 끼는 무기이고, 처음 받을 때 이름을 지어 줍니다. 무기 자체에 <b>레벨(1~${D.ego.max})</b>이 있어 조건을 채우면 한 레벨씩 오릅니다. 실패는 없고, 조건이 모자라면 아무것도 빠지지 않습니다.</p>
    <p>${D.levelBands ? '무기 레벨은 아래 표의 캐릭터 성장 조건을 따릅니다.' : `무기 레벨은 <b>캐릭터 레벨을 넘지 못합니다</b>: 최대 무기 Lv = (캐릭터 Lv − 100) ÷ 4(내림, 최대 ${D.ego.max}).`} 레벨을 올릴 때마다 강화서·베리·골드·<b>에고 소울</b>·필드 재료와 함께 <b>각인</b>이 필요합니다. 각인은 에고소드를 가진 채(끼지 않고 <b>가방에 넣어 둬도</b> 됩니다) 레이드를 깨거나 몬스터를 쓰러뜨리면 무기에 쌓이는 기록이라 사고팔 수 없고, 레벨을 올리면 필요한 만큼만 빠지고 나머지는 남습니다. 10·20·30·40레벨과 49레벨에서는 더 무거운 <b>고비</b> 조건이 붙습니다.</p>
    <p>Lv1 공격력은 ${fmtLevel(150)} 티어 영웅 무기와 같고, Lv${D.ego.max}에 각성한 ${esc(D.ego.primal)}(초월 없음)과 같아집니다. 10레벨마다 모든 능력치가 +3씩 오르고, Lv${D.ego.max}에 전용 기술 <b>${esc(D.ego.skill.name)}</b>이 열립니다(${esc(D.ego.skill.desc)} 재사용 대기 ${D.ego.skill.cdSec}초). 에고소드는 강화·각성·초월·제련·합성·도감 등록을 할 수 없고, 거래·거래소·우편·창고·판매·버리기도 할 수 없습니다.</p>
    ${note(`1 → ${D.ego.max} 합계: 강화서 ${fmt(D.ego.total.scrolls)}개 · 베리 ${fmt(D.ego.total.gold)} · 골드 ${fmt(D.ego.total.core ?? 0)}${D.ego.soul ? ` · ${esc(D.ego.soul.name)} ${fmt(D.ego.soul.total)}개` : ''}`)}
    ${D.ego.soul ? `<p>${itemLink(D.ego.soul.id)}은 레이드를 깰 때마다 참가자 한 사람마다 정해진 수만큼 확정으로 받습니다(핫타임·이벤트 배율 없음, 거래 가능). 에고 패키지로 산 것은 귀속입니다. 예전 레이드 보스 재료는 에고소드에 쓰지 않고 명장 제작 등에 그대로 씁니다.</p>
    ${table(['레이드', { t: '클리어 1회', c: 'r' }], D.ego.soul.drops.map((d) => tr([islandLink(d.raid), R(`${fmt(d.qty)}개`)])))}` : ''}
    ${table([{ t: '무기 Lv', c: 'r' }, { t: '캐릭터 Lv', c: 'r' }, { t: '강화서', c: 'r' }, { t: '재화', c: 'r' }, '재료', '각인'], D.ego.levels.map((r) => tr([R(r.gate ? `<b>${r.lv} → ${r.lv + 1}</b>` : `${r.lv} → ${r.lv + 1}`), R(levelValue(r.charLv)), R(fmt(r.scrolls)), R(`${fmt(r.gold)}베리 · ${fmt(r.core ?? 0)}골드`), r.mats.map((m) => `${esc(m.name)} ${fmt(m.qty)}`).join(' · '), r.marks.map(esc).join(' · ')])))}
    <p><b>각성 에고</b>: Lv${D.ego.max} 뒤 한 번 더 깨울 수 있습니다(강화서 ${fmt(D.ego.awaken.scrolls)}개 · 베리 ${fmt(D.ego.awaken.gold)} · 골드 ${fmt(D.ego.awaken.core ?? 0)} · ${D.ego.awaken.mats.map((m) => `${esc(m.name)} ${fmt(m.qty)}`).join(' · ')} · 각인 ${D.ego.awaken.marks.map(esc).join(' · ')}). 겉모습이 한 단계 더 바뀌고 이름 뒤에 ✦가 붙으며 칭호와 서버 공지가 따릅니다. 능력치는 그대로입니다.</p>
    ${table([{ t: '무기 Lv', c: 'r' }, { t: '착용 공격력', c: 'r' }, { t: '모든 능력치', c: 'r' }], D.ego.stats.filter((s) => s.lv === 1 || s.lv % 5 === 0).map((s) => tr([R(s.lv), R(fmt(s.atk)), R(s.allStat ? `+${s.allStat}` : '—')])))}

    <h2 id="merge">합성</h2>
    <p>대장장이에게서 <b>같은 장비·같은 등급 세 개</b>를 합쳐 <b>한 등급 위 장비 한 개</b>로 바꿉니다. 영웅 장비를 전설로 합성하면 골드 ${fmt(D.constants.grades.epicMergeGold ?? 0)}가 듭니다. 강화 단계는 셋 중 가장 높은 것이 남습니다. ${esc(D.constants.grades.mergeCaps.text)}.</p>
    <p><b>일괄 합성</b>: 합성 탭에서 등급을 고르면 가방에 있는 그 등급 장비를 같은 장비끼리 세 개씩 한 번에 모두 합성합니다. 강화가 높은 장비가 결과로 남고 강화가 낮은 장비가 재료가 되며, 잠근 장비·착용 장비·거래 중인 장비는 빠집니다. 귀속 장비는 귀속 장비끼리 먼저 묶습니다. 합성으로 오른 장비는 같은 번에 다시 합치지 않습니다(다음 등급을 골라 한 번 더 누르면 됩니다).</p>
    <p class="muted small">등급별 기본값은 장비마다 다릅니다. 아이템 페이지의 등급별 수치와 <a href="#/drops#grades">장비 등급</a>을 보세요.</p>

    <h2 id="relics">유물</h2>
    <p><b>${fmtLevel(D.relics.level, "Lv ")}</b>부터 ESC 메뉴의 <b>유물</b> 창에서 ${esc(D.gems.name)}으로 유물을 뽑습니다(1회 ${D.relics.drawCost}개, 한 번에 ${D.relics.draws.map((n) => `${n}회`).join('·')}). 최대 <b>${D.relics.slots}개</b>를 장착하면 아래 능력치가 오릅니다. 유물은 가방 밖 보관함(최대 ${D.relics.cap}개)에 있고 거래·판매할 수 없습니다.</p>
    <p><b>대량 소환</b>(${D.relics.bulk.map((n) => `${n}회`).join('·')}): 소환하다 보관함이 차면 거기까지만 소환하고, 남은 회차는 ${esc(D.gems.name)}·소환권을 쓰지 않습니다. ${D.relics.draws.filter((n) => !D.relics.bulk.includes(n)).map((n) => `${n}회`).join('·')} 소환은 보관함에 그만큼 자리가 없으면 소환되지 않습니다.</p>
    <p><b>1번 칸은 계정 공용</b>: 1번 칸에 낀 유물은 같은 계정의 모든 캐릭터가 효과를 받습니다(${fmtLevel(D.relics.level, "Lv ")} 미만 캐릭터도). 1번 칸에 끼면 그 유물은 캐릭터 보관함을 떠나 계정에 있고, 이미 있던 1번 칸 유물은 끼는 캐릭터의 보관함으로 돌아옵니다. 빼면 뺀 캐릭터의 보관함으로 들어갑니다(끼고 빼기는 ${fmtLevel(D.relics.level, "Lv ")}부터).</p>
    <p><b>장착 프리셋</b>: 장착 칸 오른쪽 위의 프리셋 단추 ${D.relics.presets}개로 1·2·3번 칸 조합을 저장해 두고 한 번에 갈아 낍니다(캐릭터마다). 1번 공용 칸도 프리셋마다 바뀌고, 원래 있던 공용 칸 유물은 그 캐릭터 보관함으로 돌아옵니다. 공용 칸을 정하지 않은 프리셋이거나 다른 캐릭터가 넣은 공용 칸 유물이면 그대로 두고, 그새 합성 등으로 없어진 유물 칸은 비어서 낍니다. 어느 프리셋에든 들어 있는 유물은 합성 재료로 쓰이지 않습니다.</p>
    <p>필드 정예 몬스터를 잡으면 ${fmtLevel(D.relics.level, "Lv ")} 이상이면서 처치에 함께한 사람마다 <b>${spanPct(D.relics.eliteDrop)}</b> 확률로(정예 원종 레벨 기준, ${fmtLevel(D.relics.eliteDrop.fromLevel)} 미만 없음) 유물 1개가 보관함에 바로 들어옵니다(${D.relics.eliteDrop.grades.map((g) => `${esc(rarName(g.id))} ${pct(g.rate)}`).join(' · ')}). 보관함이 가득 차 있으면 나오지 않습니다.</p>
    <p><b>천장</b>: 캐릭터마다 ${D.relics.pity.map((t) => `마지막 ${esc(rarName(t.id))} 이상 뒤로 뽑은 횟수`).join('와 ')}를 셉니다(${esc(D.gems.name)}·유물 소환권, ${D.relics.draws.map((n) => `${n}회`).join('·')} 뽑기 모두 회차마다 1). ${D.relics.pity.map((t) => `<b>${t.at}번째</b> 뽑기는 <span class="rar-${t.id}">${esc(rarName(t.id))}</span> 이상 확정`).join(', ')}이고(둘이 겹치면 높은 쪽), 확정 회차의 등급은 그 이상 등급끼리 원래 확률 비율대로 정해집니다(${D.relics.pity.map((t) => `${esc(rarName(t.id))} 확정: ${t.grades.map((g) => `${esc(rarName(g.id))} ${pct(g.rate)}`).join(' · ')}`).join(' / ')}). ${esc(rarName('epic'))} 이상이 나오면 ${esc(rarName('epic'))} 횟수를, ${esc(rarName('legendary'))} 이상이 나오면 두 횟수를 모두 처음부터 셉니다. 합성·정예 몬스터 드랍은 세지 않습니다. 진행은 유물 창 소환 띠에 보입니다. 천장이 생기기 전(2026-10-07)에 뽑은 횟수도 소급합니다: 그 뒤 처음 접속할 때 밀린 만큼 전설·영웅 유물을 한 번 넣어 드립니다(뽑은 횟수는 보관함 유물 수로 추정).</p>
    <p><b>전설 유물 확정권</b>(루비 상점 「유물 패키지」): ${fmtLevel(D.relics.level, "Lv ")}부터 가방에서 사용하면 <span class="rar-legendary">${esc(rarName('legendary'))}</span> 유물 1개(종류 무작위)를 바로 얻습니다. 뽑기가 아니라서 천장 횟수에는 들어가지 않고, 보관함이 가득 차 있으면 쓸 수 없습니다. 거래·판매할 수 없습니다.</p>
    <div class="grid g2">
      <div class="card">
        <h3>등급 · 뽑기 · 합성 확률</h3>
        ${table(['등급', { t: '뽑기', c: 'r' }, { t: '배율', c: 'r' }, { t: `합성 성공(${D.relics.mergeCount}개 → 다음 등급)`, c: 'r' }], D.relics.grades.map((g) => tr([`<span class="rar-${g.id}">${esc(rarName(g.id))}</span>`, R(pct(g.rate)), R(`×${g.mul}`), R(g.merge === null ? '—' : pct(g.merge))])))}
        <p class="muted small" style="margin-top:8px">합성은 잠금·장착하지 않았고 어느 프리셋에도 없는 <b>같은 등급 ${D.relics.mergeCount}개</b>를 씁니다. 실패하면 같은 등급 1개(무작위 종류)를 돌려받습니다. <b>일괄 합성</b>은 고른 등급까지 낮은 등급부터 ${D.relics.mergeCount}개씩 계속 합성하고, 성공해 오른 유물은 다음 등급 재료가 됩니다. 전설·유니크를 얻으면 서버 전체에 알립니다.${D.relics.mergeUnique ? ` <b>유니크 합성</b>: 같은 조건의 <span class="rar-unique">${esc(rarName('unique'))}</span> 유물 ${D.relics.mergeUnique}개를 합치면 원하는 종류·특수 효과의 유니크 1개가 확정으로 나옵니다(서버 알림 없음).` : ''}</p>
        <p class="muted small"><b>합성 천장</b>: ${D.relics.mergePity.map((t) => `<span class="rar-${t.id}">${esc(rarName(t.id))}</span> 합성은 실패할 때마다 다음 성공 확률 +${t.step}%p(${t.sure}번 실패하면 다음은 확정)`).join(', ')}. 성공하면 처음 확률로 돌아가고, 실패 횟수는 캐릭터마다 등급별로 셉니다. 천장이 생기기 전(2026-10-11)의 합성은 기록이 없어, 그 뒤 처음 접속할 때 보관함 유물 수로 마지막 성공 뒤 실패 횟수를 추정해 한 번 넣습니다.</p>
      </div>
      <div class="card">
        <h3>유니크 특수 효과</h3>
        <p class="small">유니크 유물은 기본 능력치에 더해 아래 중 하나가 무작위로 붙습니다(유니크 합성은 고른 효과). 같은 효과를 둘 이상 껴도 하나만 칩니다.</p>
        <ul class="plain small">${D.relics.specials.map((s) => `<li><b>${esc(s.name)}</b> — ${esc(s.desc)}</li>`).join('')}</ul>
      </div>
    </div>
    <h3>종류별 능력치 (등급마다)</h3>
    ${table(['유물', '능력치', ...D.relics.grades.map((g) => ({ t: `<span class="rar-${g.id}">${esc(rarName(g.id))}</span>`, c: 'r' }))], D.relics.types.map((t) => tr([esc(t.name), esc(t.stat), ...t.values.map((v) => R(`+${v}${t.unit}`))])))}
    <p class="muted small" style="margin-top:8px">공격력은 물리·마법 공격력에 모두 곱합니다. 공격 속도는 기본 공격 재사용 대기를 줄입니다. 다중 사격은 투사체 직업이면 기본 공격 투사체가 한 발 더 나가고, 근접 직업이면 기본 공격을 한 번 더 휘두릅니다. 장착 유물을 모두 더해도 공격 속도는 +${D.relics.fxCap.aspdPct}%, 스킬 재사용 대기 감소(가속 포함)는 −${D.relics.fxCap.cdrPct}%까지만 칩니다. 경험치 유물은 <a href="#/growth#exp-bonus">경험치 배율</a>에 더하고, 베리 유물은 몬스터를 잡을 때 받는 베리에만 붙습니다(상점 판매가는 그대로).</p>

    ${runesSection()}

    <h2 id="codex">도감</h2>
    <p><b>${fmtLevel(D.codex.level, "Lv ")}</b>부터 ESC 메뉴의 <b>도감</b> 창에서 가방에 든 <a href="#/drops#raid-sets">레이드 장비</a>를 등록합니다. 등록한 장비는 가방에서 <b>사라지고</b>, 같은 종류는 한 번만 등록합니다(강화·제련 단계는 상관없음). 도감은 <b>계정 공용</b>이라 같은 계정의 모든 캐릭터가 효과를 받습니다(${fmtLevel(D.codex.level, "Lv ")} 미만 캐릭터도).</p>
    <p>칸 하나마다 <b>${esc(D.codex.perItem)}</b>이고, 레이드마다 부위 무리(무기 · 갑옷·목걸이 · 보조 장비)를 다 채우면 완성 보너스가 붙습니다. 무기는 <b>자기 직업 무기 1종</b>만 등록하고 효과도 그것만 셉니다(다른 직업 무기는 그 직업 캐릭터가 셉니다. 레이드 무기가 없는 대장장이는 아무 직업 무기 1종). ${D.codex.total}칸을 모두 채우면 <b>${D.codex.full.map(esc).join(' · ')}</b>입니다. 최종 공격력은 물리·마법 공격력에 곱하고, 공격 속도·재사용 대기 감소는 유물과 합쳐 같은 상한까지만 칩니다.</p>
    ${note('다른 캐릭터에게서 넘어온 장비(1:1 거래 · 거래소 구매 · 편지 첨부 · 길드 창고 꺼내기)와 귀속 장비, 초월한 장비는 등록할 수 없습니다. 같은 계정 캐릭터끼리의 거래·거래소·계정 창고는 괜찮습니다. 거래로 받은 장비는 툴팁에 표시됩니다.')}
    ${table(['레이드', '무리', '장비', { t: '완성 보너스', c: 'r' }], D.codex.sets.flatMap((s) => s.groups.map((g, i) => tr([i === 0 ? `<b>${esc(s.raidName)}</b><br><span class="muted small">${fmtLevel(s.reqLevel, "Lv ")}</span>` : '', esc(g.name), g.items.map((id) => itemLink(id)).join(' '), R(esc(g.bonus))]))))}
    <h3>장비 조건 목표</h3>
    <p>기본 도감과 별개로, 같은 장비 하나가 목표의 강화·초월 조건을 모두 채우면 등록할 수 있습니다. 목표마다 한 번씩 등록하며, 등록한 장비는 사라지고 계정 공용 효과가 더해집니다. 이 목표에는 초월한 장비도 등록할 수 있습니다.</p>
    ${conditionTable(D.codex.conditions)}
    ${D.codex.gear ? gearCodexSection(D.codex.gear) : ''}

    <h2 id="sunken-trace">침몰의 흔적</h2>
    <p><b>${fmtLevel(trace.level, "Lv ")}</b>부터 ESC 메뉴의 <b>침몰의 흔적</b> 창을 엽니다. 계정 공용 판은 <b>${trace.board.slotCount}칸</b>이며, 기본 <b>${trace.board.baseSelectionLimit}칸</b>까지 선택합니다. 첫 판은 ${trace.board.initialBoardFree ? '무료' : `갱신 비용(${costText(trace.board.refreshCost) || '무료'})으로 생성`}입니다. 유품과 ${itemLink('memory_ember')}를 얻을 수 있습니다.</p>
    <p><b>고른 칸과 관계없이 판 전체에서 한 칸이 뽑힙니다.</b> 고른 칸이 뽑히면 그 칸의 보상을 받고, 아니면 비용만 씁니다. 같은 보상이 여러 칸에 있어도 뽑힌 칸을 골랐는지로 정합니다.</p>
    <p>먼저 판에 있는 성급 중 하나를 아래 비중으로 뽑고(판에 없는 성급은 뺍니다), 그 성급의 칸 중 하나를 같은 확률로 뽑습니다. <b>칸 성급은 초월 별과 다르며</b>, 기억의 불씨 수량에 성급 단서가 있으면 즉시 보입니다. 그 밖의 칸은 식별할 수 있습니다. 식별은 판마다 <b>${trace.identify}번</b>이고, 새 판으로 바꾸면 선택·식별이 초기화됩니다.</p>
    ${trace.drawMass ? table(['선택', ...trace.starRules.map(s => ({ t: s.star + '성 비중', c: 'r' }))], Object.entries(trace.drawMass).map(([n, rows]) => tr([n + '칸', ...rows.map(s => R(fmt(s.drawMassWeight)))]))) : table(['칸 성급', '추첨 비중'], trace.starRules.map(s => tr([s.star + '성', R(fmt(s.drawMassWeight))])))}
    ${trace.hints?.length ? table(['기억의 불씨', '공개되는 칸 성급'], trace.hints.map(h => tr([h.reward.qty + '개', h.star + '성']))) : ''}
    <h3>비용</h3>
    ${table(['선택 칸 수', '추첨 비용'], Object.entries(trace.board.drawCost).map(([n, cost]) => tr([`${n}칸`, costText(cost) || '무료'])))}
    <p>판 갱신: <b>${costText(trace.board.refreshCost) || '무료'}</b>. 추첨해도 판은 그대로이며, 다시 추첨할 때마다 비용이 듭니다.</p>
    ${trace.drawMass ? '<p>신규 선택권은 기본 칸을 넘겨 고른 칸마다 1장을 씁니다. 구 선택권은 추가 2칸까지 한 번에 1장을 씁니다.</p>' : trace.extraPicks.map((p) => `<p>추가 선택권으로 기본 상한보다 <b>${p.extraSlots}칸</b> 더 고를 수 있습니다. 기본 상한을 넘겨 추첨할 때 <b>${p.unitsPerDraw}회</b>를 쓰며, 기본 상한 안에서 고르면 쓰지 않습니다.</p>`).join('')}
    <h3>유품 목록</h3>
    ${table(['묶음', '유품'], trace.relics.map((r) => tr([esc(trace.themes[r.theme]), itemLink(r.itemId)])))}
    <p>유품은 장착하지 않는 계정 귀속 수집품입니다. 같은 계정 창고에 보관할 수 있으며, 대장장이에게서 강화·각성·초월한 뒤 아래 목표에 등록합니다.</p>
    <h3>유품 등록 목표</h3>
    <p>같은 유품 하나가 강화·초월 조건을 모두 채워야 합니다. 목표마다 한 번씩 등록하며, 등록한 유품은 사라집니다. 등록 효과는 도감 효과에 더해져 계정의 모든 캐릭터가 받습니다.</p>
    ${conditionTable(trace.collection)}

    <h2 id="fade">페이드</h2>
    <p>계정 캐릭터들의 ${D.levelBands ? '성장 칸을' : '레벨을'} 모두 더한 뒤 <b>가장 높은 캐릭터 하나</b>의 ${D.levelBands ? '성장 칸을' : '레벨을'} 뺀 값이 <b>${D.codex.fade.step}</b> 오를 때마다 최종 공격력 <b>+${D.codex.fade.stepPct}%</b>, 최대 <b>+${D.codex.fade.max}%</b>입니다. 계정의 모든 캐릭터가 같은 값을 받고, 다른 캐릭터가 레벨을 올리면 바로 반영됩니다. 능력치 창의 <b>계정 보너스</b>와 도감 창에서 지금 값과 다음 단계까지 남은 ${D.levelBands ? '성장 칸을' : '레벨을'} 볼 수 있습니다.</p>
    <p class="muted small">예: ${D.levelBands ? '성장 300 · 250 · 150칸' : 'Lv 300 · 250 · 150'} 캐릭터가 있으면 250 + 150 = 400 → 최종 공격력 +${4 * D.codex.fade.stepPct}%.</p>

    <h2 id="pets">펫</h2>
    <p><b>${fmtLevel(D.pets.level, "Lv ")}</b>부터 ESC 메뉴의 <b>펫</b> 창을 씁니다. 펫·소환 레벨·주머니(소라고둥·펫 간식·선택권)는 <b>계정 공용</b>이라 같은 계정의 모든 캐릭터가 장착 펫 효과를 받습니다. ${itemLink('pet_shell')} · ${itemLink('pet_snack')} · 펫 선택권은 가방에 귀속 아이템으로 들어오고, 펫 창을 열면 계정 주머니로 옮겨집니다.</p>
    <p>장착 펫(최대 <b>${D.pets.slots}칸</b>, 가진 펫 레벨 합 ${D.pets.slotUnlock.slice(1).join(' · ')}에 칸이 열림)마다 <b>최종 공격력 × (1 + 펫 공격력%)</b> — 다른 효과를 모두 더한 뒤에 <b>곱합니다</b>. ${esc(D.pets.grades.find((g) => g.id === 'unique').name)} 펫은 Lv1부터 +${D.pets.grades.find((g) => g.id === 'unique').atk[0]}%이고 특수 능력이 둘 붙습니다. 특수 능력은 전투 효과뿐이고 유물과 같은 상한을 받습니다.</p>
    ${petColTop ? `<p><b>도감 보너스</b>: 가진 펫 레벨의 합(도감 레벨 — 장착하지 않은 펫도 셉니다)이 ${petCol[0].level} 오를 때마다 <b>최종 공격력 +${petCol[0].atkPct}%</b>, 최대 <b>+${petColTop.atkPct}%</b>(도감 레벨 ${petColTop.level} = 펫 ${D.pets.list.length}마리 모두 Lv${Math.round(petColTop.level / D.pets.list.length)})입니다. 장착과 상관없이 받고, 장착 펫 배율과 따로 곱합니다.</p>` : ''}
    <ul>
      <li>소환: 소라고둥 1개 = 1회(${D.pets.drawCounts.join(' · ')}회). 소라고둥이 모자란 회차는 젬 ${D.pets.drawGems}개로 대신 소환합니다(소라고둥 먼저, 확률 같음). 등급은 소환 레벨 확률표, 같은 등급 안의 펫은 모두 같은 확률입니다. 누적 소환 횟수로 소환 레벨이 오르고(최대 Lv${D.pets.summonMax}, ${fmt(D.pets.summonAt[D.pets.summonMax - 1])}회), 레벨 보상으로 선택권을 받습니다: ${D.pets.milestones.map((m) => `Lv${m.level} ${esc(m.grade)}`).join(' · ')}.</li>
      <li>${esc(D.pets.pityText)}</li>
      <li>레벨: 펫 간식으로 올립니다(최대 Lv${D.pets.maxLevel}, Lv1→${D.pets.maxLevel} 합 ${fmt(D.pets.snackTotal)}개). Lv${D.pets.breakLevels.join(' · Lv')}에서 다음 레벨로 갈 때는 그 펫 조각(돌파)이 듭니다. 돌파에 더 필요 없는 조각은 등급별 펫 간식으로 바뀝니다.</li>
      <li>매일 보급(계정 하루 한 번): 소라고둥 ${D.pets.daily.shells}개 · 펫 간식 ${D.pets.daily.snacks}개. 접속 이벤트와 시즌 보물 교환소에서도 받습니다.</li>
    </ul>
    ${table(['등급', { t: '최종 공격력', c: 'r' }, { t: '돌파 조각', c: 'r' }, { t: '남는 조각 → 간식', c: 'r' }], D.pets.grades.map((g) => tr([`<b class="rar-${g.id}">${esc(g.name)}</b>`, R(`+${g.atk[0]}% → +${g.atk[1]}%`), R(g.breakFrags.join(' · ')), R(fmt(g.extraSnacks))])))}
    ${table(['소환 Lv', ...D.pets.grades.map((g) => ({ t: esc(g.name), c: 'r' }))], D.pets.rates.map((row, i) => tr([`Lv${i + 1}<span class="muted small"> · ${fmt(D.pets.summonAt[i])}회</span>`, ...row.map((v) => R(`${v}%`))])))}
    ${table(['펫', '등급', '특수 능력'], D.pets.list.map((p) => tr([`<b>${esc(p.name)}</b><div class="muted small">${esc(p.desc)}</div>`, `<span class="rar-${p.grade}">${esc(D.pets.grades.find((g) => g.id === p.grade).name)}</span>`, p.specials.map(esc).join('<br>') || '<span class="muted">-</span>'])))}

    ${seasonSection()}

    ${voyageSection()}

    <h2 id="scroll">${itemLink(D.scrolls.id)} 얻는 곳</h2>
    <ul class="plain">
      <li>필드 몬스터마다 강화서가 떨어질 확률과 수량이 다릅니다. 몬스터 이름을 누르면 확인할 수 있습니다.</li>
      <li>${esc(D.infinite.name)}: 보스 웨이브(${D.scrolls.infinite.bossEvery}웨이브마다) 클리어 때 ${D.scrolls.infinite.perBoss}장 × (웨이브 ÷ ${D.scrolls.infinite.bossEvery}).</li>
      <li>일일 던전: ${D.scrolls.dungeons.map((d) => `${esc(d.name)} 최종 보스 ${d.min}~${d.max}장(입장 파티 평균 레벨)`).join(' · ')}.</li>
      ${D.scrolls.raids.length ? `<li>레이드 클리어 고정 보상: ${D.scrolls.raids.map((r) => `${esc(r.name)} ${r.qty}장`).join(' · ')}.</li>` : ''}
      <li>필드 보스 원정 보상(기여 지분 이상).</li>
      <li>상점에서는 팔지 않습니다.</li>
    </ul>

    ${titlesSection()}`;
}
/** 경험치 배율: 모든 보너스를 더한다(rewardExpMul). 붙는 보상 · 안 붙는 보상 · 운영자 확률 이벤트 */
function expBonusSection() {
  const x = D.expBonus;
  const g = D.guildShop.buffs.find((b) => b.id === 'exp');
  const relicExp = D.relics.types.find((t) => t.id === 'exp');
  const bsExp = D.blacksmith.buff.list.filter((b) => b.kind === 'exp');
  const lvDg = D.dungeons.list.find((d) => d.kind === 'levelup');
  const example = 1 + (x.hourly.mul - 1) + (x.feed.mul - 1) + x.supporter;
  const ev = x.rateEvents;
  const rows = [
    tr(['<b>정각 이벤트</b>', R(`+${pct(x.hourly.mul - 1)}`), `매시 정각부터 ${x.hourly.minutes}분(한국 시간), 서버 전체. 시작·5분 전·끝에 공지가 나옵니다.`]),
    tr(['<b>핫타임</b>', R(`+${pct(x.hot.expMul - 1)}`), `평일 ${x.hot.weekdayFrom}~${x.hot.weekdayTo}시, 주말(토·일) 하루 종일(한국 시간), 서버 전체. 같은 시간 동안 드랍 확률도 ${fmt(x.hot.dropMul)}배(앱솔루트 장비·레이드 보스 재료 제외)입니다.`]),
    tr(['<b>운영자 경험치 이벤트</b>', R(`+(배율 − 1), 최대 ×${ev.mulMax}`), `운영자가 여는 기간 이벤트(최대 ${ev.minutesMax / 60}시간), 서버 전체. 정각 이벤트와 겹치면 둘 다 더합니다.`]),
    tr([itemLink(x.feed.id), R(`+${pct(x.feed.mul - 1)}`), `1개에 ${x.feed.minutes}분, 겹쳐 쓰면 시간이 더해집니다(최대 ${x.feed.maxMinutes / 60}시간). 캐릭터마다 따로이고, 접속해 있는 동안만 줄며 쓰러져도 남습니다.`]),
    tr(['<b>모험가 월정액</b>', R(`+${pct(x.supporter)}`), '구독 중인 계정의 모든 캐릭터(<a href="#/drops#cash-shop">루비 상점</a>)']),
    tr(['<b>서버 축복</b>', R(`+${pct(x.blessing.bonus)}`), `누군가 루비 상점에서 사면 서버 전체에 ${x.blessing.minutes / 60}시간(남은 시간 최대 ${x.blessing.maxMinutes / 60}시간까지 쌓임)`]),
    ...(g ? [tr([`<b>${esc(g.name)}</b>`, R(`+${g.pct}%`), `<a href="#/world#guild-shop">길드 상점</a>에서 사면 길드원 전체에 ${D.guildShop.buffHours}시간`])] : []),
    ...bsExp.map((b) => tr([`<b>${esc(b.name)}</b>`, R(`+${b.pct}%`), `플레이어 대장장이의 <a href="#/classes/${esc(D.blacksmith.id)}#buff">장비 손질</a>, ${b.min}분`])),
    ...(relicExp ? [tr([`<b>${esc(relicExp.name)}</b>`, R(`+${relicExp.values[0]}~${relicExp.values[relicExp.values.length - 1]}%`), '<a href="#/growth#relics">유물</a>을 낀 캐릭터(1번 칸이면 계정의 모든 캐릭터). 여럿 끼면 모두 더합니다.'])] : []),
  ];
  return `
    <h2 id="exp-bonus">경험치 배율</h2>
    <p>아래 보너스는 서로 곱하지 않고 <b>더합니다</b>: 배율 = 1 + 보너스 합. 예를 들어 정각 이벤트 중에 사료와 모험가 월정액이 함께 붙으면 ×${fmt(example)}입니다. 지금 붙는 합산 배율은 경험치 바에 보입니다.</p>
    ${table(['보너스', { t: '더하는 값', c: 'r' }, '조건·기간'], rows)}
    <ul class="plain small" style="margin-top:12px">
      <li>자신보다 강한 몬스터의 기본 처치 경험치는 내 레벨 같은 등급 몬스터의 최대 ${fmt(D.constants.higherMobXpCap)}배입니다. 파티 분배와 보너스는 그 뒤에 적용합니다.</li>
      <li><b>붙는 보상</b>: 몬스터 처치 · 레이드 클리어 · 필드 보스 원정 경험치.</li>
      <li><b>붙지 않는 보상</b>: 퀘스트 보상 · ${esc(lvDg?.name ?? '레벨업 던전')} · <a href="#/world#tavern">선술집 의뢰</a>.</li>
      ${huntBonusNames().length ? `<li>고레벨 사냥터의 ${huntBonusNames().join('·')} 보너스도 처치 경험치 배율에 더합니다.</li>` : ''}
      <li>운영자 확률 이벤트에는 경험치 말고도 ${ev.kinds.filter((k) => k.id !== 'exp').map((k) => esc(k.label)).join(' · ')} 배율이 있습니다. 확률은 배율만큼 곱하되 100%를 넘지 않고, 불운 보정(천장)은 곱하지 않습니다. 핫타임 드랍 배율은 운영자 드랍 이벤트와 곱하고, 전리품·장비 등급 말고도 젬·유물·태초의 검 같은 드랍 확률에 모두 붙습니다(앱솔루트 장비·레이드 보스 재료 제외 · 무료 루비는 핫타임 드랍 배율 적용). 운영자 이벤트는 서버가 다시 켜지면 끝나고, 정각 이벤트·핫타임은 다시 켜진 서버가 그 시간대 안이면 남은 시간만큼 다시 켭니다.</li>
    </ul>`;
}
/** 칭호: 이름 장식(능력치 없음). 얻는 법은 build.ts가 정의에서 만든다 */
function titlesSection() {
  return `
    <h2 id="titles">칭호</h2>
    <p>칭호는 능력치 효과가 없는 이름 장식입니다. 가진 칭호 중 하나를 스탯 창에서 골라 달거나 뗍니다. 달고 있는 칭호는 이름표, 채팅(<b>[칭호]이름</b>), 접속자 목록, 장비 보기에 보입니다. 서버 최초 칭호는 처음 달성한 사람(파티)에게만 나갑니다.</p>
    ${table(['칭호', '얻는 법', '설명'], D.titles.map((t) => tr([`<b style="color:${esc(t.color)}">${esc(t.name)}</b>`, esc(t.how), `<span class="small">${esc(t.desc)}</span>`])))}`;
}
function enhGradeOptions() {
  return D.enhance.byGrade.map((g) => `<option value="${esc(g.id)}" ${g.id === growthState.grade ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
}
function enhanceTable() {
  const grade = D.enhance.byGrade.find((g) => g.id === growthState.grade) ?? D.enhance.byGrade[0];
  const extra = grade.steps.map((row) => costText(row.extra));
  const hasExtra = extra.some(Boolean);
  let cumA = 0, cumG = 0, cumS = 0;
  const prev = { a: 0, g: 0, s: 0 };
  const rows = D.enhance.steps.map((e, i) => {
    const p = e.rate / 100;
    const { gold: cost, scrolls } = grade.steps[i];
    const drop = e.failTo < e.from;
    // 한 단계 올리는 기대 비용: 실패해 내려가면 아래 단계를 다시 올려야 한다
    const a = drop ? (1 + (1 - p) * prev.a) / p : 1 / p;
    const g = drop ? (cost + (1 - p) * prev.g) / p : cost / p;
    const s = drop ? (scrolls + (1 - p) * prev.s) / p : scrolls / p;
    prev.a = a; prev.g = g; prev.s = s;
    cumA += a; cumG += g; cumS += s;
    return tr([R(`+${e.from} → +${e.to}`), R(`${e.rate}%`), e.failTo === e.from ? '유지' : `<span style="color:var(--bad)">+${e.failTo}로 하락</span>`, R(fmt(cost)), R(scrolls), ...(hasExtra ? [extra[i] || '—'] : []), R(fmt(Math.round(cumA * 10) / 10)), R(fmt(Math.round(cumG))), R(fmt(Math.round(cumS * 10) / 10))]);
  });
  return table([{ t: '단계', c: 'r' }, { t: '성공률', c: 'r' }, '실패하면', { t: '1회 베리', c: 'r' }, { t: '강화서', c: 'r' }, ...(hasExtra ? ['추가 비용'] : []), { t: '누적 기대 시도', c: 'r' }, { t: '누적 기대 베리', c: 'r' }, { t: '누적 기대 강화서', c: 'r' }], rows);
}
function bindGrowth() {
  document.getElementById('enh-tier').addEventListener('input', (e) => { growthState.grade = e.target.value; document.getElementById('enh-table').innerHTML = enhanceTable(); });
  const jump = document.getElementById('exp-jump');
  jump.addEventListener('input', () => {
    const lv = inputLevel(jump.value);
    document.querySelector('#exp-wrap tr.hl')?.classList.remove('hl');
    const row = document.getElementById(`lv-${lv}`);
    growthState.level = lv;
    if (!row) return;
    row.classList.add('hl');
    const wrap = document.getElementById('exp-wrap');
    wrap.scrollTop = row.offsetTop - wrap.clientHeight / 2;
  });
}

function notFound() {
  return `${head('찾을 수 없음')}<div class="empty-state">이 문서가 없습니다. <a href="#/">홈으로</a></div>`;
}

// ── 검색 ──
// 이름(초성 포함)·설명·문서 본문을 한 색인에서 찾는다. 공백·기호는 무시한다(예: "크라켄송곳니", "ㅋㄹㅋ", "불운보정").
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const FOLD_SKIP = /[\s·•,.()[\]'"‘’“”:/_~-]/;
/** 검색용으로 접는다: 공백·기호를 빼고 소문자로(cho면 한글 음절을 초성으로). idx[i] = 접은 i번째 글자의 원래 위치 */
function fold(s, cho = false) {
  let t = '';
  const idx = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (FOLD_SKIP.test(ch)) continue;
    const c = ch.charCodeAt(0);
    t += cho && c >= 0xac00 && c <= 0xd7a3 ? CHO[Math.floor((c - 0xac00) / 588)] : ch.toLowerCase();
    idx.push(i);
  }
  return { t, idx };
}
const isChoQuery = (t) => /^[ㄱ-ㅎ]+$/.test(t);
/** 접은 문자열에서 질의가 걸리는 원래 구간 [시작, 끝) */
function span(f, q) {
  const at = f.t.indexOf(q);
  return at < 0 ? null : [f.idx[at], f.idx[at + q.length - 1] + 1];
}
/** 이름 하나가 질의에 맞는지(목록 거르기용) */
function nameMatches(name, raw) {
  const q = fold(raw).t;
  return !q || fold(name, isChoQuery(q)).t.includes(q);
}
function hl(s, sp) {
  return sp ? `${esc(s.slice(0, sp[0]))}<mark>${esc(s.slice(sp[0], sp[1]))}</mark>${esc(s.slice(sp[1]))}` : esc(s);
}
function snippet(s, sp) {
  const a = Math.max(0, sp[0] - 28);
  const b = Math.min(s.length, sp[1] + 60);
  return `${a ? '…' : ''}${hl(s.slice(a, b), [sp[0] - a, sp[1] - a])}${b < s.length ? '…' : ''}`;
}

/** 페이지 본문을 h2 단위 절로 나눈다(카드 안 h2 제외). 절 제목에 id를 붙이고 [{id, title, text}]를 돌려준다 */
function sectionize(root) {
  const out = [{ id: '', title: '', text: '' }];
  let n = 0;
  for (const el of root.children) {
    if (el.tagName === 'H2') {
      el.id ||= `sec-${n}`;
      n++;
      out.push({ id: el.id, title: el.textContent.trim(), text: '' });
    } else if (!el.classList.contains('page-head') && !el.classList.contains('toc')) out[out.length - 1].text += textOf(el);
  }
  for (const s of out) s.text = s.text.replace(/\s+/g, ' ').trim();
  return out;
}
/** 표 칸·목록 항목 사이에 공백을 넣어 읽은 본문(textContent는 칸끼리 붙여 버린다) */
function textOf(root) {
  const w = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let s = ' ';
  for (let n = w.currentNode; n; n = w.nextNode()) s += n.nodeType === Node.TEXT_NODE ? n.nodeValue : /^(TD|TH|LI|P|DIV|BR|TR|DT|DD|H3)$/.test(n.tagName) ? ' ' : '';
  return s;
}

const GROUPS = ['문서', '직업', '대장장이', '숙련도', '제련 옵션', '전직', '스킬', '소환수', '노래', '아이템', '몬스터', '지역', '레이드', '퀘스트', 'NPC', '콘텐츠', '업데이트'];
let searchIndex = [];
function buildSearch() {
  const ph = (name) => `<span class="ico sm ph">${icon(name)}</span>`;
  const entries = [];
  const add = (group, name, href, kind, iconHtml, text = '', keys = '', cls = '') => entries.push({ group, name, href, kind, icon: iconHtml, text, cls, keys: fold(keys).t, nameF: fold(name), nameC: fold(name, true), textF: fold(text) });
  for (const [page, fn] of [['damage', pageDamage], ['drops', pageDrops], ['growth', pageGrowth], ['classes', pageClasses], ['world', pageWorld], ...(D.lanes ? [['lanes', pageLanes]] : []), ...(D.hills ? [['hills', pageHills]] : []), ...(D.homes ? [['homes', pageHomes]] : [])]) {
    const body = new DOMParser().parseFromString(`<body>${fn()}</body>`, 'text/html').body;
    for (const s of sectionize(body)) add('문서', s.title || TITLES[page], s.id ? `#/${page}#${s.id}` : `#/${page}`, TITLES[page], ph('scroll-text'), s.text, TITLES[page]);
  }
  add('문서', TITLES.feedback, '#/feedback', '익명 의견 남기기', ph('message-square'), '버그 제보 건의 밸런스 의견 위키 오류', '피드백 게시판 건의 버그 제보 문의');
  add('문서', TITLES.guide, '#/guide', '레벨마다 갈 사냥터 · 열리는 콘텐츠', ph('map'), D.unlocks.map((u) => `${fmtLevel(u.level)} ${u.name}`).join(' · '), '길잡이 가이드 공략 초보 뉴비 처음 육성 순서 사냥터 레벨업 어디서');
  add('문서', TITLES.news, '#/news', `최근 패치노트 ${D.news.length}개`, ph('scroll-text'), D.news.map((n) => `${n.version} ${n.title}`).join(' · '), '업데이트 패치 패치노트 소식 공지 새소식');
  for (const n of D.news) add('업데이트', `${n.version} ${n.title}`, `#/news#${n.id}`, `패치노트 · ${n.date}`, ph('scroll-text'), [...n.summary, ...n.sections.flatMap((s) => s.items)].join(' · '), '업데이트 패치 패치노트');
  const vg = D.village;
  add('콘텐츠', '폭죽놀이', '#/world#village', `${vg.name} · 매일 ${vg.fireworks.hourKst}시(한국 시간) · ${vg.fireworks.durationMin}분`, ph('flame'), '해변 앞바다 폭죽놀이 보기', '폭죽 불꽃놀이 불꽃 fireworks 밤 해변 11시 하트 무지개 분수 혜성 피날레');
  add('콘텐츠', '날씨', '#/world#village-weather', `${vg.weather.island} · ${vg.weather.slotMin}분마다 ${vg.weather.kinds.map((k) => k.name).join('·')} · 밤의 ${vg.weather.lanternPct}%는 풍등`, ph('sparkles'), '눈 꽃비 풍등 밤 별 은하수 달 별똥별', '날씨 weather 눈 snow 꽃비 꽃잎 벚꽃 풍등 등불 lantern 밤하늘 별 은하수 달 별똥별 유성 낭만');
  add('콘텐츠', '체스', '#/world#village', `${vg.name} · 탁자 ${vg.chess.tables}개 · ${vg.chess.clockMin}분 + 한 수 ${vg.chess.incSec}초`, ph('gamepad-2'), '모험가와 대국 컴퓨터와 대국 관전 훈수', '체스 chess 보드게임 미니게임 탁자 훈수');
  add('콘텐츠', '오목', '#/world#village', `${vg.name} · ${vg.omok.size}×${vg.omok.size} · 한 수 ${vg.omok.turnSec}초`, ph('gamepad-2'), '정확히 다섯 흑 삼삼 금지', '오목 omok 바둑 보드게임 미니게임');
  add('콘텐츠', '치장 뽑기', '#/drops#cos-gacha', `1회 ${D.cosGacha.ruby.one}루비 · ${D.cosGacha.multi}회 ${D.cosGacha.ruby.multi}루비 · 천장 ${D.cosGacha.pity}회`, ph('gem'), D.cosGacha.seasons.map((s) => `${s.name} ${s.prizes.filter((p) => p.cosmeticId).map((p) => p.name).join(' ')}`).join(' · '), '치장 뽑기 가챠 gacha 뽑기권 꾸미기 천장 코스튬 확률');
  add('콘텐츠', '할로윈 사탕 모으기', '#/drops#halloween', `할로윈 사탕 교환소 · 보상 ${D.halloween.shop.length}가지`, ph('sparkles'), D.halloween.name, '할로윈 halloween 사탕 캔디 이벤트 교환소 박쥐 날개 사탕 도둑 잭오랜턴 보물');
  for (const s of D.halloween.shop) if (s.treasure) add('콘텐츠', s.treasure.name, '#/drops#halloween', `보물 · 할로윈 사탕 교환소 · 사탕 ${fmt(s.candy)}개 · ${s.limit}단계 ${s.treasure.max}`, ph('gem'), s.treasure.desc, '보물 할로윈 사탕 교환소 호박 등불');
  add('콘텐츠', '캐릭터 칸 늘리기', '#/drops#gems', `기본 ${D.charSlots.base}칸 · ${D.gems.name} ${D.charSlots.gems}개로 1칸 · 최대 ${D.charSlots.buyMax}번`, ph('gem'), '캐릭터 선택 화면 칸 늘리기', '캐릭터 슬롯 칸 추가 부캐 캐릭터 생성 자리');
  add('콘텐츠', '농장 트랙터', '#/world#life', `${fmt(D.tractor.price)} 베리 · 이동 속도 ×${D.tractor.speedMul} · 지나가며 수확`, ph('sparkles'), tractorVillages().join(' · '), `트랙터 tractor 농장 탈것 경적 뒷자리${D.homes ? ' 마당' : ''}`);
  add('콘텐츠', '레이드로 이끄는 곁가지 퀘스트', '#/world#quest-lines', '심연의 원정대 · 성역 토벌 의뢰', ph('scroll-text'), [D.questLines.raidCall, ...D.questLines.bountyRaid, ...D.questLines.bountyHunt].map((id) => M.quests.get(id)?.name ?? '').join(' · '), '성역 토벌 의뢰 현상금 레이드 줄기 사냥 줄기 원정대 곁가지');
  const hb = D.huntBoard ?? null;
  if (hb) add('콘텐츠', hb.name, '#/guide', `반복 퀘스트 · 처치 경험치 +${hb.expSharePct}%`, ph('scroll-text'), [...new Set(hb.rows.map((r) => M.mobs.get(r.mob)?.name ?? ''))].join(' · '), '사냥 의뢰 반복 퀘스트 레벨 대기');
  if (D.jormungandr) add('콘텐츠', '세계뱀 요르문간드', `#/mobs/${D.jormungandr.mobId}`, '항해사 바다 레이드 · 크라켄 진주로 부른다', ph('crown'), D.jormungandr.gimmicks.map((g) => g.name).join(' · '), '요르문간드 세계뱀 바다 레이드 항해사 크라켄 진주 소환 똬리');
  for (const c of D.classes) {
    const hidden = c.id === D.blacksmith.id || c.id === D.alchemist.id;
    const bl = D.bless.classes.find((b) => b.id === c.id);
    const keys = c.id === D.blacksmith.id ? '대장장이히든직업제련증강' : c.id === D.alchemist.id ? '연금술사히든직업물약제조플라스크엘릭서' : bl ? `직업 가호 응원 ${bl.name} 함께 잡기 경험치 강화서` : '직업';
    add(hidden ? c.name : '직업', c.name, `#/classes/${c.id}`, hidden ? `히든 직업 · ${c.role}` : `직업 · ${c.role}`, c.icon ? `<img class="ico sm" src="${esc(c.icon)}" alt="">` : ph('shield'), '', keys);
  }
  for (const r of D.blacksmith.ranks) add('숙련도', `${r.name} 대장장이`, `#/classes/${D.blacksmith.id}#mastery`, `숙련도 ${fmt(r.score)} · 전문 ${r.spec} · 제련 ${r.lines}줄 · 비용 ${r.cost}%`, ph('hammer'), `옵션 값 ${r.band} · 1인 증강 ${r.augs}개`, '숙련도랭크대장장이전문구간');
  for (const r of D.alchemist.ranks) add('숙련도', `${r.name} 연금술사`, `#/classes/${D.alchemist.id}#mastery`, `숙련도 ${fmt(r.score)}`, ph('sparkles'), '', '숙련도랭크연금술사');
  add('콘텐츠', '물약 제조', `#/classes/${D.alchemist.id}#brew`, `연금술사 · 잡화상 · 한 번에 최대 ${D.alchemist.brew.max}병`, ph('sparkles'), D.alchemist.brew.recipes.map((r) => M.items.get(r.id)?.name ?? r.id).join(' · '), '물약제조연금술사비약엘릭서최대HP최대MP');
  for (const o of D.blacksmith.options) add('제련 옵션', o.name, `#/classes/${D.blacksmith.id}#refine`, `제련 옵션 · ${o.bands.map((b) => `${b.min}~${b.max}${o.unit}`).join(' / ')}`, ph('sparkles'), o.slots.map((s) => KIND[s]).join(' · '), '제련옵션대장장이');
  add('콘텐츠', '목표 제련', `#/classes/${D.blacksmith.id}#refine-target`, `대장장이 제련 · T${D.blacksmith.target.minTier} 이상 · 옵션 최대 ${D.blacksmith.target.maxKeys}개 지정 · 부위별 확정 회차`, ph('hammer'), Object.keys(KIND).filter((s) => D.blacksmith.target.rows[s]).map((s) => `${KIND[s]} ${D.blacksmith.target.rows[s].pity}회`).join(' · '), '목표 제련 목표제련 확정 제련 대장장이');
  for (const b of D.branches) add('전직', b.name, `#/classes/${b.classId}#br-${b.id}`, `${classOf(b.classId).name} 전직`, ph('git-branch'), b.concept, `${classOf(b.classId).name}전직${b.traitName ?? ''}`);
  // 갈래 특색(BranchDef.trait): 이름으로도, 규칙에 나오는 낱말로도 찾는다
  const TRAIT_KEYS = { embers: '화상 불 겹침 치명타 화염', frost: '빙결 얼음 얼림 서리 깨짐 기절 받는 피해 제어', rift: '미래의 나 약속 당겨 쓰기 시간 균열 지연 피해 터뜨리기 공허 시공', pack: '사냥개 개 늑대 소환수 물기' };
  for (const b of D.branches) if (b.traitName) add('전직', b.traitName, `#/classes/${b.classId}#br-${b.id}`, `${b.name} 갈래 특색`, ph('sparkles'), b.traitDesc, `갈래특색 특색 ${b.name} ${TRAIT_KEYS[b.trait?.kind] ?? ''}`);
  for (const b of D.branches) add('전직', b.second.name, `#/classes/${b.classId}#br2-${b.id}`, `${b.name} 2차 전직`, ph('git-branch'), b.second.concept, `${classOf(b.classId).name}${b.name}2차전직`);
  for (const b of D.branches) if (b.third) add('전직', b.third.name, `#/classes/${b.classId}#br3-${b.id}`, `${b.second.name} 3차 전직`, ph('git-branch'), b.third.concept, `${classOf(b.classId).name}${b.name}3차전직`);
  const skillOwner = (s) => (s.branchId ? `·${s.third ? M.branches.get(s.branchId).third.name : s.second ? M.branches.get(s.branchId).second.name : M.branches.get(s.branchId).name}` : '');
  for (const s of D.skills) add('스킬', s.name, `#/skills/${s.id}`, `${classOf(s.classId).name}${skillOwner(s)} 스킬`, skillIcon(s, 'sm'), [s.desc, ...s.lines].join(' · '), `${classOf(s.classId).name}${skillOwner(s).slice(1)}스킬`);
  for (const s of D.summons.list) if (s.classId) add('소환수', s.name, `#/classes/${s.classId}#summons`, `${classOf(s.classId).name} 소환수 · 최대 HP ${s.hpPct}% · ${s.lifeSec}초`, ph('skull'), s.callers.map((c) => c.name).join(' · '), `소환수${classOf(s.classId).name}${s.classId === 'archer' ? '사냥개늑대' : '해골'}`);
  for (const so of D.songs.list) add('노래', so.name, '#/classes/bard#songs', `바드 노래 · ${so.effect}`, so.icon ? `<img class="ico sm" src="${esc(so.icon)}" alt="">` : ph('sparkles'), so.casts.map((c) => c.skillName).join(' · '), '바드노래버프');
  for (const it of D.items) add('아이템', it.name, `#/items/${it.id}`, `${rarName(it.rarity)} ${KIND[it.kind]}${it.reqLevel ? ` · ${fmtLevel(it.reqLevel)}` : ''}`, itemIcon(it, 'sm'), it.desc, `${rarName(it.rarity)}${KIND[it.kind]}${it.classId ? classOf(it.classId).name : '공용'}`, `rar-${it.rarity}`);
  for (const m of D.mobs) add('몬스터', m.name, `#/mobs/${m.id}`, `${mobKind(m)} · ${fmtLevel(m.level)}`, ph(m.kind === 'field' ? 'skull' : 'crown'), [...m.islands.map(islandName), ...(m.explore ? [M.explore.get(m.explore)?.name ?? ''] : [])].join(', '), `${mobKind(m)}몬스터`);
  for (const i of D.islands) {
    add('지역', i.name, `#/world#isl-${i.id}`, i.hub ? "시작 마을" : `섬 · ${levelRange(i.levelRange[0], i.levelRange[1], "Lv", "~")}`, ph('map'), '', `섬지역${i.hub && D.village.channels ? ' 마을 채널 부자동네' : ''}`);
    for (const n of i.npcs) add('NPC', n.name, `#/world#isl-${i.id}`, `${i.name} · ${ROLE[n.role] ?? n.role}`, ph('info'), '', `npc${ROLE[n.role] ?? ''}`);
    for (const qid of i.quests) {
      const q = M.quests.get(qid);
      if (q) add('퀘스트', q.name, `#/world#isl-${i.id}`, `${q.chapter ? `${q.chapter} · ` : ''}${i.name} 퀘스트 · ${fmtLevel(q.minLevel)}`, ph('scroll-text'), '', `퀘스트${q.chapter ? ` ${q.chapter}` : ''}`);
    }
  }
  const gimmickWords = (g) => (g ? ['기믹 패턴', ...new Set([...g.phases.flat(), ...g.map].map((x) => x.name))].join(' ') : '');
  for (const r of D.raids) add('레이드', r.name, `#/world#raid-${r.id}`, r.closed ? '레이드 · 운영 종료' : `레이드 · 입장 ${fmtLevel(r.minLevel)}`, ph('crown'), r.phases.map((p) => p.label).join(' · '), `레이드 ${gimmickWords(r.gimmicks)}`);
  add('레이드', D.infinite.name, `#/world#raid-${D.infinite.id}`, `웨이브 던전 · 입장 ${fmtLevel(D.infinite.minLevel)} · 혼자~${D.infinite.size}인`, ph('crown'), '무한 웨이브 랭킹 서버 최초 유니크', '레이드');
  for (const d of D.dungeons.list) add('레이드', d.name, '#/world#dungeons', `일일 던전 · ${d.minLevel > 1 ? `${fmtLevel(d.minLevel)}+ · ` : ''}하루 ${d.dailyLimit}번 · 혼자~${d.size}인`, ph('crown'), d.kind === 'treasure' ? '보물 던전 베리 황금 저주 힐러' : '레벨업 던전 경험치 수련', '일일던전');
  for (const d of xdList()) add('레이드', d.name, `#/explore/${d.id}`, `탐험 던전 · ${fmtLevel(d.minLevel)}+ · 1~${d.partyMax}인 · 계정마다 하루 한 번 보상`, ph('crown'), [d.entrance.island, d.entrance.npc, ...d.areas.map((a) => a.name), ...d.traps.map((k) => XD_TRAP[k]?.[0] ?? ''), M.mobs.get(d.midBoss.id)?.name ?? d.midBoss.name, M.mobs.get(d.boss.id)?.name ?? d.boss.name].join(' · '), '탐험 던전 탐험던전 성 함정 열쇠 손잡이 샹들리에 숨은 상자 도안 칭호 선술집 브람');
  if (D.lanes) add('콘텐츠', '뱃길', '#/lanes', `배를 직접 몰아 섬 사이 이동 · 부두 ${D.lanes.ports.length}곳`, ph('map'), [...D.lanes.ports.map((p) => p.name), ...D.lanes.sights].join(' · '), '뱃길 항해 배 선착장 부두 섬 이동 뱃사공 떠다니는 상자 통나무 병 편지 자동 항해 볼거리');
  if (D.hills) {
    add('지역', D.hills.name, '#/hills', `생활 지역 · ${fmtLevel(D.hills.minLevel)}+ · 나무 베기 · 돌·광석 캐기`, ph('map'), [...D.hills.places, ...D.hills.nodes.map((n) => n.name), ...D.hills.ores.map((o) => o.name)].join(' · '), '노을 언덕 나무 베기 벌목 통나무 돌 돌무더기 도끼 나무꾼 숨은 상자 광맥 광석 곡괭이 채굴 광산 나루 배');
    add('NPC', D.hills.seller, '#/hills', `${D.hills.name} · ${ROLE.woodcutter}`, ph('info'), '', 'npc나무꾼도끼');
  }
  if (D.homes) {
    const h = D.homes;
    const pieceIcon = (p) => (p?.icon ? `<img class="ico sm" src="${esc(p.icon)}" alt="">` : ph('house'));
    const yardStage = h.stages.find((s) => s.plotCells > 0);
    add('콘텐츠', '집 짓기', '#/homes', `${h.name} · 계정마다 집 하나 · 집 ${h.stages.at(-1).stage}단계`, ph('house'), h.stages.filter((s) => s.stage > 0).map((s) => s.name).join(' · '), '집 하우징 숲 동네 땅 사기 땅지기 내 집으로 움집 짓기 집 단계 올리기 업그레이드 오두막 통나무집 돌집 큰 집 가구 마당 밭 조각 도안 작업대 보관 상자 침대 아늑함 선반 기념패 좋아요 경험치 버프');
    for (const s of h.stages) if (s.stage > 0) add('콘텐츠', s.name, '#/homes#stages', `집 ${s.stage}단계 · ${[...s.cost.items.map((i) => `${M.items.get(i.itemId)?.name ?? i.itemId} ${fmt(i.n)}`), ...(s.cost.berry ? [WON(s.cost.berry)] : [])].join(' · ')}`, pieceIcon(h.pieces.find((p) => p.id === s.house)), `가구 칸 ${s.furniture} · 상자 ${s.chests} · 밭 칸 ${s.plotCells}${s.exp ? ` · 사냥 경험치 +${s.exp}%` : ''}`, '집 단계 올리기 업그레이드 집 짓기');
    for (const p of h.pieces) {
      if (p.auto) continue;
      if (p.fx) add('콘텐츠', p.name, '#/homes#furniture', `집 가구 · ${homeFxText(p.fx)} · ${homePrice(p)}`, pieceIcon(p), '', `가구 집 가구 효과 버프 ${p.keep ? '루비 상점' : '베리'}`);
      else add('콘텐츠', p.name, '#/homes#pieces', `마당 조각 · ${p.w}×${p.h} · ${p.limit}개까지`, pieceIcon(p), '', '집 조각 마당 꾸미기');
    }
    add('콘텐츠', '마당 농사', '#/homes#yard', `${h.name} 내 집 마당 · 집 ${yardStage.stage}단계부터 · 한 칸 씨앗 ${h.farmBundle}개`, ph('house'), [...new Set(h.stages.flatMap((s) => s.crops))].join(' · '), '마당 농사 밭 텃밭 농장 씨앗 심기 거두기 작물 밀 열매 호박');
  }
  add('레이드', D.dungeons.hidden.name, '#/world#hidden', `히든 던전 · ${fmtLevel(D.dungeons.hidden.minLevel)}+ · ${D.dungeons.hidden.periodHours}시간마다 필드 어딘가 입구 · ${D.dungeons.hidden.lifetimeMin}분 동안 누구나`, ph('crown'), `히든 던전 입구 포탈 공허의 군도 노크투르 봉인된 태초의 검 광석 ${D.dungeons.hidden.refRaid}`, '히든던전');
  add('레이드', D.augment.name, `#/world#raid-${D.augment.id}`, `웨이브 던전 베타 · ${D.augment.every}웨이브마다 증강 카드`, ph('crown'), D.augment.list.map((a) => `${a.name} ${a.desc}`).join(' · '), '레이드 증강 베타 카드');
  for (const w of D.worldBosses) add('레이드', w.name, `#/world#wb-${w.id}`, `필드 보스 원정 · ${M.mobs.get(w.bossId)?.name ?? ''}`, ph('crown'), w.phases.map((p) => p.label).join(' · '), `필드보스 월드보스 원정 ${gimmickWords(w.gimmicks)}`);
  add('콘텐츠', D.duel.name, '#/world#duel', `PvP · ${D.duel.modes.map((m) => m.name).join(' · ')} · ${D.duel.rules.map((r) => `${r.name} ${fmtLevel(r.minLevel)}+`).join(' · ')}`, ph('swords'), `점수 매칭 ±${D.duel.matchRange} 결투 신청 친선 스펙 적용 동등 조건`, '결투장 PvP 대전 결투 점수 레이팅 동등결투');
  add('콘텐츠', D.factionWar.name, '#/world#faction-war', `PvP · 매일 ${String(D.factionWar.startMin / 60).padStart(2, '0')}:00 · 인원 제한 없음 · 이긴 팀 젬 ${D.factionWar.winGems}개`, ph('swords'), `${D.factionWar.teamName.a} ${D.factionWar.teamName.b} 전투력으로 반씩 · 왼쪽 아래 「${D.factionWar.name}」에서 신청 · 인원이 적으면 ${D.guildWar.maps[1].name}`, `난투 세력전 진영전 팀전 레드팀 블루팀 PvP 전장 젬 협곡 칼바람 1라인 ${D.guildWar.maps[1].name}`);
  add('콘텐츠', D.guildWar.name, '#/world#guild-war', `PvP · 매일 ${D.guildWar.clock.sessionMin.map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`).join(' · ')}${D.guildWar.beta ? ' 베타' : ''} · ${D.guildWar.starters.base} 대 ${D.guildWar.starters.base} · ${fmtLevel(D.guildWar.minLevel)}+`, ph('swords'), `${D.guildWar.maps[0].name} ${D.guildWar.maps[0].lanes.length}라인 · 포탑 억제기 넥서스 · 일꾼 · 판 레벨 골드 상점 · ${D.guildWar.mobName.dragon} ${D.guildWar.mobName.baron} 정글 · ${D.guildWar.match.totalSec / 60}분`, `길드전 길드 전쟁 길드대전 PvP 전장 협곡 협곡전 롤 라인 포탑 억제기 넥서스 미니언 일꾼 CS 골드 상점 아이템 레벨 해룡 드래곤 바론 리바이어던 정글 버프 정령 귀환 항복 점수판 핑 지휘관 교대 ${D.guildWar.items.map((it) => it.name).join(' ')}`);
  add('콘텐츠', '선술집 의뢰', '#/world#tavern', `노을마을 선술집 · ${D.tavern.rotateHours}시간마다 교체 · 개인 의뢰 ${D.tavern.personalCount}개`, ph('scroll-text'), D.tavern.tiers.map((t) => t.name).join(' · '), '선술집 의뢰 일퀘 일일 퀘스트 게시판 개인 마고');
  add('콘텐츠', '생활(농사·광산·낚시)', '#/world#life', `${D.life.islands.mine} · ${D.life.islands.cove} · ${D.life.islands.farm} · ${fmtLevel(D.life.unlockLevel)}부터 · 직접 채굴·낚시·농사 · 요리·제련`, ph('scroll-text'), D.life.kinds.map((k) => k.name).join(' · '), '생활 농사 광산 낚시 수확 채굴 요리 제련 음식 노을 광산 노을 해변 낚시터 농장 마을 내 농장 부지 풍요의 삼지창');
  if (D.seaEvents) add('콘텐츠', '바다 이벤트', '#/world#sea-events', `깊은 바다 · ${D.seaEvents.events.length}가지 · 항해사 이점 · 바다 지역 ${D.seaEvents.regions.length}곳`, ph('scroll-text'), D.seaEvents.events.map((e) => e.name).join(' · '), `바다 이벤트 깊은 바다 해적 해적선 유령선 안개 폭풍 벼락 소용돌이 해류 물살 난파선 표류물 화약통 고래 축복 항해사 ${D.seaEvents.regions.map((r) => r.name).join(' ')}`);
  add('콘텐츠', '서막 — 황혼에 오른 자', '#/world#prologue', `새 캐릭터 첫 입장 · ${D.prologue.island} · ${fmtLevel(D.prologue.level)} 3차 전직으로 지는 싸움 · 컷신 ${D.prologue.cutscenes.length}편`, ph('scroll-text'), D.prologue.cutscenes.map((c) => c.name).join(' · '), '서막 프롤로그 튜토리얼 컷신 컷씬 시네마틱 베스페르 첫 입장 건너뛰기 스토리');
  const cq = D.catQuests;
  add('콘텐츠', '고양이 의뢰', '#/world#cat-quests', `${cq.hall} 곁가지 퀘스트 · ${cq.ids.length}개`, ph('scroll-text'), cq.npc, '고양이 의뢰 곁가지 퀘스트 선술집 김꼴꼴');
  add('NPC', cq.npc, '#/world#cat-quests', `${cq.hall} · 퀘스트`, ph('info'), '', 'npc퀘스트고양이');
  for (const id of cq.ids) {
    const q = M.quests.get(id);
    if (q) add('퀘스트', q.name, '#/world#cat-quests', `${cq.hall} 곁가지 · ${fmtLevel(q.minLevel)}`, ph('scroll-text'), '', '퀘스트고양이');
  }
  const so = D.social;
  add('콘텐츠', '거래소', '#/world#exchange', `수수료 ${so.exchange.feePct}% · 동시 등록 ${so.exchange.maxListings}개`, ph('coins'), '물건 올리기 판매 구매 대금', '거래소 경매장 판매 수수료');
  add('콘텐츠', '골드', '#/growth#currency', '계정 공용 화폐 · 베리와 따로 셉니다', ph('coins'), '골드는 계정의 모든 캐릭터가 함께 쓰는 화폐입니다.', '골드 돈 화폐 재화 지갑 계정 공용');
  add('콘텐츠', '1:1 거래', '#/world#trade', `개인 거래 · 거리 ${so.trade.range} 안 · 베리 수수료 ${so.trade.feePct}%`, ph('coins'), '거래 신청 준비 확인', '거래 개인거래 교환');
  add('콘텐츠', '편지·우편함', '#/world#letter', `계정당 하루 ${so.letter.perDay}통 · 첨부 ${so.letter.attachMax}칸 + 베리`, ph('send'), '우표값 첨부 우편 받기', '편지 우편 우편함 우표 첨부');
  add('콘텐츠', '친구', '#/world#friends', `계정끼리 · 최대 ${so.friends.max}명`, ph('heart'), '친구 추가 요청 선물', '친구 요청 선물');
  add('콘텐츠', `${D.constants.grades.absolute.name} 장비`, '#/drops#absolute', `최상위 장비 · 착용 ${fmtLevel(D.constants.grades.absolute.reqLevel)} · ${D.constants.grades.absolute.raids.map((r) => r.raidName).join('·')}`, ph('crown'), `유니크의 ${D.constants.grades.absolute.overUnique}배 모든 능력치 +${D.constants.grades.absolute.allStat}`, '앱솔루트 absolute 최초의 용자 황혼');
  add('콘텐츠', '파티 붐박스', '#/world#boombox', `파티 음악 · ${D.gems.name} ${D.boombox.gemPrice}개 = ${D.boombox.passMinutes}분`, ph('sparkles'), '유튜브 곡 대기열 이용권', '붐박스 음악 유튜브 노래 파티');
  add('콘텐츠', '초월', '#/growth#transcend', `${fmtLevel(D.transcend.level)} · 같은 각성 장비 둘 → ★ · 최대 ★${D.transcend.max} · 기본 능력치 최대 +${Math.round((D.transcend.mul[D.transcend.max] - 1) * 100)}%`, ph('sparkles'), '각성 장비(무기·방어구·장신구) 별 초월 등급 · 단계마다 강화서·베리', '초월 별 각성 장비 무기 방어구 장신구 합치기 transcend 강화서 베리 비용');
  if (D.runes) {
    const ru = D.runes;
    add('콘텐츠', '룬', '#/growth#runes', `${fmtLevel(ru.level)} · 무기에 1개 · ${ru.list.length}종 · 등급 ${ru.grades.length}단계 · Lv${ru.levelMax}까지`, ph('gem'), ru.list.map((r) => r.name).join(' · '), '룬 각인 증강 스킬 변형 레벨 레벨업 합성 끼우기 빼기 대궁극기 rune');
    for (const r of ru.list) {
      const text = r.ult ? r.ult.map((u) => `${u.skill}: ${gradeNums(u.descByGrade)}`).join(' · ') : gradeNums(r.descByGrade);
      add('콘텐츠', r.name, '#/growth#runes', `룬 · ${r.cls ? classOf(r.cls)?.name ?? r.cls : '모든 직업'}`, ph('gem'), text, `룬 ${r.skills.map((s) => s.name).join(' ')}`);
    }
  }
  add('콘텐츠', '에고소드', '#/growth#ego', `${fmtLevel(D.ego.unlock)}에 우편 · 무기 Lv 1~${D.ego.max}${D.levelBands ? ' · 캐릭터 성장 조건' : ' · 최대 = (캐릭터 Lv − 100) ÷ 4'} · Lv${D.ego.max} = 각성 ${D.ego.primal}`, ph('swords'), `레벨마다 강화서·베리·에고 소울·필드 재료·각인 · 1→${D.ego.max} 강화서 ${fmt(D.ego.total.scrolls)}개 · 베리 ${fmt(D.ego.total.gold)}`, '에고소드 에고 소드 무기 레벨 성장 각인 고비 각성 에고 전 직업 공용 귀속 ego sword 강화서 베리 보스 재료 필드 재료 에고 소울 소울 ego soul');
  if (D.codex.gear) add('콘텐츠', '일반 장비 도감', '#/growth#codex-gear', `티어 장비 등급 칸 · ${D.codex.gear.total}칸 · 묶음 ${D.codex.gear.bundles.length}개`, ph('scroll-text'), D.codex.gear.full.join(' · '), '도감 일반 장비 등급 묶음 세트 티어 완성');
  add('콘텐츠', '도감', '#/growth#codex', `레이드 장비 등록 · ${fmtLevel(D.codex.level)} · 계정 공용 · ${D.codex.total}칸`, ph('scroll-text'), D.codex.full.join(' · '), '도감 컬렉션 수집 레이드 장비 등록 계정');
  add('콘텐츠', '침몰의 흔적', '#/growth#sunken-trace', `${fmtLevel(D.sunkenTrace.level)} · 계정 공용 · 유품 ${D.sunkenTrace.relics.length}종`, ph('scroll-text'), `${D.sunkenTrace.board.slotCount}칸에서 추첨 · 기본 ${D.sunkenTrace.board.baseSelectionLimit}칸 선택 · 판마다 ${D.sunkenTrace.identify}번 식별`, '유품 기억의 불씨 추첨 수집 등록 식별');
  add('콘텐츠', '페이드', '#/growth#fade', `${D.levelBands ? '계정 성장 칸 합' : '계정 레벨 합'} ${D.codex.fade.step}마다 최종 공격력 +${D.codex.fade.stepPct}% · 최대 ${D.codex.fade.max}%`, ph('sparkles'), '가장 높은 캐릭터를 뺀 나머지 레벨 합', '페이드 계정 레벨 합 부캐 최종 공격력');
  add('콘텐츠', '펫', '#/growth#pets', `${fmtLevel(D.pets.level)} · 계정 공용 · 장착 ${D.pets.slots}칸 · 최종 공격력 곱연산${D.pets.collection ? ` · 도감 최대 +${D.pets.collection[D.pets.collection.length - 1].atkPct}%` : ''}`, ph('sparkles'), D.pets.list.map((p) => p.name).join(' · '), '펫 소환 소라고둥 펫 간식 선택권 유니크 펫 도감 도감 보너스 pet');
  add('콘텐츠', '레벨 해금', '#/growth#unlocks', `레벨마다 열리는 시스템 ${D.unlocks.length}개 · 잠금 ${D.unlocks.filter((u) => u.gated).map((u) => `${u.name} ${fmtLevel(u.level)}`).join(' · ')}`, ph('trending-up'), D.unlocks.map((u) => `${fmtLevel(u.level)} ${u.name}`).join(' · '), '레벨 해금 잠금 새 시스템 튜토리얼 안내 unlock');
  if (D.levelBands) add('문서', '레벨 대응표', '#/growth#level-bands', `화면 Lv 1~${D.levelBands.starts.length} · 안쪽 시작 레벨`, ph('trending-up'), D.levelBands.starts.map((start) => `${fmtLevel(start)} ↔ ${start}`).join(' · '), '레벨 띠 대응표 경험치');
  add('콘텐츠', '시즌 보물', '#/growth#season', `주간 시즌 · 1~7일차 임무 · ${D.season.token} · 보물 2개 × ${D.season.levels}단계 · 교환소`, ph('gem'), D.season.schedule.flatMap((w) => w.treasures.map((t) => t.name)).join(' · '), '보물 사냥 시즌 주간 보물 지도 조각 교환소 길잡이 초행 지난 보물 구매권 season');
  for (const w of D.season.schedule) for (const t of w.treasures) add('콘텐츠', t.name, '#/growth#season', `보물 · 시즌 ${w.season} · ${t.max}`, ph('gem'), t.desc, '보물 시즌');
  add('콘텐츠', '길잡이', '#/growth#season', `초행과 함께 레이드 클리어 · 1명당 조각 ${D.season.guide.perNewbieTokens}개 · 베리 +${D.season.guide.perNewbieGoldPct}%`, ph('map'), `시즌마다 ${D.season.guide.weeklyRuns}판`, '길잡이 초행 레이드 처음 새싹 동행');
  add('콘텐츠', '항해 등급', '#/growth#voyage', `${fmtLevel(300)} · 항해 등급 · ${D.voyage.branches.map((b) => b.name).join('·')}`, ph('trending-up'), D.voyage.branches.map((b) => `${b.name} ${b.stat} +${b.max}${b.unit}`).join(' · '), '항해 등급 만렙 파라곤 돌격 버팀 급소 풍어 voyage');
  add('콘텐츠', '명예의 전당', '#/world#hall-of-fame', `${D.hallOfFame.season} 레벨 랭킹 상위 ${D.hallOfFame.legends.length}명 동상`, ph('crown'), D.hallOfFame.legends.map((l) => l.name).join(' · '), '명예의전당 동상 랭커 시즌');
  add('콘텐츠', `${D.hallOfFame.lv300.title} 명예의 전당`, '#/world#hall-lv300', `직업별 레벨 랭킹 1~10위 · ~${D.hallOfFame.lv300.until}`, ph('crown'), Object.values(D.hallOfFame.lv300.ranks).flat().map((r) => r.name).join(' · '), '명예의전당 만렙 300 랭킹 직업별');
  for (const t of D.titles) add('콘텐츠', t.name, '#/growth#titles', `칭호 · ${t.how}`, ph('crown'), t.desc, '칭호');
  for (const c of D.cosmetics.list) add('콘텐츠', c.name, '#/drops#cosmetics', `꾸미기 · ${D.cosmetics.slots.find((s) => s.id === c.slot)?.name ?? c.slot}`, ph('sparkles'), `${c.desc} ${c.sources.join(' · ')}`, '꾸미기 오라 궤적 레벨업 의상 코스튬 자석펫 스킨 돛 돛 꾸미기');
  for (const g of D.seaGuides ?? []) add('콘텐츠', g.name, `#/world#sea-${g.id}`, `깊은 바다 · ${g.tag}`, ph('anchor'), [g.line, ...g.when, ...g.steps].join(' '), g.keys);
  for (const p of D.cashShop.products) if (p.kind !== 'cosmetic') add('콘텐츠', p.name, '#/drops#cash-shop', `루비 상점 · ${fmt(p.priceRuby)}루비`, ph('gem'), p.contents.join(' · '), '상점 루비 현금');
  searchIndex = entries;
}
/** 점수 높은 순 [{e, name, snip}] — 이름 > 분류어 > 본문 */
function search(raw) {
  const q = fold(raw).t;
  if (!q) return [];
  const cho = isChoQuery(q);
  const terms = raw.trim().split(/\s+/).map((w) => fold(w).t).filter(Boolean);
  const hits = [];
  for (const e of searchIndex) {
    const f = cho ? e.nameC : e.nameF;
    const sp = span(f, q);
    let score;
    let snip = null;
    if (sp) score = (f.t === q ? 100 : f.t.startsWith(q) ? 80 : 60) - (cho ? 5 : 0);
    else if (cho) continue;
    else if (e.keys.includes(q)) score = 30;
    else if (q.length >= 2 && (snip = span(e.textF, q))) score = 20;
    else if (terms.length > 1 && terms.every((t) => e.nameF.t.includes(t) || e.keys.includes(t) || e.textF.t.includes(t))) {
      // 띄어 쓴 낱말이 모두 들어 있으면(순서·붙어 있음 무관) 가장 낮은 점수로 잡는다
      score = 10;
      snip = terms.map((t) => span(e.textF, t)).find(Boolean) ?? null;
    }
    else continue;
    hits.push({ e, name: sp, snip, score });
  }
  // 맞는 것이 하나도 없으면 비슷한 이름(한 글자 틀림 · 몇 글자 빠뜨림)을 보여 준다
  if (!hits.length && !cho && q.length >= 2) {
    for (const e of searchIndex) {
      const t = e.nameF.t;
      const score = q.length >= 3 && oneOff(t, q) ? 7 : looseSubseq(t, q) ? 5 : 0;
      if (score) hits.push({ e, name: null, snip: null, score, near: true });
    }
  }
  return hits.sort((a, b) => b.score - a.score || GROUPS.indexOf(a.e.group) - GROUPS.indexOf(b.e.group) || a.e.name.length - b.e.name.length);
}
/** t 안에 q와 같은 길이로 한 글자만 다른 구간이 있는가(오타 하나) */
function oneOff(t, q) {
  for (let i = 0; i + q.length <= t.length; i++) {
    let miss = 0;
    for (let j = 0; j < q.length && miss <= 1; j++) if (t[i + j] !== q[j]) miss++;
    if (miss <= 1) return true;
  }
  return false;
}
/** q의 글자가 t에 차례대로, 너무 흩어지지 않고(구간 길이 ≤ 질의 길이 × 2) 들어 있는가(글자 빠뜨림) */
function looseSubseq(t, q) {
  for (let s = t.indexOf(q[0]); s >= 0; s = t.indexOf(q[0], s + 1)) {
    let j = 1;
    let i = s + 1;
    for (; i < t.length && j < q.length; i++) if (t[i] === q[j]) j++;
    if (j === q.length && i - s <= q.length * 2) return true;
  }
  return false;
}
function hitBody(h) {
  return `${h.e.icon}<span class="sr-main"><span class="nm ${h.e.cls}">${hl(h.e.name, h.name)}</span>${h.snip ? `<span class="snip">${snippet(h.e.text, h.snip)}</span>` : ''}</span><span class="kind">${esc(h.e.kind)}</span>`;
}
const searchHref = (q) => `#/search/${encodeURIComponent(q.trim())}`;

// 최근 검색(이 브라우저에만 남는다)과 많이 찾는 낱말: 검색창이 비어 있을 때 보여 준다
const RECENT_KEY = 'feiven-wiki-recent';
const RECENT_MAX = 8;
const POPULAR = ['전직', '치장 뽑기', '강화 성공률', '합성', '폭죽놀이', '황혼의 첨탑', '크라켄', 'ㅎㄱㅅ'];
function recentSearches() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch { return []; }
}
function rememberSearch(raw) {
  const q = raw.trim();
  if (!q) return;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...recentSearches().filter((x) => x !== q)].slice(0, RECENT_MAX))); } catch { /* 저장소를 못 쓰면 기억하지 않는다 */ }
}
function idleResults(id) {
  const rec = recentSearches();
  return `${rec.length ? `<div class="sr-head"><span>최근 검색</span><button type="button" data-clear-recent>모두 지우기</button></div>${rec.map((r, i) => `<a role="option" id="${id}-r${i}" href="${searchHref(r)}">${icon('history')}<span class="sr-main"><span class="nm">${esc(r)}</span></span></a>`).join('')}` : ''}<div class="sr-head"><span>많이 찾는 낱말</span></div><div class="sr-chips">${POPULAR.map((p) => `<a class="chip" href="${searchHref(p)}">${esc(p)}</a>`).join('')}</div>`;
}

/** 검색창 하나(팔레트·홈)에 자동완성 목록을 붙인다. always = 목록을 늘 보인다(팔레트), idle = 비어 있을 때 최근 검색·많이 찾는 낱말, onGo = 결과를 고른 뒤 */
function attachSearch(input, box, { always = false, idle = false, onGo = null } = {}) {
  let sel = -1;
  let links = [];
  const show = (on) => {
    if (!always) box.hidden = !on;
    input.setAttribute('aria-expanded', String(on));
  };
  const close = () => { show(false); input.removeAttribute('aria-activedescendant'); sel = -1; };
  const paint = () => {
    links.forEach((a, i) => a.setAttribute('aria-selected', String(i === sel)));
    if (sel >= 0) input.setAttribute('aria-activedescendant', links[sel].id);
    else input.removeAttribute('aria-activedescendant');
  };
  const finish = () => { input.value = ''; close(); if (onGo) onGo(); else input.blur(); };
  const go = (href) => { rememberSearch(input.value); location.hash = href; finish(); };
  const fill = () => {
    const q = input.value.trim();
    if (!q) {
      if (!always && !idle) return close();
      box.innerHTML = idleResults(box.id);
    } else {
      const hits = search(q);
      box.innerHTML = hits.length
        ? `${hits[0].near ? `<div class="sr-head"><span>‘${esc(q)}’과 똑같은 이름이 없어 비슷한 결과를 보여 드립니다</span></div>` : ''}${hits.slice(0, 8).map((h, i) => `<a role="option" id="${box.id}-${i}" href="${h.e.href}">${hitBody(h)}</a>`).join('')}<a role="option" id="${box.id}-all" class="more" href="${searchHref(q)}">${icon('search')}<span class="sr-main"><span class="nm">‘${esc(q)}’ 전체 결과 보기</span></span><span class="kind">${hits.length}개</span></a>`
        : `<div class="empty">‘${esc(q)}’에 맞는 결과가 없습니다. 초성(예: ㅋㄹㅋ)이나 다른 낱말로 찾아보세요.</div>`;
    }
    links = [...box.querySelectorAll('a[role="option"]')];
    show(true);
    sel = q && links.length ? 0 : -1;
    paint();
  };
  input.addEventListener('input', fill);
  if (idle) input.addEventListener('focus', () => { if (!input.value.trim()) fill(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (box.hidden || !links.length) return;
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
      paint();
      links[sel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!box.hidden && sel >= 0) go(links[sel].getAttribute('href'));
      else if (input.value.trim()) go(searchHref(input.value));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (onGo) onGo();
      else { close(); input.blur(); }
    }
  });
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-clear-recent]')) {
      try { localStorage.removeItem(RECENT_KEY); } catch { /* 없음 */ }
      fill();
      input.focus();
      return;
    }
    if (e.target.closest('a')) { rememberSearch(input.value); finish(); }
  });
  return fill;
}
/** 상단 검색 단추 · / · Ctrl(⌘)+K로 여는 검색 팔레트 */
function initSearch() {
  const pal = document.getElementById('palette');
  const input = document.getElementById('q');
  const shut = () => { if (pal.open) pal.close(); };
  const refill = attachSearch(input, document.getElementById('q-results'), { always: true, onGo: shut });
  const open = () => {
    if (!pal.open) pal.showModal();
    input.value = '';
    refill();
    input.focus();
  };
  document.getElementById('q-open').addEventListener('click', open);
  pal.querySelector('.pal-close').addEventListener('click', shut);
  // 팔레트 바깥(뒤 막)을 누르면 닫는다 — 상자가 대화 상자를 꽉 채우므로 대화 상자 자신이 눌린 것은 뒤 막뿐이다
  pal.addEventListener('click', (e) => { if (e.target === pal) shut(); });
  window.addEventListener('hashchange', shut);
  // 홈 검색창 밖을 누르면 열린 자동완성 목록을 닫는다
  document.addEventListener('click', (e) => {
    for (const box of document.querySelectorAll('.search-results:not([hidden]):not(.pal-results)')) {
      if (box.parentElement.contains(e.target)) continue;
      box.hidden = true;
      box.parentElement.querySelector('input')?.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', (e) => {
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
    if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      open();
    }
  });
}

// ── 페이지: 검색 결과 ──
const searchState = { group: 'all' };
function pageSearch(q) {
  return `
    ${head('검색')}
    <div class="search big" role="search">${icon('search')}<input id="sq" type="search" value="${esc(q ?? '')}" placeholder="아이템·스킬·몬스터·공식을 찾아보세요 (초성도 됩니다)" autocomplete="off" spellcheck="false" aria-label="위키 검색"></div>
    <div class="filters" id="sr-groups"></div>
    <div id="sr-list"></div>`;
}
function renderSearch() {
  const q = document.getElementById('sq').value;
  const hits = search(q);
  const counts = new Map();
  for (const h of hits) counts.set(h.e.group, (counts.get(h.e.group) ?? 0) + 1);
  if (searchState.group !== 'all' && !counts.has(searchState.group)) searchState.group = 'all';
  const shown = searchState.group === 'all' ? hits : hits.filter((h) => h.e.group === searchState.group);
  document.getElementById('sr-groups').innerHTML = hits.length
    ? `<div class="seg" role="group" aria-label="분류"><button type="button" data-g="all" aria-pressed="${searchState.group === 'all'}">전체<span class="n">${hits.length}</span></button>${GROUPS.filter((g) => counts.has(g)).map((g) => `<button type="button" data-g="${g}" aria-pressed="${searchState.group === g}">${g}<span class="n">${counts.get(g)}</span></button>`).join('')}</div>`
    : '';
  document.getElementById('sr-list').innerHTML = !fold(q).t
    ? `<div class="empty-state">찾을 낱말을 입력하세요. 예: 크라켄, 합성, 강화서, ㅎㄱㅅ</div>${recentSearches().length ? `<p class="sr-near" style="margin-top:16px">최근 검색</p><div class="chips">${recentSearches().map((r) => `<a class="chip" href="${searchHref(r)}">${esc(r)}</a>`).join('')}</div>` : ''}`
    : shown.length
      ? `${hits[0].near ? `<p class="sr-near">‘${esc(q)}’과 똑같은 이름이 없어 비슷한 결과를 보여 드립니다.</p>` : ''}<ul class="sr-list">${shown.slice(0, 200).map((h) => `<li><a class="sr-row" href="${h.e.href}">${hitBody(h)}</a></li>`).join('')}</ul>`
      : `<div class="empty-state">‘${esc(q)}’에 맞는 결과가 없습니다. 초성(예: ㅋㄹㅋ)이나 다른 낱말로 찾아보세요.</div>`;
}
function bindSearch() {
  const input = document.getElementById('sq');
  input.addEventListener('input', () => {
    history.replaceState(null, '', input.value.trim() ? searchHref(input.value) : '#/search');
    lastPath = `search/${input.value.trim()}`;
    renderSearch();
  });
  document.getElementById('sr-groups').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-g]');
    if (!b) return;
    searchState.group = b.dataset.g;
    renderSearch();
  });
  renderSearch();
  if (!input.value) input.focus();
}

// ── 피드백 게시판(서버 server/wiki/feedback.ts · 계약 shared/protocol/feedback.ts) ──
// 로그인 없이 익명으로 보낸다. 글은 운영자만 보고, 위키에는 목록이 없다.
const FB_CATS = ['건의', '버그', '밸런스', '위키', '기타'];
const FB_BODY_MIN = 5;
const FB_BODY_MAX = 1000;
const FB_NICK_MAX = 12;
const FB_NICK = 'wikiFeedbackNick';
const FB_ERR = {
  bad_cat: '분류를 골라 주세요.',
  bad_body: `내용은 ${FB_BODY_MIN}~${FB_BODY_MAX}자로 써 주세요.`,
  bad_nick: `닉네임은 ${FB_NICK_MAX}자까지, 운영자처럼 보이는 이름은 쓸 수 없어요.`,
  too_many_links: '링크는 2개까지만 넣을 수 있어요.',
  too_many: '한 시간에 쓸 수 있는 글을 모두 썼어요. 조금 뒤에 다시 써 주세요.',
  board_full: '오늘 올라온 글이 너무 많아 잠시 닫았어요. 나중에 다시 써 주세요.',
};
const fb = { draft: '건의', from: '' };

/** 게시판 서버 = 게임 서버. 로컬 미리보기만 ?api=http://127.0.0.1:포트 로 바꿀 수 있다 */
function fbBase() {
  const o = new URLSearchParams(location.search).get('api');
  return (o && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(o) ? o : D.meta.gameUrl).replace(/\/$/, '');
}
/** 게시판 글 보내기. 실패하면 Error{status(0 = 서버에 닿지 않음), code, retryAfter} */
async function fbSend(body) {
  let res;
  try {
    res = await fetch(`${fbBase()}/wiki/feedback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('network'), { status: 0 });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw Object.assign(new Error(data?.error ?? `HTTP ${res.status}`), { status: res.status, code: data?.error, retryAfter: data?.retryAfter });
  return data;
}
function fbErrText(err) {
  if (!err.status) return '게시판 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  if (err.code === 'too_fast') return `글은 조금씩 간격을 두고 올릴 수 있어요. ${err.retryAfter ?? 20}초 뒤에 다시 올려 주세요.`;
  return FB_ERR[err.code] ?? `처리하지 못했어요(HTTP ${err.status}). 잠시 뒤 다시 시도해 주세요.`;
}
/** 해시 경로 → 사람이 읽는 페이지 이름('아이템 도감 · 낡은 검') */
function pageLabel(hash) {
  let page = '';
  let id;
  try {
    [page = '', id] = hash.replace(/^#\/?/, '').split('#')[0].split('/').map(decodeURIComponent);
  } catch {
    return hash;
  }
  const name = id && (page === 'search' ? `‘${id}’` : M[page]?.get(id)?.name ?? id);
  return `${TITLES[page] ?? page}${name ? ` · ${name}` : ''}`;
}
function pageFeedback() {
  const seg = (id, label, list, cur) => `<div class="seg" role="group" aria-label="${label}" id="${id}">${list.map(([v, n]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === cur}">${esc(n)}</button>`).join('')}</div>`;
  let nick = '';
  try { nick = localStorage.getItem(FB_NICK) ?? ''; } catch { /* 저장소를 못 쓰면 비운다 */ }
  return `
    ${head('피드백 게시판', '로그인 없이 익명으로 의견을 보내는 곳이에요. 보낸 글은 운영자만 볼 수 있어요.')}
    <form class="card fb-form" id="fb-form" novalidate>
      ${seg('fb-cat', '글 분류', FB_CATS.map((c) => [c, c]), fb.draft)}
      <textarea id="fb-body" class="field" rows="5" maxlength="${FB_BODY_MAX}" aria-label="내용" placeholder="어떤 점이 불편했나요? 버그라면 언제·어디서·무엇을 했는지 적어 주면 고치기 쉬워요."></textarea>
      <div class="fb-row">
        <input id="fb-nick" class="field" type="text" maxlength="${FB_NICK_MAX}" placeholder="닉네임 (비우면 익명)" aria-label="닉네임" autocomplete="off" value="${esc(nick)}">
        ${fb.from ? `<span class="chip" id="fb-from" title="글에 붙는 보던 페이지">${icon('scroll-text')}${esc(pageLabel(fb.from))}<button type="button" aria-label="보던 페이지 연결 빼기">${icon('x')}</button></span>` : ''}
        <span class="count" id="fb-count">0 / ${FB_BODY_MAX}</span>
        <button class="btn-primary" type="submit" id="fb-send">${icon('send')}<span>보내기</span></button>
      </div>
      <div class="fb-hp" aria-hidden="true"><label>웹사이트 <input id="fb-hp" type="text" tabindex="-1" autocomplete="off"></label></div>
      <p class="fb-msg" id="fb-msg" role="status" aria-live="polite"></p>
    </form>
    <p class="muted small fb-rules">연락처·계정 비밀번호 같은 개인정보는 쓰지 마세요.</p>`;
}
function bindFeedback() {
  const form = document.getElementById('fb-form');
  const body = document.getElementById('fb-body');
  const nick = document.getElementById('fb-nick');
  const count = document.getElementById('fb-count');
  const send = document.getElementById('fb-send');
  const msg = document.getElementById('fb-msg');
  const say = (text, bad = false) => {
    msg.textContent = text;
    msg.classList.toggle('bad', bad);
  };
  const pick = (seg, v) => seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  document.getElementById('fb-cat').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    fb.draft = b.dataset.v;
    pick(e.currentTarget, fb.draft);
  });
  document.getElementById('fb-from')?.querySelector('button').addEventListener('click', (e) => {
    fb.from = '';
    e.currentTarget.closest('.chip').remove();
    body.focus();
  });
  body.addEventListener('input', () => {
    count.textContent = `${body.value.trim().length} / ${FB_BODY_MAX}`;
  });
  body.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = body.value.trim();
    if (text.length < FB_BODY_MIN) {
      say(`내용을 ${FB_BODY_MIN}자 이상 써 주세요.`, true);
      body.focus();
      return;
    }
    send.disabled = true;
    say('보내는 중…');
    try {
      await fbSend({ cat: fb.draft, body: text, nick: nick.value.trim(), page: fb.from, hp: document.getElementById('fb-hp').value });
      try { localStorage.setItem(FB_NICK, nick.value.trim()); } catch { /* 닉네임 기억은 선택 */ }
      body.value = '';
      count.textContent = `0 / ${FB_BODY_MAX}`;
      say('보냈어요. 의견 고마워요!');
    } catch (err) {
      say(fbErrText(err), true);
    } finally {
      send.disabled = false;
    }
  });
}

// ── 메뉴(모바일) ──
function initNav() {
  const btn = document.querySelector('.menu-btn');
  const nav = document.getElementById('nav');
  const scrim = document.querySelector('.scrim');
  const set = (open) => {
    nav.classList.toggle('open', open);
    scrim.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  };
  btn.addEventListener('click', () => set(!nav.classList.contains('open')));
  scrim.addEventListener('click', () => set(false));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
}

// ── 라우터 ──
// 해시 형식: #/<페이지>[/<id>][#<앵커>]
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, anchor] = raw.split('#');
  const [page = '', id] = path.split('/').map(decodeURIComponent);
  return { page, id, anchor: anchor && decodeURIComponent(anchor) };
}
const TITLES = { '': '홈', guide: '모험 길잡이', news: '업데이트 소식', damage: '데미지 공식', drops: '드랍률·상점', classes: '직업·전직', skills: '스킬 도감', items: '아이템 도감', mobs: '몬스터 도감', world: '지역·레이드', explore: '탐험 던전', lanes: '뱃길', hills: '노을 언덕', homes: '집 짓기', growth: '성장·강화', search: '검색', feedback: '피드백 게시판' };
let lastPath = null;
/** 바로 전에 보던 해시(피드백 글에 '보던 페이지'로 붙인다) */
let lastHash = '';
/** 목차에서 지금 읽는 절(목차 바로 아래 선을 지난 마지막 h2)을 표시하고, 목차가 가로로 넘치면 그 칩이 보이게 민다 */
function spyToc() {
  const toc = main.querySelector('.toc');
  if (!toc) return;
  const line = toc.getBoundingClientRect().bottom + 24;
  let cur = null;
  for (const a of toc.querySelectorAll('a[data-sec]')) if ((document.getElementById(a.dataset.sec)?.getBoundingClientRect().top ?? Infinity) <= line) cur = a;
  for (const a of toc.querySelectorAll('a')) {
    if (a === cur) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
  if (cur && (cur.offsetLeft < toc.scrollLeft || cur.offsetLeft + cur.offsetWidth > toc.scrollLeft + toc.clientWidth - 40)) toc.scrollLeft = cur.offsetLeft - 16;
}
/** 칸이 5개 이상인 표에 .wide와 칸 이름(data-label)을 단다 — 좁은 화면에서 줄마다 카드로 풀 때 쓴다(style.css) */
function labelTables(root) {
  for (const t of root.querySelectorAll('table:not([data-cols])')) {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    t.dataset.cols = String(heads.length);
    if (heads.length >= 5) t.classList.add('wide');
    for (const row of t.querySelectorAll('tbody tr')) [...row.children].forEach((td, i) => { if (heads[i] && td.colSpan === 1) td.dataset.label = heads[i]; });
  }
}
function render() {
  const { page, id, anchor } = parseHash();
  const path = `${page}/${id ?? ''}`;
  let html;
  let after = () => {};
  let title = TITLES[page];
  switch (page) {
    case '': html = pageHome(); after = () => attachSearch(document.getElementById('hq'), document.getElementById('hq-results'), { idle: true }); break;
    case 'guide': html = pageGuide(); break;
    case 'news': html = pageNews(); break;
    case 'search': html = pageSearch(id); after = bindSearch; title = id ? `‘${id}’ 검색` : '검색'; if (id) rememberSearch(id); break;
    case 'damage': html = pageDamage(); after = bindCalc; break;
    case 'drops': html = pageDrops(); break;
    case 'classes': html = id ? pageClass(id) : pageClasses(); if (id) title = classOf(id)?.name; break;
    case 'skills': html = pageSkills(id); after = () => bindSkills(id); if (id) title = M.skills.get(id)?.name; break;
    case 'items': html = id ? pageItem(id) : pageItems(); if (!id) after = bindItems; else title = M.items.get(id)?.name; break;
    case 'mobs': html = id ? pageMob(id) : pageMobs(); if (!id) after = bindMobs; else title = M.mobs.get(id)?.name; break;
    case 'explore':
      // 성 스위치가 꺼진 데이터면 없는 주소와 똑같이 그린다
      if (!xdList().length) { html = notFound(); title = '찾을 수 없음'; break; }
      html = id ? pageExplore(id) : pageExploreList();
      if (id) title = M.explore.get(id)?.name;
      break;
    case 'lanes': case 'hills': case 'homes':
      // 데이터가 없거나 id가 붙은 주소면 없는 문서와 똑같이 그린다
      if (!D[page] || id) { html = notFound(); title = '찾을 수 없음'; break; }
      html = { lanes: pageLanes, hills: pageHills, homes: pageHomes }[page]();
      break;
    case 'world': html = pageWorld(); break;
    case 'growth': html = pageGrowth(); after = bindGrowth; break;
    case 'feedback':
      // 다른 문서에서 넘어왔으면 그 페이지를 글에 붙일 후보로 둔다(홈·검색 제외)
      if (!lastPath?.startsWith('feedback/')) fb.from = /^#\/(?!$|feedback|search)/.test(lastHash) ? lastHash : '';
      html = pageFeedback();
      after = bindFeedback;
      break;
    default: html = notFound(); title = '찾을 수 없음';
  }
  main.innerHTML = html;
  after();
  playClips(main);
  // 절이 3개 이상인 문서 페이지는 머리 아래에 절 바로가기를 단다(검색의 문서 결과도 같은 id로 연결된다)
  if (!id && page !== 'search') {
    const secs = sectionize(main).filter((s) => s.id);
    if (secs.length >= 3) main.querySelector('.page-head')?.insertAdjacentHTML('afterend', `<nav class="toc" aria-label="이 페이지 목차">${secs.map((s) => `<a href="#/${page}#${s.id}" data-sec="${s.id}">${esc(s.title)}</a>`).join('')}</nav>`);
    spyToc();
  }
  // 절 제목마다 링크 복사 단추(주소에 #/페이지#절 — 카톡·디스코드에 바로 붙여 넣는다)
  for (const h of main.querySelectorAll(':scope > h2[id]')) h.insertAdjacentHTML('beforeend', `<button type="button" class="anchor" data-anchor="${esc(h.id)}" aria-label="이 절 링크 복사" title="이 절 링크 복사">${icon('link')}</button>`);
  document.title = `${title ? `${title} · ` : ''}${D.meta.title}`;
  document.querySelectorAll('.nav a').forEach((a) => {
    if (a.dataset.route === page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (anchor) document.getElementById(anchor)?.scrollIntoView();
  else if (path !== lastPath && !(page === 'skills' && id)) window.scrollTo(0, 0);
  if (path !== lastPath && page !== 'search') main.focus({ preventScroll: true });
  lastPath = path;
  lastHash = location.hash;
}
function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.append(t);
  }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 1800);
}

async function start() {
  try {
    const res = await fetch('data.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    D = await res.json();
  } catch (err) {
    main.innerHTML = `<p class="error">데이터를 불러오지 못했습니다(${esc(err.message)}). 새로고침해 주세요.</p>`;
    return;
  }
  for (const k of ['items', 'skills', 'mobs', 'classes', 'branches', 'islands', 'raids', 'worldBosses', 'quests']) M[k] = new Map(D[k].map((x) => [x.id, x]));
  M.wbIsland = new Map(D.worldBosses.map((w) => [w.islandId, w]));
  M.dungeons = new Map(D.dungeons.list.map((d) => [d.id, d]));
  M.explore = new Map(xdList().map((d) => [d.id, d]));
  // 탐험 던전은 데이터가 있을 때만 왼쪽 목차에 단다(성 스위치가 꺼진 빌드는 빈 배열)
  if (M.explore.size) document.querySelector('.nav a[data-route="world"]')?.insertAdjacentHTML('afterend', '<a href="#/explore" data-route="explore"><img class="ni" src="img/menu/guild.png" alt="" />탐험 던전</a>');
  const navLink = (route, src, label) => `<a href="#/${route}" data-route="${route}"><img class="ni" src="${esc(src ?? 'img/menu/quest.png')}" alt="" />${esc(label)}</a>`;
  (document.querySelector('.nav a[data-route="explore"]') ?? document.querySelector('.nav a[data-route="world"]'))?.insertAdjacentHTML('afterend',
    [D.lanes && navLink('lanes', D.lanes.icon, '뱃길'), D.hills && navLink('hills', D.hills.icon, D.hills.name), D.homes && navLink('homes', D.homes.icon, '집 짓기')].filter(Boolean).join(''));
  document.getElementById('play').href = D.meta.gameUrl;
  const built = new Date(D.meta.builtAt);
  document.getElementById('build-info').textContent = `실서버 게임 데이터(${D.meta.commit}) 기준 · ${built.toLocaleDateString('ko-KR')} 갱신`;
  resetCalcFor('knight');
  buildSearch();
  initSearch();
  initNav();
  window.addEventListener('hashchange', render);
  // 표가 그려질 때마다(목록 거르기 포함) 칸 이름을 단다. data-* 속성만 바꾸므로 다시 불리지 않는다
  new MutationObserver(() => labelTables(main)).observe(main, { childList: true, subtree: true });
  const toTop = document.querySelector('.to-top');
  const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  let spyQueued = false;
  window.addEventListener('scroll', () => {
    if (spyQueued) return;
    spyQueued = true;
    requestAnimationFrame(() => { spyQueued = false; spyToc(); toTop.hidden = scrollY < 600; });
  }, { passive: true });
  // 맨 위로 · 본문으로 건너뛰기: 해시 라우터라 #main으로 주소를 바꾸지 않고 옮긴다
  toTop.addEventListener('click', (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: smooth() }); main.focus({ preventScroll: true }); });
  document.querySelector('.skip')?.addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  main.addEventListener('click', (e) => {
    // 절 링크 복사
    const b = e.target.closest('button.anchor');
    if (b) {
      const { page, id } = parseHash();
      const hash = `#/${page}${id ? `/${encodeURIComponent(id)}` : ''}#${b.dataset.anchor}`;
      history.replaceState(null, '', hash);
      const url = `${location.origin}${location.pathname}${hash}`;
      (navigator.clipboard?.writeText(url) ?? Promise.reject(new Error('no clipboard'))).then(() => toast('이 절 링크를 복사했습니다'), () => toast('주소창의 링크를 복사해 쓰세요'));
      return;
    }
    // 목차 칩은 페이지를 다시 그리지 않고 그 절로 부드럽게 옮긴다(주소만 바꾼다)
    const a = e.target.closest('.toc a[data-sec]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    document.getElementById(a.dataset.sec)?.scrollIntoView({ behavior: smooth() });
    history.replaceState(null, '', a.getAttribute('href'));
  });
  render();
}
start();
