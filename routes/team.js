const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const supabase = require('../lib/supabase');
const { auditAuth } = require('./audits');
const { pushToOwner } = require('../lib/push');

const MAX_MEMBERS = 10;
const ownerOnly = (req, res, next) => req.member ? res.status(403).json({ error: 'Bara kontots ägare kan hantera teamet.' }) : next();
const origin = req => process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}`;

// Teamet. Länkarna (som ger åtkomst) och e-postadresserna visas bara för ägaren.
router.get('/', auditAuth, async (req, res) => {
  const { data, error } = await supabase.from('team_members').select('id, name, email, access_token, created_at, last_seen_at')
    .eq('audit_id', req.audit.id).eq('revoked', false).order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: 'Kunde inte hämta teamet.' });
  const owner = !req.member;
  res.json({
    me: owner ? { role: 'owner' } : { role: 'member', name: req.member.name },
    max: MAX_MEMBERS,
    members: (data || []).map(m => ({
      id: m.id, name: m.name, createdAt: m.created_at, lastSeenAt: m.last_seen_at,
      ...(owner ? { email: m.email || '', link: `${origin(req)}/dashboard/${m.access_token}` } : {})
    }))
  });
});

router.post('/', auditAuth, ownerOnly, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  const email = String(req.body?.email || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: 'Skriv namnet på den du vill ge åtkomst.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'E-postadressen ser inte rätt ut.' });
  const { count } = await supabase.from('team_members').select('id', { count: 'exact', head: true }).eq('audit_id', req.audit.id).eq('revoked', false);
  if ((count || 0) >= MAX_MEMBERS) return res.status(400).json({ error: `Max ${MAX_MEMBERS} personer. Ta bort någon först.` });
  const access_token = crypto.randomBytes(18).toString('hex');
  const { data, error } = await supabase.from('team_members').insert({ audit_id: req.audit.id, name, email: email || null, access_token }).select().single();
  if (error) return res.status(500).json({ error: 'Kunde inte skapa åtkomsten. Försök igen.' });
  pushToOwner({ title: `${req.audit.company_name} bjöd in ${name}`, message: 'Ny medarbetare med åtkomst till dashboarden.', priority: 3, tags: ['busts_in_silhouette'] }).catch(() => {});
  res.json({ member: { id: data.id, name, email: email || '', createdAt: data.created_at, lastSeenAt: null, link: `${origin(req)}/dashboard/${access_token}` } });
});

router.post('/:id/revoke', auditAuth, ownerOnly, async (req, res) => {
  const { data } = await supabase.from('team_members').select('id').eq('id', req.params.id).eq('audit_id', req.audit.id).single();
  if (!data) return res.status(404).json({ error: 'Personen hittades inte.' });
  await supabase.from('team_members').update({ revoked: true }).eq('id', data.id);
  res.json({ ok: true });
});

module.exports = router;
