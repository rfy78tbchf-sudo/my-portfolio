import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(process.env.WORKER_SOURCE||'supabase/functions/kb-sync-worker/index.ts','utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const ctx=vm.createContext({Date,Intl});
vm.runInContext(stripTypeScriptTypes(section('function n(','async function fetchCurrent(')+section('function ymd(','async function loadSecurityMaster(')+section('function marketCountry(','function normalizeMasterRows(')+section('function normalizeLedger(','async function settlementEvidence(')),ctx);
// Synthetic FX cash leg: USD 500 at 1300, repayment 649990, KRW cash 10.
// The conversion and repayment remain raw evidence, not invented FX P&L.
const base={dl_dt:'20300110',dl_sq:'1',stnd_is_cd:'',crncy_clsf_nm:'USD',smry_nm:'외화매도',dl_typ_cd:'01',dl_amt:'',fcrncy_amt:'500',ec_amt:'10',exch_r:'1300',etc_lndng_amt_rpay_amt:'649990',fee:'0',abrd_fee:'0',tx:'0'};
const normalize=r=>ctx.normalizeLedger([r]);
if(process.argv.includes('--baseline')){
 const old=normalize(base).transactions[0];
 assert.equal(old.currency,'USD');assert.equal(old.gross_amount,500);assert.equal(old.net_amount,10);
 console.log('REPRODUCED: KRW cash remainder mislabeled USD and mixed with foreign gross');
 process.exit(0);
}
for(const [amount,foreign,description,code,expected] of [
 ['10','500','외화매도','01',10],
 ['0','500','외화매도','01',0],
 ['2000','0','원화증거금환전 입금','01',2000],
 ['2000','0','원화증거금환전 출금','02',-2000],
 ['650000','500','외화매수','02',-650000],
 ['650000','500','글로벌원마켓플러스외화매수 출금','02',-650000],
 ['650000','500','외화매도','01',650000],
 ['10.125','500','외화매도','01',10.125],
]){
 const raw={...base,ec_amt:amount,fcrncy_amt:foreign,smry_nm:description,dl_typ_cd:code};
 const result=normalize(raw),t=result.transactions[0];
 assert.equal(t.currency,'KRW');assert.equal(t.fx_rate,1);
 assert.equal(t.net_amount,expected);assert.equal(t.gross_amount,expected);
 assert.equal(t.type,'fx');assert.equal(result.cashFlows.length,0);
 assert.equal(result.dividends.length,0);assert.equal(t.provider_payload,raw);
 assert.equal(t.realized_pnl,'');assert.equal(t.official_realized_pnl,'');
 assert.equal(normalize(raw).transactions[0].external_id,t.external_id);
}
for(const bad of [undefined,null,'',' ','broken','NaN','Infinity',false,[],{},'-1'])
 assert.throws(()=>normalize({...base,ec_amt:bad}),/LEDGER_FX_WON_CASH_MISSING/);
// No rule is inferred for unidentified rows; legacy non-cash-coded paths remain.
const legacy=normalize({...base,dl_typ_cd:'',ec_amt:'650000'}).transactions[0];
assert.equal(legacy.currency,'KRW');assert.equal(legacy.net_amount,650000);
assert.equal(500*1300-649990,10);
// Exercise the actual monthly ingestion boundary with the real normalizer.
// A malformed FX row after a valid row must preserve the stored bundle.
const start=src.indexOf('async function syncHistoryMonth(');
const ingestion=section('async function pagedTr(','async function previewHistory(')+src.slice(start,src.indexOf('\nasync function ',start+1));
for(const amount of ['10',null,'broken']){
 const calls=[];
 Object.assign(ctx,{
  setTimeout:f=>f(),monthBounds:()=>({start:'20300101',end:'20300131'}),
  credentials:async()=>({appKey:'synthetic',appSecret:'synthetic'}),issueToken:async()=>'synthetic',
  callTr:async(k,t,path)=>({dataBody:{Record1:path==='/api/v1/swqa2301'?[base,{...base,dl_sq:'2',ec_amt:amount}]:[],nxt_key:''}}),
  adminRpc:async(name,args)=>{calls.push({name,args});return 0;},
  loadSecurityMaster:async()=>({synthetic:{}}),refreshSecurityMaster:async()=>{},
  normalizeRealized:rows=>rows,settlementEvidence:async()=>[]
 });
 vm.runInContext(stripTypeScriptTypes(ingestion),ctx);
 let error;try{await ctx.syncHistoryMonth('synthetic','2030-01')}catch(e){error=e}
 if(amount==='10'){
  assert.equal(error,undefined);
  assert.equal(calls.filter(x=>x.name==='apply_kb_history_bundle_for_service').length,1);
  assert.equal(calls[0].name,'apply_kb_history_bundle_for_service');
 }else{
  assert.match(String(error),/LEDGER_FX_WON_CASH_MISSING/);assert.equal(calls.length,0);
 }
}
console.log('PASS: explicit KRW FX cash currency/direction; zero vs missing; raw repayment retained; no external flow; resync identity');
