/* Bygger report/rapport.body.html fra regnemodellen (site/model.js og site/ntm.js).
 * Alle tall og figurer i rapporten regnes her, så rapporten og dashbordet alltid stemmer.
 * Kjør: node scripts/make_report.js && python3 scripts/build_report.py
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const M = require(path.join(ROOT, 'site/model.js'));
const N = require(path.join(ROOT, 'site/ntm.js'));

// ------------------------------------------------------------------ formatering
const MINUS = '−';
const nf = (v, d = 0) => (v < 0 && Math.abs(v) >= 0.5 * 10 ** -d ? MINUS : '') + Math.abs(v).toLocaleString('nb-NO', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/[\u00a0\u202f ]/g, '\u00a0');   // hardt mellomrom mellom tusener
const sg = (v, d = 0) => (v > 0 ? '+' : '') + nf(v, d);
const k1 = v => nf(Math.round(v / 1000) * 1000);
const mrd = (v, d = 1) => nf(v, d) + ' mrd. kr';
const pc = (v, d = 0) => nf(v * 100, d) + ' %';
const hm = min => { const m = Math.round(min); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
const tt = min => { const m = Math.round(min); return Math.floor(m / 60) + '\u00a0t\u00a0' + String(m % 60).padStart(2, '0') + '\u00a0min'; };
const clock = min => { const m = Math.round(min); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ------------------------------------------------------------------ kilder
// [nøkkel, forfatter, år (tom hvis ukjent), tittel, lenke]
const SRC = [
  ['r109', 'Finansdepartementet', 2021, 'Rundskriv R-109/2021: Prinsipper og krav ved utarbeidelse av samfunnsøkonomiske analyser', 'https://www.regjeringen.no/globalassets/upload/fin/vedlegg/okstyring/rundskriv/faste/r_109_2021.pdf'],
  ['sd26', 'Samferdselsdepartementet', 2026, 'Samferdselsministeren fikk se første nye fjerntog fra Sveits', 'https://www.regjeringen.no/no/aktuelt/samferdselsministeren-fikk-se-forste-nye-fjerntog-fra-sveits/id3149225/'],
  ['fts', 'Jernbanedirektoratet', 2026, 'Fjerntogstrategi', 'https://www.jernbanedirektoratet.no/content/uploads/2026/04/Fjerntogstrategi.pdf'],
  ['ftn', 'Jernbanedirektoratet', 2026, 'Fjerntogstrategi – notat om samfunnsøkonomisk analyse', 'https://www.jernbanedirektoratet.no/content/uploads/2026/04/Fjerntogstrategi_Notat-samfunnsokonomisk-analyse.pdf'],
  ['ntm6', 'TØI', 2018, 'NTM6 – Transportmodeller for reiser lengre enn 70 km (rapport 1414/2018)', 'https://jernbanedirektoratet.no/content/uploads/sites/4/2022/01/NTM6-Transportmodeller-for-reiser-lengre-enn-70km.pdf'],
  ['vot', 'TØI', 2020, 'Verdsetting av reisetid og tidsavhengige faktorer (rapport 1762/2020)', 'https://www.jernbanedirektoratet.no/content/uploads/sites/4/2021/12/Verdsetting-av-reisetid-og-tidsavhengige-faktorer.pdf'],
  ['oe', 'Oslo Economics', '', 'Beregning av elastisiteter for togreiser', 'https://www.jernbanedirektoratet.no/contentassets/03a365b2dcf04eb6a1779a34752a0fb6/beregning-av-elastisiteter-for-togreiser.pdf'],
  ['vista', 'Vista Analyse', 2022, 'Ada – Vista Analyses modellverktøy for transportanalyser', 'https://www.vista-analyse.no/en/news/ny-rapport-ada-vista-analyses-nye-modellverktoy-for-transportanalyser'],
  ['rvufly', 'TØI og Avinor', 2024, 'Reisevaneundersøkelsen på fly 2023', 'https://kommunikasjon.ntb.no/pressemelding/18242360/reisevaneundersokelsen-pa-fly-2023?lang=no'],
  ['kat', 'Statens innkjøpssenter', '', 'Kategoristrategi reiser', 'https://anskaffelser.no/sites/default/files/kategoristrategi-reiser.pdf'],
  ['hta', 'Regjeringen', '', 'Hovedtariffavtalen i staten 2026–2028 og særavtale om reiser innenlands', 'https://regjeringen.no/contentassets/2baeb58f246849a1ba137bbeb7f20732/no/pdfs/saeravtale-reise-i-norge.pdf'],
  ['dft', 'Department for Transport', 2009, 'Productive use of rail travel time', 'https://assets.publishing.service.gov.uk/media/5a78e4dce5274a277e6904c0/productive-use-of-travel-time.pdf'],
  ['bnsi', 'Bane NOR', 2025, 'Strekningsbeskrivelsen 2.12: Stasjoner med mulighet for innkjøring av flere tog', 'https://orv.banenor.no/strekningsbeskrivelse-for-jernbanenettet/tillegg/artikler/stasjoner-med-mulighet-for-innkjoring-av-flere-tog/'],
  ['bnoppdal', 'Bane NOR', 2026, 'Oppdal stasjon: spor og plattformer', 'https://orv-banenor-no.banenor.no/en/traffic-and-travel/railway-stations/-o-/oppdal/'],
  ['bnotta', 'Bane NOR', 2026, 'Otta stasjon: spor og plattformer', 'https://orv-banenor-no.banenor.no/en/traffic-and-travel/railway-stations/-o-/otta/'],
  ['bnstoren', 'Bane NOR', 2026, 'Støren stasjon: spor og plattformer', 'https://orv-banenor-no.banenor.no/en/traffic-and-travel/railway-stations/-s-/storen/'],
  ['bndombas', 'Bane NOR', 2026, 'Dombås stasjon: spor og plattformer', 'https://orv-banenor-no.banenor.no/en/traffic-and-travel/railway-stations/-d-/dombas/'],
  ['kvukong', 'Asplan Viak for Jernbanedirektoratet', 2020, 'KVU Kongsvingerbanen, kostnadsestimater', 'https://www.jernbanedirektoratet.no/content/uploads/2023/11/kvu-kongsvingerbanen-kostnadsestimater-.pdf'],
  ['jdtronder', 'Jernbanedirektoratet', 2023, 'Transportanalyse og samfunnsøkonomisk analyse av Trønderbanen, halvtimesintervall (NTP 2022–2033, oppdrag 9)', 'https://www.jernbanedirektoratet.no/content/uploads/2023/12/soa-halvtimesintervall-tronderbanen-ntp-22-33-oppdrag-9.pdf'],
  ['vyre10', 'Vy', 2024, 'Rekordmange reiste med Vy i årets første måneder', 'https://www.vy.no/vygruppen/presse-og-nyheter/2024/3330821'],
  ['godsntp', 'Jernbanedirektoratet', 2026, 'Godsstrategi til NTP 2029–2040', 'https://www.jernbanedirektoratet.no/content/uploads/2026/04/Godsstrategi-til-NTP2029-2040.pdf'],
  ['gods', 'Jernbanedirektoratet', 2026, 'Godsstrategi – kapasitetsdimensjonering', 'https://www.jernbanedirektoratet.no/content/uploads/2026/05/Godsstrategi_Kapasitetsdimensjonering.pdf'],
  ['nt', 'Norske tog', '', 'Nye fjerntog', 'https://norsketog.no/en/projects/nye-fjerntog'],
  ['sj', 'Railway Gazette', 2014, 'SJ to refurbish and repower its SJ2000 fleet', 'https://railwaygazette.com/traction-and-rolling-stock/sj-to-refurbish-and-repower-its-sj2000-fleet/39084.article'],
  ['kvam', 'Teknisk Ukeblad', 2019, 'Derfor har de brukt 200 millioner kroner på et 880 meter langt kryssingsspor', 'https://www.tu.no/artikler/derfor-har-de-brukt-200-millioner-kroner-pa-et-880-meter-langt-kryssingsspor/478948'],
  ['t73', 'Wikipedia', '', 'NSB Class 73', 'https://en.wikipedia.org/wiki/NSB_Class_73'],
  ['nt73a', 'Norske tog', '', 'Class 73 – A series', 'https://norsketog.no/en/trains/motor-vehicles/type-73-serie-a'],
  ['nt73b', 'Norske tog', '', 'Class 73 – B series', 'https://norsketog.no/en/trains/motor-vehicles/type-73-serie-b'],
  ['ntar22', 'Norske tog', 2023, 'Årsrapport 2022', 'https://www.norsketog.no/uploads/documents/2022/14970_NT_Arsrapport_2022_rapport_regnskap_NO_enkeltside.pdf'],
  ['nrk2000', 'NRK', 2022, 'Langtur med tog tar lengre tid no enn for 22 år sidan', 'https://www.nrk.no/norge/langtur-med-tog-tar-lengre-tid-no-enn-for-22-ar-sidan-1.16174942'],
  ['snlsig', 'Store norske leksikon', '', 'Signatur – jernbanebetegnelse', 'https://snl.no/Signatur_-_jernbanebetegnelse'],
  ['rg03', 'Railway Gazette', 2003, 'NSB focuses on customer satisfaction', 'https://www.railwaygazette.com/news/nsb-focuses-on-customer-satisfaction/31136.article'],
  ['kvu73b', 'Norconsult for Jernbanedirektoratet', 2023, 'KVU økt kapasitet på regiontog – Vurdering av tiltak kjøretøy', 'https://www.jernbanedirektoratet.no/content/uploads/2025/03/KVU-okt-kapasitet-pa-regiontog_3.5_Vurdering-av-tiltak-kjoretoy-Norconsult.pdf'],
  ['tu73sor', 'Teknisk Ukeblad/NTB', 2025, 'Sørlandsbanen lammet – åtte togsett tatt ut av drift', 'https://www.tu.no/artikler/sorlandsbanen-lammet-atte-togsett-tatt-ut-av-drift/560826'],
  ['nelaug', 'Dagbladet', 2000, 'NSBs kontrollrutiner sviktet', 'https://www.dagbladet.no/nyheter/nsbs-kontrollrutiner-sviktet/65612433'],
  ['jd530', 'Jernbaneverket', 2010, 'Teknisk regelverk JD 530: Traseringstabeller for krengetog', 'https://trv.banenor.no/PDF/Overbygning/530/Vedlegg/T3005C02.pdf'],
  ['tunnel', 'Regjeringen', 2026, 'Betre nettdekning i jernbanetunnelar', 'https://www.regjeringen.no/no/aktuelt/nettdekning-i-tunnel/id3175562/'],
  ['nelldal', 'Nelldal', 2007, 'Substitution mellan tåg och flyg', 'https://www.kth.se/polopoly_fs/1.87154.1397142296!/Menu/general/column-content/attachment/Nelldal2007_SubstitutionTagFlyg.pdf'],
  ['flyv', 'Flyvbjerg, Holm og Buhl', 2005, 'How (in)accurate are demand forecasts in public works projects?', 'https://arxiv.org/pdf/1303.6654'],
  ['nao', 'National Audit Office', 2012, 'The completion and sale of High Speed 1', 'https://www.nao.org.uk/reports/the-completion-and-sale-of-high-speed-1/'],
  ['co2', 'Avinor og Asplan Viak', 2020, 'Sammenligning av persontransport', 'https://www.avinor.no/siteassets/flyplasser/alle-flyplasser/miljo-og-lokalsamfunn/miljorapporter/barekraftig-og-samfunnsnyttig-luftfart-2011/2020_sammenligning-av-persontransport.pdf'],
  ['veil', 'Jernbanedirektoratet', 2024, 'Veileder i samfunnsøkonomiske analyser i jernbanesektoren', 'https://www.jernbanedirektoratet.no/content/uploads/2024/11/Veileder-i-samfunnsokonomiske-analyser-i-jernbanesektoren.pdf'],
  ['sjtt', 'SJ Norge', 2024, 'Rutetabell F6 Oslo S – Trondheim S 2024/25', 'https://www.sj.no/wp-content/uploads/2023/05/dovrebanen-6.pdf'],
  ['ns', 'Bane NOR', '', 'Network Statement 2026, kap. 4.6.3 Prioriteringskriterier', 'https://oppslagsverk.banenor.no/en/network-statement/network-statement-2026/capacity-allocation/'],
  ['ar', 'Jernbanedirektoratet', 2026, 'Årsrapport 2025', 'https://www.jernbanedirektoratet.no/content/uploads/2026/04/Arsrapport-2025-for-Jernbanedirektoratet.pdf'],
  ['jdic', 'Jernbanedirektoratet', 2023, 'Tiltaksanalyse NTP 2025–2036 – Tilbudsbaserte effektpakker for InterCity-strekningene', 'https://jernbanedirektoratet.no/content/uploads/2024/04/NTP-2025-2036-Tilbudsbaserte-effektpakker-for-InterCity-strekningene.pdf'],
  ['venjar', 'Aas-Jakobsen', '', 'InterCity Dovrebanen, Venjar–Langset', 'https://www.aaj.no/prosjekt/intercity-venjar-langset-2/'],
  ['tumjosa', 'Teknisk Ukeblad', 2017, 'Her skulle togene kjørt i 200 kilometer i timen', 'https://www.tu.no/artikler/her-skulle-togene-kjort-i-200-kilometer-i-timen/378880'],
  ['osm', 'OpenStreetMap-bidragsytere', '', 'Banegeometri og skiltet hastighet', 'https://www.openstreetmap.org/'],
  ['t18', 'Jernbanedirektoratet', 2018, 'T18 Godstrafikk – tilbudskonsept', ''],
  ['entur', 'Entur', 2026, 'Ruteplan for persontog (NeTEx)', 'https://developer.entur.org/'],
  ['punkt', 'Bane NOR', 2025, 'Punktlighet og regularitet, oktober 2025', 'https://www.banenor.no/contentassets/a0ec04f5ba024597a67664b227c6dbe8/punktlighet-og-regularitet-oktober-2025.pdf'],
  ['std', 'Jernbanedirektoratet', 2017, 'Standard for dimensjonering av jernbanekapasitet', 'https://www.jernbanedirektoratet.no/content/uploads/2023/12/jernbanedirektoratets-standarder-for-kapasitetsplanlegging.pdf'],
  ['ntpsvar', 'Samferdselsdepartementet', 2024, 'Svar på spørsmål 22 om Nasjonal transportplan 2025–2036', 'https://www.regjeringen.no/contentassets/1f3c2b9d2674457d9adfabfb216d2a5d/30-april/svar-pa-sporsmal-22.pdf'],
  ['prop1s', 'Samferdselsdepartementet', 2026, 'Prop. 1 S (2026–2027), om togmateriell og Sørlandsbanen', 'https://www.regjeringen.no/no/dokumenter/prop.-1-s-20262027/id3175333/?ch=2'],
  ['tpn', 'Jernbanedirektoratet', 2026, 'Veiledende kunngjøring, Trafikkpakke Nord', 'https://eu.eu-supply.com/ctm/Supplier/PublicPurchase/461822/0/0?b=DFO'],
  ['hamar', 'Bane NOR', 2026, 'Utsetter åpning av dobbeltspor på Hamar', 'https://www.banenor.no/prosjekter/alle-prosjekter/dobbeltspor-gjennom-stange-kommune/2026/utsetter-apning-av-dobbeltspor-pa-hamar/'],
  ['ertms', 'Stortinget', 2025, 'Skriftlig spørsmål om ERTMS på type 72 og 73', 'https://www.stortinget.no/no/Saker-og-publikasjoner/Sporsmal/Skriftlige-sporsmal-og-svar/Skriftlig-sporsmal/?qnid=112530'],
  ['ntertms', 'Norske tog', '', 'ERTMS om bord i togene', 'https://www.norsketog.no/en/projects/ermts'],
  ['bnkap', 'Bane NOR', '', 'Kapasitet på jernbane (oppslagsverk)', 'https://oppslagsverk.banenor.no/jernbanekompetanse/kapasitet-pa-jernbane/'],
  ['stab', 'Regjeringen', 2024, 'Tiltaksplan for bedre driftsstabilitet, vedlegg 1', 'https://regjeringen.no/contentassets/17a4bb22a24a43a3a270f83c8868e9f7/vedlegg-1-tiltaksplan-for-bedre-driftsstabilitet.pdf'],
  ['jdmat', 'Jernbanedirektoratet', '', 'Dagens og fremtidig togmateriell', 'https://www.jernbanedirektoratet.no/jernbanen-i-norge/dagens-og-fremtidig-togmateriell/'],
  ['mantena', 'Mantena', 2024, 'Mantena sier opp vedlikeholdsavtalen med Go-Ahead', 'https://mantena.no/?p=2345'],
  ['x2000', 'Railvolution', 2023, 'SJ class X2000 modernisation progress', 'https://www.railvolution.net/news/sj-class-x2000-modernisation-progress'],
  ['nrksor', 'NRK', 2026, 'Punktlighet og passasjertall på Sørlandsbanen synker', 'https://www.nrk.no/sorlandet/punktlighet-og-passasjertall-pa-sorlandsbanen-synker---frykter-avvikling-1.17734809'],
  ['nrkkreng', 'NRK', 2022, 'Frykter lengre reisetid når tog skal byttes ut', 'https://www.nrk.no/sorlandet/frykter-lengre-reisetid-nar-tog-skal-byttes-ut-1.16071922'],
  ['tusor', 'Teknisk Ukeblad', 2026, 'Over halvparten av avgangene på Sørlandsbanen innstilt hittil i år', 'https://www.tu.no/nyhetsstudio/106948'],
  ['jddovre', 'Jernbanedirektoratet', '', 'Dovrebanen', 'https://www.jernbanedirektoratet.no/jernbanestrekning/dovrebanen/'],
  ['jdsor', 'Jernbanedirektoratet', '', 'Sørlandsbanen', 'https://www.jernbanedirektoratet.no/jernbanestrekning/sorlandsbanen/'],
  ['jdpass', 'Jernbanedirektoratet', 2024, 'Nasjonal potensialanalyse, passasjeranalysen', 'https://www.jernbanedirektoratet.no/content/uploads/2025/10/Nasjonal-potensialanalyse_Passasjertallanalyse.pdf'],
  ['krengsor', 'Stortinget', 2024, 'Skriftlig spørsmål om Sørlandsbanen', 'https://www.stortinget.no/no/Saker-og-publikasjoner/Sporsmal/Skriftlige-sporsmal-og-svar/Skriftlig-sporsmal/?qnid=89834'],
  ['kurver', 'Bane NOR', '', 'Sporgeometri', 'https://oppslagsverk.banenor.no/jernbanekompetanse/overbygning/sporets-trase/sporgeometri/'],
  ['sjq4', 'SJ', 2026, 'Bokslutskommuniké januari–december 2025', 'https://cdn.sj.se/files/hulddl9x/production/e4fcbe897fce2cadf3954a549805fc45b4ae24ef.pdf/SJ%202025-Q4.pdf'],
  ['jvnu', 'Järnvägar.nu', 2026, 'Fler resenärer och ökad vinst för SJ', 'https://jarnvagar.nu/fler-resenarer-och-okad-vinst-for-sj/'],
  ['sjq3', 'SJ', 2026, 'Delårsrapport januar–september 2026', 'https://cdn.sj.se/files/hulddl9x/production/233db908ba44463c34c0fb00cfc03e5e808b44fb.pdf/SJ-Q3-26-t.pdf'],
  ['flirt', 'Global Railway Review', 2023, 'The state-of-the-art long-distance train soon to be running in Norway', 'https://www.globalrailwayreview.com/article/143023/the-state-of-the-art-long-distance-train-soon-be-running-in-norway/'],
  ['gjp', 'Jernbanedirektoratet', 2026, 'Gjennomføringsplan for NTP 2025–2036', 'https://www.jernbanedirektoratet.no/content/uploads/2026/06/Gjennomforingsplan-realisering-av-NTP-25-36_budsjett2026.pdf'],
  ['hegg', 'Bane NOR og Jernbanedirektoratet', 2020, 'Mulighetsstudie Heggstadmoen', 'https://www.jernbanedirektoratet.no/content/uploads/2023/11/mulighetsstudie-heggstadmoen.pdf'],
  ['lokal', 'Jernbanedirektoratet', 2024, 'Lokaltog i Trondheim', 'https://www.jernbanedirektoratet.no/content/uploads/2025/01/Lokaltog-i-Trondheim-Hovedrapport.pdf'],
  ['kapn', 'Jernbanedirektoratet', 2026, 'Fjerntogstrategi – notat om kapasitetsdimensjonering', 'https://www.jernbanedirektoratet.no/content/uploads/2026/04/Fjerntogstrategi_Notat-kapasitetsdimensjonering.pdf'],
  ['karbon', 'Finansdepartementet', 2024, 'Karbonprisbaner for bruk i samfunnsøkonomiske analyser i 2025', 'https://www.regjeringen.no/no/tema/okonomi-og-budsjett/statlig-okonomistyring/karbonprisbaner-for-bruk-i-samfunnsokonomiske-analyser-i-2025/id3080821/'],
  ['ssb', 'SSB', '', 'Folketall i kommunene', 'https://www.ssb.no/befolkning/folketall/statistikk/befolkning'],
  ['bygg', 'Multiconsult', 2023, 'Kostnadsestimat for kapasitetsøkende tiltak på eksisterende baner', 'https://www.jernbanedirektoratet.no/content/uploads/2023/11/not-010-kostnadsestimat-kapasitetsokende-tiltak-eksisterende-baner.pdf']
];
const SK = {}; SRC.forEach(s => { SK[s[0]] = s; });
const kilde = id => { if (!SK[id]) throw new Error('ukjent kilde ' + id); return SK[id]; };
const lenke = (url, txt) => url ? `<a href="${url}">${txt}</a>` : txt;
// Referanse i margnotat: «Forfatter (år): Tittel.», med tittelen lenket
const ref = (...ids) => ids.map(id => { const [, a, y, t, u] = kilde(id); return `<span class="cit">${a}${y ? ` (${y})` : ''}: ${lenke(u, `<i>${t}</i>`)}${/[.?!]$/.test(t) ? '' : '.'}</span>`; }).join(' ');
// Kort referanse der margnotat ikke passer (tabeller, figurtekster, forutsetninger): «Forfatter år», lenket
const srcA = (...ids) => ids.map(id => { const [, a, y, , u] = kilde(id); return lenke(u, a + (y ? ' ' + y : '')); }).join('; ');
const src = (...ids) => `(${srcA(...ids)})`;
// Margnotat: nummereres med CSS-teller
const sn = html => `<span class="snm" aria-hidden="true"></span><span class="sn">${html}</span>`;
// Sammenleggbar boks for detaljer som bryter fortellingen
const more = (title, body) => `<details class="more"><summary>${title}</summary><div class="dbody">${body}</div></details>`;

// ------------------------------------------------------------------ modellen
const plan = M.preset('lean');
const R = M.run(plan), E = R.economics, INV = R.investment;
// Ekspressens rutetid i hele rapporten er den samme som i økonomien (E.T): den simulerte ruteplanen med planens rutetillegg.
// Etappetidene skaleres likt, så rutetabellen summerer til den.
const T = Object.assign({}, R.time, { total: E.T, segments: R.time.segments.map(g => Object.assign({}, g, { min: g.min * E.T / R.time.total })) });
const run = f => { const s = M.clone(plan); f(s); const r = M.run(s); return { r, e: r.economics, t: r.economics.T, inv: r.investment.total }; };
const today = M.run(M.preset('today'));
// F6 med planen: endring i ruteplanen for de beholdte dagavgangene (ordPenalty, fra scripts/f6_penalty.js).
// Detaljene per avgang brukes bare når fila hører til verdien i modellen.
const F6P = (() => { const f = path.join(ROOT, 'data/experiments/f6_penalty.json'); if (!fs.existsSync(f)) return null;
  const d = JSON.parse(fs.readFileSync(f)); return d.value === plan.ordPenalty ? d : null; })();
const F6_TXT = plan.ordPenalty >= 0.05 ? `rundt ${nf(plan.ordPenalty, 1)} minutter lengre ruteplan` : plan.ordPenalty <= -0.05 ? `rundt ${nf(-plan.ordPenalty, 1)} minutter kortere ruteplan` : 'omtrent samme ruteplan som i referansen';
const F6_DEP = id => { const m = /^F6 (.*) (\d\d):(\d\d)$/.exec(id); return m ? `${m[2]}.${m[3]} fra ${m[1].replace(/ S$/, '')}` : id; };
const F6_MAX = F6P ? F6P.rows.reduce((a, r) => Math.abs(r.d) > Math.abs(a.d) ? r : a) : null;
const F6_MAX_TXT = F6_MAX && Math.abs(F6_MAX.d) >= 0.5 ? ` Mest endres avgangen ${F6_DEP(F6_MAX.id)}, ${sg(F6_MAX.d, 1)} minutter.` : '';
const ROUTE_KM = M.SEGMENTS.reduce((a, g) => a + g.km, 0), pairKm = 2 * 365 * ROUTE_KM;   // togkm i året for én avgang i hver retning
const krOrd = M.MARKET.ordPairCost * 1e6 / pairKm, krExp = E.opex * 1e6 / (M.nDeps(plan) * pairKm);   // kr per togkm
const K = plan.ntmScale;
// Oppstart: ruteendringen i desember 2033. Ett år etter at dobbeltsporet til Hamar etter planen er ferdig, og med tid til nye fjerntog på Sørlandsbanen. Krever politisk vilje [A]. Nye tog når de oppgraderte er utslitt.
const START = 2033, NEW_YEAR = START + 20;
// Krengesystemet: fornyelse per sett og ekstra vedlikehold i året, og hva det koster i nåverdi
const PER_SET = (0.080 + M.MARKET.tiltOverhaul + 0.018) * 1000, TILT_OVH = M.MARKET.tiltOverhaul * 1000, TILT_MAINT = M.MARKET.tiltMaint;
const tiltCost = (() => { const o = M.MARKET.tiltOverhaul, m = M.MARKET.tiltMaint; M.MARKET.tiltOverhaul = 0; M.MARKET.tiltMaint = 0; const v = M.run(plan).economics.npv; M.MARKET.tiltOverhaul = o; M.MARKET.tiltMaint = m; return v - E.npv; })();
const T73_POOL = 14;
const lifeNpv = L => npvP(run(s => { s.fleetLife = L; }).e);   // type 73A i drift, desember 2022 (norsk Wikipedia)
// Nullpunkt: hvor treg ekspressen kan bli før modellens netto nåverdi, uten punktlighet, går i null (bare reisetiden endres)
const BREAK_T = (() => { let lo = T.total, hi = T.total + 90; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, s = M.clone(plan); s.ttOverride = m; if (M.run(s).economics.npv > 0) lo = m; else hi = m; } return lo; })();
// Bildekreditering. Akvarellene er bearbeidet fra foto; rettighetene avklares med fotografene før publisering.
// Figurteksten viser bare fotografen; kilde og lisens står i en liten boks ved musepeker eller fokus, og i listen «Bilder».
const LIC = {
  'by-sa': '<a href="https://creativecommons.org/licenses/by-sa/4.0/deed.no">CC BY-SA 4.0</a>',
  by: '<a href="https://creativecommons.org/licenses/by/2.0/deed.no">CC BY 2.0</a>',
  cc0: '<a href="https://creativecommons.org/publicdomain/zero/1.0/deed.no">CC0</a>'
};
const IMG = {
  hero: { what: 'Dovreekspressen ved Vålåsjø', own: true, note: '3D-illustrasjon av type 73A i 130 km/t. Landskapet er stilisert. En slak S-kurve er lagt inn for å vise hvordan toget krenger. Høydedata © Kartverket via <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen Terrain Tiles</a>. Sportrasé © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap-bidragsytere</a>. Toget er modellert med utgangspunkt i <a href="https://www.norsketog.no/tog/motorvognsett/type-73-serie-a">Norske togs vognskisser</a> og <a href="https://www.sj.no/bildebank/">SJ Norges bilder</a>.' },
  kontor: { what: 'Kontorvogna', own: true, reuse: `Fri til bruk uten kreditering (${LIC.cc0}).` },
  dombas: { what: 'Tunnelene nord for Dombås', name: 'Jan-Tore Egge', src: 'https://commons.wikimedia.org/wiki/File:Tunneler_nord_for_Domb%C3%A5s_stasjon.jpg', lic: LIC['by-sa'], reuse: 'Akvarellen deles på samme vilkår.' },
  hjerkinn: { what: 'Kryssingssporet på Hjerkinn', name: 'Morten Jensen', src: 'https://commons.wikimedia.org/wiki/File:Hjerkinn_2009_(9050540644).jpg', lic: LIC.by, reuse: 'Bearbeidingen er fri, men fotografen må krediteres ved videre bruk.' },
  anlegg: { what: 'Bygging av kryssingsspor', name: 'Njål Svingheim', org: 'Jernbanedirektoratet' },
  outro: { what: 'Dovrefjell', name: 'Geir A. Granviken' }
};
// detaljer: kilde, lisens og vilkår for videre bruk
const imgDetails = c => [c.src ? `Originalfoto på <a href="${c.src}">Wikimedia Commons</a>.` : c.org ? `Originalfoto: ${c.org}.` : '', c.lic ? `Lisens: ${c.lic}.` : '', c.reuse || '', c.note || ''].filter(Boolean).join(' ');
const credit = k => {
  const c = IMG[k], label = c.own ? 'Illustrasjon laget for rapporten' : `Akvarell etter foto av ${c.name}`, d = imgDetails(c);
  return d ? `<span class="crd" tabindex="0">${label}<span class="crdtip" role="tooltip">${d}</span></span>.` : label + '.';
};
// Kontorvogna: tjenestereisende per avgang, og hva ett sete færre per sett koster når ekspressen er full
const BIZ_PER_DEP = ((E.e2e - E.policy) * M.MARKET.businessShare + E.policy) / (M.nDeps(plan) * 2 * 365);
const seatE = n => { const s0 = M.MARKET.seatsPerSet; M.MARKET.seatsPerSet = n; const v = M.run(plan).economics; M.MARKET.seatsPerSet = s0; return v; };
const seatNpv = n => seatE(n).npv;
const SEAT_VALUE = (E.npv - seatNpv(M.MARKET.seatsPerSet - 12)) / 12;   // mrd. kr per sete
// Kontorvogna i eksempelet: 14 rader med tre seter
const OFFICE_ROWS = 14, OFFICE_SEATS = OFFICE_ROWS * 3;
// Komfortgevinsten gjelder hele ekspressen. Følsomhet: uten gevinst, og med gevinst bare for kontorplassene
// (andel = kontorplasser per avgang / reisende om bord på travleste strekning)
const ONBOARD = E.load * M.MARKET.seatsPerSet * M.setsPerTrain(plan), OFFICE_PER_DEP = OFFICE_SEATS * M.setsPerTrain(plan);
const OFFICE_SHARE = Math.min(1, OFFICE_PER_DEP / ONBOARD);
const E_NO_COMFORT = (() => { const s = M.clone(plan); s.comfort = 0; return M.run(s).economics; })();
const E_OFFICE_COMFORT = (() => { const s = M.clone(plan); s.comfort = plan.comfort * OFFICE_SHARE; return M.run(s).economics; })();
const TALL = ['null', 'én', 'to', 'tre', 'fire', 'fem', 'seks', 'sju', 'åtte', 'ni', 'ti'];
const Tall = n => TALL[n][0].toUpperCase() + TALL[n].slice(1);
const ND = M.nDeps(plan), SETS = E.sets;
const FLEET_SET = INV.items.find(x => x.id === 'fleet').value / SETS * 1000;   // mill. kr per oppgradert sett med utvikling og påslag
// Fire avganger krever flyvende kryssinger på to korte dobbeltspor (Kvam–Sjoa og Oppdal–Ulsberg)
const four = run(s => { s.perDir = 4; }), fourIsl = run(s => { s.perDir = 4; s.islands = true; });
const fourIslHi = run(s => { s.perDir = 4; s.islands = true; s.ntmScale = 1.5; }), planHi = run(s => { s.ntmScale = 1.5; });
const islKm = M.ISLANDS.reduce((a, i) => a + i.km, 0), islInv = fourIsl.inv - four.inv;
const islBreak0 = M.ISLAND_COST * four.e.npv / (four.e.npv - fourIsl.e.npv);              // mrd. kr per km der fire avganger går i null
const islBreakPlan = M.ISLAND_COST * (four.e.npv - E.npv) / (four.e.npv - fourIsl.e.npv);   // der fire avganger blir like gode som planen
// Avgangstider valgt av scripts/optimize_timetable.js: ingen forbikjøringer og ingen klynger på enkeltsporet
const TTP = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/timetable_plan.json')));
// Ordinære F6-dagavganger med planen: morgen og ettermiddag/kveld i hver retning (scripts/select_ord2.js, keepF6 i simuleringen)
const ORD_KEEP = { N: ['08:02', '18:02'], S: ['09:52', '15:27'] };
if (ORD_KEEP.N.length !== plan.ordDeps || ORD_KEEP.S.length !== plan.ordDeps) throw new Error('ORD_KEEP stemmer ikke med ordDeps i modellen');
const ordKept = t => (t.fra === 'Oslo S' ? ORD_KEEP.N : ORD_KEEP.S).includes(t.avgangstid);   // belegg-rad for en beholdt avgang
const ORD_SAVED = Math.max(0, 5 - plan.ordDeps) * M.MARKET.ordPairCost;   // mill. kr i året spart på færre ordinære avganger (ordSaved i modellen)
const ORD_SEATS = M.MARKET.ordSeatsPerSet;   // sitteplasser i et nytt fjerntog, åtte vogner, versjonen med sovekupeer
const ORD_SEATS_DAY = 542;                    // samme tog i ren dagversjon [K: Global Railway Review 2023]
// Ekspressen: antall avganger per retning med to sett koblet sammen, og seter i et dobbelt og et enkelt tog
const ND2 = M.nDouble(plan), SEATS1 = M.MARKET.seatsPerSet, SEATS2 = 2 * M.MARKET.seatsPerSet;
// Plassene i en full ekspress fordeles med pris (standard) eller tilfeldig (følsomhet)
const RATION_PRICE = plan.rationing === 'price';
const E_RATION_ALT = (() => { const s = M.clone(plan); s.rationing = RATION_PRICE ? 'random' : 'price'; return M.run(s).economics; })();
// Resultater fra trafikksimulatoren (scripts/sim_results.js)
const SR = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sim_results.json')));
// Punktlighet vektet etter reisende (scripts/sim_weighted.js): hovedmålet for punktlighet
const SW = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sim_weighted.json'))).rows;
const PWT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pax_weights.json')));
// Forsøk i trafikksimulatoren, snitt over gjentakelsene: ekstra kryssingsspor utover godsstrategien (scripts/explore_gods.js)
// og hvor tungt forsinkelse veier (scripts/explore_weight.js). Sum = netto nåverdi + forsinkelse for de reisende + godstogenes forsinkelse
// + lengre planlagt kjøretid for regiontogene (regPV; 0 når forsøksfila mangler feltet).
const NS = require('./npv_sum');
const readX = f => JSON.parse(fs.readFileSync(path.join(process.env.REPORT_XDIR || path.join(ROOT, 'data/experiments'), f)));   // REPORT_XDIR: annen mappe, for kontroll
const XG1 = readX('explore_gods_1.json'), XG2 = readX('explore_gods_2.json'), XW = readX('explore_weight.json');
const pvF = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const FR_PV = d => -d * 14 / 60 * 17000 * 300 / 1e9 * pvF(M.GROWTH.value);   // godstogenes forsinkelse i nåverdi, som i explore_weight.js
// Passasjerdelen av ventekostnaden i netto nåverdi (mrd. kr) med n ekstra spor. Den legges tilbake i summen med verdsatt
// forsinkelse, så de reisendes venting ikke telles to ganger. Brukes når forsøksfila mangler tallet.
const WAIT_PV = n => run(s => { s.loops = n > 0; s.loopCount = Math.max(1, n); }).e.waitPaxPV;
const avgBy = (rows, key) => { const g = {}; rows.forEach(r => { const k = key(r); (g[k] = g[k] || []).push(r); });
  return Object.values(g).map(v => { const o = Object.assign({}, v[0], { n: v.length }); ['npv', 'dHours', 'dFreight', 'delayPV', 'expTime'].forEach(f => { o[f] = v.reduce((a, r) => a + r[f], 0) / v.length; });
    o.freightPV = v[0].freightPV !== undefined ? v.reduce((a, r) => a + r.freightPV, 0) / v.length : FR_PV(o.dFreight);
    o.waitPV = v[0].waitPV !== undefined ? v.reduce((a, r) => a + r.waitPV, 0) / v.length : WAIT_PV((o.loops || []).length);
    o.regPV = v[0].regPV !== undefined ? v.reduce((a, r) => a + r.regPV, 0) / v.length : 0;
    // Samme grunnlag som hovedtallet (scripts/npv_sum.js): modellens netto nåverdi over analyseperioden med forsøkets rutetid og
    // F6-endring, hele ventekostnaden lagt tilbake, og de målte postene regnet om fra 75 år til analyseperioden. Forsøkene målte ikke
    // godstogenes planlagte kjøretid eller nattogene, så de er ikke med her.
    const s = M.clone(plan); s.ttOverride = o.expTime; s.ordPenalty = o.f6; if (o.meet !== undefined) s.meetAllow = o.meet;
    const nl = (o.loops || []).length; s.loops = nl > 0; s.loopCount = Math.max(1, nl);
    const e = M.run(s).economics, k = NS.pvF(M.GROWTH.value, e.horizon) / pvF(M.GROWTH.value);
    o.npv = e.npv; o.waitPV = e.waitPV; o.delayPV *= k; o.freightPV *= k; o.regPV *= k;
    o.sum = o.npv + o.waitPV + o.delayPV + o.freightPV + o.regPV; return o; }); };
const xw = avgBy(XW.rows, r => r.F + '|' + r.id);

// ------------------------------------------------------------------ hovedtallet: netto nåverdi med punktlighet
// Netto nåverdi med punktlighet (scripts/npv_sum.js): modellens netto nåverdi med ventekostnaden lagt tilbake, og i stedet
// det simuleringen måler: forsinkelse for de reisende (3 × tidsverdi), lengre planlagt kjøretid for regiontogenes og nattogenes
// reisende, godstogenes forsinkelse og planlagte kjøretid, og driftskostnaden for persontogenes planlagte kjøretid.
// Endringene er planen mot referansen i hovedsimuleringen (data/sim_weighted.json, 500 dager). Jernbanedirektoratets veileder
// bruker 2,5 i regneeksempelet (tabell 6-2); de gjeldende vektene står i SAGA og bygger på TØI-rapport 1762/2020.
const PWJ = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pax_weights.json')));
const PW = 3;                                                                             // forsinkelse veier 3 ganger vanlig reisetid
const PW_SENS = [2.5, 5, 8];                                                              // følsomhet: veilederens eksempel, 5 og 8
if (!SW.ref.sched || !SW.plan.sched) throw new Error('mangler sched i data/sim_weighted.json; kjør scripts/sim_weighted.js');
const paxHours = r => Object.values(r.lines).reduce((a, x) => a + x.pax * x.mean, 0) / 60;   // persontimer forsinkelse per dag, alle persontog
const D_PAX_HOURS = paxHours(SW.plan) - paxHours(SW.ref);                                 // timer per dag ut over referansen
const D_FREIGHT = SW.plan.freight - SW.ref.freight;                                       // min per godstog ut over referansen
const PLANNED = NS.plannedHours(SW.ref, SW.plan, PWJ);                                    // planlagt kjøretid: persontimer og togtimer per dag
const REG_HOURS = PLANNED.regHours, FREIGHT_SCHED_H = PLANNED.freightTrainHours;
const SIM_D = { paxLines: NS.paxLines(SW.ref.lines, SW.plan.lines), freightDelay: D_FREIGHT, planned: PLANNED };
const npvS = (e, F = PW) => NS.sum(e, SIM_D, F);
const npvP = (e, F = PW) => npvS(e, F).total;
const bcrP = (e, F = PW) => npvP(e, F) * 1000 / e.budgetPV;
const PARTS = npvS(E).parts, PAX_DELAY_PV = F => npvS(E, F).parts.paxDelay;
const REG_PV = PARTS.planned, FREIGHT_DELAY_PV = PARTS.freight;
const DELAY_PV = F => npvS(E, F).total - E.npv - E.waitPV;                                 // alt simuleringen måler, i nåverdi
const NPV = npvP(E), BCR = bcrP(E);
const SAVES = E.budgetPV <= 0;                                                            // planen sparer staten penger i nåverdi; da gir «per budsjettkrone» ikke mening
const fBcr = e => e.budgetPV <= 0 ? 'staten sparer' : sg(bcrP(e), 2);                                                       // hovedtallet
const NPV_PARTS = [['Modellens netto nåverdi', E.npv], ['Ventekostnaden i modellen, lagt tilbake (simuleringen måler den)', E.waitPV], ['Forsinkelse for de reisende', PARTS.paxDelay], ['Lengre ruteplan for regiontogenes og nattogenes reisende', PARTS.planned], ['Godstogenes forsinkelse og ruteplan', PARTS.freight], ['Drift av persontogenes lengre ruteplan', PARTS.trainOps]];
// Vekten der netto nåverdi med punktlighet går i null (lineært i vekten)
const PW_ZERO = npvP(E, 0) / (-PAX_DELAY_PV(1));
// Tiltakskostnad per tonn CO₂ med punktlighet: netto kostnad uten CO₂-gevinsten, delt på sparte tonn (som co2Cost i modellen)
// Nullpunkt med punktlighet: hvor mye raskere eller tregere ekspressen kan bli før hovedtallet går i null (bare reisetiden endres)
const BREAK_TP = (() => { const f = m => { const s = M.clone(plan); s.ttOverride = m; return npvP(M.run(s).economics); }; let lo = T.total - 90, hi = T.total + 90;
  if (f(lo) <= 0 || f(hi) > 0) return null; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } return lo; })();
const co2CostP = e => (e.pvB.co2 - npvP(e) * 1000) / (e.co2Tonnes * e.pvFactor) * 1e6;
const GODS = XG1.gods, GODS_NEW = XG1.godsNew;   // godsstrategiens grunnalternativ, bygget i både referansen og planen
const loopName = l => l.length ? l.join(' og ') : 'Ingen ekstra spor';
// Summen varierer med rundt ±0,4 mrd. kr mellom optimeringer av samme oppsett. Mindre forskjeller er ikke sikre.
const NOISE = Math.round(0.4 * NS.pvF(M.GROWTH.value, E.horizon) / pvF(M.GROWTH.value) * 10) / 10;   // ±0,4 mrd. kr over 75 år mellom optimeringer av samme oppsett, regnet om til analyseperioden
const fmtF = F => F <= 10 && Number.isInteger(F) ? TALL[F] : nf(F);
const meetTxt = m => m === 0 ? 'ingen møtetid' : `${nf(m, 1)} minutter`;
// Vekt på forsinkelse: for hver vekt, summen per møtetid uten ekstra spor, beste møtetid og planens møtetid
const wAt = (F, meet) => xw.find(r => r.F === F && r.meet === meet && !r.loops.length);
const W_MEETS = [...new Set(xw.filter(r => !r.loops.length).map(r => r.meet))].sort((a, b) => a - b);
const WV = XW.factors.map(F => {
  const rs = W_MEETS.map(m => wAt(F, m)).filter(Boolean), p = wAt(F, plan.meetAllow);
  const best = rs.length ? rs.reduce((a, b) => b.sum > a.sum ? b : a) : null;
  return { F, rs, best, p, gap: best && p ? best.sum - p.sum : null };
}).filter(v => v.p);
const W0 = WV[0];   // hovedscenariet, laveste vekt
// Mer rutetillegg i F6-kjøretiden (scripts/explore_f6slack.js): snittforsinkelse for F6 per tillegg
const F6SLACK_TXT = (() => {
  const f = path.join(ROOT, 'data/experiments/explore_f6slack.json'); if (!fs.existsSync(f)) return '';
  const rows = JSON.parse(fs.readFileSync(f)).rows || [], sup = [...new Set(rows.map(r => r.sup))].sort((a, b) => a - b);
  if (sup.length < 2) return '';
  const av = x => { const r = rows.filter(q => q.sup === x); return r.reduce((a, q) => a + q.f6mean, 0) / r.length; }, base = av(sup[0]), more = sup.slice(1).map(av);
  return Math.min(...more) >= base - 0.2 ? ` Mer rutetillegg i kjøretiden, ${nf(sup[1])}–${nf(sup[sup.length - 1])} % i stedet for ${nf(sup[0])} %, gir heller ikke mindre forsinkelse.` : '';
})();
// Ekstra kryssingsspor: snitt over alle optimeringer i begge forsøkene (samme oppsett: møtetid 0, vekt 3)
const xg = avgBy(XG1.rows.concat(XG2.rows), r => r.id);
const G0 = xg.find(r => !r.loops.length), GL = xg.filter(r => r.loops.length).sort((a, b) => b.sum - a.sum);
const G_PLACES = new Set(xg.filter(r => r.loops.length === 1).map(r => r.loops[0])).size;
const G_GAIN = G0 && GL.length ? GL[0].sum - G0.sum : null;   // beste ekstra spor mot ingen
// Med planens møtetid: ekstra spor mot ingen, ved laveste vekt
const W_LOOP = W0 ? xw.filter(r => r.F === W0.F && r.meet === plan.meetAllow && r.loops.length).sort((a, b) => b.sum - a.sum)[0] : null;
const W_LOOP_GAIN = W_LOOP ? W_LOOP.sum - W0.p.sum : null;
const LOOP_CLEAR = (G_GAIN !== null && G_GAIN > NOISE) || (W_LOOP_GAIN !== null && W_LOOP_GAIN > NOISE);
const LOOP_BEST = G_GAIN !== null && G_GAIN > NOISE ? GL[0] : W_LOOP;
// Kort konklusjon om ekstra spor, brukt flere steder i teksten
const LOOP_SHORT = LOOP_CLEAR ? `Ekstra spor på ${LOOP_BEST.loops.join(' og ')} gir tydelig høyere sum i simuleringen` : 'Ekstra spor for ekspressen gir ikke tydelig høyere sum når kostnaden er med';
// Sammendraget: punktligheten som pris, med hovedtallet
const W_POINT = (() => {
  let t = `${D_PAX_HOURS > 0 ? 'Andre tog blir oftere forsinket. ' : ''}Med forsinkelsen verdsatt er netto nåverdi ${sg(NPV, 1)} mrd. kr. Uten den er den ${sg(E.npv, 1)} mrd. kr.`;
  if (NPV < 0 && PW_ZERO > 0) t += ` Den blir positiv hvis forsinkelse veier mindre enn rundt ${nf(PW_ZERO, 1)} ganger vanlig reisetid.`;
  else if (NPV > 0 && PW_ZERO > 0 && D_PAX_HOURS > 0) t += ` Den går i null hvis forsinkelse veier rundt ${nf(PW_ZERO, 1)} ganger vanlig reisetid.`;
  return t;
})();
const SHORT_SENS = { 'Følsomhet i': 'hvor sterkt folk reagerer på et raskere tog', 'Driftskostnad høy': 'driftskostnaden', 'Ingen verdi': 'verdien av komforten', 'Pris Oslo–Trondheim': 'billettprisen', 'Investering 80': 'investeringen', 'Uten reisepolicy': 'reisepolicyen', 'Sparing per': 'sparingen per ordinær avgang', 'F6 sju': 'hvor mye F6 taper', 'Type 73': 'hvor lenge type 73 varer', 'Analyseperiode': 'analyseperioden', 'Ingen sparte': 'togene staten slipper å kjøpe', 'Rutetillegg 8': 'rutetillegget', 'Komfortgevinst 5': 'en halvert komfortgevinst' };
const sensShort = x => SHORT_SENS[x.l.split(' ').slice(0, 2).join(' ')] || x.l.toLowerCase();
const andList = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' og ' + a[a.length - 1] : a.join('');

// Etterspørsel: hvor nye togreisende kommer fra (hele korridoren)
const nt = E.ntm;
const dTrain = nt.tot.train - nt.ref.train, dAir = nt.ref.air - nt.tot.air, dCar = nt.ref.car - nt.tot.car, dBus = nt.ref.bus - nt.tot.bus;
const generated = dTrain - dAir - dCar - dBus;
const endShare = o => { const t = o.car + o.train + o.bus + o.air; return { car: o.car / t, train: o.train / t, bus: o.bus / t, air: o.air / t, tot: t }; };
const sh0 = endShare(nt.endRef), sh1 = endShare(nt.end);

// Nåverdi brutt ned
const f = E.pvFactor, B = E.benefits;
const pvBenefit = Object.values(E.pvB).reduce((a, v) => a + v, 0);
const budgetPV = E.budgetPV;   // fra model.js: nåverdi for statsbudsjettet
const taxCost = E.taxCost;

// Følsomhet (tornado)
const SENS = [
  ['Følsomhet i etterspørselen 1,0 / 1,5', s => { s.ntmScale = 1.0; }, s => { s.ntmScale = 1.5; }],
  ['Driftskostnad høy / lav', s => { s.opex = 'high'; }, s => { s.opex = 'low'; }],
  ['Ingen verdi av bedre komfort / 15 % for tjenestereiser i tillegg', s => { s.comfort = 0; }, s => { s.workGain = 15; }],
  ['Pris Oslo–Trondheim 900 / 700 kr', s => { s.fare = 900; }, s => { s.fare = 700; }],
  ['Investering 80 % over grunnanslag / uten påslag', s => { s.uplift = 80; }, s => { s.uplift = 0; }],
  ['Uten reisepolicy / fly 500 kr dyrere', s => { s.statePolicy = false; }, s => { s.airPrice = true; }],
  ['Sparing per ordinær avgang 40 / 80 mill. kr', s => { s.ordPairCost = 40; }, s => { s.ordPairCost = 80; }],
  ['Type 73 varer 10 / 25 år til', s => { s.fleetLife = 10; }, s => { s.fleetLife = 25; }],
  ['Analyseperiode 75 år / 40 år', s => { s.horizon = 75; }, s => { s.horizon = 40; }],
  ['Ingen sparte fjerntog / Sørlandsbanen uten ekstra kostnad', s => { s.noFleetSaving = true; }, s => { s.sorlandYears = 0; }],
  ['F6 sju minutter tregere / raskere enn i planen', s => { s.ordPenalty = plan.ordPenalty + 7; }, s => { s.ordPenalty = plan.ordPenalty - 7; }],
  ['Rutetillegg 8 % / 3 %', s => { s.slack = 8; }, s => { s.slack = 3; }],
  ['Komfortgevinst 5 % / F6 i referansen som i simuleringen', s => { s.comfort = 5; }, s => { s.refTime = 0; }]
].map(([l, a, b]) => ({ l, lo: npvP(run(a).e), hi: npvP(run(b).e) }));   // med punktlighet: planens forsinkelse lagt til hver variant
// Samme ekspress med nye fjerntog uten krenging, i enheter på 110 m med rundt 220 seter, og like mange doble avganger som planen:
// samme driftskostnad per enhet, ingen ombygging, ingen sparte tog, ingen ekstra kostnad for Sørlandsbanen.
// Forsinkelsen fra simuleringen er planens; toget er tregere, men går i de samme rutene.
const NEW_UNIT_SEATS = 220;
const NEWTRAIN = run(s => { s.tilt = false; s.noFleetSaving = true; s.sorlandYears = 0; s.seatsPerTrain = NEW_UNIT_SEATS * M.setsPerTrain(s); });
const NPV_NEWTRAIN = npvP(NEWTRAIN.e);
const TREF_SIM = (() => { const d = Object.keys(SW.ref.sched).filter(id => /^F6 /.test(id) && !/22:50|23:17/.test(id)); return d.reduce((a, id) => a + SW.ref.sched[id], 0) / d.length; })();
const sensK = [0.3, 1.0, 1.25, 1.5].map(k => ({ k, e: run(s => { s.ntmScale = k; }).e }));
// Ekspressavganger og doble sett: d = antall avganger per retning med to sett koblet sammen, eller 'alle'
const deps = [[2, ND2], [3, 0], [3, ND2], [3, ND2 + 1], [3, 'alle'], [4, ND2], [5, ND2]].filter((v, i, a) => a.findIndex(w => w[0] === v[0] && w[1] === v[1]) === i)
  .map(([n, d]) => ({ n, d, x: run(s => { s.perDir = n; if (d === 'alle') s.double = true; else { s.double = false; s.doubleDeps = d; } }) }));
const isPlanDep = d => d.n === ND && !plan.double && d.d === ND2;
const noDouble = deps.find(d => d.n === ND && d.d === 0).x, moreDouble = deps.find(d => d.n === ND && d.d === ND2 + 1).x;
const ordVar = [5, 4, 3, 2, 1].map(n => ({ n, x: run(s => { s.ordDeps = n; }) }));
const ordAt = n => ordVar.find(o => o.n === n).x.e;   // modellkjøring med n ordinære avganger per retning

// Kalibrering og kontroll av etterspørselsmodellen
const t0 = N.todaySupply();
const cal = N.run(t0, t0, K), c0 = endShare(cal.endRef);
const adaBase = Object.assign(N.todaySupply(), { ordTime: 394 / 60 });
const pctTrain = (o, k) => { const r = N.run(Object.assign({}, adaBase, o), adaBase, k); return r.tot.train / r.ref.train - 1; };
const shareAt = (h, k, deps = 5) => { const s = Object.assign(N.todaySupply(), { ordTime: h, ordDeps: deps }); const r = N.run(s, s, k); return r.end.train / (r.end.train + r.end.air); };
const VAL = [1.0, K, 1.5].map(k => ({
  k, el: N.elasticity(t0, k), comf: pctTrain({ comfort: 0.1 }, k), amb2: pctTrain({ ordTime: 356 / 60, ordDeps: 8 }, k),
  x2000: (shareAt(3.2, k) - shareAt(4.0, k)) * 100, s4: shareAt(4, k), s3: shareAt(3, k), s2: shareAt(2, k)
}));
const elPlan = N.elasticity(E.sup, K);

// ------------------------------------------------------------------ figurer (SVG)
const C = { blue: '#2E578B', blue60: '#829AB9', blue40: '#ABBCD1', blue20: '#D5DDE8', red: '#D3562A', yellow: '#E2A714', cyan: '#3D99A0', green: '#40875B', purple: '#5E3867', ink: '#222222', ink2: '#555555', muted: '#8a8a8a', line: '#e3e3e3' };
// W er bredden figurene tegnes i. Mobilvarianten tegnes med samme funksjon, smalere W og MOB = true,
// så teksten blir lesbar uten å zoome. CSS viser den ene eller den andre (svg.dsk / svg.mob).
let W = 680, MOB = false;
const MW = 350;
const svg = (h, body, label) => `<svg${MOB ? ' class="mob"' : ''} viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
const addCls = (s, c) => s.replace(/<svg( class="([^"]*)")?/, (m, x, cl) => `<svg class="${cl ? cl + ' ' : ''}${c}"`);
const mobile = f => { W = MW; MOB = true; try { return f(); } finally { W = 680; MOB = false; } };
// skjermfigur og mobilfigur etter hverandre
const dual = (f, ...a) => addCls(f(...a), 'dsk') + mobile(() => f(...a));
const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}"${o.a ? ` text-anchor="${o.a}"` : ''}${o.c ? ` class="${o.c}"` : ''}${o.w ? ' font-weight="600"' : ''}${o.fill ? ` style="fill:${o.fill}"` : ''}>${s}</text>`;
const bar = (x, y, w, h, fill, title) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${h}" rx="2" fill="${fill}">${title ? `<title>${esc(title)}</title>` : ''}</rect>`;

// Figur: hvor minuttene kommer fra
function figWaterfall() {
  const last = R.steps[R.steps.length - 1].total, extra = T.total - last;
  const steps = R.steps.concat(Math.abs(extra) > 0.5 ? [{ label: 'Venting på kryssinger i ruteplanen', total: T.total, delta: extra }] : [], [{ label: 'Dovreekspressen', total: T.total, delta: 0, end: true }]);
  const lo = 290, hi = 405;
  if (MOB) {
    // mobil: navnet og minuttene på egen linje over stolpen, stolpene over hele bredden
    const rh = 44, x = m => (m - lo) / (hi - lo) * W;
    let g = '';
    [300, 330, 360, 390].forEach(m => { g += `<line x1="${x(m)}" x2="${x(m)}" y1="2" y2="${steps.length * rh + 2}" class="grid"/>` + txt(x(m), steps.length * rh + 18, hm(m), { a: m === 390 ? 'end' : 'middle', c: 'ax' }); });
    steps.forEach((s, i) => {
      const y = 2 + i * rh, big = i === 0 || s.end;
      g += txt(0, y + 14, s.label, { w: big }) + txt(W, y + 14, big ? hm(s.total) : sg(s.delta) + ' min', { a: 'end', w: big });
      if (i === 0) g += bar(x(lo), y + 21, x(s.total) - x(lo), 15, C.blue40);
      else if (s.end) g += bar(x(lo), y + 21, x(s.total) - x(lo), 15, C.purple);
      else { const a = Math.min(s.total, s.total - s.delta); g += bar(x(a), y + 21, Math.abs(s.delta) / (hi - lo) * W, 15, s.delta > 0 ? C.red : C.blue); }
    });
    return svg(steps.length * rh + 24, g, 'Reisetid i dag og minuttene hvert grep sparer');
  }
  const L = 210, Rr = 70, x = m => L + (m - lo) / (hi - lo) * (W - L - Rr), rh = 30;
  let g = '';
  [300, 330, 360, 390].forEach(m => { g += `<line x1="${x(m)}" x2="${x(m)}" y1="4" y2="${steps.length * rh + 4}" class="grid"/>` + txt(x(m), steps.length * rh + 20, hm(m), { a: 'middle', c: 'ax' }); });
  steps.forEach((s, i) => {
    const y = 8 + i * rh;
    g += txt(0, y + 15, s.label, { w: i === 0 || s.end });
    if (i === 0) g += bar(x(lo), y + 3, x(s.total) - x(lo), 16, C.blue40);
    else if (s.end) g += bar(x(lo), y + 3, x(s.total) - x(lo), 16, C.purple);
    else { const a = Math.min(s.total, s.total - s.delta); g += bar(x(a), y + 3, Math.abs(s.delta) / (hi - lo) * (W - L - Rr), 16, s.delta > 0 ? C.red : C.blue); }
    g += txt(W, y + 15, i === 0 || s.end ? hm(s.total) : sg(s.delta) + ' min', { a: 'end', w: i === 0 || s.end });
  });
  return svg(steps.length * rh + 28, g, 'Reisetid i dag og minuttene hvert grep sparer');
}

// Figur: grafisk rutetabell
// Usynlig flate som fanger musepekeren, og en loddrett linje som følger den
const hoverLayer = (L, Tp, Wd, Hd, ta, tb) => `<line class="hx" x1="0" x2="0" y1="${Tp}" y2="${Tp + Hd}" stroke="${C.ink}" stroke-width="1" style="display:none"/>` +
  `<rect class="hovt" x="${L}" y="${Tp}" width="${Wd}" height="${Hd}" fill="transparent" data-l="${L}" data-w="${Wd}" data-ta="${ta}" data-tb="${tb}"/>`;
function figTimetable() {
  const segs = T.segments, st = [{ n: 'Oslo S', km: 0, m: 0 }];
  let km = 0, m = 0;
  segs.forEach(s => { km += s.km; m += s.min; st.push({ n: s.to, km, m }); });
  const total = m, L = MOB ? 82 : 92, Rr = MOB ? 6 : 10, Tp = 34, H = MOB ? 360 : 320, t0 = 6 * 60, t1 = 24 * 60;
  const x = t => L + (t - t0) / (t1 - t0) * (W - L - Rr), y = k => Tp + k / 553 * (H - Tp - 26);
  let g = '';
  for (let h = 6; h <= 24; h += MOB ? 3 : 2) g += `<line x1="${x(h * 60)}" x2="${x(h * 60)}" y1="${Tp}" y2="${H - 26}" class="grid"/>` + txt(x(h * 60), H - 8, String(h).padStart(2, '0'), { a: h === 24 && MOB ? 'end' : 'middle', c: 'ax' });
  st.forEach(s => { g += `<line x1="${L}" x2="${W - Rr}" y1="${y(s.km)}" y2="${y(s.km)}" class="grid"/>` + txt(L - 8, y(s.km) + 4, s.n, { a: 'end' }); });
  const DEP = TTP.expN, DEPS = TTP.expS;
  const line = (pts, col, wdt, dash) => `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${wdt}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
  DEP.forEach(d => { g += line(st.map(s => [x(d + s.m), y(s.km)]), C.purple, 2.5); });
  DEPS.forEach(d => { g += line(st.map(s => [x(d + (total - s.m)), y(s.km)]), C.blue, 2.5); });
  g += `<g transform="translate(${L - 6},0)">` +
    `<line x1="6" x2="24" y1="10" y2="10" stroke="${C.purple}" stroke-width="2.5"/>` + txt(28, 14, 'Nordover') +
    `<line x1="92" x2="110" y1="10" y2="10" stroke="${C.blue}" stroke-width="2.5"/>` + txt(114, 14, 'Sørover') + '</g>';
  g += hoverLayer(L, Tp, W - L - Rr, H - 26 - Tp, t0, t1);
  return { svg: MOB ? svg(H, g, 'Grafisk rutetabell for ekspressen') : addCls(svg(H, g, 'Grafisk rutetabell for ekspressen'), 'dsk') + mobile(() => figTimetable().svg), st, total, DEP, DEPS };
}

// Figur: markedsandeler i dag og med planen
function figShares() {
  // mobil: navnet over stolpen, stolpen over hele bredden
  const L = MOB ? 0 : 120, RH = MOB ? 62 : 52, BY = MOB ? 20 : 0, rows = [['Referanse', sh0], ['Med planen', sh1]], modes = [['train', 'Tog', C.blue], ['car', 'Bil', C.yellow], ['bus', 'Buss', C.cyan], ['air', 'Fly', C.red]];
  let g = '';
  rows.forEach(([l, o], i) => {
    const y = 6 + i * RH; let x = L;
    g += MOB ? txt(0, y + 12, l, { w: true }) : txt(0, y + 21, l, { w: true });
    modes.forEach(([k, n, c]) => {
      const w = o[k] * (W - L);
      g += bar(x, y + BY, w - 2, 32, c, `${n}: ${pc(o[k], 1)}`);
      if (w > 44) g += txt(x + 8, y + BY + 21, pc(o[k]), { fill: c === C.yellow ? C.ink : '#fff', w: true });
      x += w;
    });
  });
  let lx = L;
  const ly = MOB ? 140 : 118;
  modes.forEach(([k, n, c]) => { g += `<rect x="${lx}" y="${ly}" width="10" height="10" rx="2" fill="${c}"/>` + txt(lx + 15, ly + 9, n); lx += MOB ? 64 : 72; });
  return svg(ly + 16, g, 'Markedsandeler Oslo–Trondheim i dag og med planen');
}

// Figur: hvor de nye togreisende kommer fra
// Nye togreisende som tar ordinært tog fordi ekspressen er full: vises bare når det er et merkbart antall
const SRC_ORD = (() => { const O = E.flows.ordinary; return O.air + O.car + O.bus + O.generated >= 500; })();
function figSources() {
  // overgangene etter kapasitetskuttet, rett fra modellen (E.flows). De seks første er ekspressens reisende (summen er E.pax).
  // Nederst: nye togreisende som tar ordinært tog fordi ekspressen er full. Alle nye togreiser til sammen er E.fresh.
  const X = E.flows.express, O = E.flows.ordinary, oSum = O.air + O.car + O.bus + O.generated;
  const items = [['Fra fly', X.air, C.red], ['Fra fly, reisepolicy', X.airPolicy, C.red], ['Fra bil', X.car, C.yellow], ['Fra buss', X.bus, C.cyan], ['Nye reiser', X.generated, C.blue60], ['Fra ordinære tog til ekspressen', X.ordinary, C.blue40]].concat(SRC_ORD ? [[MOB ? 'Nye togreiser, ordinært tog' : 'Nye togreiser på ordinært tog', oSum, C.blue20]] : []);
  const L = MOB ? 0 : 230, max = Math.max(...items.map(i => i[1])), rh = MOB ? 42 : 30;
  let g = '';
  if (MOB) {
    // mobil: navnet over stolpen
    items.forEach(([l, v, c], i) => {
      const y = 2 + i * rh, w = v / max * (W - 70);
      g += txt(0, y + 13, l) + bar(0, y + 19, w, 16, c) + txt(w + 8, y + 32, k1(v), { w: true });
    });
    [5, 6].filter(k => k < items.length).forEach(k => { g += `<line x1="0" x2="${W}" y1="${2 + k * rh - 3}" y2="${2 + k * rh - 3}" class="grid"/>`; });
    return svg(items.length * rh + 4, g, 'Hvor ekspressens reisende kommer fra');
  }
  items.forEach(([l, v, c], i) => {
    const y = 4 + i * rh, w = v / max * (W - L - 90);
    g += txt(0, y + 15, l) + bar(L, y + 2, w, 18, c) + txt(L + w + 8, y + 15, k1(v), { w: true });
  });
  [5, 6].filter(k => k < items.length).forEach(k => { g += `<line x1="0" x2="${W}" y1="${4 + k * rh - 4}" y2="${4 + k * rh - 4}" class="grid"/>`; });
  return svg(items.length * rh + 6, g, 'Hvor ekspressens reisende kommer fra');
}

// Figur: S-kurve med usikkerhetsbånd
function figScurve() {
  const L = MOB ? 38 : 44, Rr = MOB ? 6 : 10, Tp = MOB ? 70 : 30, H = MOB ? 330 : 300, Bt = 30, ta = 1.5, tb = 10;
  const x = t => L + (t - ta) / (tb - ta) * (W - L - Rr), y = v => Tp + (1 - v) * (H - Tp - Bt);
  const sweep = k => { const p = []; for (let t = ta; t <= tb + 1e-9; t += 0.25) p.push([t, shareAt(t, k)]); return p; };
  const mid = sweep(K), lo = sweep(1.0), hi = sweep(1.5);
  const pth = p => p.map((q, i) => (i ? 'L' : 'M') + x(q[0]).toFixed(1) + ',' + y(q[1]).toFixed(1)).join('');
  const EU = [['Paris–Lyon', 2.0, 0.90], ['Madrid–Sevilla', 2.5, 0.85], ['Paris–London', 3.0, 0.61], ['Stockholm–Göteborg 1996', 3.2, 0.57], ['Stockholm–Göteborg 1990', 4.0, 0.42], ['London–Edinburgh', 4.5, 0.28], ['Paris–Marseille', 4.7, 0.50], ['Stockholm–Malmö', 4.7, 0.37], ['Oslo–Stockholm', 6.9, 0.10], ['Paris–Nice', 7.0, 0.10]];
  let g = '';
  [0, 0.25, 0.5, 0.75, 1].forEach(v => { g += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" class="grid"/>` + txt(L - 6, y(v) + 4, (v * 100) + ' %', { a: 'end', c: 'ax' }); });
  for (let t = 2; t <= 10; t++) g += txt(x(t), H - 10, t + ' t', { a: 'middle', c: 'ax' });
  g += `<path d="${pth(hi)}${lo.slice().reverse().map(q => 'L' + x(q[0]).toFixed(1) + ',' + y(q[1]).toFixed(1)).join('')}Z" fill="${C.blue20}"/>`;
  g += `<path d="${pth(mid)}" fill="none" stroke="${C.blue}" stroke-width="3" stroke-linecap="round"/>`;
  EU.forEach(([n, t, s]) => { g += `<circle cx="${x(t)}" cy="${y(s)}" r="4" fill="#fff" stroke="${C.ink2}" stroke-width="1.4"><title>${n}: ${nf(t, 1)} t, ${pc(s)}</title></circle>`; });
  [['Paris–Lyon', 2.0, 0.90, 1], ['Paris–Nice', 7.0, 0.10, -1]].forEach(([n, t, s, d]) => { g += txt(x(t) + 7 * d, y(s) + (d > 0 ? -6 : 14), n, d > 0 ? { c: 'ax' } : { c: 'ax', a: 'end' }); });
  const tdT = 400 / 60, pT = T.total / 60, pS = shareAt(pT, K), tdS = shareAt(tdT, K);   // på kurven: reisetid alene
  g += `<rect x="${x(tdT) - 5}" y="${y(tdS) - 5}" width="10" height="10" fill="${C.ink}" transform="rotate(45 ${x(tdT)} ${y(tdS)})"/>` + (MOB ? txt(x(tdT) - 4, y(tdS) + 24, 'Oslo–Trondheim i dag', { a: 'end', w: true }) : txt(x(tdT) + 10, y(tdS) - 10, 'Oslo–Trondheim i dag', { w: true }));
  g += `<circle cx="${x(pT)}" cy="${y(pS)}" r="7" fill="${C.purple}" stroke="#fff" stroke-width="2"/>` + txt(x(pT) + 10, y(pS) - 10, `Planen, ${hm(T.total)}: ` + pc(pS), { w: true });
  // forklaring
  g += MOB ? `<g transform="translate(0,4)"><line x1="0" x2="18" y1="6" y2="6" stroke="${C.blue}" stroke-width="3"/>` + txt(24, 10, `Modellen, følsomhet ${nf(K, 2)}`) +
    `<rect x="0" y="18" width="18" height="12" fill="${C.blue20}"/>` + txt(24, 28, 'Følsomhet 1,0–1,5') +
    `<circle cx="9" cy="42" r="4" fill="#fff" stroke="${C.ink2}" stroke-width="1.4"/>` + txt(24, 46, 'Europeiske strekninger') + '</g>' :
    `<g transform="translate(${L + 8},8)"><line x1="0" x2="18" y1="6" y2="6" stroke="${C.blue}" stroke-width="3"/>` + txt(24, 10, `Modellen, følsomhet ${nf(K, 2)}`) +
    `<rect x="190" y="0" width="18" height="12" fill="${C.blue20}"/>` + txt(214, 10, 'Følsomhet 1,0–1,5') +
    `<circle cx="345" cy="6" r="4" fill="#fff" stroke="${C.ink2}" stroke-width="1.4"/>` + txt(354, 10, 'Europeiske strekninger') + '</g>';
  return svg(H, g, 'Togets andel av tog og fly mot togets reisetid');
}

// Figur: fra årlig nytte til netto nåverdi
function figNpv() {
  const items = [
    ['Trafikantnytte', E.pvB.users / 1000], ['Kortere reiser', E.pvB.shortTrips / 1000], ['Mindre CO₂', E.pvB.co2 / 1000],
    ['Togdrift, netto', E.pvB.operator / 1000], ['Vedlikehold', E.pvB.infraUpkeep / 1000],
    ['Investering', -E.invPV], ['Sparte fjerntog', E.fleetSavedPV], ['Sørlandsbanen tidligere', -E.sorlandPV]
  ].concat(Math.abs(E.renewal.pv) > 1 ? [[`Nye tog ${NEW_YEAR}, netto`, -E.renewal.pv / 1000]] : [], [['Skattekostnad', -taxCost / 1000]],
    // punktlighet fra trafikksimuleringen; modellens grove ventekostnad er erstattet av disse postene
    [['Forsinkelse for de reisende', PARTS.paxDelay], ['Ruteplan, region- og nattog', PARTS.planned], ['Godstogene', PARTS.freight], ['Drift av lengre ruteplan', PARTS.trainOps]]).map(([l, v]) => [l, v, v >= 0 ? C.blue : C.red]);
  const sumI = items.reduce((a, i) => a + i[1], 0); if (Math.abs(sumI - NPV) > 0.01) throw new Error(`figNpv: postene summerer til ${sumI.toFixed(3)}, ikke netto nåverdi ${NPV.toFixed(3)}`);
  const L = MOB ? 0 : 170, Rr = MOB ? 0 : 70, rh = MOB ? 40 : 28, LY = MOB ? 16 : 0; let cum = 0;
  const all = []; items.forEach(i => { all.push(cum); cum += i[1]; all.push(cum); });
  const lo = Math.min(0, ...all), hi = Math.max(...all), x = v => L + (v - lo) / (hi - lo) * (W - L - Rr);
  let g = `<line x1="${x(0)}" x2="${x(0)}" y1="0" y2="${(items.length + 1) * rh + 4}" stroke="${C.ink2}"/>`;
  cum = 0;
  items.forEach(([l, v, c], i) => {
    const y = 4 + i * rh, a = Math.min(cum, cum + v);
    g += txt(0, MOB ? y + 12 : y + 15, l) + bar(x(a), y + 2 + LY, Math.abs(v) / (hi - lo) * (W - L - Rr), MOB ? 14 : 18, c) + txt(W, MOB ? y + 12 : y + 15, sg(v, 2), { a: 'end' });
    cum += v;
  });
  const y = 4 + items.length * rh;
  g += txt(0, MOB ? y + 12 : y + 15, 'Netto nåverdi', { w: true }) + bar(x(Math.min(0, cum)), y + 2 + LY, Math.abs(cum) / (hi - lo) * (W - L - Rr), MOB ? 14 : 18, C.purple) + txt(W, MOB ? y + 12 : y + 15, sg(cum, 2), { a: 'end', w: true });
  return svg((items.length + 1) * rh + (MOB ? 4 : 10), g, 'Fra nytte og kostnad til netto nåverdi');
}

// Figur: tornado
function figTornado() {
  // mobil: forklaringen på egen linje over stolpene
  const L = MOB ? 34 : 300, Rr = MOB ? 34 : 40, rh = MOB ? 64 : 34, LY = MOB ? 34 : 0, base = NPV;
  const vals = SENS.flatMap(s => [s.lo, s.hi]).concat(base);
  const lo = Math.min(...vals) - 0.3, hi = Math.max(...vals) + 0.3, x = v => L + (v - lo) / (hi - lo) * (W - L - Rr);
  const rows = SENS.slice().sort((a, b) => Math.abs(b.hi - b.lo) - Math.abs(a.hi - a.lo));
  let g = '';
  for (let v = Math.ceil(lo); v <= hi; v += 2) g += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${rows.length * rh}" class="grid"/>` + txt(x(v), rows.length * rh + 16, sg(v), { a: 'middle', c: 'ax' });
  g += `<line x1="${x(0)}" x2="${x(0)}" y1="0" y2="${rows.length * rh}" stroke="${C.ink2}"/>`;
  g += `<line x1="${x(base)}" x2="${x(base)}" y1="0" y2="${rows.length * rh}" stroke="${C.purple}" stroke-dasharray="3 3"/>`;
  rows.forEach((s, i) => {
    const y = 4 + i * rh, a = Math.min(s.lo, s.hi), b = Math.max(s.lo, s.hi);
    g += MOB ? `<foreignObject x="0" y="${y - 2}" width="${W}" height="34"><div xmlns="http://www.w3.org/1999/xhtml" class="tlab" style="height:34px;align-items:flex-end;font-size:13px;background:var(--bg)">${s.l}</div></foreignObject>`
      : `<foreignObject x="0" y="${y - 2}" width="${L - 12}" height="30"><div xmlns="http://www.w3.org/1999/xhtml" class="tlab">${s.l}</div></foreignObject>`;
    const yb = y + LY;
    g += bar(x(Math.min(base, s.lo)), yb + 2, Math.abs(s.lo - base) / (hi - lo) * (W - L - Rr), 20, C.red, `${sg(s.lo, 1)} mrd. kr`);
    g += bar(x(Math.min(base, s.hi)), yb + 2, Math.abs(s.hi - base) / (hi - lo) * (W - L - Rr), 20, C.blue, `${sg(s.hi, 1)} mrd. kr`);
    if (a < base && b > base) g += txt(x(a) - 4, yb + 16, sg(a, 1), { a: 'end', c: 'ax' }) + txt(x(b) + 4, yb + 16, sg(b, 1), { c: 'ax' });
    else if (a >= base) g += txt(x(b) + 4, yb + 16, sg(a, 1) + ' / ' + sg(b, 1), { c: 'ax' });
    else g += txt(x(a) - 4, yb + 16, sg(a, 1) + ' / ' + sg(b, 1), { a: 'end', c: 'ax' });
  });
  return svg(rows.length * rh + 24, g, 'Hvor mye hver forutsetning flytter netto nåverdi');
}

// Figur: tidslinje mot oppstart
// Mobil: tekst som ikke får plass i stolpen, legges under den, i flere linjer hvis de ellers ville overlappe.
// items: [x, tekst]. Gir svg-tekst og antall linjer.
function belowLabels(items, y0) {
  const ends = []; let out = '';
  items.slice().sort((a, b) => a[0] - b[0]).forEach(([x, t]) => {
    const w = String(t).replace(/&[a-z]+;/g, ' ').length * 6.5, xs = Math.max(0, Math.min(x, W - w));
    let k = ends.findIndex(e => e < xs - 8); if (k < 0) { k = ends.length; ends.push(0); }
    ends[k] = xs + w; out += txt(xs, y0 + 12 + k * 15, t, { c: 'ax' });
  });
  return { out, n: ends.length };
}
const fitsIn = (t, w) => String(t).length * 6.9 + 12 <= w;
function figTimeline() {
  const L = 128, Rr = 12, top = 52, rh = 36, y0 = 2026.75, y1 = 2034.25;
  const x = t => L + (t - y0) / (y1 - y0) * (W - L - Rr);
  const end = START + 0.95;   // ruteendringen i desember
  // [rad, [fra, til, tekst, farge] | [tidspunkt, tekst] for milepæl]
  const rows = [
    ['Vedtak og avtaler', [], [[2027.4, 'Vedtak'], [2028.35, 'Konkurranse'], [2030.95, 'Ny avtale']]],
    ['Godsstrategien', [[2027.5, 2032.9, 'Forutsetning: ferdige før oppstart', C.line]], []],
    ['Togsett', [[2027.5, 2029, 'Prøvesett', C.blue40], [2029, 2031.5, 'Ombygging', C.blue], [2031.5, START + 0.6, 'Prøvekjøring', C.blue60]], []],
    ['Nett i tunneler', [[2030, 2032.5, 'Utbygging', C.blue60]], []],
    ['Ruteplan', [[2032, START + 0.5, 'Ruteplanlegging', C.blue60]], []],
    ['Dobbeltspor Hamar', [[y0, 2032.9, 'Bygges uansett', C.line]], []],
    ['Nye fjerntog', [[2028, START + 0.9, 'Leveres til Bergens-, Sørlands- og Dovrebanen', C.line]], []],
    ['Trønderbanen', [], [[2029.95, 'To tog i timen']]]
  ];
  if (MOB) {
    // mobil: radnavnet over stolpene, og tekst som ikke får plass, under
    const x = t => (t - y0) / (y1 - y0) * W;
    let body = '', y = top;
    rows.forEach(([l, bars, ms], i) => {
      body += txt(0, y + 12, l, { w: i === 0 });
      const by = y + 18, below = [];
      bars.forEach(([a, b, t, c]) => {
        const w = x(b) - x(a), light = c === C.line || c === C.blue40;
        body += bar(x(a), by, w - 2, 20, c, `${t}: ${Math.floor(a)}–${Number.isInteger(b) ? b - 1 : Math.floor(b)}`);
        if (fitsIn(t, w)) body += txt(x(a) + 7, by + 14, t, light ? {} : { fill: '#fff' }); else below.push([x(a), t]);
      });
      ms.forEach(([t, lab]) => {
        body += `<rect x="${x(t) - 6}" y="${by + 4}" width="12" height="12" fill="${C.ink}" transform="rotate(45 ${x(t)} ${by + 10})"><title>${esc(lab)}</title></rect>`;
        below.push([x(t) - 6, lab]);
      });
      const bl = belowLabels(below, by + 20); body += bl.out;
      y = by + 20 + bl.n * 15 + 16;
    });
    let g = '';
    for (let yr = 2027; yr <= 2034; yr++) g += `<line x1="${x(yr)}" x2="${x(yr)}" y1="${top - 8}" y2="${y - 10}" class="grid"/>` + (yr < 2034 ? txt(x(yr + 0.5), top - 14, yr, { a: 'middle', c: 'ax' }) : '');
    g += `<line x1="${x(2026.88)}" x2="${x(2026.88)}" y1="${top - 8}" y2="${y - 10}" stroke="${C.muted}" stroke-dasharray="2 3"/>`;
    g += body + `<line x1="${x(end)}" x2="${x(end)}" y1="2" y2="${y - 10}" stroke="${C.purple}" stroke-width="2.4"/>` +
      txt(x(end) - 6, 13, `Ekspressen i rute, des. ${START}`, { a: 'end', w: true, fill: C.purple });
    return svg(y - 6, g, `Tidslinje fram mot ekspressen i desember ${START}`);
  }
  const H = top + rows.length * rh + 6;
  let g = '';
  for (let yr = 2027; yr <= 2034; yr++) g += `<line x1="${x(yr)}" x2="${x(yr)}" y1="${top - 8}" y2="${H - 6}" class="grid"/>` + (yr < 2034 ? txt(x(yr + 0.5), top - 14, yr, { a: 'middle', c: 'ax' }) : '');
  g += `<line x1="${x(2026.88)}" x2="${x(2026.88)}" y1="${top - 8}" y2="${H - 6}" stroke="${C.muted}" stroke-dasharray="2 3"/>`;
  rows.forEach(([l, bars, ms], i) => {
    const y = top + i * rh;
    g += txt(0, y + 17, l, { w: i === 0 });
    bars.forEach(([a, b, t, c]) => {
      const w = x(b) - x(a), light = c === C.line || c === C.blue40;
      g += bar(x(a), y + 4, w - 2, 20, c, `${t}: ${Math.floor(a)}–${Number.isInteger(b) ? b - 1 : Math.floor(b)}`);
      g += txt(x(a) + 7, y + 18, t, light ? {} : { fill: '#fff' });
    });
    ms.forEach(([t, lab]) => {
      g += `<rect x="${x(t) - 6}" y="${y + 8}" width="12" height="12" fill="${C.ink}" transform="rotate(45 ${x(t)} ${y + 14})"><title>${esc(lab)}</title></rect>` + txt(x(t) + 12, y + 18, lab);
    });
  });
  g += `<line x1="${x(end)}" x2="${x(end)}" y1="2" y2="${H - 6}" stroke="${C.purple}" stroke-width="2.4"/>` +
    txt(x(end) - 6, 13, `Ekspressen i rute, des. ${START}`, { a: 'end', w: true, fill: C.purple });
  return svg(H, g, `Tidslinje fram mot ekspressen i desember ${START}`);
}

// Figur: planen mot ambisjonsnivå 2, grove tidslinjer
function figTimelineCmp() {
  const L = 150, Rr = 12, top = 30, rh = 46, y0 = 2026, y1 = 2045;
  const x = t => L + (t - y0) / (y1 - y0) * (W - L - Rr);
  const rows = [
    [`Planen, ${hm(T.total)}`, [[2027, 2029, 'Plan', C.blue40], [2029, 2031.5, 'Bygging', C.blue], [2031.5, START + 0.95, 'Prøving', C.blue60]], START + 0.95, C.purple],
    [`Ambisjonsnivå 2, ${hm(356)}`, [[2026, 2029, 'NTP', C.line], [2029, 2033, 'Planlegging', C.blue40], [2033, 2040, 'Bygging av 66 km dobbeltspor', C.blue]], 2040, C.purple]
  ];
  if (MOB) {
    const x = t => (t - y0) / (y1 - y0) * W;
    let body = '', y = top;
    rows.forEach(([l, bars, go, col]) => {
      body += txt(0, y + 12, l, { w: true });
      const by = y + 18, below = [];
      bars.forEach(([a, b, t, c]) => {
        const light = c === C.line || c === C.blue40, w = x(b) - x(a);
        body += bar(x(a), by, w - 2, 22, c, `${t}: ${a}–${Number.isInteger(b) ? b - 1 : Math.floor(b)}`);
        if (fitsIn(t, w)) body += txt(x(a) + 6, by + 15, t, light ? {} : { fill: '#fff' }); else below.push([x(a), t]);
      });
      const gt = go < 2035 ? `Mål: des. ${Math.floor(go)}` : `Rundt ${Math.floor(go)}`;
      body += bar(x(go), by, x(y1) - x(go), 22, col);
      if (fitsIn(gt, x(y1) - x(go))) body += txt(x(go) + 6, by + 15, gt, { fill: '#fff', w: true }); else below.push([x(go), gt]);
      const bl = belowLabels(below, by + 22); body += bl.out;
      y = by + 22 + bl.n * 15 + 16;
    });
    let g = '';
    for (let yr = 2026; yr <= 2044; yr += 4) g += `<line x1="${x(yr)}" x2="${x(yr)}" y1="${top - 8}" y2="${y - 10}" class="grid"/>` + txt(x(yr) + 3, top - 12, yr, { c: 'ax' });
    const ya = y - 2;
    g += body + `<line x1="${x(START + 0.95)}" x2="${x(2040)}" y1="${ya}" y2="${ya}" stroke="${C.ink2}" marker-end="url(#arrm)" marker-start="url(#arrm)"/>` +
      `<defs><marker id="arrm" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${C.ink2}"/></marker></defs>` +
      `<line x1="${x(2026.88)}" x2="${x(2026.88)}" y1="${top - 8}" y2="${y - 10}" stroke="${C.muted}" stroke-dasharray="2 3"/>` + txt((x(START + 0.95) + x(2040)) / 2, ya + 16, `rundt ${nf(2040 - START)} år tidligere`, { a: 'middle', c: 'ax' });
    return svg(ya + 24, g, 'Planen og ambisjonsnivå 2 på tidslinjen');
  }
  let g = '';
  for (let yr = 2026; yr <= 2044; yr += 2) g += `<line x1="${x(yr)}" x2="${x(yr)}" y1="${top - 8}" y2="${top + rows.length * rh}" class="grid"/>` + txt(x(yr) + 3, top - 12, yr, { c: 'ax' });
  rows.forEach(([l, bars, go, col], i) => {
    const y = top + i * rh;
    g += txt(0, y + 19, l, { w: true });
    bars.forEach(([a, b, t, c]) => {
      const light = c === C.line || c === C.blue40;
      g += bar(x(a), y + 5, x(b) - x(a) - 2, 22, c, `${t}: ${a}–${Number.isInteger(b) ? b - 1 : Math.floor(b)}`) + txt(x(a) + 6, y + 20, t, light ? {} : { fill: '#fff' });
    });
    g += bar(x(go), y + 5, x(y1) - x(go), 22, col) + txt(x(go) + 6, y + 20, (go < 2035 ? `Mål: des. ${Math.floor(go)}` : `Rundt ${Math.floor(go)}`), { fill: '#fff', w: true });
  });
  const ya = top + rows.length * rh + 4;
  g += `<line x1="${x(START + 0.95)}" x2="${x(2040)}" y1="${ya}" y2="${ya}" stroke="${C.ink2}" marker-end="url(#arr)" marker-start="url(#arr)"/>` +
    `<defs><marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${C.ink2}"/></marker></defs>` +
    `<line x1="${x(2026.88)}" x2="${x(2026.88)}" y1="${top - 8}" y2="${top + rows.length * rh}" stroke="${C.muted}" stroke-dasharray="2 3"/>` + txt((x(START + 0.95) + x(2040)) / 2, ya + 16, `rundt ${nf(2040 - START)} år tidligere`, { a: 'middle', c: 'ax' });
  return svg(ya + 24, g, 'Planen og ambisjonsnivå 2 på tidslinjen');
}

// Belegg på F6 i dag (setekart høsten 2026) og anslag med planen
const BEL = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/belegg/f6_belegg_2026-09-30_2026-10-28.json')));
const BEL_DAY = BEL.per_tog.filter(t => !/^40[56]$/.test(t.tog));   // dagtogene, ikke nattog
// Reiser med de ordinære togene med planen, mot referansen: lange reiser som ikke tar ekspressen, de som ikke får plass i den,
// og kortere reiser minus de som faller bort når avganger tas ut. Fordelt på de avgangene som blir igjen.
const ORD_FACTOR = (() => {
  const nt = E.ntm, longRef = nt.ref.train, longPlan = nt.tot.train - nt.expTrips + (E.overflow - E.lostTrips);
  const sh = M.MARKET.shortTrips, aff = sh * (1 - M.MARKET.shortRegional), shortLost = aff * (1 - Math.pow(plan.ordDeps / 5, M.MARKET.freqElast));
  return (longPlan + sh - shortLost) / (longRef + sh);
})();
const BEL_SUM = BEL_DAY.reduce((a, t) => a + t.solgt_travleste_strekning.median, 0);
const BEL_KEPT = BEL_DAY.filter(ordKept).reduce((a, t) => a + t.solgt_travleste_strekning.median, 0);
const BEL_K = ORD_FACTOR * BEL_SUM / BEL_KEPT;   // skalering av beholdte avganger
const EXP_LOAD = E.load * M.MARKET.seatsPerSet;  // ekspressens snittbelegg på travleste strekning, per sett
const EXP_SEATS_DAY = M.MARKET.seatsPerSet * (2 * M.nDeps(plan) + 2 * ND2);   // ekspressens seter per dag, begge retninger
// snittseter per avgang i dag, vektet etter hvor mange dager hvert oppsett gikk
const seatsAvg = t => { const e = Object.entries(t.seter); const n = e.reduce((a, [, c]) => a + c, 0); return e.reduce((a, [k, c]) => a + +k * c, 0) / n; };
const seatsMode = t => +Object.entries(t.seter).sort((a, b) => b[1] - a[1])[0][0];
const seatsMax = t => Math.max(...Object.keys(t.seter).map(Number));
const hhmm = c => c.replace(':', '.');
// rader: { label, med, p90, seter, farge }. Felles akse, så de to figurene kan sammenlignes.
function figLoadRows(groups, label) {
  const L = MOB ? 104 : 150, Rr = MOB ? 4 : 20, rh = MOB ? 24 : 22, xmax = 560, x = v => L + v / xmax * (W - L - Rr);
  let g = '', y = 6;
  groups.forEach(([head, rows]) => {
    g += txt(0, y + 13, head, { w: true }); y += 22;
    rows.forEach(r => {
      g += txt(0, y + 12, r.label, { c: r.exp ? '' : 'ax' });
      g += `<rect x="${x(0)}" y="${y + 1}" width="${x(r.seter) - x(0)}" height="14" rx="2" fill="none" stroke="${C.line}" stroke-width="1.2"><title>${nf(r.seter)} seter</title></rect>`;
      if (r.seterMax && r.seterMax > r.seter + 5) g += `<rect x="${x(r.seter)}" y="${y + 1}" width="${x(r.seterMax) - x(r.seter)}" height="14" rx="2" fill="none" stroke="${C.muted}" stroke-width="1" stroke-dasharray="3 2"><title>Forsterket med flere vogner: opptil ${nf(r.seterMax)} seter</title></rect>`;
      g += bar(x(0), y + 3, x(r.med) - x(0), 10, r.farge, `${r.label}: rundt ${nf(r.med)} solgte seter en vanlig dag, ${nf(r.p90)} de travleste dagene, av ${nf(r.seter)}`);
      g += `<line x1="${x(r.med)}" x2="${x(r.p90)}" y1="${y + 8}" y2="${y + 8}" stroke="${r.farge}" stroke-width="1.5"/><line x1="${x(r.p90)}" x2="${x(r.p90)}" y1="${y + 4}" y2="${y + 12}" stroke="${r.farge}" stroke-width="1.5"/>`;
      y += rh;
    });
    y += 6;
  });
  const H = y;
  let ax = '';
  [0, 100, 200, 300, 400, 500].forEach(v => { ax += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${H}" class="grid"/>` + txt(x(v), H + 14, nf(v), { a: 'middle', c: 'ax' }); });
  return svg(H + 22, ax + g, label);
}
function loadRowsToday() {
  return [['Fra Oslo S', 'Oslo S'], ['Fra Trondheim S', 'Trondheim S']].map(([head, fra]) => [head, BEL_DAY.filter(t => (t.fra === 'Oslo S') === (fra === 'Oslo S')).sort((a, b) => a.avgangstid < b.avgangstid ? -1 : 1)
    .map(t => ({ label: `${hhmm(t.avgangstid)} tog ${t.tog}`, med: t.solgt_travleste_strekning.median, p90: t.solgt_travleste_strekning.p90, seter: seatsMode(t), seterMax: seatsMax(t), farge: C.blue60 }))]);
}
function loadRowsPlan() {
  return [['Fra Oslo S', 'Oslo S', TTP.expN], ['Fra Trondheim S', 'Trondheim S', TTP.expS]].map(([head, fra, expDeps]) => {
    const f6 = BEL_DAY.filter(t => ordKept(t) && (t.fra === 'Oslo S') === (fra === 'Oslo S')).map(t => ({ tid: t.avgangstid, label: `${hhmm(t.avgangstid)} tog ${t.tog}`, med: t.solgt_travleste_strekning.median * BEL_K, p90: t.solgt_travleste_strekning.p90 * BEL_K, seter: ORD_SEATS, farge: C.blue }));
    // doble sett: vist på de første avgangene nordover og de siste sørover (det ekstra settet kjører én tur hver vei)
    const dbl = i => fra === 'Oslo S' ? i < ND2 : i >= expDeps.length - ND2;
    const ex = expDeps.map((d, i) => { const n = dbl(i) ? 2 : 1; return { tid: clock(d), label: `${hhmm(clock(d))} ekspress${n === 2 ? ' ×2' : ''}`, exp: true, med: EXP_LOAD * n, p90: M.MARKET.seatsPerSet * n, seter: M.MARKET.seatsPerSet * n, farge: C.purple }; });
    return [head, f6.concat(ex).sort((a, b) => a.tid < b.tid ? -1 : 1)];
  });
}
// samlet: solgte og tilbudte seter per dag, i dag og med planen
const LOAD_TODAY = { solgt: BEL_SUM, seter: BEL_DAY.reduce((a, t) => a + seatsAvg(t), 0) };
const LOAD_PLAN = { f6: BEL_SUM * ORD_FACTOR, exp: E.load * EXP_SEATS_DAY, seter: BEL_DAY.filter(ordKept).length * ORD_SEATS + EXP_SEATS_DAY };
// Ordinære avganger med planen: anslått belegg per avgang (snitt og den travleste avgangen en vanlig dag) mot setene
const ORD_ROWS = BEL_DAY.filter(ordKept).map(t => ({ tog: t.tog, fra: t.fra, tid: t.avgangstid, med: t.solgt_travleste_strekning.median * BEL_K, p90: t.solgt_travleste_strekning.p90 * BEL_K }));
const SEG_NAMES = ['Oslo–Hamar', 'Hamar–Lillehammer', 'Lillehammer–Otta', 'Otta–Dombås', 'Dombås–Oppdal', 'Oppdal–Støren', 'Støren–Trondheim'];   // strekningene mellom sonene i NTM.ZONES
const ORD_TOP = ORD_ROWS.reduce((a, r) => r.med > a.med ? r : a), ORD_FULL = ORD_ROWS.filter(r => r.p90 > ORD_SEATS);
function figLoadSum() {
  const L = MOB ? 0 : 150, Rr = MOB ? 78 : 70, rh = MOB ? 52 : 40, LY = MOB ? 16 : 0, xmax = Math.max(LOAD_TODAY.seter, LOAD_PLAN.seter) * 1.05, x = v => L + v / xmax * (W - L - Rr);
  let g = '';
  [0, 1000, 2000, 3000].filter(v => v < xmax).forEach(v => { g += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${2 * rh}" class="grid"/>` + txt(x(v), 2 * rh + 14, nf(v), { a: 'middle', c: 'ax' }); });
  const row = (y, l, parts, seter) => {
    let out = txt(0, MOB ? y + 10 : y + 17, l, { w: true }); y += LY;
    out += `<rect x="${x(0)}" y="${y + 4}" width="${x(seter) - x(0)}" height="20" rx="2" fill="none" stroke="${C.ink2}" stroke-dasharray="3 2"><title>${nf(seter)} seter</title></rect>`;
    let cx = 0;
    parts.forEach(([v, c, t]) => { out += bar(x(cx), y + 6, x(cx + v) - x(cx) - 1, 16, c, `${t}: rundt ${nf(Math.round(v / 10) * 10)} solgte seter`); cx += v; });
    return out + txt(x(seter) + 6, y + 18, `${pc(cx / seter)} fullt`, { c: 'ax' });
  };
  g += row(4, 'I dag', [[LOAD_TODAY.solgt, C.blue60, 'Fjerntog F6']], LOAD_TODAY.seter);
  g += row(4 + rh, 'Med planen', [[LOAD_PLAN.f6, C.blue, 'Ordinære F6'], [LOAD_PLAN.exp, C.purple, 'Ekspressen']], LOAD_PLAN.seter);
  return svg(2 * rh + 22, g, 'Solgte og tilbudte seter per dag, i dag og med planen');
}

// Figur: Jernbanedirektoratets pakker og planen, netto nytte per budsjettkrone
function figJdir() {
  const rows = [['Dovreekspressen', SAVES ? null : BCR, C.purple, 'inv. ' + nf(INV.total, 1) + ' mrd.'], ['Oslo–Stockholm, nivå 3', -0.60, C.blue40, '25,6 mrd.'], ['Oslo–Bergen, nivå 2', -0.87, C.blue40, '32,8 mrd.'],
    ['Oslo–Trondheim, nivå 2', -1.00, C.blue60, '43,5 mrd.'], ['Oslo–Bergen, nivå 3', -1.00, C.blue40, '103,7 mrd.'], ['Oslo–Kr.sand–Stavanger, nivå 3', -1.04, C.blue40, '70,3 mrd.'],
    ['Oslo–Stockholm, nivå 2', -1.12, C.blue40, '59,4 mrd.'], ['Oslo–Kr.sand–Stavanger, nivå 2', -1.18, C.blue40, '46,9 mrd.'], ['Oslo–Göteborg, nivå 2', -1.18, C.blue40, '8,0 mrd.']];
  const L = MOB ? 0 : 230, Rr = MOB ? 0 : 120, rh = MOB ? 40 : 28, LY = MOB ? 17 : 0, lo = -1.3, hi = SAVES ? 0.4 : Math.max(0.4, BCR + 0.1), x = v => L + (v - lo) / (hi - lo) * (W - L - Rr);
  let g = '';
  [-1, -0.5, 0].forEach(v => { g += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${rows.length * rh}" class="grid"/>` + txt(x(v), rows.length * rh + 16, sg(v, 1), { a: 'middle', c: 'ax' }); });
  g += `<line x1="${x(0)}" x2="${x(0)}" y1="0" y2="${rows.length * rh}" stroke="${C.ink2}"/>`;
  rows.forEach(([l, v, c, inv], i) => {
    const y = 4 + i * rh;
    if (v === null) { g += MOB ? txt(0, y + 12, l, { w: true }) + txt(W, y + 12, 'staten sparer · ' + inv, { a: 'end', c: 'ax' }) : txt(0, y + 15, l, { w: true }) + txt(x(0) + 8, y + 15, 'Staten sparer penger, netto nytte ' + sg(NPV, 1) + ' mrd. kr · ' + inv, { c: 'ax' }); return; }
    g += MOB ? txt(0, y + 12, l, { w: i === 0 }) + bar(x(Math.min(0, v)), y + 2 + LY, Math.abs(v) / (hi - lo) * W, 14, c) + txt(W, y + 12, sg(v, 2) + ' · ' + inv, { a: 'end', c: 'ax' })
      : txt(0, y + 15, l, { w: i === 0 }) + bar(x(Math.min(0, v)), y + 2, Math.abs(v) / (hi - lo) * (W - L - Rr), 18, c) + txt(W - Rr + 10, y + 15, sg(v, 2) + ' · ' + inv, { c: 'ax' });
  });
  return svg(rows.length * rh + 24, g, 'Netto nytte per budsjettkrone');
}


// ------------------------------------------------------------------ fartsdiagram
// Fysisk fartsprofil mot fartsgrensene i OpenStreetMap (vanlig eller krengetog), med akselerasjon og bremsing.
// Deretter skaleres hver etappe slik at kjøretiden treffer rutetabellen. Linjen viser altså planlagt fart:
// avstanden opp til fartsgrensen er luft i ruten, venting og fartsnedsettelser.
const ROUTES = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/route.json')));
const ROUTE_TODAY = ROUTES, ROUTE = ROUTES.hamar;
// Lillestrøm ligger ikke i stasjonslista: nærmeste punkt på banen
function kmNear(R, lat, lon) { let b = R.points[0], bd = 1e9; R.points.forEach(p => { const d = (p[0] - lon) ** 2 + (p[1] - lat) ** 2; if (d < bd) { bd = d; b = p; } }); return b[2]; }
function stkm(R) { const o = Object.fromEntries(R.stations.map(s => [s.name, s.km])); o['Lillestrøm'] = kmNear(R, 59.9535, 11.0455); return o; }
const ACC = 0.40, BRK = 0.6, VMAX = 210;   // m/s², m/s², km/t for type 73 [K: 2 646 kW og 234 t, Norske tog; som i simuleringen]
// Krengefart. Fysikken: v = √(R·g·(h+I)/s), der h er overhøyde og I manglende overhøyde (sidekraft passasjeren kjenner).
// Med h = 150 mm og I = 100 mm for vanlige tog og 245 mm for krengetog blir krengefarten 26 % høyere i alle kurver [A, typiske verdier].
// I praksis begrenser sporveksler, overgangskurver og signalsystem gevinsten, særlig ved lav og høy fart.
// Planen bruker en gevinst som er størst i kurver skiltet 75–110 km/t og avtar mot 50 og 200 km/t.
// TILT_A er satt slik at krengingen sparer rundt 25 minutter, som i ruten fra år 2000 [A].
const TILT_A = 0.12;
const tiltW = v => v <= 50 ? 0 : v < 75 ? (v - 50) / 25 : v <= 110 ? 1 : v < 160 ? 1 - 0.7 * (v - 110) / 50 : v < 200 ? 0.3 * (200 - v) / 40 : 0;
const tiltLim = q => Math.max(q[2], q[1] * (1 + TILT_A * tiltW(q[1])));
const TILT_THEORY = Math.sqrt((150 + 245) / (150 + 100));
// Krengefart i OpenStreetMap i dag, per fartsklasse på 10 km/t (lengdevektet)
const OSM_TILT = (() => {
  const el = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/raw/dovre_ways.json'))).elements, rad = Math.PI / 180, b = {};
  const hav = (a, c) => { const h = Math.sin((c.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(c.lat * rad) * Math.sin((c.lon - a.lon) * rad / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  let tagged = 0, raised = 0;
  el.forEach(e => {
    const t = e.tags || {};
    if (e.type !== 'way' || !e.geometry || t.railway !== 'rail' || t.service || !t['maxspeed:tilting']) return;
    const v = parseInt(t.maxspeed, 10), vt = parseInt(t['maxspeed:tilting'], 10);
    if (!v || !vt) return;
    let L = 0; for (let i = 1; i < e.geometry.length; i++) L += hav(e.geometry[i - 1], e.geometry[i]);
    const k = Math.floor(v / 10) * 10; b[k] = b[k] || { L: 0, r: 0, max: 1 };
    b[k].L += L; b[k].r += vt / v * L; b[k].max = Math.max(b[k].max, vt / v); tagged += L; if (vt > v) raised += L;
  });
  return { bands: Object.keys(b).map(Number).sort((x, y) => x - y).map(k => ({ v: k + 5, r: b[k].r / b[k].L, max: b[k].max, L: b[k].L })), tagged, raised };
})();
function speedProfile(R, useTilt, tt) {
  // tt: [[stasjon, ankomst (min fra start), avgang]]; første og siste er endestasjoner
  const STKM = stkm(R), S = R.speeds, dx = 200, n = S.length, lim = S.map(q => Math.min(VMAX, useTilt ? tiltLim(q) : q[1]) / 3.6);
  const stopIdx = new Set(tt.slice(1, -1).map(r => Math.round(STKM[r[0]] / 0.2)));
  const v = new Array(n).fill(0);
  for (let i = 1; i < n; i++) v[i] = stopIdx.has(i) ? 0 : Math.min(lim[i], lim[i - 1], Math.sqrt(v[i - 1] ** 2 + 2 * ACC * dx));
  v[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * BRK * dx));
  // etappevis skalering mot rutetiden
  const pts = [], legs = [];
  let tCum = tt[0][2];
  for (let l = 0; l < tt.length - 1; l++) {
    const a = Math.round(STKM[tt[l][0]] / 0.2), b = l === tt.length - 2 ? n - 1 : Math.round(STKM[tt[l + 1][0]] / 0.2);
    let tsim = 0; for (let i = a + 1; i <= b; i++) tsim += dx / Math.max(0.5, (v[i] + v[i - 1]) / 2) / 60;
    const tplan = tt[l + 1][1] - tt[l][2], k = tsim / tplan;   // k < 1: ruten er tregere enn fysikken tillater
    legs.push({ from: tt[l][0], to: tt[l + 1][0], tsim, tplan });
    for (let i = a; i <= b; i++) {
      if (i > a) tCum += dx / Math.max(0.5, (v[i] + v[i - 1]) / 2) / 60 / k;
      pts.push({ km: i * 0.2, t: tCum, v: v[i] * 3.6 * k, lim: lim[i] * 3.6 });
    }
    // opphold på stasjonen
    if (l < tt.length - 2) { tCum = tt[l + 1][2]; pts.push({ km: b * 0.2, t: tCum, v: 0, lim: lim[b] * 3.6 }); }
  }
  return { pts, legs, total: tt[tt.length - 1][1] - tt[0][2] };
}
function figSpeed(R, prof, stops, col, limCol, label) {
  const L = MOB ? 32 : 40, Rr = MOB ? 4 : 8, Tp = MOB ? 104 : 78, H = MOB ? 280 : 260, B = 26, tMax = 405, kMax = R.totalKm, STKM = stkm(R);
  const y = v => Tp + (1 - v / 220) * (H - Tp - B);
  const xs = { km: q => L + q.km / kMax * (W - L - Rr), t: q => L + q.t / tMax * (W - L - Rr) };
  let g = '';
  [0, 50, 100, 150, 200].forEach(v => { g += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" class="grid"/>` + txt(L - 6, y(v) + 4, v, { a: 'end', c: 'ax' }); });
  g += txt(L - 6, y(200) - 12, 'km/t', { a: 'end', c: 'ax' });
  ['km', 't'].forEach(mode => {
    const X = xs[mode];
    let m = `<g class="sx sx-${mode}">`, lastLab = -1e9;
    // stasjoner: tynne linjer, navn for stoppene
    Object.keys(STKM).forEach(name => {
      const km = STKM[name], isStop = stops.includes(name);
      if (!isStop && name === 'Lillestrøm') return;
      const q = mode === 'km' ? { km } : prof.pts.find(p => p.km >= km - 0.1) || { t: prof.total };
      const xx = X(q), st = { name };
      m += `<line x1="${xx}" x2="${xx}" y1="${Tp}" y2="${H - B}" stroke="${isStop ? C.blue40 : C.line}" stroke-width="1"/>`;
      if (isStop && xx - lastLab >= (MOB ? 15 : 13) && xx < W - Rr - 20) { m += `<text transform="translate(${xx + 3},${Tp - 4}) rotate(-40)" class="ax">${st.name}</text>`; lastLab = xx; }
    });
    if (mode === 'km') for (let k = 0; k <= 500; k += 100) m += txt(X({ km: k }), H - 8, k + ' km', { a: k ? 'middle' : 'start', c: 'ax' });
    else for (let h = 0; h <= 6; h++) m += txt(X({ t: h * 60 }), H - 8, h + ' t', { a: h ? 'middle' : 'start', c: 'ax' });
    const ln = (key, c, w, dash) => `<path d="${prof.pts.filter((p, i) => i % 2 === 0 || p.v === 0 || i === prof.pts.length - 1).map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ',' + y(p[key]).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linejoin="round"/>`;
    // fartsgrensen som flate, planlagt fart som linje
    const lp = prof.pts.filter((p, i) => i % 2 === 0);
    m += `<path d="M${X(lp[0]).toFixed(1)},${y(0)}${lp.map(p => 'L' + X(p).toFixed(1) + ',' + y(p.lim).toFixed(1)).join('')}L${X(lp[lp.length - 1]).toFixed(1)},${y(0)}Z" fill="${limCol}" stroke="none"/>`;
    m += ln('v', col, 1.6) + '</g>';
    g += m;
  });
  g += MOB ? `<g transform="translate(0,4)"><line x1="0" x2="18" y1="6" y2="6" stroke="${col}" stroke-width="2"/>` + txt(24, 10, 'Planlagt fart') +
    `<rect x="0" y="18" width="18" height="12" fill="${limCol}"/>` + txt(24, 28, label) + '</g>'
    : `<g transform="translate(${W - 322},8)"><line x1="0" x2="18" y1="6" y2="6" stroke="${col}" stroke-width="2"/>` + txt(24, 10, 'Planlagt fart') +
    `<rect x="120" y="0" width="18" height="12" fill="${limCol}"/>` + txt(144, 10, label) + '</g>';
  g += `<line class="hx" x1="0" x2="0" y1="${Tp}" y2="${H - B}" stroke="${C.ink}" stroke-width="1" style="display:none"/>`;
  g += `<rect class="hov" x="${L}" y="${Tp}" width="${W - L - Rr}" height="${H - Tp - B}" fill="transparent" data-l="${L}" data-w="${W - L - Rr}" data-tmax="${tMax}" data-kmax="${kMax}"/>`;
  return svg(H, g, 'Fart langs banen');
}

function figTilt() {
  const L = MOB ? 40 : 44, Rr = MOB ? 4 : 10, Tp = MOB ? 52 : 30, H = MOB ? 260 : 240, B = 30, va = 40, vb = 210, x = v => L + (v - va) / (vb - va) * (W - L - Rr), y = r => Tp + (1 - r / 0.35) * (H - Tp - B);
  let g = '';
  [0, 0.1, 0.2, 0.3].forEach(r => { g += `<line x1="${L}" x2="${W - Rr}" y1="${y(r)}" y2="${y(r)}" class="grid"/>` + txt(L - 6, y(r) + 4, '+' + (r * 100) + ' %', { a: 'end', c: 'ax' }); });
  for (let v = 50; v <= 200; v += MOB ? 50 : 25) g += txt(x(v), H - 10, v, { a: 'middle', c: 'ax' });
  g += txt((L + W - Rr) / 2, H + 8, 'Vanlig fartsgrense, km/t', { a: 'middle', c: 'ax' });
  const pts = []; for (let v = va; v <= vb; v += 2) pts.push(v);
  const theory = pts.map(v => [v, Math.min(TILT_THEORY, 210 / v) - 1]);
  const plan = pts.map(v => [v, Math.min(1 + TILT_A * tiltW(v), 210 / v) - 1]);
  const pth = (a, c, w, dash) => `<path d="${a.map((q, i) => (i ? 'L' : 'M') + x(q[0]).toFixed(1) + ',' + y(Math.max(0, q[1])).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  g += pth(theory, C.blue60, 2, '6 4') + pth(plan, C.purple, 3);
  OSM_TILT.bands.forEach(b => {
    if (b.L < 2) return;
    g += `<line x1="${x(b.v)}" x2="${x(b.v)}" y1="${y(b.r - 1)}" y2="${y(b.max - 1)}" stroke="${C.ink2}" stroke-width="1"/>`;
    g += `<circle cx="${x(b.v)}" cy="${y(b.r - 1)}" r="${Math.max(3, Math.sqrt(b.L) * 0.9)}" fill="#fff" stroke="${C.ink2}" stroke-width="1.5"><title>${b.v - 5}–${b.v + 4} km/t: snitt +${nf((b.r - 1) * 100, 1)} %, høyst +${nf((b.max - 1) * 100)} %, ${nf(b.L)} km</title></circle>`;
  });
  g += `<g transform="translate(${MOB ? 0 : L + 8},6)"><line x1="0" x2="18" y1="6" y2="6" stroke="${C.blue60}" stroke-width="2" stroke-dasharray="6 4"/>` + txt(24, 10, 'Teori, 245 mm') +
    `<line x1="130" x2="148" y1="6" y2="6" stroke="${C.purple}" stroke-width="3"/>` + txt(154, 10, 'Planens antakelse') +
    `<circle cx="${MOB ? 9 : 290}" cy="${MOB ? 24 : 6}" r="4" fill="#fff" stroke="${C.ink2}" stroke-width="1.5"/>` + txt(MOB ? 24 : 299, MOB ? 28 : 10, 'OpenStreetMap i dag: snitt og høyeste') + '</g>';
  return svg(H + 14, g, 'Krengegevinst etter fartsgrense');
}

// Dagens raskeste dagtog nordover, tog 43 i ruteplanen 2024/25: minutter etter avgang 08:02 [K: SJ Norge]
const TT_TODAY = [['Oslo S', 0, 0], ['Lillestrøm', 11, 11], ['Oslo lufthavn', 27, 27], ['Hamar', 68, 70], ['Lillehammer', 117, 119], ['Ringebu', 163, 163],
  ['Vinstra', 180, 180], ['Otta', 207, 207], ['Dombås', 236, 239], ['Hjerkinn', 267, 267], ['Oppdal', 304, 304], ['Berkåk', 329, 329], ['Støren', 354, 354], ['Heimdal', 386, 386], ['Trondheim S', 398, 398]];
const TT_PLAN = (() => { const r = [['Oslo S', 0, 0]]; let c = 0; T.segments.forEach((g, i) => { c += g.min; r.push(i < T.segments.length - 1 ? [g.to, c - 1, c + 1] : [g.to, c, c]); }); return r; })();
const profToday = speedProfile(ROUTE_TODAY, false, TT_TODAY), profPlan = speedProfile(ROUTE, true, TT_PLAN);
const speedData = p => p.pts.filter((q, i) => i % 3 === 0).map(q => [+q.km.toFixed(1), +q.t.toFixed(2), Math.round(q.v), Math.round(q.lim)]);
const routeLine = R => R.points.filter((q, i) => i % 3 === 0 || i === R.points.length - 1).map(q => [q[0], q[1], q[2]]);
const physToday = profToday.legs.reduce((a, l) => a + l.tsim, 0), physPlan = profPlan.legs.reduce((a, l) => a + l.tsim, 0);
const dwellToday = TT_TODAY.slice(1, -1).reduce((a, r) => a + r[2] - r[1], 0);
const tiltKm = Math.round(ROUTE.speeds.filter(q => q[2] > q[1]).length * 0.2);
const physNoTilt = speedProfile(ROUTE, false, TT_PLAN).legs.reduce((a, l) => a + l.tsim, 0);


// ------------------------------------------------------------------ går ruten opp?
// Ordinære tog i ruteplanen 2024/25 [K: SJ Norge], klokkeslett i minutter etter midnatt. Ruteplanen gjør ikke
// forskjell på type 73 og andre togsett; begge går like fort her.
const hm2 = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
// Planen beholder tre av dagens fem dagavganger i hver retning, valgt av scripts/optimize_timetable.js
const ORD_N = ORD_KEEP.N.map(d => ({ dep: hm2(d), stops: TT_TODAY.map(r => [r[0], r[1], r[2]]) }));
const SOUTH_BASE = [['Trondheim S', 0, 0], ['Heimdal', 13, 13], ['Støren', 50, 50], ['Berkåk', 83, 83], ['Oppdal', 109, 109], ['Hjerkinn', 142, 142], ['Dombås', 165, 172],
  ['Otta', 203, 203], ['Vinstra', 227, 227], ['Ringebu', 244, 244], ['Lillehammer', 289, 291], ['Hamar', 377, 379], ['Oslo lufthavn', 427, 427], ['Lillestrøm', 443, 443], ['Oslo S', 453, 453]];
const ORD_S = ORD_KEEP.S.map(d => ({ dep: hm2(d), stops: SOUTH_BASE }));
const EXP_DEP = TTP.expN;
const STK = stkm(ROUTE);
// posisjon (km fra Oslo) som funksjon av klokkeslett, stykkevis lineært mellom stasjonene
function pathOf(dep, stops, south) {
  const pts = [];
  stops.forEach(r => { const km = south ? STK[r[0]] : STK[r[0]]; pts.push([dep + r[1], km]); if (r[2] > r[1]) pts.push([dep + r[2], km]); });
  return pts;
}
function posAt(pth, t) {
  if (t < pth[0][0] || t > pth[pth.length - 1][0]) return null;
  for (let i = 1; i < pth.length; i++) if (t <= pth[i][0]) { const a = pth[i - 1], b = pth[i]; return b[0] === a[0] ? a[1] : a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); }
  return pth[pth.length - 1][1];
}
const SINGLE = [STK['Hamar'], STK['Heimdal']];   // enkeltspor med kryssingsspor [A: Eidsvoll–Hamar dobbeltspor ferdig, Heimdal–Trondheim regnet som dobbeltspor]
const TRAINS = [];
TTP.expN.forEach((d, i) => { TRAINS.push({ id: 'E' + (i + 1) + 'N', kind: 'exp', dir: 'N', p: pathOf(d, TT_PLAN) }); });
TTP.expS.forEach((d, i) => { TRAINS.push({ id: 'E' + (i + 1) + 'S', kind: 'exp', dir: 'S', p: pathOf(d, TT_PLAN.map(r => r).reverse().map(r => [r[0], T.total - r[2], T.total - r[1]])) }); });
ORD_N.forEach((o, i) => TRAINS.push({ id: 'O' + (i + 1) + 'N', kind: 'ord', dir: 'N', p: pathOf(o.dep, o.stops) }));
ORD_S.forEach((o, i) => TRAINS.push({ id: 'O' + (i + 1) + 'S', kind: 'ord', dir: 'S', p: pathOf(o.dep, o.stops) }));
// møter (motsatt retning) og forbikjøringer (samme retning) på enkeltsporet
const MEETS = [];
for (let i = 0; i < TRAINS.length; i++) for (let j = i + 1; j < TRAINS.length; j++) {
  const a = TRAINS[i], b = TRAINS[j];
  if (a.kind === 'ord' && b.kind === 'ord') continue;   // som i dag
  const t0 = Math.max(a.p[0][0], b.p[0][0]), t1 = Math.min(a.p[a.p.length - 1][0], b.p[b.p.length - 1][0]);
  let prev = null;
  for (let t = t0; t <= t1; t += 0.25) {
    const d = posAt(a.p, t) - posAt(b.p, t);
    if (prev !== null && Math.sign(d) !== Math.sign(prev) && d !== 0) {
      const km = posAt(a.p, t);
      if (km > SINGLE[0] + 1 && km < SINGLE[1] - 1) MEETS.push({ a, b, t, km, type: a.dir === b.dir ? 'forbi' : 'møte', both: a.kind === 'exp' && b.kind === 'exp' });
    }
    prev = d;
  }
}
const nearestSt = km => ROUTE.stations.reduce((x, s) => Math.abs(s.km - km) < Math.abs(x.km - km) ? s : x, ROUTE.stations[0]);
const meetsExpExp = MEETS.filter(m => m.both), meetsExpOrd = MEETS.filter(m => !m.both && m.type === 'møte'), overtakes = MEETS.filter(m => m.type === 'forbi');
const perRun = (meetsExpOrd.length + overtakes.length) / (EXP_DEP.length * 2);
// snitt tid mellom ekspressavgangene fra hver endestasjon
const DEP_GAP = (() => { const g = []; [TTP.expN, TTP.expS].forEach(d => { const x = d.slice().sort((a, b) => a - b); for (let i = 1; i < x.length; i++) g.push(x[i] - x[i - 1]); }); return g.reduce((a, v) => a + v, 0) / g.length; })();

// Kryssingssporene langs banen [K: Jernbanedirektoratets godsstrategi, s. 87–92]
const LOOPDATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/loops.json')));
const LOOPS = LOOPDATA.positions.filter(l => l.length > 0);
// Nye spor i godsstrategien: kilden sier bare «mellom», så sporet legges midt mellom stasjonene
const NEW_LOOPS = GODS_NEW.map(n => { const [a, b] = n.split('–').map(x => LOOPS.find(l => l.name === x)); return { name: n, km: (a.km + b.km) / 2, length: 650, isNew: true }; });
// Korteste vendetid: hver ankomst tar første ledige avgang tilbake fra samme endestasjon
function minTurn(n, s, tot) {
  const turns = [];
  [[n, s], [s, n]].forEach(([arr, dep]) => { const free = dep.slice().sort((a, b) => a - b); arr.slice().sort((a, b) => a - b).forEach(a => { const i = free.findIndex(d => d >= a + tot); if (i >= 0) { turns.push(free[i] - a - tot); free.splice(i, 1); } }); });
  return Math.min(...turns);
}
// Forlenges i effektpakken «Økt kapasitet for kombigods Oslo–Trondheim» (E14), prioritert i NTP 2025–2036 [K: kapasitetsnotatet]
const E14 = ['Otta', 'Oppdal', 'Hjerkinn', 'Dovre', 'Brennhaug', 'Søberg'];
// Hull mellom spor der et godstog på 650 m kan vente, etter godspakken (E14), uten og med godsstrategiens grunnalternativ
const longGaps = withGods => { const ok = LOOPS.concat(withGods ? NEW_LOOPS : []).sort((a, b) => a.km - b.km).filter(l => l.length >= 650 || E14.includes(l.name) || (withGods && GODS.includes(l.name)) || l.name === 'Lillehammer');
  return ok.slice(1).map((l, i) => ({ a: ok[i].name, b: l.name, km: l.km - ok[i].km, short: LOOPS.filter(x => x.km > ok[i].km && x.km < l.km) })).sort((p, q) => q.km - p.km); };
const GAPS = longGaps(false).filter(g => g.km > 22), GAPS_G = longGaps(true);
const loopNear = km => LOOPS.reduce((a, l) => Math.abs(l.km - km) < Math.abs(a.km - km) ? l : a, LOOPS[0]);
// ------------------------------------------------------------------ punktlighet (trafikksimulatoren)
// Info-ikon med forklaring ved hover (samme stil som bildekreditering)
const info = t => `<span class="crd info" tabindex="0" aria-label="Forklaring">ⓘ<span class="crdtip" role="tooltip">${t}</span></span>`;
const INFO_PUNCT = 'Andel i rute er Bane NORs mål: et tog er i rute når det kommer fram til endestasjonen mindre enn seks minutter (fjerntog) eller fire minutter (regiontog) etter ruten. Tallet kan sammenlignes med Bane NORs statistikk, men det er en terskel. Et tog som er sju minutter forsinket, teller like mye som et som er en time forsinket, og et tog som går fra 6,1 til 5,9 minutter forsinket, flytter tallet like mye som et som tar igjen en time. Med få tog hopper tallet i store sprang. Ruteplanene er derfor valgt etter forsinkelse per reisende, der store forsinkelser teller ekstra, ikke etter andel i rute.';
const sm = v => (v >= 0 ? '+' : MINUS) + nf(Math.abs(v), 2);   // fortegn, minutter
// Godsstrategiens grunnalternativ: hvor mye sporene gjør hvert scenario mindre forsinket, og om forskjellen mellom planen og referansen endres
const GODS_TXT = (() => {
  const r = SW.noGodsRef.J - SW.ref.J, p = SW.noGodsPlan.J - SW.plan.J, d0 = SW.plan.dJ.mean, d1 = SW.noGodsPlan.dJ.mean;
  const lead = r > 0.05 && p > 0.05 ? `Sporene gjør både referansen og planen mindre forsinket, med ${nf(r, 2)} og ${nf(p, 2)} i vektet forsinkelse per reisende.` : `Uten sporene endres vektet forsinkelse med ${sm(r)} i referansen og ${sm(p)} med planen.`;
  const diff = Math.abs(d1 - d0) <= 0.1 ? `Forskjellen mellom planen og referansen er omtrent lik med og uten sporene: ${sm(d0)} mot ${sm(d1)}.`
    : d1 > d0 ? `Uten sporene øker forskjellen mellom planen og referansen fra ${sm(d0)} til ${sm(d1)}.` : `Uten sporene er forskjellen mellom planen og referansen ${sm(d1)}, mot ${sm(d0)} med dem.`;
  return lead + ' ' + diff;
})();
// Figur: andel reisende som er forsinket minst x minutter (overskridelseskurve, logaritmisk akse)
function figDelayCurve() {
  const ser = [['ref', 'Referansen', C.blue60, ''], ['plan', 'Planen', C.purple, '']];
  const L = MOB ? 44 : 52, Rr = MOB ? 6 : 14, T = 10, H = MOB ? 240 : 250, x = m => L + m / 60 * (W - L - Rr), y = p => T + (0 - Math.log10(Math.max(p, 0.001))) / 3 * H;
  let g = '';
  [1, 0.1, 0.01, 0.001].forEach(p => { g += `<line x1="${L}" x2="${W - Rr}" y1="${y(p)}" y2="${y(p)}" class="grid"/>` + txt(L - 6, y(p) + 4, pc(p, p < 0.01 ? 1 : 0), { a: 'end', c: 'ax' }); });
  (MOB ? [0, 15, 30, 60] : [0, 6, 15, 30, 45, 60]).forEach(m => { g += `<line x1="${x(m)}" x2="${x(m)}" y1="${T}" y2="${T + H}" class="grid"/>` + txt(x(m), T + H + 16, m + ' min', { a: m === 0 ? 'start' : m === 60 ? 'end' : 'middle', c: 'ax' }); });
  g += `<line x1="${x(6)}" x2="${x(6)}" y1="${T}" y2="${T + H}" stroke="${C.ink2}" stroke-dasharray="2 3"/>` + txt(x(6) + 5, T + 12, 'grensen for «i rute», fjerntog', { c: 'ax' });
  ser.forEach(([k, l, c, dash], i) => {
    const e = SW[k].exceed, pts = e.map((p, m) => `${x(m).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
    g += `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${k === 'plan' ? 2.4 : 1.8}"${dash ? ` stroke-dasharray="${dash}"` : ''}><title>${esc(l)}: snitt ${nf(SW[k].mean, 2)} min, ${pc(SW[k].over15, 1)} forsinket mer enn 15 min</title></polyline>`;
    const ly = T + 30 + i * 18;
    const lx = W - Rr - (MOB ? 110 : 200);
    g += `<line x1="${lx}" x2="${lx + 24}" y1="${ly}" y2="${ly}" stroke="${c}" stroke-width="2.2"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` + txt(lx + 30, ly + 4, l);
  });
  return svg(T + H + 26, g, 'Andel reisende som er forsinket minst så mange minutter, referansen og planen');
}
// Figur: samlet for alle reisende, to paneler: snittforsinkelse per reisende og timer forsinkelse per dag, referansen og planen
const LINES_ALL = ['exp', 'f6', 'night', 're', 'R70', 'R60'];
const hoursDay = o => LINES_ALL.reduce((t, k) => t + (o.lines[k] ? o.lines[k].pax * o.lines[k].mean / 60 : 0), 0);
function figTotals() {
  const panels = [['Snittforsinkelse per reisende', 'min', SW.ref.mean, SW.plan.mean, 2], ['Forsinkelse for alle reisende per dag', 'timer', hoursDay(SW.ref), hoursDay(SW.plan), 0]];
  // mobil: panelene under hverandre i stedet for side om side
  const pw = MOB ? W : (W - 30) / 2, L = 80, Rr = 70, rh = 26, PH = 22 + 2 * rh + 30;
  let g = '';
  panels.forEach(([title, unit, a, b, dec], i) => {
    const x0 = MOB ? 0 : i * (pw + 30), y0 = MOB ? i * PH : 0, mx = Math.max(a, b) * 1.15, x = v => x0 + L + v / mx * (pw - L - Rr);
    g += txt(x0, y0 + 12, title, { w: true });
    [['Referansen', a, C.blue40], ['Planen', b, C.purple]].forEach(([l, v, c], j) => {
      const y = y0 + 22 + j * rh;
      g += txt(x0, y + 13, l) + bar(x(0), y + 2, x(v) - x(0), 16, c, `${l}: ${nf(v, dec)} ${unit}`) + txt(x(v) + 6, y + 14, nf(v, dec) + ' ' + unit);
    });
    const d = b - a;
    g += txt(x0 + L, y0 + 22 + 2 * rh + 12, `Endring ${(d >= 0 ? '+' : MINUS) + nf(Math.abs(d), dec)} ${unit} (${(d >= 0 ? '+' : MINUS) + nf(Math.abs(d / a) * 100)} %)`, { c: 'ax' });
  });
  return svg(MOB ? 2 * PH - 8 : 22 + 2 * rh + 22, g, 'Forsinkelse samlet for alle reisende, referansen og planen');
}
// Figur: samlet forsinkelse per linje per dag (snittforsinkelse × reisende), timer, referansen og planen, med endring
function figLinesTotal() {
  const rows = [['Ekspressen', 'exp'], ['F6', 'f6'], ['Nattoget', 'night'], ['RE10', 're'], ['R70 Trønderbanen', 'R70'], ['R60 Rørosbanen', 'R60']];
  const a = SW.ref.lines, b = SW.plan.lines, h = (o, k) => o[k] ? o[k].pax * o[k].mean / 60 : 0;
  const mx = Math.max(...rows.map(([, k]) => Math.max(h(a, k), h(b, k)))) * 1.08;
  const L = MOB ? 0 : 150, Rr = MOB ? 8 : 120, rh = MOB ? 54 : 38, x = v => L + v / mx * (W - L - Rr);
  let g = '';
  const step = mx > 1200 ? 400 : mx > 600 ? 200 : 100;
  if (MOB) {
    // mobil: linjenavn og tall på egen linje over stolpene
    for (let v = 0; v <= mx; v += step) g += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${rows.length * rh}" class="grid"/>` + txt(x(v), rows.length * rh + 16, nf(v) + ' t', { a: v ? 'middle' : 'start', c: 'ax' });
    rows.forEach(([l, k], i) => {
      const y0 = 2 + i * rh, A = h(a, k), B = h(b, k), d = B - A;
      g += txt(0, y0 + 13, l) + txt(W, y0 + 13, (A ? nf(A) + ' → ' : '') + nf(B) + ' t' + `<tspan style="fill:${C.muted}">  ${(Math.abs(d) < 0.5 ? '' : d > 0 ? '+' : MINUS) + nf(Math.abs(d))} t</tspan>`, { a: 'end' });
      if (A) g += bar(x(0), y0 + 20, x(A) - x(0), 12, C.blue40, `Referansen: ${nf(A)} timer per dag`);
      g += bar(x(0), y0 + 34, x(B) - x(0), 12, C.purple, `Planen: ${nf(B)} timer per dag`);
    });
    g += `<g transform="translate(0,${rows.length * rh + 30})"><rect width="12" height="10" rx="2" fill="${C.blue40}"/>` + txt(18, 9, 'Referansen') + `<rect x="110" width="12" height="10" rx="2" fill="${C.purple}"/>` + txt(128, 9, 'Planen') + '</g>';
    return svg(rows.length * rh + 46, g, 'Samlet forsinkelse per linje per dag, timer, referansen og planen');
  }
  for (let v = 0; v <= mx; v += step) g += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${rows.length * rh}" class="grid"/>` + txt(x(v), rows.length * rh + 16, nf(v) + ' t', { a: 'middle', c: 'ax' });
  rows.forEach(([l, k], i) => {
    const y0 = 4 + i * rh, A = h(a, k), B = h(b, k), d = B - A;
    g += txt(0, y0 + 20, l);
    if (A) g += bar(x(0), y0 + 2, x(A) - x(0), 14, C.blue40, `Referansen: ${nf(A)} timer per dag`);
    g += bar(x(0), y0 + 18, x(B) - x(0), 14, C.purple, `Planen: ${nf(B)} timer per dag`);
    g += txt(W - Rr + 10, y0 + 15, (A ? nf(A) + ' → ' : '') + nf(B) + ' t') + txt(W - Rr + 10, y0 + 30, (Math.abs(d) < 0.5 ? '' : d > 0 ? '+' : MINUS) + nf(Math.abs(d)) + ' t', { c: 'ax' });
  });
  g += `<g transform="translate(${L},${rows.length * rh + 26})"><rect width="12" height="10" rx="2" fill="${C.blue40}"/>` + txt(18, 9, 'Referansen') + `<rect x="110" width="12" height="10" rx="2" fill="${C.purple}"/>` + txt(128, 9, 'Planen') + '</g>';
  return svg(rows.length * rh + 42, g, 'Samlet forsinkelse per linje per dag, timer, referansen og planen');
}
// Figur: snittforsinkelse per reisende for hver linje, referansen og planen (R70 og R60 hver for seg)
function figLines() {
  const rows = [['Ekspressen', 'exp'], ['F6', 'f6'], ['Nattoget', 'night'], ['RE10', 're'], ['R70 Trønderbanen', 'R70'], ['R60 Rørosbanen', 'R60']];
  const a = SW.ref.lines, b = SW.plan.lines, mx = Math.max(...rows.map(([, k]) => Math.max(a[k] ? a[k].mean : 0, b[k] ? b[k].mean : 0))) * 1.1;
  const L = MOB ? 0 : 150, Rr = MOB ? 8 : 180, rh = MOB ? 72 : 38, x = v => L + v / mx * (W - L - Rr);
  let g = '';
  if (MOB) {
    // mobil: linjenavn og minutter over stolpene, andelen i rute under
    [0, 2, 4, 6, 8, 10].filter(v => v <= mx).forEach(v => { g += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${rows.length * rh}" class="grid"/>` + txt(x(v), rows.length * rh + 16, v + ' min', { a: v ? 'middle' : 'start', c: 'ax' }); });
    rows.forEach(([l, k], i) => {
      const y0 = 2 + i * rh, A = a[k], B = b[k];
      g += txt(0, y0 + 13, l) + txt(W, y0 + 13, (A ? nf(A.mean, 1) + ' → ' : '') + (B ? nf(B.mean, 1) : '–') + ' min', { a: 'end' });
      if (A) g += bar(x(0), y0 + 20, x(A.mean) - x(0), 12, C.blue40, `Referansen: ${nf(A.mean, 1)} min, ${pc(A.punct, 1)} i rute`);
      if (B) g += bar(x(0), y0 + 34, x(B.mean) - x(0), 12, C.purple, `Planen: ${nf(B.mean, 1)} min, ${pc(B.punct, 1)} i rute`);
      g += txt(0, y0 + 61, 'i rute ' + (A ? pc(A.punct) + ' → ' : '') + (B ? pc(B.punct) : '–'), { c: 'ax' });
    });
    g += `<g transform="translate(0,${rows.length * rh + 30})"><rect width="12" height="10" rx="2" fill="${C.blue40}"/>` + txt(18, 9, 'Referansen') + `<rect x="110" width="12" height="10" rx="2" fill="${C.purple}"/>` + txt(128, 9, 'Planen') + '</g>';
    return svg(rows.length * rh + 46, g, 'Snittforsinkelse per reisende for hver linje, referansen og planen');
  }
  [0, 2, 4, 6, 8, 10].filter(v => v <= mx).forEach(v => { g += `<line x1="${x(v)}" x2="${x(v)}" y1="0" y2="${rows.length * rh}" class="grid"/>` + txt(x(v), rows.length * rh + 16, v + ' min', { a: 'middle', c: 'ax' }); });
  rows.forEach(([l, k], i) => {
    const y0 = 4 + i * rh, A = a[k], B = b[k];
    g += txt(0, y0 + 20, l);
    if (A) g += bar(x(0), y0 + 2, x(A.mean) - x(0), 14, C.blue40, `Referansen: ${nf(A.mean, 1)} min, ${pc(A.punct, 1)} i rute`);
    if (B) g += bar(x(0), y0 + 18, x(B.mean) - x(0), 14, C.purple, `Planen: ${nf(B.mean, 1)} min, ${pc(B.punct, 1)} i rute`);
    g += txt(W - Rr + 10, y0 + 15, (A ? nf(A.mean, 1) + ' → ' : '') + (B ? nf(B.mean, 1) : '–') + ' min') + txt(W - Rr + 10, y0 + 30, 'i rute ' + (A ? pc(A.punct) + ' → ' : '') + (B ? pc(B.punct) : '–'), { c: 'ax' });
  });
  g += `<g transform="translate(${L},${rows.length * rh + 26})"><rect width="12" height="10" rx="2" fill="${C.blue40}"/>` + txt(18, 9, 'Referansen') + `<rect x="110" width="12" height="10" rx="2" fill="${C.purple}"/>` + txt(128, 9, 'Planen') + '</g>';
  return svg(rows.length * rh + 42, g, 'Snittforsinkelse per reisende for hver linje, referansen og planen');
}

// Hvor tungt forsinkelse veier: tabell per møtetid og vekt, og konklusjoner regnet fra dataene
function weightSection() {
  if (!W0) return '';
  const pmT = plan.meetAllow ? `Planens ${nf(plan.meetAllow, 1)} minutter møtetid` : 'Ruteplanen uten møtetid', ns = xw.map(r => r.n), nRep = Math.min(...ns) === Math.max(...ns) ? nf(ns[0]) : `${nf(Math.min(...ns))}–${nf(Math.max(...ns))}`;
  const rest = WV.slice(1).map(v => nf(v.F));
  const rows = W_MEETS.map(meet => { const a = wAt(W0.F, meet);
    return `<tr><td>${meet ? nf(meet, 1) + ' min' : 'Ingen'}${meet === plan.meetAllow ? ' <span class="pill">planen</span>' : ''}</td><td>${a ? tt(a.expTime) : '–'}</td><td>${a ? nf(a.dHours) : '–'}</td>${WV.map(v => { const r = wAt(v.F, meet); return `<td><span class="num">${r ? sg(r.sum, 2) : '–'}</span></td>`; }).join('')}</tr>`; }).join('');
  // konklusjoner
  const planBest = WV.filter(v => v.best.meet === plan.meetAllow), near = WV.filter(v => v.best.meet !== plan.meetAllow && v.gap <= NOISE), far = WV.filter(v => v.gap > NOISE);
  let c = '';
  if (planBest.length) c += `${pmT} gir høyest sum ved vekt ${andList(planBest.map(v => nf(v.F)))}. `;
  near.forEach(v => { c += `Ved vekt ${nf(v.F)} gir ${meetTxt(v.best.meet)} høyest sum, ${sg(v.best.sum, 1)} mot ${sg(v.p.sum, 1)} mrd. kr, men forskjellen er mindre enn støyen og ikke sikker. `; });
  [...new Set(far.map(v => v.best.meet))].forEach(m => { const fs_ = far.filter(v => v.best.meet === m), all = fs_.length === WV.length && WV.length > 1;
    c += `${meetTxt(m).charAt(0).toUpperCase() + meetTxt(m).slice(1)} gir tydelig høyere sum enn planen ${all ? 'ved alle vektene' : `ved vekt ${andList(fs_.map(v => nf(v.F)))}`}: ${andList(fs_.map(v => `${sg(v.best.sum, 1)} mot ${sg(v.p.sum, 1)} mrd. kr ved vekt ${nf(v.F)}`))}. `; });
  const m0 = wAt(W0.F, 0);
  if (!far.length && planBest.length < WV.length) c += `${pmT} er dermed best eller nær best ${WV.length > 1 ? 'ved alle vektene' : `ved vekt ${nf(W0.F)}`}${m0 && W0.p.dHours < m0.dHours - 5 ? `, og gir mindre forsinkelse enn uten møtetid: ${nf(W0.p.dHours)} mot ${nf(m0.dHours)} timer per dag ut over referansen` : ''}.`;
  return `<h3>Hvor tungt forsinkelse veier</h3>
  <p>Tid til møter i ruteplanen gjør ekspressen tregere, men kan gi mindre forsinkelse. Hva som lønner seg, avhenger av hvor tungt forsinkelse veier mot reisetid. I hovedtallet teller et minutt forsinkelse ${fmtF(PW)} ganger så mye som et minutt vanlig reisetid. Her er ruteplanene optimert på nytt for hver møtetid og hver vekt, for å se om valget av møtetid holder seg.${rest.length ? ` Tabellen nedenfor viser vekt ${andList([nf(W0.F)].concat(rest))}.` : ''} Summene kommer fra egne optimeringer og er ikke hovedtallet, som er ${sg(NPV, 1)} mrd. kr og bygger på hovedsimuleringen.${sn(`Summen er regnet som hovedtallet, over ${E.horizon} år: modellens netto nåverdi med rutetiden og F6-endringen fra hver simulerte ruteplan, med ventekostnaden lagt tilbake, minus forsinkelsen for de reisende og godstogene og lengre planlagt kjøretid for regiontogene. Forsøkene målte ikke godstogenes planlagte kjøretid, så den er ikke med. Summene kan derfor avvike fra hovedtallet, men forskjellene mellom oppsettene er sammenlignbare. Snitt av ${nRep} optimeringer per oppsett.`)}</p>
  <p>${c.trim()}</p>
  ${more('Sum per møtetid og vekt', `<div class="tw"><table><thead><tr><th>Møtetid i ruteplanen</th><th>Rutetid</th><th>Forsinkelse ut over referansen, timer per dag</th>${WV.map(v => `<th>Sum ved vekt ${nf(v.F)}, mrd. kr</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
  <p class="cap">Rutetid og forsinkelse er ved vekt ${nf(W0.F)}. Sum er regnet som hovedtallet, men uten godstogenes planlagte kjøretid. Summen varierer med rundt ±${nf(NOISE, 1)} mrd. kr mellom optimeringer av samme oppsett. Mindre forskjeller er ikke sikre.</p>`)}`;
}
// Ekstra kryssingsspor for ekspressen: én konstatering og de beste stedene mot ingen ekstra spor
function loopSection() {
  let t = 'Ekspressen har ingen egne kryssingsspor. Med godsstrategiens spor går ruten opp i simuleringen.';
  if (!G0 || !GL.length) return `<h3>Ekstra kryssingsspor</h3>\n  <p>${t}</p>`;
  const faster = G0.expTime - Math.min(...GL.map(r => r.expTime)), lessDelay = GL.some(r => r.dHours < G0.dHours - 10), b = GL[0];
  const where = `Ekstra spor på ${G_PLACES <= 10 ? TALL[G_PLACES] : nf(G_PLACES)} steder mellom Hamar og Trondheim`;
  if (faster >= 1) t += ` ${where} gir opptil ${nf(faster)} ${Math.round(faster) === 1 ? 'minutt' : 'minutter'} kortere rutetid${lessDelay ? '' : ', men ikke mindre forsinkelse'}.`;
  else if (!lessDelay) t += ` ${where} gir verken kortere rutetid eller mindre forsinkelse.`;
  if (G_GAIN <= 0) t += ' Ingen av dem gir høyere sum enn uten ekstra spor når kostnaden er med.';
  else if (G_GAIN <= NOISE) t += ` Det beste, ${loopName(b.loops)}, gir ${nf(G_GAIN, 1)} mrd. kr høyere sum enn uten ekstra spor. Det er mindre enn støyen, så gevinsten er ikke sikker.`;
  else t += ` ${loopName(b.loops)} gir ${nf(G_GAIN, 1)} mrd. kr høyere sum enn uten ekstra spor. Det er mer enn støyen, så sporet bør vurderes.`;
  if (plan.meetAllow && W_LOOP_GAIN !== null && W_LOOP_GAIN > NOISE) t += ` Også med planens ${nf(plan.meetAllow, 1)} minutter møtetid gir ${loopName(W_LOOP.loops)} tydelig høyere sum, ${sg(W_LOOP_GAIN, 1)} mrd. kr.`;
  const ns = xg.map(r => r.n), nRep = Math.min(...ns) === Math.max(...ns) ? nf(ns[0]) : `${nf(Math.min(...ns))}–${nf(Math.max(...ns))}`;
  const rows = GL.slice(0, 3).concat([G0]);
  return `<h3>Ekstra kryssingsspor</h3>
  <p>${t}</p>
  ${more('De beste stedene for ekstra spor', `<div class="tw"><table><thead><tr><th>Ekstra spor</th><th>Rutetid</th><th>Forsinkelse ut over referansen, timer per dag</th><th>Sum, mrd. kr</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${r.loops.length ? loopName(r.loops) : '<b>Ingen ekstra spor</b>'}</td><td>${tt(r.expTime)}</td><td>${nf(r.dHours)}</td><td><span class="num">${sg(r.sum, 2)}</span></td></tr>`).join('')}
  </tbody></table></div>
  <p class="cap">De tre beste stedene og ingen ekstra spor. Ruteplaner uten egen møtetid, vekt 3 på forsinkelse. Sum som for møtetiden, med kostnaden for sporene trukket fra. Snitt av ${nRep} optimeringer per oppsett, egne optimeringer, så tallene for ingen ekstra spor avviker noe fra tabellen for møtetid.</p>`)}`;
}

function simSection() {
  const R = SR, P = v => v === undefined || v === null ? '–' : pc(v), C = (o, k) => o && o.cats[k] ? o.cats[k].punct : null;
  const pp = v => (v >= 0 ? '+' : MINUS) + nf(Math.abs(v * 100), 1);
  const m = R.main, rows = [['Ekspress', 'exp'], ['F6', 'f6'], ['RE10 Hamar–Lillehammer', 're'], ['R60/R70 Trondheim–Støren', 'reg']];
  const tab = (cols, head, extra) => `<div class="tw"><table><thead><tr><th>Andel tog i rute</th>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(([l, k]) => `<tr><td>${l}</td>${cols.map(o => `<td>${P(C(o, k))}</td>`).join('')}</tr>`).join('') +
    `<tr><td><b>Persontog samlet</b></td>${cols.map(o => `<td><b>${P(o.pax)}</b></td>`).join('')}</tr>` +
    `<tr><td>Godstog</td>${cols.map(o => `<td>${P(C(o, 'freight'))}</td>`).join('')}</tr>` + (extra || '') + '</tbody></table></div><p class="cap">I rute: under fire minutter forsinket ved ankomst for regiontog, under seks minutter for fjerntog og godstog.</p>';
  const tid = v => v ? tt(v) : '–';
  const tr = R.trond, os = R.oslo, hot = m.plan.hot.filter(h => h[1] > 0).slice(0, 4);
  // dobbeltspor nord for Hamar: hvor langt de tar igjen referansen
  const dbl = k => { const v = SW[k].dJ.mean; return SW[k].label + (v < -0.05 ? ` gjør planen bedre enn referansen (${sm(v)})` : v <= 0.05 ? ' tar omtrent igjen referansen' : ` minsker tapet til ${sm(v)}`); };
  // hvor mye ruteplanen for godstogene er flyttet mellom referansen og planen (konstruert ruteplan, base-sett)
  const TU = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim_tuned.json')));
  const frIds = [...new Set(Object.keys(TU.ref.shift).concat(Object.keys(TU.plan.shift)))].filter(id => /^Godstog/.test(id));
  const frMoves = frIds.map(id => Math.abs((TU.plan.shift[id] || 0) - (TU.ref.shift[id] || 0)));
  const frMoved = frMoves.filter(d => d >= 15).length, frMax = Math.max(0, ...frMoves);
  const frD0 = m.ref.cats.freight.delay, frD1 = m.plan.cats.freight.delay;
  // møtetid i ruteplanen: følsomhetsraden meet64 mot planen
  const MEET_ALT = 6.4, meetSlower = run(s => { s.meetAllow = MEET_ALT; }).t - T.total, meetDJ = SW.meet64 ? SW.meet64.J - SW.plan.J : null;
  const meetTxtP = !SW.meet64 ? '' : plan.meetAllow === 0
    ? `Ruteplanen har ingen ekstra tid til møter. Med ${nf(MEET_ALT, 1)} minutter til møter ville ekspressen vært ${nf(meetSlower)} minutter tregere på papiret. ${Math.abs(meetDJ) <= 0.05 ? `Forsinkelsen blir omtrent den samme: vektet forsinkelse ${nf(SW.meet64.J, 2)} mot ${nf(SW.plan.J, 2)}. Avsnittet om hvor tungt forsinkelse veier, regner med begge deler.` : meetDJ < 0 ? `Vektet forsinkelse ville vært ${nf(SW.meet64.J, 2)} i stedet for ${nf(SW.plan.J, 2)}. Avsnittet om hvor tungt forsinkelse veier, viser hva som lønner seg.` : `Vektet forsinkelse ville vært ${nf(SW.meet64.J, 2)} i stedet for ${nf(SW.plan.J, 2)}, altså ikke mindre.`}`
    : `Ruteplanen har ${nf(plan.meetAllow, 1)} minutter til møter. Vektet forsinkelse med ${nf(MEET_ALT, 1)} minutter er ${nf(SW.meet64.J, 2)}, mot ${nf(SW.plan.J, 2)} for planen.`;
  // Trønderbanen: hvilke sporoppsett endrer forskjellen mellom planen og referansen
  const TRV = [['hm', 'Melhus–Heimdal'], ['ma', 'Heimdal–Marienborg'], ['mema', 'Melhus–Marienborg']];
  const trUp = TRV.filter(([k]) => SW[k + 'Plan'].dJ.mean > SW.plan.dJ.mean + 0.05).map(x => x[1]), trSame = TRV.filter(([k]) => Math.abs(SW[k + 'Plan'].dJ.mean - SW.plan.dJ.mean) <= 0.05).map(x => x[1]);
  const trTxt = trUp.length === TRV.length ? 'Planen får mindre igjen, så forskjellen mellom planen og referansen blir større med dobbeltspor.'
    : trUp.length ? `Planen får mindre igjen. Forskjellen mellom planen og referansen blir større med dobbeltspor ${andList(trUp)}${trSame.length ? `, og omtrent den samme med ${andList(trSame)}` : ''}.`
    : 'Forskjellen mellom planen og referansen endres lite med dobbeltspor.';
  return `<p>Ruten må tåle en vanlig dag med forsinkelser. Derfor er hele døgnets trafikk på Dovrebanen simulert: ekspressen, F6, nattoget, regiontogene RE10, R60 og R70, og godstogene. Ruteplanen legges uten forstyrrelser og kjøres så ${nf(R.N)} dager med tilfeldige forsinkelser. Hvert tog måles mot ruteplanen.${sn(`Metoden følger Jernbanedirektoratets standard for kapasitetsplanlegging: kjøretid fra fartsprofil, togleder som gir prioriterte tog forrang, 3 minutter mellom to ankomster i en kryssing, og et tog som skal stå i et kryssingsspor, må få plass i det. ${ref('std')} Persontogene følger Enturs ruteplan for 24. november 2026. ${ref('entur')}`)} <a href="sim.html">Simulatoren</a> ligger ved siden av rapporten.</p>
  <p>Forsinkelsene er kalibrert slik at dagens ruteplan gir omtrent den punktligheten Bane NOR måler: ${P(C(R.today, 'f6'))} for F6 mot 77,8 %, og ${P(C(R.today, 'reg'))} for regiontogene Trondheim–Støren mot 84,8 %. Kalibreringen er grov, så forskjellen mellom referansen og planen er mer pålitelig enn nivåene.${sn(`Bane NORs tall hittil i 2025. RE10 får ${P(C(R.today, 're'))} mot 81,7 %, fordi simuleringen ikke tar med strekningen Asker–Oslo. ${ref('punkt')}`)}</p>
  <h3>Ekspressen og de andre togene</h3>
  <p>Referansen er trafikken uten ekspressen: dagens fem F6 og nattoget med nye fjerntog, RE10 hver time til Lillehammer og hver halvtime til Hamar, og R70 hver time til Støren og hver halvtime til Melhus.${sn(`To tog i timen Melhus–Trondheim S fra desember 2029. To regionekspresstog i timen Oslo–Hamar når ekspressen starter i ${START}. ${ref('gjp', 'lokal')} Regiontogene har samme tempo og opphold som i dag. Minuttene er valgt av et optimeringsprogram, for hvert scenario for seg.`)} Planen har ekspressen og ${TALL[plan.ordDeps]} F6 i hver retning i stedet for fem.${sn(`De nye fjerntogene går 200 km/t og akselererer 0,6 m/s², uten krenging. De har åtte vogner og er 220 m lange. ${ref('flirt', 'nt')}`)} Spor og samtidig innkjøring på stasjonene følger Bane NOR.${sn(`Ti kryssingsspor har samtidig innkjøring i dag: Rudshøgda, Bergsvika, Hove, Fåvang, Kvam, Sel, Dombås, Garli, Støren og Ler. ${ref('bnsi')} Oppdal, Otta, Støren og Dombås har fire togspor. På Oppdal er to av dem korte, 240 og 214 m, så bare persontog får plass der. Lengden på de korte sporene på Otta og Dombås er ikke funnet; 200 m er antatt. ${ref('bnoppdal', 'bnotta', 'bnstoren', 'bndombas')}`)}</p>
  <figure>${dual(figTotals)}<figcaption><b>Forsinkelse samlet for alle reisende.</b> Venstre: snittforsinkelse ved ankomst per reisende. Høyre: snittet ganget med antall reisende en hverdag, i timer. ${nf(R.N)} simulerte dager.</figcaption></figure>
  <figure>${dual(figLines)}<figcaption><b>Forsinkelse per reisende ved ankomst, for hver linje.</b> Snitt over alle reisende på linjen. Den lille teksten er andelen reisende i rute ${info(INFO_PUNCT)}.</figcaption></figure>
  <figure>${dual(figLinesTotal)}<figcaption><b>Samlet forsinkelse per linje, timer per dag.</b> Snittforsinkelsen ganget med antall reisende på linjen en hverdag. Den lille teksten er endringen fra referansen. Ekspressen går ikke i referansen, men mange av dens reisende ville reist med F6.</figcaption></figure>
  <p>De som reiser med ekspressen, er i snitt ${nf(SW.plan.lines.exp.mean, 1)} minutter forsinket ved ankomst. ${(() => { const up = ['f6', 'R60', 'R70', 're'].map(k => ({ k, n: { f6: 'F6', R60: 'R60', R70: 'R70', re: 'RE10' }[k], a: SW.ref.lines[k].mean, b: SW.plan.lines[k].mean })).filter(x => x.b - x.a > 0.2).sort((x, y) => (y.b - y.a) - (x.b - x.a)).slice(0, 2); return up.length ? `Forsinkelsen øker mest for ${up.map(x => `${x.n} (${nf(x.a, 1)} → ${nf(x.b, 1)} min)`).join(' og ')}, som må vike for ekspressen på enkeltsporet.` : 'Forsinkelsen for de andre persontogene endres lite.'; })()} De ${TALL[plan.ordDeps]} F6-avgangene i hver retning får i snitt ${F6_TXT}, og nytteberegningen bruker det.${F6_MAX_TXT} Ekspressens rutetid er ${tt(T.total)}${plan.meetAllow ? `, med ${nf(plan.meetAllow, 1)} minutter til møter` : ''}. ${Math.abs(m.plan.expTime - T.total) < 1 ? `Den simulerte ruteplanen holder den, i snitt ${tid(m.plan.expTime)}.` : `Den simulerte ruteplanen har ${tid(m.plan.expTime)} i snitt, med 3 % rutetillegg. Økonomien legger på ${nf(plan.slack - 3)} prosentpoeng til, slik Bane NOR gjør.`}${sn('Forskjellene er målt dag for dag. Hvert tog får de samme tilfeldige forstyrrelsene i begge scenarier; regiontogene følger avgangens plass i rekken, ikke minuttet. Usikkerheten i selve ruteplanen er større enn usikkerheten fra antall dager. Ruteplanene er optimert likt for referansen og planen. Ulike gode ruteplaner kan flytte resultatet omtrent like mye som forskjellen mellom dem.')}</p>
  ${more('Mer luft i F6-ruten hjelper lite', `<p>To minutter ekstra opphold på Lillehammer, Otta, Dombås, Oppdal og Støren gjør F6-ruten 12 minutter lengre, men kutter forsinkelsen med rundt ett minutt, og andelen i rute endres ikke.${F6SLACK_TXT} Forsinkelsene oppstår i mange møter langs hele strekningen. En bedre ruteplan kan kanskje unngå det, men det må Bane NORs ruteplanlegging vise.</p>`)}
  <h3>Forsinkelse for de reisende</h3>
  <p>Hovedmålet er hvor forsinket de reisende er, ikke hvor mange tog som er i rute. Hver tur teller med antall reisende om bord${sn(`Reisende om bord per avgang: F6 etter setekart høsten 2026, i snitt ${nf(PWT.cat.f6)} på travleste strekning (beholdte avganger ${pc(PWT.BEL_K - 1)} flere med planen); ekspressen ${nf(PWT.cat.exp)} fra etterspørselsmodellen; RE10 rundt ${nf(PWT.cat.re)}, fra Vys tall på nær 2 millioner reiser januar–april 2024 og rundt 36 avganger i døgnet ${ref('vyre10')}; R60 rundt ${nf(PWT.cat.R60)} (Røros–Trondheim); R70 rundt ${nf(PWT.cat.R70)} sør for Trondheim, der påstigningene er få ${ref('jdtronder')}; nattoget ${nf(PWT.cat.night)}.`)}, og store forsinkelser teller ekstra.${sn('Vektet forsinkelse per reisende er snittet av d + d²/60, der d er forsinkelsen i minutter ved ankomst. Ti minutter teller da som 12, en halvtime som 45 og en time som 120. Straffen for store forsinkelser er et valg i denne rapporten. Statens verdsetting regner forsinkelse som flere ganger så tungt som vanlig reisetid, men skiller ikke mellom små og store forsinkelser.')} I referansen er en reisende i snitt ${nf(SW.ref.mean, 2)} minutter forsinket ved ankomst, med planen ${nf(SW.plan.mean, 2)} minutter (forskjell ${sm(SW.plan.dMean.mean)} minutter, 95 % konfidensintervall ${sm(SW.plan.dMean.lo)} til ${sm(SW.plan.dMean.hi)}). Vektet forsinkelse er ${nf(SW.ref.J, 2)} og ${nf(SW.plan.J, 2)}. Andelen reisende i rute er ${pc(SW.ref.punct, 1)} og ${pc(SW.plan.punct, 1)} ${info(INFO_PUNCT)}.</p>
  <figure>${dual(figDelayCurve)}<figcaption><b>Andel reisende som er forsinket minst så mange minutter.</b> Vektet etter reisende. Loddrett akse er logaritmisk, så de sjeldne store forsinkelsene synes. Jo lavere kurven ligger, jo bedre. I referansen er ${pc(SW.ref.over15, 1)} av de reisende mer enn et kvarter forsinket, med planen ${pc(SW.plan.over15, 1)}. Med dagens ruteplan er en reisende i snitt ${nf(SW.today.mean, 2)} minutter forsinket.</figcaption></figure>
  <h3>Hvorfor planen er mindre punktlig</h3>
  <p>Tapet sitter mest i RE10 mellom Hamar og Lillehammer, som har flest reisende per tog, og i F6. Der møtes togene på enkeltsporet, og en ekspress med forkjørsrett forskyver møtene. Kommer den forsinket fra Oslo-området, må de andre vente, og forsinkelsen sprer seg til neste møte. Persontogene står mest på ${andList(hot.map(h => h[0]))}, stort sett i planlagte møter med regiontog og godstog.</p>
  <p>Ekspressen har forkjørsrett også når den er forsinket, med ett unntak: en forsinket ekspress holder ikke igjen regiontoget RE10. RE10 har flest reisende per tog, og én forsinket ekspress ville ellers forsinket mange.${SW.d20 ? ` Falt forkjørsretten helt ved mer enn 20 minutter forsinkelse, ville vektet forsinkelse blitt ${nf(SW.d20.J, 2)} i stedet for ${nf(SW.plan.J, 2)}, og ekspressens reisende ville i snitt vært ${nf(SW.d20.lines.exp.mean, 1)} minutter forsinket i stedet for ${nf(SW.plan.lines.exp.mean, 1)}.${SW.d20.J < SW.plan.J && SW.d20.lines.exp.mean > SW.plan.lines.exp.mean ? ' Samlet blir det litt mindre forsinkelse, men ekspressens reisende, mange av dem på tjenestereise, får mer.' : ''}` : ''} En fast regel med ett unntak er enkel å bestille og følge opp.</p>
  <p>${meetTxtP}</p>
  <p>Dobbeltspor nord for Hamar hjelper. ${dbl('dHM')}, ${dbl('dML').charAt(0).toLowerCase() + dbl('dML').slice(1)}, og ${dbl('dHL').charAt(0).toLowerCase() + dbl('dHL').slice(1)}. Hele Hamar–Lillehammer er en del av Jernbanedirektoratets ambisjonsnivå 2. Dobbeltsporene er ikke en del av planen.</p>
  ${more('Alle variantene: forkjørsrett, møtetid og dobbeltspor', `<div class="tw"><table><thead><tr><th>Variant</th><th>Snittforsinkelse per reisende</th><th>Vektet forsinkelse</th><th>Mot referansen</th><th>I rute</th></tr></thead><tbody>
    ${['ref', 'plan', 'd20', 'meet64', 'dHM', 'dML', 'dHL'].map(k => `<tr><td>${k === 'plan' ? '<b>' + SW[k].label + '</b>' : SW[k].label}</td><td>${nf(SW[k].mean, 2)} min</td><td>${nf(SW[k].J, 2)}</td><td>${k === 'ref' ? '–' : sm(SW[k].dJ.mean)}</td><td class="ax">${pc(SW[k].punct, 1)}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="cap">Vektet etter reisende. «Mot referansen» er forskjellen i vektet forsinkelse; negativt er bedre enn referansen.</p>`)}
  <h3>Godsstrategiens spor og ERTMS</h3>
  <p>Planen forutsetter godsstrategiens grunnalternativ: forlengede spor på ${GODS.join(', ').replace(/, ([^,]*)$/, ' og $1')}, og et nytt spor mellom ${GODS_NEW.map(n => n.replace('–', ' og ')).join(', ')}.${sn(`${ref('gods')} Kilden sier bare at det nye sporet skal ligge mellom stasjonene. I simuleringen ligger det midt mellom dem.`)} Sporene er bygget i både referansen og planen. De er ikke vedtatt; bare godspakken på ${E14.join(', ').replace(/, ([^,]*)$/, ' og $1')} er prioritert i Nasjonal transportplan.${sn(ref('kapn'))} ${GODS_TXT}</p>
  <p>ERTMS er et nytt signalsystem. Det kommer på Oslo S–Hamar og Støren–Trondheim i ekspressens levetid, men det er usikkert når, så hovedtallene er uten.${sn(`Virkningene i simuleringen er egne anslag: 20 % færre feil underveis, 10 % færre forstyrrelser ved start i Oslo, 2 minutter minste togfølge på dobbeltspor og samtidig innkjøring på alle kryssingsspor på de to strekningene. Bane NOR oppgir rundt 3 minutter togfølge på Oslo S–Lillestrøm, og 2 minutter med tett signalering. Et kryssingstap er typisk 3 minutter, og rundt et halvt minutt med samtidig innkjøring. ${ref('bnkap')} Infrastrukturen sto for 29 % av forsinkelsene i 2017–2021. ${ref('stab')}`)} Med ERTMS blir både referansen og planen mindre forsinket${SW.ertmsPlan.dJ.mean > SW.plan.dJ.mean + 0.05 ? `, men referansen får mest igjen. Forskjellen i vektet forsinkelse øker fra ${sm(SW.plan.dJ.mean)} til ${sm(SW.ertmsPlan.dJ.mean)}` : `. Forskjellen i vektet forsinkelse er ${sm(SW.ertmsPlan.dJ.mean)}, mot ${sm(SW.plan.dJ.mean)} uten`}.${Math.abs(SW.ertmsPlan.vsRef.dMean) < 0.1 ? ` Med ERTMS er planen omtrent like punktlig som referansen er uten: ${nf(SW.ertmsPlan.mean, 2)} mot ${nf(SW.ref.mean, 2)} minutter per reisende.` : ''}</p>
  ${more('Tall med og uten ERTMS og godsstrategiens spor', `<div class="tw"><table><thead><tr><th>Forutsetning</th><th>Snittforsinkelse, referanse</th><th>Snittforsinkelse, planen</th><th>Vektet, referanse</th><th>Vektet, planen</th><th>Planen mot referansen</th></tr></thead><tbody>
    ${[['Hovedtallene', 'ref', 'plan'], ['Med ERTMS Oslo S–Hamar og Støren–Trondheim', 'ertmsRef', 'ertmsPlan'], ['Uten godsstrategiens grunnalternativ', 'noGodsRef', 'noGodsPlan']].map(([l, a, b]) => `<tr><td>${l}</td><td>${nf(SW[a].mean, 2)} min</td><td>${nf(SW[b].mean, 2)} min</td><td>${nf(SW[a].J, 2)}</td><td>${nf(SW[b].J, 2)}</td><td>${sm(SW[b].dJ.mean)}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="cap">«Planen mot referansen» er forskjellen i vektet forsinkelse mot en referanse med de samme forutsetningene; negativt er bedre. Ruteplanene er optimert for hvert oppsett.</p>`)}
  ${weightSection()}
  ${loopSection()}
  <h3>Godstogene</h3>
  <p>${C(m.plan, 'freight') < C(m.ref, 'freight') ? `${FREIGHT_DELAY_PV < 0 ? 'Godstogene betaler den største prisen.' : 'Godstogene blir oftere forsinket, men ruteplanen deres blir kortere, så posten deres i regnestykket er positiv.'} Andelen i rute faller fra ${P(C(m.ref, 'freight'))} til ${P(C(m.plan, 'freight'))}, og snittforsinkelsen går fra ${nf(frD0, 1)} til ${nf(frD1, 1)} minutter. De må vike for ekspressen på enkeltsporet og vente i kryssingssporene.` : frD1 > frD0 + 0.2 ? `For godstogene er bildet blandet. Andelen i rute går fra ${P(C(m.ref, 'freight'))} til ${P(C(m.plan, 'freight'))}, men snittforsinkelsen øker fra ${nf(frD0, 1)} til ${nf(frD1, 1)} minutter. Noen får mer å vente når ekspressen passerer. Resultatet er følsomt for hvordan ruteplanen optimeres.` : `Godstogene kommer litt bedre ut i simuleringen. Andelen i rute går fra ${P(C(m.ref, 'freight'))} til ${P(C(m.plan, 'freight'))}, og snittforsinkelsen fra ${nf(frD0, 1)} til ${nf(frD1, 1)} minutter. Det kan skyldes at planen har ${TALL[5 - plan.ordDeps]} færre F6-avganger i hver retning. Resultatet er følsomt for hvordan ruteplanen optimeres, så fortegnet er usikkert.`} Ruteplanen flytter også godstogene. ${frMoved <= 10 ? Tall(frMoved) : frMoved} av ${frIds.length} godstog går minst et kvarter tidligere eller senere enn i referansen, opptil ${nf(frMax)} minutter.${sn('Flyttingen er sammenlignet med referansens konstruerte ruteplan, ikke med dagens godsruter. Ruteplanen er optimert for persontogene; godstogenes behov for å nå terminalene til faste tider er ikke med.')} Et godstog kan dermed være i rute i simuleringen og likevel komme for sent for kunden. Virkningen for godstogene må avklares med godsoperatørene og Bane NOR før planen går videre.</p>
  <h3>Trønderbanen og Oslo-området</h3>
  <p>Trondheim–Støren er den travleste enkeltsporede delen nord for Dombås. Regiontogene møter hverandre der hver halvtime, og alle gods- og fjerntog fra sør skal gjennom. Dobbeltspor sør for Trondheim gjør referansen mindre forsinket, mest ${(() => { const b = ['hmRef', 'maRef', 'memaRef'].map(k => SW[k]).sort((a, c) => a.mean - c.mean)[0]; return `${b.label.replace(/ \(.*\)/, '')} (${nf(b.mean, 2)} mot ${nf(SW.ref.mean, 2)} minutter)`; })()}. ${trTxt} Dobbeltspor Heimdal–Melhus ligger i ambisjonsnivå 2 i fjerntogstrategien, begrunnet med godstrafikken.${sn(ref('kapn'))} Sporene er tiltak for Trønderbanen, ikke for ekspressen.</p>
  ${more('Sporoppsett på Trønderbanen', `<div class="tw"><table><thead><tr><th>Spor på Trønderbanen</th><th>Snittforsinkelse, referanse</th><th>Snittforsinkelse, planen</th><th>Planen mot referansen</th><th>R70 i rute</th></tr></thead><tbody>
    ${[['Hovedoppsettet (enkeltspor som i dag)', 'ref', 'plan'], ['Dobbeltspor Melhus–Heimdal (9,7 km)', 'hmRef', 'hmPlan'], ['Dobbeltspor Heimdal–Marienborg (8,6 km)', 'maRef', 'maPlan'], ['Dobbeltspor Melhus–Marienborg (18,3 km)', 'memaRef', 'memaPlan'], ['Samtidig innkjøring Støren–Heimdal, lange spor på Lundamo, Hovin og Nypan', 'cheapRef', 'cheapPlan']].map(([l, a, b]) => `<tr><td>${l}</td><td>${nf(SW[a].mean, 2)} min</td><td>${nf(SW[b].mean, 2)} min</td><td>${sm(SW[b].dJ.mean)}</td><td class="ax">${pc(SW[a].lines.R70.punct)} → ${pc(SW[b].lines.R70.punct)}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="cap">Snittforsinkelse per reisende på hele banen. «Planen mot referansen» er forskjellen i vektet forsinkelse mot en referanse med de samme sporene; negativt er bedre. Ruteplanene er optimert for hvert sporoppsett.</p>${SW.cheapRef.mean <= SW.memaRef.mean + 0.02 ? `<p>Samtidig innkjøring Støren–Heimdal og lange spor på Lundamo, Hovin og Nypan gjør referansen ${SW.cheapRef.mean < SW.memaRef.mean - 0.02 ? 'enda mindre' : 'like lite'} forsinket, ${nf(SW.cheapRef.mean, 2)} minutter${SW.cheapPlan.dJ.mean > SW.plan.dJ.mean + 0.05 ? ', men også her øker forskjellen mellom planen og referansen' : ''}.</p>` : ''}`)}
  <p>Forstyrrelser rundt Oslo rammer RE10 og ekspressen mest. På en dårlig dag øker ekspressens snittforsinkelse fra ${nf(os.normal.plan.cats.exp.delay, 1)} til ${nf(os.bad.plan.cats.exp.delay, 1)} minutter. Det gjelder også ekspressene sørover, fordi møtene på enkeltsporet forskyves og de kjører gjennom Oslo-området til slutt.${sn('En dårlig dag: nesten alle tog fra Oslo går forsinket, i snitt 12 minutter, og det er flere feil på strekningen Oslo–Hamar. En god dag: 20 % går forsinket, i snitt 3 minutter.')}</p>
  ${more('Forsinkelse etter hvordan dagen er i Oslo', `<div class="tw"><table><thead><tr><th>Dag i Oslo</th><th>Ekspressen</th><th>RE10, referansen</th><th>RE10, planen</th><th>F6, referansen</th><th>F6, planen</th></tr></thead><tbody>
    ${[['God', os.good], ['Normal', os.normal], ['Dårlig', os.bad]].map(([l, x]) => `<tr><td>${l}</td><td>${nf(x.plan.cats.exp.delay, 1)} min</td><td>${nf(x.ref.cats.re.delay, 1)} min</td><td>${nf(x.plan.cats.re.delay, 1)} min</td><td>${nf(x.ref.cats.f6.delay, 1)} min</td><td>${nf(x.plan.cats.f6.delay, 1)} min</td></tr>`).join('')}
  </tbody></table></div>
  <p class="cap">Snittforsinkelse per tur ved ankomst, ikke per reisende.</p>`)}`;
}

function figDay() {
  // venstre: kryssingsspor og lengde; høyre: alle persontog gjennom døgnet
  // mobil: smalere sporstolper uten navn, færre timer på aksen og høyere figur
  const L0 = MOB ? 80 : 92, LW = MOB ? 36 : 92, L = L0 + LW + (MOB ? 8 : 14), Rr = MOB ? 4 : 10, Tp = MOB ? 58 : 30, H = MOB ? 550 : 470, B = 26, ta = 5 * 60 + 30, tb = 24 * 60, mMax = 1100;
  const x = t => L + (t - ta) / (tb - ta) * (W - L - Rr), y = k => Tp + k / ROUTE.totalKm * (H - Tp - B), xm = m => L0 + m / mMax * LW;
  let g = `<rect x="${L}" y="${y(SINGLE[0])}" width="${W - L - Rr}" height="${y(SINGLE[1]) - y(SINGLE[0])}" fill="#f4f4f2"/>`;
  for (let h = 6; h <= 24; h += MOB ? 3 : 2) g += `<line x1="${x(h * 60)}" x2="${x(h * 60)}" y1="${Tp}" y2="${H - B}" class="grid"/>` + txt(x(h * 60), H - 8, String(h).padStart(2, '0'), { a: h === 24 && MOB ? 'end' : 'middle', c: 'ax' });
  ['Oslo S', 'Hamar', 'Lillehammer', 'Otta', 'Dombås', 'Oppdal', 'Støren', 'Trondheim S'].forEach(n => { g += txt(L0 - 8, y(STK[n]) + 4, n, { a: 'end' }); });
  // kryssingsspor: tynne linjer gjennom ruten og stolper for lengden
  g += `<line x1="${xm(650)}" x2="${xm(650)}" y1="${y(SINGLE[0]) - 6}" y2="${y(SINGLE[1]) + 6}" stroke="${C.ink2}" stroke-dasharray="2 2"/>` + txt(xm(650), y(SINGLE[0]) - 10, '650 m', { a: 'middle', c: 'ax' });
  const plabs = [];
  LOOPS.forEach(l => {
    const yy = y(l.km), inPlan = GODS.includes(l.name);
    const e14 = E14.includes(l.name);
    g += `<line x1="${L}" x2="${W - Rr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="#d9d9d4" stroke-width="0.6" stroke-dasharray="1 2"/>`;
    const tip = `${l.name}: ${e14 ? 'forlenges for 650 m lange godstog i godspakken Oslo–Trondheim, prioritert i Nasjonal transportplan' : (l.length === 650 ? 'over 650' : l.length) + ' m'}${inPlan ? ', forlenges for 650 m lange godstog i godsstrategiens grunnalternativ' : ''}`;
    if (inPlan) g += bar(xm(0), yy - 2.5, xm(925) - xm(0), 5, C.purple, tip);
    g += bar(xm(0), yy - 2, xm(l.length) - xm(0), 4, inPlan ? C.blue40 : e14 ? C.blue40 : l.length < 650 ? C.yellow : C.blue60, tip);
    if (inPlan) plabs.push([yy + 3.5, l.name]);
  });
  NEW_LOOPS.forEach(l => { const yy = y(l.km);
    g += `<line x1="${L}" x2="${W - Rr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="#d9d9d4" stroke-width="0.6" stroke-dasharray="1 2"/>` + bar(xm(0), yy - 2.5, xm(925) - xm(0), 5, C.purple, `Nytt spor ${l.name} i godsstrategiens grunnalternativ, lagt midt mellom stasjonene`); plabs.push([yy + 3.5, 'nytt']); });
  // navnene på sporene som forlenges: skyv ned de som ellers ville overlappe
  if (!MOB) plabs.sort((a, b) => a[0] - b[0]).reduce((prev, p) => { const yy = Math.max(p[0], prev + 14); g += txt(xm(925) + 4, yy.toFixed(1), p[1], { c: 'ax', fill: C.purple }); return yy; }, -1e9);
  const line = (p, c, w) => `<polyline points="${p.filter(q => q[0] >= ta && q[0] <= tb).map(q => x(q[0]).toFixed(1) + ',' + y(q[1]).toFixed(1)).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`;
  TRAINS.filter(t => t.kind === 'ord').forEach(t => { g += line(t.p, '#b5b5b0', 1.5); });
  TRAINS.filter(t => t.kind === 'exp').forEach(t => { g += line(t.p, t.dir === 'N' ? C.purple : C.blue, 2.4); });
  MEETS.forEach(m => {
    const c = m.both ? C.red : '#fff';
    g += m.type === 'forbi'
      ? `<rect x="${x(m.t) - 4}" y="${y(m.km) - 4}" width="8" height="8" fill="#fff" stroke="${C.ink}" stroke-width="1.5" transform="rotate(45 ${x(m.t)} ${y(m.km)})"><title>${m.a.kind === 'exp' ? 'Ekspressen' : 'Ordinært tog'} kjører forbi ved ${nearestSt(m.km).name}, ${clock(m.t)}</title></rect>`
      : `<circle cx="${x(m.t)}" cy="${y(m.km)}" r="4.5" fill="${c}" stroke="${C.ink}" stroke-width="1.5"><title>${m.both ? 'To ekspresstog' : 'Ekspress og ordinært tog'} møtes ved ${loopNear(m.km).name} (kryssingsspor ${nf(Math.abs(loopNear(m.km).km - m.km), 1)} km unna), ${clock(m.t)}</title></circle>`;
  });
  // forklaring: linjer øverst, merker og spor nederst, lagt ut etter tekstlengde
  const leg = (items, x0, y, maxX) => { let x = x0, out = ''; items.forEach(([ic, t]) => { const w = 22 + t.length * 7.8 + 18; if (x + w > maxX) { x = x0; y += 18; } out += ic(x, y) + txt(x + 22, y + 4, t); x += w; }); return out; };
  const lineIc = (c, w) => (x, y) => `<line x1="${x}" x2="${x + 16}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="${w}"/>`;
  const dotIc = c => (x, y) => `<circle cx="${x + 8}" cy="${y}" r="4.5" fill="${c}" stroke="${C.ink}" stroke-width="1.5"/>`;
  const diaIc = (x, y) => `<rect x="${x + 4}" y="${y - 4}" width="8" height="8" fill="#fff" stroke="${C.ink}" stroke-width="1.5" transform="rotate(45 ${x + 8} ${y})"/>`;
  const barIc = c => (x, y) => `<rect x="${x}" y="${y - 3}" width="16" height="5" fill="${c}"/>`;
  g += leg([[lineIc(C.purple, 2.4), 'Ekspress nord'], [lineIc(C.blue, 2.4), 'Ekspress sør'], [lineIc('#b5b5b0', 1.5), 'Ordinære tog']], MOB ? 0 : L, 12, W);
  // spor og merker i én forklaring som brytes etter bredden, så linjene ikke legger seg oppå hverandre
  g += leg([[barIc(C.blue60), 'Kryssingsspor, 650 m eller mer'], [barIc(C.yellow), 'Kortere enn 650 m'], [barIc(C.purple), 'Forlenges eller bygges i godsstrategien'], [dotIc('#fff'), 'Møte'], [dotIc(C.red), 'To ekspresser'], [diaIc, 'Forbikjøring']], MOB ? 0 : L0 + 4, H + 8, W);
  g += hoverLayer(L, Tp, W - L - Rr, H - B - Tp, ta, tb);
  return svg(H + (MOB ? 76 : 52), g, 'Alle persontog og kryssingsspor gjennom døgnet');
}


// ------------------------------------------------------------------ animasjon: hva krengingen gjør
// Tverrsnitt av et vanlig tog og et krengetog i samme kurve (radius 500 m, 129 km/t), sett bakfra.
// Sporet har 150 mm overhøyde (5,7°). Vanlig tog lener seg 1,5° utover på fjæringen; krengetoget vipper 5,5° innover.
// Passasjeren kjenner 1,8 og 0,6 m/s² sideveis.
function figTiltAnim(m) {
  // m: mobilvariant. Tegningen skaleres ned, mens teksten står utenfor skaleringen og blir større enn på skjerm
  const Wd = m ? 400 : 680, Hd = m ? 300 : 370, dur = 10, S = m ? 0.62 : 1;
  const kt = '0;0.18;0.38;0.72;0.92;1', ks = '0 0 1 1;.45 0 .25 1;0 0 1 1;.45 0 .25 1;0 0 1 1';
  const rot = (vals, cx, cy) => `<animateTransform attributeName="transform" type="rotate" dur="${dur}s" repeatCount="indefinite" calcMode="spline" keyTimes="${kt}" keySplines="${ks}" values="${vals.map(v => `${v} ${cx} ${cy}`).join(';')}"/>`;
  const fade = `<animate attributeName="opacity" dur="${dur}s" repeatCount="indefinite" calcMode="spline" keyTimes="${kt}" keySplines="${ks}" values="0;0;1;1;0;0"/>`;
  const grow = (len) => `<animate attributeName="x2" dur="${dur}s" repeatCount="indefinite" calcMode="spline" keyTimes="${kt}" keySplines="${ks}" values="0;0;${len};${len};0;0"/>`;
  function panel(cx, kind) {
    const tilt = kind === 'tilt', gy = 262, gauge = 84;
    // vognkasse: smalner mot taket, som type 73
    const body = `M${-88},-14 L${-84},-150 Q${-80},-178 ${-52},-182 L52,-182 Q80,-178 84,-150 L88,-14 Q88,0 74,0 L-74,0 Q-88,0 -88,-14Z`;
    const bodyRoll = tilt ? [0, 0, -5.5, -5.5, 0, 0] : [0, 0, 1.5, 1.5, 0, 0];
    const arrow = tilt ? 20 : 50;
    let g = `<g transform="translate(${cx},0)">` + (m ? `<g transform="translate(0,34) scale(${S})">` : '');
    g += `<path d="M-150,${gy + 4} L150,${gy + 4} L118,${gy + 34} L-118,${gy + 34}Z" fill="#e9e6df"/>`;   // ballast
    g += `<text x="-112" y="${gy + 26}" style="font:${m ? 18 : 11}px var(--sans);fill:${C.muted}">innerside</text><text x="112" y="${gy + 26}" text-anchor="end" style="font:${m ? 18 : 11}px var(--sans);fill:${C.muted}">ytterside</text>`;
    g += `<g>${rot([0, 0, -5.7, -5.7, 0, 0], 0, gy)}`;                                                 // sporet heves på yttersiden
    g += `<rect x="-120" y="${gy - 2}" width="240" height="8" rx="2" fill="#b9b4aa"/>`;                 // sville
    g += `<rect x="${-gauge / 2 - 5}" y="${gy - 9}" width="10" height="8" fill="#6c6c6c"/><rect x="${gauge / 2 - 5}" y="${gy - 9}" width="10" height="8" fill="#6c6c6c"/>`;
    g += `<rect x="-70" y="${gy - 40}" width="140" height="20" rx="4" fill="#4a4f57"/>`;                   // boggi
    g += `<circle cx="${-gauge / 2}" cy="${gy - 18}" r="10" fill="#33363b"/><circle cx="${gauge / 2}" cy="${gy - 18}" r="10" fill="#33363b"/>`;
    g += `<g>${rot(bodyRoll, 0, gy - 120)}<g transform="translate(0,${gy - 42})">`;                       // vognkassen
    // snitt gjennom vognen: vegg, vinduer, gulv, seter og en passasjer
    g += `<path d="${body}" fill="#f6f7f9" stroke="#3f444b" stroke-width="5" stroke-linejoin="round"/>`;
    g += `<rect x="-86" y="-132" width="5" height="40" rx="2" fill="${C.blue60}"/><rect x="81" y="-132" width="5" height="40" rx="2" fill="${C.blue60}"/>`;   // vinduer i veggen
    g += `<rect x="-84" y="-34" width="168" height="6" fill="#c7cbd1"/>`;                                   // gulv
    // seter sett bakfra: høye seterygger, med passasjerens hode og skuldre over den venstre
    g += `<circle cx="-50" cy="-120" r="12" fill="${C.ink2}"/><path d="M-72,-92 Q-72,-106 -58,-106 L-42,-106 Q-28,-106 -28,-92Z" fill="${C.ink2}"/>`;
    const seat = x => `<rect x="${x - 27}" y="-100" width="54" height="66" rx="9" fill="#cfd4db"/><rect x="${x - 21}" y="-94" width="42" height="8" rx="4" fill="#dde1e6"/>`;
    g += seat(-50) + seat(50);
    // pil: sidekraften passasjeren kjenner
    g += `<g transform="translate(-28,-100)"><line x1="0" y1="0" x2="0" y2="0" stroke="${C.red}" stroke-width="4" stroke-linecap="butt" opacity="0">${grow(arrow)}${fade}</line>` +
      `<path d="M0,-7 L10,0 L0,7Z" fill="${C.red}"><animateTransform attributeName="transform" type="translate" dur="${dur}s" repeatCount="indefinite" calcMode="spline" keyTimes="${kt}" keySplines="${ks}" values="-10 0;-10 0;${arrow - 4} 0;${arrow - 4} 0;-10 0;-10 0"/>${fade}</path></g>`;
    g += `</g></g></g>` + (m ? '</g>' : '');
    g += `<text x="0" y="22" text-anchor="middle" style="font:600 ${m ? 17 : 16}px var(--serif);fill:${C.ink}">${tilt ? 'Krengetog' : 'Vanlig tog'}</text>`;
    if (m) {
      // mobil: teksten under tegningen brytes over flere linjer så den holder seg innenfor sitt panel
      const ty = 34 + (gy + 34) * S + 18, l1 = tilt ? ['Kjenner 0,6 m/s².', 'Godt innenfor'] : ['Kjenner 1,8 m/s².', 'For mye'], l2 = tilt ? ['Vognkassen vipper', '5,5° innover'] : ['Må ned til 103 km/t', 'i denne kurven'];
      g += `<g opacity="0">${fade}` + l1.map((t, i) => `<text x="0" y="${ty + i * 17}" text-anchor="middle" style="font:600 14px var(--sans);fill:${tilt ? C.blue : C.red}">${t}</text>`).join('') +
        l2.map((t, i) => `<text x="0" y="${ty + 40 + i * 16}" text-anchor="middle" style="font:13px var(--sans);fill:${C.ink2}">${t}</text>`).join('') + '</g>';
      return g + '</g>';
    }
    g += `<g opacity="0">${fade}<text x="0" y="${gy + 56}" text-anchor="middle" style="font:600 14px var(--sans);fill:${tilt ? C.blue : C.red}">${tilt ? 'Kjenner 0,6 m/s². Godt innenfor' : 'Kjenner 1,8 m/s². For mye'}</text>` +
      `<text x="0" y="${gy + 76}" text-anchor="middle" style="font:13px var(--sans);fill:${C.ink2}">${tilt ? 'Vognkassen vipper 5,5° innover' : 'Må ned til 103 km/t i denne kurven'}</text></g>`;
    return g + '</g>';
  }
  let g = m ? panel(100, 'conv') + panel(300, 'tilt') : panel(180, 'conv') + panel(500, 'tilt');
  g += `<text x="${Wd / 2}" y="22" text-anchor="middle" style="font:600 13px var(--sans);fill:${C.ink}">129 km/t</text>`;
  g += `<g opacity="0">${fade}<text x="${Wd / 2}" y="40" text-anchor="middle" style="font:12px var(--sans);fill:${C.muted}">${m ? 'i kurve, r = 500 m' : 'i kurve, radius 500 m'}</text></g>`;
  return `<svg class="tiltanim ${m ? 'mob' : 'dsk'}" viewBox="0 0 ${Wd} ${Hd}" role="img" aria-label="Animasjon: et vanlig tog og et krengetog i samme kurve. Krengetoget vipper vognkassen innover, og passasjeren kjenner mindre sidekraft.">${g}</svg>`;
}


// Banen sett ovenfra, til margen: toget kjører rett, inn i kurven og ut igjen, i takt med tverrsnittene.
// Krumningen følger tidslinjen i animasjonen: rett til 18 %, overgang til 38 %, kurve til 72 %, overgang til 92 %.
function figTiltTrack(m) {
  const dur = 10, N = 240, L = 900, k0 = 0.62 / (L * 0.34 + L * 0.2);   // samlet sving rundt 35°, mot venstre
  const kap = f => f < 0.18 ? 0 : f < 0.38 ? k0 * (f - 0.18) / 0.2 : f < 0.72 ? k0 : f < 0.92 ? k0 * (0.92 - f) / 0.2 : 0;
  let x = 0, y = 0, h = 0; const pts = [[x, y]];
  for (let i = 1; i <= N; i++) { const f = i / N; h -= kap(f) * L / N; x += Math.cos(h) * L / N; y += Math.sin(h) * L / N; pts.push([x, y]); }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), mx = Math.min(...xs), Mx = Math.max(...xs), my = Math.min(...ys), My = Math.max(...ys);
  const VW = m ? 400 : 680, VH = m ? 120 : 150, pad = 14, sc = Math.min((VW - 2 * pad) / (Mx - mx), (VH - 2 * pad) / (My - my));
  const P = pts.map(p => [pad + (p[0] - mx) * sc + (VW - 2 * pad - (Mx - mx) * sc) / 2, pad + (p[1] - my) * sc]);
  const d = from => P.slice(Math.round(from[0] * N), Math.round(from[1] * N) + 1).map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(3) + ',' + p[1].toFixed(3)).join('');   // høy presisjon, ellers rister toget i kurven
  let g = `<path d="${d([0, 1])}" fill="none" stroke="#cfd4db" stroke-width="7" stroke-linecap="round"/>`;
  g += `<path d="${d([0.18, 0.92])}" fill="none" stroke="${C.blue40}" stroke-width="7"/>`;
  g += `<path d="${d([0.38, 0.72])}" fill="none" stroke="${C.blue}" stroke-width="7"/>`;
  const pid = m ? 'ttpathm' : 'ttpath';
  g += `<path id="${pid}" d="${d([0, 1])}" fill="none" stroke="none"/>`;
  g += `<g><rect x="-13" y="-4.5" width="26" height="9" rx="4" fill="${C.purple}" stroke="#fff" stroke-width="1.5"/><animateMotion dur="${dur}s" repeatCount="indefinite" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#${pid}"/></animateMotion></g>`;
  const lab = (f, t) => { const p = P[Math.round(f * N)]; return `<text x="${p[0].toFixed(1)}" y="${(p[1] + 18).toFixed(1)}" text-anchor="middle" style="font:${m ? 13 : 11}px var(--sans);fill:${C.muted}">${t}</text>`; };
  g += lab(0.07, 'rett strekning') + lab(0.55, 'kurve') + lab(0.97, 'rett');
  return `<svg class="tiltanim ${m ? 'mob' : 'dsk'}" viewBox="0 0 ${VW} ${VH}" aria-hidden="true">${g}</svg>`;
}

// ------------------------------------------------------------------ tabeller
const tbl = (head, rows, cls = '') => `<div class="tw"><table class="${cls}"><thead><tr>${head.map((h, i) => `<th${i && /^[r]/.test(cls) ? '' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>`;

const tt1 = figTimetable();
const rutetabell = (() => {
  const st = tt1.st.filter(s => ['Oslo S', 'Hamar', 'Lillehammer', 'Dombås', 'Trondheim S'].includes(s.n));
  const north = st.map(s => [s.n].concat(tt1.DEP.map(d => clock(d + s.m))));
  const south = st.slice().reverse().map(s => [s.n].concat(tt1.DEPS.map(d => clock(d + tt1.total - s.m))));
  const t = (h, rows) => `<div class="tw"><table class="tt"><thead><tr><th>${h}</th>${tt1.DEP.map((d, i) => `<th class="r">Tog ${i + 1}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td>${r.slice(1).map(c => `<td class="r num">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return `<div class="two">${t('Nordover', north)}${t('Sørover', south)}</div>`;
})();

const invRows = INV.items.map(i => [i.label, `<span class="num">${nf(i.base, 2)}</span>`, `<span class="num">${nf(i.value, 2)}</span>`]);
invRows.push(['<b>Sum</b>', `<b class="num">${nf(INV.items.reduce((a, i) => a + i.base, 0), 2)}</b>`, `<b class="num">${nf(INV.total, 2)}</b>`]);

const benRows = [
  ['Trafikantnytte: kortere reisetid, komfort og flere avganger', B.users], ['Kortere reiser som mister ordinære avganger', B.shortTrips], ['Mindre CO₂ fra fly', B.co2],
  ['Togdrift: inntekter minus kostnader, også for de ordinære togene', B.operator], ['Vedlikehold av nett', B.infraUpkeep]
].map(([l, v]) => [l, `<span class="num">${sg(v)}</span>`]);
benRows.push(['<b>Sum per år</b>', `<b class="num">${sg(E.annual - B.waiting)}</b>`]);   // venting for andre tog kommer fra simuleringen (figuren under)

const depLabel = d => `${d.n} ${d.d === 'alle' ? 'avganger, alle doble' : d.d === 0 ? 'avganger, bare enkle sett' : `avganger, ${d.d === 1 ? 'ett dobbelt tog' : TALL[d.d] + ' doble tog'} per retning`}`;
const depRows = deps.map(d => [`${depLabel(d)}${isPlanDep(d) ? ' <span class="pill">planen</span>' : ''}${d.n === 4 ? '*' : ''}`, d.x.e.sets, k1(d.x.e.pax), pc(d.x.e.load), `<span class="num">${sg(d.x.e.npv, 2)}</span>`]);
const kRows = sensK.map(s => [nf(s.k, 2) + (s.k === K ? ' <span class="pill">planen</span>' : ''), k1(s.e.fresh), k1(s.e.fromAir), `<span class="num">${sg(npvP(s.e), 1)}</span>`, `<span class="num">${fBcr(s.e)}</span>`]);

const calRows = [
  ['Andel tog Oslo–Trondheim', pc(c0.train, 1), '19 %', srcA('fts'), 'Tilpasset'],
  ['Andel fly', pc(c0.air, 1), '57 %', srcA('fts'), 'Tilpasset'],
  ['Andel bil', pc(c0.car, 1), '23 %', srcA('fts'), 'Tilpasset'],
  ['Andel buss', pc(c0.bus, 1), '1 %', srcA('fts'), 'Tilpasset'],
  ['Arbeidsreiser blant flyreisende', '41 %', '41 %', srcA('rvufly'), 'Lagt inn'],
  ['Togreiser mellom de andre soneparene', k1(cal.ref.train - cal.endRef.train), '220\u00a0000', srcA('jdpass'), `Tilpasset. Fjerntogene hadde 737\u00a0000 reisende i 2023 ${src('jdpass')}. Modellen har rundt ${k1(cal.ref.train)} togreiser på soneparene over 200 km. I tillegg kommer 156\u00a0000 kortere reiser`]
];
const valRows = VAL.map(v => [nf(v.k, 2) + (v.k === K ? ' <span class="pill">planen</span>' : ''), nf(v.el, 2), sg(v.comf * 100) + ' %', sg(v.amb2 * 100) + ' %', pc(v.s4), pc(v.s2)]);

const pairRows = nt.pairs.map(p => {
  const Z = N.ZONES, cell = (a, b) => k1(a) + (Math.abs(b - a) > 500 ? ` → ${k1(b)}` : '');
  return [`${Z[p.pair.a].name}\u00a0– ${Z[p.pair.b].name}`, p.pair.km, cell(p.ref.train, p.scen.train), cell(p.ref.car, p.scen.car), p.pair.end ? cell(p.ref.air, p.scen.air) : '–', k1(p.exp)];
});

// Forutsetninger: verdi, grunnlag, status
const ASS = [
  ['Reisetid', `${tt(T.total)} (simulert rundt ${tt(SR.main.plan.expTime)})`, `Egen modell for kjøretid per etappe, kalibrert mot 5 t 46 min i 2000 (Wikipedia) og skiltet hastighet ${src('osm')}. Raskeste tog brukte 5 t 47 min i 2000 ${src('nrk2000')}. Intervallet er ${hm(T.low)}–${hm(T.high)}. Ruten går opp i trafikksimuleringen med alle tog, og må verifiseres i Bane NORs ruteplanlegging.`, 'M'],
  ['Seter per togsett', `${M.MARKET.seatsPerSet}, også med kontorvogn`, `Type 73 har ${M.MARKET.seatsPerSet} seter ${src('nt73a')}.${ND2 ? ` ${ND2 === 1 ? 'Den travleste avgangen' : `De ${TALL[ND2]} travleste avgangene`} i hver retning går med to sett koblet sammen, ${SEATS2} seter. Det ekstra settet kjører én tur hver vei, så flåten er ${SETS} sett.` : ''} Kontorvogna får like mange plasser som komfortvogna. Ett sete færre per sett koster rundt ${nf(SEAT_VALUE * 1000)} mill. kr i nåverdi, fordi ekspressen er full.`, 'K/A'],
  ['Universell utforming', 'Dårligere i ekspressen enn i nye tog', 'Type 73 er bygget før dagens felles europeiske krav til tilgjengelighet. De ordinære F6-avgangene får nye fjerntog, så strekningen alltid har tog med god tilgjengelighet. Kostnaden er ikke regnet inn.', 'A'],
  ['Togsett av type 73', `${SETS} (${SETS - 2} i drift, 2 i reserve), levetidsforlenget til ${NEW_YEAR}`, `22 sett bygget (Norske tog, ${lenke(SK.nt73a[4], '73A')} og ${lenke(SK.nt73b[4], '73B')}), 20 i drift i 2022 ${src('ntar22')}. Staten planlegger å fase ut type 73 mot midten av 2030-tallet, ved teknisk levetid, og å flytte krengetog til Sørlandsbanen ${src('prop1s')}. Planen forutsetter at ${SETS} sett kan levetidsforlenges. Tilstand og restlevetid er ikke vurdert.`, 'A'],
  ['Oppgradering per togsett', `${nf(PER_SET)} mill. kr per sett før påslag`, `I tillegg 0,3 mrd. kr samlet til utvikling, godkjenning og prøvekjøring, som koster omtrent det samme for ${TALL[SETS]} sett som for mange. ETCS om bord (ERTMS), elektronikk, vinter og levetidsforlengelse 80 mill. kr, full fornyelse av krengesystemet ${nf(TILT_OVH)} mill. kr og kontorvogn 18 mill. kr. Med påslag blir det rundt ${nf(FLEET_SET)} mill. kr per sett. SJ oppgraderer 36 X2000 for 3,5 mrd. svenske kroner ${src('sj')}, rundt 97 mill. per sett i 2014, eller rundt 140 mill. norske kroner i dag, med nye drivsystemer. Med bare ${TALL[SETS]} sett fordeles utviklingen på få tog, og planen ligger høyere per sett. Norske tog har foreslått å revurdere ERTMS-ombyggingen av type 73 ${src('ertms')}. Planen kjører togene videre, så ETCS om bord må være med.`, 'K/A'],
  ['Dobbeltspor for flyvende kryssinger', `${nf(M.ISLAND_COST * 1000)} mill. kr per km før påslag`, `Gjelder bare fire avganger. Bane NORs byggeklosser gir 70–120 mill. kr per km for grunnarbeid, spor, signal og strøm i lett terreng (2022-kroner) ${src('bygg')}. Bruer, veikryssinger og sporveksler kommer i tillegg.`, 'K/A'],
  ['Nye fjerntog', `${nf(M.NEW_SET * 1000)} mill. kr per sett`, `Jernbanedirektoratet regner 163 mill. kr per sett på 110 m i fjerntogstrategien ${src('fts')}; et fjerntog på 220 m er to slike. Brukes for togene staten slipper å kjøpe, og for Sørlandsbanen. Rammen for de 17 bestilte togene er 8 mrd. kr ${src('nt')}, men det er et tak, ikke en pris.`, 'K'],
  ['F6 i referansen', `${tt(E.Tref)}`, `Jernbanedirektoratets referanse for Oslo–Trondheim i fjerntogstrategien ${src('fts')}. Den simulerte referansen har ${tt(TREF_SIM)} i snitt for F6-dagavgangene, fordi de venter på kryssinger. Med den tiden blir netto nåverdi ${sg(npvP(run(s => { s.refTime = 0; }).e), 1)} mrd. kr.`, 'K'],
  ['Analyseperiode', `${E.horizon} år, ${START}–${START + E.horizon}`, `Så lenge de oppgraderte krengetogene varer. Lenger fram kan dobbeltspor, nye tog og elfly endre markedet så mye at vi ikke kan si noe fornuftig. Det som varer lenger, får restverdi ${src('r109')}. Investeringen betales i snitt ${nf(plan.invLead)} år før oppstart. Med 75 år blir netto nåverdi ${sg(npvP(run(s => { s.horizon = 75; }).e), 1)} mrd. kr.`, 'A'],
  ['Togparken', `${E.fleetSaved} nye fjerntog spart`, `Uten ekspressen kjører alle fem F6-dagavgangene med nye fjerntog. Med ${plan.ordDeps} avganger trengs ${E.fleetSaved} sett færre. 17 sett er bestilt, med opsjon på flere ${src('sd26')}, og fjerntogstrategien sier at også krengetogene må erstattes ${src('fts')}. Hvert sett Dovrebanen ikke trenger, er derfor et sett mindre å kjøpe: ${sg(E.fleetSavedPV, 1)} mrd. kr i nåverdi etter restverdi. Driftsinnsparingen per avgang dekker ikke togkapitalen. Sørlandsbanen mister krengetogene fra Dovrebanen og må få ${SETS} nye sett rundt ${nf(plan.sorlandYears === undefined ? 2 : plan.sorlandYears)} år tidligere: ${nf(E.sorlandPV, 1)} mrd. kr.`, 'K/A'],
  ['Kryssingsspor', 'godsstrategiens grunnalternativ', `Forlengede spor på ${GODS.join(', ').replace(/, ([^,]*)$/, ' og $1')}, og et nytt spor mellom ${GODS_NEW.map(n => n.replace('–', ' og ')).join(', ')} ${src('gods')}. Kilden sier bare «mellom», så det nye sporet er lagt midt mellom stasjonene. Sporene er bygget i både referansen og planen og er ikke med i investeringen. De er ikke vedtatt; bare godspakken er prioritert i Nasjonal transportplan ${src('kapn')}. Godspakken (${andList(E14)}) er også bygget. Med disse sporene går ruten opp i vår simulering. Kapittelet om punktlighet viser forsinkelsene uten dem.`, 'K/A'],
  ['Påslag for usikkerhet', '40 %', `Som i Jernbanedirektoratets fjerntogstrategi ${src('ftn')}.`, 'K'],
  ['Ekstra vedlikehold av krengetogene', `${nf(TILT_MAINT)} mill. kr/år per sett`, `Tettere vedlikehold av krengesystem og hjul, reservedeler og smøring av skinnene i kurvene, i tillegg til vanlig vedlikehold. Satt romslig etter erfaringene fra Sørlandsbanen ${src('mantena')}. Sammen med fornyelsen av krengesystemet trekker det netto nåverdi ned med ${nf(tiltCost, 1)} mrd. kr.`, 'A'],
  ['Driftskostnad', `${nf(E.opex)} mill. kr/år`, `Bygget opp post for post, inkludert ekstra vedlikehold av krengetogene, spenn ${nf(run(s => { s.opex = 'low'; }).e.opex)}–${nf(run(s => { s.opex = 'high'; }).e.opex)} mill. kr. Det tilsvarer rundt ${nf(krExp)} kr per togkm. Over spennet går netto nåverdi fra ${sg(SENS[1].lo, 1)} til ${sg(SENS[1].hi, 1)} mrd. kr. Satsene Jernbanedirektoratet bruker, ligger i SAGA og er ikke offentlige ${src('veil')}.`, 'A'],
  ['Pris Oslo–Trondheim', '800 kr', `Kortere reiser er billigere, så snittet per reise blir rundt ${nf(Math.round(E.revenue * 1e6 / E.pax / 10) * 10)} kr. Forutsetter at kontorkonseptet gir mange tjenestereisende. Ordinær enkeltbillett er rundt 980 kr.`, 'A'],
  ['Markedet Oslo–Trondheim', '1,8 mill. reiser/år', `Tog 19 %, fly 57 %, bil 23 %, buss 1 %, 69 % fritidsreiser ${src('fts')}.`, 'K'],
  ['Valg av transportmiddel', 'NTM6-koeffisienter', `Lange reiser over 200 km, egne koeffisienter for arbeid og tjeneste, fritid, besøk og andre private reiser ${src('ntm6')}.`, 'K'],
  ['Følsomhet i etterspørselen', `NTM6 × ${nf(K, 2)}`, `Mellom NTM6 som estimert (1,0) og det som gir bedre samsvar med ADA og europeiske strekninger (1,5) ${src('ftn', 'nelldal')}. Norske korttidsmålinger tilsvarer rundt 0,3 ${src('oe')}.`, 'K/A'],
  ['Komfort om bord', `En time om bord veier ${nf(plan.comfort)} % mindre, hele ekspressen`, `Hele toget gjøres arbeidsvennlig: nett hele veien, rolig miljø og seter med strøm og bord. Nivået er det samme som i Jernbanedirektoratets komfortscenario ${src('ftn')}, men virkningen er et eget anslag. Uten gevinsten blir netto nåverdi ${sg(npvP(E_NO_COMFORT), 1)} mrd. kr. Med gevinst bare for kontorplassene blir den ${sg(npvP(E_OFFICE_COMFORT), 1)} mrd. kr.`, 'K/A'],
  ['Arbeid om bord', 'ingen ekstra gevinst', `TØIs tidsverdi for tjenestereiser tar allerede hensyn til muligheten til å arbeide om bord ${src('vot')}.`, 'K'],
  ['Reisepolicy', '25 000 reiser/år fra fly', `Staten hadde rundt 310 000 innenlands flyreiser i 2017 ${src('kat')}. Forutsetter at store arbeidsgivere gjør det samme.`, 'A'],
  ['Nye reiser totalt', 'logsum, θ = 0,27', 'Satt slik at en tredel av nye togreiser i komfortscenariet er nye reiser, som i ADA.', 'K/A'],
  ['Andre soner og priser', 'se metode', `Folketall er avrundet ${src('ssb')}, og avstand til stasjon og flyplass er målt på kart. Billettprisen for kortere reiser faller med avstanden opphøyd i 0,7, så prisen per km er høyere på korte reiser. Flyavganger og flypriser holdes fast.`, 'K/A'],
  ['Ordinære avganger', `${plan.ordDeps} per retning (5 i dag), ${nf(M.MARKET.ordPairCost)} mill. kr/år per daglig avgangspar`, `Fra Oslo S ${ORD_KEEP.N.join(' og ')}, fra Trondheim S ${ORD_KEEP.S.join(' og ')}. Nattogene går som før. Færre avganger sparer ${nf(ORD_SAVED)} mill. kr i året. ${nf(M.MARKET.ordPairCost)} mill. kr per avgangspar er rundt ${nf(krOrd)} kr per togkm, under ekspressens egen sats. Kortere reiser under 200 km: 156\u00a0000 per år, den delen av fjerntogenes 737\u00a0000 reisende ${src('ar')} som ikke er med i soneparene. Halvparten har regiontog som alternativ, fordi Oslo–Hamar og Oslo–Lillehammer har regiontog minst hver time.`, 'A'],
  ['Seter i de ordinære togene', `${nf(ORD_SEATS)} per avgang`, `Nye fjerntog fra Norske tog, Stadler FLIRT Nordic Express med åtte vogner, 220 m. Versjonen med sovekupeer har ${nf(ORD_SEATS)} sitteplasser om dagen, ren dagversjon ${nf(ORD_SEATS_DAY)} ${src('flirt', 'nt')}. Dovrebanen har nattog, så togene antas å være i den kombinerte versjonen, ett sett per avgang. Med planen er de i snitt ${pc(E.ordLoadShare)} fulle på travleste strekning. Taket er ${pc(M.MARKET.maxLoad)} belegg, som for ekspressen.`, 'K/A'],
  ['Full ekspress', `tak ${pc(M.MARKET.maxLoad)} belegg, ${RATION_PRICE ? 'plassene fordeles med pris' : 'plassene fordeles tilfeldig'}`, RATION_PRICE ? `Når etterspørselen er større enn ${pc(M.MARKET.maxLoad)} av setene på travleste strekning, fordeles plassene med pris, slik Vy og SJ priser etter etterspørsel. Prisen stiger til toget er fylt, og de som har mest igjen for reisen, får plass. Modellen regner fortsatt ${nf(plan.fare)} kr i inntekt per reise mellom endebyene. Settes prisen høyere, er forskjellen en overføring fra de reisende til operatøren. De som ikke får plass, får ingen gevinst av ekspressens pris og komfort. De reiser med ordinært tog, fly eller bil, eller blir hjemme, etter etterspørselsmodellen. Med tilfeldig fordeling i stedet blir netto nåverdi ${sg(npvP(E_RATION_ALT), 1)} mrd. kr.` : `De som ikke får plass, trekkes tilfeldig blant ekspressens reisende. De får ingen gevinst av ekspressens pris og komfort, og reiser med ordinært tog, fly eller bil, eller blir hjemme, etter etterspørselsmodellen. Med plassene fordelt med pris blir netto nåverdi ${sg(npvP(E_RATION_ALT), 1)} mrd. kr.`, 'A'],
  ['Forkjørsrett', 'ett unntak: RE10', `Ekspressen går foran alle andre tog, også når den er forsinket. Unntaket er regiontoget RE10, som ikke holdes igjen for en forsinket ekspress. Regelen er brukt i trafikksimuleringen og må inn i Bane NORs regler for togledelsen.`, 'A'],
  ['Rutetillegg', `${nf(plan.slack)} % (4,5 % i dag)`, `Luft for variasjon i kjøringen. Bane NORs ruteplankontor bruker minst 4 % grunntillegg (s. 176) ${src('std')}; fjerntogstrategien bruker 8 % ${src('kapn')}. Dagens 4,5 % er kalibrert mot dagens rute. Trafikksimuleringen bruker 3 %, og der holder ekspressen ${pc(SR.main.plan.cats.exp.punct)} i rute. Med 8 % blir ruten ${tt(run(s => { s.slack = 8; }).t)} og netto nåverdi ${sg(npvP(run(s => { s.slack = 8; }).e), 1)} mrd. kr. Med 4,5 % blir ruten ${nf(run(s => { s.slack = 4.5; }).t - T.total)} minutter lengre og netto nåverdi uten punktlighet ${sg(run(s => { s.slack = 4.5; }).e.npv, 1)} mrd. kr, mot ${sg(E.npv, 1)} mrd. kr.`, 'M'],
  ['Rutetid for ekspressen', tt(T.total), plan.meetAllow ? `${nf(plan.slack)} % tillegg og ${nf(plan.meetAllow, 1)} minutter til møter med andre tog. Uten møtetiden ville ruten vært ${tt(run(s => { s.meetAllow = 0; }).t)} og netto nåverdi uten punktlighet ${sg(run(s => { s.meetAllow = 0; }).e.npv, 1)} mrd. kr, mot ${sg(E.npv, 1)} mrd. kr. Kapittelet om punktlighet viser regnestykket med forsinkelsene.` : `${nf(plan.slack)} % tillegg og ingen ekstra tid til møter med andre tog. Med 6,4 minutter til møter ville ruten vært ${tt(run(s => { s.meetAllow = 6.4; }).t)} og netto nåverdi uten punktlighet ${sg(run(s => { s.meetAllow = 6.4; }).e.npv, 1)} mrd. kr, mot ${sg(E.npv, 1)} mrd. kr${SW.meet64 && Math.abs(SW.meet64.J - SW.plan.J) <= 0.05 ? ', med omtrent samme forsinkelse i trafikksimuleringen' : ''}. Kapittelet om punktlighet viser regnestykket med forsinkelsene.`, 'M'],
  ['Ordinære F6 med planen', `${sg(plan.ordPenalty, 1)} min`, `De ${TALL[plan.ordDeps]} F6-avgangene i hver retning får i snitt ${F6_TXT} i trafikksimuleringen, planen mot referansen. Nattogene er ikke med. Lengre ruteplan gir færre reisende og mindre nytte for reiser med de ordinære togene. Kortere ruteplan gir en gevinst.`, 'M'],
  ['Forsinkelser i simuleringen', 'kalibrert', `Tilfeldige forsinkelser ved start, på stasjonene og underveis, eksponentielt fordelt. Tilpasset slik at dagens ruteplan gir Bane NORs punktlighet for F6 og R70 ${src('punkt')}.`, 'M'],
  ['ERTMS', 'ikke med i hovedtallene', `ERTMS kommer på Oslo S–Hamar og Støren–Trondheim i ekspressens levetid, men tidspunktet er usikkert. Hovedtallene er derfor uten ERTMS. Følsomheten bruker egne anslag: 20 % færre feil underveis, 10 % færre forstyrrelser ved start i Oslo, 2 minutter minste togfølge på dobbeltspor og samtidig innkjøring på alle kryssingsspor på de to strekningene. Bane NOR beskriver hva tett signalering og samtidig innkjøring gir ${src('bnkap')}.`, 'A'],
  ['Godstog i simuleringen', '7 togpar i døgnet, 600 m', `6–7 togpar ved Heimdal ${src('hegg')}; 75 % sendes fra Alnabru kl. 17–22 ${src('gods')}. Fem av sju avganger i hver retning går mellom kl. 16.30 og 22, med 70 minutter mellom, og to går om natten og midt på dagen. Godstogene kjører Hovedbanen til Eidsvoll. Sporene er dimensjonert for 650 m, så 600 m gir litt margin.`, 'K/A'],
  ['Spor i simuleringen', 'godsstrategien', `Kryssingssporene Hamar–Heimdal og lengdene er fra godsstrategien ${src('gods')}. I tillegg er det lagt inn det rutene trenger: kryssingsspor på Selsbakk og Marienborg, vendespor på Melhus, Ler og Lundamo for regiontogene, og tre spor på Lillehammer, Dombås, Støren og Heimdal. Disse er ikke kontrollert mot Bane NORs sporplaner. Signalblokker mellom kryssingssporene er ikke med.`, 'K/A'],
  ['Venting for andre tog', `${nf(-B.waiting)} mill. kr/år`, `8,5 møter og forbikjøringer per avgang: ${nf(perRun, 1)} med de ordinære dagtogene i ruteplanen, resten et overslag for godstog, regiontog og nattog. Seks minutter per møte, midt i de 4–7 minuttene møtene tar i trafikksimuleringen. 17 000 kr per togtime er et snitt for gods- og persontog, det samme som et persontog med rundt 60 reisende og 300 kr/t. Det finnes ingen offentlig sats. Om lag halvparten av møtene er med persontog. Passasjerdelen av satsen er derfor rundt ${nf(M.trainHourPax())} kr per togtime, eller ${nf(E.waitPax)} mill. kr i året. Resten er kostnaden for operatører og vareeiere. Satsen brukes bare i modellens egen netto nåverdi uten punktlighet. Hovedtallet bruker i stedet forsinkelsen og ruteplanen for andre tog fra simuleringen.`, 'A'],
  ['CO₂ per reise fra fly', '0,043 tonn', `${srcA('co2')}.`, 'K'],
  ['Karbonpris luftfart 2030', '2 400 kr/tonn', `Finansdepartementets karbonprisbane for luftfart, 2025-kroner ${src('karbon')}.`, 'K'],
  ['Diskontering', '4 %', `20 % skattekostnad, som Jernbanedirektoratet ${src('veil')}. Over 40 år er renten 3 %, som bare brukes i følsomheten med 75 år.`, 'K'],
  ['Verdsetting av forsinkelse', `${fmtF(PW)} ganger vanlig reisetid`, `Forsinkelse for de reisende verdsettes til ${fmtF(PW)} ganger tidsverdien på ${nf(M.MARKET.vot)} kr per time. Jernbanedirektoratets veileder bruker 2,5 i regneeksempelet (tabell 6-2), med fiktive tall. De gjeldende vektene står i SAGA og bygger på TØI-rapport 1762/2020 ${src('veil', 'vot')}. Vekt ${fmtF(PW)} er litt strengere. Godstogenes forsinkelse verdsettes til 17 000 kr per togtime. Med vekt 2,5 blir netto nåverdi ${sg(npvP(E, 2.5), 1)} mrd. kr, med 5 blir den ${sg(npvP(E, 5), 1)} mrd. kr.`, 'K/A'],
  ['Vekst', `${nf(M.GROWTH.value * 100)} % i året i nytten`, `Verdien per reise, som tidsverdien, vokser med ${nf(M.GROWTH.value * 100)} % i året. Trafikken vokser bare når det er ledige seter. Ekspressen er full, så antall reisende og billettinntekten står stille. Billettprisene følger prisindeksen.${E.capped ? ` Med ${nf(M.GROWTH.traffic * 100)} % vekst også i billettinntekten ville netto nåverdi vært rundt ${sg(npvP(run(s => { s.revGrowthFull = M.GROWTH.traffic; }).e), 1)} mrd. kr.` : ''}`, 'A']
];
const ASS_GROUPS = [
  ['Tid og spor', ['Reisetid', 'Rutetillegg', 'Rutetid for ekspressen', 'Forkjørsrett', 'Kryssingsspor', 'Dobbeltspor for flyvende kryssinger']],
  ['Tog og kostnader', ['Seter per togsett', 'Togsett av type 73', 'Universell utforming', 'Oppgradering per togsett', 'Ekstra vedlikehold av krengetogene', 'Nye fjerntog', 'Togparken', 'Analyseperiode', 'Påslag for usikkerhet', 'Driftskostnad']],
  ['Reisende og priser', ['Markedet Oslo–Trondheim', 'Valg av transportmiddel', 'Følsomhet i etterspørselen', 'Nye reiser totalt', 'Komfort om bord', 'Arbeid om bord', 'Reisepolicy', 'Pris Oslo–Trondheim', 'Andre soner og priser', 'Ordinære avganger', 'Seter i de ordinære togene', 'F6 i referansen', 'Ordinære F6 med planen', 'Full ekspress']],
  ['Punktlighet og venting', ['Forsinkelser i simuleringen', 'ERTMS', 'Godstog i simuleringen', 'Spor i simuleringen', 'Venting for andre tog', 'Verdsetting av forsinkelse']],
  ['Samfunnsøkonomi', ['CO₂ per reise fra fly', 'Karbonpris luftfart 2030', 'Diskontering', 'Vekst']]
];
{ const named = ASS_GROUPS.flatMap(g => g[1]), miss = ASS.filter(a => !named.includes(a[0])).map(a => a[0]), extra = named.filter(n => !ASS.some(a => a[0] === n));
  if (miss.length || extra.length) throw new Error('Forutsetninger uten gruppe: ' + miss.join(', ') + ' / ukjente: ' + extra.join(', ')); }
const assHtml = ASS_GROUPS.map(([g, names]) => `<h3>${g}</h3><div class="ass">` + names.map(n => ASS.find(a => a[0] === n)).map(a =>
  `<div class="ai"><div class="an"><span class="st st-${a[3].replace('/', '')}">${a[3]}</span> ${a[0]}</div><div class="ab"><div class="av">${a[1].charAt(0).toUpperCase() + a[1].slice(1)}</div><div class="ag">${a[2]}</div></div></div>`).join('') + '</div>').join('');

// ------------------------------------------------------------------ tekst
const pS = nt.end.train / (nt.end.train + nt.end.air);
const kLo = sensK.find(s => s.k === 1.0).e, kHi = sensK.find(s => s.k === 1.5).e, k03 = sensK.find(s => s.k === 0.3).e;

let html = `<title>Dovreekspressen</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Open+Sans:ital,wght@0,400;0,600;1,400&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&display=swap">
<style>
:root { color-scheme: light;
  --ink: #222222; --ink-2: #4d4d4d; --muted: #7a7a7a; --line: #e3e3e3; --bg: #ffffff; --tint: #f6f6f4;
  --blue: #2E578B; --blue-20: #D5DDE8; --red: #D3562A; --purple: #5E3867; --green: #40875B; --yellow: #E2A714;
  --sans: "Open Sans", system-ui, -apple-system, "Segoe UI", sans-serif; --serif: "Source Serif 4", Georgia, serif; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 17px/1.62 var(--sans); counter-reset: sn h2 fig; }
.hero { position: relative; max-width: 1520px; margin: 0 auto; overflow: hidden; }
.hero-scene { display: grid; aspect-ratio: 2; mask-image: linear-gradient(black 68%, rgba(0,0,0,.94) 76%, transparent 99%); }
.hero-scene > *, .hero-scene img { grid-area: 1 / 1; display: block; width: 100%; height: 100%; min-height: 0; min-width: 0; object-fit: cover; }
.hero-scene video { opacity: 0; pointer-events: none; }
.hero-scene video.ready { opacity: 1; }
@media (min-width: 1521px) {
  .hero-scene { mask-image: linear-gradient(black 68%, rgba(0,0,0,.94) 76%, transparent 99%), linear-gradient(90deg, transparent, black 10% 90%, transparent); mask-composite: intersect; }
}
@media print, (prefers-reduced-motion: reduce) { .hero-scene video { display: none; } }

.hero + .wrap { margin-top: max(-123px, -8.5vw); position: relative; padding-top: 0; }
.titleblock { position: relative; z-index: 1; padding-top: 34px; }
.subtitle { font: 400 26px/1.2 var(--serif); color: var(--ink-2); margin: -6px 0 18px; }
.simlink { display: inline-block; margin: -8px 0 0; font: 600 13px var(--sans); color: #fff; background: var(--blue); padding: 7px 14px; border-radius: 4px; text-decoration: none; box-shadow: 0 1px 4px rgba(0,0,0,.15); }
.simlink:hover { background: #24466f; }
@media (max-width: 700px) { .hero + .wrap { margin-top: -24px; } }
.wrap { max-width: 1120px; margin: 0 auto; padding: 48px max(16px, env(safe-area-inset-right, 0px)) 96px max(16px, env(safe-area-inset-left, 0px)); }
.col { max-width: 690px; }
h1 { font: 600 clamp(44px, 8vw, 76px)/1 var(--serif); letter-spacing: -.015em; margin: 8px 0 18px; text-wrap: balance; }
h2 { font: 600 28px/1.2 var(--serif); margin: 60px 0 16px; scroll-margin-top: 32px; text-wrap: balance; counter-increment: h2; }
h2::before { content: counter(h2); color: var(--blue); margin-right: 8px; font-weight: 400; }
h2.nonum::before { content: none; }
h3 { font: 600 19px/1.3 var(--sans); margin: 34px 0 8px; letter-spacing: -.005em; }
p { margin: 0 0 14px; } ul, ol { margin: 0 0 16px; padding-left: 22px; } li { margin-bottom: 6px; }
a { color: var(--blue); text-underline-offset: 2px; }
.eyebrow { font: 600 12px var(--sans); letter-spacing: .1em; text-transform: uppercase; color: var(--blue); }
.lede { font: 400 21px/1.55 var(--serif); color: var(--ink-2); }
.nav { display: flex; gap: 18px; flex-wrap: wrap; font-size: 14px; margin-bottom: 30px; }
.num { font-variant-numeric: tabular-nums; }
.facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 26px 22px; margin: 38px 0 30px; padding: 26px 0 28px; border-top: 2px solid var(--ink); border-bottom: 1px solid var(--line); }
.facts > div { min-width: 0; }
.facts .v { font: 600 40px/1 var(--serif); font-variant-numeric: tabular-nums; letter-spacing: -.01em; white-space: nowrap; }
.facts .v .u { font-size: .5em; font-weight: 600; letter-spacing: 0; }
.facts .k { font: 600 14px/1.3 var(--sans); color: var(--ink); margin-top: 10px; white-space: nowrap; }
.facts .s { font-size: 13px; color: var(--ink-2); margin-top: 3px; line-height: 1.4; text-wrap: balance; }
@media (max-width: 700px) { .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 18px; } .facts .v { font-size: 36px; } }
/* toppen på mobil: høyere bilde, større tittel og nøkkeltall, og en luftigere sammendragsboks */
@media (max-width: 600px) {
  .hero + .wrap { margin-top: -18px; }
  .titleblock { padding-top: 22px; }
  h1 { font-size: clamp(40px, 12.4vw, 50px); margin-bottom: 12px; }
  .subtitle { font-size: 23px; margin-bottom: 16px; }
  .lede { font-size: 19.5px; line-height: 1.5; }
  .facts { margin: 30px 0 26px; padding: 22px 0 24px; gap: 26px 16px; }
  .facts .v { font-size: clamp(34px, 10.8vw, 42px); }
  .facts .k { font-size: 14.5px; margin-top: 8px; }
  .facts .s { font-size: 13px; }
  .simlink { font-size: 14px; padding: 10px 16px; }
  .summary { padding: 18px 18px 18px 16px; margin: 20px 0 30px; }
  .summary ul { padding-left: 18px; }
  .summary li { margin-bottom: 9px; }
  h2 { font-size: 26px; margin-top: 52px; }
  .part { font-size: 34px; margin-top: 80px; }
}
.toc, .sidetoc { counter-reset: t; }
.toc ol, .sidetoc ol { list-style: none; margin: 0; padding: 0; }
.toc { columns: 2; column-gap: 32px; } .tg { break-inside: avoid; }
@media (max-width: 600px) {
  /* mobil: én kolonne, tett */
  .toc { columns: 1; }
  .toc ol { font-size: 14px; line-height: 1.3; }
  .toc li { margin-bottom: 2px; }
  .toc .tp, .toc li.tp { margin: 8px 0 2px; }
}
.toc .tp, .sidetoc .tp { font: 600 11px var(--sans); letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin: 10px 0 4px; }
.tg:first-child .tp { margin-top: 0; }
.toc ol { font-size: 14.5px; }
.toc li, .sidetoc li { break-inside: avoid; margin-bottom: 4px; }
.toc li.tp { break-after: avoid; }
.toc li:not(.tp), .sidetoc li:not(.tp) { counter-increment: t; }
.toc li:not(.tp), .sidetoc li:not(.tp) { display: grid; grid-template-columns: 22px 1fr; }
.toc li:not(.tp)::before, .sidetoc li:not(.tp)::before { content: counter(t); color: var(--blue); font-variant-numeric: tabular-nums; }
.toc li.tp, .sidetoc li.tp { font: 600 11px var(--sans); letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin: 10px 0 4px; break-after: avoid; }
.toc li.tp:first-child, .sidetoc li.tp:first-child { margin-top: 0; }
.toc a, .sidetoc a { color: var(--ink); text-decoration: none; } .toc a:hover, .sidetoc a:hover { color: var(--blue); }
.sidetoc { display: none; }
/* klikk i innholdslisten glir til kapitlet, men ikke for den som har bedt om mindre bevegelse */
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
.part { scroll-margin-top: 32px; }
@media (min-width: 1440px) {
  .toc { display: none; }
  .sidetoc { display: block; position: fixed; top: 96px; left: calc(50% - 345px - 310px); width: 232px; font-size: 13.5px; line-height: 1.35; opacity: 0; pointer-events: none; transition: opacity .25s; }
  .sidetoc.on { opacity: 1; pointer-events: auto; }
  .sidetoc a.cur { color: var(--blue); font-weight: 600; }
}
.part { margin: 96px 0 0; padding-top: 18px; border-top: 2px solid var(--ink); font: 600 38px/1.1 var(--serif); letter-spacing: -.01em; }
.part span { display: block; font: 600 12px var(--sans); letter-spacing: .14em; text-transform: uppercase; color: var(--blue); margin-bottom: 8px; }
.part + h2 { margin-top: 36px; }
.summary { background: var(--tint); padding: 22px 26px; margin: 22px 0 30px; border-left: 3px solid var(--blue); }
.summary h3 { margin-top: 0; }
.summary ul { margin-bottom: 0; }
.summary li { margin-bottom: 6px; }

/* Margnotater */
.snm { counter-increment: sn; }
.snm::after { content: counter(sn); font-size: 11px; vertical-align: super; line-height: 0; color: var(--blue); font-weight: 600; margin-left: 1px; }
.sn { display: block; font-size: 13px; line-height: 1.5; color: var(--ink-2); margin: 6px 0 10px; padding-left: 10px; border-left: 2px solid var(--blue-20); }
.sn::before { content: counter(sn) " "; color: var(--blue); font-weight: 600; }
@media (min-width: 1440px) { .wrap { max-width: none; } .col { margin-left: auto; margin-right: auto; } }
@media (min-width: 1080px) {
  .sn { float: right; clear: right; width: 290px; margin: 2px -340px 12px 0; padding-left: 0; border-left: 0; position: relative; }
}
.sn a { overflow-wrap: anywhere; }
.sn .cit i, .cit i { font-style: italic; }
/* Smal skjerm: notene er skjult til man trykker på nummeret (knappen lages i skriptet nederst). Bare én er åpen om gangen. */
@media screen and (max-width: 1079px) {
  button.snm { font: inherit; border: 0; background: var(--blue-20); color: var(--blue); border-radius: 9px; padding: 0 5px; margin: 0 1px 0 2px; min-width: 22px; height: 20px; line-height: 20px; vertical-align: 2px; cursor: pointer; font-size: 12px; font-weight: 600; -webkit-tap-highlight-color: transparent; }
  button.snm::after { content: counter(sn); font-size: 12px; vertical-align: baseline; margin: 0; color: inherit; }
  button.snm[aria-expanded="true"] { background: var(--blue); color: #fff; }
  button.snm:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
  .sn.fold { max-height: 0; overflow: hidden; opacity: 0; visibility: hidden; margin-top: 0; margin-bottom: 0; transition: max-height .25s ease, opacity .2s ease, margin .25s ease, visibility 0s linear .25s; }
  .sn.fold.open { opacity: 1; visibility: visible; margin: 6px 0 10px; transition: max-height .25s ease, opacity .2s ease, margin .25s ease, visibility 0s; }
}
@media screen and (max-width: 1079px) and (prefers-reduced-motion: reduce) { .sn.fold, .sn.fold.open { transition: none; } }

figure { margin: 30px 0; }
figure.photo img { width: 100%; height: auto; display: block; border-radius: 3px; }
/* avslutningsbilde: bredere enn tekstspalten, sentrert på siden når spalten er sentrert */
figure.outro { width: min(1088px, calc(100vw - 32px)); max-width: none; margin: 56px 0 24px; }
figure.outro img { width: 100%; height: auto; display: block; }
@media (min-width: 1440px) { figure.outro { width: min(1360px, calc(100vw - 32px)); margin-left: 50%; transform: translateX(-50%); } }
figure svg { width: 100%; height: auto; display: block; overflow: visible; }
figure svg text { font: 12.5px var(--sans); fill: var(--ink); }
figure svg text.ax { fill: var(--muted); font-size: 11.5px; }
figure svg .grid { stroke: var(--line); stroke-width: 1; }
/* større tekst i figurene på mobil; står etter grunnreglene så den faktisk gjelder */
@media (max-width: 600px) { figure svg text { font-size: 14px; } figure svg text.ax { font-size: 13px; } }
/* egne mobilfigurer: tegnet i omtrent skjermbredden, så tekststørrelsen her er den man ser */
svg.mob { display: none !important; }
@media (max-width: 600px) {
  svg.dsk { display: none !important; }
  svg.mob { display: block !important; }
  figure svg.mob text { font-size: 13px; } figure svg.mob text.ax { font-size: 12px; }
}
figure .tlab { font: 12.5px/1.25 var(--sans); color: var(--ink); height: 30px; display: flex; align-items: center; }
figure h4 { font: 600 13.5px var(--sans); margin: 18px 0 2px; }
.xtoggle { display: inline-flex; border: 1px solid var(--line); border-radius: 4px; overflow: hidden; float: right; }
.xtoggle button { border: 0; background: #fff; padding: 4px 12px; font: 13px var(--sans); cursor: pointer; color: var(--ink-2); }
.xtoggle button[aria-pressed=true] { background: var(--blue); color: #fff; }
.speedfig[data-x=km] .sx-t, .speedfig[data-x=t] .sx-km { display: none; }
.sp { position: relative; }
.hovtxt { position: absolute; top: 34px; left: 48px; font-size: 12.5px; background: rgba(255,255,255,.95); padding: 2px 6px; border-radius: 3px; pointer-events: none; display: none; white-space: nowrap; }
.minimap { display: none; }
.trackview { margin: 0 0 30px; }
.trackview svg { width: 100%; height: auto; }
.tvlab { font: 600 11px var(--sans); letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin-bottom: 4px; }
.math { margin: 6px 0 14px; font-size: 1.08em; }
#tip { position: fixed; pointer-events: none; background: var(--ink); color: #fff; padding: 5px 8px; border-radius: 4px; font-size: 12.5px; line-height: 1.4; display: none; z-index: 10; max-width: 300px; }
@media (min-width: 1080px) {
  .hang > svg, figure.hang > svg { margin-left: calc(-1 * var(--hang)); width: calc(100% + var(--hang)); }
  .speedfig, .tt-fig, figure.anim { position: relative; }
  .minimap { display: block; position: absolute; right: -340px; top: 40px; width: 290px; }
  .minimap svg { width: 100%; height: auto; }
  .mmtxt { font-size: 12.5px; color: var(--ink-2); margin-top: 4px; min-height: 40px; }
}
figcaption { font-size: 13.5px; color: var(--ink-2); margin-top: 10px; line-height: 1.5; }
.credit { color: var(--muted); font-size: 12.5px; }
.crd { position: relative; border-bottom: 1px dotted var(--muted); cursor: help; outline: none; }
.crdtip { display: none; position: absolute; z-index: 20; bottom: calc(100% + 6px); right: 0; width: min(300px, 80vw); padding: 8px 10px; background: var(--bg); color: var(--ink-2); border: 1px solid var(--line); border-radius: 4px; box-shadow: 0 4px 14px rgba(0, 0, 0, .12); font-size: 12.5px; line-height: 1.45; text-align: left; white-space: normal; }
.crdtip::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: 8px; }
.crd:hover .crdtip, .crd:focus .crdtip, .crd:focus-within .crdtip { display: block; }
.crd.info { border-bottom: none; color: var(--muted); font-size: .9em; padding: 0 1px; }
.crd.info .crdtip { left: 0; right: auto; font-weight: 400; }
td.ax { color: var(--muted); }
figure.outro figcaption.credit { text-align: right; margin-top: 6px; }

.imgcredits li { padding-left: 0; } .imgcredits li::before { content: none; }
figcaption b { color: var(--ink); counter-increment: fig; }
figcaption b::before { content: "Figur " counter(fig) ". "; }

.tw { overflow-x: auto; margin: 18px 0 22px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { text-align: left; font-weight: 600; font-size: 12px; color: var(--muted); padding: 0 12px 8px 0; vertical-align: bottom; border-bottom: 1.5px solid var(--ink); }
td { padding: 8px 12px 8px 0; border-bottom: 1px solid var(--line); vertical-align: top; }
td:not(:first-child) { white-space: nowrap; }
table.wrapcells td { white-space: normal; }
table.wrapcells td:nth-child(2) { white-space: nowrap; }
table.wrapall td { white-space: normal; } table.wrapall td:first-child { white-space: nowrap; }
table.timeline td { white-space: normal; } table.timeline td:first-child { white-space: nowrap; width: 9em; }
@media (max-width: 600px) { table.wrapcells td:nth-child(2) { white-space: normal; } }
/* tettere tabeller på mobil, så flere kolonner får plass uten sidelengs rulling */
@media (max-width: 600px) {
  table { font-size: 13.5px; }
  th { font-size: 11.5px; padding: 0 8px 6px 0; }
  td { padding: 7px 8px 7px 0; }
  th:last-child, td:last-child { padding-right: 0; }
}
/* Tabeller med mye tekst stables på mobil: hver rad blir en blokk, og kolonnenavnet står over cellen */
@media (max-width: 600px) {
  table.timeline, table.timeline tbody, table.timeline tr, table.timeline td, table.mcards, table.mcards tbody, table.mcards tr, table.mcards td { display: block; width: auto !important; }
  table.timeline thead, table.mcards thead { display: none; }
  table.timeline tr, table.mcards tr { padding: 10px 0; border-bottom: 1px solid var(--line); }
  table.timeline tr:first-child, table.mcards tr:first-child { border-top: 1.5px solid var(--ink); }
  table.timeline td, table.mcards td { border: 0; padding: 0 0 4px; white-space: normal !important; }
  table.timeline td:first-child, table.mcards td:first-child { font-weight: 600; }
  table.timeline td[data-label]::before, table.mcards td[data-label]::before { content: attr(data-label); display: block; font-size: 12px; font-weight: 600; color: var(--muted); }
  /* brede talltabeller: radnavnet på egen linje over tallene, så tallkolonnene får hele bredden og står rett under hverandre */
  table.mstack thead tr, table.mstack tbody tr { display: grid; grid-template-columns: repeat(var(--nc), minmax(0, 1fr)); column-gap: 10px; }
  table.mstack thead, table.mstack tbody { display: block; }
  table.mstack thead tr { border-bottom: 1.5px solid var(--ink); }
  table.mstack tbody tr { border-bottom: 1px solid var(--line); padding: 8px 0 6px; }
  table.mstack th, table.mstack td { border: 0; padding: 0 0 2px; white-space: normal; overflow-wrap: anywhere; hyphens: auto; }
  table.mstack th { padding-bottom: 6px; }
  table.mstack th:first-child { display: none; }
  table.mstack td:first-child { grid-column: 1 / -1; font-weight: 600; white-space: normal; padding-bottom: 3px; }
}
@media (max-width: 600px) { .figscroll { overflow-x: auto; overflow-y: hidden; margin: 0 -16px; padding: 0 16px; } .figscroll > svg { min-width: 540px; } }
/* tydelig hint når en tabell kan rulles sidelengs: skygge i kanten som har mer innhold */
.tw, .figscroll { background: linear-gradient(to right, var(--bg) 30%, rgba(255,255,255,0)) 0 0, linear-gradient(to left, var(--bg) 30%, rgba(255,255,255,0)) 100% 0, radial-gradient(farthest-side at 0 50%, rgba(0,0,0,.16), transparent) 0 0, radial-gradient(farthest-side at 100% 50%, rgba(0,0,0,.16), transparent) 100% 0; background-repeat: no-repeat; background-size: 40px 100%, 40px 100%, 14px 100%, 14px 100%; background-attachment: local, local, scroll, scroll; }
td.r, th.r { text-align: right; }
.tt td, .tt th { padding-right: 14px; } .tt th { border-bottom-width: 1px; }
.two { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 0 32px; }
.pill { display: inline-block; font-size: 11px; font-weight: 600; padding: 0 7px; border-radius: 3px; background: var(--blue-20); color: var(--blue); }
.ass { border-top: 1.5px solid var(--ink); margin: 8px 0 22px; }
.ai { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 4px 20px; padding: 11px 0 12px; border-bottom: 1px solid var(--line); }
.an { font-weight: 600; font-size: 14.5px; line-height: 1.4; }
.an { display: grid; grid-template-columns: 42px 1fr; align-items: baseline; }
.an .st { justify-self: start; vertical-align: 1px; }
.av { font: 600 16px/1.35 var(--serif); font-variant-numeric: tabular-nums; margin-bottom: 3px; }
.ag { font-size: 14px; line-height: 1.5; color: var(--ink-2); }
@media (max-width: 600px) { .ai { grid-template-columns: 1fr; } }
figure svg text { paint-order: stroke; stroke: #fff; stroke-width: 3px; stroke-linejoin: round; }
figure svg text[fill="#fff"], figure svg text[fill="#ffffff"], figure svg text[fill="white"], figure svg text[style*="fill:#fff"] { stroke: none; }
.st { font-size: 11.5px; font-weight: 600; padding: 1px 7px; border-radius: 3px; }
.st-K { background: #DCE9E1; color: var(--green); } .st-A { background: #F6E7C5; color: #8a6400; } .st-KA { background: var(--blue-20); color: var(--blue); } .st-M { background: #E9E0EC; color: var(--purple); }
.grep { border-left: 3px solid var(--line); padding: 2px 0 2px 16px; margin: 20px 0; }
.grep.h { border-color: var(--red); } .grep.m { border-color: var(--yellow); } .grep.l { border-color: var(--green); }
.grep h3 { margin-top: 0; } .grep p { margin-bottom: 0; color: var(--ink-2); font-size: 15.5px; }
.callout { background: var(--tint); padding: 16px 20px; margin: 24px 0; font-size: 15.5px; }
.callout p:last-child { margin-bottom: 0; }
/* Sammenleggbare bokser: detaljer som gir kontekst, men bryter fortellingen */
details.more { margin: 18px 0 24px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
details.more > summary { cursor: pointer; list-style: none; position: relative; padding: 10px 0 10px 24px; font: 600 14.5px/1.4 var(--sans); color: var(--ink); }
details.more > summary::-webkit-details-marker { display: none; }
details.more > summary::before { content: ""; position: absolute; left: 4px; top: 17px; width: 7px; height: 7px; border-right: 2px solid var(--blue); border-bottom: 2px solid var(--blue); transform: rotate(-45deg); transition: transform .15s; }
details.more[open] > summary::before { transform: rotate(45deg); top: 15px; }
details.more > summary:hover { color: var(--blue); }
details.more > summary:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
details.more > .dbody { padding: 0 0 6px; font-size: 15.5px; }
details.more > .dbody > :first-child { margin-top: 4px; }
details.more .tw { margin: 10px 0 12px; }
@media (max-width: 600px) { details.more > summary { font-size: 14px; } details.more > .dbody { font-size: 15px; } }
@media print { details.more > summary::before { content: none; } }
.sources { font-size: 14px; padding-left: 0; list-style: none; counter-reset: k; }
.sources a { overflow-wrap: anywhere; }
.sources li { counter-increment: k; padding-left: 34px; position: relative; margin-bottom: 8px; }
.sources li::before { content: counter(k); position: absolute; left: 0; color: var(--blue); font-weight: 600; }
.cap { font-size: 13px; color: var(--muted); }
@media screen and (max-width: 700px) and (orientation: portrait) {
  .hero-scene { aspect-ratio: 5 / 6; mask-image: linear-gradient(black 61%, rgba(0,0,0,.86) 68%, transparent 92%); }
  .hero + .wrap { margin-top: -24vw; }
}
@media print { .sn { float: none; width: auto; margin: 4px 0; } }
</style>
<div class="hero">
  <div class="hero-scene">
    <picture>
      <source media="screen and (max-width: 700px) and (orientation: portrait)" srcset="img/vaalasjoe-mobil.jpg">
      <img src="img/vaalasjoe.jpg" fetchpriority="high" alt="Et blått og sølvgrått krengetog av type 73A virvler opp snø ved Vålåsjø på Dovrefjell.">
    </picture>
    <video muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video>
  </div>
</div>
<div class="wrap"><div class="col">
  <div class="titleblock">
  <h1>Dovreekspressen</h1>
  <p class="subtitle">Oslo–Trondheim på ${tt(T.total)}</p>
  <p class="lede">Norge skal bytte ut krengetogene med nye tog uten krenging. Denne planen beholder dem og kjører ekspress mellom Oslo og Trondheim, uten&nbsp;ny&nbsp;bane.</p>
  </div>

  <div class="facts">
    <div><div class="v">${hm(T.total)}</div><div class="k">Oslo–Trondheim</div><div class="s">${nf(today.time.total - T.total)}&nbsp;min raskere enn i&nbsp;dag</div></div>
    <div><div class="v">${k1(E.fresh)}</div><div class="k">nye togreiser i året</div><div class="s">${k1(E.fromAir)} av dem fra&nbsp;fly</div></div>
    <div><div class="v">${nf(INV.total, 1)}<span class="u">&nbsp;mrd.</span></div><div class="k">investering</div><div class="s">i tog og&nbsp;nett</div></div>
    <div><div class="v">${sg(NPV, 1)}<span class="u">&nbsp;mrd.</span></div><div class="k">netto nåverdi</div><div class="s">med forsinkelse verdsatt</div></div>
  </div>

  <!--simlink-->
  <div class="summary">
    <h3>Kort fortalt</h3>
    <ul>
      <li><strong>Behold krengetogene.</strong> ${Tall(SETS)} sett av type 73 overhales til ekspressen.</li>
      <li><strong>Kjør ekspress Oslo–Trondheim.</strong> ${Tall(ND)} avganger hver vei, med&nbsp;tre&nbsp;stopp.${ND2 ? ` Den travleste avgangen i hver retning går med to sett koblet sammen.` : ''}</li>
      <li><strong>Færre ordinære tog.</strong> ${Tall(plan.ordDeps)} ordinære dagavganger hver vei, mot fem i dag. Stasjonene mellom Lillehammer og Støren får færre tog. Nattogene går som før.</li>
      <li><strong>Fra fly til tog.</strong> Togets andel av reisene mellom byene øker fra ${pc(sh0.train)} til ${pc(sh1.train)}.</li>
      <li><strong>Forkjørsrett.</strong> Ekspressen går foran andre tog, men holder ikke igjen regiontoget RE10 når den selv er forsinket.</li>
      <li><strong>Punktligheten er prisen.</strong> Andre tog blir oftere forsinket.</li>
      <li><strong>Spennet.</strong> Uten komfortgevinsten blir netto nåverdi ${sg(npvP(E_NO_COMFORT), 1)} mrd. kr.</li>
      <li><strong>Krengetog eller nye tog.</strong> Samme ekspress med nye fjerntog uten krenging gir ${sg(NPV_NEWTRAIN, 1)} mrd. kr${Math.abs(NPV_NEWTRAIN - NPV) < 0.3 ? ', omtrent det samme. Det meste av gevinsten kommer fra ekspressmønsteret, ikke fra krengingen' : NPV_NEWTRAIN > NPV ? ', mer enn med krengetog' : `, mot ${sg(NPV, 1)} med krengetog. Krengingen gir rundt ${nf(NPV - NPV_NEWTRAIN, 1)} mrd. kr av gevinsten, ekspressmønsteret resten`}.</li>
      <li><strong>Vedtak i 2027.</strong> Da kan ekspressen gå fra desember ${START}.</li>
    </ul>
  </div>

  <!--TOC-->

  <div class="part" id="del1"><span>Del 1</span>Planen</div>
  <h2 id="ide">Behold krengetogene</h2>
  <p>Type 73 ble kjøpt for å kjøre fort på svingete bane. Vognkassen krenger innover i kurvene, så toget kan kjøre fortere i kurvene enn et vanlig tog. NSB satte togene inn i 1999 under navnet Signatur, med kafé og egen komfortvogn.${sn(`Signatur var NSBs navn på fjerntogtilbudet med type 73 fra 1999 til 2003. ${ref('snlsig', 'rg03')}`)} I 2000 brukte det raskeste toget 5 t 47 min mellom Oslo og Trondheim.${sn(`${ref('nrk2000')} Tallet er fra rutebøkene. Retning og stoppmønster er ikke kjent.`)}</p>
  <p>Staten vil fase ut type 73 mot midten av 2030-tallet, når togene når teknisk levetid. Fram til da skal krengetog flyttes fra Dovrebanen til Sørlandsbanen, og Dovrebanen skal få type 78 fra Flytoget eller nye fjerntog uten krenging.${sn(`${ref('prop1s')} Norske tog har bestilt 17 nye fjerntog innenfor en ramme på 8 mrd. kr, med opsjon på flere. Det første settes inn på Bergensbanen i 2028. ${ref('nt')}`)}</p>
  <p>Dovreekspressen beholder krengetogene der de er. SJ Norge har seks sett på Dovrebanen. En vanlig hverdag går tre av de fem dagavgangene hver vei med type 73, og det krever fire sett. På travle dager går også en fjerde, og da er alle seks i bruk.${sn('Egen opptelling fra setekart for alle avganger 30. september–28. oktober 2026. Tallet er det minste antallet sett ruten krever, med rundt en time til å snu. Ingen avganger gikk med doble sett.')} Ekspressen trenger ${SETS >= 6 ? 'alle seks' : TALL[SETS]}: ${TALL[SETS - 2]} i drift og to i reserve.${SETS < 6 ? ' Det sjette kan gi deler.' : ''} Settene overhales fullstendig. De ordinære F6-avgangene får nye fjerntog, slik staten allerede planlegger.</p>
  <h3>Hvorfor Dovrebanen</h3>
  <p>Krengingen gir mest der mange reiser langt og toget konkurrerer med fly. Dovrebanen og Sørlandsbanen har omtrent like mange fjerntogreisende, 737 000 og 670 000 i 2023.${sn(`${ref('jdpass')} Sørlandsbanen hadde 708 428 reisende i 2025, ned fra 1 024 564 i 2019, etter mange innstillinger. ${ref('nrksor')}`)} Men over halvparten av de reisende på Dovrebanen, 380 000, skal mellom Osloregionen og Trondheimsregionen. Der har fly 57 % av de rundt 1,8 millioner reisene, og toget 19 %. Spart tid flytter reisende fra fly til tog, og der kommer det meste av nytten.</p>
  <p>Sørlandsbanen har krappere kurver,${sn(`30 % av Sørlandsbanen ligger i kurver med radius inntil 500 m, mot 20 % av Dovrebanen. ${ref('kurver')}`)} men bare rundt en sjettedel av de reisende skal hele veien. De fleste reiser mellom Kristiansand og Stavanger eller Oslo, der bilen er hovedkonkurrenten. Oslo–Stavanger tar nesten åtte timer med tog og under én med fly.${sn(`Fra Oslo S 18. november 2026 tar dagtogene 4 t 26 – 4 t 33 til Kristiansand og 7 t 50 – 8 t 24 til Stavanger. I 2000 brukte det raskeste toget 3 t 55 og 6 t 49. ${ref('nrk2000')} Forskjellen skyldes også stopp, opphold og kryssinger, ikke bare krenging.`)} Krengingen virker dessuten dårlig der. De fleste avgangene kjøres uten den, og over halvparten av avgangene ble innstilt i januar og februar 2026.${sn(`Mantena vedlikeholdt togene på Sørlandsbanen fram til mai 2025 og sa opp avtalen. Årsakene var feil i togene som forsterkes av en krevende bane, slitasje fordi de samme settene kjører samme strekning hver dag, og at smøringen av skinnene ble stanset i 2020. ${ref('mantena', 'tusor')}`)} På Dovrebanen var 77,8 % av F6-togene i rute i 2025, mot 66,7 % av fjerntogene på Sørlandsbanen.${sn(`2025 til og med oktober. ${ref('punkt', 'ar')}`)} Sørlandsbanen trenger først og fremst tog som går. Der gir nye fjerntog mer enn noen minutter kortere reisetid.</p>
  <div class="tw"><table class="timeline"><thead><tr><th>Strekning</th><th>I dag</th><th>Statens plan</th><th>Med Dovreekspressen</th></tr></thead><tbody>
    <tr><td>Dovrebanen</td><td>Type 73 på dagtogene</td><td>Type 78 eller nye fjerntog. Krengetogene flyttes sørover</td><td>${SETS >= 6 ? 'Alle seks' : Tall(SETS) + ' av dagens seks'} type 73, overhalt, til ekspressen. F6 med nye fjerntog</td></tr>
    <tr><td>Sørlandsbanen</td><td>Rundt åtte sett type 73, oftest uten krenging</td><td>Krengetog fra Dovrebanen, og tre nye fjerntog fra 2029</td><td>Får ikke krengetogene fra Dovrebanen. Nye fjerntog tidligere, eller egne type 73 lenger</td></tr>
    <tr><td>Østfoldbanen</td><td>Seks sett type 73B</td><td>Uendret til utfasing</td><td>Uendret</td></tr>
  </tbody></table></div>
  <p class="cap">Status for type 73. Kilder: ${srcA('ntar22', 'kvu73b', 'tu73sor')}; egen opptelling høsten 2026. Settene ble oppgradert i 2014–2017 ${src('jdmat')}.</p>
  <p>Planen har en pris for Sørlandsbanen som ikke er regnet med: den må få nye tog tidligere eller holde sine egne type 73 lenger. Staten må uansett erstatte type 73 der på 2030-tallet. Overhalingen kan samordnes med Sørlandsbanens type 73, med samme deler og ett verksted. Det kan gi lavere pris per sett og lengre levetid også der. Det er ikke regnet med her.</p>
  <p>Planen har også en pris for tilgjengeligheten. Type 73 er bygget før dagens europeiske krav til universell utforming, så ekspressen blir dårligere for reisende i rullestol eller med barnevogn enn et nytt tog. De ordinære F6-avgangene får nye fjerntog. Det går derfor alltid tog med god tilgjengelighet som stopper på alle stasjonene.</p>
  <h3>Levetiden</h3>
  <p>Spørsmålet er om ${TALL[SETS]} sett kan levetidsforlenges til rundt ${NEW_YEAR}, og om krengesystemet tåler hard bruk hver dag. Dagens rute krever lite av krengingen, og planen bruker den langt hardere. Erfaringene fra Sørlandsbanen viser hva som må på plass: reservedeler, vedlikehold dimensjonert for at de samme settene kjører samme bane hver dag, og et spor i god stand. Planen setter derfor av ${nf(TILT_OVH)} mill. kr per sett til full fornyelse av krengesystemet, og ${nf(TILT_MAINT)} mill. kr i året per sett til tettere vedlikehold, reservedeler og smøring av skinnene. Det trekker netto nåverdi ned med ${nf(tiltCost, 1)} mrd. kr. Varer togene bare ti år etter oppgraderingen, blir netto nåverdi ${sg(lifeNpv(10), 1)} mrd. kr i stedet for ${sg(NPV, 1)}. Norske tog må vurdere settene i 2027.</p>
  <h3>Sverige har gjort det samme med X2000</h3>
  <p>SJ hadde samme valg med krengetogene X2000 og valgte å oppgradere. I 2014 bestemte SJ å bruke 3,5 mrd. svenske kroner på 36 sett, rundt 100 mill. kr per sett. Togene fikk nytt elektrisk utstyr, nytt interiør og ny styring av krengingen.${sn(ref('sj', 'x2000'))} Dovreekspressen regner med rundt ${nf(FLEET_SET)} mill. kr per sett med utvikling og påslag. Det er mer enn for X2000, fordi utviklingen deles på bare ${TALL[SETS]} sett.</p>
  <p>X2000 gir to advarsler. Det første settet kom i trafikk i 2021, seks år etter planen, og i september 2026 var 14 av 36 ferdige.${sn(`Rundt fire sett i året. Med samme fart blir de siste ferdige rundt 2031–2032. ${ref('sjq4', 'jvnu', 'sjq3')}`)} Planen her har ingen slik slakk. Og SJ regner med at togene varer til 2035, når de er 40–45 år gamle. Type 73 skal holde til ${NEW_YEAR}, når de er over 50. Programmet gir også et godt tidspunkt. Arbeidet med X2000 pågår til omtrent da type 73 skal bygges om, så kompetansen på ombygging og godkjenning av gamle krengetog finnes fortsatt.</p>
  ${more('X2000 og type 73 side om side', `<div class="tw"><table class="timeline"><thead><tr><th></th><th>X2000</th><th>Type 73 i Dovreekspressen</th></tr></thead><tbody>
    <tr><td>Bygget</td><td>1990–1998</td><td>1999–2001</td></tr>
    <tr><td>Oppbygging</td><td>Motorvogn og vogner som krenger</td><td>Fire vogner med motorer fordelt i settet, alle krenger</td></tr>
    <tr><td>Toppfart</td><td>200 km/t</td><td>210 km/t</td></tr>
    <tr><td>Oppgradering</td><td>Nytt elektrisk utstyr og interiør, ny styring av krengingen</td><td>ETCS om bord (ERTMS), elektronikk, vinter, ny krenging og kontorvogn</td></tr>
    <tr><td>Kostnad per sett</td><td>Rundt 100 mill. kr</td><td>${nf(PER_SET)} mill. kr før påslag</td></tr>
    <tr><td>Planlagt</td><td>Første sett 2015, alle i 2019</td><td>Prøvesett 2028, alle i 2031</td></tr>
    <tr><td>Faktisk</td><td>Første sett i trafikk 2021, 14 av 36 i trafikk i september 2026</td><td>–</td></tr>
    <tr><td>Levetid etter oppgradering</td><td>Til 2035, rundt 40–45 år gamle</td><td>Til ${NEW_YEAR}, rundt 52 år gamle</td></tr>
  </tbody></table></div>`)}
  <h3>Mye tid for lite penger</h3>
  <p>En tredel av Dovrebanen har skiltet hastighet under 100 km/t. Der henter krengingen ${nf(-R.steps.find(s => /Kreng/.test(s.label)).delta)} minutter. Oppgraderingen koster ${nf(INV.items.find(i => i.id === 'fleet').value, 2)} mrd. kr for ${TALL[SETS]} togsett. ${Tall(SETS)} nye fjerntog ville kostet rundt ${nf(SETS * M.NEW_SET, 1)} mrd. kr. Til sammenligning gir Jernbanedirektoratets ambisjonsnivå 2 for Oslo–Trondheim 5 t 56 min for 43,5 mrd. kr, med 66 km dobbeltspor (2024-kroner).${sn(ref('ftn'))} Grepet har en utløpsdato. De oppgraderte togene varer i rundt 20 år, og analysen slutter da. Nye tog til ekspressen etter ${NEW_YEAR} er ikke med.</p>
  <p>Alternativet er å kjøre det samme ekspressmønsteret med nye fjerntog uten krenging. Da blir reisetiden ${tt(NEWTRAIN.t)}, ${nf(NEWTRAIN.t - T.total)} minutter lengre. Til gjengjeld slipper staten ombyggingen og risikoen med gamle tog, og toget får god tilgjengelighet. Netto nåverdi blir ${sg(NPV_NEWTRAIN, 1)} mrd. kr, mot ${sg(NPV, 1)} med krengetog.${sn(`Samme ruteplan og forsinkelser som planen. Nye fjerntog i enheter på 110 m med rundt ${NEW_UNIT_SEATS} seter, og samme doble avganger og driftskostnad per enhet som planen. Ingen sparte fjerntog og ingen ekstra kostnad for Sørlandsbanen. Kontorvogn og nett er med som i planen. Et tog på 220 m på hver avgang gir flere seter, men koster omtrent like mye å kjøre som to enheter.`)} ${Math.abs(NPV_NEWTRAIN - NPV) < 0.3 ? 'Forskjellen er mindre enn usikkerheten. Ekspressmønsteret er det viktigste. Krengetogene er et valg om materiell som Norske tog og Jernbanedirektoratet bør vurdere ut fra tilstanden til settene.' : `Krengingen gir rundt ${nf(NPV - NPV_NEWTRAIN, 1)} mrd. kr mer, etter at ombyggingen er betalt. Resten av gevinsten kommer fra ekspressmønsteret, og staten får den også med nye tog.`}</p>

  <h2 id="plan">Grepene</h2>
  <ul>
    <li><strong>${Tall(SETS)} krengetog på Dovrebanen.</strong> ${Tall(SETS - 2)} går i daglig drift, og to står i reserve.</li>
    <li><strong>${Tall(ND)} avganger i hver retning.</strong> ${ND2 ? `${ND2 === 1 ? 'Den travleste avgangen' : `De ${TALL[ND2]} travleste avgangene`} i hver retning, om morgenen eller kvelden, går med to togsett koblet sammen, ${SEATS2} seter. De andre er ett togsett med ${SEATS1} seter. Reservesettene kan også kobles på der det trengs, på travle dager og i ferier, så anslaget for setene er konservativt.` : `Hvert tog er ett togsett med ${SEATS1} seter.`} Med ${TALL[ND]} avganger møtes ekspressene på enkeltsporet bare på Dombås, der begge stopper uansett.</li>
    <li><strong>Tre stopp.</strong> Hamar, Lillehammer og Dombås.</li>
    <li><strong>${Tall(plan.ordDeps)} ordinære avganger i hver retning.</strong> ${Tall(plan.ordDeps)} av dagens fem dagavganger beholdes, med alle stopp: fra Oslo S ${ORD_KEEP.N.join(', ').replace(/, ([^,]*)$/, ' og $1')}, fra Trondheim S ${ORD_KEEP.S.join(', ').replace(/, ([^,]*)$/, ' og $1')}. Nattogene går som før. Stasjonene mellom Lillehammer og Støren får dermed færre ordinære avganger: Otta, Oppdal, Støren og de andre stasjonene får ${TALL[plan.ordDeps]} dagtog i hver retning i stedet for fem, og Dombås får i tillegg ekspressen.</li>
    <li><strong>Pris etter etterspørsel.</strong> Billettprisen følger etterspørselen, slik Vy og SJ gjør i dag. Når ekspressen er full, stiger prisen til toget er fylt. Da får de som har mest igjen for reisen, plass.</li>
    <li><strong>Forkjørsrett.</strong> Ekspressen går foran andre tog. Godstog og regiontog venter i kryssingssporene når den passerer. Unntak: når ekspressen selv er forsinket, holdes ikke regiontoget RE10 igjen for den. Ruten går opp i vår simulering med godsstrategiens forlengede kryssingsspor, og planen bygger ingen egne. Bane NOR må bekrefte det.</li>
    <li><strong>Et rullende kontor.</strong> Én av fire vogner i hvert togsett blir kontorvogn med pulter og telefonbokser, og nettet holder hele veien.</li>
    <li><strong>Tog som førstevalg.</strong> Staten presiserer sin reisepolicy.</li>
  </ul>

  <h2 id="tid">${nf(today.time.total - T.total)} minutter raskere</h2>
  <figure>${dual(figWaterfall)}<figcaption><b>Hvor minuttene kommer fra.</b> Lyseblå stolpe er reisetiden i dag, blå stolper er minuttene hvert grep sparer, og lilla stolpe er ekspressen.${R.steps.some(s => s.delta > 0) ? ' Oransje stolpe er tid som legges inn for å vente på andre tog ved kryssing.' : ''} Modellen er kalibrert mot ruten fra år 2000 og skiltet hastighet. Den gir ${hm(today.time.total)} for dagens rute; rutetabellen for tog 43 har 6:38. Stolpene er avrundet.</figcaption></figure>
  <ul>
    <li><strong>Tre stopp i stedet for 13.</strong> Hvert stopp koster drøyt tre minutter.${sn(`To minutter opphold, som F6 har på Hamar, Lillehammer og Oppdal i de fleste avgangene. ${ref('entur')} I tillegg rundt ${nf(Math.round((130 / 3.6 / (2 * BRK) + 130 / 3.6 / (2 * ACC)) / 5) * 5)} sekunder for å bremse fra og akselerere opp til 130 km/t, med 0,6 m/s² bremsing og ${nf(ACC, 2)} m/s² akselerasjon. Type 73 har 2 646 kW og veier 234 tonn netto. Det gir rundt 0,40 m/s² ved 100 km/t og mer ved lavere fart. ${ref('nt73a')}`)}</li>
    <li><strong>Krenging.</strong> Dagens rute utnytter ikke krengehastigheten fullt. Ekspressen gjør det på hele banen.</li>
    <li><strong>Forkjørsrett.</strong> I dag venter fjerntogene på møtende tog på enkeltsporet. Med forkjørsrett står godstog og regiontog klare i kryssingssporene før ekspressen kommer.</li>
    <li><strong>Dobbeltspor til Hamar.</strong> Vedtatt og ventet ferdig rundt 2032. De ${TALL[Math.round(-R.steps.find(s => /Hamar/.test(s.label)).delta)]} minuttene kommer uansett og regnes ikke som nytte av planen.</li>
    <li><strong>Stram rute.</strong> Rutetillegget er luft for variasjon i kjøringen: vær, føre, kjørestil og opphold som drar ut. Planen bruker ${nf(plan.slack)} %, mot rundt 4,5 % i dag. Ekspressen har færre opphold som kan dra ut, og forkjørsretten skjermer den mot forsinkelser hos andre tog. I trafikksimuleringen er den ${pc(SR.main.plan.cats.exp.punct)} i rute, mot ${pc(SR.main.ref.cats.f6.punct)} for F6 i referansen. ${plan.meetAllow ? `I tillegg har ruteplanen ${nf(plan.meetAllow, 1)} minutter til møter.` : 'Ruteplanen har ingen ekstra tid til møter.'}${sn(`Bane NORs ruteplankontor bruker minst 4 % grunntillegg. UIC 451-1 anbefaler i tillegg 3–7 % etter hastighet og minst ett minutt per 100 km. ${ref('std')} Fjerntogstrategien bruker 8 %. ${ref('kapn')} Følsomheten med 8 % står i forutsetningene.`)}</li>
  </ul>

  <h2 id="fart">Farten langs banen</h2>
  <p>Diagrammene viser farten fra Oslo til Trondheim, i dag og med planen. Flaten er fartsgrensen. Linjen er farten i ruten, regnet slik at hver etappe tar den tiden rutetabellen sier.${sn('Farten er regnet fysisk med akselerasjon 0,45 m/s² og bremsing 0,6 m/s² mot fartsgrensene, og deretter skalert per etappe til rutetiden. Fartsgrensene er skiltet hastighet. ' + ref('osm'))} Der linjen ligger under kanten av flaten, har ruten luft, venting eller fartsnedsettelser.</p>
  <figure class="speedfig" data-x="km">
    <div class="xtoggle" role="group" aria-label="Akse"><button type="button" data-x="km" aria-pressed="true">Avstand</button><button type="button" data-x="t" aria-pressed="false">Tid</button></div>
    <div class="minimap" aria-hidden="true"><svg viewBox="0 0 200 300"></svg><div class="mmtxt"></div></div>
    <h4>I dag: tog 43, Oslo S 08:02 – Trondheim S 14:40, 13 stopp</h4>
    <div class="hang sp" data-series="today" style="--hang:40px">${dual(figSpeed, ROUTE_TODAY, profToday, TT_TODAY.map(r => r[0]), C.ink2, '#e6e6e3', 'Fartsgrense')}<div class="hovtxt"></div></div>
    <h4>Med planen: krengefart, tre stopp og forkjørsrett</h4>
    <div class="hang sp" data-series="plan" style="--hang:40px">${dual(figSpeed, ROUTE, profPlan, TT_PLAN.map(r => r[0]), C.purple, C.blue20, 'Fartsgrense med krenging')}<div class="hovtxt"></div></div>
    <figcaption><b>Fart langs Dovrebanen.</b> Øverst dagens raskeste dagtog etter ruteplanen for 2024/25 ${src('sjtt')}, nederst ekspressen. Velg avstand eller tid på den vannrette aksen. På tidsaksen er opphold på stasjonene vist som fart null.</figcaption>
  </figure>
  <p>Diagrammene viser tre ting:</p>
  <ul>
    <li><strong>Dagens rute har mye luft.</strong> Med fartsgrensene og 13 stopp kunne toget kjørt strekningen på ${tt(physToday + dwellToday)} inkludert opphold. Ruten er ${tt(profToday.total)}. Resten, rundt ${nf(profToday.total - physToday - dwellToday)} minutter, er rutetillegg, venting på møtende tog og fartsnedsettelser.</li>
    <li><strong>Stoppene koster mer enn oppholdet.</strong> Toget må bremse fra opptil 200 km/t og akselerere opp igjen.</li>
    <li><strong>Ekspressen er på Hamar etter ${nf((TT_PLAN[1][1] + TT_PLAN[1][2]) / 2)} minutter, mot ${nf((TT_TODAY.find(r => r[0] === 'Hamar')[1] + TT_TODAY.find(r => r[0] === 'Hamar')[2]) / 2)} i dag.</strong> Den stopper ikke på Lillestrøm og Oslo lufthavn, og kjører på det nye dobbeltsporet. Dagens tog bruker 11 minutter på de 20 kilometerne til Lillestrøm.</li>
  </ul>
  <h3>Hvor mye krengingen gir</h3>
  <p>I en kurve er farten begrenset av sidekraften passasjerene kjenner. Sporet er hevet på yttersiden (overhøyde), og resten må passasjerene tåle (manglende overhøyde). Høyeste fart er</p>
  <div class="math">v = \\sqrt{\\dfrac{R \\, g \\, (h + I)}{s}}</div>
  <p>der <span class="tex">R</span> er kurveradien, <span class="tex">g</span> tyngdeakselerasjonen, <span class="tex">h</span> overhøyden, <span class="tex">I</span> den manglende overhøyden og <span class="tex">s</span> sporvidden. Et krengetog vipper vognkassen innover, så passasjerene tåler mer manglende overhøyde.${sn(`Overhøyde 150 mm, manglende overhøyde 100 mm for vanlige tog og 245 mm for krengetog. Med disse verdiene gir en kurve med radius 500 m 103 km/t for vanlige tog og 129 km/t for krengetog. Jernbaneverkets traseringstabeller for krengetog tillater 125 km/t fra radius 475 m og 130 km/t fra 525 m, med 150 mm overhøyde. ${ref('jd530')}`)}</p>
  <figure class="anim"><div class="trackview">${figTiltTrack()}${figTiltTrack(true)}</div>${figTiltAnim()}${figTiltAnim(true)}<figcaption><b>Hva krengingen gjør.</b> To tog i samme kurve og samme fart, sett bakfra. Sporet er hevet på yttersiden. Kurven går mot venstre. Det vanlige toget lener seg litt utover på fjæringen, og passasjeren kjenner en sidekraft som er for stor. Krengetoget vipper vognkassen innover, så passasjeren kjenner langt mindre. Pilen viser sidekraften passasjeren kjenner. Øverst ser du banen ovenfra.</figcaption></figure>
  <p>Med typiske verdier gir det ${nf((TILT_THEORY - 1) * 100)} % høyere fart i alle kurver. I km/t er gevinsten størst i slake kurver: rundt 20 km/t der skiltet fart er 80 km/t, og opp mot 40 km/t der den er 160 km/t. Over rundt 165 km/t setter togets toppfart på 210 km/t grensen.</p>
  <figure class="hang" style="--hang:44px">${dual(figTilt)}<figcaption><b>Ekstra fart med krenging, etter vanlig fartsgrense.</b> Stiplet linje er teorien. Lilla linje er planens antakelse. Sirklene er krengefartene i OpenStreetMap i dag, i snitt for hver fartsklasse, og streken viser den høyeste. Sirkelens størrelse viser hvor mange km som har den fartsgrensen.</figcaption></figure>
  <p>Krengefartene i OpenStreetMap er langt lavere. Av rundt ${nf(OSM_TILT.tagged)} km med registrert krengefart er den høyere enn vanlig fart på bare rundt ${nf(OSM_TILT.raised)} km, og snittet ligger på 0–5 %. Enten kjøres krengingen forsiktig, eller setter sporveksler, korte overgangskurver, sporkvalitet og signalsystem grensen.</p>
  <p>Vi vet ikke sikkert hvorfor krengefartene er lave i dag. Skiltet krengefart settes av Bane NOR ut fra blant annet overgangskurver, sporveksler, planoverganger og signalavstander. Et type 73-sett sporet av ved Nelaug i juni 2000 etter brudd i en drivaksel.${sn(ref('nelaug'))} Etterpå ble toppfarten satt ned. I 2004 var togene bygget om og krengefarten innført igjen, men rutene gikk ikke tilbake til få stopp og korte reisetider.${sn(`Fartsgrensen og ombyggingen: ${ref('t73')} Wikipedia viser til papiraviser fra 2000. Raskeste tog Oslo–Trondheim brukte 5 t 47 min i 2000 og 6 t 37 min i 2022, 50 minutter mer. ${ref('nrk2000')}`)} Regelverket for krengetog på eksisterende baner finnes fortsatt.${sn(ref('jd530'))} Dovreekspressen tar opp igjen tanken bak Signatur: få stopp, krengefart og en reisetid som kan måle seg med fly.</p>
  <p>Planen ligger mellom teorien og dagens krengefarter. Den regner med inntil ${nf(TILT_A * 100)} % ekstra fart der kurvene er stramme, 75–110 km/t, og mindre mot 50 og 200 km/t. Fartsprofilen gir ${nf(physNoTilt - physPlan)} minutter kortere kjøretid, og reisetidsmodellen ${nf(-R.steps.find(s => /Kreng/.test(s.label)).delta)} minutter. Det er omtrent det krengingen ga i ruten fra år 2000.${sn('Raskeste tog i 2000 brukte 5 t 47 min. ' + ref('nrk2000') + ' Reisetidsmodellen er kalibrert mot 5 t 46 min, som Wikipedia oppgir. At krengingen da ga rundt 25 minutter, er utledet i reisetidsmodellen.')}</p>
  <p>Krengeminuttene er den viktigste tekniske usikkerheten i planen. De bygger på historiske data og kurvefarter fra teorien, ikke på en kjøretidsberegning fra Bane NOR. Bane NORs strekningsbeskrivelser har de godkjente krengefartene og må bekrefte gevinsten. ${BREAK_TP !== null && BREAK_TP >= T.total ? `Ekspressen kan bli rundt ${nf(BREAK_TP - T.total)} minutter tregere, ${tt(BREAK_TP)}, før netto nåverdi går i null.` : `Med forsinkelsen verdsatt er netto nåverdi allerede negativ${BREAK_TP !== null ? `, og ekspressen måtte vært rundt ${nf(T.total - BREAK_TP)} minutter raskere for å gå i null` : ''}. Hvert minutt krengingen ikke gir, gjør den lavere.`} Uten punktlighet kan ekspressen bli rundt ${nf(BREAK_T - T.total)} minutter tregere, ${tt(BREAK_T)}, før netto nåverdi går i null. ${(() => { const k = -R.steps.find(s => /Kreng/.test(s.label)).delta, m = BREAK_T - T.total; return m < k ? `Krengingen må gi minst ${nf(k - m)} av de ${nf(k)} minuttene.` : `Planen går i pluss selv uten krengeminuttene.`; })()} Ekstra vedlikehold av togene og smøring av skinnene i kurvene er med i driftskostnaden, ${nf(TILT_MAINT)} mill. kr i året per sett. Økt slitasje på selve sporet, som skinner og sporjustering, er ikke prissatt.</p>

  <h2 id="kontor">Toget som kontor</h2>
  <p>Fem timer på tog er i dag en tapt arbeidsdag for mange. Planen gjør togturen til en arbeidsdag.</p>
  <figure class="photo"><img src="img/kontorvogn.jpg" alt="Akvarell av kontorvogna: skallseter med egen pult og lampe, lave skillevegger mot naboen og midtgangen, og to telefonbokser i enden av vogna."><figcaption><b>Slik kan kontorvogna se ut.</b> Setene er skall med egen pult, lampe og strøm. Naboene i et par vender hver sin vei, og lave vegger skjermer mot midtgangen. Telefonboksene står i enden, med gangen til neste vogn mellom seg. Oppsettet i planen er to seter på den ene siden av midtgangen og ett på den andre. <span class="credit">${credit('kontor')}</span></figcaption></figure>
  <ul>
    <li><strong>En kontorvogn i hvert sett.</strong> Komfortvogna bygges om til kontorvogn, ekspressens førsteklasse. Hvert sete får egen pult, strøm, lampe og lave skillevegger. I enden står to lydisolerte telefonbokser. I de andre vognene får alle seter strøm, og flere får bord.</li>
    <li><strong>Nett hele veien.</strong> Mobildekning i tunnelene og over fjellet bygges ut for rundt 150 mill. kr før påslag.${sn(`Regjeringen foreslår 135 mill. kr i 2027 til bedre dekning i jernbanetunneler, og Dovrebanen er nevnt. Det er ikke vedtatt hvilke tunneler som tas, når, eller om fjellstrekningen er med. ${ref('tunnel')} Kostnaden er derfor tatt med. Blir dekningen bygget uansett, blir planen ${nf(0.21, 2)} mrd. kr billigere.`)}</li>
    <li><strong>Reisetid er arbeidstid.</strong> I staten teller reisetid i arbeidstiden som arbeidstid.${sn(`Hovedtariffavtalen § 8. ${ref('hta')}`)} Med pult og nett kan den også brukes slik.</li>
    <li><strong>Tog som førstevalg.</strong> Statens reiseavtale sier at reisen skal skje på den hurtigste, rimeligste og mest miljøvennlige måten.${sn(`Særavtalen § 3. ${ref('hta')}`)} Staten presiserer at tog velges mellom Oslo og Trondheim når reisen ikke krever retur samme dag.</li>
  </ul>
  <h3>Like mange seter</h3>
  <p>Ombyggingen må ikke ta seter. Ekspressen er full, så hvert sete som forsvinner, er en reise som ikke får plass. Ett sete færre per togsett koster rundt ${nf(SEAT_VALUE * 1000)} mill. kr i nåverdi.${sn(`Modellen regner med ${M.MARKET.seatsPerSet} seter per sett. ${ref('nt73a', 'ntar22')} Med ${M.MARKET.seatsPerSet - 12} seter blir netto nåverdi ${sg(npvP(seatE(M.MARKET.seatsPerSet - 12)), 1)} mrd. kr.`)} Kontorvogna får derfor like mange plasser som komfortvogna har i dag. Seter med egen pult utnytter plassen bedre enn båser med felles bord. Med planen reiser rundt ${nf(Math.round(BIZ_PER_DEP / 5) * 5)} tjenestereisende med hver avgang, og kontorvogna har plass til de fleste.${sn(`${pc(M.MARKET.businessShare)} tjenestereiser blant de som reiser mellom endebyene, pluss reisepolicyen.`)}</p>
  ${more('Et eksempel på oppsett og bruk', `<p>${nf(OFFICE_ROWS)} rader med to seter på den ene siden av midtgangen og ett på den andre, med rundt en meter mellom radene, gir ${nf(OFFICE_SEATS)} plasser. Hvert sete er et skall med fast pult i laptopstørrelse og lave skillevegger mot naboen og midtgangen. De to setene i et par vender hver sin vei, så ingen ser rett på naboens skjerm, og halvparten sitter alltid i fartsretningen. Telefonboksene tar plassen til én rad, med midtgangen mellom seg.</p>
  <p>Kontorvogna er stillevogn. Telefoner og videomøter tas i boksene, som bookes for en halvtime om gangen i appen. Plassene selges som egen billettklasse med fast sete, slik komfortvogna selges i dag. Pris og regler avtales i trafikkavtalen.</p>
  <p>Oppsettet, billettklassen og reglene er planens forslag. Antallet seter i komfortvogna i dag er ikke kjent, og innredningen må tegnes sammen med Norske tog.</p>`)}
  <p>Et morgenfly gir rundt 25 minutter sammenhengende arbeidstid. Ekspressen gir over fire timer. Rundt 80 % av britiske tjenestereisende med tog jobber underveis.${sn(ref('dft'))} For tjenestereisende er en time på toget en mindre ulempe enn en time på flyet. Ifølge Transportøkonomisk institutt vil de betale 419 kr for å spare en time på toget, mot 792 kr på flyet, blant annet fordi tiden på toget kan brukes til arbeid.${sn(`Tidsverdier i 2018-kroner. ${ref('vot')} Tidsverdiene tar allerede med forskjellen, så planen regner ingen ekstra gevinst for arbeid om bord.`)}</p>
  <h3>Komfort for alle om bord</h3>
  <p>Hele ekspressen skal være arbeidsvennlig, ikke bare kontorvogna. Nettet holder hele veien, toget er rolig, alle seter får strøm, og mange får bord. Modellen regner derfor med at alle reisende i ekspressen verdsetter tiden om bord ${nf(plan.comfort)} % lavere. Det er samme nivå som i Jernbanedirektoratets komfortscenario.${sn(ref('ftn'))}</p>
  <p>Komfortgevinsten er avgjørende. Uten den blir netto nåverdi ${sg(npvP(E_NO_COMFORT), 1)} mrd. kr, mot ${sg(NPV, 1)} mrd. kr i planen. Får bare kontorplassene gevinsten, blir den ${sg(npvP(E_OFFICE_COMFORT), 1)} mrd. kr.${sn(`Kontorplassene er ${nf(OFFICE_PER_DEP)} per avgang, og rundt ${nf(ONBOARD)} reisende er om bord på travleste strekning. Gevinsten blir da ${nf(OFFICE_SHARE * plan.comfort, 1)} % i snitt i stedet for ${nf(plan.comfort)} %.`)} Det må følges opp at hele toget faktisk blir arbeidsvennlig.</p>

  <div class="part" id="del2"><span>Del 2</span>Ruten</div>
  <h2 id="rute">Rutetabellen</h2>
  <p>Ekspressen går fra Oslo S ${TTP.expN.map(clock).join(', ').replace(/, ([^,]*)$/, ' og $1')}, og fra Trondheim S ${TTP.expS.map(clock).join(', ').replace(/, ([^,]*)$/, ' og $1')}. Hvert av de ${TALL[TTP.expN.length]} togene kjører én tur hver vei om dagen og står minst ${nf(minTurn(TTP.expN, TTP.expS, tt1.total))} minutter ved endestasjonen.${ND2 ? ` ${ND2 === 1 ? 'Det ekstra settet' : 'De ekstra settene'} til de doble togene kobles på én tur hver vei.` : ''}${sn('Tidene er valgt slik at ekspressen aldri tar igjen et ordinært tog på enkeltsporet, at tre av togene i diagrammet aldri møtes på samme sted innenfor tolv minutter, og at avgangene spres over dagen. Se «Går ruten opp?».')}</p>
  <figure class="hang tt-fig" style="--hang:92px" data-set="exp"><div class="minimap" aria-hidden="true"><svg viewBox="0 0 200 300"></svg><div class="mmtxt"></div></div>${tt1.svg}<figcaption><b>Ekspressen gjennom døgnet.</b> Hver linje er ett tog. Jo brattere linje, jo raskere tog. Oppholdene på stasjonene er med i reisetiden. Hold musepekeren over figuren for å se hvor togene er.</figcaption></figure>
  ${rutetabell}
  <p class="cap">Trafikksimuleringen flytter enkelte avganger noen minutter for å passe med regiontogene og godstogene. Bane NOR må verifisere tidene i sin ruteplanlegging.</p>
  <ul>
    <li><strong>Hamar og Lillehammer</strong> har rundt 140 000 innbyggere i omlandet og ikke noe reelt flyalternativ til Trondheim. Mot Oslo har de regiontog, så der selger ekspressen bare billetter nordover.</li>
    <li><strong>Dombås</strong> gir overgang til Raumabanen mot Åndalsnes og Molde, og dekker Nord-Gudbrandsdalen.</li>
    <li><strong>Oslo lufthavn</strong> passeres uten stopp.</li>
  </ul>

  <h2 id="gaar">Går ruten opp?</h2>
  <figure class="photo"><img src="img/dombas.jpg" alt="Akvarell av et krengetog av type 73 som kommer ut av en tunnel ved Dombås."><figcaption><b>Ved Dombås.</b> Her møtes ekspressene på enkeltsporet, og begge stopper uansett. <span class="credit">${credit('dombas')}</span></figcaption></figure>
  <p>Mellom Hamar og Marienborg er Dovrebanen enkeltsporet. Tog i motsatt retning må møtes i et kryssingsspor, og et raskt tog må kjøre forbi et tregt i et kryssingsspor. Figuren viser ekspressen sammen med de ${TALL[plan.ordDeps]} ordinære avgangene i hver retning.</p>
  <figure class="hang tt-fig" style="--hang:92px" data-set="all"><div class="minimap" aria-hidden="true"><svg viewBox="0 0 200 300"></svg><div class="mmtxt"></div></div>${dual(figDay)}<figcaption><b>Ekspressen, de ordinære dagtogene og kryssingssporene på Dovrebanen.</b> Til venstre står kryssingssporene med lengde ${src('gods')}, og de stiplede linjene viser hvor de ligger. Gule spor er for korte for et godstog på 650 m. Lyseblå forlenges i godspakken som er prioritert i Nasjonal transportplan ${src('kapn')}. Lilla forlenges eller bygges i godsstrategiens grunnalternativ, som planen forutsetter. Grått felt er enkeltsporet mellom Hamar og Heimdal. Ordinære tog etter ruteplanen 2024/25 ${src('sjtt')}. Godstog er ikke med. Hold musepekeren over et merke for sted og tid.</figcaption></figure>
  <ul>
    <li><strong>${meetsExpExp.length <= 10 ? Tall(meetsExpExp.length) : meetsExpExp.length} møter mellom to ekspresstog på enkeltsporet${(() => { const pl = [...new Set(meetsExpExp.map(m => loopNear(m.km).name))]; return pl.length === 1 && pl[0] === 'Dombås' ? ', alle på Dombås.</strong> Begge stopper der uansett, men i trafikk kan det ene måtte vente noen minutter på det andre. Med rundt ' + tt(Math.round(DEP_GAP / 5) * 5) + ' mellom avgangene, nesten like lenge som turen tar, møter hvert tog nordover ett tog sørover på Dombås. De andre møtene skjer på dobbeltsporet sør for Hamar.' : `,</strong> ved ${pl.join(', ').replace(/, ([^,]*)$/, ' og $1')}. Ingen av dem kan vente, så avgangstidene er valgt slik at møtene treffer et kryssingsspor.`; })()}</li>
    <li><strong>${meetsExpOrd.length <= 10 ? Tall(meetsExpOrd.length) : 'Til sammen ' + meetsExpOrd.length} møter med ordinære tog${overtakes.length ? ` og ${overtakes.length} forbikjøringer` : ', og ingen forbikjøringer'}.</strong> Det er rundt ${nf(perRun, 1)} per ekspresstur. Det ordinære toget venter i kryssingssporet.${sn(`Regnestykket for andre togs venting bruker 8,5 møter og forbikjøringer per tur. I tillegg til dagtogene her møter eller passerer ekspressen godstog, regiontog og nattog. Med sju godstogpar i døgnet og regiontog hver time på Hamar–Lillehammer og Støren–Melhus, og hver halvtime nord for Melhus, er 8,5 til sammen et overslag. Dobbelt så mye venting trekker netto nåverdi uten punktlighet ned ${nf(-E.pvB.waiting / 1000, 1)} mrd. kr.`)}</li>
    <li><strong>Ingen opphopning.</strong> Tre av dagtogene i diagrammet møtes aldri på samme sted innenfor tolv minutter.${sn('Avgangstidene er valgt med et optimeringsprogram. Det krever også at togsettene går opp, og at det går en ordinær avgang før 10:30 og etter 15:00 i hver retning.')}</li>
  </ul>
  <h3>Godstogene</h3>
  <p>Godstogene går i faste ruteleier i Bane NORs årlige ruteplan, som persontogene.${sn(`${ref('ns')} Strekningen Alnabru–Eidsvoll–Trondheim er erklært overbelastet hele døgnet.`)} Godsstrategien dimensjonerer for rundt to godstog i timen i de travleste timene mellom Hamar og Støren, i begge retninger samlet, og for 650 meter lange tog.${sn(`Side 87–91. ${ref('gods')} Jernbanedirektoratets konsept for godstrafikken fra 2018 hadde 74 kombitog i uka mellom Alnabru og Brattøra, 11–14 på hverdager og opptil 550 meter lange. Det er et konsept for ruten, ikke dagens faktiske antall. ${ref('t18')}`)} Kortest er sporene på ${andList(['Ulsberg', 'Kongsvoll', 'Nypan', 'Soknedal'].map(n => LOOPS.find(l => l.name === n)).sort((a, b) => a.length - b.length).map(l => `${l.name} (${l.length} m)`))}. Der kan et slikt tog ikke vente.</p>
  <p>Godsstrategiens grunnalternativ forlenger Øyer, Vinstra, Fokstua, Kongsvoll, Ulsberg, Berkåk og Soknedal, og bygger et nytt spor mellom Drivstua og Oppdal. Godspakken i Nasjonal transportplan forlenger Otta, Oppdal, Hjerkinn, Dovre, Brennhaug og Søberg.${sn(`Effektpakken «Økt kapasitet for kombigods Oslo–Trondheim», prioritert for oppstart i første seksårsperiode. ${ref('kapn')}`)} Planen forutsetter at begge er ferdige før ekspressen starter. Med grunnalternativet er ${GAPS_G[0].a}–${GAPS_G[0].b} det største hullet, ${nf(GAPS_G[0].km)} km${GAPS_G[0].short.length ? `, med ${GAPS_G[0].short.map(x => `${x.name} (${x.length} m)`).join(', ')} imellom` : ''}. Det ligger rundt Dombås, der ekspressene møtes og banen går bratt opp mot Dovrefjell. Ruten går opp også her i simuleringen.</p>
  ${more('Strekninger uten et sted for lange godstog å vente', `<p>Strekningene der et godstog på 650 m må kjøre lengst uten et sted å vente etter godspakken, og hvilke spor grunnalternativet forlenger der.</p>
  <div class="tw"><table><thead><tr><th>Mellom lange spor</th><th>Km</th><th>For korte spor imellom</th><th>Grunnalternativet</th></tr></thead><tbody>${GAPS.map(g => `<tr><td>${g.a}–${g.b}</td><td>${nf(g.km)}</td><td>${g.short.map(x => `${x.name} (${x.length} m)`).join(', ') || '–'}</td><td>${g.short.filter(x => GODS.includes(x.name)).map(x => x.name).concat(GODS_NEW.filter(n => n === g.a + '–' + g.b).map(n => 'nytt spor')).join(', ') || '–'}</td></tr>`).join('')}</tbody></table></div>`)}

  <h3>Hvor ruten er sårbar</h3>
  <ul>
    <li><strong>Møtet på Dombås.</strong> Er det ene ekspresstoget forsinket, venter det andre like lenge. Men møtet kan flyttes. Ekspressen bruker rundt åtte minutter mellom Dombås og Dovre. Flyttes møtet til Dovre eller Fokstua, slipper toget som er i rute unna rundt et kvarter av forsinkelsen.</li>
    <li><strong>Godstog rundt Dombås.</strong> Dombås er for kort for et langt godstog${(() => { const g = GAPS_G.find(x => x.short.some(y => y.name === 'Dombås')); return g ? `, og ligger midt i hullet ${g.a}–${g.b}` : ''; })()}. Et godstog som er litt sent ute, kan da stoppe ekspressen.</li>
    <li><strong>Hamar–Lillehammer.</strong> Den travleste enkeltsporede strekningen på Dovrebanen.${sn(ref('kapn'))} Regiontogene viker for ekspressen når den er i rute. Er ekspressen forsinket, går RE10 først, og ekspressen må vente bak.</li>
    <li><strong>Støren–Heimdal.</strong> Mange regiontog og korte spor på Hovin, Lundamo og Nypan. Ekspressen kommer hit på slutten av turen, når forsinkelser har hopet seg opp.</li>
  </ul>
  <p>Figuren over har ikke med godstog og regiontog. Det har trafikksimuleringen i kapittelet <a href="#punkt">Punktlighet</a>. Med godsstrategiens kryssingsspor og forkjørsrett går ruten opp der, men bare med planlegging på minuttet. Bane NOR må verifisere den før ekspressen bestilles.</p>

  <h2 id="spor">Kryssingsspor og forkjørsrett</h2>
  <p>Forkjørsrett betyr at ekspressen legges først i ruteplanen og ikke venter på andre tog, heller ikke på andre statlig kjøpte tog. Det gjelder også når ekspressen er forsinket, med ett unntak: da holdes ikke regiontoget RE10 igjen for den. Det er en driftsregel for togledelsen, og planen forutsetter den. Forkjørsrett krever at godstogene har et sted å stå, og mange av dagens kryssingsspor er for korte for godstog på 650 meter. Forkjørsretten og godsstrategiens kryssingsspor hører derfor sammen.</p>
  <figure class="photo"><img src="img/hjerkinn.jpg" alt="Akvarell av et godstog med containere som venter i kryssingssporet på Hjerkinn mens et krengetog av type 73 kjører forbi."><figcaption><b>Hjerkinn.</b> Godstoget venter i kryssingssporet mens ekspressen kjører forbi. Hjerkinn forlenges i godspakken, Fokstua og Kongsvoll i godsstrategiens grunnalternativ. <span class="credit">${credit('hjerkinn')}</span></figcaption></figure>
  <p>I simuleringen går ruten opp med godsstrategiens kryssingsspor. Simuleringen har verken signalblokker eller lokaltogene rundt Oslo, så Bane NOR må bekrefte kapasiteten. Planen bygger ingen egne. Grunnalternativet er ikke vedtatt, og planen forutsetter det. ${GODS_TXT} ${LOOP_SHORT}. Begge deler står i kapittelet om <a href="#punkt">punktlighet</a>.</p>

  <h2 id="punkt">Punktlighet</h2>
  ${simSection()}

  <div class="part" id="del3"><span>Del 3</span>Effekter</div>
  <h2 id="reisende">De reisende</h2>
  <p>Mellom Oslo og Trondheim reises det rundt 1,8 millioner turer i året. Fly har 57 %, bil 23 %, tog 19 % og buss 1 %, og rundt 69 % er fritidsreiser.${sn(`Tabell 3. ${ref('fts')}`)}</p>
  <figure>${dual(figShares)}<figcaption><b>Markedsandeler mellom Oslo og Trondheim.</b> Referansen (i dag med dobbeltspor til Hamar) og planen, alle transportmidler, før kapasitetsgrensen og uten reisepolicyen. Andelene er modellens, og avviker opptil ett prosentpoeng fra tallene i teksten. Totalt antall reiser øker med ${pc(sh1.tot / sh0.tot - 1)} fordi et bedre tilbud gir flere reiser.</figcaption></figure>
  <p>I modellen øker togets andel av reisene mellom byene fra ${pc(sh0.train)} til ${pc(sh1.train)}, og flyreisene mellom byene faller med ${pc(1 - nt.end.air / nt.endRef.air)}.</p>
  <p>Med planen reiser rundt ${k1(E.pax)} med ekspressen hvert år, ${k1(E.e2e)} av dem mellom endebyene. ${E.capped ? `Ekspressen er full: i snitt over året er ${pc(E.load)} av setene tatt på den travleste strekningen, som er taket modellen regner med.` : `Togene er i snitt ${pc(E.load)} fulle på den travleste strekningen.`}</p>
  <figure>${dual(figSources)}<figcaption><b>Hvor ekspressens reisende kommer fra.</b> Alle reiser over 200 km i korridoren, per år, etter at plassene i ekspressen er fordelt. «Nye reiser» er reiser som ikke ble gjort før. ${SRC_ORD ? `De seks øverste er ekspressens reisende, til sammen ${k1(E.pax)}. Nederst er nye togreisende som tar ordinært tog fordi ekspressen er full.` : `Til sammen er det ${k1(E.pax)} reiser med ekspressen.`} Til sammen gir planen ${k1(E.fresh)} nye togreiser, ${k1(E.fromAir)} av dem fra fly.</figcaption></figure>
  <p>De fleste nye togreisende kommer fra fly og bil. Reisepolicyen flytter i tillegg 25 000 tjenestereiser fra fly. De gir ingen billettinntekt i nytteberegningen, fordi arbeidsgiveren betaler togbilletten i stedet for flybilletten.${sn(`Staten hadde rundt 310 000 innenlands flyreiser i 2017. ${ref('kat')} 25 000 reiser på én strekning forutsetter at store arbeidsgivere utenfor staten følger samme praksis.`)}</p>

  <h3>Hvor fulle togene blir</h3>
  <p>En vanlig dag selges det rundt ${nf(Math.round(BEL_SUM / 10) * 10)} seter på F6-togenes travleste strekning, til sammen for de ti dagavgangene. Tog 44 fra Trondheim 09.52 og tog 47 fra Oslo 14.02 kjøres med lok og vogner, med 195 seter en vanlig dag og opptil 399 på travle dager. De selger ofte over 230. Type 73 har fast lengde, rundt 197 seter i dag og ${M.MARKET.seatsPerSet} etter oppgraderingen, og er ofte utsolgt på fredager og søndager.${sn(`Egen opptelling fra setekart for alle avganger 30. september–28. oktober 2026, solgte seter med plassreservasjon på den travleste strekningen. Reisende uten setereservasjon er ikke med, og utsolgte avganger viser ikke hele etterspørselen.`)}</p>
  <p>Med planen tar ekspressen mange av de lange reisene. De ordinære togene får færre avganger, men beholder de kortere reisene og reisene til stasjonene ekspressen ikke stopper på. Til sammen beholder de rundt ${pc(ORD_FACTOR)} av de reisende. De ${TALL[plan.ordDeps]} avgangene som blir igjen i hver retning, har i dag rundt ${pc(BEL_KEPT / BEL_SUM)} av dem, så hver får rundt ${pc(BEL_K - 1)} flere enn i dag.</p>
  <p>Hver ordinær avgang får et nytt fjerntog med åtte vogner og ${nf(ORD_SEATS)} sitteplasser.${sn(`Stadler FLIRT Nordic Express for Norske tog, åtte vogner og 220 m. Versjonen med sovekupeer har ${nf(ORD_SEATS)} sitteplasser om dagen, den rene dagversjonen ${nf(ORD_SEATS_DAY)}. Dovrebanen har nattog, så togene antas å være i den kombinerte versjonen. ${ref('flirt', 'nt')}`)} Etterspørselsmodellen gir rundt ${nf(Math.round(E.ordLoad / 5) * 5)} reisende per ordinær avgang på den travleste strekningen, ${SEG_NAMES[E.ordPeakSeg] || 'Oslo–Hamar'}, i snitt over året. Det er ${pc(E.ordLoadShare)} av setene${E.ordOverflow >= 1000 ? `, og rundt ${k1(E.ordOverflow)} reiser i året får ikke plass` : ', så det er plass til alle'}. Samlet selges det rundt ${pc((LOAD_PLAN.f6 + LOAD_PLAN.exp) / LOAD_TODAY.solgt - 1)} flere seter per dag, og det tilbys rundt ${pc(LOAD_PLAN.seter / LOAD_TODAY.seter - 1)} flere.${sn('Anslaget fordeler de reisende likt på avgangene som blir igjen, etter dagens mønster. De fleste setene på F6 selges på strekningen Hamar–Oslo, der det i 2033 går to regionekspresstog i timen. Belegget på F6 kan derfor bli lavere.')}</p>
  <figure>${dual(figLoadRows, loadRowsToday(), 'Solgte seter per avgang i dag')}<figcaption><b>I dag: solgte seter per avgang.</b> På den travleste strekningen. Stolpen er en vanlig dag, streken går til de 10 % travleste dagene. Grå ramme er setene toget har oftest. Stiplet forlengelse viser at toget på travle dager forsterkes med flere vogner.</figcaption></figure>
  <figure>${dual(figLoadRows, loadRowsPlan(), 'Solgte seter per avgang med planen')}<figcaption><b>Med planen: anslått belegg per avgang.</b> Samme akse som figuren over. Mørk blå er de ordinære avgangene som blir igjen, lilla er ekspressen. Grå ramme er setene: ${nf(ORD_SEATS)} i et nytt fjerntog med åtte vogner, ${SEATS1} i ett type 73-sett og ${SEATS2} når to sett kobles sammen (×2).${ND2 ? ' De doble ekspressene er her vist morgen nordover og kveld sørover. Hvilke avganger som går doble, velges etter belegget.' : ''}</figcaption></figure>
  <figure>${dual(figLoadSum)}<figcaption><b>Solgte og tilbudte seter per dag, begge retninger.</b> Summen for alle dagavganger på hver avgangs travleste strekning en vanlig dag. Lys blå er F6 i dag, mørk blå er de ordinære avgangene med planen, lilla er ekspressen. Stiplet ramme er setene som tilbys.</figcaption></figure>
  <p>Den travleste ordinære avgangen er tog ${ORD_TOP.tog} fra ${ORD_TOP.fra.replace(/ S$/, '')} ${hhmm(ORD_TOP.tid)}, med rundt ${nf(Math.round(ORD_TOP.med / 5) * 5)} reisende en vanlig dag. ${ORD_FULL.length ? `De travleste dagene kan ${andList(ORD_FULL.map(r => 'tog ' + r.tog))} få flere reisende enn setene, rundt ${andList(ORD_FULL.map(r => nf(Math.round(r.p90 / 10) * 10)))}.` : 'Setene rekker også på de travleste dagene.'}</p>
  <p>${E.capped ? `Ekspressen er full. Rundt ${k1(E.overflow)} reiser i året får ikke plass i den. ${RATION_PRICE ? 'Prisen fordeler plassene, så det er de som har minst igjen for reisen med ekspressen.' : 'Hvem som ikke får plass, er tilfeldig.'} De reiser med ordinært tog, fly eller bil, eller blir hjemme${E.toOrd >= 100 ? `. Rundt ${nf(Math.round(E.toOrd / 100) * 100)} av dem tar det ordinære toget` : ''}.` : 'Ekspressen har plass til alle som vil reise med den.'}</p>

  <h3>Hvor sterkt folk reagerer på et raskere tog</h3>
  <p>Etterspørselen er regnet med en modell bygget på den nasjonale transportmodellen NTM6, med de samme koeffisientene for tid, pris, ventetid og avstand til stasjon og flyplass som Jernbanedirektoratet og Statens vegvesen bruker.${sn(`${ref('ntm6')} Se kapitlet om metode.`)} Modellen treffer dagens markedsandeler. Togets andel av tog og fly følger en S-kurve: lite ved lange reisetider, mest endring rundt 3–5 timer, og toget dominerer under 3 timer.</p>
  <figure class="hang" style="--hang:44px">${dual(figScurve)}<figcaption><b>Togets andel av tog og fly mellom Oslo og Trondheim, etter togets reisetid.</b> Blå linje er modellen med fem avganger og dagens pris, så den viser virkningen av reisetid alene. Med ${TALL[ND]} ekspresser og ${TALL[plan.ordDeps]} F6 gir hele modellen toget ${pc(nt.end.train / (nt.end.train + nt.end.air))} av tog- og flyreisene for planen. Sammendraget gir togets andel av alle reiser, med bil og buss. Båndet viser spennet når følsomheten settes fra 1,0 til 1,5. Punktene er andre europeiske strekninger avlest fra diagrammer ${src('nelldal', 'fts')}, med usikkerhet rundt ±3 prosentpoeng.</figcaption></figure>
  <p>NTM6 er estimert på reisevaneundersøkelser fra 2005 og 2009, da togreisene mellom de store byene tok 6–8 timer. Den er trolig for forsiktig ved korte reisetider. Planen skalerer derfor koeffisientene med ${nf(K, 2)}, mellom NTM6 som estimert og det som gir bedre samsvar med Jernbanedirektoratets modell ADA og de europeiske strekningene. Ingen faktor treffer alle sammenligningene.${sn(`ADA er Vista Analyses modell, brukt i fjerntogstrategien. Vista Analyse skriver selv at effektene kan bli noe mindre enn ADA beregner. ${ref('vista', 'ftn')}`)}</p>
  <div class="tw"><table><thead><tr><th>Følsomhet</th><th>Nye togreiser</th><th>Fra fly</th><th>Netto nåverdi, mrd. kr</th><th>Per budsjettkrone</th></tr></thead><tbody>${kRows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>
  <p>Med NTM6 som estimert er netto nåverdi ${sg(npvP(kLo), 1)} mrd. kr, med 1,5 er den ${sg(npvP(kHi), 1)} mrd. kr. Forsinkelsen er verdsatt i tallene. Norske målinger av små ruteendringer gir svakere respons${npvP(k03) < 0 ? `, og da blir netto nåverdi ${NPV < 0 ? 'enda lavere' : 'negativ'}` : ''}.${sn(`Tidselastisiteten er −0,64 til −0,69 for fjerntog som konkurrerer med fly. ${ref('oe')} Det tilsvarer følsomhet rundt 0,3 og netto nåverdi ${sg(npvP(k03), 1)} mrd. kr. Målingene gjelder små endringer på kort sikt.`)}</p>

  <h2 id="kost">Kostnader</h2>
  <div class="tw"><table><thead><tr><th>Investering</th><th>Grunnanslag, mrd. kr</th><th>Med 40 % påslag</th></tr></thead><tbody>${invRows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>
  <p class="cap">Påslaget for usikkerhet i tidlig fase er det samme som i fjerntogstrategien ${src('ftn')}. Dobbeltsporet til Hamar er allerede finansiert og ikke med.</p>
  <ul>
    <li><strong>Togene.</strong> Rundt ${nf(Math.round(INV.items.find(i => i.id === 'fleet').value * 1000 / SETS / 10) * 10)} mill. kr per togsett med påslag, til ETCS om bord (ERTMS), elektronikk, vintertiltak, levetidsforlengelse, ny krenging og kontorvogner. I tillegg kommer ${nf(TILT_MAINT)} mill. kr i året per sett til ekstra vedlikehold.</li>
    <li><strong>Kryssingssporene.</strong> Godsstrategiens spor er bygget i både referansen og planen, og er ikke med i investeringen.</li>
    <li><strong>Nye tog rundt ${NEW_YEAR}.</strong> Da trengs nye tog til ekspressen. ${Tall(SETS)} nye fjerntog koster rundt ${nf(SETS * M.NEW_SET, 1)} mrd. kr. Analysen slutter før det, så kostnaden er ikke med.</li>
  </ul>
  <p>Driften koster rundt ${nf(E.opex)} mill. kr i året, og billettinntektene er rundt ${nf(E.revenue)} mill. kr med 800 kr for hele strekningen og lavere pris for kortere reiser, i snitt rundt ${nf(Math.round(E.revenue * 1e6 / E.pax / 10) * 10)} kr per reise. Ekspressen går med ${E.result >= 0 ? 'overskudd' : 'underskudd'} på eget regnskap, men mange av passasjerene kommer fra de ordinære togene, og de inntektene hadde staten fra før. ${B.operator < 0 ? `For staten samlet koster driften derfor rundt ${nf(-B.operator)} mill. kr i året.` : `Planen kjører færre ordinære tog enn i dag, og det sparer rundt ${nf(ORD_SAVED)} mill. kr i året. Togdriften samlet gir derfor staten rundt ${nf(B.operator)} mill. kr i året mer enn i referansen.`}</p>

  <h2 id="nytte">Nytte for samfunnet</h2>
  <div class="tw"><table><thead><tr><th>Nytte og kostnad</th><th>Mill. kr per år</th></tr></thead><tbody>${benRows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>
  <p>Nytten er målt mot referansen: trafikken uten ekspressen, med dobbeltspor til Hamar, nye fjerntog og godsstrategiens kryssingsspor. Forsinkelser for andre tog står ikke i tabellen. De kommer fra trafikksimuleringen og står i figuren under. Trafikantnytten er endringen i hvor attraktivt reisetilbudet er, regnet i kroner som i NTM6: kortere reisetid, bedre komfort og flere avganger.${sn('Nytten er logsum delt på kostnadskoeffisienten. Nye reiser får halv gevinst. Reiser flyttet av reisepolicyen får ingen gevinst.')}</p>
  <figure>${dual(figNpv)}<figcaption><b>Fra nytte og kostnad til netto nåverdi, mrd. kr.</b> De fire nederste postene før summen er punktligheten, fra trafikksimuleringen. Nåverdi over ${E.horizon} år, ${START}–${START + E.horizon}, så lenge de oppgraderte krengetogene varer, med 4 % rente og 20 % skattekostnad på offentlige utgifter ${src('veil')}. Nytten vokser med ${nf(M.GROWTH.value * 100)} % i året. Billettinntekten vokser ikke når ekspressen er full. Vekstratene er egne anslag.</figcaption></figure>
  <p>Punktligheten kommer fra trafikksimuleringen i kapittelet <a href="#punkt">Punktlighet</a>. Forsinkelse veier ${fmtF(PW)} ganger vanlig reisetid.${sn(`Jernbanedirektoratets veileder bruker vekt 2,5 i regneeksempelet (tabell 6-2, side 38). Tallene der er fiktive. De gjeldende vektene står i SAGA og bygger på TØI-rapport 1762/2020. ${ref('veil', 'vot')} Vekt ${fmtF(PW)} er litt strengere.`)} De reisende er til sammen rundt ${nf(D_PAX_HOURS)} timer ${D_PAX_HOURS >= 0 ? 'mer' : 'mindre'} forsinket per dag enn i referansen, verdsatt til ${nf(M.MARKET.vot)} kr per time. Regiontogene RE10, R70 og R60 får ${REG_HOURS >= 0 ? 'lengre' : 'kortere'} ruteplan, rundt ${nf(Math.abs(REG_HOURS))} persontimer ${REG_HOURS >= 0 ? 'mer' : 'mindre'} per dag, verdsatt som vanlig reisetid. Godstogene er i snitt ${nf(Math.abs(D_FREIGHT), 1)} minutter ${D_FREIGHT >= 0 ? 'mer' : 'mindre'} forsinket, og ruteplanen deres blir til sammen ${nf(Math.abs(FREIGHT_SCHED_H * 60))} minutter ${FREIGHT_SCHED_H >= 0 ? 'lengre' : 'kortere'} per dag, verdsatt til 17 000 kr per togtime. Lengre ruteplan for persontogene koster ${nf(NS.OP_HOUR)} kr per togtime i drift.${sn(`Reisende på ekspressen, F6 og nattogene regnes over 365 dager, fordi tallene er snitt for alle dager. Regiontogene og godstogene regnes over 300 dager, fordi tallene gjelder virkedøgn. Modellen har også et eget grovt anslag på hva andre tog taper på forkjørsretten, ${nf(-E.pvB.waiting / 1000, 2)} mrd. kr. Det er erstattet av postene fra simuleringen. Uten punktligheten er netto nåverdi ${sg(E.npv, 1)} mrd. kr.`)}</p>
  <p>Netto nåverdi er ${sg(NPV, 1)} mrd. kr${SAVES ? `. Staten sparer samtidig penger: togene den slipper å kjøpe, færre ordinære avganger og billettinntektene veier mer enn ombyggingen, ${nf(-E.budgetPV / 1000, 1)} mrd. kr i nåverdi` : `, eller ${sg(BCR, 2)} kr per krone staten bruker`}.</p>

  <h3>Som klimatiltak</h3>
  <p>Planen kutter rundt ${nf(Math.round(E.co2Tonnes / 100) * 100)} tonn CO₂ i året, forutsatt at flyavganger faktisk kuttes.${sn(`0,043 tonn spart per reise flyttet fra fly. ${ref('co2')}`)} ${(() => { const c0 = co2CostP(E), cLo = co2CostP(kLo), r = v => nf(Math.round(v / 1000) * 1000);
    if (c0 <= 0) return 'Planen går i pluss også uten CO₂-gevinsten, så tiltakskostnaden er negativ. ' + (cLo > 0 ? `Med NTM6 som estimert er tiltakskostnaden rundt ${r(cLo)} kr per tonn, mot en karbonpris for luftfart på rundt 2 400 kr per tonn i 2030.` : 'Det gjelder også med NTM6 som estimert. Til sammenligning er karbonprisen for luftfart rundt 2 400 kr per tonn i 2030.');
    return `Med forsinkelsen verdsatt er tiltakskostnaden rundt ${r(c0)} kr per tonn, mot en karbonpris for luftfart på rundt 2 400 kr per tonn i 2030.` + (cLo > c0 ? ` Med NTM6 som estimert er den rundt ${r(cLo)} kr per tonn.` : ''); })()}</p>

  <h3>Sammenlignet med Jernbanedirektoratets egne tiltak</h3>
  <p>Fjerntogstrategien fra april 2026 har tiltakspakker for fem strekninger. Alle har negativ netto nåverdi.</p>
  <figure>${dual(figJdir)}<figcaption><b>Netto nytte per budsjettkrone.</b> Tallet etter streken er investeringen. Jernbanedirektoratets tall fra notatet om samfunnsøkonomisk analyse ${src('ftn')}, med investering i 2024-kroner. Direktoratet regner bare nytte for fjerntog, med ADA og en full transportmodell. Dovreekspressen er med forsinkelsen verdsatt. Den kommer høyt ut fordi de sparte fjerntogene trekker budsjettkostnaden ned til ${nf(E.budgetPV / 1000, 2)} mrd. kr i nåverdi.</figcaption></figure>
  <p>${SAVES || BCR > -0.6 ? 'Planen kommer bedre ut fordi den bruker tog og bane som finnes. Tallene er likevel ikke direkte sammenlignbare. Direktoratet regner over 75 år med en full transportmodell, mens planen regner over 20 år med en egen modell.' : 'Planen kommer ikke bedre ut enn pakkene.'}</p>

  <h2 id="sens">Følsomhet</h2>
  <figure>${dual(figTornado)}<figcaption><b>Netto nåverdi når én forutsetning endres, mrd. kr.</b> Med forsinkelsen verdsatt, som i planen. Rød stolpe er den første varianten i navnet, blå den andre. Stiplet linje er planen, ${sg(NPV, 1)} mrd. kr.</figcaption></figure>
  <p>${(() => { const sw = SENS.filter(x => Math.min(x.lo, x.hi) < 0 && Math.max(x.lo, x.hi) > 0); const big = SENS.slice().sort((a, b) => Math.abs(b.hi - b.lo) - Math.abs(a.hi - a.lo))[0]; return `Størst utslag gir ${big.l.toLowerCase().split(' / ')[0].replace(/^ingen /, '')}: fra ${sg(Math.min(big.lo, big.hi), 1)} til ${sg(Math.max(big.lo, big.hi), 1)} mrd. kr. ` + (sw.length ? (sw.length <= 3 ? `Bare ${andList(sw.map(x => sensShort(x)))} kan hver for seg endre fortegnet.` : `${Tall(sw.length)} av forutsetningene i figuren kan hver for seg endre fortegnet: ${andList(sw.map(x => sensShort(x)))}.`) : 'Ingen av forutsetningene i figuren endrer fortegnet alene.'); })()}</p>
  <h3>Verdien av forsinkelse</h3>
  <p>Hovedtallet regner forsinkelse som ${fmtF(PW)} ganger vanlig reisetid. Forsinkelsen for de reisende står i forhold til vekten, så tallet kan regnes direkte for andre vekter.${PW_ZERO > 0 && D_PAX_HOURS > 0 ? ` Netto nåverdi går i null ved vekt rundt ${nf(PW_ZERO, 1)}.` : NPV >= 0 ? ' Netto nåverdi er positiv ved alle vekter.' : ''}</p>
  <div class="tw"><table><thead><tr><th>Forsinkelse veier</th><th>Netto nåverdi, mrd. kr</th><th>Per budsjettkrone</th></tr></thead><tbody>
    <tr><td>Ikke verdsatt</td><td><span class="num">${sg(E.npv, 1)}</span></td><td><span class="num">${E.budgetPV <= 0 ? 'staten sparer' : sg(E.bcr, 2)}</span></td></tr>
    ${PW_SENS.concat(PW).sort((a, b) => a - b).map(F => `<tr><td>${nf(F, F % 1 ? 1 : 0)} ganger reisetid${F === 2.5 ? ', veilederens eksempel' : ''}${F === PW ? ' <span class="pill">planen</span>' : ''}</td><td><span class="num">${sg(npvP(E, F), 1)}</span></td><td><span class="num">${SAVES ? 'staten sparer' : sg(bcrP(E, F), 2)}</span></td></tr>`).join('')}
  </tbody></table></div>
  <p class="cap">«Ikke verdsatt» er modellens netto nåverdi, med hele ventekostnaden for andre tog og uten forsinkelsen fra trafikksimuleringen. Godstogenes forsinkelse er verdsatt til 17 000 kr per togtime i alle radene med vekt.</p>
  <h3>Antall avganger</h3>
  <div class="tw"><table><thead><tr><th>Avganger</th><th>Togsett</th><th>Reisende</th><th>Belegg</th><th>Netto nåverdi uten punktlighet, mrd. kr</th></tr></thead><tbody>${depRows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>
  <p class="cap">Forsinkelsene er bare simulert for planen, så tabellen viser netto nåverdi uten punktlighet. * Uten kostnaden for de to dobbeltsporene som fire avganger krever. Sporbehovet ved fem avganger er ikke utredet. Se <a href="#fire">Hvis etterspørselen vokser</a>.</p>
  <p>${Tall(ND)} avganger gir et tilbud morgen, midt på dagen og ettermiddag, og ruten går opp uten nye dobbeltspor. ${Math.abs(four.e.npv - E.npv) < 0.05 ? 'Fire avganger gir omtrent det samme før sporene' : four.e.npv > E.npv ? `Fire avganger gir ${nf(four.e.npv - E.npv, 1)} mrd. kr mer før sporene` : `Fire avganger gir ${nf(E.npv - four.e.npv, 1)} mrd. kr mindre allerede før sporene`}, men krever to strekninger med dobbeltspor for flyvende kryssinger.</p>
  <p>${ND2 ? `Med ${TALL[ND]} avganger og ${ND2 === 1 ? 'ett dobbelt tog' : TALL[ND2] + ' doble tog'} i hver retning er ekspressen full, og rundt ${k1(E.overflow)} reiser i året får ikke plass. Uten doble tog ville rundt ${k1(noDouble.e.overflow)} reiser ikke fått plass, og netto nåverdi uten punktlighet ville vært ${sg(noDouble.e.npv, 1)} mrd. kr i stedet for ${sg(E.npv, 1)}. ${ND2 === 1 ? 'Det doble toget' : 'De doble togene'} krever ${ND2 === 1 ? 'ett sett' : TALL[ND2] + ' sett'} til og rundt ${nf(E.opex - noDouble.e.opex)} mill. kr mer i drift i året.${sn('Planen antar at 60 % av driftskostnaden øker med antall togsett. Et ekstra sett koblet på et tog som går uansett kan være billigere.')} ${moreDouble.e.capped ? 'Et dobbelt tog til i hver retning' : 'Et dobbelt tog til i hver retning gir plass til alle, men'} ${moreDouble.e.npv < E.npv ? `trekker netto nåverdi ned med ${nf(E.npv - moreDouble.e.npv, 1)} mrd. kr.` : `gir ${nf(moreDouble.e.npv - E.npv, 1)} mrd. kr mer.`} Med bare ett sett i reserve, slik at det ikke trengs et sjuende sett, trekker det ned ${nf(E.npv - run(s => { s.doubleDeps = ND2 + 1; s.reserve = 1; }).e.npv, 1)} mrd. kr. Ekstra seter lønner seg ikke hver dag, men reservesettene kan kobles på de travleste dagene.` : `Med ${TALL[ND]} avganger er ekspressen ${E.capped ? `full, og rundt ${k1(E.overflow)} reiser i året får ikke plass` : 'ikke full'}.`}${E.capped ? ` De som ikke får plass, mister lite. ${RATION_PRICE ? `Prisen fordeler plassene, så det er de som har minst igjen for reisen. Fordeles plassene tilfeldig i stedet, blir netto nåverdi uten punktlighet ${sg(E_RATION_ALT.npv, 1)} mrd. kr.` : `Plassene fordeles tilfeldig. Med prising etter etterspørsel blir netto nåverdi uten punktlighet ${sg(E_RATION_ALT.npv, 1)} mrd. kr.`}` : ''}</p>
  <h3>Antall ordinære avganger</h3>
  <p>Med planen går det ${TALL[ND + plan.ordDeps]} avganger i hver retning om dagen: ${TALL[ND]} ekspresser og ${['', 'ett', 'to', 'tre', 'fire', 'fem'][plan.ordDeps]} ordinære tog, mot fem ordinære i dag. Hvert daglige avgangspar som tas bort, sparer rundt ${nf(M.MARKET.ordPairCost)} mill. kr i året i drift, til sammen ${nf(ORD_SAVED)} mill. kr med planen.${sn(`${nf(ROUTE_KM)} km fram og tilbake hver dag gir rundt ${nf(Math.round(pairKm / 1000) * 1000)} togkm i året. ${nf(M.MARKET.ordPairCost)} mill. kr er da rundt ${nf(krOrd)} kr per togkm, mot ekspressens egen driftskostnad på rundt ${nf(krExp)} kr per togkm. Følsomhetsanalysen bruker 40 og 80 mill. kr.`)} ${(() => { const best = ordVar.reduce((a, o) => o.x.e.npv > a.x.e.npv ? o : a), lower = ordVar.find(o => o.n === plan.ordDeps - 1);
    if (best.n !== plan.ordDeps) return `Planen går ned til ${TALL[plan.ordDeps]}.`;
    return `Besparelsen er større enn tapet for de reisende, og ${TALL[plan.ordDeps]} gir høyest netto nåverdi.` + (lower ? ` Med ${TALL[lower.n]} blir de ordinære togene ${pc(lower.x.e.ordLoadShare)} fulle${lower.x.e.overflow > E.overflow + 1000 ? `, og ${k1(lower.x.e.overflow - E.overflow)} flere reiser i året får ikke plass i ekspressen` : ''}.` : ''); })()} Tilbudet til stasjonene langs banen er også et politisk spørsmål. Mellom Lillehammer og Støren får Otta, Oppdal, Støren og de andre stasjonene ${TALL[plan.ordDeps]} dagtog i hver retning i stedet for fem. Sør for Lillehammer går det regiontog minst hver time.</p>
  <div class="tw"><table><thead><tr><th>Ordinære avganger per retning</th><th>Ekspressreisende</th><th>Belegg i de ordinære togene</th><th>Netto nåverdi uten punktlighet, mrd. kr</th></tr></thead><tbody>${ordVar.map(o => `<tr><td>${o.n}${o.n === plan.ordDeps ? ' <span class="pill">planen</span>' : ''}</td><td>${k1(o.x.e.pax)}</td><td>${pc(o.x.e.ordLoadShare)}</td><td><span class="num">${sg(o.x.e.npv, 1)}</span></td></tr>`).join('')}</tbody></table></div>
  ${more('Hva færre ordinære avganger koster de reisende', `<p>Med alle fem ordinære avganger beholdt ville de ordinære togene mistet rundt ${pc(1 - (ordVar[0].x.e.ntm.tot.train - ordVar[0].x.e.ntm.expTrips) / ordVar[0].x.e.ntm.ref.train)} av de reisende over 200 km til ekspressen. Å ta bort avganger har tre kostnader. Alle er med i tabellen:</p>
  <ul>
    <li><strong>Lengre reiser til mellomstasjonene</strong>, som Oslo–Otta og Hamar–Oppdal, får færre avganger. Det inngår i trafikantnytten.</li>
    <li><strong>Kortere reiser</strong> under 200 km, som Otta–Dombås og Oppdal–Trondheim, får lengre ventetid. Fjerntogene har rundt 156 000 slike reiser i året, og halvparten antas å ha regiontog som alternativ. Med NTM6s verdsetting av ventetid koster den første avgangen som tas bort rundt ${nf(ordAt(4).shortLoss)} mill. kr i året, og de ${TALL[5 - plan.ordDeps]} i planen til sammen rundt ${nf(E.shortLoss)} mill. kr. Noen reiser faller også bort. Ventetid er halve intervallet over en dag på 16 timer, verdsatt som kvadratroten av timer med NTM6s koeffisienter for fritidsreiser. Frekvenselastisiteten er 0,3.</li>
    <li><strong>Når ekspressen er full</strong>, ${RATION_PRICE ? 'fordeles plassene med pris' : 'fordeles plassene tilfeldig'}. De som ikke får plass, får ingen gevinst av ekspressens pris og komfort. De reiser med ordinært tog, fly eller bil, eller blir hjemme, slik etterspørselsmodellen gir det. Færre ordinære avganger gjør det ordinære toget mindre attraktivt for dem. Med ${TALL[plan.ordDeps]} ordinære avganger gjelder det rundt ${k1(E.overflow)} reiser i året.</li>
  </ul>`)}


  <div class="part" id="del4"><span>Del 4</span>Veien videre</div>
  <h2 id="vedtak">Vedtak</h2>
  <p class="cap">Fargen viser hvor avgjørende vedtaket er: rød er nødvendig for planen, gul er viktig, grønn gjør planen bedre.</p>
  <div class="grep h"><h3>1. Behold krengetogene på Dovrebanen</h3><p>${SETS >= 6 ? 'Alle de seks' : Tall(SETS) + ' av de seks'} settene av type 73 på Dovrebanen levetidsforlenges, får ERTMS og blir der. Det går mot dagens plan om å fase dem ut på 2030-tallet og flytte krengetog til Sørlandsbanen.${sn(ref('prop1s'))} ERTMS-ombyggingen av type 73 er bestilt, men Norske tog vil revurdere den.${sn(ref('ertms'))} Planen krever at den gjennomføres. Norske tog har som mål å ha ERTMS om bord i alle sine tog innen 2032.${sn(ref('ntertms'))} Overhalingen samordnes med Sørlandsbanens type 73.</p></div>
  <div class="grep h"><h3>2. Vedta forkjørsrett</h3><p>Ekspressen er statlig kjøpt. Når kapasiteten er knapp, går statlig kjøpte tog foran gods og andre persontog.${sn(`Prioriteringen etter jernbaneforskriften § 9-5 er: vedlikehold, tog i kontrakt med staten, gods, særskilte tjenester og persontrafikk ellers. Bane NOR kan gå bort fra rekkefølgen når et tog gir minst 20 % større samfunnsnytte. ${ref('ns')}`)} Men regelen gjelder når ruteplanen lages. Den gir ikke ekspressen forrang foran regiontog og ordinære fjerntog, som også er statlig kjøpt, og sier ikke hvem som venter ved forsinkelser. Forkjørsretten må derfor bestilles i trafikkavtalen og inn i Bane NORs regler for togledelsen. Reglene må også ha planens ene unntak: når ekspressen selv er forsinket, holdes ikke regiontoget RE10 igjen for den. Planen forutsetter at godsstrategiens grunnalternativ er bygget innen ${START - 1}. Med de sporene går ruten opp i vår simulering.</p></div>
  <div class="grep h"><h3>3. Vedta færre ordinære dagtog</h3><p>F6 går ned fra fem til ${TALL[plan.ordDeps]} dagavganger i hver retning: fra Oslo S ${ORD_KEEP.N.join(' og ')}, fra Trondheim S ${ORD_KEEP.S.join(' og ')}. Nattogene går som før. Stasjonene mellom Lillehammer og Støren, som Otta, Dombås og Oppdal, får færre ordinære avganger. Det sparer rundt ${nf(ORD_SAVED)} mill. kr i året i drift og gir plass til ekspressen på enkeltsporet. De korte reisene langs banen taper rundt ${nf(E.shortLoss)} mill. kr i året på færre avganger.</p></div>
  <div class="grep m"><h3>4. Si åpent hvem som må vente</h3><p>Godstog, regiontog og de ordinære fjerntogene venter når ekspressen passerer. Med forsinkelse verdsatt til ${fmtF(PW)} ganger vanlig reisetid koster forsinkelsene og de lengre ruteplanene for andre tog ${nf(-DELAY_PV(PW), 1)} mrd. kr i nåverdi. F6 får i snitt ${F6_TXT}, og de reisende på F6 får ${nf(SW.plan.lines.f6.mean, 1)} minutter forsinkelse i snitt, mot ${nf(SW.ref.lines.f6.mean, 1)}.${SR.main.plan.cats.freight.punct < SR.main.ref.cats.freight.punct ? ` Godstogene er oftere forsinket, ${pc(SR.main.plan.cats.freight.punct)} i rute mot ${pc(SR.main.ref.cats.freight.punct)}, og flyttes i ruteplanen.` : ' Godstogene flyttes i ruteplanen.'} </p></div>
  <div class="grep l"><h3>5. Presiser reisepolicyen og garanter nettet</h3><p>Reglene finnes allerede: reisetid i arbeidstiden er arbeidstid, og miljø skal telle ved valg av reisemåte. Staten presiserer at tog er førstevalget mellom Oslo og Trondheim, og garanterer nettdekning på strekningen.</p></div>
  <div class="grep m"><h3>6. Bestill ekspressen i ny trafikkavtale</h3><p>Trafikkpakke Nord konkurranseutsettes, med konkurransegrunnlag våren 2028 og oppstart i desember 2030.${sn(`Prekvalifisering tidlig i 2027 og tildeling våren 2029. ${ref('tpn')}`)} Ekspressen må inn i konkurransegrunnlaget som en priset opsjon fra desember ${START}: ${TALL[ND]} ekspressavganger og ${TALL[plan.ordDeps]} ordinære avganger i hver retning${ND2 ? `, med to sett koblet sammen på ${ND2 === 1 ? 'den travleste ekspressavgangen' : `de ${TALL[ND2]} travleste ekspressavgangene`} i hver retning` : ''}. Billettprisen følger etterspørselen, slik Vy og SJ gjør i dag, så plassene i en full ekspress går til dem som har mest igjen for reisen.</p></div>

  <h2 id="tidslinje">Tidslinje</h2>
  <p>Med politisk vilje kan ekspressen gå fra ruteendringen i desember ${START}, ett år etter at dobbeltsporet til Hamar etter planen er ferdig. Da er de nye fjerntogene kommet, både til F6 og til Sørlandsbanen. Tidslinjen er stram og forutsetter at vedtakene fattes i 2027.${sn(`Faste punkter er trafikkavtalen for Trafikkpakke Nord, der ny avtale starter i desember 2030, og to tog i timen på Trønderbanen fra desember 2029. ${ref('gjp')} Resten følger av trinnene for togsettene: halvannet år med et prøvesett, to og et halvt år til ombygging av resten og to år til prøvekjøring. At godsstrategiens kryssingsspor blir ferdige, godkjenning av økt krengefart og ETCS om bord i type 73 er de største risikoene for tidslinjen.`)}</p>
  <figure>${dual(figTimeline)}<figcaption><b>Fra vedtak til ekspress på ${nf(START + 1 - 2027)} år.</b> Togsettene må være ombygd rundt to år før oppstart, for prøvekjøring og godkjenning. Lys blå er planlegging, mørk blå bygging og mellomblå prøving og utbygging. Grått er utenfor planen: det bygges eller leveres uansett, eller det er en forutsetning. Stiplet linje er november 2026.</figcaption></figure>
  <p>Ambisjonsnivå 2 i fjerntogstrategien gir de ordinære fjerntogene ${tt(356)} med dobbeltspor Hamar–Lillehammer og sør for Trondheim. Strekningen nord for Hamar er ikke med i Nasjonal transportplan 2025–2036, så dobbeltsporet kan tidligst komme med i neste.${sn(ref('ftn', 'ntpsvar'))} Ekspressen kan gå rundt ${TALL[2040 - START]} år tidligere, men bare for ${TALL[ND]} avganger hver vei. Dobbeltsporet gir kapasitet og punktlighet for alle tog, og de to utelukker ikke hverandre.${sn('Ambisjonsnivå 2 er tegnet med fire år til planlegging og regulering og sju år til bygging, omtrent som for dobbeltsporet fra Sørli til Hamar. Raskere fremdrift krever at pengene settes av i neste transportplan.')}</p>
  <figure>${dual(figTimelineCmp)}<figcaption><b>Planen og ambisjonsnivå 2.</b> Grove tidslinjer. Ambisjonsnivå 2 forutsetter at dobbeltsporet kommer med i neste transportplan.</figcaption></figure>
  <figure class="photo"><img src="img/anlegg.jpg" alt="Akvarell av en gravemaskin som forbereder et nytt kryssingsspor ved siden av Dovrebanen mens et krengetog av type 73 kjører forbi."><figcaption><b>Et kryssingsspor forlenges.</b> Sporene bygges ved siden av banen, mens togene går som før. <span class="credit">${credit('anlegg')}</span></figcaption></figure>
  ${more('Trinn for trinn', `  <div class="tw"><table class="timeline"><thead><tr><th>År</th><th>Hva skjer</th></tr></thead><tbody>
    <tr><td>2027</td><td>Norske tog vurderer tilstand og restlevetid for type 73. Regjeringen vedtar å beholde ${TALL[SETS]} sett på Dovrebanen. Jernbanedirektoratet bestiller ombygging av ett prøvesett. Godsstrategiens grunnalternativ tas inn i arbeidet med Nasjonal transportplan. Forkjørsretten tas inn i Bane NORs regler for togledelsen.</td></tr>
    <tr><td>2027–2028</td><td>Prøvesettet bygges om med ETCS om bord, kontorvogner og nett, og testes.</td></tr>
    <tr><td>Våren 2028</td><td>Konkurransegrunnlaget for Trafikkpakke Nord sendes ut, med ekspressen som opsjon ${src('tpn')}.</td></tr>
    <tr><td>2028 og utover</td><td>De nye fjerntogene leveres, først til Bergensbanen. F6-avgangene på Dovrebanen og Sørlandsbanen får nye tog.</td></tr>
    <tr><td>Våren 2029</td><td>Trafikkavtalen tildeles.</td></tr>
    <tr><td>2029–2031</td><td>Resten av settene bygges om. Prøvekjøringen begynner fra midten av 2031. Nettdekning bygges ut i tunnelene. Trønderbanen får to tog i timen til Melhus fra desember 2029, som allerede er vedtatt ${src('gjp')}.</td></tr>
    <tr><td>Desember 2030</td><td>Ny trafikkavtale starter.</td></tr>
    <tr><td>2032</td><td>Godsstrategiens kryssingsspor må være i bruk. Dobbeltsporet til Hamar åpner etter Bane NORs prognose ${src('hamar')}. Prøvekjøringen fortsetter, og økt krengefart godkjennes før oppstart.</td></tr>
    <tr><td>2032–${START}</td><td>Bane NOR lager ruteplanen som gjelder fra desember ${START}.</td></tr>
    <tr><td>Desember ${START}</td><td>Ekspressen i rute, ett år etter dobbeltsporet til Hamar. Blir det forsinket, er ekspressen rundt ${nf(-R.steps.find(s => /Hamar/.test(s.label)).delta)} minutter tregere til det er ferdig.</td></tr>
  </tbody></table></div>`)}

  <h2 id="fire">Hvis etterspørselen vokser</h2>
  <p>Er ${TALL[ND]} avganger ikke nok, er neste trinn fire. Da møtes ekspressene ikke lenger på Dombås, men i fart. Det krever to strekninger med dobbeltspor, lange nok til at to tog kan passere hverandre selv om ett av dem er noen minutter forsinket. Én er ikke nok, selv med 20 km:</p>
  <ul>
    <li><strong>Kvam–Sjoa, rundt ${M.ISLANDS[0].km} km.</strong> Kryssingssporet på Sjoa forlenges sørover til Kvam, langs flat dalbunn.</li>
    <li><strong>Oppdal–Ulsberg, rundt ${M.ISLANDS[1].km} km.</strong> Flatt, med noen få småveier i over- og underganger og én elvekryssing. Strekningen er lang, så dobbeltsporet kan legges der møtene treffer.</li>
  </ul>
  <p>En mulig rute har avganger fra Oslo S 06:22, 09:55, 13:34 og 17:15, og fra Trondheim S 06:00, 09:25, 13:03 og 16:43.${sn('Med Vinstra i stedet for Kvam–Sjoa går det også opp, men Vinstra gir bare rundt 4 km før dalen blir trang.')}</p>
  <div class="tw"><table><thead><tr><th>Variant</th><th>Investering</th><th>NNV uten punktlighet ved følsomhet ${nf(K, 2)}, mrd. kr</th><th>NNV uten punktlighet ved 1,5, mrd. kr</th></tr></thead><tbody>
    <tr><td>${Tall(ND)} avganger <span class="pill">planen</span></td><td>${mrd(INV.total)}</td><td><span class="num">${sg(E.npv, 1)}</span></td><td><span class="num">${sg(planHi.e.npv, 1)}</span></td></tr>
    <tr><td>Fire avganger med dobbeltspor, ${islKm} km</td><td>${mrd(fourIsl.inv)}</td><td><span class="num">${sg(fourIsl.e.npv, 1)}</span></td><td><span class="num">${sg(fourIslHi.e.npv, 1)}</span></td></tr>
  </tbody></table></div>
  <p>Dobbeltsporet koster rundt ${mrd(islInv)} med påslag.${sn(`${nf(M.ISLAND_COST * 1000)} mill. kr per km før påslag. Bane NORs byggeklosser gir 70–120 mill. kr per km for grunnarbeid, spor, signal og strøm i lett terreng. ${ref('bygg')} Bruer, veikryssinger, sporveksler og arbeid ved siden av trafikkert spor kommer i tillegg.`)} Den fjerde avgangen gir mer nytte, men ikke nok til å betale sporene. ${islBreakPlan * 1000 >= 5 ? `For å slå planen må dobbeltsporet koste under rundt ${nf(Math.round(islBreakPlan * 100) * 10)} mill. kr per km før påslag.` : 'Fire avganger slår ikke planen selv om sporene var gratis.'}${sn(`Netto nåverdi uten punktlighet for fire avganger går i null ved rundt ${nf(Math.round(islBreak0 * 100) * 10)} mill. kr per km.`)} Kvam–Sjoa og Oppdal–Ulsberg bør likevel holdes åpne i arealplanene, slik at sporene kan bygges hvis ekspressen fylles opp. De gir også godstrafikken flere steder å møtes.</p>
  <p>Ekspressen kan også bygge videre på dobbeltsporet Hamar–Lillehammer i ambisjonsnivå 2.${sn(`Ambisjonsnivå 2 har 66 km nytt dobbeltspor: Hamar–Dallerud ved Lillehammer (47,5 km), Melhus–Heimdal og Heimdal–Marienborg, og to korte kryssingsspor, mellom Dovre og Dombås og mellom Drivstua og Oppdal. Det siste er også i godsstrategien og er med i planen. ${ref('kapn')} Notatet har ingen kostnader og sier selv at konkrete tiltak må identifiseres av Bane NOR i senere planfaser.`)}</p>

  <h2 id="ikke">Hvorfor ikke ny bane</h2>
  <ul>
    <li><strong>Kurveutrettinger og tunneler</strong> i Rosten, Drivdalen, Gauldalen og ved Støren og Brumunddal ville kostet rundt 8,4 mrd. kr og gitt åtte minutter. Drivdalen og Gaula er tunge naturinngrep.</li>
    <li><strong>Dobbeltspor Hamar–Lillehammer</strong> gir det meste av de rundt ${nf(T.total - run(s => { s.level2 = true; }).t)} minuttene ekspressen sparer med ambisjonsnivå 2, som koster 43,5 mrd. kr (2024-kroner). Det er først og fremst et tiltak for kapasitet og punktlighet. Den nytten er ikke regnet her.${sn(`Utredningen av InterCity fra 2012 planla dobbeltsporet for opptil 250 km/t. ${ref('jdic')} Venjar–Langset og dobbeltsporet langs Mjøsa er bygget for 200 km/t. ${ref('venjar', 'tumjosa')}`)}</li>
    <li><strong>Høyere toppfart enn 210 km/t</strong> krever ombygde eller nye tog, oppgradert signalsystem og egen godkjenning for høyhastighetstog. Gevinsten er to til tre minutter.</li>
  </ul>
  <p>Utenom de ${TALL[Math.round(-R.steps.find(s => /Hamar/.test(s.label)).delta)]} minuttene fra dobbeltsporet til Hamar gir planens egne grep ${nf(E.savedVsRef)} minutter for ${mrd(INV.total)}, rundt ${nf(INV.total * 1000 / E.savedVsRef)} mill. kr per minutt. Kurveutrettingene koster rundt ${nf(8400 / 8)} mill. kr per minutt, rundt ${nf(Math.round(8400 / 8 / (INV.total * 1000 / E.savedVsRef) / 5) * 5)} ganger så mye.</p>

  ${fs.existsSync(path.join(ROOT, 'site/img/avslutning.jpg')) ? '<figure class="outro"><img src="img/avslutning.jpg" alt="Akvarell av et krengetog av type 73 over fjellheia på Dovrefjell en sommerdag, med Snøhetta i bakgrunnen."><figcaption class="credit">' + credit('outro') + '</figcaption></figure>' : ''}
  <div class="part" id="del5"><span>Del 5</span>Grunnlag</div>
  <h2 id="metode">Metode</h2>
  <h3>Reisetid</h3>
  <p>Kjøretiden er regnet per etappe ut fra teknisk kjøretid, krengehastighet, stopp, kryssinger og rutetillegg, kalibrert mot ruten fra år 2000 og skiltet hastighet fra OpenStreetMap.${sn(`${ref('osm')} Det nye dobbeltsporet til Hamar er lagt inn som egen trasé.`)} Trafikksimuleringen i <a href="#punkt">Punktlighet</a> viser om ruten går opp med de andre togene.</p>
  <h3>Etterspørsel</h3>
  <p>Korridoren er delt i åtte soner: Oslo-regionen, Hamar, Lillehammer, Nord-Gudbrandsdal, Dombås og Romsdal, Oppdal, Støren og Trondheimsregionen. Oslo og Trondheim er delt i delsoner med ulik avstand til stasjon og flyplass. Modellen regner alle de 15 soneparene med minst 200 km mellom seg.</p>
  <ul>
    <li><strong>Valg av transportmiddel</strong> mellom bil, tog, buss og fly følger NTM6s modeller for lange reiser, med egne koeffisienter for fire reisehensikter.${sn(`Tid i timer, kostnad i 100 kr i prisnivået rundt 2009, avstand til stasjon og flyplass i enheter på 60 km, og ventetid som kvadratroten av timer, som i NTM6. ${ref('ntm6')}`)}</li>
    <li><strong>Ekspress og ordinære tog</strong> fordeles etter reisetid, pris og antall avganger.</li>
    <li><strong>Når ekspressen er full</strong>, ${RATION_PRICE ? 'finner modellen prisen som akkurat fyller toget. De som ikke vil betale den, får ikke plass og velger slik modellen gir det: ordinært tog, fly, bil eller å bli hjemme. Forskjellen mellom den prisen og billettinntekten modellen regner med, er en overføring mellom reisende og operatør.' : 'trekkes de som ikke får plass, tilfeldig. De velger slik modellen gir det uten ekspressen: ordinært tog, fly, bil eller å bli hjemme.'}</li>
    <li><strong>Flere reiser totalt</strong> følger endringen i hvor attraktivt tilbudet er (logsum).</li>
    <li><strong>Konstantene</strong> tilpasses slik at modellen treffer dagens markedsandeler.</li>
  </ul>
  ${more('Kalibrering', `<div class="tw"><table class="wrapcells"><thead><tr><th>Kalibrert mot</th><th>Modell</th><th>Fasit</th><th>Kilde</th><th>Merknad</th></tr></thead><tbody>${calRows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>`)}
  <p>ADA og de europeiske strekningene gir sterkere respons enn modellen, og norske målinger av små endringer gir svakere. Noen sammenligninger ble også brukt til å velge følsomheten, så de er ikke en uavhengig kontroll.</p>
  ${more('Sammenligning med andre tall', `<div class="tw"><table class="wrapall"><thead><tr><th>Følsomhet</th><th>Tidselastisitet i dag</th><th>Komfort +10 %</th><th>Ambisjonsnivå 2</th><th>Andel ved 4 t</th><th>Andel ved 2 t</th></tr></thead><tbody>${valRows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}<tr><td><b>Sammenligning</b></td><td>−0,64 til −0,69 ${src('oe')}</td><td>ADA: om lag +30 % ${src('ftn')}</td><td>ADA: +66 % ${src('ftn')}</td><td>40–50 %</td><td>85–90 %</td></tr></tbody></table></div>
  <p>Elastisiteten gjelder ved dagens reisetid. Ved planens reisetid er den ${nf(elPlan, 2)}, fordi den avhenger av reisetiden og togets andel.</p>`)}
  <h3>Samfunnsøkonomi</h3>
  <p>Regnestykket følger Jernbanedirektoratets veileder: 4 % rente og 20 % skattekostnad på offentlige utgifter.${sn(ref('veil'))} Analyseperioden er ${E.horizon} år, ${START}–${START + E.horizon}, så lenge de oppgraderte krengetogene varer. Veilederen bruker 75 år for jernbanetiltak. Her setter togene levetiden, og lenger fram er markedet for usikkert. Netto nåverdi tar med endringen i forsinkelse og ruteplan for andre tog fra trafikksimuleringen: ${fmtF(PW)} ganger tidsverdien for de reisende og 17 000 kr per togtime for godstogene. Veksten er egne anslag. Verdien per reise vokser med ${nf(M.GROWTH.value * 100)} % i året. Antall reisende og billettinntekten vokser bare når det er ledige seter, så de står stille når ekspressen er full. Referansen er trafikken uten ekspressen, med dobbeltspor til Hamar, nye fjerntog og godsstrategiens kryssingsspor, som beskrevet under <a href="#punkt">Punktlighet</a>.</p>

  <h2 id="forut">Forutsetninger og usikkerhet</h2>
  <p>Planen bygger på en regnemodell og offentlige kilder, og er ikke kvalitetssikret av Bane NOR, Jernbanedirektoratet eller Norske tog. Listen viser hver forutsetning, verdien og kilden.</p>
  <p class="cap"><span class="st st-K">K</span> kildebelagt &nbsp; <span class="st st-KA">K/A</span> kilde med eget skjønn &nbsp; <span class="st st-M">M</span> modellert, kalibrert mot kilder &nbsp; <span class="st st-A">A</span> eget anslag</p>
  ${assHtml}
  <h3>Trafikkprognoser bommer ofte</h3>
  <p>En studie av 27 jernbaneprosjekter i 14 land fant at ni av ti hadde overvurdert trafikken, i snitt til det dobbelte av den faktiske trafikken.${sn(`${ref('flyv')} Feilene skyldtes mest optimistiske forutsetninger, ikke selve modellene.`)} På High Speed 1 i England var trafikken de første årene to tredeler av prognosen.${sn(ref('nao'))} Planen bruker derfor publiserte tall der de finnes og viser spennet der tallene spriker.</p>
  <h3>Det som ikke er regnet med</h3>
  <ul>
    <li>At flyselskapene kan kutte avganger når toget tar reisende. Etterspørselsberegningen holder flytilbudet fast, mens klimaanslaget forutsetter at avganger kuttes.</li>
    <li>Kø og kapasitet på veg.</li>
  </ul>

  <h2 id="ki">Om rapporten og bruk av KI</h2>
  <p>Rapporten, regnemodellen, trafikksimuleringen og nettsidene er i stor grad laget med KI-verktøy. Teksten og koden er skrevet med Claude fra Anthropic. Tall, tekst og modell er gjennomgått med GPT fra OpenAI og egne KI-agenter. Toganimasjonen øverst i rapporten er generert ved hjelp av KI. Toget er modellert i Blender, og koden til animasjonen er skrevet med GPT fra OpenAI. Akvarellene er laget med bildemodeller. De fleste bygger på fotografier som er kreditert under «Bilder».</p>
  <p>Håkon Harnes har styrt og bearbeidet arbeidet underveis. Han har valgt problemstillingen og grepene, tatt stilling til forutsetningene, bedt om kontroller og nye beregninger der noe ikke stemte, og bestemt hva rapporten skal si. Han står ansvarlig for innholdet.</p>
  <p>Tallene regnes ut av modellen hver gang rapporten bygges, og kildene er lenket. Rapporten er ikke kvalitetssikret av Jernbanedirektoratet, Bane NOR eller andre fagmiljøer, og bør leses som et innspill, ikke som en utredning.</p>

  <h2 class="nonum">Vedlegg: reiser per sonepar</h2>
  <div class="tw"><table><thead><tr><th>Sonepar</th><th>km</th><th>Tog</th><th>Bil</th><th>Fly</th><th>Ekspress</th></tr></thead><tbody>${pairRows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>
  <p class="cap">Reiser per år, begge retninger, før kapasitetsgrensen og uten de ${k1(E.policy)} reisene fra reisepolicyen. Pil viser endring fra referansen, med dobbeltspor til Hamar, til planen.</p>

  <p class="cap">Alle beløp er i 2025-kroner der ikke annet står. Tall og figurer er beregnet med regnemodellen og trafikksimuleringen.</p>
  <h2 class="nonum" id="bilder">Bilder</h2>
  <ul class="sources imgcredits">${Object.values(IMG).map(c => `<li><b>${c.what}:</b> ${c.own ? 'illustrasjon laget for rapporten.' : `akvarell etter foto av ${c.name}.`} ${imgDetails(c)}</li>`).join('')}</ul>
</div></div>
<script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
<script>
(() => {
  const video = document.querySelector('.hero-scene video');
  if (!video || !window.IntersectionObserver || !window.matchMedia) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = matchMedia(document.querySelector('.hero-scene source').media);
  const connection = navigator.connection;
  let visible = false;
  let request = 0;
  // På Android kan et søk til start mellom to runder gi et synlig opphold.
  // Legg samme videodata etter seg selv på én tidslinje uten nye nedlastinger.
  const mime = 'video/mp4; codecs="avc1.64002A"';
  let stream = null;
  let useStream = /Android/i.test(navigator.userAgent) &&
      window.MediaSource?.isTypeSupported?.(mime) && 'body' in Response.prototype;
  function continuousLoop() {
    const source = new MediaSource();
    const url = URL.createObjectURL(source);
    const abort = new AbortController();
    const chunks = [];
    let buffer, reader, loopData, reading = false;
    const active = () => !abort.signal.aborted;
    function fail() {
      if (!active()) return;
      useStream = false;
      fallback();
      update();
    }
    async function fill() {
      if (!active() || !buffer || buffer.updating || reading) return;
      try {
        if (!loopData) {
          reading = true;
          const {value, done} = await reader.read();
          if (!active()) return;
          if (!done) {
            chunks.push(value);
            buffer.appendBuffer(value);
            return;
          }
          loopData = await new Blob(chunks).arrayBuffer();
          chunks.length = 0;
          if (!active()) return;
          if (!buffer.buffered.length) return fail();
        }
        const ranges = buffer.buffered;
        if (!ranges.length) return fail();
        const end = ranges.end(ranges.length - 1);
        if (video.currentTime - ranges.start(0) > 16) {
          buffer.remove(0, video.currentTime - 3);
        } else if (end - video.currentTime < 5) {
          buffer.timestampOffset = end;
          buffer.appendBuffer(loopData);
        }
      } catch { fail(); }
      finally { reading = false; }
    }
    source.addEventListener('sourceopen', async () => {
      try {
        const response = await fetch('img/vaalasjoe-android.mp4', {signal: abort.signal});
        if (!active()) return;
        if (!response.ok || !response.body) return fail();
        reader = response.body.getReader();
        buffer = source.addSourceBuffer(mime);
        buffer.addEventListener('error', fail);
        buffer.addEventListener('updateend', fill);
        video.addEventListener('timeupdate', fill);
        fill();
      } catch { fail(); }
    }, {once:true});
    video.src = url;
    return {fail, stop() {
      abort.abort();
      video.removeEventListener('timeupdate', fill);
      URL.revokeObjectURL(url);
    }};
  }
  function fallback() {
    ++request;
    stream?.stop();
    stream = null;
    video.classList.remove('ready');
    if (video.hasAttribute('src')) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }
  function update() {
    if (motion.matches || connection?.saveData) return fallback();
    if (!visible || document.hidden) {
      ++request;
      return video.pause();
    }
    if (!video.hasAttribute('src')) {
      if (portrait.matches && useStream) stream = continuousLoop();
      else video.src = portrait.matches ? 'img/vaalasjoe-mobil.mp4' : 'img/vaalasjoe.mp4';
    }
    const id = ++request;
    video.play().catch(() => { if (id === request) fallback(); });
  }
  video.addEventListener('playing', () => {
    if (video.hasAttribute('src') && !video.paused) video.classList.add('ready');
  });
  video.addEventListener('error', () => stream ? stream.fail() : fallback());
  portrait.addEventListener('change', () => { fallback(); update(); });
  motion.addEventListener('change', update);
  connection?.addEventListener?.('change', update);
  document.addEventListener('visibilitychange', update);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(video);
})();
if (window.katex) { document.querySelectorAll('.math').forEach(function (el) { katex.render(el.textContent, el, { displayMode: true, throwOnError: false }); }); document.querySelectorAll('.tex').forEach(function (el) { katex.render(el.textContent, el, { throwOnError: false }); }); }
var SPEED = ${JSON.stringify({ today: speedData(profToday), plan: speedData(profPlan) })};
var ROUTE_PTS = ${JSON.stringify(routeLine(ROUTE))};
var STOPS = ${JSON.stringify({ today: TT_TODAY.map(r => [r[0], STK[r[0]]]), plan: TT_PLAN.map(r => [r[0], STK[r[0]]]) })};
var TRAINPATHS = ${JSON.stringify(TRAINS.map(t => ({ k: t.kind, d: t.dir, p: t.p.map(q => [+q[0].toFixed(1), +q[1].toFixed(1)]) })))};
var MAJOR = ['Oslo S', 'Hamar', 'Lillehammer', 'Otta', 'Dombås', 'Oppdal', 'Støren', 'Trondheim S'];
var STATIONS_ALL = ${JSON.stringify(ROUTE.stations.map(st => [st.name, st.km]))};
// Kart i margen: banen i en enkel projeksjon, stasjonsnavn uten overlapp, og prikker for tog
function Minimap(svgEl, txtEl) {
  var lon = ROUTE_PTS.map(function (p) { return p[0]; }), lat = ROUTE_PTS.map(function (p) { return p[1]; });
  var k = Math.cos(61.7 * Math.PI / 180), x0 = Math.min.apply(null, lon), x1 = Math.max.apply(null, lon), y0 = Math.min.apply(null, lat), y1 = Math.max.apply(null, lat);
  var sc = Math.min(110 / ((x1 - x0) * k), 284 / (y1 - y0));
  var X = function (lo) { return 40 + (lo - x0) * k * sc; }, Y = function (la) { return 292 - (la - y0) * sc; };
  var d = ROUTE_PTS.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join('');
  var at = function (km) { for (var i = 1; i < ROUTE_PTS.length; i++) if (ROUTE_PTS[i][2] >= km) { var a = ROUTE_PTS[i - 1], b = ROUTE_PTS[i], f = (km - a[2]) / Math.max(1e-6, b[2] - a[2]); return [X(a[0] + (b[0] - a[0]) * f), Y(a[1] + (b[1] - a[1]) * f)]; } var l = ROUTE_PTS[ROUTE_PTS.length - 1]; return [X(l[0]), Y(l[1])]; };
  // Etiketter: store stasjoner først. Hver plasseres til høyre, ellers til venstre, og droppes hvis begge overlapper.
  function labels(names) {
    var boxes = [], out = '';
    var list = names.slice().sort(function (a, b) { return (MAJOR.indexOf(b[0]) > -1) - (MAJOR.indexOf(a[0]) > -1); });
    list.forEach(function (s) {
      var p = at(s[1]), major = MAJOR.indexOf(s[0]) > -1, fs = major ? 7.6 : 6, w = s[0].length * fs * 0.58, h = fs + 3, off = major ? 13 : 15;
      out += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (major ? 3 : 2) + '" fill="#fff" stroke="#222" stroke-width="1.1"/>';
      var tries = [[p[0] + off, 'start'], [p[0] - off, 'end']];
      for (var i = 0; i < tries.length; i++) {
        var tx = tries[i][0], bx = tries[i][1] === 'start' ? tx : tx - w, by = p[1] - h / 2;
        var hit = boxes.some(function (b) { return bx < b[0] + b[2] && bx + w > b[0] && by < b[1] + b[3] && by + h > b[1]; }) || bx < 0 || bx + w > 200;
        if (!hit) { boxes.push([bx, by, w, h]); out += '<line x1="' + (p[0] + (tries[i][1] === 'start' ? 4 : -4)).toFixed(1) + '" x2="' + (tx + (tries[i][1] === 'start' ? -2 : 2)).toFixed(1) + '" y1="' + p[1].toFixed(1) + '" y2="' + p[1].toFixed(1) + '" stroke="#bbb" stroke-width="0.6"/>'; out += '<text x="' + tx.toFixed(1) + '" y="' + (p[1] + fs * 0.35).toFixed(1) + '" text-anchor="' + tries[i][1] + '" style="font:' + (major ? '600 ' : '400 ') + fs + 'px Open Sans, sans-serif;fill:' + (major ? '#222' : '#777') + '">' + s[0] + '</text>'; break; }
      }
    });
    return out;
  }
  var base = function (names) { return '<path d="' + d + '" fill="none" stroke="#ABBCD1" stroke-width="3" stroke-linejoin="round"/>' + labels(names); };
  return {
    pos: function (names, km, col, label) {
      var p = km === null ? null : at(km);
      svgEl.innerHTML = base(names) + (p ? '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="6" fill="' + col + '" stroke="#fff" stroke-width="2"/>' : '');
      if (txtEl) txtEl.innerHTML = label || '';
    },
    trains: function (dots, label) {
      svgEl.innerHTML = base(MAJOR.map(function (n) { return STATIONS_ALL.filter(function (s) { return s[0] === n; })[0]; }).filter(Boolean)) +
        dots.map(function (q) { var p = at(q[0]); return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (q[2] ? 5.5 : 4) + '" fill="' + q[1] + '" stroke="#fff" stroke-width="1.5"/>'; }).join('');
      if (txtEl) txtEl.innerHTML = label || '';
    }
  };
}
var fmtClock = function (m) { m = Math.round(m); return ('0' + Math.floor(m / 60) % 24).slice(-2) + ':' + ('0' + m % 60).slice(-2); };
var fmtDur = function (m) { m = Math.round(m); return Math.floor(m / 60) + ':' + ('0' + m % 60).slice(-2); };
function posAt(p, t) { if (t < p[0][0] || t > p[p.length - 1][0]) return null; for (var i = 1; i < p.length; i++) if (t <= p[i][0]) { var a = p[i - 1], b = p[i]; return b[0] === a[0] ? a[1] : a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); } return null; }
// Fartsdiagrammet
(function () {
  var fig = document.querySelector('.speedfig'); if (!fig) return;
  var map = Minimap(fig.querySelector('.minimap svg'), fig.querySelector('.mmtxt'));
  map.pos(STOPS.plan, null, '#5E3867', 'Hold musepekeren over diagrammet for å se hvor toget er.');
  fig.querySelectorAll('.sp').forEach(function (box) {
    var ser = box.getAttribute('data-series'), data = SPEED[ser];
    var svg = box.querySelector('svg'), hov = box.querySelector('.hov'), hint = box.querySelector('.hovtxt'), lines = svg.querySelectorAll('.hx');
    var L = +hov.getAttribute('data-l'), Wd = +hov.getAttribute('data-w'), tMax = +hov.getAttribute('data-tmax'), kMax = +hov.getAttribute('data-kmax');
    svg.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, vx = vb.x + (e.clientX - r.left) / r.width * vb.width;
      var f = (vx - L) / Wd; if (f < 0 || f > 1) return;
      var mode = fig.getAttribute('data-x'), key = mode === 'km' ? function (q) { return q[0] / kMax; } : function (q) { return q[1] / tMax; };
      var best = data.reduce(function (a, q) { return Math.abs(key(q) - f) < Math.abs(key(a) - f) ? q : a; }, data[0]);
      var xx = L + key(best) * Wd;
      lines.forEach(function (l) { l.setAttribute('x1', xx); l.setAttribute('x2', xx); l.style.display = ''; });
      hint.style.display = 'block';
      hint.innerHTML = '<b>' + best[2] + ' km/t</b> · grense ' + best[3] + ' · km ' + Math.round(best[0]) + ' · ' + fmtDur(best[1]);
      map.pos(STOPS[ser], best[0], ser === 'plan' ? '#5E3867' : '#555', (ser === 'plan' ? 'Ekspressen' : 'Dagens tog') + ' ved km ' + Math.round(best[0]) + ', ' + fmtDur(best[1]) + ' etter avgang');
    });
    svg.addEventListener('mouseleave', function () { lines.forEach(function (l) { l.style.display = 'none'; }); hint.style.display = 'none'; });
  });
})();
// Rutediagrammene: alle tog på kartet ved klokkeslettet under musepekeren
document.querySelectorAll('.tt-fig').forEach(function (fig) {
  var set = fig.getAttribute('data-set'), map = Minimap(fig.querySelector('.minimap svg'), fig.querySelector('.mmtxt'));
  var trains = TRAINPATHS.filter(function (t) { return set === 'all' || t.k === 'exp'; });
  map.trains([], 'Hold musepekeren over diagrammet for å se hvor togene er.');
  var svg = fig.querySelector('figure > svg') || fig.querySelector('svg:not(.minimap svg)'), hov = fig.querySelector('.hovt');
  svg = hov.ownerSVGElement;
  var lines = svg.querySelectorAll('.hx'), L = +hov.getAttribute('data-l'), Wd = +hov.getAttribute('data-w'), ta = +hov.getAttribute('data-ta'), tb = +hov.getAttribute('data-tb');
  svg.addEventListener('mousemove', function (e) {
    var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, vx = vb.x + (e.clientX - r.left) / r.width * vb.width;
    var f = (vx - L) / Wd; if (f < 0 || f > 1) return;
    var t = ta + f * (tb - ta), xx = L + f * Wd;
    lines.forEach(function (l) { l.setAttribute('x1', xx); l.setAttribute('x2', xx); l.style.display = ''; });
    var dots = [], n = 0;
    trains.forEach(function (tr) { var km = posAt(tr.p, t); if (km === null) return; n++; dots.push([km, tr.k === 'exp' ? (tr.d === 'N' ? '#5E3867' : '#2E578B') : '#9a9a95', tr.k === 'exp']); });
    dots.sort(function (a, b) { return a[2] - b[2]; });
    map.trains(dots, '<b>' + fmtClock(t) + '</b> · ' + n + (n === 1 ? ' tog' : ' tog') + ' underveis');
  });
  svg.addEventListener('mouseleave', function () { lines.forEach(function (l) { l.style.display = 'none'; }); });
});
// Egne verktøytips for alle figurer: tittel-elementene vises ved musepekeren
(function () {
  var tip = document.createElement('div'); tip.id = 'tip'; document.body.appendChild(tip);
  document.querySelectorAll('figure svg title').forEach(function (t) {
    var el = t.parentNode; el.setAttribute('data-tip', t.textContent); t.remove(); el.style.cursor = 'default';
  });
  document.addEventListener('mousemove', function (e) {
    var el = e.target.closest && e.target.closest('[data-tip]');
    if (!el) { tip.style.display = 'none'; return; }
    tip.textContent = el.getAttribute('data-tip'); tip.style.display = 'block';
    tip.style.left = Math.min(window.innerWidth - 310, e.clientX + 12) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
  });
})();
// Innholdslisten i margen: vises etter sammendraget og markerer kapitlet du er i
(function () {
  var nav = document.querySelector('.sidetoc'), sum = document.querySelector('.summary'); if (!nav || !sum) return;
  var links = Array.prototype.slice.call(nav.querySelectorAll('a')), heads = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  function onScroll() {
    // skjul listen mens et bredt bilde (avslutningsbildet) passerer bak den
    var nr = nav.getBoundingClientRect(), under = Array.prototype.some.call(document.querySelectorAll('figure.outro'), function (f) { var r = f.getBoundingClientRect(); return r.top < nr.bottom + 24 && r.bottom > nr.top - 24; });
    nav.classList.toggle('on', sum.getBoundingClientRect().bottom < 0 && !under);
    var cur = 0; heads.forEach(function (h, i) { if (h && h.getBoundingClientRect().top < 140) cur = i; });
    links.forEach(function (a, i) { a.classList.toggle('cur', i === cur); });
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
})();
// Margnotene på smal skjerm: nummeret blir en knapp som åpner og lukker noten under seg. Bare én er åpen om gangen.
// På bred skjerm står notene i margen som før, og nummeret er bare et tall.
(function () {
  if (!window.matchMedia) return;
  var mq = window.matchMedia('screen and (max-width: 1079px)'), reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var items = [];
  Array.prototype.forEach.call(document.querySelectorAll('span.snm'), function (m, i) {
    var n = m.nextElementSibling; if (!n || !n.classList.contains('sn')) return;
    if (!n.id) n.id = 'note' + (i + 1);
    var b = document.createElement('button'); b.type = 'button'; b.className = 'snm';
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', n.id); b.setAttribute('aria-label', 'Fotnote ' + (i + 1));
    items.push({ span: m, btn: b, note: n });
  });
  function open(it) {
    items.forEach(function (o) { if (o !== it && o.btn.getAttribute('aria-expanded') === 'true') close(o); });
    it.note.classList.add('open'); it.btn.setAttribute('aria-expanded', 'true');
    it.note.style.maxHeight = reduce.matches ? 'none' : it.note.scrollHeight + 'px';
  }
  function close(it) {
    if (!reduce.matches) { it.note.style.maxHeight = it.note.scrollHeight + 'px'; void it.note.offsetHeight; }
    it.note.classList.remove('open'); it.btn.setAttribute('aria-expanded', 'false'); it.note.style.maxHeight = '';
  }
  items.forEach(function (it) {
    it.btn.addEventListener('click', function () { if (it.btn.getAttribute('aria-expanded') === 'true') close(it); else open(it); });
    // når noten er ferdig åpnet, får den vokse fritt (f.eks. ved rotasjon)
    it.note.addEventListener('transitionend', function (e) { if (e.propertyName === 'max-height' && it.note.classList.contains('open')) it.note.style.maxHeight = 'none'; });
  });
  function apply() {
    items.forEach(function (it) {
      if (mq.matches) { if (it.span.parentNode) it.span.parentNode.replaceChild(it.btn, it.span); it.note.classList.add('fold'); }
      else { if (it.btn.parentNode) { close(it); it.btn.parentNode.replaceChild(it.span, it.btn); } it.note.classList.remove('fold', 'open'); it.note.style.maxHeight = ''; }
    });
  }
  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply);
})();
// tverrsnittene og banen i margen startes samtidig, så de går i takt
window.addEventListener('load', function () { document.querySelectorAll('svg.tiltanim').forEach(function (sv) { sv.setCurrentTime(0); }); });
document.querySelectorAll('svg.tiltanim').forEach(function (sv) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { sv.pauseAnimations(); sv.setCurrentTime(5); }
});
// Figurer med mye tekst blir for små på mobil: de får en minstebredde og kan rulles sidelengs
if (window.matchMedia && window.matchMedia('(max-width: 600px)').matches) document.querySelectorAll('figure svg').forEach(function (sv) {
  var vb = sv.viewBox && sv.viewBox.baseVal; if (!vb || vb.width < 600 || sv.classList.contains('tiltanim') || sv.classList.contains('dsk') || sv.closest('.minimap, .figscroll')) return;
  if (sv.querySelectorAll('text').length < 8) return;
  var w = document.createElement('div'); w.className = 'figscroll'; sv.parentNode.insertBefore(w, sv); w.appendChild(sv);
});
// Mobil: tabeller som er bredere enn skjermen, får radnavnet over tallene (mstack), eller blir kort (mcards) hvis det ikke er nok.
// Sammenleggbare bokser åpnes et øyeblikk så tabellene i dem kan måles.
if (window.matchMedia && window.matchMedia('(max-width: 600px)').matches) (function () {
  var closed = Array.prototype.filter.call(document.querySelectorAll('details'), function (d) { return !d.open; });
  closed.forEach(function (d) { d.open = true; });
  document.querySelectorAll('.tw').forEach(function (w) {
    var t = w.querySelector('table'); if (!t || t.classList.contains('timeline') || w.scrollWidth <= w.clientWidth + 1) return;
    var hs = Array.prototype.map.call(t.querySelectorAll('thead th'), function (h) { return h.textContent.trim(); });
    if (hs.length < 3) return;
    // lange tekster i cellene blir kort; tall blir radnavn over tallene
    var long = Array.prototype.some.call(t.querySelectorAll('tbody td:not(:first-child)'), function (c) { return c.textContent.trim().length > 40; });
    t.style.setProperty('--nc', hs.length - 1); t.classList.add('mstack');
    if (long || w.scrollWidth > w.clientWidth + 1 || Array.prototype.some.call(t.querySelectorAll('td, th'), function (c) { return c.scrollWidth > c.clientWidth + 1; })) {
      t.classList.remove('mstack'); t.classList.add('mcards');
      t.querySelectorAll('tbody tr').forEach(function (tr) { Array.prototype.forEach.call(tr.children, function (td, i) { if (i > 0 && hs[i]) td.setAttribute('data-label', hs[i]); }); });
    }
  });
  closed.forEach(function (d) { d.open = false; });
})();
// kolonnenavn på cellene, brukt når tabellene stables på mobil
document.querySelectorAll('table.timeline').forEach(function (t) {
  var hs = Array.prototype.map.call(t.querySelectorAll('thead th'), function (h) { return h.textContent.trim(); });
  if (hs.length < 3) return;
  t.querySelectorAll('tbody tr').forEach(function (tr) { Array.prototype.forEach.call(tr.children, function (td, i) { if (i > 0 && hs[i]) td.setAttribute('data-label', hs[i]); }); });
});
document.querySelectorAll('.xtoggle').forEach(function (g) {
  g.addEventListener('click', function (e) {
    var x = e.target.getAttribute('data-x'); if (!x) return;
    g.closest('figure').setAttribute('data-x', x);
    g.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-x') === x); });
  });
});
</script>
`;

// Innholdsliste fra overskriftene: inline etter sammendraget og fast i venstre marg på brede skjermer
const tocItems = []; let tocPart = null;
html.replace(/<div class="part" id="(del\d)"><span>(.*?)<\/span>(.*?)<\/div>|<h2 id="([a-z]+)">(.*?)<\/h2>/g, (m, pid, pn, pt, hid, ht) => { if (pid) tocItems.push({ part: pt, id: pid }); else tocItems.push({ id: hid, t: ht.replace(/<[^>]+>/g, '') }); return m; });
const tocGroups = []; tocItems.forEach(it => { if (it.part || !tocGroups.length) tocGroups.push({ part: it.part || '', items: [] }); if (!it.part) tocGroups[tocGroups.length - 1].items.push(it); });
const tocHtml = cls => `<nav class="${cls}" aria-label="Innhold">${tocGroups.map(g => `<div class="tg">${g.part ? `<div class="tp">${g.part}</div>` : ''}<ol>${g.items.map(it => `<li><a href="#${it.id}">${it.t}</a></li>`).join('')}</ol></div>`).join('')}</nav>`;
html = html.replace('<!--TOC-->', tocHtml('toc') + tocHtml('sidetoc'));
fs.writeFileSync(path.join(ROOT, 'report/rapport.body.html'), html.replace(/(mrd\.|mill\.) kr/g, '$1\u00a0kr').replace(/([A-Za-zæøåÆØÅ])–([A-ZÆØÅ])/g, '$1\u2060–\u2060$2').replace(/(\d) %/g, '$1\u00a0%').replace(/(\d) (km\/t|mrd\.|mill\.|min\b|minutter\b|km\b|kr\b|m\b|tonn\b|år\b|t\b)/g, '$1\u00a0$2'));
console.log('skrev report/rapport.body.html', html.length, 'tegn');
if (process.env.DEBUG_LEGS) [['planen', profPlan], ['i dag', profToday]].forEach(([n, p]) => console.log(n, p.legs.map(l => `${l.from}–${l.to}: fysikk ${l.tsim.toFixed(1)}, rute ${l.tplan.toFixed(1)}`).join(' | ')));
if (process.env.DEBUG_MEETS) { console.log('møter eksp-eksp', meetsExpExp.length, 'eksp-ord', meetsExpOrd.length, 'forbi', overtakes.length, 'per ekspresstur', perRun.toFixed(1)); MEETS.forEach(m => console.log(m.type, m.a.id, m.b.id, clock(m.t), Math.round(m.km), nearestSt(m.km).name)); }
