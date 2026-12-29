const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { pushToOwner } = require('../lib/push');

// POST /api/help – kund trycker på "Brådskande hjälp"
router.post('/', async (req, res) => {
  const token = req.headers['x-audit-token'];
  if (!token) return res.status(401).json({ error: 'Ogiltig länk' });

  const { data: audit } = await supabase
    .from('audits').select('id, company_name, company_email').eq('access_token', token).single();
  if (!audit) return res.status(401).json({ error: 'Ogiltig länk' });

  // Max 3 begäranden per timme och kund, så knappen inte kan spamma din telefon
  const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await supabase
    .from('help_requests').select('id', { count: 'exact', head: true })
    .eq('audit_id', audit.id).gte('created_at', hourAgo);
  if ((count || 0) >= 3) {
    return res.status(429).json({ error: 'Du har redan skickat flera förfrågningar. Vi hör av oss så snart vi kan.' });
  }

  const message = String(req.body?.message || '').trim().slice(0, 500);
  const { error } = await supabase
    .from('help_requests').insert({ audit_id: audit.id, message: message || null });
  if (error) {
    console.error('help insert failed:', error.message);
    return res.status(500).json({ error: 'Kunde inte skicka just nu. Försök igen om en stund.' });
  }

  const origin = `${req.protocol}://${req.get('host')}`;
  const pushed = await pushToOwner({
    title: `Brådskande hjälp: ${audit.company_name}`,
    message: message || 'Kunden bad om hjälp utan meddelande.',
    click: `${origin}/oversikt`
  });
  res.json({ success: true, notified: pushed });
});

module.exports = router;
