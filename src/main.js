// entry
import { sandbox } from './sandbox.js';
sandbox().catch(e => { console.error(e); document.title = 'error'; });
