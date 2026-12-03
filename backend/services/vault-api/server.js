import express from 'express';
import cors from 'cors';
import { RULES } from './rules-v1.js';
import { createClient } from '@supabase/supabase-js';

const PORT = process.env.PORT || 3000;

function supabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false } });
}

const app = express();
app.use(cors());

// Serve static public assets (MWA branding icon, etc.)
app.use(express.static(new URL('./public', import.meta.url).pathname));

app.get('/health', (_req, res) => res.json({ ok: true }));

// GET /api/v1/vaults?cluster=devnet|mainnet
app.get('/api/v1/vaults', async (req, res) => {
  try {
    const cluster = (req.query.cluster || 'devnet').toString();
    if (!['devnet', 'mainnet'].includes(cluster)) {
      return res.status(400).json({ error: 'cluster must be devnet or mainnet' });
    }

    const rawLimit = Number(req.query.limit ?? 200);
    if (!Number.isSafeInteger(rawLimit) || rawLimit < 1) return res.status(400).json({ error: 'invalid_limit' });
    const limit = Math.min(rawLimit, 500);

    const sb = supabase();
    const { data, error } = await sb
      .from('vaults')
      .select('vault_pubkey,cluster,vault_id,creator_pubkey,pin_len,created_at,end_ts,base_fee,fee_step,current_fee,attempt_count,prize_amount,status,winner_pubkey,paid_out')
      .eq('cluster', cluster)
      .order('end_ts', { ascending: true, nullsFirst: false })
      .limit(limit);

    if (error) {
      return res.status(502).json({ error: 'directory_unavailable' });
    }

    return res.json({ vaults: data || [] });
  } catch (e) {
    return res.status(500).json({ error: 'internal_error' });
  }
});

// Rules are informational, not proof of payment or authorization.
app.get('/api/v1/rules', (_req, res) => res.json({
  cluster: 'devnet', token: 'VC', decimals: 6, fundedAttemptsEnabled: false,
  tiers: Object.fromEntries(Object.entries(RULES).map(([name, rule]) => [name, { digits: rule.digits, feeAtomic: rule.fee.toString() }])),
  digitFeedback: false
}));

app.listen(PORT, () => {
  console.log(`vault-api listening on :${PORT}`);
});
