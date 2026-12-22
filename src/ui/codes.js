// Hidden codes screen: a text field, and the codes already entered as buttons.
import { CODES, enterCode } from '../game/codes.js';
import { esc } from './dom.js';

export function codesScreen(M, p) {
  const prof = M.store.profile;
  const main = M.frame('Codes', `
    <div class="panel scroll">
      <form class="codeform"><input type="text" name="code" aria-label="Code" placeholder="Enter a code" maxlength="24" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" autofocus><button class="btn" type="submit">Enter</button></form>
      <p class="codemsg${p.ok === false ? ' bad' : ''}" role="status">${esc(p.msg || '')}</p>
      ${prof.codes.used.length ? `<section><h2>Entered codes</h2><div class="list">${prof.codes.used.filter(k => CODES[k]).map(k => `<button class="li" data-code="${k}"><b>${k}${CODES[k].toggle ? (CODES[k].toggle(prof) ? ' · on' : ' · off') : ''}</b><span>${esc(CODES[k].text)}</span></button>`).join('')}</div></section>` : ''}
    </div>`, { offset: 0.22 });
  const use = (raw, back) => { const r = enterCode(M.store, raw); p.ok = r.ok; p.msg = r.text; M.render(); if (back) M.root.querySelector(`[data-code="${back}"]`)?.focus(); };
  main.querySelector('form').addEventListener('submit', e => { e.preventDefault(); use(e.target.code.value); });
  main.querySelectorAll('[data-code]').forEach(b => b.addEventListener('click', () => use(b.dataset.code, b.dataset.code)));
}

// five quick presses on the logo open the screen
export function codesTrigger(el, open) {
  let n = 0, last = 0;
  el.addEventListener('pointerdown', e => {
    n = e.timeStamp - last < 1500 ? n + 1 : 1; last = e.timeStamp;
    if (n >= 5) { n = 0; el.addEventListener('click', open, { once: true }); }
  });
}
