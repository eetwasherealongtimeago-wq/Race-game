// Car browser shared by the dealer and the car picker: makers down the left, their cars
// grouped under each name, the selected car's figures on the right.
import { CARS, CAR_BY_ID, CLASSES, COUNTRY, byMaker, makerOf, modelName } from '../data/cars.js';
import { esc, carStats, statRows, wire } from './dom.js';

// o: { title, toggle: { key, label, keep(car) }, note(car), dim(car), spec(car, stats, box), go, start }
// p keeps the class filter, the toggle and the selected car while the screen is open
export function carBrowser(M, p, o) {
  const keep = c => (!p.cls || c.cls === p.cls) && (!p.only || !o.toggle || o.toggle.keep(c));
  const groups = byMaker(CARS.filter(keep));
  const flat = groups.flatMap(g => g[1]);
  if (!flat.some(c => c.id === p.cur)) p.cur = flat[0]?.id;
  const used = Object.entries(CLASSES).filter(([k]) => CARS.some(c => c.cls === k));
  const main = M.frame(o.title, `
    <div class="panel browse">
      <div class="filters">
        <label><span>Class</span><select data-k="cls"><option value="">All classes</option>${used.map(([k, n]) => `<option value="${k}"${p.cls === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        ${o.toggle ? `<button class="tog${p.only ? ' on' : ''}" data-k="only" aria-pressed="${!!p.only}">${esc(o.toggle.label)}</button>` : ''}
        <em>${flat.length} ${flat.length === 1 ? 'car' : 'cars'}</em>
      </div>
      <nav class="makers scroll" aria-label="Makers">${groups.map(([m, l]) => `<button data-m="${esc(m)}">${esc(m)}<i>${l.length}</i></button>`).join('')}</nav>
      <div class="list scroll">${groups.map(([m, l]) => `<section data-m="${esc(m)}"><h3>${esc(m)}<span>${esc(COUNTRY[m] || '')}</span></h3>${l.map(c =>
        `<button class="li${o.dim?.(c) ? ' dim' : ''}" data-id="${c.id}"><b>${esc(modelName(c))}</b><span>${o.note(c)}</span></button>`).join('')}</section>`).join('') || '<p class="note">No cars match these filters.</p>'}</div>
    </div>
    <aside class="spec"></aside>${o.go || ''}`, { offset: 0.36, zoom: 1.45, cls: 'split cars' });
  const spec = main.querySelector('.spec'), list = main.querySelector('.list'), makers = main.querySelector('.makers');
  let timer = 0;
  const show = (id, now) => {
    const c = CAR_BY_ID[id];
    p.cur = id;
    // the model follows a moment later, so running down the list does not load every car
    clearTimeout(timer);
    if (now) M.showroom.show(id); else timer = setTimeout(() => { if (main.isConnected) M.showroom.show(id); }, 160);
    const s = carStats(id);
    spec.innerHTML = `<h3>${esc(s.name)}</h3><p class="kind">${c.year} · ${esc(CLASSES[c.cls])}</p><p>${esc(s.blurb || '')}</p><dl>${statRows(id).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    o.spec?.(c, spec);
    main.querySelectorAll('.li').forEach(b => b.classList.toggle('on', b.dataset.id === id));
    const m = makerOf(c);
    makers.querySelectorAll('button').forEach(b => {
      const on = b.dataset.m === m;
      if (on && !b.classList.contains('on')) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      b.classList.toggle('on', on);
    });
  };
  main.querySelectorAll('.li').forEach(b => {
    b.addEventListener('click', () => show(b.dataset.id));
    b.addEventListener('focus', () => { if (p.cur !== b.dataset.id) show(b.dataset.id); });
    if (o.pick) b.addEventListener('dblclick', () => o.pick(b.dataset.id));
  });
  makers.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const sec = [...list.querySelectorAll('section')].find(x => x.dataset.m === b.dataset.m);
    list.scrollTop = sec.offsetTop - list.offsetTop;
    show(sec.querySelector('.li').dataset.id);
  });
  main.querySelector('select').addEventListener('change', e => { p.cls = e.target.value; M.render(); });
  main.querySelector('.tog')?.addEventListener('click', () => { p.only = !p.only; M.render(); });
  if (p.cur) {
    show(p.cur, true);
    const on = main.querySelector('.li.on');
    on.focus({ preventScroll: true });
    const sec = on.closest('section');
    list.scrollTop = Math.max(0, on.offsetTop - list.offsetTop - (list.clientHeight - on.offsetHeight) / 2);
    if (sec.querySelector('.li') === on) list.scrollTop = Math.min(list.scrollTop, sec.offsetTop - list.offsetTop);
  }
  return main;
}
