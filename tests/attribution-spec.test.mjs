// Contract examples only. No CR-01 tables, RPC or production allocation.
import test from 'node:test'
import assert from 'node:assert/strict'
test('Proposed CR-01 allocation examples preserve signed VND',()=>{
 const day=86400
 const cases=[
  ['HN1','HCM1',6*day,101,40,61],
  ['HN1','HN1',day,101,0,101],
  ['HN1','HCM1',14*day,101,40,61],
  ['HN1','HCM1',14*day+1,101,0,101],
  [null,'HCM1',day,101,0,101],
  ['HN1','HCM1',day,-101,-40,-61],
  ['HN1','HCM1',-1,101,0,101]
 ]
 for(const [owner,closer,seconds,net,expectedOwner,expectedClose] of cases){
  const split=owner&&owner!==closer&&seconds>=0&&seconds<=14*day
  const credit=split?Math.trunc(net*0.4):0
  assert.deepEqual([credit,net-credit],[expectedOwner,expectedClose])
 }
})
