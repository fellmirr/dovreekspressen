// Velg på nytt blant kandidatene i data/conv_<tag>/ etter vektet forsinkelse per reisende. Skriver data/conv_<tag>/best_J.json.
// Kjør: node scripts/reselect.js <tag>
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const tag = process.argv[2], C = path.join(ROOT, 'data/conv_' + tag);
const files = fs.readdirSync(C).filter(f => /_(ref|plan)_(\d+|par)\.json$/.test(f));
const groups = {}; files.forEach(f => { const m = /^(.*)_(ref|plan)_(\d+|par)\.json$/.exec(f); const k = m[1] + '|' + m[2]; (groups[k] = groups[k] || { key: k, sc: m[2], files: [] }).files.push(path.join(C, f)); });
require('./select_by_punct')(Object.values(groups), 300).then(sel => {
  const best = {}; Object.keys(groups).forEach(k => { best[k] = sel[k].file; console.log(k.padEnd(16), path.basename(sel[k].file), 'T', sel[k].T.toFixed(2), 'plan', sel[k].sched.toFixed(1), 'J', sel[k].J.toFixed(2), 'snitt', sel[k].mean.toFixed(2), 'i rute', (sel[k].w * 100).toFixed(1)); });
  fs.writeFileSync(path.join(C, 'best_J.json'), JSON.stringify(best, null, 1));
  fs.writeFileSync(path.join(C, 'select_J.json'), JSON.stringify(sel.__all.map(a => ({ key: a.key, file: path.basename(a.f), T: a.T, sched: a.sched, J: a.J, mean: a.mean, w: a.w })), null, 1));
});
