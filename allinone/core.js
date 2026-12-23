// 날짜 계산과 위젯용 요약. 화면과 무관해서 Node에서도 테스트할 수 있어요.
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const dn = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const ds = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const local = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  function starts(e, m) { // m일에 이 일정이 시작하는가
    const s = dn(e.date);
    if (m < s || (e.until && m > dn(e.until))) return false;
    if (m === s) return true;
    if (e.repeat === 'd') return true;
    if (e.repeat === 'w') return (m - s) % 7 === 0;
    const a = ds(m), b = e.date;
    if (e.repeat === 'm') return a.slice(8) === b.slice(8);
    if (e.repeat === 'y') return a.slice(5) === b.slice(5);
    return false;
  }
  function occurs(e, n) {
    const s = dn(e.date), len = e.end ? Math.max(0, dn(e.end) - s) : 0;
    if (!e.repeat) return n >= s && n <= s + len;
    for (let k = 0; k <= len; k++) if (starts(e, n - k)) return true;
    return false;
  }
  const byTime = (a, b) => (a.start || '').localeCompare(b.start || '') || a.title.localeCompare(b.title);
  const eventsOn = (items, d) => { const n = dn(d); return items.filter(i => i.kind === 'event' && occurs(i, n)).sort(byTime); };
  const byDue = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.created - b.created;
  function summary(items, today) {
    const events = [], n = dn(today);
    for (let k = 0; k < 60 && events.length < 150; k++)
      for (const e of eventsOn(items, ds(n + k))) events.push({ d: ds(n + k), t: e.start || '', x: e.title.slice(0, 80) });
    const open = items.filter(i => i.kind === 'todo' && !i.done).sort(byDue);
    return { events, todos: open.slice(0, 100).map(t => ({ id: t.id, d: t.date || '', x: t.title.slice(0, 80) })), total: open.length };
  }
  const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(dn(s)) && ds(dn(s)) === s;
  const isTime = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  function clean(o) { // 백업 파일의 항목을 검사해서 아는 필드만 남김
    if (!o || typeof o.id !== 'string' || !/^[\w-]{1,64}$/.test(o.id) || typeof o.title !== 'string' || !o.title.trim()) return null;
    const c = { id: o.id, kind: o.kind, title: o.title.slice(0, 200), memo: String(o.memo || '').slice(0, 2000), created: +o.created || 0, date: isDate(o.date) ? o.date : '' };
    if (o.kind === 'todo') return Object.assign(c, { done: !!o.done, doneAt: +o.doneAt || 0 });
    if (o.kind !== 'event' || !c.date) return null;
    return Object.assign(c, { end: isDate(o.end) && o.end >= c.date ? o.end : c.date, start: isTime(o.start) ? o.start : '', finish: isTime(o.finish) ? o.finish : '', repeat: ['d', 'w', 'm', 'y'].includes(o.repeat) ? o.repeat : '', until: isDate(o.until) ? o.until : '' });
  }
  const api = { pad, dn, ds, local, occurs, eventsOn, byDue, summary, clean };
  if (typeof module !== 'undefined') module.exports = api; else root.core = api;
})(this);
