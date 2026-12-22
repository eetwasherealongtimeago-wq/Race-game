// The codes screen (five taps on the logo) and the cheat screen, which takes one cheat per visit.
// Codes used before are listed with their effect.
import { CODES, CHEATS, OWNER, enterCode, spinWheel, carOdds, codeWait, waitText } from '../game/codes.js';
import { wheelSvg, turnWheel, oddsList } from './wheel.js';
import { esc } from './dom.js';

// opens the codes screen on the fifth tap of the logo
export function logoTrigger(el, open) {
  let n = 0, last = 0;
  el?.addEventListener('click', () => { const t = performance.now(); n = t - last < 1500 ? n + 1 : 1; last = t; if (n >= 5) { n = 0; open(); } });
}

export function codesScreen(M, p, cheats = false) {
  const prof = M.store.profile, set = cheats ? CHEATS : CODES;
  const used = prof.codes.used.filter(k => set[k]);
  if (p.wheel) return wheelScreen(M, p);
  const main = M.frame(cheats ? 'Cheats' : 'Codes', `
    <div class="panel scroll">
      ${p.done ? '' : '<form class="codeform"><input type="text" name="code" aria-label="Code" placeholder="Enter a code" maxlength="24" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" autofocus><button class="btn" type="submit">Enter</button></form>'}
      <p class="codemsg${p.ok === false ? ' bad' : ''}" role="status">${esc(p.msg || (cheats ? 'One cheat per visit. Each one works once a day.' : 'Each code works once a day.'))}</p>
      ${p.done ? '<button class="btn" data-act="home" autofocus>Done</button>' : ''}
      ${used.length ? `<section><h2>${cheats ? 'Cheats' : 'Codes'} you know</h2><dl class="codes">${used.map(k => { const w = codeWait(prof, k); return `<dt><b>${k}</b><span>${esc(set[k].text)}</span></dt><dd>${w ? `Available ${waitText(w)}` : 'Ready'}</dd>`; }).join('')}</dl></section>` : ''}
      ${!cheats && M.store.owner ? `<section><h2>Owner codes</h2><p class="note">Only you see these. They work as often as you like.</p><div class="ownercodes">${Object.entries(OWNER).map(([k, c]) => `<button data-owner="${k}"><b>${k}</b><span>${esc(c.text)}</span></button>`).join('')}</div></section>` : ''}
    </div>`, { offset: 0.22 });
  main.querySelectorAll('[data-owner]').forEach(b => b.addEventListener('click', () => {
    const r = enterCode(M.store, b.dataset.owner); p.ok = r.ok; p.msg = r.text; M.app.audio?.ui(r.ok ? 'ok' : 'move'); M.render();
    M.root.querySelector(`[data-owner=${b.dataset.owner}]`)?.focus();
  }));
  main.querySelector('form')?.addEventListener('submit', e => {
    e.preventDefault();
    const r = enterCode(M.store, e.target.code.value, cheats);
    p.ok = r.ok; p.msg = r.text; p.done = cheats && r.ok; p.wheel = !!r.wheel;
    M.render();
  });
  main.querySelector('[data-act=home]')?.addEventListener('click', () => M.home0());
}

// one spin, then the prize; the prize is already saved when the wheel starts to turn
function wheelScreen(M, p) {
  p.cars ||= carOdds(M.store.profile); // kept as it was before the spin
  const main = M.frame('Prize wheel', `
    <div class="panel scroll wheelbox">
      ${wheelSvg(p.angle)}
      <div class="wheelside">
        <p class="codemsg" role="status">${esc(p.msg)}</p>
        <button class="btn" data-act="${p.spun ? 'home' : 'spin'}" autofocus>${p.spun ? 'Done' : p.angle === undefined ? 'Spin' : 'Spin again'}</button>
        ${oddsList(p.won, p.cars, p.car)}
      </div>
    </div>`, { offset: 0.22 });
  main.querySelector('[data-act=home]')?.addEventListener('click', () => { for (const k of Object.keys(p)) delete p[k]; M.render(); }); // back to the codes
  const go = main.querySelector('[data-act=spin]');
  go?.addEventListener('click', async () => {
    if (go.disabled) return;
    go.disabled = true;
    const r = spinWheel(M.store);
    if (!r) return M.home0();
    const angle = await turnWheel(main, r.index, { from: p.angle, tick: () => M.app.audio?.ui('move') });
    if (angle === null || !main.isConnected) return;
    Object.assign(p, { spun: !r.again, won: r.index, angle, msg: r.text, car: r.car });
    if (r.car) M.showroom.show(r.car);
    M.app.audio?.ui('ok');
    M.render();
  });
}
