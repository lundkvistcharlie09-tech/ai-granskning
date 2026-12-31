const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { auditAuth } = require('./audits');
const { need, ROLES } = require('../lib/permissions');

const keyOf = req => req.member ? req.member.id : 'owner';
const nameOf = req => req.member ? req.member.name : 'Ägare';

// Alla (godkända) i teamet, för att kunna välja vilka som ska vara med i en grupp
async function people(req) {
  const { data } = await supabase.from('team_members').select('id, name, role').eq('audit_id', req.audit.id).eq('revoked', false).eq('accepted', true).order('created_at', { ascending: true });
  return [{ key: 'owner', name: 'Ägare', role: 'owner', roleLabel: ROLES.owner.label }].concat((data || []).map(m => ({ key: m.id, name: m.name, role: m.role || 'member', roleLabel: (ROLES[m.role] || ROLES.member).label })));
}
// Ägaren ser alla grupper. Övriga ser bara grupper de är med i.
async function loadGroup(req, id) {
  const { data: g } = await supabase.from('chat_groups').select('id, name, created_by, created_at').eq('id', id).eq('audit_id', req.audit.id).single();
  if (!g) return null;
  const { data: ms } = await supabase.from('chat_group_members').select('member_key, last_read_at').eq('group_id', g.id);
  const mine = (ms || []).find(m => m.member_key === keyOf(req));
  if (!req.member || mine) return { g, members: ms || [], mine: mine || null };
  return null;
}
const canManage = (req, g) => req.perms.includes('manageGroups');

router.get('/people', auditAuth, async (req, res) => res.json({ people: await people(req) }));

router.get('/', auditAuth, async (req, res) => {
  const me = keyOf(req);
  const { data: all } = await supabase.from('chat_groups').select('id, name, created_by, created_at').eq('audit_id', req.audit.id).order('created_at', { ascending: true });
  const ids = (all || []).map(g => g.id);
  if (!ids.length) return res.json({ groups: [], canCreate: req.perms.includes('manageGroups') });
  const { data: ms } = await supabase.from('chat_group_members').select('group_id, member_key, last_read_at').in('group_id', ids);
  const { data: msgs } = await supabase.from('group_messages').select('group_id, sender_key, body, created_at').in('group_id', ids).order('created_at', { ascending: true });
  const groups = (all || []).map(g => {
    const mem = (ms || []).filter(m => m.group_id === g.id), mine = mem.find(m => m.member_key === me);
    if (req.member && !mine) return null;
    const gm = (msgs || []).filter(m => m.group_id === g.id), last = gm[gm.length - 1];
    const unread = mine ? gm.filter(m => m.sender_key !== me && m.created_at > mine.last_read_at).length : 0;
    return { id: g.id, name: g.name, members: mem.length, unread, last: last ? { body: last.body.slice(0, 80), createdAt: last.created_at } : null, joined: !!mine };
  }).filter(Boolean);
  res.json({ groups, canCreate: req.perms.includes('manageGroups') });
});

router.post('/', auditAuth, need('manageGroups'), async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Ge gruppen ett namn.' });
  const { count } = await supabase.from('chat_groups').select('id', { count: 'exact', head: true }).eq('audit_id', req.audit.id);
  if ((count || 0) >= 20) return res.status(400).json({ error: 'Max 20 grupper. Ta bort en först.' });
  const valid = new Set((await people(req)).map(p => p.key));
  const keys = [...new Set([keyOf(req), ...(Array.isArray(req.body?.members) ? req.body.members : [])])].filter(k => valid.has(k));
  const { data: g, error } = await supabase.from('chat_groups').insert({ audit_id: req.audit.id, name, created_by: keyOf(req) }).select().single();
  if (error) return res.status(500).json({ error: 'Kunde inte skapa gruppen.' });
  for (const k of keys) await supabase.from('chat_group_members').insert({ group_id: g.id, member_key: k });
  res.json({ group: { id: g.id, name } });
});

router.get('/:id/messages', auditAuth, async (req, res) => {
  const r = await loadGroup(req, req.params.id); if (!r) return res.status(404).json({ error: 'Gruppen hittades inte.' });
  const { data: msgs } = await supabase.from('group_messages').select('id, sender_key, sender_name, body, created_at').eq('group_id', r.g.id).order('created_at', { ascending: true }).limit(200);
  if (r.mine) await supabase.from('chat_group_members').update({ last_read_at: new Date().toISOString() }).eq('group_id', r.g.id).eq('member_key', keyOf(req));
  const ppl = await people(req), byKey = Object.fromEntries(ppl.map(p => [p.key, p]));
  res.json({
    group: { id: r.g.id, name: r.g.name }, canManage: canManage(req, r.g), joined: !!r.mine,
    members: r.members.map(m => ({ key: m.member_key, name: (byKey[m.member_key] || {}).name || 'Borttagen', roleLabel: (byKey[m.member_key] || {}).roleLabel || '' })),
    messages: (msgs || []).map(m => ({ id: m.id, mine: m.sender_key === keyOf(req), name: m.sender_name, body: m.body, createdAt: m.created_at }))
  });
});

router.post('/:id/messages', auditAuth, async (req, res) => {
  const r = await loadGroup(req, req.params.id); if (!r) return res.status(404).json({ error: 'Gruppen hittades inte.' });
  if (!r.mine) return res.status(403).json({ error: 'Du är inte med i gruppen.' });
  const body = String(req.body?.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Skriv ett meddelande.' });
  if (body.length > 1000) return res.status(400).json({ error: 'Meddelandet är för långt.' });
  const since = new Date(Date.now() - 3600000).toISOString();
  const { count } = await supabase.from('group_messages').select('id', { count: 'exact', head: true }).eq('group_id', r.g.id).eq('sender_key', keyOf(req)).gte('created_at', since);
  if ((count || 0) >= 60) return res.status(429).json({ error: 'Du har skickat många meddelanden. Vänta en stund.' });
  const { error } = await supabase.from('group_messages').insert({ group_id: r.g.id, sender_key: keyOf(req), sender_name: nameOf(req), body });
  if (error) return res.status(500).json({ error: 'Kunde inte skicka. Försök igen.' });
  await supabase.from('chat_group_members').update({ last_read_at: new Date().toISOString() }).eq('group_id', r.g.id).eq('member_key', keyOf(req));
  res.json({ ok: true });
});

// Lägg till eller ta bort personer
router.post('/:id/members', auditAuth, need('manageGroups'), async (req, res) => {
  const r = await loadGroup(req, req.params.id); if (!r) return res.status(404).json({ error: 'Gruppen hittades inte.' });
  const valid = new Set((await people(req)).map(p => p.key));
  const have = new Set(r.members.map(m => m.member_key));
  const add = (Array.isArray(req.body?.add) ? req.body.add : []).filter(k => valid.has(k) && !have.has(k));
  const remove = (Array.isArray(req.body?.remove) ? req.body.remove : []).filter(k => have.has(k) && k !== r.g.created_by);
  for (const k of add) await supabase.from('chat_group_members').insert({ group_id: r.g.id, member_key: k });
  for (const k of remove) await supabase.from('chat_group_members').delete().eq('group_id', r.g.id).eq('member_key', k);
  res.json({ ok: true });
});

router.post('/:id/delete', auditAuth, need('manageGroups'), async (req, res) => {
  const r = await loadGroup(req, req.params.id); if (!r) return res.status(404).json({ error: 'Gruppen hittades inte.' });
  await supabase.from('chat_groups').delete().eq('id', r.g.id);
  res.json({ ok: true });
});

module.exports = router;
