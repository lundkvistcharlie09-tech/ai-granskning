const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const supabase = require('../lib/supabase');
const { auditAuth } = require('./audits');
const { pushToOwner } = require('../lib/push');
const { need, ROLES } = require('../lib/permissions');

const MAX_MEMBERS = 10;
const ownerOnly = (req, res, next) => req.member ? res.status(403).json({ error: 'Bara kontots ägare kan göra det här.' }) : next();
const origin = req => process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}`;

// Teamet. Inbjudningslänkarna (som ger åtkomst) visas bara för den som får bjuda in.
router.get('/', auditAuth, async (req, res) => {
  const { data, error } = await supabase.from('team_members').select('id, name, role, accepted, access_token, created_at, last_seen_at')
    .eq('audit_id', req.audit.id).eq('revoked', false).order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: 'Kunde inte hämta teamet.' });
  const canInvite = req.perms.includes('manageTeam');
  const rows = data || [];
  res.json({
    me: { role: req.member ? req.member.role : 'owner', name: req.member ? req.member.name : null, perms: req.perms, isOwner: !req.member },
    roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v.label])),
    max: MAX_MEMBERS,
    members: rows.filter(m => m.accepted).map(m => ({ id: m.id, name: m.name, role: m.role || 'member', createdAt: m.created_at, lastSeenAt: m.last_seen_at })),
    pending: canInvite ? rows.filter(m => !m.accepted).map(m => ({ id: m.id, createdAt: m.created_at, link: `${origin(req)}/dashboard/${m.access_token}` })) : []
  });
});

// Ägaren skapar en inbjudningslänk. Personen får åtkomst först när hen godkänt den.
router.post('/', auditAuth, need('manageTeam'), async (req, res) => {
  const { count } = await supabase.from('team_members').select('id', { count: 'exact', head: true }).eq('audit_id', req.audit.id).eq('revoked', false);
  if ((count || 0) >= MAX_MEMBERS) return res.status(400).json({ error: `Max ${MAX_MEMBERS} personer. Ta bort någon först.` });
  const access_token = crypto.randomBytes(18).toString('hex');
  const { data, error } = await supabase.from('team_members').insert({ audit_id: req.audit.id, access_token }).select().single();
  if (error) return res.status(500).json({ error: 'Kunde inte skapa inbjudan. Försök igen.' });
  res.json({ invite: { id: data.id, createdAt: data.created_at, link: `${origin(req)}/dashboard/${access_token}` } });
});

// Den inbjudne godkänner och skriver sitt namn. Tokenen är själva inbjudan.
router.post('/accept', async (req, res) => {
  const token = req.headers['x-audit-token'];
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!token) return res.status(401).json({ error: 'Länken saknas.' });
  if (!name) return res.status(400).json({ error: 'Skriv ditt namn.' });
  const { data: m } = await supabase.from('team_members').select('id, audit_id, accepted').eq('access_token', token).eq('revoked', false).single();
  if (!m) return res.status(401).json({ error: 'Inbjudan gäller inte längre. Be om en ny länk.' });
  if (m.accepted) return res.json({ ok: true });
  await supabase.from('team_members').update({ accepted: true, name, accepted_at: new Date().toISOString(), last_seen_at: new Date().toISOString() }).eq('id', m.id);
  const { data: a } = await supabase.from('audits').select('company_name').eq('id', m.audit_id).single();
  pushToOwner({ title: `${a ? a.company_name : 'En kund'}: ${name} gick med`, message: 'Ny medarbetare med åtkomst till dashboarden.', priority: 3, tags: ['busts_in_silhouette'] }).catch(() => {});
  res.json({ ok: true });
});

// Ta bort åtkomst. Ägaren kan ta bort alla, en ansvarig kan ta bort medarbetare och väntande inbjudningar.
router.post('/:id/revoke', auditAuth, need('manageTeam'), async (req, res) => {
  const { data } = await supabase.from('team_members').select('id, role').eq('id', req.params.id).eq('audit_id', req.audit.id).single();
  if (!data) return res.status(404).json({ error: 'Personen hittades inte.' });
  if (req.member && (data.role || 'member') !== 'member') return res.status(403).json({ error: 'Bara ägaren kan ta bort en ansvarig.' });
  if (req.member && data.id === req.member.id) return res.status(400).json({ error: 'Du kan inte ta bort dig själv.' });
  await supabase.from('team_members').update({ revoked: true }).eq('id', data.id);
  res.json({ ok: true });
});

// Ägaren avgör vem som är ansvarig
router.post('/:id/role', auditAuth, ownerOnly, async (req, res) => {
  const role = String(req.body?.role || '');
  if (!['admin', 'member'].includes(role)) return res.status(400).json({ error: 'Ogiltig roll.' });
  const { data } = await supabase.from('team_members').select('id, accepted').eq('id', req.params.id).eq('audit_id', req.audit.id).eq('revoked', false).single();
  if (!data || !data.accepted) return res.status(404).json({ error: 'Personen hittades inte.' });
  await supabase.from('team_members').update({ role }).eq('id', data.id);
  res.json({ ok: true });
});

module.exports = router;
