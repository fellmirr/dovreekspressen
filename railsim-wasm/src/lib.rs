//! railsim-rs som WebAssembly for nettleseren. Tynt lag over lib.rs: ingen egen simuleringslogikk.
//!
//! Grensesnittet er enkle C-funksjoner uten wasm-bindgen. Inn går JSON-strenger som JavaScript skriver i minnet
//! (rs_alloc/rs_free), ut går JSON i en felles utbuffer (rs_out_ptr/rs_out_len). Datasettet og konstruerte ruteplaner
//! holdes i modulen og omtales med et heltall (handle), så de ikke sendes over for hver simulering.
//! Adapteren site/railsim_wasm.js gjør dette om til samme RailSim-API som site/railsim.js.
use railsim::*;
use serde_json::{Map, Value, json};
use std::cell::RefCell;
use std::fmt::Write;
use std::sync::Arc;

thread_local! {
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static ERR: RefCell<String> = const { RefCell::new(String::new()) };
    static DATA: RefCell<Vec<Option<Arc<Data>>>> = const { RefCell::new(Vec::new()) };
    static TT: RefCell<Vec<Option<Arc<Timetable>>>> = const { RefCell::new(Vec::new()) };
}

fn set_out(s: String) -> u32 { let n = s.len() as u32; OUT.with(|o| *o.borrow_mut() = s.into_bytes()); n }
fn input<'a>(p: *const u8, n: usize) -> &'a str { if n == 0 { return ""; } std::str::from_utf8(unsafe { std::slice::from_raw_parts(p, n) }).expect("inndata er ikke UTF-8") }
fn parse(p: *const u8, n: usize) -> Value { let s = input(p, n); if s.is_empty() { json!({}) } else { serde_json::from_str(s).expect("ugyldig JSON") } }
fn data(h: u32) -> Arc<Data> { DATA.with(|d| d.borrow().get(h as usize).and_then(|x| x.clone())).expect("ukjent datasett") }
fn tt(h: u32) -> Arc<Timetable> { TT.with(|d| d.borrow().get(h as usize).and_then(|x| x.clone())).expect("ukjent ruteplan") }
fn put<T>(v: &RefCell<Vec<Option<T>>>, x: T) -> u32 {
    let mut v = v.borrow_mut();
    if let Some(i) = v.iter().position(|e| e.is_none()) { v[i] = Some(x); return i as u32; }
    v.push(Some(x)); (v.len() - 1) as u32
}
fn num(x: f64) -> Value { serde_json::Number::from_f64(x).map(Value::Number).unwrap_or(Value::Null) }
fn onum(x: Option<f64>) -> Value { x.map_or(Value::Null, num) }
fn arr(v: &[f64]) -> Value { Value::Array(v.iter().map(|&x| num(x)).collect()) }

// ---------------------------------------------------------------- minne og feil
/// Setter en panic-hook som tar vare på feilmeldingen; modulen stopper (panic = abort), og JavaScript leser meldingen med rs_err_*.
#[unsafe(no_mangle)]
pub extern "C" fn rs_init() { std::panic::set_hook(Box::new(|p| { let m = p.to_string(); ERR.with(|e| *e.borrow_mut() = m); })); }
#[unsafe(no_mangle)]
pub extern "C" fn rs_alloc(n: usize) -> *mut u8 { let mut v = Vec::<u8>::with_capacity(n.max(1)); let p = v.as_mut_ptr(); std::mem::forget(v); p }
/// # Safety
/// p og n må komme fra rs_alloc.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn rs_free(p: *mut u8, n: usize) { drop(unsafe { Vec::from_raw_parts(p, 0, n.max(1)) }); }
#[unsafe(no_mangle)]
pub extern "C" fn rs_out_ptr() -> *const u8 { OUT.with(|o| o.borrow().as_ptr()) }
#[unsafe(no_mangle)]
pub extern "C" fn rs_out_len() -> u32 { OUT.with(|o| o.borrow().len() as u32) }
/// Siste feilmelding legges i utbufferen
#[unsafe(no_mangle)]
pub extern "C" fn rs_err() -> u32 { let m = ERR.with(|e| e.borrow().clone()); set_out(m) }

// ---------------------------------------------------------------- datasett og ruteplaner
#[unsafe(no_mangle)]
pub extern "C" fn rs_load_data(p: *const u8, n: usize) -> u32 { let d = Data::load(&parse(p, n)); DATA.with(|v| put(v, Arc::new(d))) }
#[unsafe(no_mangle)]
pub extern "C" fn rs_free_data(h: u32) { DATA.with(|v| if let Some(x) = v.borrow_mut().get_mut(h as usize) { *x = None; }); }
#[unsafe(no_mangle)]
pub extern "C" fn rs_free_tt(h: u32) { TT.with(|v| if let Some(x) = v.borrow_mut().get_mut(h as usize) { *x = None; }); }

/// Konstruerer ruteplanen for valgene (samme som RailSim.construct) og gir en handle til den
#[unsafe(no_mangle)]
pub extern "C" fn rs_construct(dh: u32, p: *const u8, n: usize) -> u32 {
    let d = data(dh); let o = Opt::from_json(&parse(p, n));
    let t = construct(&d, &o);
    TT.with(|v| put(v, Arc::new(t)))
}
#[unsafe(no_mangle)]
pub extern "C" fn rs_tt_gap(h: u32) -> f64 { tt(h).gap }
/// Ruteplanen som JSON i samme form som i JavaScript-motoren: { id: { stops: { node: [arr, dep] }, pass, planned, refArr, refPass } }
#[unsafe(no_mangle)]
pub extern "C" fn rs_tt_json(h: u32) -> u32 {
    let t = tt(h); let mut m = Map::new();
    for (id, e) in &t.map {
        let stops: Map<String, Value> = e.stops.iter().map(|(k, x)| (k.clone(), json!([num(x.0), num(x.1)]))).collect();
        m.insert(id.clone(), json!({ "stops": stops, "pass": arr(&e.pass), "planned": arr(&e.planned), "refArr": onum(e.ref_arr), "refPass": arr(&e.pass) }));
    }
    m.insert("__gap".into(), num(t.gap));
    set_out(Value::Object(m).to_string())
}

// ---------------------------------------------------------------- materiell, forstyrrelser og infrastruktur
#[unsafe(no_mangle)]
pub extern "C" fn rs_types() -> u32 {
    let mut ty_m = Map::new();
    for (key, c, nf) in [("exp", Cat::Exp, false), ("f6", Cat::F6, false), ("f6new", Cat::F6, true), ("night", Cat::Night, false), ("nightnew", Cat::Night, true), ("re", Cat::Re, false), ("reg", Cat::Reg, false), ("freight", Cat::Freight, false)] {
        debug_assert_eq!(ty_key(c, nf), key);
        ty_m.insert(key.into(), ty_json(key, if nf { ty_new_f6() } else { ty(c) }));
    }
    let d = delay_default();
    let delay = json!({ "pPax": d.p_pax, "mPax": d.m_pax, "regF": d.reg_f, "pOslo": d.p_oslo, "mOslo": d.m_oslo, "pFr": d.p_fr, "mFr": d.m_fr, "pDwell": d.p_dwell, "mDwell": d.m_dwell, "pLinkKm": d.p_link_km, "mLink": d.m_link, "osloLink": d.oslo_link });
    set_out(json!({ "TYPES": ty_m, "DELAY": delay }).to_string())
}
fn ty_json(key: &str, t: Ty) -> Value {
    let mut m = json!({ "label": ty_label(key), "len": t.len, "vmax": t.vmax, "acc": t.acc, "brk": t.brk, "tilt": match t.tilt { 1 => json!("osm"), 2 => json!("plan"), _ => Value::Null }, "prio": t.prio, "sup": t.sup, "punct": t.punct });
    if t.power > 0.0 { m["power"] = json!(t.power); m["mass"] = json!(t.mass); }
    m
}
// ---------------------------------------------------------------- JSON ut
// Resultatet skrives rett i en streng (raskere enn å bygge serde_json::Value for hver dag). Tall skrives med Rusts korteste
// desimalform, som leses tilbake til nøyaktig samme f64 i JavaScript; uendelig og NaN blir null.
struct J(String);
impl J {
    fn s(&mut self, x: &str) -> &mut Self { self.0.push_str(x); self }
    fn f(&mut self, x: f64) -> &mut Self { if x.is_finite() { let _ = write!(self.0, "{}", x); } else { self.0.push_str("null"); } self }
    fn of(&mut self, x: Option<f64>) -> &mut Self { match x { Some(v) => self.f(v), None => self.s("null") } }
    fn i(&mut self, x: i64) -> &mut Self { let _ = write!(self.0, "{}", x); self }
    fn b(&mut self, x: bool) -> &mut Self { self.s(if x { "true" } else { "false" }) }
    fn q(&mut self, x: &str) -> &mut Self {
        self.0.push('"');
        for c in x.chars() { match c { '"' => self.0.push_str("\\\""), '\\' => self.0.push_str("\\\\"), c if (c as u32) < 0x20 => { let _ = write!(self.0, "\\u{:04x}", c as u32); } c => self.0.push(c) } }
        self.0.push('"'); self
    }
    fn fa(&mut self, v: &[f64]) -> &mut Self { self.s("["); for (k, &x) in v.iter().enumerate() { if k > 0 { self.s(","); } self.f(x); } self.s("]") }
    fn ia(&mut self, v: &[usize]) -> &mut Self { self.s("["); for (k, &x) in v.iter().enumerate() { if k > 0 { self.s(","); } self.i(x as i64); } self.s("]") }
}
fn infra_json(j: &mut J, i: &Infra) {
    j.s("{\"nodes\":[");
    for (k, n) in i.nodes.iter().enumerate() {
        if k > 0 { j.s(","); }
        j.s("{\"name\":").q(&n.name).s(",\"km\":").f(n.km).s(",\"len\":").f(n.len).s(",\"baseLen\":").f(n.base_len).s(",\"tracks\":").i(n.tracks as i64)
            .s(",\"shortTracks\":").i(n.short_tracks as i64).s(",\"shortLen\":").f(n.short_len).s(",\"kind\":").q(&n.kind).s(",\"dbl\":").b(n.dbl).s(",\"r\":").i(n.r as i64).s("}");
    }
    j.s("],\"res\":").ia(&i.res).s(",\"links\":[");
    for (k, l) in i.links.iter().enumerate() { if k > 0 { j.s(","); } j.s("[").i(l.k as i64).s(",").i(l.a as i64).s(",").i(l.b as i64).s(",").b(l.dbl).s("]"); }
    j.s("]}");
}
#[unsafe(no_mangle)]
pub extern "C" fn rs_build_infra(dh: u32, p: *const u8, n: usize) -> u32 {
    let d = data(dh); let o = Opt::from_json(&parse(p, n));
    let mut j = J(String::new()); infra_json(&mut j, &build_infra(&d, &o)); set_out(j.0)
}

// ---------------------------------------------------------------- simulering
fn state(s: St) -> &'static str { match s { St::Pending => "pending", St::Wait => "wait", St::Run => "run", St::Done => "done" } }
/// Grunnen til at et tog venter, med samme tekst som i JavaScript-motoren
fn why(j: &mut J, w: &Why, i: &Infra, trains: &[Train]) {
    match w {
        Why::None => { j.s("null"); }
        Why::Train(h) => { j.q(&trains[*h].id); }
        Why::Blocked => { j.s("\"sperret\""); }
        Why::Full(b) => { j.q(&format!("fullt på {}", i.rn(*b).name)); }
        Why::Busy(b) => { j.q(&format!("opptatt: {}", i.rn(*b).name)); }
        Why::Short(b) => { j.q(&format!("for kort spor: {}", i.rn(*b).name)); }
    }
}

/// Én simulert dag (samme som RailSim.simulate fulgt av summarize). tth: ruteplan fra rs_construct pluss én, eller 0.
/// flags & 1: ta også med mellomregninger (kjøretider, planlagte tider osv.), brukt i sammenligningen med JavaScript-motoren.
#[unsafe(no_mangle)]
pub extern "C" fn rs_simulate(dh: u32, p: *const u8, n: usize, tth: u32, flags: u32) -> u32 {
    let d = data(dh); let mut o = Opt::from_json(&parse(p, n));
    if tth > 0 { o.timetable = Some(tt(tth - 1)); }
    let full = flags & 1 != 0;
    let i = build_infra(&d, &o);
    let trs = build_trains(&d, &i, &o);
    let mut s = simulate_with(&i, trs, &o);
    summarize(&mut s);
    let tts = o.timetable.clone();
    let trains = &s.trains;
    let mut j = J(String::with_capacity(1 << 19));
    j.s("{\"infra\":"); infra_json(&mut j, &i); j.s(",\"trains\":[");
    for t in 0..trains.len() {
        let tr = &trains[t]; let dy = &s.dy[t];
        if t > 0 { j.s(","); }
        j.s("{\"id\":").q(&tr.id).s(",\"line\":").q(&tr.line).s(",\"cat\":").q(tr.cat.name()).s(",\"tk\":").q(ty_key(tr.cat, tr.nf)).s(",\"len\":").f(tr.len).s(",\"prio\":").i(tr.prio as i64)
            .s(",\"dir\":").i(tr.dir as i64).s(",\"sup\":").f(tr.sup).s(",\"state\":").q(state(dy.st)).s(",\"arr\":").of(dy.arr).s(",\"dep0\":").f(tr.dep0).s(",\"arrSched\":").of(tr.arr_sched)
            .s(",\"plannedEnd\":").of(tr.planned_arr.last().copied()).s(",\"plannedMin\":").f(tr.planned_min).s(",\"arrPub\":").of(tr.arr_pub).s(",\"seq\":").ia(&tr.seq).s(",\"calls\":[");
        for (k, c) in tr.calls.iter().enumerate() { if k > 0 { j.s(","); } j.s("[").i(c.node as i64).s(",").of(c.arr).s(",").of(c.dep).s(",").of(c.dwell).s(",").of(c.rel_arr).s(",").of(c.rel_dep).s("]"); }
        j.s("],\"log\":[");
        for (k, l) in dy.log.iter().enumerate() { if k > 0 { j.s(","); } j.s("[").i(l.k as i64).s(",").f(l.km).s(",").f(l.arr).s(",").of(l.dep).s("]"); }
        j.s("],\"waits\":[");
        for (k, w) in dy.waits.iter().enumerate() { if k > 0 { j.s(","); } j.s("[").i(w.node as i64).s(",").f(w.t0).s(",").f(w.t1).s(","); why(&mut j, &w.why, &i, trains); j.s("]"); }
        j.s("]");
        if let Some(x) = dy.next_turn { j.s(",\"nextTurn\":").q(&trains[x].id); }
        if let Some(x) = dy.prev_turn { j.s(",\"prevTurn\":").q(&trains[x].id); }
        if let Some(a) = tr.arr_ref {
            j.s(",\"arrRef\":").f(a);
            if let Some(e) = tts.as_ref().and_then(|x| x.map.get(&tr.id)) { j.s(",\"refPass\":").fa(&e.pass); }
        }
        // som summarize i JavaScript: tog som kom fram, og tog som satt fast (uendelig forsinkelse), får arrDelay og waitMin
        if dy.st == St::Done { j.s(",\"arrDelay\":").f(dy.arr_delay).s(",\"waitMin\":").f(dy.wait_min); }
        else if s.stuck.contains(&t) { j.s(",\"arrDelayInf\":true,\"waitMin\":0"); }
        if full {
            j.s(",\"rngKey\":").q(&tr.rng_key).s(",\"plannedArr\":").fa(&tr.planned_arr).s(",\"run\":").fa(&tr.run).s(",\"legF\":").fa(&tr.leg_f).s(",\"loss\":").fa(&tr.loss).s(",\"vAt\":").fa(&tr.v_at)
                .s(",\"entryDelay\":").f(dy.entry_delay).s(",\"delay\":").f(dy.delay).s(",\"linkExtra\":").fa(&dy.link_extra).s(",\"k\":").i(dy.k as i64).s(",\"stopped\":").b(dy.stopped).s(",\"waitWhy\":");
            why(&mut j, &dy.wait_why, &i, trains);
        }
        j.s("}");
    }
    j.s("],\"stuck\":[");
    for (k, &t) in s.stuck.iter().enumerate() { if k > 0 { j.s(","); } j.q(&trains[t].id); }
    j.s("],\"nodeWaitPax\":").fa(&s.node_wait_pax).s(",\"nodeWaitFr\":").fa(&s.node_wait_fr).s("}");
    set_out(j.0)
}
