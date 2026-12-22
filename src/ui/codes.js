// Hidden codes screen: one code per visit. Codes used before are listed with their effect.
import { CODES, enterCode, spinWheel, carOdds, codeWait, waitText } from '../game/codes.js';
import { wheelSvg, turnWheel, oddsList } from './wheel.js';
import { esc } from './dom.js';

export function codesScreen(M, p) {
  const prof = M.store.profile;
  const used = prof.codes.used.filter(k => CODES[k]);
  if (p.wheel) return wheelScreen(M, p);
  const main = M.frame('Codes', `
    <div class="panel scroll">
      ${p.done ? '' : '<form class="codeform"><input type="text" name="code" aria-label="Code" placeholder="Enter a code" maxlength="24" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" autofocus><button class="btn" type="submit">Enter</button></form>'}
      <p class="codemsg${p.ok === false ? ' bad' : ''}" role="status">${esc(p.msg || 'One code per visit. Each code works once a day.')}</p>
      ${p.done ? '<button class="btn" data-act="home" autofocus>Done</button>' : ''}
      ${used.length ? `<section><h2>Codes you know</h2><dl class="codes">${used.map(k => { const w = codeWait(prof, k); return `<dt><b>${k}</b><span>${esc(CODES[k].text)}</span></dt><dd>${w ? `Available ${waitText(w)}` : 'Ready'}</dd>`; }).join('')}</dl></section>` : ''}
    </div>`, { offset: 0.22 });
  main.querySelector('form')?.addEventListener('submit', e => {
    e.preventDefault();
    const r = enterCode(M.store, e.target.code.value);
    p.ok = r.ok; p.msg = r.text; p.done = r.ok; p.wheel = !!r.wheel;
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
  main.querySelector('[data-act=home]')?.addEventListener('click', () => M.home0());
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
