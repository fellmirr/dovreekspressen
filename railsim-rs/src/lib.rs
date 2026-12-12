//! Trafikksimulator for Dovrebanen. Kommandolinjeverktøyet og WebAssembly-modulen bruker denne motoren.
//! Motoren bygger infrastrukturen og togene, konstruerer ruteplaner og simulerer trafikken hendelse for hendelse.
//! Hvert tog har sin egen strøm av tilfeldige tall. Ved likt tidspunkt avgjør løpenummeret hvilken hendelse som behandles først.
use serde_json::Value;
use std::cell::RefCell;
use std::collections::{BinaryHeap, HashMap, VecDeque};
use std::rc::Rc;

/// Rask hasher (FxHash-aktig, åtte byte om gangen) for de interne oppslagstabellene med korte nøkler (stasjonsnavn,
/// tog-id-er, fartsprofiler). Bare oppslag, ingen iterasjon som avhenger av rekkefølgen, så resultatene påvirkes ikke.
#[derive(Clone, Copy, Default)]
pub struct Fx(u64);
impl Fx { #[inline(always)] fn add(&mut self, w: u64) { self.0 = (self.0.rotate_left(5) ^ w).wrapping_mul(0x51_7c_c1_b7_27_22_0a_95); } }
impl std::hash::Hasher for Fx {
    #[inline] fn finish(&self) -> u64 { self.0 }
    #[inline] fn write(&mut self, b: &[u8]) {
        let mut c = b.chunks_exact(8);
        for w in &mut c { self.add(u64::from_le_bytes(w.try_into().unwrap())); }
        let r = c.remainder(); if !r.is_empty() { let mut x = [0u8; 8]; x[..r.len()].copy_from_slice(r); self.add(u64::from_le_bytes(x) ^ ((r.len() as u64) << 59)); }
    }
    #[inline] fn write_u8(&mut self, i: u8) { self.add(i as u64); }
    #[inline] fn write_u64(&mut self, i: u64) { self.add(i); }
    #[inline] fn write_usize(&mut self, i: usize) { self.add(i as u64); }
}
pub type FastMap<K, V> = HashMap<K, V, std::hash::BuildHasherDefault<Fx>>;

// ---------------------------------------------------------------- materiell
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Cat { Exp, F6, Night, Re, Reg, Freight }
impl Cat {
    pub fn from(s: &str) -> Cat { match s { "exp" => Cat::Exp, "f6" => Cat::F6, "night" => Cat::Night, "re" => Cat::Re, "reg" => Cat::Reg, _ => Cat::Freight } }
    pub fn name(&self) -> &'static str { match self { Cat::Exp => "exp", Cat::F6 => "f6", Cat::Night => "night", Cat::Re => "re", Cat::Reg => "reg", Cat::Freight => "freight" } }
}
#[derive(Clone, Copy)]
pub struct Ty { pub len: f64, pub vmax: f64, pub acc: f64, pub brk: f64, pub tilt: u8, pub prio: i32, pub sup: f64, pub punct: f64, pub power: f64, pub mass: f64 }
// nye fjerntog på F6 fra 2033: Stadler FLIRT Nordic Express, 200 km/t, 0,6 m/s², 220 m, uten krenging [K: Stadlers datablad]
pub fn ty_new_f6() -> Ty { Ty { len: 220.0, vmax: 200.0, acc: 0.6, brk: 0.7, tilt: 0, prio: 2, sup: 0.05, punct: 6.0, power: 0.0, mass: 0.0 } }
// type 73: 2 646 kW og 234 t netto gir rundt 0,40 m/s² ved 100 km/t [K: Norske tog, Class 73 – A series]
pub fn ty(c: Cat) -> Ty {
    // tilt: 0 ingen, 1 OSM (dagens krenging), 2 planens krenging
    match c {
        Cat::Exp => Ty { len: 108.0, vmax: 210.0, acc: 0.40, brk: 0.6, tilt: 2, prio: 3, sup: 0.04, punct: 6.0, power: 0.0, mass: 0.0 },
        Cat::F6 => Ty { len: 108.0, vmax: 200.0, acc: 0.40, brk: 0.6, tilt: 1, prio: 2, sup: 0.05, punct: 6.0, power: 0.0, mass: 0.0 },
        Cat::Night => Ty { len: 250.0, vmax: 160.0, acc: 0.3, brk: 0.5, tilt: 0, prio: 2, sup: 0.06, punct: 6.0, power: 0.0, mass: 0.0 },
        Cat::Re => Ty { len: 108.0, vmax: 200.0, acc: 0.6, brk: 0.7, tilt: 0, prio: 2, sup: 0.05, punct: 4.0, power: 0.0, mass: 0.0 },
        Cat::Reg => Ty { len: 80.0, vmax: 140.0, acc: 0.5, brk: 0.6, tilt: 0, prio: 2, sup: 0.05, punct: 4.0, power: 0.0, mass: 0.0 },
        Cat::Freight => Ty { len: 600.0, vmax: 100.0, acc: 0.2, brk: 0.35, tilt: 0, prio: 1, sup: 0.08, punct: 6.0, power: 5400.0, mass: 1200.0 },
    }
}
/// Materiellnøkkel for visning. `nf` angir nytt materiell på F6 og nattoget.
pub fn ty_key(c: Cat, nf: bool) -> &'static str { match (c, nf) { (Cat::F6, true) => "f6new", (Cat::Night, true) => "nightnew", _ => c.name() } }
pub fn ty_label(key: &str) -> &'static str {
    match key {
        "exp" => "Ekspress (type 73, krenging)", "f6" => "Fjerntog F6 (type 73)", "f6new" => "Fjerntog F6 (nye fjerntog)",
        "night" => "Nattog F6 (lok og vogner)", "nightnew" => "Nattog F6 (nye fjerntog med sovekupeer)",
        "re" => "Regiontog RE10/RE11 (type 74/75)", "reg" => "Regiontog Trøndelag (R60/R70)", _ => "Godstog",
    }
}
#[derive(Clone, Debug)]
pub struct Delay { pub p_pax: f64, pub m_pax: f64, pub reg_f: f64, pub p_oslo: f64, pub m_oslo: f64, pub p_fr: f64, pub m_fr: f64, pub p_dwell: f64, pub m_dwell: f64, pub p_link_km: f64, pub m_link: f64, pub oslo_link: f64 }
pub fn delay_default() -> Delay {
    // kalibrert 2026-12-12 mot Bane NORs punktlighet (F6 og R70 mot publisert ankomst, scripts/recalibrate.js)
    Delay { p_pax: 0.2, m_pax: 1.61, reg_f: 0.3, p_oslo: 0.396, m_oslo: 4.51, p_fr: 0.5, m_fr: 15.0, p_dwell: 0.16, m_dwell: 0.806, p_link_km: 0.00121, m_link: 3.22, oslo_link: 1.0 }
}
const TX: f64 = 3.0;
/// Minste vendetid for ekspressens togsett på Oslo S og Trondheim S (klargjøring, minutter) [A]
pub const EXP_TURN_MIN: f64 = 20.0;
/// Omløpene for ekspressen: hver ankomst til Oslo S eller Trondheim S kobles til neste avgang i motsatt retning fra samme
/// endestasjon som går minst EXP_TURN_MIN etter, regnet i rutetidene i datasettet (før flytting og konstruert ruteplan).
/// Koblingen ligger fast når ruteplanen endres; blir vendetiden for kort, forsinkes returen (se short_turns).
/// exp4: ta med det fjerde ekspressparet (sovende tog i data, opt4), se Opt::exp4.
pub fn exp_turns(d: &Data, exp4: bool) -> Vec<(String, String)> {
    let ex: Vec<&DTrain> = d.trains.iter().filter(|t| t.cat == Cat::Exp && (exp4 || !t.opt4)).collect();
    let mut arrs: Vec<(&DTrain, f64)> = ex.iter().filter_map(|t| t.calls.last().unwrap().arr.map(|a| (*t, a))).collect();
    arrs.sort_by(|a, b| a.1.partial_cmp(&b.1).unwrap().then(a.0.id.cmp(&b.0.id)));
    let mut used: Vec<&str> = vec![]; let mut out = vec![];
    for (t, a) in arrs {
        let end = &t.calls.last().unwrap().node;
        let nx = ex.iter().filter(|u| u.id != t.id && &u.calls[0].node == end && !used.contains(&u.id.as_str()))
            .filter_map(|u| u.calls[0].dep.map(|dp| (*u, dp))).filter(|(_, dp)| *dp >= a + EXP_TURN_MIN)
            .min_by(|x, y| x.1.partial_cmp(&y.1).unwrap());
        if let Some((u, _)) = nx { used.push(&u.id); out.push((t.id.clone(), u.id.clone())); }
    }
    out
}
const HEADWAY: f64 = 3.0;
/// ERTMS (opt.ertms): strekningene med ERTMS, i km fra Oslo S: Oslo S–Hamar og Støren–Trondheim S
pub const ERTMS_KM: [(f64, f64); 2] = [(-1.0, 123.0), (498.0, 552.0)];
/// Virkninger av ERTMS på strekningene over (anslag [A], norske målte tall finnes ikke ennå):
/// - feil underveis (ERTMS_LINK_F): signal- og telekomfeil oppgis å stå for rundt 40 % av forsinkelsene [K/A: Bane NOR sitert i TU 2025],
///   og Jernbanedirektoratet og Bane NOR (2020) anslår 40–50 % færre signalfeil med ERTMS. Feil underveis i modellen er mest
///   infrastruktur, så de settes 20 % lavere.
/// - forstyrrelser ved start i Oslo (ERTMS_OSLO_F): mest kø og følgeforsinkelser; infrastruktur er rundt 29 % av forsinkelsene
///   [K: regjeringen.no, tiltaksplan for bedre driftsstabilitet, 2017–2021], så de settes 10 % lavere.
/// - minste togfølgetid på dobbeltspor (ERTMS_HEADWAY): rundt 3 min i dag på Oslo S–Lillestrøm, 2 min der signaleringen er tett
///   [K: Bane NOR, Kapasitet på jernbane]. ETCS nivå 2 gir bare kortere togfølge med kortere blokker [K: TU Wien 2024]; antatt 2 min.
/// - samtidig innkjøring på alle kryssingsspor på strekningene: Bane NOR anbefaler det på enkeltspor, og nye stasjoner bygges slik
///   [K: Bane NOR, Kapasitet på jernbane; Jernbanedirektoratet, mindre investeringstiltak]. Antatt at det bygges sammen med ERTMS [A].
pub const ERTMS_LINK_F: f64 = 0.8; pub const ERTMS_OSLO_F: f64 = 0.9; pub const ERTMS_HEADWAY: f64 = 2.0;
pub fn in_ertms(km: f64) -> bool { ERTMS_KM.iter().any(|&(a, b)| km >= a && km <= b) }
const CLEAR: f64 = 0.3;
const TILT_A: f64 = 0.12;
fn tilt_w(v: f64) -> f64 { if v <= 50.0 { 0.0 } else if v < 75.0 { (v - 50.0) / 25.0 } else if v <= 110.0 { 1.0 } else if v < 160.0 { 1.0 - 0.7 * (v - 110.0) / 50.0 } else if v < 200.0 { 0.3 * (200.0 - v) / 40.0 } else { 0.0 } }

// Mulberry32
#[derive(Clone)]
pub struct Rng(u32);
impl Rng {
    pub fn new(seed: u32) -> Rng { Rng(seed) }
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B79F5);
        let mut t = self.0;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        ((t ^ (t >> 14)) as f64) / 4294967296.0
    }
    pub fn expo(&mut self, mean: f64) -> f64 { -(1.0 - self.next()).ln() * mean }
}
fn hash_id(s: &str) -> u32 { let mut h: u32 = 2166136261; for c in s.encode_utf16() { h ^= c as u32; h = h.wrapping_mul(16777619); } h }
// Fjern desimalene og behold de nederste 32 bitene.
fn to_u32(x: f64) -> u32 { let t = x.trunc(); let m = t.rem_euclid(4294967296.0); m as u32 }
fn round_half_up(x: f64) -> f64 { let f = x.floor(); if x - f >= 0.5 { f + 1.0 } else { f } }

// ---------------------------------------------------------------- data
#[derive(Clone, Debug)]
pub struct DNode { pub name: String, pub km: f64, pub len: f64, pub tracks: i32, pub kind: String, pub dbl: bool, pub short_tracks: i32, pub short_len: f64, pub tracks_real: i32 }
#[derive(Clone, Debug)]
pub struct DCall { pub node: String, pub arr: Option<f64>, pub dep: Option<f64>, pub dwell: Option<f64>, pub rel_arr: Option<f64>, pub rel_dep: Option<f64> }
#[derive(Clone, Debug)]
/// dwell_add: ekstra opphold (addDwell) som er lagt inn i tidene, i minutter; trekkes fra når grunnrutetiden (planned_min) regnes ut
pub struct DTrain { pub sets: u8, pub rng_key: Option<String>, pub id: String, pub line: String, pub cat: Cat, pub calls: Vec<DCall>, pub keep_in_plan: bool, pub rank: f64, pub synth: bool, pub dwell_add: f64,
    /// sovende tog (det fjerde ekspressparet): kjører bare med opt.exp4
    pub opt4: bool }
#[derive(Clone, Debug)]
pub struct Pattern { pub line: String, pub cat: Cat, pub n: Vec<DCall>, pub s: Vec<DCall>, pub first: [f64; 2], pub last: [f64; 2], pub extra: Option<(Vec<DCall>, Vec<DCall>, [f64; 2])> }
pub struct Data { pub nodes: Vec<DNode>, pub speeds: Vec<[f64; 2]>, pub elev: Vec<[f64; 2]>, pub dx: f64, pub trains: Vec<DTrain>, pub patterns: Vec<(String, Pattern)>, pub plan_loops: Vec<String>, pub sim_entry_today: Vec<String>, pub plan_sim_entry: Vec<String>, pub freight_trd: f64 }

fn of(v: &Value) -> Option<f64> { v.as_f64() }
fn calls_of(v: &Value) -> Vec<DCall> {
    v.as_array().unwrap().iter().map(|c| DCall { node: c["node"].as_str().unwrap().to_string(), arr: of(&c["arr"]), dep: of(&c["dep"]), dwell: of(&c["dwell"]), rel_arr: of(&c["relArr"]), rel_dep: of(&c["relDep"]) }).collect()
}
impl Data {
    pub fn load(v: &Value) -> Data {
        let nodes = v["nodes"].as_array().unwrap().iter().map(|n| DNode { name: n["name"].as_str().unwrap().into(), km: n["km"].as_f64().unwrap(), len: n["len"].as_f64().unwrap_or(0.0), tracks: n["tracks"].as_i64().unwrap_or(1) as i32, short_tracks: n["shortTracks"].as_i64().unwrap_or(0) as i32, short_len: n["shortLen"].as_f64().unwrap_or(0.0), tracks_real: n["tracksReal"].as_i64().unwrap_or(0) as i32, kind: n["kind"].as_str().unwrap().into(), dbl: n["dbl"].as_bool().unwrap_or(false) }).collect();
        let speeds = v["speeds"].as_array().unwrap().iter().map(|q| [q[0].as_f64().unwrap(), q[1].as_f64().unwrap()]).collect();
        let elev = v["elev"].as_array().unwrap().iter().map(|q| [q[0].as_f64().unwrap(), q[1].as_f64().unwrap()]).collect();
        let trains = v["trains"].as_array().unwrap().iter().map(|t| DTrain { sets: t["sets"].as_u64().unwrap_or(1) as u8, rng_key: None, id: t["id"].as_str().unwrap().into(), line: t["line"].as_str().unwrap().into(), cat: Cat::from(t["cat"].as_str().unwrap()), calls: calls_of(&t["calls"]), keep_in_plan: t["keepInPlan"].as_bool().unwrap_or(false), rank: t["rank"].as_f64().unwrap_or(-1.0), synth: false, dwell_add: 0.0, opt4: t["opt4"].as_bool().unwrap_or(false) }).collect();
        let mut patterns = vec![];
        for key in ["re", "reg"] {
            let p = &v["patterns"][key];
            let extra = if p["extra"].is_object() { Some((calls_of(&p["extra"]["N"]), calls_of(&p["extra"]["S"]), [p["extra"]["lag"]["N"].as_f64().unwrap(), p["extra"]["lag"]["S"].as_f64().unwrap()])) } else { None };
            patterns.push((key.to_string(), Pattern { line: p["line"].as_str().unwrap().into(), cat: Cat::from(p["cat"].as_str().unwrap()), n: calls_of(&p["N"]), s: calls_of(&p["S"]), first: [p["first"]["N"].as_f64().unwrap(), p["first"]["S"].as_f64().unwrap()], last: [p["last"]["N"].as_f64().unwrap(), p["last"]["S"].as_f64().unwrap()], extra }));
        }
        let plan_loops = v["planLoops"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        Data { nodes, speeds, elev, dx: v["dx"].as_f64().unwrap(), trains, patterns, plan_loops, sim_entry_today: strs(&v["simEntryToday"]), plan_sim_entry: strs(&v["planSimEntry"]), freight_trd: v["freightTrd"].as_f64().unwrap_or(0.0) }
    }
}

// ---------------------------------------------------------------- valg
#[derive(Clone, Default, Debug)]
pub struct Opt {
    pub scenario: String, pub freight_pairs: Option<f64>, pub freight_len: Option<f64>, pub plan_loops: bool, pub plan_sim_entry: bool, pub f6_drop: Option<f64>, pub exp_yield: HashMap<String, f64>, pub exp_shield: bool, pub roros_freight: f64, pub re_cut_near: f64, pub freight_trd: Option<f64>, pub r60_slot: bool, pub loop_len: Option<f64>,
    pub ertms: bool, pub ertms_link_f: f64, pub ertms_oslo_f: f64, pub ertms_headway: f64, pub extend: Vec<String>, pub new_loops: Vec<String>, pub new_loop_len: Option<f64>, pub add_track: Vec<String>, pub plan_loops_at: Vec<String>, pub keep_f6: Vec<String>, pub prio_f6: bool, pub real_tracks: bool, pub dbl: Vec<(String, String)>, pub sim_entry: Vec<String>, pub priority: bool, pub prio_r70: bool, pub reg_extra: bool, pub storen_every: i64, pub prio_drop: Option<f64>,
    pub reg: HashMap<String, f64>, pub shift: HashMap<String, f64>, pub add_dwell: HashMap<String, HashMap<String, f64>>, pub exp_time: Option<f64>, pub exp_skip: Vec<String>, pub exp_tight: bool,
    /// exp4: fjerde ekspresspar per retning (togene med opt4 i data). Av som standard.
    pub exp4: bool,
    pub sup: HashMap<String, f64>, pub extra: bool, pub f6new: bool, pub all_f6: bool, pub f6_time: Option<f64>, pub random: Option<Delay>, pub seed: f64, pub events: Vec<(String, f64)>, pub blocks: Vec<(usize, f64, f64)>, pub t_end: Option<f64>,
    pub timetable: Option<std::sync::Arc<Timetable>>,
}
fn strs(v: &Value) -> Vec<String> { v.as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default() }
fn fmap(v: &Value) -> HashMap<String, f64> { v.as_object().map(|o| o.iter().filter_map(|(k, x)| x.as_f64().map(|f| (k.clone(), f))).collect()).unwrap_or_default() }
impl Opt {
    /// Leser simuleringsvalg fra JSON. Manglende felt får standardverdier.
    pub fn from_json(v: &Value) -> Opt {
        let mut o = Opt { scenario: v["scenario"].as_str().unwrap_or("plan").into(), priority: v["priority"].as_bool() != Some(false), extra: v["extra"].as_bool() != Some(false), f6new: v["f6new"].as_bool() != Some(false), seed: v["seed"].as_f64().unwrap_or(1.0), ..Default::default() };
        // For feltene som bruker nz, gir tallet 0 samme standardverdi som et utelatt felt.
        let nz = |x: Option<f64>| x.filter(|v| *v != 0.0);
        o.freight_pairs = of(&v["freightPairs"]); o.freight_len = nz(of(&v["freightLen"])); o.plan_loops = v["planLoops"].as_bool().unwrap_or(false); o.plan_sim_entry = v["planSimEntry"].as_bool() == Some(true); o.f6_drop = of(&v["f6Drop"]); o.exp_yield = fmap(&v["expYield"]); o.exp_shield = v["expShield"].as_bool().unwrap_or(false); o.roros_freight = v["rorosFreight"].as_f64().unwrap_or(0.0); o.re_cut_near = v["reCutNear"].as_f64().unwrap_or(0.0); o.freight_trd = of(&v["freightTrd"]); o.r60_slot = v["r60Slot"].as_bool().unwrap_or(false); o.loop_len = nz(of(&v["loopLen"]));
        o.ertms = v["ertms"].as_bool().unwrap_or(false); o.ertms_link_f = v["ertmsLinkF"].as_f64().unwrap_or(ERTMS_LINK_F); o.ertms_oslo_f = v["ertmsOsloF"].as_f64().unwrap_or(ERTMS_OSLO_F); o.ertms_headway = v["ertmsHeadway"].as_f64().unwrap_or(ERTMS_HEADWAY); o.extend = strs(&v["extend"]); o.new_loops = strs(&v["newLoops"]); o.new_loop_len = nz(of(&v["newLoopLen"])); o.add_track = strs(&v["addTrack"]); o.plan_loops_at = strs(&v["planLoopsAt"]); o.keep_f6 = strs(&v["keepF6"]); o.prio_f6 = v["prioF6"].as_bool().unwrap_or(false); o.real_tracks = v["realTracks"].as_bool() != Some(false); o.sim_entry = strs(&v["simEntry"]);
        o.dbl = v["dbl"].as_array().map(|a| a.iter().map(|p| (p[0].as_str().unwrap().into(), p[1].as_str().unwrap().into())).collect()).unwrap_or_default();
        o.prio_drop = of(&v["prioDrop"]); o.prio_r70 = v["prioR70"].as_bool().unwrap_or(false); o.reg_extra = v["regExtra"].as_bool() != Some(false); o.storen_every = v["storenEvery"].as_i64().unwrap_or(1); o.reg = fmap(&v["reg"]); o.shift = fmap(&v["shift"]); o.sup = fmap(&v["sup"]);
        o.add_dwell = v["addDwell"].as_object().map(|m| m.iter().map(|(k, x)| (k.clone(), fmap(x))).collect()).unwrap_or_default();
        o.all_f6 = v["allF6"].as_bool().unwrap_or(false); o.f6_time = nz(of(&v["f6Time"])); o.exp_time = nz(of(&v["expTime"])); o.exp_skip = strs(&v["expSkip"]); o.exp_tight = v["expTight"].as_bool().unwrap_or(false); o.exp4 = v["exp4"].as_bool().unwrap_or(false); o.t_end = nz(of(&v["tEnd"]));
        o.events = v["events"].as_array().map(|a| a.iter().map(|e| (e["id"].as_str().unwrap().into(), e["delay"].as_f64().unwrap())).collect()).unwrap_or_default();
        o.blocks = v["blocks"].as_array().map(|a| a.iter().map(|b| (b["link"].as_u64().unwrap() as usize, b["t0"].as_f64().unwrap(), b["dur"].as_f64().unwrap())).collect()).unwrap_or_default();
        if v["random"].is_object() { o.random = Some(delay_with(&v["random"])); }
        o
    }
}
pub fn delay_with(v: &Value) -> Delay {
    let mut d = delay_default();
    let g = |k: &str, x: f64| v[k].as_f64().unwrap_or(x);
    d.p_pax = g("pPax", d.p_pax); d.m_pax = g("mPax", d.m_pax); d.reg_f = g("regF", d.reg_f); d.p_oslo = g("pOslo", d.p_oslo); d.m_oslo = g("mOslo", d.m_oslo);
    d.p_fr = g("pFr", d.p_fr); d.m_fr = g("mFr", d.m_fr); d.p_dwell = g("pDwell", d.p_dwell); d.m_dwell = g("mDwell", d.m_dwell); d.p_link_km = g("pLinkKm", d.p_link_km); d.m_link = g("mLink", d.m_link); d.oslo_link = g("osloLink", d.oslo_link);
    d
}

// ---------------------------------------------------------------- infrastruktur
#[derive(Clone)]
pub struct Node { pub name: String, pub km: f64, pub len: f64, pub base_len: f64, pub tracks: i32, pub short_tracks: i32, pub short_len: f64, pub kind: String, pub dbl: bool, pub r: i32 }
#[derive(Clone)]
pub struct Link { pub k: usize, pub a: usize, pub b: usize, pub dbl: bool, pub ertms: bool }
pub struct Infra { pub nodes: Vec<Node>, pub res: Vec<usize>, pub links: Vec<Link>, pub by_name: FastMap<String, usize>, pub grade: Vec<f64>, pub speeds: Vec<[f64; 2]>, pub dx: f64, pub n: usize, pub sim_entry: Vec<bool> }
impl Infra {
    pub fn rn(&self, r: usize) -> &Node { &self.nodes[self.res[r]] }
}
pub fn build_infra(d: &Data, opt: &Opt) -> Infra {
    let mut nodes: Vec<Node> = d.nodes.iter().map(|n| {
        let mut len = n.len;
        let ll = opt.loop_len.unwrap_or(900.0);
        let pl = if opt.plan_loops_at.is_empty() { &d.plan_loops } else { &opt.plan_loops_at };   // de lange sporene et annet sted
        if opt.plan_loops && pl.contains(&n.name) { len = len.max(ll); }
        if opt.extend.contains(&n.name) { len = len.max(ll); }
        let nl = opt.new_loops.contains(&n.name);   // nytt kryssingsspor på en sovende node
        if nl { len = len.max(opt.new_loop_len.unwrap_or(750.0)); }
        Node { name: n.name.clone(), km: n.km, len, base_len: n.len, tracks: if nl { 2 } else if n.dbl || n.kind == "end" { 99 } else { (if opt.real_tracks && n.tracks_real > 0 { n.tracks_real } else { n.tracks }) + if opt.add_track.contains(&n.name) { 1 } else { 0 } }, short_tracks: if opt.real_tracks { n.short_tracks } else { 0 }, short_len: n.short_len, kind: if nl { "loop".into() } else { n.kind.clone() }, dbl: n.dbl, r: -1 }
    }).collect();
    for (a, b) in &opt.dbl {
        let ka = nodes.iter().find(|n| &n.name == a).map(|n| n.km); let kb = nodes.iter().find(|n| &n.name == b).map(|n| n.km);
        if let (Some(ka), Some(kb)) = (ka, kb) { let lo = ka.min(kb); let hi = ka.max(kb); for n in nodes.iter_mut() { if n.km >= lo - 1e-6 && n.km <= hi + 1e-6 { n.dbl = true; n.tracks = 99; } } }
    }
    let mut res = vec![];
    for (i, n) in nodes.iter_mut().enumerate() { if !(n.kind == "halt" && !n.dbl) { n.r = res.len() as i32; res.push(i); } }
    let links = (1..res.len()).map(|k| Link { k: k - 1, a: k - 1, b: k, dbl: nodes[res[k - 1]].dbl && nodes[res[k]].dbl, ertms: opt.ertms && in_ertms(nodes[res[k - 1]].km) && in_ertms(nodes[res[k]].km) }).collect();
    let by_name = nodes.iter().enumerate().map(|(i, n)| (n.name.clone(), i)).collect();
    let n = d.speeds.len(); let e = &d.elev; let mut grade = vec![0.0; n];
    // km vokser med i; når høydepunktene er sortert etter km, er første j med e[j][0] >= km også voksende, og søket kan
    // fortsette der det slapp (samme j som et nytt søk fra 1)
    let sorted = e.windows(2).all(|w| w[0][0] <= w[1][0]); let mut j0 = 1;
    for i in 0..n {
        let km = i as f64 * d.dx; let mut j = if sorted { j0 } else { 1 }; while j < e.len() - 1 && e[j][0] < km { j += 1; } j0 = j;
        grade[i] = if km < e[0][0] || km > e[e.len() - 1][0] { 0.0 } else { (e[j][1] - e[j - 1][1]) / ((e[j][0] - e[j - 1][0]) * 1000.0) };
    }
    // samtidig innkjør: der det finnes i dag, i planen på alle kryssingsspor, og der valgene legger det til
    let sim_entry = res.iter().map(|&k| { let nm = &nodes[k].name; opt.sim_entry.contains(nm) || d.sim_entry_today.contains(nm) || (opt.plan_loops && opt.plan_sim_entry && d.plan_sim_entry.contains(nm)) || (opt.ertms && in_ertms(nodes[k].km)) }).collect();
    Infra { nodes, res, links, by_name, grade, speeds: d.speeds.clone(), dx: d.dx, n, sim_entry }
}

// ---------------------------------------------------------------- fartsprofil
pub struct Prof { pub t: Vec<f64>, pub v: Vec<f64>, pub km0: f64, pub m: usize, pub dx: f64 }
impl Prof { fn at(&self, km: f64) -> usize { let kk = round_half_up((km - self.km0).abs() / self.dx); (kk.max(0.0) as usize).min(self.m - 1) } }
thread_local! { static PROF_CACHE: RefCell<FastMap<(u8, u64, u64, Vec<u64>), Rc<Prof>>> = RefCell::new(FastMap::default()); }
// nøkkelen tar med datasettets lengde, oppløsning og en sjekksum av fartene, så ulike datasett ikke blandes
// nøkkel for profilbufferet: alle farter og all stigning i datasettet, så ulike datasett eller infrastrukturvalg aldri blandes
fn speed_sig(i: &Infra) -> u64 {
    let h = i.speeds.iter().fold(i.n as u64 ^ i.dx.to_bits(), |h, q| h.wrapping_mul(1099511628211) ^ q[0].to_bits() ^ q[1].to_bits().rotate_left(17));
    i.grade.iter().fold(h, |h, g| h.wrapping_mul(1099511628211) ^ g.to_bits().rotate_left(29))
}
fn profile(i: &Infra, sig: u64, cat: Cat, nf: bool, km_from: f64, km_to: f64, stops: &[f64]) -> Rc<Prof> {
    let key = (cat as u8 + if nf { 100 } else { 0 }, km_from.to_bits(), km_to.to_bits(), stops.iter().map(|x| x.to_bits()).chain(std::iter::once(sig)).collect::<Vec<_>>());
    if let Some(p) = PROF_CACHE.with(|c| c.borrow().get(&key).cloned()) { return p; }
    let p = Rc::new(profile0(i, if nf { ty_new_f6() } else { ty(cat) }, km_from, km_to, stops));
    PROF_CACHE.with(|c| { let mut c = c.borrow_mut(); if c.len() > 5000 { c.clear(); } c.insert(key, p.clone()); });
    p
}
fn profile0(i: &Infra, t_: Ty, km_from: f64, km_to: f64, stops: &[f64]) -> Prof {
    let dx = i.dx; let dir: i64 = if km_to > km_from { 1 } else { -1 };
    let i0 = round_half_up(km_from / dx) as i64; let i1 = round_half_up(km_to / dx) as i64; let m = ((i1 - i0).abs() + 1) as usize;
    let mut lim = vec![0.0f64; m]; let mut g = vec![0.0f64; m]; let mut stop = vec![false; m]; let mut v = vec![0.0f64; m]; let mut t = vec![0.0f64; m];
    for k in 0..m {
        let ii = ((i0 + dir * k as i64).max(0) as usize).min(i.n - 1); let q = i.speeds[ii]; let mut vl = q[0];
        if t_.tilt == 1 { vl = q[0].max(q[1]); } else if t_.tilt == 2 { vl = q[1].max(q[0] * (1.0 + TILT_A * tilt_w(q[0]))); }
        lim[k] = vl.min(t_.vmax) / 3.6; g[k] = i.grade[ii] * dir as f64;
    }
    for km in stops { let k = round_half_up((km - km_from).abs() / dx) as i64; if k > 0 && (k as usize) < m - 1 { stop[k as usize] = true; } }
    let dd = dx * 1000.0;
    v[0] = 0.0;
    for k in 1..m {
        let mut a = t_.acc;
        if t_.power > 0.0 { let vv = v[k - 1].max(3.0); a = t_.acc.min(t_.power * 1000.0 / (t_.mass * 1000.0 * vv) - 9.81 * 0.002); }
        a -= 9.81 * g[k];
        let mut vn = (0f64).max(v[k - 1] * v[k - 1] + 2.0 * a * dd).sqrt();
        if vn < 1.0 { vn = lim[k].min(v[k - 1].max(1.0)); }
        v[k] = if stop[k] { 0.0 } else { lim[k].min(lim[k - 1]).min(vn) };
    }
    v[m - 1] = 0.0;
    for k in (0..m - 1).rev() { let b = (0.15f64).max(t_.brk + 9.81 * g[k + 1]); v[k] = v[k].min((v[k + 1] * v[k + 1] + 2.0 * b * dd).sqrt()); }
    for k in 1..m { t[k] = t[k - 1] + dd / (0.8f64).max((v[k] + v[k - 1]) / 2.0) / 60.0; }
    Prof { t, v, km0: km_from, m, dx }
}

// ---------------------------------------------------------------- konstruert ruteplan
#[derive(Clone, Default, Debug)]
pub struct TtEntry { pub stops: FastMap<String, (f64, f64)>, pub pass: Vec<f64>, pub planned: Vec<f64>, pub ref_arr: Option<f64> }
#[derive(Clone, Default, Debug)]
pub struct Timetable { pub map: FastMap<String, TtEntry>, pub gap: f64 }

// ---------------------------------------------------------------- tog
#[derive(Clone, Copy)]
pub struct Call { pub node: usize, pub arr: Option<f64>, pub dep: Option<f64>, pub dwell: Option<f64>, pub rel_arr: Option<f64>, pub rel_dep: Option<f64> }
#[derive(Clone)]
pub struct Train {
    pub rng_key: String, pub id: String, pub line: String, pub cat: Cat, pub t: Ty, pub len: f64, pub prio: i32, pub dir: i32, pub calls: Vec<Call>,
    pub seq: Vec<usize>, pub pos: Vec<i32>, pub stop_at: Vec<Option<(f64, f64)>>, pub stop_names: Vec<String>,
    pub run: Vec<f64>, pub loss: Vec<f64>, pub v_at: Vec<f64>, pub leg_f: Vec<f64>, pub sup: f64, pub dep0: f64, pub arr_sched: Option<f64>,
    pub planned_arr: Vec<f64>, pub planned_min: f64, pub synth: bool, pub nf: bool, pub arr_ref: Option<f64>, pub next_turn: Option<usize>, pub prev_turn: Option<usize>,
    /// arr_pub, dep_pub: ankomst og avgang i den publiserte ruten (Entur, eller mønsterets faste minutt, med flytting og
    /// addDwell), før en konstruert ruteplan overstyrer. turn_to: fast vending til dette toget (ekspressens omløp, exp_turns)
    pub arr_pub: Option<f64>, pub dep_pub: f64, pub turn_to: Option<usize>,
}
fn fmt_t0(t0: f64) -> String { format!("{:02}:{:02}", ((t0 / 60.0).floor() as i64).rem_euclid(24), round_half_up(t0 % 60.0) as i64) }
fn js(x: Option<f64>) -> f64 { x.unwrap_or(0.0) }

pub fn build_trains(d: &Data, i: &Infra, opt: &Opt) -> Vec<Train> { build_trains_base(d, i, opt).0 }

/// Som build_trains, men gir også stoppene slik de var før en konstruert ruteplan overstyrte dem. Da kan ruteplanen byttes
/// med apply_timetable uten å bygge togene på nytt: fartsprofiler, kjøretider og alt annet som ikke avhenger av ruteplanen,
/// er de samme.
pub fn build_trains_base(d: &Data, i: &Infra, opt: &Opt) -> (Vec<Train>, Vec<Vec<Call>>) {
    let future = opt.scenario != "today";
    let fp = opt.freight_pairs.unwrap_or(7.0);
    // togene fra data lånes og kopieres bare når valgene endrer dem (Cow)
    let mut list: Vec<std::borrow::Cow<DTrain>> = d.trains.iter().filter(|t| !t.opt4 || opt.exp4).filter(|t| match t.cat {
        Cat::Exp => opt.scenario == "plan",
        Cat::F6 => opt.scenario != "plan" || (if opt.keep_f6.is_empty() { t.keep_in_plan } else { opt.keep_f6.contains(&t.id) }) || opt.all_f6,
        Cat::Freight => t.rank < fp,
        Cat::Re => !future,
        Cat::Reg => !(future && t.line != "R60"),
        _ => true,
    }).map(std::borrow::Cow::Borrowed).collect();
    for tc in list.iter_mut() {
        // rorosFreight: de k siste godstogparene går over Rørosbanen og bruker bare Støren–Heimdal
        if tc.cat == Cat::Freight && opt.roros_freight > 0.0 && tc.rank >= fp - opt.roros_freight {
            let t = tc.to_mut();
            let nb = t.calls[0].node == "Eidsvoll"; let t0 = t.calls[0].dep.unwrap() + if nb { 420.0 } else { 0.0 };
            let mk = |n: &str, tm: Option<f64>| DCall { node: n.into(), arr: tm, dep: tm, dwell: None, rel_arr: None, rel_dep: None };
            t.calls = if nb { vec![mk("Støren", Some(t0)), mk("Heimdal", None)] } else { vec![mk("Heimdal", Some(t0)), mk("Støren", None)] };
        }
        // freightTrd: de første k godstogparene går til og fra Trondheim S i stedet for Heimdal
        let ftr = opt.freight_trd.unwrap_or(d.freight_trd);
        if tc.cat == Cat::Freight && tc.rank < ftr { let t = tc.to_mut(); for c in t.calls.iter_mut() { if c.node == "Heimdal" { c.node = "Trondheim S".into(); c.arr = c.arr.map(|x| x - 12.0); c.dep = c.dep.map(|x| x - 12.0); } } }
        // expSkip: ekspressen kjører forbi disse stasjonene (stoppet tas ut før rutetiden skaleres)
        if tc.cat == Cat::Exp && !opt.exp_skip.is_empty() { let t = tc.to_mut(); let n = t.calls.len(); let mut ix = 0; t.calls.retain(|c| { ix += 1; ix == 1 || ix == n || !opt.exp_skip.contains(&c.node) }); }
        if let (Some(et), Cat::Exp) = (opt.exp_time, tc.cat) {
            let t = tc.to_mut();
            let c0 = t.calls[0].dep.unwrap(); let tot = t.calls.last().unwrap().arr.unwrap() - c0; let k = et / tot;
            for c in t.calls.iter_mut() { c.arr = c.arr.map(|a| c0 + (a - c0) * k); c.dep = c.dep.map(|x| c0 + (x - c0) * k); c.dwell = None; }
        }
        if let (Some(ft), Cat::F6) = (opt.f6_time, tc.cat) {
            let t = tc.to_mut();
            let c0 = t.calls[0].dep.unwrap(); let tot = t.calls.last().unwrap().arr.unwrap() - c0; let k = ft / tot;
            for c in t.calls.iter_mut() { c.arr = c.arr.map(|a| c0 + (a - c0) * k); c.dep = c.dep.map(|x| c0 + (x - c0) * k); c.dwell = None; }
        }
        if opt.exp_tight && tc.cat == Cat::Exp {
            let t = tc.to_mut();
            let buf = opt.add_dwell.get("exp").cloned().unwrap_or_default(); let n = t.calls.len();
            let d0 = t.calls[0].dep;
            for (ix, c) in t.calls.iter_mut().enumerate() { let last = ix == n - 1; c.dwell = Some(if ix == 0 || last { 0.0 } else { 2.0 + buf.get(&c.node).cloned().unwrap_or(0.0) }); c.arr = if ix == 0 { d0 } else { None }; c.dep = if ix == 0 { d0 } else { None }; }
            t.dwell_add = t.calls[1..n - 1].iter().map(|c| buf.get(&c.node).cloned().unwrap_or(0.0)).sum();
            t.synth = true;
        } else if let Some(ad) = opt.add_dwell.get(tc.cat.name()) {
            let t = tc.to_mut();
            let mut acc = 0.0; let n = t.calls.len();
            for (ix, c) in t.calls.iter_mut().enumerate() { let arr = c.arr.map(|a| a + acc); if let Some(x) = ad.get(&c.node) { if *x != 0.0 && ix > 0 && ix < n - 1 { acc += x; } } c.arr = arr; c.dep = c.dep.map(|x| x + acc); c.dwell = None; }
            t.dwell_add = acc;
        }
        let sh = if opt.shift.is_empty() { 0.0 } else { opt.shift.get(&tc.id).cloned().unwrap_or(0.0) };
        if sh != 0.0 { let t = tc.to_mut(); for c in t.calls.iter_mut() { c.arr = c.arr.map(|a| a + sh); c.dep = c.dep.map(|x| x + sh); } }
    }
    // reCutNear: RE10 som ville passert Hamar innen så mange minutter fra en ekspress, snur på Hamar
    let exp_h: Vec<f64> = list.iter().filter(|t| t.cat == Cat::Exp).filter_map(|t| t.calls.iter().find(|c| c.node == "Hamar").and_then(|c| c.dep)).collect();
    // r60Slot: R60 tar plassen til R70-turen til Støren i samme time (innen 30 min) og får dens minutt
    let mut r60_skip: std::collections::HashSet<(usize, i64)> = std::collections::HashSet::new();
    if future && opt.r60_slot { if let Some((_, pt)) = d.patterns.iter().find(|(k, _)| k == "reg") {
        for (di, dir) in ["N", "S"].iter().enumerate() {
            let off = opt.reg.get(&format!("reg{}", dir)).cloned().unwrap_or(0.0) % 60.0; let first = if di == 0 { "Støren" } else { "Trondheim S" };
            let n_dep = ((pt.last[di] - pt.first[di]) / 60.0).floor() as i64 + 1; let mut used = vec![false; list.len()]; let mut t0 = pt.first[di] + off;
            for dk in 0..n_dep {
                let mut best: Option<(usize, f64)> = None;
                for (ix, t) in list.iter().enumerate() { if t.line != "R60" || used[ix] || t.calls[0].node != first { continue; } let dd = (t.calls[0].dep.unwrap() - t0).abs(); if dd <= 30.0 && best.map_or(true, |b| dd < b.1) { best = Some((ix, dd)); } }
                if let Some((ix, _)) = best { used[ix] = true; r60_skip.insert((di, dk)); let sh = t0 - list[ix].calls[0].dep.unwrap(); for c in list[ix].to_mut().calls.iter_mut() { c.arr = c.arr.map(|a| a + sh); c.dep = c.dep.map(|x| x + sh); } }
                t0 += 60.0;
            }
        }
    } }
    if future {
        for (key, pt) in &d.patterns {
            for (di, dir) in ["N", "S"].iter().enumerate() {
                let off = opt.reg.get(&format!("{}{}", key, dir)).cloned().unwrap_or(0.0) % 60.0;
                let stops = if di == 0 { &pt.n } else { &pt.s };
                let mut add = |stops: &Vec<DCall>, t0: f64, key: String| {
                    // shift virker også på mønstertogene: id-en følger minuttet i mønsteret, tidene flyttes
                    let id0 = format!("{} {} {}", pt.line, stops[0].node, fmt_t0(t0));
                    let t0 = t0 + opt.shift.get(&id0).cloned().unwrap_or(0.0);
                    // addDwell virker også på mønstertogene: ekstra opphold forskyver resten av turen
                    let adp = opt.add_dwell.get(pt.cat.name()); let mut acc = 0.0; let ns = stops.len();
                    let cl: Vec<DCall> = stops.iter().enumerate().map(|(ix, c)| { let ra = c.rel_arr.map(|x| x + acc); if let Some(m) = adp { if let Some(x) = m.get(&c.node) { if ix > 0 && ix < ns - 1 { acc += x; } } } DCall { node: c.node.clone(), dwell: c.dwell, rel_arr: ra, rel_dep: c.rel_dep.map(|x| x + acc), arr: if ix == 0 { Some(t0) } else { None }, dep: if ix == 0 { Some(t0) } else { None } } }).collect();
                    list.push(std::borrow::Cow::Owned(DTrain { sets: 1, rng_key: Some(key), id: id0, line: pt.line.clone(), cat: pt.cat, calls: cl, keep_in_plan: false, rank: -1.0, synth: true, dwell_add: acc, opt4: false }));
                };
                let n_dep = ((pt.last[di] - pt.first[di]) / 60.0).floor() as i64 + 1;
                let mut t0 = pt.first[di] + off;
                for dk in 0..n_dep {
                    // storenEvery: bare hver n-te R70 går helt til Støren, de andre snur på Melhus
                    let hr = if key == "re" && opt.re_cut_near > 0.0 { stops.iter().find(|c| c.node == "Hamar").and_then(|c| c.rel_dep) } else { None };
                    let cut_r = ((key == "reg" && opt.storen_every > 1 && dk % opt.storen_every != 0) || hr.map_or(false, |h0| exp_h.iter().any(|h| (h - (t0 + h0)).abs() <= opt.re_cut_near))) && pt.extra.is_some();
                    if key == "reg" && r60_skip.contains(&(di, dk)) { } else if cut_r { let ex = pt.extra.as_ref().unwrap(); let es = if di == 0 { &ex.0 } else { &ex.1 }; add(es, t0 + ex.2[di] - 30.0, format!("{}|{}|{}|h", pt.line, dir, dk)); } else { add(stops, t0, format!("{}|{}|{}|h", pt.line, dir, dk)); }
                    if opt.extra && !(key == "reg" && !opt.reg_extra) { if let Some(ex) = &pt.extra { let es = if di == 0 { &ex.0 } else { &ex.1 }; add(es, t0 + ex.2[di], format!("{}|{}|{}|k", pt.line, dir, dk)); } }
                    t0 += 60.0;
                }
            }
        }
    }
    let tt = opt.timetable.clone(); let sig = speed_sig(i);
    let mut trains: Vec<Train> = list.iter().map(|src| {
        let nf = (src.cat == Cat::F6 || src.cat == Cat::Night) && future && opt.f6new;   // F6 og nattoget kjører nye fjerntog i 2033
        let t_ = if nf { ty_new_f6() } else { ty(src.cat) }; let len = if src.cat == Cat::Exp { t_.len * f64::from(src.sets) } else if src.cat == Cat::Freight { opt.freight_len.unwrap_or(t_.len) } else { t_.len };
        // nye fjerntog: åtte vogner, 220 m, på alle F6 og nattog (ty_new_f6) [K: Norske tog, nye fjerntog; Global Railway Review 2023]
        let mut calls: Vec<Call> = src.calls.iter().map(|c| Call { node: i.by_name[&c.node], arr: c.arr, dep: c.dep, dwell: c.dwell, rel_arr: c.rel_arr, rel_dep: c.rel_dep }).collect();
        let o = calls[0].node; let dn = calls.last().unwrap().node; let (okm, dkm) = (i.nodes[o].km, i.nodes[dn].km);
        let dir: i32 = if dkm > okm { 1 } else { -1 };
        let mut seq: Vec<usize> = (0..i.res.len()).filter(|&r| { let km = i.rn(r).km; if dir > 0 { km >= okm - 1e-6 && km <= dkm + 1e-6 } else { km <= okm + 1e-6 && km >= dkm - 1e-6 } }).collect();
        if dir < 0 { seq.reverse(); }
        let mut pos = vec![-1i32; i.res.len()]; for (k, &r) in seq.iter().enumerate() { pos[r] = k as i32; }
        let mids: Vec<f64> = calls[1..calls.len() - 1].iter().map(|c| i.nodes[c.node].km).collect();
        let prof = profile(i, sig, src.cat, nf, okm, dkm, &mids);
        let t_at: Vec<f64> = seq.iter().map(|&r| prof.t[prof.at(i.rn(r).km)]).collect();
        let v_at: Vec<f64> = seq.iter().map(|&r| prof.v[prof.at(i.rn(r).km)]).collect();
        // holdeplasser uten kryssingsspor (bare de kan ligge mellom to noder i seq), i samme rekkefølge som calls
        let halts: Vec<(f64, f64)> = calls.iter().filter_map(|c| { let nd = &i.nodes[c.node]; if nd.kind == "halt" && !nd.dbl { Some((nd.km, (0.5f64).max(js(c.dep) - js(c.arr)))) } else { None } }).collect();
        let sup_o = opt.sup.get(src.cat.name()).cloned();
        let run: Vec<f64> = (1..seq.len()).map(|k| {
            let (ka, kb) = (i.rn(seq[k - 1]).km, i.rn(seq[k]).km);
            let mut dwell = 0.0;
            for &(km, dw) in &halts { if if dir > 0 { km > ka && km < kb } else { km < ka && km > kb } { dwell += dw; } }
            t_at[k] - t_at[k - 1] + dwell
        }).collect();
        if src.synth {
            let c0 = calls[0].dep.unwrap(); let mut tc = c0;
            for ix in 1..calls.len() {
                if calls[ix].rel_arr.is_some() && sup_o.is_none() { calls[ix].arr = Some(c0 + calls[ix].rel_arr.unwrap()); calls[ix].dep = Some(c0 + calls[ix].rel_dep.unwrap()); continue; }
                let kk = prof.at(i.nodes[calls[ix].node].km); let kp = prof.at(i.nodes[calls[ix - 1].node].km);
                tc += (prof.t[kk] - prof.t[kp]) * (1.0 + sup_o.unwrap_or(t_.sup));
                let a = round_half_up(tc * 2.0) / 2.0; calls[ix].arr = Some(a); calls[ix].dep = Some(a + calls[ix].dwell.unwrap_or(0.0)); tc = calls[ix].dep.unwrap();
            }
        }
        let mut leg_f = vec![0.0; seq.len()]; let mut prev_k = 0usize; let mut prev_dep = calls[0].dep;
        for ix in 1..calls.len() {
            let c = &calls[ix]; let nr = i.nodes[c.node].r; if nr < 0 { continue; } let k = pos[nr as usize]; if k < 0 { continue; } let k = k as usize;
            if c.arr.is_none() || prev_dep.is_none() { continue; }
            let tech: f64 = run[prev_k..k].iter().sum();
            let f = if tech > 0.0 { (1.35f64).min((c.arr.unwrap() - prev_dep.unwrap()) / tech) } else { 0.0 };
            for j in prev_k..k { leg_f[j] = f; }
            prev_k = k; prev_dep = c.dep;
        }
        // grunnrutetid: reisetid i den opprinnelige ruten (Entur, eller mønsterets relative tider), før en konstruert ruteplan
        // overstyrer stoppene. Flytting (shift) endrer ikke reisetiden; ekstra opphold (addDwell) trekkes fra. Mønstertog med
        // eget tillegg (sup) regnes fra fartsprofilen uten addDwell, så der er ingenting å trekke fra.
        let dwell_in = if src.synth && sup_o.is_some() && src.calls.iter().any(|c| c.rel_arr.is_some()) { 0.0 } else { src.dwell_add };
        let orig_run = match (calls.last().unwrap().arr, calls[0].dep) { (Some(a), Some(d0)) => a - d0 - dwell_in, _ => 0.0 };
        let loss = v_at.iter().map(|&v| if v != 0.0 { (v / (2.0 * t_.acc) + v / (2.0 * t_.brk)) / 60.0 } else { 0.0 }).collect();
        let nc = calls.len();
        let stop_names = calls.iter().enumerate().filter(|(ix, _)| *ix > 0 && *ix < nc - 1).map(|(_, c)| i.nodes[c.node].name.clone()).collect();
        // stop_at, dep0, arr_sched, arr_ref, planned_arr og vending fylles av apply_timetable
        let stop_at = vec![None; i.res.len()]; let (dep0, arr_sched) = (0.0, None);
        Train { rng_key: src.rng_key.clone().unwrap_or_else(|| src.id.clone()), id: src.id.clone(), line: src.line.clone(), cat: src.cat, t: t_, len, prio: if src.cat == Cat::Exp && !opt.priority { 2 } else if opt.prio_f6 && src.cat == Cat::Exp { 4 } else if opt.prio_f6 && (src.cat == Cat::F6 || src.cat == Cat::Night) { 3 } else if opt.prio_f6 { t_.prio } else if opt.prio_r70 && src.cat == Cat::Exp { 4 } else if opt.prio_r70 && src.line == "R70" { 3 } else { t_.prio }, dir, calls, seq, pos, stop_at, stop_names, run, loss, v_at, leg_f, sup: sup_o.unwrap_or(t_.sup), dep0, arr_sched, planned_arr: vec![], planned_min: orig_run, synth: src.synth, nf, arr_ref: None, next_turn: None, prev_turn: None, arr_pub: None, dep_pub: 0.0, turn_to: None }
    }).collect();
    // ekspressens omløp: fast vending på endestasjonene
    if trains.iter().any(|t| t.cat == Cat::Exp) {
        let ix: FastMap<&str, usize> = trains.iter().enumerate().map(|(k, t)| (t.id.as_str(), k)).collect();
        let pairs: Vec<(usize, usize)> = exp_turns(d, opt.exp4).iter().filter_map(|(a, b)| Some((*ix.get(a.as_str())?, *ix.get(b.as_str())?))).collect();
        for (a, b) in pairs { trains[a].turn_to = Some(b); }
    }
    let base: Vec<Vec<Call>> = trains.iter().map(|t| t.calls.clone()).collect();
    apply_timetable(i, &mut trains, &base, tt.as_deref());
    (trains, base)
}

/// Legger ruteplanen tt (eller ingen) over tog bygd med build_trains_base; base er stoppene derfra. Togene kan ha hatt en
/// annen ruteplan før. Alt som avhenger av ruteplanen, regnes på nytt, akkurat som i build_trains: stoppene, stop_at, dep0,
/// arr_sched, arr_ref, planned_arr og vendingene.
pub fn apply_timetable(i: &Infra, trains: &mut [Train], base: &[Vec<Call>], tt: Option<&Timetable>) {
    for (tr, b) in trains.iter_mut().zip(base) {
        tr.calls.copy_from_slice(b);
        let tte = tt.and_then(|t| t.map.get(&tr.id));
        if let Some(e) = tte { for c in tr.calls.iter_mut() { if let Some(x) = e.stops.get(&i.nodes[c.node].name) { c.arr = Some(x.0); c.dep = Some(x.1); } } }
        for x in tr.stop_at.iter_mut() { *x = None; }
        let nc = tr.calls.len();
        for (ix, c) in tr.calls.iter().enumerate() { if ix > 0 && ix < nc - 1 { let r = i.nodes[c.node].r; if r >= 0 { tr.stop_at[r as usize] = Some((js(c.arr), js(c.dep))); } } }
        tr.dep0 = tr.calls[0].dep.unwrap(); tr.arr_sched = tr.calls.last().unwrap().arr;
        tr.arr_ref = tte.and_then(|e| e.ref_arr);
        tr.arr_pub = b.last().unwrap().arr; tr.dep_pub = b[0].dep.unwrap_or(tr.dep0);
        tr.next_turn = None; tr.prev_turn = None;
        let mut p = std::mem::take(&mut tr.planned_arr); p.clear();
        // en konstruert ruteplan med like mange noder overstyrer, så da trengs ikke beregningen
        match tte { Some(e) if e.planned.len() == tr.seq.len() => p.extend_from_slice(&e.planned),
            _ => {
                let n = tr.seq.len(); p.reserve(n); p.push(tr.dep0); let mut dep = tr.dep0;
                for k in 1..n {
                    let a = dep + tr.run[k - 1] * (1.0 + tr.sup).max(tr.leg_f[k - 1]);
                    let c = tr.stop_at[tr.seq[k]];
                    p.push(a); dep = match c { Some((_, d)) => (a + 0.5).max(d), None => a };
                }
            } }
        tr.planned_arr = p;
    }
    // fast vending (ekspressens omløp på Oslo S og Trondheim S), uansett hvor lang vendetiden blir i ruteplanen
    for ti in 0..trains.len() { if let Some(nx) = trains[ti].turn_to { trains[ti].next_turn = Some(nx); trains[nx].prev_turn = Some(ti); } }
    // vending
    for ti in 0..trains.len() {
        let end = *trains[ti].seq.last().unwrap();
        if i.rn(end).tracks >= 99 { continue; }
        let a_s = js(trains[ti].arr_sched);
        let mut best: Option<usize> = None;
        for u in 0..trains.len() {
            let tu = &trains[u];
            if u != ti && tu.seq[0] == end && tu.line == trains[ti].line && tu.dep0 > a_s && tu.dep0 - a_s < 90.0 && tu.prev_turn.is_none() {
                if best.map_or(true, |b| tu.dep0 < trains[b].dep0) { best = Some(u); }
            }
        }
        if let Some(nx) = best { trains[ti].next_turn = Some(nx); trains[nx].prev_turn = Some(ti); }
    }
}

// ---------------------------------------------------------------- simulering
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum St { Pending, Wait, Run, Done }
#[derive(Clone, Debug)]
pub enum Why { None, Train(usize), Blocked, Full(usize), Busy(usize), Short(usize) }
#[derive(Clone, Copy)]
pub struct Ch { pub l: usize, pub b: usize, pub t_in: f64, pub t_out: f64 }
#[derive(Clone, Copy, Debug)]
pub struct LogE { pub k: usize, pub km: f64, pub arr: f64, pub dep: Option<f64> }
#[derive(Clone, Debug)]
pub struct WaitE { pub node: usize, pub t0: f64, pub t1: f64, pub why: Why }
#[derive(Clone)]
pub struct Dyn {
    pub k: usize, pub st: St, pub log: Vec<LogE>, pub waits: Vec<WaitE>, pub delay: f64, pub stopped: bool, pub wait_start: Option<f64>, pub wait_why: Why,
    pub chain: Vec<Ch>, pub ci: usize, pub entry_delay: f64, pub link_extra: Vec<f64>, pub rng: Rng, pub woke: Option<f64>, pub poll: Option<f64>, pub arr: Option<f64>,
    pub arr_delay: f64, pub wait_min: f64, pub next_turn: Option<usize>, pub prev_turn: Option<usize>,
}
#[derive(Clone, Copy)]
enum Ev { Start, Ready, Retry, Arrive, Free(usize), FreeLink(usize) }
struct E { t: f64, s: u64, ev: Ev, tr: usize }
impl E { #[inline(always)] fn before(&self, o: &E) -> bool { self.t < o.t || (self.t == o.t && self.s < o.s) } }
// BinaryHeap tar største element først. Snu sorteringen for å behandle tidligste hendelse først.
impl PartialEq for E { fn eq(&self, o: &Self) -> bool { self.t == o.t && self.s == o.s } }
impl Eq for E {}
impl PartialOrd for E { fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> { Some(self.cmp(o)) } }
impl Ord for E { fn cmp(&self, o: &Self) -> std::cmp::Ordering { o.t.partial_cmp(&self.t).unwrap().then(o.s.cmp(&self.s)) } }

pub struct SimResult { today: bool, pub trains: std::sync::Arc<Vec<Train>>, pub dy: Vec<Dyn>, pub stuck: Vec<usize>, pub node_wait_pax: Vec<f64>, pub node_wait_fr: Vec<f64> }

/// Én simulert dag. trains er bygd med build_trains for de samme valgene. Togene endres ikke under simuleringen, så
/// samme Arc<Vec<Train>> kan brukes for mange dager som bare skiller seg i random/seed/events/blocks/t_end
/// (build_trains leser ikke disse valgene); en Vec<Train> kan også sendes direkte.
pub fn simulate_with(i: &Infra, trains: impl Into<std::sync::Arc<Vec<Train>>>, opt: &Opt) -> SimResult {
    let trains: std::sync::Arc<Vec<Train>> = trains.into();
    let nt = trains.len();
    let rnd = opt.random.clone();
    let mut occ: Vec<Vec<usize>> = vec![vec![]; i.res.len()];
    let mut link_in: Vec<Vec<usize>> = vec![vec![]; i.links.len()];
    let mut last_arr: Vec<(f64, i32)> = vec![(-1e9, 0); i.res.len()];
    let mut dbl_last: Vec<[f64; 2]> = vec![[-1e9, -1e9]; i.links.len()];
    let sim_entry = &i.sim_entry;
    // ventende hendelser sortert synkende etter (t, løpenummer): neste hendelse ligger sist. Nye hendelser havner som
    // regel nær slutten (kort tid fram), så innsetting flytter få elementer; rekkefølgen er den samme som i en haug.
    let mut heap: Vec<E> = Vec::with_capacity(1024);
    // hendelser langt fram (mer enn NEAR minutter) i en vanlig haug, så den sorterte listen holdes kort
    let mut far: BinaryHeap<E> = BinaryHeap::with_capacity(512);
    const NEAR: f64 = 2.0;
    let mut seq_no: u64 = 0;
    // hendelser med t lik nåtiden går i en FIFO-kø (de har størst løpenummer og kommer i rekkefølge); neste hendelse er
    // den minste av toppen av haugen og fronten av køen etter (t, løpenummer), altså samme rekkefølge som én haug
    let mut fifo: VecDeque<E> = VecDeque::with_capacity(256);
    let mut waiting: Vec<usize> = vec![]; let mut in_wait = vec![false; nt];
    let mut nwp = vec![0.0; i.res.len()]; let mut nwf = vec![0.0; i.res.len()];
    let seed = if opt.seed == 0.0 { 1.0 } else { opt.seed };
    let mut dy: Vec<Dyn> = trains.iter().map(|tr| {
        let mut rng = Rng::new(to_u32(seed * 2654435761.0) ^ hash_id(&tr.rng_key));
        let mut le = vec![0.0; tr.seq.len()]; let mut d0 = 0.0;
        if let Some(r) = &rnd {
            let oslo = i.rn(tr.seq[0]).km < 1.0 && tr.cat != Cat::Freight && !(opt.exp_shield && tr.cat == Cat::Exp);   // expShield: ekspressen skjermes gjennom Oslo
            let pp = if tr.cat == Cat::Freight { r.p_fr } else if oslo { r.p_oslo * if opt.ertms { opt.ertms_oslo_f } else { 1.0 } } else { r.p_pax * if tr.cat == Cat::Reg { r.reg_f } else { 1.0 } };
            let mm = if tr.cat == Cat::Freight { r.m_fr } else if oslo { r.m_oslo } else { r.m_pax };
            d0 = if rng.next() < pp { rng.expo(mm) } else { 0.0 };
            for li in 0..tr.seq.len() - 1 {
                let l = &i.links[tr.seq[li].min(tr.seq[li + 1])]; let km = (i.rn(tr.seq[li + 1]).km - i.rn(tr.seq[li]).km).abs();
                let pl = (if l.dbl && i.rn(tr.seq[li]).km < 130.0 { r.oslo_link } else { 1.0 }) * r.p_link_km * km * if l.ertms { opt.ertms_link_f } else { 1.0 };
                if rng.next() < pl { le[li] = rng.expo(r.m_link); }
            }
        }
        for (id, dl) in &opt.events { if id == &tr.id { d0 += dl; } }
        Dyn { k: 0, st: St::Pending, log: Vec::with_capacity(tr.seq.len() + 2), waits: vec![], delay: d0, stopped: false, wait_start: None, wait_why: Why::None, chain: vec![], ci: 0, entry_delay: d0, link_extra: le, rng, woke: None, poll: None, arr: None, arr_delay: 0.0, wait_min: 0.0, next_turn: tr.next_turn, prev_turn: tr.prev_turn }
    }).collect();
    // Vurder uferdige tog med prioritet over 1 i indeksrekkefølge.
    // Tog som ennå ikke har startet, kan få forkjørsrett fra 90 minutter før avgang.
    let sprio: Vec<i32> = trains.iter().map(|t| t.prio).collect();
    let start_t: Vec<f64> = (0..nt).map(|t| trains[t].dep0 + dy[t].entry_delay).collect();
    let mut by_start: Vec<usize> = (0..nt).filter(|&t| sprio[t] > 1).collect();
    by_start.sort_by(|&a, &b| start_t[a].partial_cmp(&start_t[b]).unwrap().then(a.cmp(&b)));
    // active[q] (q = 1, 2, 3): aktive tog med prio > q, altså kandidatene når toget som vil kjøre har prio q
    let mut act_ptr = 0usize; let mut active: [Vec<usize>; 4] = [vec![], Vec::with_capacity(nt), Vec::with_capacity(nt), Vec::with_capacity(nt)]; let mut is_act = vec![false; nt];
    macro_rules! activate { ($t:expr) => {{ let t = $t; if sprio[t] > 1 && !is_act[t] { is_act[t] = true; for q in 1..4 { if sprio[t] > q as i32 { let a = &mut active[q]; let p = a.partition_point(|&x| x < t); a.insert(p, t); } } } }}; }
    let mut chain_buf: Vec<Ch> = Vec::with_capacity(64);
    let mut now = f64::NAN;   // NaN før løkken: da går alt i haugen
    macro_rules! push { ($t:expr, $ev:expr, $tr:expr) => {{ let t: f64 = $t; let e = E { t, s: seq_no, ev: $ev, tr: $tr }; seq_no += 1; if t == now && fifo.back().map_or(true, |b| b.t <= t) { fifo.push_back(e); } else if !(t <= now + NEAR) { far.push(e); } else { let p = heap.partition_point(|x| x.t > t || (x.t == t && x.s > e.s)); heap.insert(p, e); } }}; }
    for (ti, tr) in trains.iter().enumerate() { if dy[ti].prev_turn.is_none() { push!(tr.dep0 + dy[ti].entry_delay, Ev::Start, ti); } }
    let link_of = |a: usize, b: usize| a.min(b);
    let prio_of = |dy: &Vec<Dyn>, t: usize| -> i32 { if trains[t].cat == Cat::Exp && opt.prio_drop.map_or(false, |p| dy[t].delay > p) { 2 } else { trains[t].prio } };
    // kjøretidene er (i praksis alltid) ikke-negative; da vokser den tekniske tiden monotont, og predict kan avbryte tidlig
    let run_nonneg: Vec<bool> = trains.iter().map(|t| t.run.iter().all(|&x| x >= 0.0)).collect();
    // Brukes bare der svaret forkastes når det er mer enn 90 min fram (thh - now > 90). Svaret er max(p, tech), og når
    // p eller en delsum av tech (som bare vokser) allerede er mer enn 90 min fram, gir den samme utfall og returneres straks.
    let predict = |dy: &Vec<Dyn>, now: f64, h: usize, n: usize| -> f64 {
        let tr = &trains[h]; let d = &dy[h];
        if d.st == St::Done { return f64::INFINITY; }
        let k = tr.pos[n]; if k < 0 || (k as usize) < d.k { return f64::NEG_INFINITY; } let k = k as usize;
        if d.st == St::Pending && d.prev_turn.map_or(false, |p| dy[p].st != St::Done) && now - tr.dep0 > 15.0 { return f64::INFINITY; }
        let dd = if d.st == St::Pending { (0f64).max(now - tr.dep0) } else { d.delay };
        let span = tr.planned_arr[k] - tr.planned_arr[d.k]; let rec = span * tr.sup / (1.0 + tr.sup);
        let p = tr.planned_arr[k] + (0f64).max(dd - rec);
        if p - now > 90.0 { return p; }
        let base = if d.st == St::Run { d.chain.last().unwrap().t_out } else if d.st == St::Pending { now.max(tr.dep0 + d.entry_delay) } else { now };
        let from = if d.st == St::Run { tr.pos[d.chain.last().unwrap().b] as usize } else { d.k };
        if from > k { return p; }
        let mut tech = base;
        if run_nonneg[h] { for j in from..k { tech += tr.run[j]; if tech - now > 90.0 { return tech; } } } else { for j in from..k { tech += tr.run[j]; } }
        p.max(tech)
    };
    let dir_of = |dy: &Vec<Dyn>, u: usize| -> i32 { if dy[u].st == St::Done { if let Some(nx) = dy[u].next_turn { return trains[nx].dir; } } trains[u].dir };
    let mut guard = 0u32; let max_t = opt.t_end.unwrap_or(3.0 * 1440.0);
    loop {
        // neste hendelse: den minste av fronten av køen, slutten av den sorterte listen og toppen av haugen
        let mut src = 0u8; let mut best: Option<&E> = fifo.front();
        if let Some(h) = heap.last() { if best.map_or(true, |b| h.before(b)) { best = Some(h); src = 1; } }
        if let Some(h) = far.peek() { if best.map_or(true, |b| h.before(b)) { src = 2; } else if best.is_none() { break; } } else if best.is_none() { break; }
        let e = match src { 0 => fifo.pop_front().unwrap(), 1 => heap.pop().unwrap(), _ => far.pop().unwrap() };
        guard += 1; if guard > 400000 { eprintln!("advarsel: simuleringen stoppet etter 400 000 hendelser (mulig vranglås); dagen er ufullstendig"); break; }
        now = e.t; if now > max_t { break; }
        let ti = e.tr;
        match e.ev {
            Ev::Start => {
                let o = trains[ti].seq[0];
                if i.rn(o).tracks < 99 && dy[ti].prev_turn.is_none() {
                    if i.rn(o).tracks - (occ[o].len() as i32) < 1 { push!(now + 1.0, Ev::Start, ti); continue; }
                    occ[o].push(ti);
                }
                let d = &mut dy[ti]; d.st = St::Wait; d.k = 0; d.stopped = false;
                activate!(ti);
                d.log.push(LogE { k: 0, km: i.rn(o).km, arr: now, dep: None });
                let t = now.max(trains[ti].dep0 + d.entry_delay); push!(t, Ev::Ready, ti);
            }
            Ev::Ready | Ev::Retry => {
                if dy[ti].st != St::Wait { continue; }
                if matches!(e.ev, Ev::Retry) && !in_wait[ti] { continue; }
                let tr = &trains[ti]; let cur = tr.seq[dy[ti].k];
                let c0 = if dy[ti].k == 0 { Some(tr.dep0 + dy[ti].entry_delay) } else { tr.stop_at[cur].map(|x| x.1) };
                if let Some(cd) = c0 { if now < cd - 1e-9 { push!(cd, Ev::Ready, ti); continue; } }
                let was_stopped = dy[ti].stopped;
                // forsinkelsen oppdateres også mens toget står: mot rutens avgang fra denne noden
                { let k = dy[ti].k; let sd = if k == 0 { tr.dep0 } else if let Some(x) = tr.stop_at[cur] { x.1 } else { tr.planned_arr[k] }; dy[ti].delay = dy[ti].delay.max(now - sd); }
                while act_ptr < by_start.len() && !(start_t[by_start[act_ptr]] > now + 90.0) { activate!(by_start[act_ptr]); act_ptr += 1; }
                // ---- tryGo
                let ey = if opt.exp_yield.is_empty() { None } else { opt.exp_yield.get(tr.cat.name()).copied() };
                chain_buf.clear();
                let res: Result<(), Why> = (|| {
                    let chain = &mut chain_buf;
                    let k = dy[ti].k; let mut t = now;
                    let delay = dy[ti].delay;
                    let delayed = delay > 0.5; let f = if delayed { 1.0 } else { 1.0 + tr.sup };
                    for j in k..tr.seq.len() - 1 {
                        let a = tr.seq[j]; let b = tr.seq[j + 1]; let l = link_of(a, b); let ld = &i.links[l];
                        // opptatt enkeltsporstrekning: avvis før kjøretiden regnes ut (den brukes ikke da)
                        if !ld.dbl && !link_in[l].is_empty() { return Err(Why::Train(link_in[l][0])); }
                        let dt = tr.run[j] * (if delayed { 1.0 } else { f.max(tr.leg_f[j]) }) + (if j == k && dy[ti].stopped { tr.loss[k] } else { 0.0 }) + dy[ti].link_extra[j];
                        let blocked = |t0: f64, t1: f64| opt.blocks.iter().any(|bk| bk.0 == l && t0 < bk.1 + bk.2 && t1 > bk.1);
                        if ld.dbl {
                            let di = if tr.dir > 0 { 0 } else { 1 };
                            let ta = (t + dt).max(dbl_last[l][di] + if ld.ertms { opt.ertms_headway } else { HEADWAY });
                            if blocked(t, ta) { return Err(Why::Blocked); }
                            chain.push(Ch { l, b, t_in: t, t_out: ta }); t = ta;
                        } else {
                            if blocked(t, t + dt) { return Err(Why::Blocked); }
                            chain.push(Ch { l, b, t_in: t, t_out: t + dt }); t += dt;
                        }
                        let bn = i.rn(b); let last = j + 1 == tr.seq.len() - 1;
                        let free_b = bn.tracks - occ[b].len() as i32;
                        // ledig spor for dette toget: korte spor kan bare brukes av tog som får plass, og korte tog settes der først
                        let free_t = if bn.short_tracks == 0 || tr.len <= bn.short_len { free_b } else {
                            let lo = occ[b].iter().filter(|&&u| trains[u].len > bn.short_len).count() as i32; let so = occ[b].len() as i32 - lo;
                            bn.tracks - bn.short_tracks - lo - (so - bn.short_tracks).max(0) };
                        if last && bn.tracks < 99 && free_t < 1 { return Err(Why::Full(b)); }
                        if bn.tracks >= 99 || last { break; }
                        let fits = bn.tracks >= 99 || tr.len <= bn.len;
                        let same = occ[b].iter().filter(|&&u| dir_of(&dy, u) == tr.dir).count() as i32;
                        let long_ok = bn.short_tracks == 0 || tr.len <= bn.short_len || (occ[b].iter().filter(|&&u| trains[u].len > bn.short_len && dir_of(&dy, u) == tr.dir).count() as i32) < bn.tracks - bn.short_tracks - 1;   // låsefri regel for lange tog
                        if fits && free_t >= 1 && same < bn.tracks - 1 && long_ok { break; }
                        if free_b < 1 { return Err(Why::Full(b)); }
                        if tr.stop_at[b].is_some() { return Err(if fits { Why::Busy(b) } else { Why::Short(b) }); }
                    }
                    let end = *chain.last().unwrap(); let end_node = end.b; let t_end = end.t_out;
                    if i.rn(end_node).tracks < 99 {
                        let pt = prio_of(&dy, ti);
                        let ek = i.rn(end_node).km; let ck = i.rn(cur).km;
                        // samme tog og rekkefølge som en løkke over alle tog med prio > pt; sjekkene er rene, så de billige tas før predict
                        let cand: &[usize] = if (1..4).contains(&pt) { &active[pt as usize] } else { &[] };
                        for &h in cand.iter() {
                            if sprio[h] <= pt { continue; }
                            let hd = &dy[h]; let th_ = &trains[h];
                            if hd.st == St::Pending && th_.dep0 + hd.entry_delay > now + 90.0 { continue; }
                            if h == ti || hd.st == St::Done || prio_of(&dy, h) <= pt { continue; }
                            // f6Drop: F6 og nattog holdes ikke igjen for en ekspress som er mer enn f6Drop minutter forsinket
                            // expYield: togslaget holdes ikke igjen for en ekspress som er mer enn så mange minutter forsinket
                            if th_.cat == Cat::Exp { if let Some(y) = ey { if hd.delay > y { continue; } } }
                            if let Some(fd) = opt.f6_drop { if th_.cat == Cat::Exp && (tr.cat == Cat::F6 || tr.cat == Cat::Night) && hd.delay > fd { continue; } }
                            if hd.st == St::Wait && hd.stopped && now - hd.wait_start.unwrap_or(now) > 10.0 { continue; }
                            let hk = i.rn(th_.seq[hd.k]).km;
                            let ahead = if th_.dir != tr.dir { if tr.dir > 0 { hk >= ek - 1e-6 } else { hk <= ek + 1e-6 } } else if tr.dir > 0 { hk <= ck + 1e-6 } else { hk >= ck - 1e-6 };
                            if !ahead { continue; }
                            if hd.st == St::Pending && th_.seq[0] == end_node { continue; }
                            let thh = predict(&dy, now, h, end_node);
                            if !thh.is_finite() || thh - now > 90.0 { continue; }
                            if i.rn(cur).tracks < 99 && th_.pos[cur] >= hd.k as i32 {
                                let free_ex = i.rn(cur).tracks - occ[cur].iter().filter(|&&u| u != h).count() as i32;
                                let same_ex = occ[cur].iter().filter(|&&u| u != h && dir_of(&dy, u) == th_.dir).count() as i32;
                                if free_ex < 1 || (th_.stop_at[cur].is_some() && same_ex >= i.rn(cur).tracks - 1) { continue; }
                            }
                            let tx = if sim_entry[end_node] { 0.5 } else { TX };
                            if thh < t_end + if th_.dir != tr.dir { tx } else if opt.ertms && in_ertms(i.rn(end_node).km) { opt.ertms_headway } else { HEADWAY } { return Err(Why::Train(h)); }
                            if thh < t_end + 20.0 && i.rn(end_node).tracks - (occ[end_node].len() as i32) < 2 { return Err(Why::Train(h)); }
                        }
                    }
                    Ok(())
                })();
                match res {
                    Ok(()) => {
                        let chain = &chain_buf;
                        // depart
                        let k = dy[ti].k; let cur = trains[ti].seq[k];
                        if dy[ti].stopped { let ws = dy[ti].wait_start.unwrap(); let why = dy[ti].wait_why.clone(); dy[ti].waits.push(WaitE { node: cur, t0: ws, t1: now, why }); if trains[ti].cat == Cat::Freight { nwf[cur] += now - ws; } else { nwp[cur] += now - ws; } }
                        { let d = &mut dy[ti]; let lg = d.log.last_mut(); match lg { Some(l) if l.k == k => l.dep = Some(now), _ => d.log.push(LogE { k, km: i.rn(cur).km, arr: now, dep: Some(now) }) } d.stopped = false; d.st = St::Run; }
                        if in_wait[ti] { in_wait[ti] = false; waiting.retain(|&w| w != ti); }
                        push!(now + CLEAR, Ev::Free(cur), ti);
                        let nch = chain.len();
                        for (ci, c) in chain.iter().enumerate() {
                            let ld = &i.links[c.l];
                            if ld.dbl { dbl_last[c.l][if trains[ti].dir > 0 { 0 } else { 1 }] = c.t_out; } else { link_in[c.l].push(ti); }
                            if ci == nch - 1 { occ[c.b].push(ti); }
                        }
                        let first_out = chain[0].t_out;
                        dy[ti].chain.clear(); dy[ti].chain.extend_from_slice(chain); dy[ti].ci = 0;
                        for &w in &waiting { if dy[w].woke != Some(now) { dy[w].woke = Some(now); push!(now, Ev::Retry, w); } }
                        push!(first_out, Ev::Arrive, ti);
                    }
                    Err(why) => {
                        let d = &mut dy[ti];
                        if !d.stopped { d.stopped = true; d.wait_start = Some(now); }
                        d.wait_why = why; d.st = St::Wait;
                        if !in_wait[ti] { in_wait[ti] = true; waiting.push(ti); }
                    }
                }
                if dy[ti].st == St::Wait && !was_stopped { dy[ti].stopped = true; }
                if dy[ti].st == St::Wait && !(dy[ti].poll.map_or(false, |p| p > now)) { dy[ti].poll = Some(now + 2.0); push!(now + 2.0, Ev::Retry, ti); }
            }
            Ev::Arrive => {
                let c = dy[ti].chain[dy[ti].ci]; let b = c.b; let tr = &trains[ti]; let ld_dbl = i.links[c.l].dbl;
                let txb = if sim_entry[b] { 0.5 } else { TX };
                if !ld_dbl && i.rn(b).tracks < 99 && last_arr[b].1 == -tr.dir && now < last_arr[b].0 + txb && occ[b].iter().any(|&u| u != ti && trains[u].dir != tr.dir) {
                    let dl = last_arr[b].0 + txb - now; let ci0 = dy[ti].ci;
                    for ri in ci0..dy[ti].chain.len() { if ri > ci0 { dy[ti].chain[ri].t_in += dl; } dy[ti].chain[ri].t_out += dl; }
                    // dobbeltsporstrekninger senere i kjeden: siste utkjøring flyttes også, så følgende tog holder avstanden
                    { let di = if tr.dir > 0 { 0 } else { 1 }; for ri in ci0 + 1..dy[ti].chain.len() { let c2 = dy[ti].chain[ri]; if i.links[c2.l].dbl { dbl_last[c2.l][di] = dbl_last[c2.l][di].max(c2.t_out); } } }
                    let to = dy[ti].chain[ci0].t_out; push!(to, Ev::Arrive, ti); continue;
                }
                if !ld_dbl { last_arr[b] = (now, tr.dir); }
                let k = tr.pos[b] as usize; dy[ti].k = k;
                if !ld_dbl { let va = if tr.v_at[k] != 0.0 { tr.v_at[k] } else { 10.0 }; let tf = now + (1f64).min(tr.len / 1000.0 / (10f64).max(va * 3.6) * 60.0) + 0.1; push!(tf, Ev::FreeLink(c.l), ti); }
                let sched = tr.stop_at[b];
                dy[ti].delay = now - tr.planned_arr[k];
                dy[ti].log.push(LogE { k, km: i.rn(b).km, arr: now, dep: None });
                if dy[ti].ci < dy[ti].chain.len() - 1 {
                    dy[ti].ci += 1; let to = dy[ti].chain[dy[ti].ci].t_out; push!(to, Ev::Arrive, ti); dy[ti].log.last_mut().unwrap().dep = Some(now); continue;
                }
                if k == tr.seq.len() - 1 {
                    dy[ti].st = St::Done; dy[ti].arr = Some(now);
                    if is_act[ti] { is_act[ti] = false; for q in 1..4 { if sprio[ti] > q as i32 { let a = &mut active[q]; let p = a.partition_point(|&x| x < ti); a.remove(p); } } }
                    // vending: neste tur starter tidligst vendetiden etter ankomst (ekspressen på endestasjonene: EXP_TURN_MIN)
                    let tb = i.rn(b).tracks < 99;
                    if let Some(nx) = dy[ti].next_turn {
                        let tm = if tr.cat == Cat::Exp { EXP_TURN_MIN } else { 1.0 };
                        dy[nx].prev_turn = Some(ti); let t = (now + tm).max(trains[nx].dep0); push!(t, Ev::Start, nx);
                        if tb { if let Some(ix) = occ[b].iter().position(|&u| u == ti) { occ[b][ix] = nx; } }
                    } else if tb { push!(now + CLEAR, Ev::Free(b), ti); }
                    for &w in &waiting { if dy[w].woke != Some(now) { dy[w].woke = Some(now); push!(now, Ev::Retry, w); } }
                    continue;
                }
                dy[ti].st = St::Wait; dy[ti].stopped = false;
                let dw = if sched.is_some() { 0.5 + if let Some(r) = &rnd { if dy[ti].rng.next() < r.p_dwell { dy[ti].rng.expo(r.m_dwell) } else { 0.0 } } else { 0.0 } } else { 0.0 };
                let t = match sched { Some((_, sdep)) => (now + dw).max(sdep), None => now }; push!(t, Ev::Ready, ti);
                for &w in &waiting { if dy[w].woke != Some(now) { dy[w].woke = Some(now); push!(now, Ev::Retry, w); } }
            }
            Ev::Free(n) => { if let Some(ix) = occ[n].iter().position(|&u| u == ti) { occ[n].remove(ix); } for &w in &waiting { if dy[w].woke != Some(now) { dy[w].woke = Some(now); push!(now, Ev::Retry, w); } } }
            Ev::FreeLink(l) => { if let Some(ix) = link_in[l].iter().position(|&u| u == ti) { link_in[l].remove(ix); } for &w in &waiting { if dy[w].woke != Some(now) { dy[w].woke = Some(now); push!(now, Ev::Retry, w); } } }
        }
    }
    if now.is_nan() { now = 0.0; }
    let stuck = (0..nt).filter(|&t| dy[t].st != St::Done && (dy[t].st != St::Pending || trains[t].dep0 + dy[t].entry_delay < now)).collect();
    SimResult { today: opt.scenario == "today", trains, dy, stuck, node_wait_pax: nwp, node_wait_fr: nwf }
}

pub fn simulate(d: &Data, opt: &Opt) -> SimResult { let i = build_infra(d, opt); let tr = build_trains(d, &i, opt); simulate_with(&i, tr, opt) }

/// Beregner ankomstforsinkelse og samlet ventetid i minutter. Fastlåste tog får uendelig forsinkelse.
pub fn summarize(s: &mut SimResult) {
    for t in 0..s.trains.len() {
        let tr = &s.trains[t]; let d = &mut s.dy[t];
        if d.st != St::Done { if s.stuck.contains(&t) { d.arr_delay = f64::INFINITY; d.wait_min = 0.0; } continue; }
        // Entur er sammenligningsgrunnlaget for dagens persontog, også når de
        // allerede er forsinket i en kjøring uten tilfeldige forstyrrelser.
        let reference = if s.today && tr.cat != Cat::Freight { tr.arr_pub } else { tr.arr_ref };
        let sched = reference.or(tr.arr_sched).unwrap_or(*tr.planned_arr.last().unwrap());
        d.arr_delay = d.arr.unwrap() - sched; d.wait_min = d.waits.iter().map(|w| w.t1 - w.t0).sum();
    }
}

/// Avvik (gap) for en ruteplan der et tog ikke kommer fram i konstruksjonen
pub const MISSING_GAP: f64 = 999.0;
/// Ekspressvendinger der ruteplanen gir kortere tid enn EXP_TURN_MIN: (tog inn, tog ut, vendetid). Returen forsinkes da i
/// simuleringen; listen gjør det synlig i målingen. Vendetiden regnes fra den seneste av publisert og konstruert ankomst til den
/// tidligste av publisert og konstruert avgang, fordi konstruksjonen flytter en avgang som ikke rekkes, til når toget faktisk går.
pub fn short_turns(trains: &[Train]) -> Vec<(usize, usize, f64)> {
    trains.iter().enumerate().filter_map(|(ti, t)| {
        let nx = t.turn_to?; let a = t.arr_ref.or(t.arr_sched)?.max(t.arr_pub.unwrap_or(f64::NEG_INFINITY));
        let sl = trains[nx].dep0.min(trains[nx].dep_pub) - a;
        if sl < EXP_TURN_MIN - 1e-9 { Some((ti, nx, sl)) } else { None }
    }).collect()
}
/// Forsinkelse ved ankomst mot publisert ankomst (arr_pub; Entur for dagens tog), ikke mot konstruert ruteplan.
/// Uendelig for tog som sitter fast; None for tog som ikke er med (ikke ferdige og ikke fast).
pub fn arr_delay_pub(s: &SimResult, t: usize) -> Option<f64> {
    let tr = &s.trains[t]; let d = &s.dy[t];
    if d.st == St::Done { let p = tr.arr_pub.or(tr.arr_sched).unwrap_or(*tr.planned_arr.last().unwrap()); Some(d.arr.unwrap() - p) } else if d.arr_delay.is_infinite() { Some(f64::INFINITY) } else { None }
}

/// Konstruer ruteplan: kjør uten forstyrrelser, bygg ruteplan av tidene og kjør på nytt mot et fast punkt (høyst seks ganger)
pub fn construct(d: &Data, opt: &Opt) -> Timetable { let i = build_infra(d, opt); construct_with(d, &i, opt) }
/// Som construct, men med infrastruktur bygd på forhånd (build_infra for de samme valgene; den avhenger ikke av reg/shift)
pub fn construct_with(d: &Data, i: &Infra, opt: &Opt) -> Timetable {
    use std::sync::Arc;
    let mut o = opt.clone(); o.random = None; o.events = vec![]; o.blocks = vec![]; o.timetable = None;
    // Togene bygges én gang. I hver runde byttes bare ruteplanen (apply_timetable); resten av togene er det samme.
    // Simuleringen endrer ikke togene, så de hentes tilbake fra SimResult og brukes i neste runde.
    let (trains, base) = build_trains_base(d, i, &o);
    let s = simulate_with(i, trains, &o);
    let mut fp: Vec<u64> = vec![]; let mut last: Vec<Option<(f64, Option<f64>)>> = vec![];
    // Ruteplanen etter en kjøring, og et fingeravtrykk av den i fp: alle tall som bitmønster i fast rekkefølge (togindeks,
    // stoppene i rekkefølge, passeringene). Togene er de samme i alle runder, så like fingeravtrykk betyr lik ruteplan.
    let mut build = |s: &SimResult, fp: &mut Vec<u64>| -> Timetable {
        let mut map = FastMap::default(); fp.clear();
        for t in 0..s.trains.len() {
            let tr = &s.trains[t]; let dd = &s.dy[t];
            if dd.st != St::Done { continue; }
            // siste loggføring for hver k, som dd.log.iter().rev().find(|l| l.k == k)
            last.clear(); last.resize(tr.seq.len(), None);
            for l in &dd.log { if l.k < last.len() { last[l.k] = Some((l.arr, l.dep)); } }
            // toget kommer bare med når det er loggført ved alle noder
            if last.iter().any(|x| x.is_none()) { continue; }
            fp.push(t as u64);
            let mut stops = FastMap::default(); let nc = tr.calls.len();
            for (ix, c) in tr.calls.iter().enumerate() {
                let r = i.nodes[c.node].r; if r < 0 { continue; } let k = tr.pos[r as usize]; if k < 0 { continue; }
                let (la, ld) = last[k as usize].unwrap();
                let a = if ix == 0 { c.dep.unwrap() } else { la }; let dep = if ix == nc - 1 { a } else { a.max(ld.unwrap_or(la)) };
                fp.push(c.node as u64); fp.push(a.to_bits()); fp.push(dep.to_bits());
                stops.insert(i.nodes[c.node].name.clone(), (a, dep));
            }
            let p: Vec<f64> = last.iter().map(|l| l.unwrap().0).collect();
            fp.push(u64::MAX); fp.extend(p.iter().map(|x| x.to_bits()));
            map.insert(tr.id.clone(), TtEntry { stops, planned: p.clone(), pass: p, ref_arr: None });
        }
        Timetable { map, gap: 0.0 }
    };
    let mut tt1 = Arc::new(build(&s, &mut fp));
    // Fingeravtrykkene til ruteplanene som er prøvd. Simuleringen er deterministisk: kommer en ruteplan igjen, gjentar resten
    // av rekken seg (samme gap, som aldri er strengt mindre enn det beste), så løkka kan stoppe uten at resultatet endres.
    let mut seen: Vec<Vec<u64>> = vec![std::mem::take(&mut fp)];
    let mut trains = Arc::try_unwrap(s.trains).unwrap_or_else(|a| (*a).clone()); drop(s.dy);
    let mut best: Option<(Arc<Timetable>, f64)> = None;
    for it in 0..6 {
        apply_timetable(i, &mut trains, &base, Some(&tt1));
        o.timetable = Some(tt1.clone());
        let s2 = simulate_with(i, trains, &o);
        o.timetable = None;
        // største avvik fra ruteplanen; et tog som mangler i ruteplanen eller ikke kommer fram, gir MISSING_GAP, så ruteplanen ikke velges
        let mut gap = 0f64;
        for t in 0..s2.trains.len() { match (tt1.map.get(&s2.trains[t].id), s2.dy[t].st) { (Some(x), St::Done) => { gap = gap.max(s2.dy[t].arr.unwrap() - x.pass.last().unwrap()); } _ => { gap = gap.max(MISSING_GAP); } } }
        if best.as_ref().map_or(true, |b| gap < b.1) { best = Some((tt1.clone(), gap)); }
        if gap < 1.0 || it == 5 { break; }
        let nx = build(&s2, &mut fp);
        if seen.iter().any(|x| *x == fp) { break; }
        seen.push(std::mem::take(&mut fp));
        tt1 = Arc::new(nx);
        trains = Arc::try_unwrap(s2.trains).unwrap_or_else(|a| (*a).clone());
    }
    let (tt, gap) = best.unwrap(); drop(tt1);
    let mut tt = Arc::try_unwrap(tt).unwrap_or_else(|a| (*a).clone());
    tt.gap = gap;
    for e in tt.map.values_mut() { e.ref_arr = Some(*e.pass.last().unwrap()); }
    tt
}
