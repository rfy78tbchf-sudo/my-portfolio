import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(process.env.WORKER_SOURCE||'supabase/functions/kb-sync-worker/index.ts','utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const code=section('function n(','async function fetchCurrent(')+section('function assertCompleteBalance','function ymd(');
const domestic={is_cd:'123456',crncy_cd:'KRW',hld_q:'10',ec_q:'10',ordr_psbl_q:'10',nstmt_s_q:'0',nstmt_b_q:'0',val_amt:'1000',byng_amt:'900',byng_avr_prc:'90',now_prc:'100',val_pl:'100',val_yld:'11.125'};
const foreign={is_cd:'XYZ',mkt_clsf:'NAS',crncy_clsf_nm:'USD',frgn_hld_q_p6:'2',krw_val_amt:'2600',std_exch_r:'1300',krw_exch_val_pl:'-130',byng_avr_prc_p4:'1.05',now_prc_p4:'1',yld:'-4.75'};
async function run(kind,field,value){
 const d={...domestic},o={...foreign};(kind==='domestic'?d:o)[field]=value;
 const calls=[];let saved='previous observation';
 const ctx=vm.createContext({Date,Intl,fetchCurrent:async()=>({appKey:'synthetic',token:'synthetic',
  domesticRaw:{dataBody:{Record1:[d],nt_asts_val_amt:'10000',val_amt_sum:'3600',dy_tfnd:'6400',fcrncy_tfnd_krw_exch_amt:'0',byng_amt_sum:'3630',val_pl_sum:'-30'}},overseasRaw:{dataBody:{Record2:[o]}}}),
  fetchNativeBalance:async()=>null,attachNativePrices:x=>x,adminRpc:async(name,args)=>{calls.push(name);if(name==='apply_kb_current_snapshot_for_service')saved=args.p_holdings;return {ok:true};}});
 vm.runInContext(stripTypeScriptTypes(code),ctx);
 let error;try{await ctx.syncCurrent('synthetic-owner')}catch(e){error=e}
 return {calls,saved,error};
}
const fields=[['domestic','byng_avr_prc','avg_cost'],['domestic','now_prc','market_price'],['domestic','val_pl','unrealized_pnl'],['domestic','val_yld','unrealized_pnl_rate'],['foreign','byng_avr_prc_p4','avg_cost'],['foreign','now_prc_p4','market_price'],['foreign','yld','unrealized_pnl_rate']];
let unsafe=0,cases=0;
for(const [kind,field] of fields)for(const value of ['broken','NaN','Infinity',false,[],{},'1%2','--1']){
 const r=await run(kind,field,value);cases++;if(r.calls.length)unsafe++;
 if(!process.argv.includes('--baseline')){
  assert.match(String(r.error),new RegExp('BALANCE_OPTIONAL_FIELD_INVALID_'+field));
  assert.equal(r.calls.length,0);assert.equal(r.saved,'previous observation');
 }
}
if(process.argv.includes('--baseline')){assert.equal(unsafe,56);console.log({cases,unsafeSnapshotWrites:unsafe});process.exit(0)}
for(const [kind,field,output] of fields){
 for(const [raw,expected] of [[undefined,null],[null,null],['',null],['  ',null],[0,0],['0',0],[' +1,002.125 ',1002.125],['-0.125',-0.125]]){
  const r=await run(kind,field,raw);assert.equal(r.error,undefined);assert.equal(r.calls.length,6);
  assert.equal(r.saved[kind==='domestic'?0:1][output],expected);
 }
 if(field==='val_yld'||field==='yld'){
  const r=await run(kind,field,' -12.125% ');assert.equal(r.error,undefined);assert.equal(r.saved[kind==='domestic'?0:1][output],-12.125);
 }
}
console.log('PASS: 56 malformed mixed balances write nothing; missing values remain null; explicit zeros, signed decimals and terminal rate percent preserved');
