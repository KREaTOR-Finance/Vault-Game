import { createHmac, randomInt, randomBytes, timingSafeEqual } from 'node:crypto';

export const RULES = Object.freeze({
  street: Object.freeze({ digits: 4, fee: 1_000_000n }),
  corporate: Object.freeze({ digits: 6, fee: 4_000_000n }),
  military: Object.freeze({ digits: 8, fee: 16_000_000n }),
  mega: Object.freeze({ digits: 9, fee: 1_000_000n }),
});
export function ruleFor(tier) {
  if (!Object.hasOwn(RULES, tier)) throw new Error('invalid tier');
  return RULES[tier];
}
export function validatePin(tier, pin) {
  return typeof pin === 'string' && new RegExp('^[0-9]{'+ruleFor(tier).digits+'}$').test(pin);
}
export function generatePin(tier) {
  const digits = ruleFor(tier).digits;
  return String(randomInt(10 ** digits)).padStart(digits, '0');
}
export function splitRegularFee(tier) {
  if (tier === 'mega') throw new Error('Mega allocation not finalized');
  const fee = ruleFor(tier).fee;
  return { fee, vault: fee / 2n, mega: fee - fee / 2n };
}
function keyBytes(key) {
  if (typeof key !== 'string' || !/^[a-fA-F0-9]{64}$/.test(key)) throw new Error('server verification key must be 32 bytes hex');
  return Buffer.from(key,'hex');
}
function digest({vaultId,tier,pin,salt,key}) {
  if (typeof vaultId !== 'string' || !vaultId || !validatePin(tier,pin) || !/^[a-f0-9]{64}$/.test(salt)) throw new Error('invalid secret parameters');
  return createHmac('sha256',keyBytes(key)).update(JSON.stringify(['vc-secret-v1',vaultId,tier,salt,pin])).digest();
}
// Keep both salt and verifier in restricted backend storage. Never return them in public API responses.
export function sealSecret({vaultId,tier,pin,key}) {
  const salt = randomBytes(32).toString('hex');
  return { salt, verifier: digest({vaultId,tier,pin,salt,key}).toString('hex') };
}
export function verifySecret({vaultId,tier,pin,key,salt,verifier}) {
  if (!validatePin(tier,pin) || typeof verifier !== 'string' || !/^[a-f0-9]{64}$/.test(verifier)) return false;
  return timingSafeEqual(digest({vaultId,tier,pin,salt,key}), Buffer.from(verifier,'hex'));
}
