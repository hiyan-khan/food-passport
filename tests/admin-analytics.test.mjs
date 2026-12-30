import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readWebAnalytics,readFunctions,analyticsErrorReason} from '../console/analytics.mjs';
test('analytics errors disclose only a fixed diagnostic category',()=>{
 assert.equal(analyticsErrorReason([{message:'not authorized for that account'}]),'cloudflare_account_permission_denied');
 assert.equal(analyticsErrorReason([{message:'Cannot query field X'}]),'analytics_query_invalid');
 assert.equal(analyticsErrorReason([{message:'private unclassified message'}]),'analytics_dataset_permission');
});
test('upstream diagnostics redact configured credentials',async()=>{
 const r=await readFunctions(env,'today',async()=>Response.json({errors:[{message:'Rejected '+env.ADMIN_CF_ANALYTICS_TOKEN+' '+env.ADMIN_CF_ACCOUNT_ID}]}),now);
 assert.ok(!r.detail.includes(env.ADMIN_CF_ANALYTICS_TOKEN));assert.ok(!r.detail.includes(env.ADMIN_CF_ACCOUNT_ID));
});
const env={ADMIN_CF_ACCOUNT_ID:'a'.repeat(32),ADMIN_CF_ANALYTICS_TOKEN:'test-only'};
const now=Date.parse('2026-12-29T16:00:00Z');
test('account analytics require explicit permission and reject unbounded history',async()=>{
 for(const read of [readWebAnalytics,readFunctions]){
  assert.equal((await read({})).state,'not_connected');
  assert.equal((await read(env,'all')).reason,'analytics_retention');
 }
});
test('RUM measures page views without inventing unique visitors',async()=>{
 const r=await readWebAnalytics(env,'today',async(_,opts)=>{
  const b=JSON.parse(opts.body);
  assert.equal(b.variables.filter.requestHost,'culipassia.com');
  assert.equal(b.variables.filter.datetime_geq,'2026-12-29T15:00:00.000Z');
  return Response.json({data:{viewer:{accounts:[{totals:[{count:12}],series:[],countries:[],pages:[],referrers:[],devices:[],browsers:[],os:[]}]}}});
 },now);
 assert.equal(r.value.pv,12);assert.equal(r.value.uv,null);
});
test('Functions errors are invocation errors, scoped to the production script',async()=>{
 const r=await readFunctions(env,'week',async(_,opts)=>{
  assert.equal(JSON.parse(opts.body).variables.filter.scriptName,'food-passport');
  return Response.json({data:{viewer:{accounts:[{totals:[{sum:{requests:50,errors:2}}],series:[]}]}}});
 },now);
 assert.equal(r.value.errorRate,4);
 assert.equal((await readFunctions(env,'week',async()=>Response.json({errors:[{}]}),now)).value,null);
});

