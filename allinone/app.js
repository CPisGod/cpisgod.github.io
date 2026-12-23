{
const { dn, ds, local, eventsOn, byDue, summary, clean, pad } = core;
const $ = id => document.getElementById(id), W = '일월화수목금토';
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const wd = d => new Date(dn(d) * 864e5).getUTCDay();
const label = d => +d.slice(5, 7) + '월 ' + +d.slice(8) + '일 ' + W[wd(d)] + '요일';
let items = new Map(), db, now = local(), sel = now, ym = now.slice(0, 7), editing = null, port = null;
const all = () => [...items.values()];

/* 저장 */
const openDb = () => new Promise((ok, no) => {
  const r = indexedDB.open('allinone', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
function write(puts, dels = []) {
  return new Promise((ok, no) => {
    if (!db) return no(new Error('no db'));
    const t = db.transaction('items', 'readwrite'), s = t.objectStore('items');
    puts.forEach(i => s.put(i)); dels.forEach(id => s.delete(id));
    t.oncomplete = () => { puts.forEach(i => items.set(i.id, i)); dels.forEach(id => items.delete(id)); render(); sync(); ok(); };
    t.onabort = t.onerror = () => no(t.error);
  });
}
const save = (p, d) => write(p, d).then(() => true, () => { toast('저장하지 못했어요. 저장 공간을 확인해 주세요.'); return false; });

/* 위젯과 통신: 안드로이드 앱이 메시지 포트를 열어 줌 */
function sync(ack = []) { if (port) port.postMessage(JSON.stringify({ type: 'state', ack, ...summary(all(), local()) })); }
async function fromApp(text) {
  let m; try { m = JSON.parse(text); } catch { return; }
  if (!m || !Array.isArray(m.ops)) return;
  await ready;
  const puts = [];
  for (const o of m.ops) { const t = items.get(o.id); if (t && t.kind === 'todo' && t.done !== !!o.done) puts.push({ ...t, done: !!o.done, doneAt: o.done ? Date.now() : 0 }); }
  if (puts.length && !await save(puts)) return;
  sync(m.ops.map(o => o.op));
}
addEventListener('message', e => {
  // 앱이 보낸 메시지는 source가 없음(origin은 android-app://…일 수 있음). 다른 창이 보낸 것은 거름.
  if ((e.source && e.origin !== location.origin) || !e.ports[0]) return;
  port = e.ports[0]; port.onmessage = x => fromApp(x.data); fromApp(e.data);
});

/* 화면 */
function render() { drawGrid(); drawDay(); drawTodos(); }
function drawGrid() {
  const [y, m] = ym.split('-').map(Number), first = dn(ym + '-01'), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  $('title').innerHTML = m + '월<small>' + y + '</small>';
  const from = first - wd(ym + '-01'), weeks = Math.ceil((first - from + n) / 7), due = {};
  for (const t of all()) if (t.kind === 'todo' && t.date && !t.done) due[t.date] = (due[t.date] || 0) + 1;
  let h = '';
  for (let w = 0; w < weeks; w++) {
    h += '<div class="wk">';
    for (let k = 0; k < 7; k++) {
      const d = ds(from + w * 7 + k), ev = eventsOn(all(), d).length, td = due[d] || 0;
      const a = Math.min(ev, td ? 3 : 4), b = Math.min(td, 4 - a);
      h += `<button data-d="${d}" class="${d.slice(0, 7) !== ym ? 'out ' : ''}${d === now ? 'now ' : ''}${d === sel ? 'sel' : ''}" aria-pressed="${d === sel}" aria-label="${label(d)}, 일정 ${ev}개, 할일 ${td}개"><span class="n">${+d.slice(8)}</span><span class="bars">${'<i></i>'.repeat(a)}${'<i class="t"></i>'.repeat(b)}</span></button>`;
    }
    h += '</div>';
  }
  $('grid').innerHTML = h;
}
const chk = t => `<button class="chk" role="checkbox" aria-checked="${t.done}" data-chk="${t.id}" aria-label="${esc(t.title)} 완료"></button>`;
function drawDay() {
  const ev = eventsOn(all(), sel), td = all().filter(t => t.kind === 'todo' && t.date === sel).sort((a, b) => a.done - b.done || byDue(a, b));
  const span = e => [e.start && e.finish ? '~ ' + e.finish : '', e.end > e.date && !e.repeat ? `${+e.date.slice(5, 7)}/${+e.date.slice(8)} ~ ${+e.end.slice(5, 7)}/${+e.end.slice(8)}` : '', { d: '매일', w: '매주', m: '매월', y: '매년' }[e.repeat] || '', e.memo].filter(Boolean).join(' · ');
  $('day').innerHTML = `<h2>${label(sel)}</h2>` + (ev.length + td.length ? '<ul>' +
    ev.map(e => `<li><span class="time">${e.start || '종일'}</span><button class="open" data-id="${e.id}">${esc(e.title)}${span(e) ? `<small>${esc(span(e))}</small>` : ''}</button></li>`).join('') +
    td.map(t => `<li class="${t.done ? 'done' : ''}"><span class="chkw">${chk(t)}</span><button class="open" data-id="${t.id}">${esc(t.title)}${t.memo ? `<small>${esc(t.memo)}</small>` : ''}</button></li>`).join('') + '</ul>'
    : '<p class="sub">아직 일정이 없어요. + 버튼으로 추가하세요.</p>');
}
function drawTodos() {
  const t = all().filter(i => i.kind === 'todo'), o = t.filter(i => !i.done).sort(byDue), done = t.filter(i => i.done).sort((a, b) => b.doneAt - a.doneAt);
  const wasOpen = $('lists').querySelector('details')?.open;
  const row = i => `<li class="${i.done ? 'done' : ''}">${chk(i)}<button class="open" data-id="${i.id}">${esc(i.title)}${i.date && i.date !== now || i.memo ? `<small>${esc([i.date && i.date !== now ? label(i.date) : '', i.memo].filter(Boolean).join(' · '))}</small>` : ''}</button></li>`;
  const sec = (name, a, c = '') => a.length ? `<h2 class="${c}">${name}<b>${a.length}</b></h2><ul>${a.map(row).join('')}</ul>` : '';
  $('lists').innerHTML = (o.length ? sec('지난 할일', o.filter(i => i.date && i.date < now), 'late') + sec('오늘', o.filter(i => i.date === now)) + sec('앞으로', o.filter(i => i.date > now)) + sec('날짜 없음', o.filter(i => !i.date))
    : '<p class="empty">남은 할일이 없어요. 위 칸에 적으면 바로 추가돼요.</p>') +
    (done.length ? `<details${wasOpen ? ' open' : ''}><summary>완료<b>${done.length}</b></summary><ul>${done.slice(0, 100).map(row).join('')}</ul><button id="clear">완료한 할일 모두 삭제</button></details>` : '');
}
function goto(d) { sel = d; ym = d.slice(0, 7); render(); }
function shift(k) {
  const [y, m] = ym.split('-').map(Number), x = new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7);
  ym = x; sel = now.slice(0, 7) === x ? now : x + '-01'; render();
}
function route() { // #cal #todo #new-event #new-todo #d-2026-01-31
  let h = location.hash.slice(1);
  const d = /^d-(\d{4}-\d\d-\d\d)$/.exec(h);
  if (d && ds(dn(d[1])) === d[1]) goto(d[1]);
  const add = { 'new-event': 'event', 'new-todo': 'todo' }[h];
  const view = h === 'todo' || add === 'todo' ? 'todo' : 'cal';
  $('cal').hidden = view !== 'cal'; $('todo').hidden = view !== 'todo';
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (add || d) history.replaceState(null, '', '#' + view); // 같은 위젯 버튼을 다시 눌러도 동작하도록
  if (add) { if (view === 'cal') goto(now); if (!$('sheet').open) edit(null, add, now); }
  scrollTo(0, 0);
}

/* 편집 창 */
const radio = v => document.querySelector(`#kind input[value=${v}]`).checked = true, kind = () => document.querySelector('#kind input:checked').value;
function fields() {
  const ev = kind() === 'event';
  document.querySelector('.ev').hidden = !ev; $('fdl').textContent = ev ? '시작 날짜' : '날짜';
  document.querySelector('.tm').hidden = $('fa').checked; document.querySelector('.un').hidden = !$('fr').value;
}
function edit(item, k, date) {
  editing = item; radio(item ? item.kind : k); $('kind').hidden = !!item;
  const h = Math.min(new Date().getHours() + 1, 22);
  $('ft').value = item?.title || ''; $('fd').value = item ? item.date : date; $('fe').value = item?.end || item?.date || date || now;
  $('fa').checked = item ? !item.start : true; $('fs').value = item?.start || pad(h) + ':00'; $('fz').value = item ? item.start ? item.finish : pad(h + 1) + ':00' : pad(h + 1) + ':00';
  $('fr').value = item?.repeat || ''; $('fu').value = item?.until || ''; $('fm').value = item?.memo || ''; $('err').textContent = '';
  $('del').hidden = !item; $('del').textContent = item?.repeat ? '반복 일정 전체 삭제' : '삭제';
  fields(); $('sheet').showModal(); if (!item) $('ft').focus();
}
$('kind').onchange = $('fa').onchange = $('fr').onchange = fields;
let lastStart = ''; $('fd').onfocus = () => lastStart = $('fd').value;
$('fd').onchange = () => { const a = $('fd').value; if (a && lastStart && $('fe').value) $('fe').value = ds(dn($('fe').value) + dn(a) - dn(lastStart)); else if (a) $('fe').value = a; lastStart = a; };
$('f').onsubmit = async e => {
  e.preventDefault();
  const k = kind(), title = $('ft').value.trim(), date = $('fd').value, bad = m => $('err').textContent = m;
  if (!title) return bad('제목을 적어 주세요.');
  const base = { id: editing?.id || crypto.randomUUID(), kind: k, title, memo: $('fm').value.trim(), created: editing?.created || Date.now(), date };
  if (k === 'event') {
    if (!date) return bad('시작 날짜를 골라 주세요.');
    const end = $('fe').value || date, timed = !$('fa').checked;
    if (end < date) return bad('종료 날짜가 시작 날짜보다 빨라요.');
    if (timed && !$('fs').value) return bad('시작 시간을 골라 주세요.');
    if (timed && end === date && $('fz').value && $('fz').value < $('fs').value) return bad('종료 시간이 시작 시간보다 빨라요.');
    const repeat = $('fr').value, until = repeat ? $('fu').value : '';
    if (until && until < date) return bad('반복 종료일이 시작 날짜보다 빨라요.');
    Object.assign(base, { end, start: timed ? $('fs').value : '', finish: timed ? $('fz').value : '', repeat, until });
  } else Object.assign(base, { done: editing?.done || false, doneAt: editing?.doneAt || 0 });
  if (await save([base])) { $('sheet').close(); if (date) goto(date); }
};
$('cancel').onclick = () => $('sheet').close();
$('del').onclick = async () => { const i = editing; if (await save([], [i.id])) { $('sheet').close(); toast('삭제했어요.', () => save([i])); } };

/* 조작 */
let tt; function toast(m, undo) { const t = $('toast'); t.hidden = false; t.firstChild.textContent = m; t.lastChild.hidden = !undo; t.lastChild.onclick = () => { t.hidden = true; undo(); }; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 6000); }
document.addEventListener('click', e => {
  const c = e.target.closest('[data-chk]'), o = e.target.closest('[data-id]'), d = e.target.closest('[data-d]');
  if (c) { const t = items.get(c.dataset.chk), n = { ...t, done: !t.done, doneAt: t.done ? 0 : Date.now() }; save([n]).then(ok => ok && n.done && toast('완료했어요.', () => save([t]))); }
  else if (o) edit(items.get(o.dataset.id));
  else if (d) goto(d.dataset.d);
  else if (e.target.id === 'clear') { const x = all().filter(i => i.kind === 'todo' && i.done); save([], x.map(i => i.id)).then(ok => ok && toast(x.length + '개를 삭제했어요.', () => save(x))); }
  else if (e.target.closest('.set')) settings();
  if (e.target.tagName === 'DIALOG') { const r = e.target.getBoundingClientRect(); if (e.clientY < r.top) e.target.close(); }
});
$('add').onclick = () => $('cal').hidden ? edit(null, 'todo', now) : edit(null, 'event', sel);
$('today').onclick = () => goto(now); $('prev').onclick = () => shift(-1); $('next').onclick = () => shift(1);
$('title').onclick = () => { $('ymi').value = ym; $('ym').showModal(); };
$('ymo').onclick = () => { if (/^\d{4}-\d\d$/.test($('ymi').value)) { ym = $('ymi').value; sel = now.slice(0, 7) === ym ? now : ym + '-01'; render(); } };
let tx, ty; $('grid').addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
$('grid').addEventListener('touchend', e => { const x = e.changedTouches[0].clientX - tx, y = e.changedTouches[0].clientY - ty; if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y)) shift(x < 0 ? 1 : -1); }, { passive: true });
$('quick').onsubmit = async e => {
  e.preventDefault(); const title = $('qt').value.trim(), v = document.querySelector('#qd input:checked').value; if (!title) return $('qt').focus();
  if (await save([{ id: crypto.randomUUID(), kind: 'todo', title, memo: '', created: Date.now(), date: v === '' ? '' : ds(dn(local()) + +v), done: false, doneAt: 0 }])) $('qt').value = '';
};
function settings() { $('wst').textContent = port ? '홈 화면 위젯과 연결돼 있어요.' : '홈 화면 위젯과 연결되지 않았어요. 설치한 앱으로 열면 연결돼요.'; $('cnt').textContent = `일정 ${all().filter(i => i.kind === 'event').length}개, 할일 ${all().filter(i => i.kind === 'todo').length}개`; $('conf').showModal(); }
$('cclose').onclick = () => $('conf').close();
$('exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'allinone', version: 1, items: all() })], { type: 'application/json' })); a.download = `allinone-${local()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9e3); };
$('imp').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0]; $('file').value = ''; if (!f) return; $('conf').close();
  try { const j = JSON.parse(await f.text()), x = j.items.map(clean).filter(Boolean); if (!x.length) throw 0;
    const old = x.map(i => items.get(i.id)).filter(Boolean), fresh = x.filter(i => !items.has(i.id)).map(i => i.id);
    if (await save(x)) toast(`${x.length}개를 불러왔어요.`, () => save(old, fresh)); }
  catch { toast('이 앱의 백업 파일이 아니에요.'); }
};
addEventListener('hashchange', route);
const tick = () => { const d = local(); if (d !== now) { if (sel === now) { sel = d; ym = d.slice(0, 7); } now = d; render(); sync(); } };
document.addEventListener('visibilitychange', () => document.hidden || tick()); setInterval(tick, 3e4);

const ready = openDb().then(d => { db = d; db.onversionchange = () => db.close(); return new Promise((ok, no) => { const r = db.transaction('items').objectStore('items').getAll(); r.onsuccess = () => { r.result.forEach(i => items.set(i.id, i)); ok(); }; r.onerror = () => no(r.error); }); });
render();
ready.then(() => { render(); route(); navigator.storage?.persist?.(); }, () => { route(); toast('저장된 내용을 열지 못했어요. 앱을 다시 열어 주세요.'); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
}
