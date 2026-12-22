import { App } from './app.js';
import { DRIVERS } from './ai/driver.js';
import { Menus } from './ui/menus.js';

const app = new App();
const menus = new Menus(app);
window.__game = app; window.__menus = menus;
app.store.connect().then(() => { if (app.state === 'menu') menus.home0(); });

// direct start for development: ?play=race|rally|trial|free&loc=&layout=&car=&ai=&laps=&bot=1
const Q = new URLSearchParams(location.search);
if (!Q.get('play')) menus.home0();
else {
  menus.hide();
  const mode = Q.get('play');
  const loc = Q.get('loc') || (mode === 'rally' ? 'rally' : 'circuit');
  const car = Q.get('car') || (loc === 'rally' ? 'polo_wrc' : 'm3_e30');
  const n = +(Q.get('ai') ?? 5);
  const aicars = (Q.get('aicar') || car).split(',');
  const field = DRIVERS.slice(0, n).map((p, i) => ({ carId: aicars[i % aicars.length], persona: p, name: p.name, paint: { hue: (0.11 + i * 0.137) % 1 } }));
  const rivals = DRIVERS.slice(0, 9).map(p => ({ ...p, carId: aicars[0] }));
  app.startSession({
    mode, location: loc, layout: Q.get('layout') || undefined, laps: +(Q.get('laps') || 3), grid: Q.get('grid') || 'middle',
    player: { carId: car, name: 'You' }, field, rivals, bot: !!Q.get('bot'),
    time: Q.get('time') || 'afternoon', weather: Q.get('weather') || 'clear', title: mode, subtitle: loc,
  });
}
if (Q.get('sandbox')) import('./sandbox.js').then(m => { app.renderer.domElement.remove(); app.ui.remove(); m.sandbox(); });
