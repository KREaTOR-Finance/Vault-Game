import { Connection, PublicKey } from '@solana/web3.js';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { decodeVaultAccount } from './decodeVault.js';

const { PROGRAM_ID, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
const RPC_URL = process.env.RPC_URL || 'https://api.devnet.solana.com';
const CLUSTER = process.env.CLUSTER || 'devnet';
const POLL_MS = Number(process.env.POLL_MS || 15000);
if (!PROGRAM_ID || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('Missing indexer configuration');
if (CLUSTER !== 'devnet') throw new Error('Build 07 indexer is devnet only');
if (!Number.isSafeInteger(POLL_MS) || POLL_MS < 5000) throw new Error('Invalid poll interval');
const conn = new Connection(RPC_URL, 'finalized');
const programId = new PublicKey(PROGRAM_ID);
const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const discriminator = createHash('sha256').update('account:Vault').digest().subarray(0,8);
const date = n => n ? new Date(n * 1000).toISOString() : null;

async function reconcile() {
  const accounts = await conn.getProgramAccounts(programId, { commitment: 'finalized', filters: [{ memcmp: { offset: 0, bytes: discriminator.toString('base64'), encoding: 'base64' } }] });
  const rows = accounts.map(({pubkey,account}) => {
    const data = Buffer.from(account.data);
    if (!account.owner.equals(programId) || !data.subarray(0,8).equals(discriminator)) throw new Error('Unexpected vault account');
    const d = decodeVaultAccount(data);
    return { vault_pubkey: pubkey.toBase58(), cluster: CLUSTER, vault_id: d.vault_id,
      creator_pubkey: d.creator_pubkey, pin_len: d.pin_len, created_at: date(d.created_at_unix),
      end_ts: date(d.end_ts_unix), base_fee: d.base_fee, fee_step: d.fee_step,
      current_fee: d.current_fee, attempt_count: d.attempt_count, prize_amount: d.prize_amount,
      status: d.status, winner_pubkey: d.winner_pubkey, paid_out: d.paid_out,
      updated_at: new Date().toISOString() };
  });
  for(let i=0;i<rows.length;i+=100) {
    const {error} = await sb.from('vaults').upsert(rows.slice(i,i+100),{onConflict:'vault_pubkey'});
    if(error) throw new Error('Vault snapshot write failed: '+error.code);
  }
  const {error} = await sb.from('indexer_state').upsert({key:'snapshot:'+CLUSTER+':'+PROGRAM_ID,value:new Date().toISOString()},{onConflict:'key'});
  if(error) throw new Error('Snapshot checkpoint failed: '+error.code);
  console.log('Finalized vault snapshot reconciled', { count: rows.length });
}
async function loop() {
  // Verify network and deployed executable before any writes.
  if (await conn.getGenesisHash() !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1') throw new Error('RPC is not Solana devnet');
  const program = await conn.getAccountInfo(programId,'finalized');
  if(!program?.executable) throw new Error('Configured program is not executable');
  for(;;) {
    try { await reconcile(); }
    catch(e) { console.error('Vault reconciliation failed',e?.name); }
    await new Promise(resolve=>setTimeout(resolve,POLL_MS));
  }
}
loop().catch(e=>{ console.error('Indexer startup failed',e.message); process.exitCode=1; });
