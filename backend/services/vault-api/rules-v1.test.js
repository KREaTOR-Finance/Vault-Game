import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, validatePin, generatePin, splitRegularFee, sealSecret, verifySecret } from './rules-v1.js';
const key='ab'.repeat(32);
test('tiers and exact fee conservation',()=>{
 for(const [tier,digits,fee] of [['street',4,1000000n],['corporate',6,4000000n],['military',8,16000000n],['mega',9,1000000n]]){
  assert.equal(RULES[tier].digits,digits);
  assert.equal(RULES[tier].fee,fee);
  for(let i=0;i<100;i++) assert.ok(validatePin(tier,generatePin(tier)));
  assert.ok(!validatePin(tier,'1'.repeat(digits+1)));
  assert.ok(!validatePin(tier,1234));
  if(tier!=='mega'){const s=splitRegularFee(tier);assert.equal(s.vault+s.mega,fee);assert.equal(s.vault,s.mega);}
 }
 assert.throws(()=>splitRegularFee('mega'));
 assert.throws(()=>generatePin('__proto__'));
});
test('secret verifier isolates vaults, keys and salts',()=>{
 const input={vaultId:'test-1',tier:'street',pin:'0012',key};
 const s=sealSecret(input);
 assert.ok(verifySecret({...input,...s}));
 assert.equal(verifySecret({...input,...s,pin:'0013'}),false);
 assert.equal(verifySecret({...input,...s,vaultId:'test-2'}),false);
 assert.equal(verifySecret({...input,...s,key:'cd'.repeat(32)}),false);
 assert.equal(verifySecret({...input,...s,salt:'ff'.repeat(32)}),false);
 assert.notEqual(sealSecret(input).verifier,s.verifier);
 assert.throws(()=>sealSecret({...input,key:'weak'}));
});
