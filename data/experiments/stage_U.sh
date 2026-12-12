#!/bin/zsh
# Trønderbane-variantene med pakken (planen), så resultater og rapport
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/T.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_U.json --tag U > data/experiments/U.log 2>&1
node -e "
const fs=require('fs');const b=JSON.parse(fs.readFileSync('data/conv_U/best.json'));
for(const [v,k,site] of [['hm','hmPk|plan','sim_tuned_hm.json'],['cheap','cheapPk|plan','sim_tuned_cheap.json']]){
 const r=JSON.parse(fs.readFileSync('data/r_'+v+'.json'));r.plan=JSON.parse(fs.readFileSync(b[k])).plan;r.note=(r.note||'')+' Planen med pakken (data/conv_U).';
 fs.writeFileSync('data/r_'+v+'.json',JSON.stringify(r,null,1));fs.writeFileSync('site/data/'+site,JSON.stringify(r,null,1));if(v==='hm')fs.writeFileSync('site/data/sim_tuned_best.json',JSON.stringify(r,null,1));}"
cd railsim-rs && ./target/release/railsim results --n 500 > ../data/conv/results.log 2>&1; cd ..
node scripts/make_report.js > /dev/null && python3 scripts/build_report.py > /dev/null 2>&1
echo FERDIG >> data/experiments/U.log
