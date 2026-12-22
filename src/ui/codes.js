// Hidden codes screen: one code per visit. Codes used before are listed with their effect.
import { CODES, enterCode, codeWait, waitText } from '../game/codes.js';
import { esc } from './dom.js';

export function codesScreen(M, p) {
  const prof = M.store.profile;
  const used = prof.codes.used.filter(k => CODES[k]);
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
    p.ok = r.ok; p.msg = r.text; p.done = r.ok;
    M.render();
  });
  main.querySelector('[data-act=home]')?.addEventListener('click', () => M.home0());
}
