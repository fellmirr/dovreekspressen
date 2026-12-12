//! Kommandolinje for Rust-motoren (kjøres fra railsim-rs/).
//!   railsim check <cases.json>            ankomsttider og antall fastlåste tog for scripts/verify_rust.js
//!   railsim optimize --scenario ref|plan --out F [--opts JSON] [--freight] [--robust] [--stops] [--cold] [--seeds 16]
//!                                         parallelt på alle kjerner
//!   railsim results [--n 500]             skriver ../data/sim_results.json
//!   railsim measure --in F --out F [--n 500] [--seed0 9000]
//!                                         måling over mange dager (scripts/rs_measure.js)
//!   railsim calib --opts JSON --out F [--n 80] [--seed0 500] [--a 0.6,0.7,...] [--b ...]
//!                                         andel i rute per linje mot publisert ankomst for et rutenett av skalerte
//!                                         forsinkelser (scripts/recalibrate.js)
//!   railsim sweep --spec F --out F [--n 500]    optimerer og måler hvert sporoppsett
//!   railsim distgrid --in F --out F [--n 200]   lager fordelinger til nettleseren
//!   railsim bench                         tidsmåling
use railsim::*;
use rayon::prelude::*;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc as Rc;
use std::time::Instant;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering as AtOrd};

// arbeidsenheter: simulerte dager (robuste dager i kostnaden) og konstruksjoner av ruteplanen (construct_with)
static N_DAYS: AtomicU64 = AtomicU64::new(0);
static N_CONS: AtomicU64 = AtomicU64::new(0);
static N_CAND: AtomicU64 = AtomicU64::new(0);
fn work_line() -> String { format!("arbeid: dager {} konstruksjoner {} kandidater {}", N_DAYS.load(AtOrd::Relaxed), N_CONS.load(AtOrd::Relaxed), N_CAND.load(AtOrd::Relaxed)) }
fn load_data() -> Data { let v: Value = serde_json::from_str(&std::fs::read_to_string("../site/data/sim.json").expect("sim.json")).unwrap(); Data::load(&v) }
fn arg(args: &[String], k: &str) -> Option<String> { args.iter().position(|a| a == k).and_then(|i| args.get(i + 1).cloned()) }
fn flag(args: &[String], k: &str) -> bool { args.iter().any(|a| a == k) }
fn merge(a: &Value, b: &Value) -> Value { let mut m = a.as_object().cloned().unwrap_or_default(); if let Some(o) = b.as_object() { for (k, v) in o { m.insert(k.clone(), v.clone()); } } Value::Object(m) }

// vekt for godstogenes venting og forsinkelse i optimeringen; kan settes med RAILSIM_WFREIGHT (standard 0,3)
static WFREIGHT: std::sync::OnceLock<f64> = std::sync::OnceLock::new();
fn wf() -> f64 { *WFREIGHT.get_or_init(|| std::env::var("RAILSIM_WFREIGHT").ok().and_then(|x| x.parse().ok()).unwrap_or(0.3)) }
fn w(c: Cat) -> f64 { match c { Cat::Exp => 3.0, Cat::F6 => 3.0, Cat::Night => 2.0, Cat::Re => 2.0, Cat::Reg => 2.0, Cat::Freight => wf() } }
/// Kostnad for én simulert dag: venting og forsinkelse vektet etter togslag, fastlåste tog og (valgfritt) ekstra stopp
/// Vekt på forsinkelse ved ankomst i optimeringen (standard 2). RAILSIM_WDELAY gir høyere vekt, for følsomhet med dyrere forsinkelse.
fn wdelay() -> f64 { static W: std::sync::OnceLock<f64> = std::sync::OnceLock::new(); *W.get_or_init(|| std::env::var("RAILSIM_WDELAY").ok().and_then(|x| x.parse().ok()).unwrap_or(2.0)) }
fn cost1(s: &mut SimResult, stops: bool, wr60: f64, wcat: &HashMap<String, f64>) -> f64 {
    summarize(s);
    let mut c = s.stuck.len() as f64 * 1e5;
    for t in 0..s.trains.len() {
        let d = &s.dy[t]; if d.st != St::Done { continue; }
        let tr = &s.trains[t];
        // wCat: vekter per togslag (og R60/R70 per linje), f.eks. etter reisende om bord; ellers standardvektene
        let w = |c: Cat| { if !wcat.is_empty() && c != Cat::Freight { let k = if c == Cat::Reg { tr.line.as_str() } else { c.name() }; if let Some(x) = wcat.get(&tr.id).or_else(|| wcat.get(k)) { return *x; } } if tr.line == "R60" { wr60 } else { w(c) } };
        c += w(tr.cat) * (d.wait_min + wdelay() * d.arr_delay.max(0.0));
        // planlagt reisetid for persontog: et opphold som er bakt inn i ruteplanen, er like ille for de reisende som venting
        if tr.cat != Cat::Freight { if let Some(ra) = tr.arr_ref { c += w(tr.cat) * (ra - tr.dep0 - js_sched(tr)).max(0.0); } }
        if stops && tr.cat != Cat::Freight { c += w(tr.cat) * 4.0 * d.waits.iter().filter(|x| tr.stop_at[x.node].is_none()).count() as f64; }
    }
    c
}
/// grunnrutetid (før konstruert ruteplan): siste ankomst minus avgang i rutetidene toget ble bygd fra, uten addDwell;
/// for mønstertogene (RE10, R70) fra mønsterets relative tider. Gjelder alle persontog, også mønstertogene.
fn js_sched(tr: &Train) -> f64 { tr.planned_min }
#[allow(dead_code)]
fn cost(d: &Data, o: &Opt, robust: bool, stops: bool, seeds: usize, wr60: f64, wcat: &HashMap<String, f64>) -> f64 {
    let i = build_infra(d, o);
    if robust {
        let tt = Rc::new(construct(d, o)); let gap = tt.gap; let mut c = 0.0;
        // togene avhenger ikke av frø og forsinkelser: bygg dem én gang og del dem mellom dagene
        let mut o2 = o.clone(); o2.timetable = Some(tt.clone()); o2.random = Some(delay_default()); let trs = Rc::new(build_trains(d, &i, &o2));
        for sd in 1..=seeds { o2.seed = 300.0 + sd as f64; let mut s = simulate_with(&i, trs.clone(), &o2); c += cost1(&mut s, stops, wr60, wcat); }
        c / seeds as f64 + 50.0 * (gap - 1.0).max(0.0)
    } else { let mut s = simulate_with(&i, build_trains(d, &i, o), o); cost1(&mut s, stops, wr60, wcat) }
}
/// Sparegrense for avbrutte kandidater: en kandidat avbrytes bare når en nedre grense for kostnaden er sikkert over terskelen
/// (terskelen er beste kostnad da kandidatene ble satt i gang; en kandidat velges bare om den er under beste − 1e-9).
/// Margen 1e-6 dekker avrundingsfeil i delsummen (≈1e-11 ved kostnader rundt 1e4).
const PRUNE_EPS: f64 = 1e-6;
/// Som cost, men med ferdig bygd infrastruktur (build_infra avhenger ikke av reg/shift), tog bygd én gang for alle frøene,
/// frøene parallelt, og avbrudd: Ok(kostnad) er nøyaktig samme tall som cost; Err(nedre grense) betyr at kostnaden sikkert er
/// over thr + PRUNE_EPS, så kandidaten ikke kan velges. Alle kostnadsledd er ikke-negative, så delsummen er en nedre grense.
fn cost_b(d: &Data, i: &Infra, o: &Opt, robust: bool, stops: bool, seeds: usize, wr60: f64, wcat: &HashMap<String, f64>, thr: f64) -> Result<f64, f64> {
    if !robust { let mut s = simulate_with(i, build_trains(d, i, o), o); return Ok(cost1(&mut s, stops, wr60, wcat)); }
    N_CAND.fetch_add(1, AtOrd::Relaxed); N_CONS.fetch_add(1, AtOrd::Relaxed);
    let tt = Rc::new(construct_with(d, i, o)); let gap = tt.gap;
    let pen = 50.0 * (gap - 1.0).max(0.0);
    let lim = thr + PRUNE_EPS;
    if pen > lim { return Err(pen); }
    let mut o2 = o.clone(); o2.timetable = Some(tt); o2.random = Some(delay_default());
    let trains = build_trains(d, i, &o2);   // avhenger ikke av frøet
    let part = AtomicU64::new(0f64.to_bits()); let stop = AtomicBool::new(false);
    let per: Vec<Option<f64>> = (1..=seeds).into_par_iter().map(|sd| {
        if stop.load(AtOrd::Relaxed) { return None; }
        let mut o3 = o2.clone(); o3.seed = 300.0 + sd as f64;
        N_DAYS.fetch_add(1, AtOrd::Relaxed);
        let mut s = simulate_with(i, trains.clone(), &o3); let c = cost1(&mut s, stops, wr60, wcat);
        let mut cur = part.load(AtOrd::Relaxed);
        loop { let nv = f64::from_bits(cur) + c; match part.compare_exchange_weak(cur, nv.to_bits(), AtOrd::Relaxed, AtOrd::Relaxed) { Ok(_) => { if nv / seeds as f64 + pen > lim { stop.store(true, AtOrd::Relaxed); } break; } Err(x) => cur = x } }
        Some(c)
    }).collect();
    // et frø ble hoppet over bare etter at delsummen (som bare vokser) gikk over grensen
    if per.iter().any(|x| x.is_none()) { return Err(f64::from_bits(part.load(AtOrd::Relaxed)) / seeds as f64 + pen); }
    let mut c = 0.0; for x in per { c += x.unwrap(); }   // samme rekkefølge som i cost
    Ok(c / seeds as f64 + pen)
}
/// Racing (--race Z): kandidaten simuleres i trinn (4, 8, 16 frø) med de samme frøene som den beste kjente (felles tilfeldige tall).
/// Etter hvert trinn sammenlignes kostnaden per frø parvis med den beste; er kandidaten sikkert dårligere (snittforskjell − Z·standardfeil > 0),
/// forkastes den uten flere dager. Uten --race vurderes alle frøene med cost_b.
static RACE_Z: std::sync::OnceLock<f64> = std::sync::OnceLock::new();
static RACE_K0: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
static REG_WIN: std::sync::OnceLock<i64> = std::sync::OnceLock::new();
fn reg_win() -> i64 { *REG_WIN.get_or_init(|| 0) }
fn race_z() -> f64 { *RACE_Z.get_or_init(|| f64::INFINITY) }
/// kostnad per frø (i frørekkefølge) og straffen for gap, for den beste kjente kandidaten
type Inc = Rc<(Vec<f64>, f64)>;
fn cost_race(d: &Data, i: &Infra, o: &Opt, stops: bool, seeds: usize, wr60: f64, wcat: &HashMap<String, f64>, thr: f64, inc: Option<&Inc>, z: f64) -> Result<(f64, Inc), f64> {
    N_CAND.fetch_add(1, AtOrd::Relaxed); N_CONS.fetch_add(1, AtOrd::Relaxed);
    let tt = Rc::new(construct_with(d, i, o)); let gap = tt.gap;
    let pen = 50.0 * (gap - 1.0).max(0.0);
    let lim = thr + PRUNE_EPS;
    if pen > lim { return Err(pen); }
    let mut o2 = o.clone(); o2.timetable = Some(tt); o2.random = Some(delay_default());
    let trains = Rc::new(build_trains(d, i, &o2));
    let mut ks = vec![]; let mut k = (*RACE_K0.get_or_init(|| 4)).max(2); while k < seeds { ks.push(k); k *= 2; } ks.push(seeds);
    let mut per: Vec<f64> = Vec::with_capacity(seeds); let mut from = 0;
    for &k in &ks {
        let new: Vec<f64> = (from + 1..=k).into_par_iter().map(|sd| {
            N_DAYS.fetch_add(1, AtOrd::Relaxed);
            let mut o3 = o2.clone(); o3.seed = 300.0 + sd as f64;
            let mut s = simulate_with(i, trains.clone(), &o3); cost1(&mut s, stops, wr60, wcat)
        }).collect();
        per.extend(new); from = k;
        let mut part = 0.0; for x in &per { part += *x; }   // samme rekkefølge som i cost
        if part / seeds as f64 + pen > lim { return Err(part / seeds as f64 + pen); }   // sikker grense, som i cost_b
        if k < seeds { if let Some(inc) = inc {
            let dd: Vec<f64> = per.iter().zip(&inc.0).map(|(a, b)| a - b).collect(); let n = dd.len() as f64;
            let m = dd.iter().sum::<f64>() / n; let sd = (dd.iter().map(|x| (x - m).powi(2)).sum::<f64>() / (n - 1.0)).sqrt();
            // forventet forskjell i full kostnad (snitt over frøene + straff); forkast når den sikkert er positiv
            if m + pen - inc.1 - z * sd / n.sqrt() > 0.0 { return Err(thr + 2.0 * PRUNE_EPS); }
        } }
    }
    let mut c = 0.0; for x in &per { c += *x; }
    Ok((c / seeds as f64 + pen, Rc::new((per, pen))))
}
#[derive(Clone)]
enum Memo { Exact(f64, Option<Inc>), Lb(f64) }
type MemoMap = Mutex<HashMap<Vec<(bool, String, u64)>, Memo>>;
fn memo_key(o: &Opt) -> Vec<(bool, String, u64)> {
    let mut k: Vec<(bool, String, u64)> = o.reg.iter().map(|(a, v)| (false, a.clone(), v.to_bits())).chain(o.shift.iter().map(|(a, v)| (true, a.clone(), v.to_bits()))).collect();
    k.sort(); k
}
fn same_map(a: &HashMap<String, f64>, b: &HashMap<String, f64>) -> bool { a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).map_or(false, |x| x.to_bits() == v.to_bits())) }

/// Robust søk etter minutter for regiontogene og flytting av F6, nattog, ekspress og gods
/// Flere oppstarter: optimer fra startpunktet og fra tilfeldige minutter, behold den med lavest kostnad.
/// Søket finner lokale optimum; ulike startpunkter kan gi 1–2 prosentpoeng forskjell i punktlighet.
fn tune(d: &Data, sc: &str, extra: &Value, freight: bool, robust: bool, stops: bool, seeds: usize, start: Option<&Value>, quiet: bool, restarts: usize, rseed: u32) -> (HashMap<String, f64>, HashMap<String, f64>, f64) {
    let memo: MemoMap = Mutex::new(HashMap::new());   // samme base-valg for alle oppstartene
    let mut best = tune1(d, sc, extra, freight, robust, stops, seeds, start, quiet, &memo);
    let mut rng = Rng::new(rseed);
    for r in 1..restarts {
        let st = json!({ "reg": { "reN": (rng.next() * 60.0).floor(), "reS": (rng.next() * 60.0).floor(), "regN": (rng.next() * 60.0).floor(), "regS": (rng.next() * 60.0).floor() }, "shift": {} });
        let res = tune1(d, sc, extra, freight, robust, stops, seeds, Some(&st), true, &memo);
        if !quiet { eprintln!("  oppstart {}: kostnad {:.0} (beste {:.0})", r + 1, res.2, best.2); }
        if res.2 < best.2 { best = res; }
    }
    best
}
fn tune1(d: &Data, sc: &str, extra: &Value, freight: bool, robust: bool, stops: bool, seeds: usize, start: Option<&Value>, quiet: bool, memo: &MemoMap) -> (HashMap<String, f64>, HashMap<String, f64>, f64) {
    let base = merge(&json!({ "scenario": sc, "planLoops": sc == "plan", "priority": true, "freightPairs": 7, "freightLen": 600 }), extra);
    let mut reg: HashMap<String, f64> = ["reN", "reS", "regN", "regS"].iter().map(|k| (k.to_string(), 0.0)).collect();
    let mut shift: HashMap<String, f64> = HashMap::new();
    if let Some(v) = start { if let Some(o) = v["reg"].as_object() { for (k, x) in o { reg.insert(k.clone(), x.as_f64().unwrap()); } } if let Some(o) = v["shift"].as_object() { for (k, x) in o { shift.insert(k.clone(), x.as_f64().unwrap()); } } }
    // perturb: iterert lokalt søk. Forstyrr startpunktet litt (en tredel av flyttingene ±5–15 min, regionminuttene ±0–4), så søket kan komme ut av et lokalt optimum
    if let Some(ps) = extra["perturb"].as_u64() {
        let mut rg = Rng::new(ps as u32);
        // fast rekkefølge: HashMap har tilfeldig rekkefølge per prosess, så forstyrrelsen ville havnet på ulike nøkler fra kjøring til kjøring
        let mut rkeys: Vec<String> = reg.keys().cloned().collect(); rkeys.sort();
        for rk in rkeys { let v = reg.get_mut(&rk).unwrap(); if extra["perturbSmall"].as_bool().unwrap_or(false) && rg.next() < 0.5 { continue; } *v = (*v + ((rg.next() * 9.0).floor() - 4.0)).rem_euclid(60.0); }
        let mut keys: Vec<String> = shift.keys().cloned().collect(); keys.sort();
        let small = extra["perturbSmall"].as_bool().unwrap_or(false);   // små forstyrrelser: 15 % av togene ±2–5 min
        for k in keys { if rg.next() < if small { 0.15 } else { 0.33 } { let dv = if small { 2.0 + (rg.next() * 4.0).floor() } else { 5.0 + (rg.next() * 11.0).floor() } * if rg.next() < 0.5 { -1.0 } else { 1.0 }; let x = shift[&k] + dv; shift.insert(k, x); } }
    }
    let all_f6 = extra["allF6"].as_bool().unwrap_or(false);
    let keep: Vec<String> = extra["keepF6"].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    let exp4 = base["exp4"].as_bool().unwrap_or(false);   // sovende tog (opt4) flyttes bare når de kjører
    let movable: Vec<String> = d.trains.iter().filter(|t| !t.opt4 || exp4).filter(|t| (t.cat == Cat::F6 && (sc != "plan" || (if keep.is_empty() { t.keep_in_plan } else { keep.contains(&t.id) }) || all_f6)) || t.cat == Cat::Night || (t.cat == Cat::Exp && sc == "plan") || (freight && t.cat == Cat::Freight) || (extra["moveR60"].as_bool().unwrap_or(false) && t.line == "R60")).map(|t| t.id.clone()).collect();
    // optWide: flytt i trinn fra der toget står, med vide grenser. expTakt: alle ekspresser i samme retning får samme minutt i timen.
    let wide = extra["optWide"].as_bool() != Some(false);   // standard
    let takt = extra["expTakt"].as_bool().unwrap_or(false) && sc == "plan";
    let exp_min = |id: &str| -> f64 { let hm = id.rsplit(' ').next().unwrap(); let p: Vec<f64> = hm.split(':').map(|x| x.parse().unwrap()).collect(); p[1] };
    let mut tk: HashMap<String, f64> = [("N".to_string(), -1.0), ("S".to_string(), -1.0)].into_iter().collect();   // -1: ikke satt
    // i dag: bare godstogene kan flyttes (persontogene følger Enturs ruteplan)
    let movable: Vec<String> = if sc == "today" { d.trains.iter().filter(|t| t.cat == Cat::Freight).map(|t| t.id.clone()).collect() } else { movable };
    let movable: Vec<String> = if takt { movable.into_iter().filter(|id| !id.starts_with("Ekspress")).collect() } else { movable };
    let exp_ids: Vec<String> = d.trains.iter().filter(|t| t.cat == Cat::Exp && (!t.opt4 || exp4)).map(|t| t.id.clone()).collect();
    let base_opt = Opt::from_json(&merge(&base, &json!({ "reg": {}, "shift": {} })));
    let infra = build_infra(d, &base_opt);   // avhenger bare av infrastrukturvalgene, ikke av reg/shift
    let mk = |reg: &HashMap<String, f64>, shift: &HashMap<String, f64>, tk: &HashMap<String, f64>| -> Opt {
        let mut sh = shift.clone();
        if takt { for id in &exp_ids { let side = if id.contains("Oslo S") { "N" } else { "S" }; let m = tk[side]; if m >= 0.0 { let dlt = (m - exp_min(id)).rem_euclid(60.0); sh.insert(id.clone(), if dlt >= 30.0 { dlt - 60.0 } else { dlt }); } } }
        // samme som Opt::from_json(&merge(&base, &json!({ "reg": reg, "shift": sh }))), uten omveien om JSON
        let mut o = base_opt.clone(); o.reg = reg.clone(); o.shift = sh; o
    };
    let wr60 = extra["wR60"].as_f64().unwrap_or(2.0);
    let wcat: HashMap<String, f64> = extra["wCat"].as_object().map(|m| m.iter().filter_map(|(k, v)| v.as_f64().map(|x| (k.clone(), x))).collect()).unwrap_or_default();
    // eval_many: kostnad for hver kandidat, eller None når kandidaten sikkert er over thr (kan ikke velges). Kjente kandidater hentes fra memo.
    // cur: den beste kjente kandidaten (den kostnaden thr hører til); racing sammenligner med dens kostnad per frø
    let z = race_z(); let racing = robust && z.is_finite();
    let eval_many = |list: Vec<Opt>, thr: f64, cur: Option<&Opt>| -> Vec<Option<f64>> {
        let keys: Vec<_> = list.iter().map(memo_key).collect();
        let (known, inc): (Vec<Option<Memo>>, Option<Inc>) = { let m = memo.lock().unwrap();
            let inc = cur.and_then(|o| match m.get(&memo_key(o)) { Some(Memo::Exact(_, Some(v))) => Some(v.clone()), _ => None });
            (keys.iter().map(|k| m.get(k).cloned()).collect(), inc) };
        let res: Vec<Result<(f64, Option<Inc>), f64>> = list.par_iter().zip(known.par_iter()).map(|(o, kn)| match kn {
            Some(Memo::Exact(c, v)) if !racing || v.is_some() => Ok((*c, v.clone())),
            Some(Memo::Lb(lb)) if *lb > thr + PRUNE_EPS => Err(*lb),
            _ => if racing { cost_race(d, &infra, o, stops, seeds, wr60, &wcat, thr, inc.as_ref(), z).map(|(c, v)| (c, Some(v))) } else { cost_b(d, &infra, o, robust, stops, seeds, wr60, &wcat, thr).map(|c| (c, None)) },
        }).collect();
        let mut m = memo.lock().unwrap();
        for (k, r) in keys.into_iter().zip(&res) { match r { Ok((c, v)) => { m.insert(k, Memo::Exact(*c, v.clone())); } Err(lb) => { if !matches!(m.get(&k), Some(Memo::Exact(..))) { m.insert(k, Memo::Lb(*lb)); } } } }
        res.into_iter().map(|r| r.ok().map(|x| x.0)).collect()
    };
    let t0 = Instant::now();
    if takt { for id in &exp_ids { shift.remove(id); } }
    let mut best = eval_many(vec![mk(&reg, &shift, &tk)], f64::INFINITY, None)[0].unwrap();
    // Tilleggsanalysene kan finjustere en ferdig optimert ruteplan lokalt.
    let local = extra["localSearch"].as_bool().unwrap_or(false);
    for round in 0..(if local { 2 } else if wide { 6 } else { 3 }) {
        let before = best;
        for k in ["reN", "reS", "regN", "regS"] {
            if sc == "today" { break; }
            // --reg-win W: fra andre runde prøves bare minuttene innenfor ±W av dagens (første runde: alle 60)
            let win = reg_win(); let cur = reg[k] as i64;
            let vals: Vec<f64> = if (local || round > 0) && win > 0 && win < 30 { let mut v: Vec<i64> = (-win..=win).map(|d| (cur + d).rem_euclid(60)).collect(); v.sort(); v.into_iter().map(|x| x as f64).collect() } else { (0..60).map(|v| v as f64).collect() };
            let cs = eval_many(vals.iter().map(|&v| { let mut r2 = reg.clone(); r2.insert(k.into(), v); mk(&r2, &shift, &tk) }).collect(), best, Some(&mk(&reg, &shift, &tk)));
            for (ix, c) in cs.iter().enumerate() { if let Some(c) = c { if *c < best - 1e-9 { best = *c; reg.insert(k.into(), vals[ix]); } } }
        }
        if takt { for k in ["N", "S"] {
            let cs = eval_many((0..60).map(|v| { let mut t2 = tk.clone(); t2.insert(k.into(), v as f64); mk(&reg, &shift, &t2) }).collect(), best, Some(&mk(&reg, &shift, &tk)));
            for (v, c) in cs.iter().enumerate() { if let Some(c) = c { if *c < best - 1e-9 { best = *c; tk.insert(k.into(), v as f64); } } }
        } }
        // moveRE: RE10-avgangene til og fra Lillehammer kan også flyttes enkeltvis (±10 min), rundt ekspressen. Id-ene følger minuttene i mønsteret.
        let mut round_ids = movable.clone();
        if extra["moveRE"].as_bool().unwrap_or(false) {
            let o = mk(&reg, &shift, &tk); let inf = build_infra(d, &o);
            for t in build_trains(d, &inf, &o) { if t.line == "RE10" && t.seq.iter().any(|&r| inf.rn(r).name == "Lillehammer") { round_ids.push(t.id.clone()); } }
        }
        // Togene prøves etter tur. For å fylle kjernene beregnes kandidatene for flere tog samtidig ut fra samme shift
        // (spekulativt); så snart et tog faktisk flyttes, er beregningene for de neste ugyldige og tas på nytt.
        let steps_of = |id: &String, shift: &HashMap<String, f64>| -> Vec<f64> {
            let cur = shift.get(id).cloned().unwrap_or(0.0);
            if wide {
                    let wider = extra["optWider"].as_bool().unwrap_or(false);   // optWider: ekspressen ±60 min, F6 og nattog ±90 min
                    let (rel, lim): (Vec<f64>, f64) = if id.starts_with("RE10") { (vec![-5., -2., -1., 1., 2., 5.], 10.) } else if id.starts_with("R60") { (vec![-5., -2., -1., 1., 2., 5.], 10.) } else if id.starts_with("Ekspress") { (vec![-8., -4., -2., -1., 1., 2., 4., 8.], if wider { 60. } else { 30. }) } else if id.starts_with("Godstog") { (vec![-40., -20., -10., -5., 5., 10., 20., 40.], if extra["freightWide"].as_bool().unwrap_or(false) { 240. } else { 90. }) } else { (vec![-10., -5., -2., 2., 5., 10.], if wider { 90. } else { 40. }) };
                    rel.iter().map(|r| cur + r).filter(|v| v.abs() <= lim).collect()
                } else if id.starts_with("Ekspress") { vec![-6., -4., -2., 0., 2., 4., 6.] } else if id.starts_with("Godstog") { vec![-60., -40., -20., -10., 0., 10., 20., 40., 60.] } else { vec![-20., -15., -10., -5., 0., 5., 10., 15., 20.] }
        };
        // Spekulasjonen styres av hvor mange tog på rad som ikke ble flyttet: etter en flytting prøves bare ett tog om gangen.
        let wide_target = 3 * rayon::current_num_threads();
        let mut streak = 0usize;
        let mut j = 0;
        while j < round_ids.len() {
            let snap = shift.clone();
            let mut batch: Vec<(usize, Vec<f64>)> = vec![]; let mut ncand = 0;
            let mut m = j; while m < round_ids.len() && (batch.is_empty() || (streak >= 2 && ncand < wide_target)) { let st = steps_of(&round_ids[m], &snap); ncand += st.len(); batch.push((m, st)); m += 1; }
            let opts: Vec<Opt> = batch.iter().flat_map(|(m, st)| { let id = &round_ids[*m]; let (reg, snap, tk) = (&reg, &snap, &tk); st.iter().map(move |dv| { let mut s2 = snap.clone(); s2.insert(id.clone(), *dv); mk(reg, &s2, tk) }) }).collect();
            let all = eval_many(opts, best, Some(&mk(&reg, &shift, &tk)));
            let mut off = 0;
            for (m, steps) in &batch {
                if !same_map(&shift, &snap) { break; }
                let id = &round_ids[*m]; let cs = &all[off..off + steps.len()]; off += steps.len();
                let cur = shift.get(id).cloned().unwrap_or(0.0);
                let mut bv = cur;
                for (ix, c) in cs.iter().enumerate() { if let Some(c) = c { if *c < best - 1e-9 { best = *c; bv = steps[ix]; } } }
                if bv != 0.0 { shift.insert(id.clone(), bv); } else { shift.remove(id); }
                if same_map(&shift, &snap) { streak += 1; } else { streak = 0; }
                j = *m + 1;
            }
        }
        // pairSearch: flytt hver ekspress og hvert F6/nattog samtidig (rutenett), så møtet kan flyttes til et bedre kryssingsspor
        if extra["pairSearch"].as_bool().unwrap_or(false) && sc == "plan" && !takt {
            let exps: Vec<String> = movable.iter().filter(|id| id.starts_with("Ekspress")).cloned().collect();
            let f6s: Vec<String> = movable.iter().filter(|id| id.starts_with("F6")).cloned().collect();
            for e in &exps { for f in &f6s {
                let ge: Vec<f64> = (-7..=7).map(|k| k as f64 * 4.0).collect(); let gf: Vec<f64> = (-8..=8).map(|k| k as f64 * 5.0).collect();
                let pts: Vec<(f64, f64)> = ge.iter().flat_map(|a| gf.iter().map(move |b| (*a, *b))).collect();
                let cs = eval_many(pts.iter().map(|(a, b)| { let mut s2 = shift.clone(); s2.insert(e.clone(), *a); s2.insert(f.clone(), *b); mk(&reg, &s2, &tk) }).collect(), best, Some(&mk(&reg, &shift, &tk)));
                let mut bi = None; for (ix, c) in cs.iter().enumerate() { if let Some(c) = c { if *c < best - 1e-9 { best = *c; bi = Some(ix); } } }
                if let Some(ix) = bi { let (a, b) = pts[ix]; for (id, v) in [(e, a), (f, b)] { if v != 0.0 { shift.insert(id.clone(), v); } else { shift.remove(id); } } if !quiet { eprintln!("  par {} / {}: {} / {} min, kostnad {:.0}", e, f, a, b, best); } }
            } }
        }
        if !quiet { eprintln!("{} runde {} kostnad {:.0} ({:.0} s) {}", sc, round + 1, best, t0.elapsed().as_secs_f64(), work_line()); }
        if best >= before - 1.0 { break; }
    }
    if takt { shift = mk(&reg, &shift, &tk).shift; if !quiet { eprintln!("takt: ekspressen fra Oslo minutt {}, fra Trondheim minutt {}", tk["N"], tk["S"]); } }
    (reg, shift, best)
}
fn tuned_json(reg: &HashMap<String, f64>, shift: &HashMap<String, f64>, extra: &Value) -> Value {
    let reg_sorted: serde_json::Map<String, Value> = ["reN", "reS", "regN", "regS"].iter().map(|k| (k.to_string(), json!(reg[*k]))).collect();
    json!({ "reg": reg_sorted, "shift": shift, "opts": extra })
}
fn optimize(d: &Data, args: &[String]) {
    let sc = arg(args, "--scenario").unwrap_or("plan".into());
    let out = arg(args, "--out").expect("--out");
    let extra: Value = serde_json::from_str(&arg(args, "--opts").unwrap_or("{}".into())).unwrap();
    let seeds: usize = arg(args, "--seeds").map(|x| x.parse().unwrap()).unwrap_or(16);
    // --start F: varm start fra ruteplanen i F (ellers site/data/sim_tuned.json); --cold: tilfeldige minutter
    let sfile = arg(args, "--start").unwrap_or("../site/data/sim_tuned.json".into());
    let start: Option<Value> = if flag(args, "--cold") { None } else { std::fs::read_to_string(&sfile).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).map(|v| v[&sc].clone()) };
    let t0 = Instant::now();
    let restarts: usize = arg(args, "--restarts").map(|x| x.parse().unwrap()).unwrap_or(1);
    let rseed: u32 = arg(args, "--rseed").map(|x| x.parse().unwrap()).unwrap_or(12345);   // frø for startpunktene
    if let Some(z) = arg(args, "--race") { RACE_Z.set(z.parse().unwrap()).ok(); }
    if let Some(w) = arg(args, "--reg-win") { REG_WIN.set(w.parse().unwrap()).ok(); }
    if let Some(k) = arg(args, "--race-k0") { RACE_K0.set(k.parse().unwrap()).ok(); }
    let (reg, shift, best) = tune(d, &sc, &extra, flag(args, "--freight"), flag(args, "--robust"), flag(args, "--stops"), seeds, start.as_ref(), false, restarts, rseed);
    let mut outv: Value = std::fs::read_to_string(&out).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(json!({}));
    outv["note"] = json!("Generert av railsim-rs (optimize). reg: minutt for regiontogene; shift: minutter F6/nattog/ekspress/godstog er flyttet; opts: infrastrukturen ruteplanen er optimert for.");
    outv[&sc] = tuned_json(&reg, &shift, &extra);
    std::fs::write(&out, serde_json::to_string_pretty(&outv).unwrap()).unwrap();
    println!("{} ferdig på {:.1} s, kostnad {:.0}", sc, t0.elapsed().as_secs_f64(), best);
    println!("{}", work_line());
}

/// Fullfaktoriell kjøring: optimer og evaluer hver variant (planen), med referanse per sporoppsett
fn sweep(d: &Data, args: &[String]) {
    let spec: Value = serde_json::from_str(&std::fs::read_to_string(arg(args, "--spec").expect("--spec")).unwrap()).unwrap();
    let out = arg(args, "--out").expect("--out"); let n: usize = arg(args, "--n").map(|x| x.parse().unwrap()).unwrap_or(500);
    let restarts: usize = arg(args, "--restarts").map(|x| x.parse().unwrap()).unwrap_or(1);
    // --start F: start optimeringen fra ruteplanene i F (ref og plan) i stedet for kaldt, så forskjellen mellom variantene mest skyldes tiltaket
    let startv: Option<Value> = arg(args, "--start").and_then(|f| std::fs::read_to_string(f).ok()).and_then(|s| serde_json::from_str(&s).ok());
    let base_opts: Value = serde_json::from_str(&arg(args, "--base").unwrap_or("{}".into())).unwrap();
    let e = json!({}); let t0 = Instant::now();
    let mut refs: HashMap<String, (Value, f64, Vec<f64>, Value)> = HashMap::new();
    let mut rows = vec![];
    for v in spec.as_array().unwrap() {
        let name = v["name"].as_str().unwrap(); let plan = &v["plan"]; let infra_m = merge(&base_opts, &v["infra"]); let infra = &infra_m;
        let key = infra.to_string();
        if !refs.contains_key(&key) {
            let (rg, sh, _) = tune(d, "ref", infra, true, true, true, 16, startv.as_ref().map(|s| &s["ref"]), true, restarts, 12345);
            let o = Opt::from_json(&merge(&merge(&json!({ "scenario": "ref", "planLoops": false, "freightPairs": 7, "freightLen": 600, "priority": true }), infra), &json!({ "reg": rg, "shift": sh })));
            let r = run_variant(d, &o, n, &e);
            refs.insert(key.clone(), (tuned_json(&rg, &sh, infra), r.pax, r.daily.clone(), json!(r.cats.iter().map(|(k, v)| (k.to_string(), json!(v.1))).collect::<serde_json::Map<String, Value>>()) ));
        }
        let pe = merge(infra, plan);
        let (rg, sh, _) = tune(d, "plan", &pe, true, true, true, 16, startv.as_ref().map(|s| &s["plan"]), true, restarts, 12345);
        let o = Opt::from_json(&merge(&merge(&json!({ "scenario": "plan", "planLoops": true, "freightPairs": 7, "freightLen": 600, "priority": true }), &pe), &json!({ "reg": rg, "shift": sh })));
        let r = run_variant(d, &o, n, &e);
        let rf = &refs[&key];
        let dd: Vec<f64> = rf.2.iter().zip(&r.daily).map(|(a, b)| b - a).collect(); let mean = dd.iter().sum::<f64>() / dd.len() as f64;
        let sdv = (dd.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / (dd.len() - 1) as f64).sqrt() / (dd.len() as f64).sqrt();
        let c = |k: &str| r.cats.get(k).map(|x| x.0).unwrap_or(f64::NAN);
        eprintln!("{:48} persontog {:.1} (ref {:.1}, {:+.1} ± {:.1}) ekspress {:.0} F6 {:.0} RE10 {:.0} R70 {:.0} gods {:.0} gap {:.1}  [{:.0} s]", name, r.pax * 100.0, rf.1 * 100.0, mean * 100.0, 1.96 * sdv * 100.0, c("exp") * 100.0, c("f6") * 100.0, c("re") * 100.0, c("reg") * 100.0, c("freight") * 100.0, r.gap, t0.elapsed().as_secs_f64());
        rows.push(json!({ "name": name, "plan": plan, "infra": infra, "pax": r.pax, "ref": rf.1, "diff": mean, "ci95": 1.96 * sdv, "cats": r.cats.iter().map(|(k, v)| (k.to_string(), json!(v.0))).collect::<serde_json::Map<String, Value>>(), "delay": r.cats.iter().map(|(k, v)| (k.to_string(), json!(v.1))).collect::<serde_json::Map<String, Value>>(), "refDelay": rf.3.clone(), "expTime": r.exp_time, "f6Time": r.f6_time, "gap": r.gap, "tuned": tuned_json(&rg, &sh, &pe), "refTuned": rf.0 }));
        std::fs::write(&out, serde_json::to_string_pretty(&Value::Array(rows.clone())).unwrap()).unwrap();
    }
    println!("ferdig: {} varianter på {:.0} s", rows.len(), t0.elapsed().as_secs_f64());
}

// ---------------------------------------------------------------- resultater til rapporten
struct Run { pax: f64, daily: Vec<f64>, gap: f64, stuck: usize, cats: HashMap<&'static str, (f64, f64)>, exp_time: Option<f64>, f6_time: Option<f64>, hot: Vec<(String, f64)> }
fn is_pax(c: Cat) -> bool { c != Cat::Freight }
fn run_variant(d: &Data, o: &Opt, n: usize, rnd: &Value) -> Run {
    let tt = Rc::new(construct(d, o)); let i = build_infra(d, o);
    let mut o0 = o.clone(); o0.timetable = Some(tt.clone());
    let trs = Rc::new(build_trains(d, &i, &o0));   // samme tog alle dager (build_trains leser ikke random/seed)
    let det = simulate_with(&i, trs.clone(), &o0);
    let avg = |c: Cat| -> Option<f64> { let v: Vec<f64> = (0..det.trains.len()).filter(|&t| det.trains[t].cat == c && det.dy[t].st == St::Done).filter_map(|t| det.trains[t].arr_ref.map(|a| a - det.trains[t].dep0)).collect(); if v.is_empty() { None } else { Some(v.iter().sum::<f64>() / v.len() as f64) } };
    let (exp_time, f6_time) = (avg(Cat::Exp), avg(Cat::F6));
    let days: Vec<(Vec<(Cat, bool, f64, bool)>, f64, usize, Vec<f64>)> = (1..=n).into_par_iter().map(|s| {
        let mut o2 = o.clone(); o2.timetable = Some(tt.clone()); o2.random = Some(delay_with(rnd)); o2.seed = 9000.0 + s as f64;
        let mut r = simulate_with(&i, trs.clone(), &o2); summarize(&mut r);
        let rows: Vec<(Cat, bool, f64, bool)> = (0..r.trains.len()).map(|t| (r.trains[t].cat, r.dy[t].st == St::Done, r.dy[t].arr_delay, r.dy[t].arr_delay < r.trains[t].t.punct)).collect();
        let (mut dn, mut dp) = (0, 0); for (c, done, ad, ok) in &rows { if is_pax(*c) && (*done || ad.is_infinite()) { dn += 1; if *ok { dp += 1; } } }
        (rows, dp as f64 / dn as f64, r.stuck.len(), r.node_wait_pax.clone())
    }).collect();
    let mut cats: HashMap<&'static str, (f64, f64, f64)> = HashMap::new(); let (mut pn, mut pp, mut stuck) = (0.0, 0.0, 0);
    let mut wait = vec![0.0; i.res.len()]; let mut daily = vec![];
    for (rows, dpx, st, nw) in &days {
        stuck += st; daily.push(*dpx);
        for (r, x) in nw.iter().enumerate() { wait[r] += x / n as f64; }
        // tog som står fast, telles som ikke i rute, både her og i den daglige andelen
        for (c, done, ad, ok) in rows { if !done && !ad.is_infinite() { continue; } let e = cats.entry(c.name()).or_insert((0.0, 0.0, 0.0)); e.0 += 1.0; e.2 += if ad.is_infinite() { 60.0 } else { ad.max(0.0) }; if *ok { e.1 += 1.0; } if is_pax(*c) { pn += 1.0; if *ok { pp += 1.0; } } }
    }
    let mut hot: Vec<(String, f64)> = (0..i.res.len()).map(|r| (i.rn(r).name.clone(), wait[r])).collect(); hot.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap()); hot.truncate(6);
    eprintln!("{:6} gap {:.1} persontog {:.1} {}", o.scenario, tt.gap, pp / pn * 100.0, ["exp", "f6", "re", "reg", "freight"].iter().filter_map(|k| cats.get(k).map(|c| format!("{} {:.0}", k, c.1 / c.0 * 100.0))).collect::<Vec<_>>().join(" "));
    Run { pax: pp / pn, daily, gap: tt.gap, stuck, cats: cats.into_iter().map(|(k, v)| (k, (v.1 / v.0, v.2 / v.0))).collect(), exp_time, f6_time, hot }
}
fn run_json(r: &Run) -> Value {
    let cats: serde_json::Map<String, Value> = r.cats.iter().map(|(k, v)| (k.to_string(), json!({ "punct": v.0, "delay": v.1 }))).collect();
    json!({ "pax": r.pax, "gap": r.gap, "stuck": r.stuck, "cats": cats, "expTime": r.exp_time, "f6Time": r.f6_time, "hot": r.hot.iter().map(|h| json!([h.0, h.1.round()])).collect::<Vec<_>>() })
}
// 95 % konfidensintervall for forskjellen mellom parvise dager (bootstrap)
fn ci(a: &Run, b: &Run) -> Value {
    let dd: Vec<f64> = a.daily.iter().zip(&b.daily).map(|(x, y)| y - x).collect(); let n = dd.len(); let mean = dd.iter().sum::<f64>() / n as f64;
    let mut seed: f64 = 7.0; let mut bs = vec![];
    for _ in 0..2000 { let mut s = 0.0; for _ in 0..n { seed = (seed * 16807.0) % 2147483647.0; s += dd[((seed / 2147483647.0) * n as f64).floor() as usize]; } bs.push(s / n as f64); }
    bs.sort_by(|x, y| x.partial_cmp(y).unwrap()); json!({ "mean": mean, "lo": bs[50], "hi": bs[1949] })
}
/// Fordelinger til trafikksimulatoren: for hvert oppsett i --in (liste med { id, opts }), ruteplan og N dager med tilfeldige forsinkelser
/// (frø 1000 + i, som «Kjør 200 dager» i simulatoren). Gir histogram per linje (turer, 0–60 min) og forsinkelse vektet etter reisende.
fn distgrid(d: &Data, args: &[String]) {
    let inp: Value = serde_json::from_str(&std::fs::read_to_string(arg(args, "--in").expect("--in")).unwrap()).unwrap();
    let out = arg(args, "--out").expect("--out"); let n: usize = arg(args, "--n").map(|x| x.parse().unwrap()).unwrap_or(200);
    let pw: Value = serde_json::from_str(&std::fs::read_to_string("../site/data/pax_weights.json").unwrap()).unwrap();
    let t0 = Instant::now();
    let res: Vec<Value> = inp.as_array().unwrap().par_iter().map(|c| {
        let o = Opt::from_json(&c["opts"]); let sc = o.scenario.clone();
        let tt = Rc::new(construct(d, &o)); let i = build_infra(d, &o);
        let rnd = c["opts"]["random"].clone();
        let wmap = &pw[if sc == "plan" { "plan" } else { "ref" }];
        let (mut w, mut dsum, mut jsum, mut ok) = (0.0, 0.0, 0.0, 0.0);
        let mut hist: std::collections::BTreeMap<String, Vec<u32>> = std::collections::BTreeMap::new();
        let mut o2 = o.clone(); o2.timetable = Some(tt.clone()); o2.random = Some(delay_with(if rnd.is_object() { &rnd } else { &Value::Null }));
        let trs = Rc::new(build_trains(d, &i, &o2));   // samme tog alle dager
        for day in 0..n {
            o2.seed = 1000.0 + day as f64;
            let mut r = simulate_with(&i, trs.clone(), &o2); summarize(&mut r);
            for t in 0..r.trains.len() {
                let tr = &r.trains[t]; let dy = &r.dy[t]; let ad = dy.arr_delay;
                if dy.st != St::Done && !ad.is_infinite() { continue; }
                let dl = if ad.is_infinite() { 60.0 } else { ad.max(0.0) };
                let key = if tr.cat == Cat::Reg && tr.line == "R60" { "r60".to_string() } else { tr.cat.name().to_string() };
                let h = hist.entry(key).or_insert_with(|| vec![0; 61]); h[(dl.floor() as usize).min(60)] += 1;
                if tr.cat == Cat::Freight { continue; }
                let wt = wmap[&tr.id].as_f64().unwrap_or_else(|| if tr.cat == Cat::Reg { pw["cat"][&tr.line].as_f64().unwrap_or(pw["cat"]["R70"].as_f64().unwrap_or(0.0)) } else { pw["cat"][tr.cat.name()].as_f64().unwrap_or(0.0) });
                w += wt; dsum += wt * dl; jsum += wt * (dl + dl * dl / 60.0); if ad < tr.t.punct { ok += wt; }
            }
        }
        json!({ "id": c["id"], "w": w, "d": dsum, "j": jsum, "ok": ok, "hist": hist })
    }).collect();
    std::fs::write(&out, serde_json::to_string(&res).unwrap()).unwrap();
    println!("distgrid: {} oppsett × {} dager på {:.1} s", res.len(), n, t0.elapsed().as_secs_f64());
}
/// Måler forsinkelse over flere dager. scripts/delay_metric.js beregner nøkkeltall fra resultatene.
/// Inn: [{ id, opts }] der opts er valgene som til S.construct/S.simulate (scenario, timetable-felt som shift/reg osv.).
/// Ut per oppsett: akkumulatoren fra delay_metric.acc (w, d, j, ok, s, hist, days), godstogenes forsinkelse og planlagt kjøretid per tog.
fn measure(d: &Data, args: &[String]) {
    let inp: Value = serde_json::from_str(&std::fs::read_to_string(arg(args, "--in").expect("--in")).unwrap()).unwrap();
    let out = arg(args, "--out").expect("--out"); let n: usize = arg(args, "--n").map(|x| x.parse().unwrap()).unwrap_or(500);
    let seed0: f64 = arg(args, "--seed0").map(|x| x.parse().unwrap()).unwrap_or(9000.0);
    let pw: Value = serde_json::from_str(&std::fs::read_to_string("../site/data/pax_weights.json").unwrap()).unwrap();
    const MAXD: usize = 120;
    let t0 = Instant::now();
    let res: Vec<Value> = inp.as_array().unwrap().par_iter().map(|c| {
        let o = Opt::from_json(&c["opts"]); let sc = o.scenario.clone();
        let tt = Rc::new(construct(d, &o)); let i = build_infra(d, &o);
        let wmap = &pw[if sc == "plan" { "plan" } else { "ref" }];
        let mut o2 = o.clone(); o2.timetable = Some(tt.clone()); o2.random = Some(delay_with(&json!({})));
        let trs = Rc::new(build_trains(d, &i, &o2));
        let sched_of = |tr: &Train| -> f64 { tr.arr_ref.or(tr.arr_sched).map_or(0.0, |a| a - tr.dep0) };
        let sched: serde_json::Map<String, Value> = trs.iter().map(|tr| (tr.id.clone(), json!(sched_of(tr)))).collect();
        // synlige feil i ruteplanen: tog som mangler i den konstruerte ruteplanen, og ekspressvendinger med for kort tid
        let tt_missing: Vec<&str> = trs.iter().filter(|tr| !tt.map.contains_key(&tr.id)).map(|tr| tr.id.as_str()).collect();
        let short: Vec<Value> = short_turns(&trs).iter().map(|&(a, b, sl)| json!([trs[a].id, trs[b].id, sl])).collect();
        if !tt_missing.is_empty() || !short.is_empty() { eprintln!("advarsel ({}): {} tog mangler i ruteplanen, {} ekspressvendinger under {} min", c["id"], tt_missing.len(), short.len(), EXP_TURN_MIN); }
        let mut stuck_days: Vec<usize> = Vec::with_capacity(n);
        let wt_of = |tr: &Train| -> f64 { wmap[&tr.id].as_f64().unwrap_or_else(|| if tr.cat == Cat::Reg { pw["cat"][&tr.line].as_f64().unwrap_or_else(|| pw["cat"]["R70"].as_f64().unwrap_or(0.0)) } else { pw["cat"][tr.cat.name()].as_f64().unwrap_or(0.0) }) };
        let (mut aw, mut ad_, mut aj, mut aok, mut asc) = (0.0, 0.0, 0.0, 0.0, 0.0); let mut hist = vec![0.0f64; MAXD + 1]; let mut days = vec![];
        let (mut fsum, mut fn_) = (0.0, 0usize);
        // per linje (reg: linjenavnet, ellers kategorien), som scripts/sim_weighted.js: vektet sum, antall turer og fordeling i hele minutter (antall turer)
        // okp/np: turer i rute mot publisert ankomst (arr_pub), uvektet, som Bane NORs punktlighet
        let mut lines: std::collections::BTreeMap<String, (f64, f64, f64, usize, Vec<u32>, usize, usize)> = std::collections::BTreeMap::new();
        for day in 1..=n {
            o2.seed = seed0 + day as f64;
            let mut r = simulate_with(&i, trs.clone(), &o2); summarize(&mut r);
            stuck_days.push(r.stuck.len());
            let (mut w, mut dd, mut jj, mut ok, mut s0) = (0.0, 0.0, 0.0, 0.0, 0.0);
            for t in 0..r.trains.len() {
                let tr = &r.trains[t]; let dy = &r.dy[t]; let ad = dy.arr_delay;
                if dy.st != St::Done && !ad.is_infinite() { continue; }
                if tr.cat == Cat::Freight { fsum += if ad.is_infinite() { 120.0 } else { ad.max(0.0) }; fn_ += 1; continue; }
                let wt = wt_of(tr); let dl = if ad.is_infinite() { 60.0 } else { ad.max(0.0) };
                // planlagt ekstra kjøretid utover togets grunnrutetid, også for mønstertogene
                let sx = (sched_of(tr) - tr.planned_min).max(0.0);
                w += wt; dd += wt * dl; jj += wt * (dl + dl * dl / 60.0); s0 += wt * sx; if ad < tr.t.punct { ok += wt; }
                hist[(dl.floor() as usize).min(MAXD)] += wt;
                let lk = if tr.cat == Cat::Reg { tr.line.clone() } else { tr.cat.name().to_string() };
                let e = lines.entry(lk).or_insert_with(|| (0.0, 0.0, 0.0, 0, vec![0; 61], 0, 0)); e.0 += wt; e.1 += wt * dl; if ad < tr.t.punct { e.2 += wt; } e.3 += 1; e.4[(dl.floor() as usize).min(60)] += 1;
                if let Some(dp) = arr_delay_pub(&r, t) { e.6 += 1; if dp < tr.t.punct { e.5 += 1; } }
            }
            aw += w; ad_ += dd; aj += jj; aok += ok; asc += s0; days.push(json!({ "d": dd / w, "j": jj / w, "ok": ok / w }));
        }
        json!({ "id": c["id"], "acc": { "w": aw, "d": ad_, "j": aj, "ok": aok, "s": asc, "hist": hist, "days": days }, "freight": { "sum": fsum, "n": fn_ }, "lines": lines.iter().map(|(k, v)| (k.clone(), json!({ "w": v.0, "d": v.1, "ok": v.2, "n": v.3, "hist": v.4, "okPub": v.5, "nPub": v.6 }))).collect::<serde_json::Map<String, Value>>(), "sched": sched, "gap": tt.gap,
            "stuck": stuck_days.iter().sum::<usize>(), "stuckDays": stuck_days, "ttMissing": tt_missing, "shortTurns": short })
    }).collect();
    std::fs::write(&out, serde_json::to_string(&res).unwrap()).unwrap();
    println!("measure: {} oppsett × {} dager på {:.1} s", res.len(), n, t0.elapsed().as_secs_f64());
}
/// Kalibrering: for valgene i --opts (normalt «today» med godstogene flyttet) konstrueres ruteplanen én gang. For hvert punkt
/// (a, b) i rutenettet skaleres forsinkelsene (sannsynligheter med a, størrelser med b, som scripts/recalibrate.js), og n dager
/// simuleres med frø seed0 + 1 ... seed0 + n (de samme frøene i alle punkter). Ut: andel turer i rute per linje (reg: linjenavnet,
/// ellers kategorien) mot publisert ankomst (Enturs ankomst for dagens tog), ikke mot den konstruerte ruteplanen.
fn calib(d: &Data, args: &[String]) {
    let ov: Value = match arg(args, "--opts") { Some(s) => serde_json::from_str(&s).unwrap(), None => serde_json::from_str(&std::fs::read_to_string(arg(args, "--in").expect("--opts eller --in")).unwrap()).unwrap() };
    let out = arg(args, "--out").expect("--out"); let n: usize = arg(args, "--n").map(|x| x.parse().unwrap()).unwrap_or(80);
    let seed0: f64 = arg(args, "--seed0").map(|x| x.parse().unwrap()).unwrap_or(500.0);
    let list = |k: &str| -> Vec<f64> { arg(args, k).map(|s| s.split(',').map(|x| x.trim().parse().unwrap()).collect()).unwrap_or_else(|| (0..=10).map(|k| (6 + k) as f64 / 10.0).collect()) };
    let (al, bl) = (list("--a"), list("--b"));
    let t0 = Instant::now();
    let o = Opt::from_json(&ov); let i = build_infra(d, &o); let tt = Rc::new(construct_with(d, &i, &o));
    let base = delay_with(if ov["random"].is_object() { &ov["random"] } else { &Value::Null });
    let mut o0 = o.clone(); o0.timetable = Some(tt.clone()); o0.random = Some(base.clone());
    let trs = Rc::new(build_trains(d, &i, &o0));   // togene avhenger ikke av forsinkelsene eller frøet
    // tog som er sene allerede uten tilfeldige forsinkelser (simulert kjøretid eller faste konflikter i dagens rute) tas med
    // med mindre --struct angir en eksplisitt grense for en følsomhetstest.
    let struct_lim: f64 = arg(args, "--struct").map(|x| x.parse().unwrap()).unwrap_or(f64::INFINITY);
    let mut od = o0.clone(); od.random = None; let mut rd = simulate_with(&i, trs.clone(), &od); summarize(&mut rd);
    let excluded: Vec<(String, f64)> = (0..rd.trains.len()).filter_map(|t| { if rd.trains[t].cat == Cat::Freight { return None; } arr_delay_pub(&rd, t).filter(|&x| x > struct_lim).map(|x| (rd.trains[t].id.clone(), x)) }).collect();
    let excl: std::collections::HashSet<String> = excluded.iter().map(|x| x.0.clone()).collect();
    let grid: Vec<(f64, f64)> = al.iter().flat_map(|&a| bl.iter().map(move |&b| (a, b))).collect();
    let scale = |a: f64, b: f64| -> Delay { let mut r = base.clone(); r.p_pax *= a; r.m_pax *= b; r.p_oslo *= a; r.m_oslo *= b; r.p_link_km *= a; r.m_link *= b; r.p_dwell *= a; r.m_dwell *= b; r };
    let jobs: Vec<(usize, usize)> = (0..grid.len()).flat_map(|g| (1..=n).map(move |day| (g, day))).collect();
    let res: Vec<(usize, Vec<(String, usize, usize)>, usize)> = jobs.par_iter().map(|&(g, day)| {
        let mut o2 = o0.clone(); o2.random = Some(scale(grid[g].0, grid[g].1)); o2.seed = seed0 + day as f64;
        let mut r = simulate_with(&i, trs.clone(), &o2); summarize(&mut r);
        let mut m: std::collections::BTreeMap<String, (usize, usize)> = std::collections::BTreeMap::new();
        for t in 0..r.trains.len() {
            let tr = &r.trains[t]; if tr.cat == Cat::Freight || excl.contains(&tr.id) { continue; }
            let Some(dp) = arr_delay_pub(&r, t) else { continue };
            let e = m.entry(if tr.cat == Cat::Reg { tr.line.clone() } else { tr.cat.name().to_string() }).or_insert((0, 0)); e.0 += 1; if dp < tr.t.punct { e.1 += 1; }
        }
        (g, m.into_iter().map(|(k, (a, b))| (k, a, b)).collect(), r.stuck.len())
    }).collect();
    let mut agg: Vec<(std::collections::BTreeMap<String, (usize, usize)>, usize)> = vec![(Default::default(), 0); grid.len()];
    for (g, v, st) in res { agg[g].1 += st; for (k, a, b) in v { let e = agg[g].0.entry(k).or_insert((0, 0)); e.0 += a; e.1 += b; } }
    let rows: Vec<Value> = grid.iter().zip(&agg).map(|(&(a, b), (m, st))| json!({ "a": a, "b": b, "stuck": st,
        "lines": m.iter().map(|(k, &(nn, ok))| (k.clone(), json!({ "n": nn, "ok": ok, "p": ok as f64 / nn as f64 }))).collect::<serde_json::Map<String, Value>>() })).collect();
    let bd = json!({ "pPax": base.p_pax, "mPax": base.m_pax, "regF": base.reg_f, "pOslo": base.p_oslo, "mOslo": base.m_oslo, "pFr": base.p_fr, "mFr": base.m_fr, "pDwell": base.p_dwell, "mDwell": base.m_dwell, "pLinkKm": base.p_link_km, "mLink": base.m_link, "osloLink": base.oslo_link });
    let missing = trs.iter().filter(|tr| !tt.map.contains_key(&tr.id)).count();
    std::fs::write(&out, serde_json::to_string(&json!({ "base": bd, "n": n, "seed0": seed0, "gap": tt.gap, "ttMissing": missing, "a": al, "b": bl, "rows": rows, "excluded": excluded.iter().map(|(k, v)| json!({ "id": k, "delay": v })).collect::<Vec<_>>() })).unwrap()).unwrap();
    println!("calib: {} punkter × {} dager på {:.1} s (gap {:.1}, {} tog mangler i ruteplanen; {} tog sene uten tilfeldige forsinkelser er holdt utenfor: {})", grid.len(), n, t0.elapsed().as_secs_f64(), tt.gap, missing, excluded.len(), excluded.iter().map(|(k, v)| format!("{} {:.1}", k, v)).collect::<Vec<_>>().join(", "));
}
fn results(d: &Data, args: &[String]) {
    let n: usize = arg(args, "--n").map(|x| x.parse().unwrap()).unwrap_or(500);
    let ld = |f: &str| -> Value { serde_json::from_str(&std::fs::read_to_string(format!("../site/data/{}", f)).unwrap()).unwrap() };
    let tune: HashMap<&str, Value> = [("base", ld("sim_tuned.json")), ("hm", ld("sim_tuned_hm.json")), ("cheap", ld("sim_tuned_cheap.json"))].into_iter().collect();
    let tr = json!(["Støren", "Hovin", "Lundamo", "Ler", "Søberg", "Melhus", "Nypan", "Heimdal", "Selsbakk"]);
    // sporene (godsstrategien, Trønderbanen) og ekspressens rutetid står i ruteplanfilenes opts; ingenting legges oppå
    let _ = tr; let infra: HashMap<&str, Value> = [("none", json!({})), ("cheap", json!({})), ("hm", json!({}))].into_iter().collect();
    let oslo: Vec<(&str, Value)> = vec![("normal", json!({})), ("good", json!({ "pOslo": 0.2, "mOslo": 3, "osloLink": 0.5 })), ("bad", json!({ "pOslo": 0.95, "mOslo": 12, "osloLink": 3 }))];
    let mk = |sc: &str, t: &Value, extra: &Value| -> Opt {
        // i dag: Enturs ruteplan, med godstogene flyttet av optimeringen (site/data/sim_tuned_today.json) hvis den finnes
        if sc == "today" { let sh = t["today"]["shift"].clone(); return Opt::from_json(&json!({ "scenario": "today", "freightPairs": 7, "freightLen": 600, "shift": sh })); }
        let tsc = &t[sc]; let v = merge(&merge(&json!({ "scenario": sc, "planLoops": sc == "plan", "freightPairs": 7, "freightLen": 600, "priority": true, "reg": tsc["reg"], "shift": tsc["shift"] }), &tsc["opts"]), extra); Opt::from_json(&v)
    };
    let t0 = Instant::now(); let e = json!({});
    let tday: Value = std::fs::read_to_string("../site/data/sim_tuned_today.json").ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(json!({}));
    let today = run_variant(d, &mk("today", &tday, &e), n, &e);
    let mref = run_variant(d, &mk("ref", &tune["base"], &infra["none"]), n, &e);
    let mplan = run_variant(d, &mk("plan", &tune["base"], &infra["none"]), n, &e);
    let nol = run_variant(d, &mk("plan", &tune["base"], &json!({ "planLoops": false })), n, &e);
    let mut trond = serde_json::Map::new();
    for (k, t) in [("none", "base"), ("cheap", "cheap"), ("hm", "hm")] {
        let a = run_variant(d, &mk("ref", &tune[t], &infra[k]), n, &e); let b = run_variant(d, &mk("plan", &tune[t], &infra[k]), n, &e);
        trond.insert(k.into(), json!({ "ref": run_json(&a), "plan": run_json(&b), "ci": ci(&a, &b) }));
    }
    let mut os = serde_json::Map::new();
    for (k, r) in &oslo { let a = run_variant(d, &mk("ref", &tune["base"], &infra["none"]), n, r); let b = run_variant(d, &mk("plan", &tune["base"], &infra["none"]), n, r); os.insert(k.to_string(), json!({ "ref": run_json(&a), "plan": run_json(&b) })); }
    let out = json!({ "N": n, "note": "Generert av railsim-rs (results)", "today": run_json(&today),
        "main": { "ref": run_json(&mref), "plan": run_json(&mplan), "ci": ci(&mref, &mplan) },
        "noLoops": run_json(&nol), "trond": trond, "oslo": os });
    std::fs::write("../data/sim_results.json", serde_json::to_string_pretty(&out).unwrap()).unwrap();
    println!("skrev data/sim_results.json på {:.1} s; CI planen {}", t0.elapsed().as_secs_f64(), out["main"]["ci"]);
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("");
    let d = load_data();
    match cmd {
        "check" => {
            let cases: Value = serde_json::from_str(&std::fs::read_to_string(&args[2]).unwrap()).unwrap();
            let mut out = vec![];
            for c in cases.as_array().unwrap() {
                let mut o = Opt::from_json(&c["opt"]);
                if c["construct"].as_bool().unwrap_or(false) { let tt = construct(&d, &o); o.timetable = Some(Rc::new(tt)); }
                let mut s = simulate(&d, &o); summarize(&mut s);
                let m: serde_json::Map<String, Value> = (0..s.trains.len()).map(|t| (s.trains[t].id.clone(), match s.dy[t].arr { Some(a) => json!(a), None => Value::Null })).collect();
                out.push(json!({ "arr": m, "stuck": s.stuck.len() }));
            }
            println!("{}", Value::Array(out));
        }
        "optimize" => optimize(&d, &args),
        "sweep" => sweep(&d, &args),
        "results" => results(&d, &args),
        "distgrid" => distgrid(&d, &args),
        "measure" => measure(&d, &args),
        "calib" => calib(&d, &args),
        "bench" => {
            let t: Value = serde_json::from_str(&std::fs::read_to_string("../site/data/sim_tuned.json").unwrap()).unwrap();
            let o = Opt::from_json(&json!({ "scenario": "plan", "planLoops": true, "freightPairs": 7, "freightLen": 600, "priority": true, "reg": t["plan"]["reg"], "shift": t["plan"]["shift"] }));
            let tt = Rc::new(construct(&d, &o)); let i = build_infra(&d, &o);
            let t0 = Instant::now(); let n = 200;
            for s in 0..n { let mut o2 = o.clone(); o2.timetable = Some(tt.clone()); o2.random = Some(delay_default()); o2.seed = s as f64 + 1.0; let _ = simulate_with(&i, build_trains(&d, &i, &o2), &o2); }
            println!("én simulert dag: {:.2} ms (én kjerne)", t0.elapsed().as_secs_f64() * 1000.0 / n as f64);
            { let mut o2 = o.clone(); o2.timetable = Some(tt.clone()); o2.random = Some(delay_default()); let trs = Rc::new(build_trains(&d, &i, &o2)); let t0 = Instant::now();
              for s in 0..n { o2.seed = s as f64 + 1.0; let _ = simulate_with(&i, trs.clone(), &o2); }
              println!("simulering med ferdigbygde tog: {:.2} ms per dag", t0.elapsed().as_secs_f64() * 1000.0 / n as f64); }
            let t0 = Instant::now(); let _ = construct(&d, &o); println!("konstruksjon av ruteplan: {:.1} ms", t0.elapsed().as_secs_f64() * 1000.0);
            let t0 = Instant::now();
            let _: Vec<usize> = (0..2000).into_par_iter().map(|s| { let i = build_infra(&d, &o); let mut o2 = o.clone(); o2.timetable = Some(Rc::new((*tt).clone())); o2.random = Some(delay_default()); o2.seed = s as f64 + 1.0; simulate_with(&i, build_trains(&d, &i, &o2), &o2).stuck.len() }).collect();
            println!("2000 dager parallelt: {:.2} s", t0.elapsed().as_secs_f64());
        }
        _ => eprintln!("bruk: railsim check|optimize|sweep|results|distgrid|measure|calib|bench"),
    }
}
