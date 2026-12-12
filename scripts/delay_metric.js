// Forsinkelse per reisende: hovedmålet for punktlighet. Hver tur teller med antall reisende om bord (site/data/pax_weights.json).
// Vektet forsinkelse d + d²/60 per reisende straffer store forsinkelser: 10 min teller 12, 30 min 45, 60 min 120 [A].
// Valg av ruteplan bruker T = planlagt ekstra kjøretid (utover togets egen rutetid) + vektet forsinkelse per reisende.
// I tillegg: snittforsinkelse, persentiler, andel over 15 min, Bane NORs andel i rute (mindre tall) og en overskridelseskurve.
const MAXD = 120;   // Lengre forsinkelser legges i siste minuttklasse.
// SEL_W: vekt på vektet forsinkelse i T (standard 1). Høyere vekt gir følsomhet der forsinkelse koster mer enn planlagt reisetid.
const SEL_W = +(process.env.SEL_W || 1);
function finish(A) {
  const tot = A.hist.reduce((a, b) => a + b, 0), exceed = []; let run = tot;
  for (let m = 0; m <= MAXD; m++) { exceed.push(run / tot); run -= A.hist[m]; }   // exceed[m]: andel reisende forsinket minst m min
  const pct = q => { let c = 0; for (let m = 0; m <= MAXD; m++) { c += A.hist[m]; if (c / tot >= q) return m; } return MAXD; };
  // T: planlagt ekstra kjøretid + vektet forsinkelse per reisende. Brukes til å velge ruteplan, så lange planlagte stopp ikke ser punktlige ut.
  return { mean: A.d / A.w, J: A.j / A.w, sched: A.s / A.w, T: A.s / A.w + SEL_W * A.j / A.w, punct: A.ok / A.w, p50: pct(0.5), p90: pct(0.9), p99: pct(0.99), over15: exceed[15], exceed: exceed.slice(0, 61).map(v => +v.toFixed(5)), days: A.days };
}
// parvis forskjell per dag (b − a) med 95 % intervall (normaltilnærming)
function pairDiff(a, b, key) {
  const dd = b.days.map((x, i) => x[key] - a.days[i][key]), n = dd.length, m = dd.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(dd.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1) / n);
  return { mean: m, lo: m - 1.96 * sd, hi: m + 1.96 * sd };
}
module.exports = { finish, pairDiff };
