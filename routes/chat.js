const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { auditAuth } = require('./audits');
const { need } = require('../lib/permissions');
const { pushToOwner } = require('../lib/push');
const { PEOPLE, SLOT_MIN, generateSlots, formatWhen } = require('../lib/chat');

function adminAuth(req, res, next) {
  const password = req.headers['x-admin-password'];
  if (!password || password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
  next();
}
const origin = req => `${req.protocol}://${req.get('host')}`;
const cleanBody = v => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, 1000);
const shape = m => ({ id: m.id, sender: m.sender, kind: m.kind, body: m.body, createdAt: m.created_at });
const personOr404 = (req, res) => {
  const p = PEOPLE[req.params.person];
  if (!p) res.status(404).json({ error: 'Okänd person' });
  return p;
};

/* ───────────── STAFF (Charlie och Felix) – skyddas av ADMIN_PASSWORD ───────────── */

// Alla samtal för en person, senaste först
router.get('/staff/threads', adminAuth, async (req, res) => {
  const person = PEOPLE[req.query.person] ? req.query.person : 'charlie';
  const { data: msgs, error } = await supabase.from('chat_messages')
    .select('audit_id, sender, kind, body, created_at, read_by_staff')
    .eq('person', person).order('created_at', { ascending: false }).limit(1000);
  if (error) return res.status(500).json({ error: error.message });
  const by = new Map();
  for (const m of msgs || []) {
    const t = by.get(m.audit_id) || { auditId: m.audit_id, last: m, unread: 0 };
    if (m.sender === 'customer' && !m.read_by_staff) t.unread++;
    by.set(m.audit_id, t);
  }
  const ids = [...by.keys()];
  const { data: audits } = ids.length ? await supabase.from('audits').select('id, company_name, industry').in('id', ids) : { data: [] };
  const name = new Map((audits || []).map(a => [a.id, a]));
  const threads = [...by.values()].map(t => ({
    auditId: t.auditId, company: name.get(t.auditId)?.company_name || 'Okänt företag', industry: name.get(t.auditId)?.industry || '',
    unread: t.unread, last: { sender: t.last.sender, kind: t.last.kind, body: t.last.body.slice(0, 120), createdAt: t.last.created_at }
  })).sort((a, b) => new Date(b.last.createdAt) - new Date(a.last.createdAt));
  res.json({ threads });
});

// Kommande bokade möten
router.get('/staff/meetings', adminAuth, async (req, res) => {
  const person = PEOPLE[req.query.person] ? req.query.person : 'charlie';
  const { data, error } = await supabase.from('meetings')
    .select('id, audit_id, starts_at, duration_min, reason, person')
    .eq('person', person).eq('status', 'booked').gte('starts_at', new Date(Date.now() - SLOT_MIN * 60000).toISOString())
    .order('starts_at', { ascending: true }).limit(100);
  if (error) return res.status(500).json({ error: error.message });
  const ids = [...new Set((data || []).map(m => m.audit_id))];
  const { data: audits } = ids.length ? await supabase.from('audits').select('id, company_name').in('id', ids) : { data: [] };
  const name = new Map((audits || []).map(a => [a.id, a.company_name]));
  res.json({ meetings: (data || []).map(m => ({ id: m.id, auditId: m.audit_id, company: name.get(m.audit_id) || 'Okänt företag', startsAt: m.starts_at, reason: m.reason, when: formatWhen(m.starts_at) })) });
});

router.post('/staff/meetings/:id/cancel', adminAuth, async (req, res) => {
  const { data: m } = await supabase.from('meetings').select('id, audit_id, person, starts_at, status').eq('id', req.params.id).single();
  if (!m || m.status !== 'booked') return res.status(404).json({ error: 'Mötet finns inte eller är redan avbokat' });
  await supabase.from('meetings').update({ status: 'cancelled', cancelled_at: new Date().toISOString() }).eq('id', m.id);
  await supabase.from('chat_messages').insert({
    audit_id: m.audit_id, person: m.person, sender: 'staff', read_by_staff: true,
    body: `Mötet ${formatWhen(m.starts_at).toLowerCase()} har avbokats från vår sida. Skriv gärna här så hittar vi en ny tid.`
  });
  res.json({ success: true });
});

// Ett samtal. Kundens meddelanden markeras som lästa av oss.
router.get('/staff/:auditId/:person', adminAuth, async (req, res) => {
  const person = personOr404(req, res); if (!person) return;
  const { data, error } = await supabase.from('chat_messages').select('id, sender, kind, body, created_at')
    .eq('audit_id', req.params.auditId).eq('person', person.id).order('created_at', { ascending: true }).limit(300);
  if (error) return res.status(500).json({ error: error.message });
  await supabase.from('chat_messages').update({ read_by_staff: true })
    .eq('audit_id', req.params.auditId).eq('person', person.id).eq('sender', 'customer').eq('read_by_staff', false);
  res.json({ messages: (data || []).map(shape) });
});

router.post('/staff/:auditId/:person', adminAuth, async (req, res) => {
  const person = personOr404(req, res); if (!person) return;
  const body = cleanBody(req.body?.body);
  if (!body) return res.status(400).json({ error: 'Skriv ett meddelande först' });
  const { data, error } = await supabase.from('chat_messages')
    .insert({ audit_id: req.params.auditId, person: person.id, sender: 'staff', body, read_by_staff: true })
    .select('id, sender, kind, body, created_at').single();
  if (error) return res.status(500).json({ error: 'Kunde inte skicka' });
  res.json({ message: shape(data) });
});

/* ───────────── KUND – skyddas av kundens egen länk (x-audit-token) ───────────── */

// Vilka kunden kan skriva till + olästa svar
router.get('/people', auditAuth, need('contactSupport'), async (req, res) => {
  const { data } = await supabase.from('chat_messages').select('person')
    .eq('audit_id', req.audit.id).eq('sender', 'staff').eq('read_by_customer', false);
  const unread = {};
  for (const m of data || []) unread[m.person] = (unread[m.person] || 0) + 1;
  res.json({ people: Object.values(PEOPLE).map(p => ({ ...p, unread: unread[p.id] || 0 })) });
});

router.post('/meetings/:id/cancel', auditAuth, need('contactSupport'), async (req, res) => {
  const { data: m } = await supabase.from('meetings').select('id, audit_id, person, starts_at, status').eq('id', req.params.id).single();
  if (!m || m.audit_id !== req.audit.id || m.status !== 'booked') return res.status(404).json({ error: 'Mötet finns inte' });
  await supabase.from('meetings').update({ status: 'cancelled', cancelled_at: new Date().toISOString() }).eq('id', m.id);
  const when = formatWhen(m.starts_at);
  await supabase.from('chat_messages').insert({ audit_id: m.audit_id, person: m.person, sender: 'customer', read_by_customer: true, body: `Jag har avbokat mötet ${when.toLowerCase()}.` });
  pushToOwner({ title: `Avbokat möte: ${req.audit.company_name}`, message: when, click: `${origin(req)}/inkorg?person=${m.person}&audit=${m.audit_id}`, priority: 3, tags: ['calendar'] });
  res.json({ success: true });
});

router.get('/:person/messages', auditAuth, need('contactSupport'), async (req, res) => {
  const person = personOr404(req, res); if (!person) return;
  const { data, error } = await supabase.from('chat_messages').select('id, sender, kind, body, created_at')
    .eq('audit_id', req.audit.id).eq('person', person.id).order('created_at', { ascending: true }).limit(300);
  if (error) return res.status(500).json({ error: 'Kunde inte hämta meddelanden' });
  await supabase.from('chat_messages').update({ read_by_customer: true })
    .eq('audit_id', req.audit.id).eq('person', person.id).eq('sender', 'staff').eq('read_by_customer', false);
  const { data: meets } = await supabase.from('meetings').select('id, starts_at, reason')
    .eq('audit_id', req.audit.id).eq('person', person.id).eq('status', 'booked')
    .gte('starts_at', new Date().toISOString()).order('starts_at', { ascending: true });
  res.json({ messages: (data || []).map(shape), meetings: (meets || []).map(m => ({ id: m.id, startsAt: m.starts_at, reason: m.reason, when: formatWhen(m.starts_at) })) });
});

router.post('/:person/messages', auditAuth, need('contactSupport'), async (req, res) => {
  const person = personOr404(req, res); if (!person) return;
  const body = cleanBody(req.body?.body);
  if (!body) return res.status(400).json({ error: 'Skriv ett meddelande först' });
  const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await supabase.from('chat_messages').select('id', { count: 'exact', head: true })
    .eq('audit_id', req.audit.id).eq('sender', 'customer').gte('created_at', hourAgo);
  if ((count || 0) >= 30) return res.status(429).json({ error: 'Du har skickat många meddelanden på kort tid. Vänta en stund.' });
  const { data, error } = await supabase.from('chat_messages')
    .insert({ audit_id: req.audit.id, person: person.id, sender: 'customer', body, read_by_customer: true })
    .select('id, sender, kind, body, created_at').single();
  if (error) return res.status(500).json({ error: 'Kunde inte skicka just nu. Försök igen.' });
  pushToOwner({ title: `${req.audit.company_name} → ${person.name}`, message: body.slice(0, 200), click: `${origin(req)}/inkorg?person=${person.id}&audit=${req.audit.id}`, priority: 4, tags: ['speech_balloon'] });
  res.json({ message: shape(data) });
});

// Lediga tider = alla möjliga tider minus redan bokade
async function freeSlots(personId) {
  const all = generateSlots();
  if (!all.length) return [];
  const { data } = await supabase.from('meetings').select('starts_at')
    .eq('person', personId).eq('status', 'booked').gte('starts_at', all[0]).lte('starts_at', all[all.length - 1]);
  const taken = new Set((data || []).map(m => new Date(m.starts_at).toISOString()));
  return all.filter(s => !taken.has(s));
}

router.get('/:person/slots', auditAuth, need('contactSupport'), async (req, res) => {
  const person = personOr404(req, res); if (!person) return;
  if (!person.bookable) return res.json({ bookable: false, slots: [] });
  res.json({ bookable: true, minutes: SLOT_MIN, tz: 'Europe/Stockholm', slots: await freeSlots(person.id) });
});

router.post('/:person/book', auditAuth, need('contactSupport'), async (req, res) => {
  const person = personOr404(req, res); if (!person) return;
  if (!person.bookable) return res.status(400).json({ error: `Du kan inte boka möten med ${person.name} här` });
  const reason = String(req.body?.reason ?? '').trim().slice(0, 300);
  if (!reason) return res.status(400).json({ error: 'Skriv en anledning till mötet' });
  const t = new Date(req.body?.startsAt);
  if (isNaN(t)) return res.status(400).json({ error: 'Välj en tid' });
  const iso = t.toISOString();
  if (!generateSlots().includes(iso)) return res.status(400).json({ error: 'Den tiden går inte att boka' });

  const { count } = await supabase.from('meetings').select('id', { count: 'exact', head: true })
    .eq('audit_id', req.audit.id).eq('person', person.id).eq('status', 'booked').gte('starts_at', new Date().toISOString());
  if ((count || 0) >= 2) return res.status(429).json({ error: 'Du har redan två kommande möten. Avboka ett först om du vill byta tid.' });

  const { data, error } = await supabase.from('meetings')
    .insert({ audit_id: req.audit.id, person: person.id, starts_at: iso, duration_min: SLOT_MIN, reason })
    .select('id, starts_at').single();
  if (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Någon hann boka den tiden före dig. Välj en annan.' });
    return res.status(500).json({ error: 'Kunde inte boka just nu. Försök igen.' });
  }
  const when = formatWhen(iso);
  await supabase.from('chat_messages').insert({
    audit_id: req.audit.id, person: person.id, sender: 'customer', kind: 'meeting', read_by_customer: true,
    body: `Möte bokat: ${when} (${SLOT_MIN} min)\nAnledning: ${reason}`
  });
  pushToOwner({ title: `Nytt möte: ${req.audit.company_name}`, message: `${when}\n${reason}`, click: `${origin(req)}/inkorg?person=${person.id}&audit=${req.audit.id}`, priority: 4, tags: ['calendar'] });
  res.json({ success: true, meeting: { id: data.id, startsAt: iso, when } });
});

module.exports = router;
