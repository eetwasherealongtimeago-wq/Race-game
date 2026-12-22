// Career: championships by class, each a short season; records and driving statistics.
import { CAR_BY_ID } from '../data/cars.js';
import { CHAMPIONSHIPS, CHAMP_BY_ID, championshipField } from '../data/career.js';
import { LOCATIONS } from '../world/tracks.js';
import { TIME_NAMES } from '../render/env.js';
import { careerEvent, careerField, layoutName, prizeScale } from '../game/events.js';
import { upgradedCar, ratingOf, rideFor } from '../data/upgrades.js';
import { esc, money } from './dom.js';
import { fmt, ordinal } from './hud.js';

const WN = { clear: 'clear', cloudy: 'cloudy', overcast: 'overcast', rain: 'rain', storm: 'storm', fog: 'fog' };

const roundText = (champ, R) => champ.kind === 'rally'
  ? `${R.stages.length} stage${R.stages.length > 1 ? 's' : ''}: ${R.stages.map(s => layoutName(R.location, s)).join(', ')}`
  : `${layoutName(R.location, R.layout)}, ${R.laps} laps`;

export function careerScreens(M) {
  const prof = () => M.store.profile;

  function career() {
    const p = prof();
    const owned = new Set(p.cars.map(c => c.id));
    const main = M.frame('Career', `
      <div class="panel scroll">
        <div class="list champs">${CHAMPIONSHIPS.map(c => {
          const cs = p.career[c.id];
          const can = c.cars.some(id => owned.has(id));
          const status = cs?.done ? `Finished ${ordinal(cs.finalPos)}` : cs ? `Round ${cs.round + 1} of ${c.rounds.length}` : `${c.rounds.length} rounds`;
          return `<button class="li${can ? '' : ' dim'}" data-id="${c.id}"><b>${esc(c.name)}</b><span>${c.kind === 'rally' ? 'Rally' : 'Circuit'} · ${status}${can ? '' : ' · needs a car'}</span></button>`;
        }).join('')}</div>
      </div>`, { offset: 0.22 });
    main.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => M.open('champ', { id: b.dataset.id })));
  }

  function champ(params) {
    const p = prof(), c = CHAMP_BY_ID[params.id];
    let cs = p.career[c.id];
    const fresh = !cs || cs.done;
    const round = fresh ? 0 : cs.round;
    const eligible = p.cars.filter(x => c.cars.includes(x.id));
    if (!params.uid || !eligible.some(x => x.uid === params.uid)) params.uid = eligible.find(x => x.uid === p.current)?.uid || eligible[0]?.uid;
    const car = eligible.find(x => x.uid === params.uid);
    M.showroom.show(car?.id || c.cars[0], car?.paint, car?.livery, car && rideFor(car));
    const field = car ? careerField(c, car, round) : championshipField(c);
    const rate = (id, u) => ratingOf(upgradedCar(CAR_BY_ID[id], u));
    const ratings = Object.fromEntries(field.map(f => [f.name, rate(f.carId, f.upgrades)]));
    if (car) ratings.You = rate(car.id, car.upgrades);
    const standings = cs && !fresh ? Object.entries(cs.points).sort((a, b) => b[1] - a[1]) : field.map(f => [f.name, 0]).concat([['You', 0]]);
    const rounds = c.rounds.map((R, i) => `<li class="${i < round && !fresh ? 'done' : i === round ? 'next' : ''}"><b>Round ${i + 1}</b><span>${esc(LOCATIONS[R.location].name)} · ${esc(roundText(c, R))}</span><em>${TIME_NAMES[R.time]}, ${WN[R.weather]}${!fresh && cs.results[i] ? ` · ${ordinal(cs.results[i].pos)}` : ''}</em></li>`).join('');
    const main = M.frame(esc(c.name), `
      <div class="panel scroll">
        <section><h2>Cars</h2><p>${c.cars.map(id => esc(CAR_BY_ID[id].name)).join(', ')}</p></section>
        <section><h2>Rounds</h2><ol class="rounds">${rounds}</ol></section>
        <section><h2>Prize money</h2><p>${money(c.prize[0] * prizeScale(p))} for a win · ${money(c.bonus)} for the title</p></section>
        <section><h2>${fresh ? 'Entry list' : 'Standings'}</h2><table class="mini"><thead><tr><th></th><th>Driver</th><th>Rating</th><th>${fresh ? '' : 'Points'}</th></tr></thead><tbody>${standings.slice(0, 10).map(([n, pts], i) => `<tr class="${n === 'You' ? 'me' : ''}"><td>${i + 1}</td><td>${esc(n)}</td><td>${ratings[n] ?? ''}</td><td>${fresh ? '' : pts}</td></tr>`).join('')}</tbody></table></section>
        ${car && Object.keys(car.upgrades || {}).length ? '<p class="note">Rivals tune their cars too, by a little over half of what you gain from upgrades.</p>' : ''}
        ${cs?.done ? `<p class="note">Last season: ${ordinal(cs.finalPos)} in the championship. Starting again begins a new season.</p>` : ''}
      </div>
      <div class="go">
        ${eligible.length ? `${eligible.length > 1 ? `<div class="seg" data-seg="uid">${eligible.map(x => `<button class="${x.uid === params.uid ? 'on' : ''}" data-v="${x.uid}">${esc(CAR_BY_ID[x.id].name)}</button>`).join('')}</div>` : ''}
          <button class="btn" data-act="go" autofocus>${fresh ? 'Start season' : `Race round ${round + 1}`}</button>`
          : `<p class="note">You need one of these cars.</p><button class="btn" data-act="dealer" autofocus>Dealer</button>`}
      </div>`, { offset: 0.22 });
    main.querySelector('[data-seg=uid]')?.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { params.uid = b.dataset.v; M.render(); } });
    main.querySelector('[data-act=dealer]')?.addEventListener('click', () => M.open('dealer', { cls: CAR_BY_ID[c.cars[0]].cls }));
    main.querySelector('[data-act=go]')?.addEventListener('click', () => {
      if (fresh) { p.career[c.id] = { round: 0, points: {}, results: [] }; cs = p.career[c.id]; M.store.save(); }
      p.current = params.uid;
      M.runEvent(careerEvent(M.app, c.id, params.uid));
    });
  }

  function records() {
    const p = prof(), st = p.stats;
    const rows = [];
    for (const [k, cars] of Object.entries(p.records)) {
      const [loc, lay] = k.split('/');
      for (const [id, r] of Object.entries(cars)) rows.push({ where: `${LOCATIONS[loc]?.name} ${layoutName(loc, lay)}`, car: (CAR_BY_ID[id]?.name || id) + (r.rating ? ` (rating ${r.rating})` : ''), time: r.time, kind: r.kind });
    }
    rows.sort((a, b) => a.where.localeCompare(b.where) || a.time - b.time);
    const kmh = M.settings.units !== 'mph';
    M.frame('Records', `
      <div class="panel scroll wide">
        <div class="stats">
          <div><b>${((st.distance || 0) / (kmh ? 1000 : 1609.34)).toFixed(0)}</b><span>${kmh ? 'km' : 'miles'} driven</span></div>
          <div><b>${st.events}</b><span>events</span></div><div><b>${st.wins}</b><span>wins</span></div><div><b>${st.podiums}</b><span>podiums</span></div>
          <div><b>${st.laps}</b><span>laps</span></div><div><b>${st.stages}</b><span>stages</span></div>
          <div><b>${Math.round((st.topSpeed || 0) * (kmh ? 3.6 : 2.23694))}</b><span>top ${kmh ? 'km/h' : 'mph'}</span></div><div><b>${money(st.credits || 0)}</b><span>prize money</span></div>
        </div>
        ${rows.length ? `<table><thead><tr><th>Where</th><th>Car</th><th>Best</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.where)}</td><td>${esc(r.car)}</td><td>${fmt(r.time)} <small>${r.kind === 'stage' ? 'stage' : 'lap'}</small></td></tr>`).join('')}</tbody></table>` : '<p class="note">Your best laps and stage times will be listed here.</p>'}
      </div>`, { offset: 0.27, zoom: 1.45 });
  }

  return { career, champ, records };
}
