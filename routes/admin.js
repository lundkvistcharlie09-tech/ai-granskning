const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');

function adminAuth(req, res, next) {
  const password = req.headers['x-admin-password'] || req.body?.adminPassword;
  if (password !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// GET /api/admin/stats – Overview of all active audits
router.get('/stats', adminAuth, async (req, res) => {
  const { data: audits } = await supabase
    .from('audits')
    .select('id, company_name, status, start_date, end_date, created_at');

  const allAudits = audits || [];
  const active = allAudits.filter(a => a.status === 'active');
  const completed = allAudits.filter(a => a.status === 'completed');

  res.json({
    total: allAudits.length,
    active: active.length,
    completed: completed.length,
    audits: allAudits.map(a => {
      const now = new Date();
      const start = new Date(a.start_date);
      const day = Math.min(7, Math.max(1, Math.floor((now - start) / (1000 * 60 * 60 * 24)) + 1));
      return { ...a, dayNumber: day };
    })
  });
});

// GET /api/admin/overview – Hela företagets siffror: kunder, trattsteg, potential, aktivitet
router.get('/overview', adminAuth, async (req, res) => {
  try {
    const DAY = 86400000, now = Date.now();
    const since = new Date(now - 30 * DAY).toISOString();
    const LIMIT = 20000;

    const { data: rows, error } = await supabase
      .from('audits').select('*').order('created_at', { ascending: false });
    if (error) return res.status(500).json({ error: error.message });
    const audits = rows || [];

    // Aktivitet de senaste 30 dagarna (granskningar varar 7 dagar, så det täcker alla aktiva)
    const grab = async (table, cols) => {
      const { data } = await supabase.from(table).select(cols).gte('created_at', since).limit(LIMIT);
      return data || [];
    };
    const [pv, em, bk] = await Promise.all([
      grab('pageview_events', 'audit_id,created_at'),
      grab('email_events', 'audit_id,created_at'),
      grab('booking_events', 'audit_id,created_at')
    ]);
    const truncated = [pv, em, bk].some(a => a.length >= LIMIT);
    const tally = list => list.reduce((m, r) => (m[r.audit_id] = (m[r.audit_id] || 0) + 1, m), {});
    const pvBy = tally(pv), emBy = tally(em), bkBy = tally(bk);

    const dayKey = t => new Date(t).toISOString().slice(0, 10);
    const lastDays = n => Array.from({ length: n }, (_, i) => dayKey(now - (n - 1 - i) * DAY));
    const bucket = (list, days, pick) => {
      const m = Object.fromEntries(days.map(d => [d, 0]));
      list.forEach(r => { const k = dayKey(pick(r)); if (k in m) m[k]++; });
      return days.map(d => ({ date: d, count: m[d] }));
    };

    // Öppna hjälpbegäranden (tabellen kan saknas tills migrationen körts)
    let help = [];
    try {
      const { data: hr, error: hrErr } = await supabase
        .from('help_requests').select('id,audit_id,message,status,created_at')
        .order('created_at', { ascending: false }).limit(200);
      if (!hrErr) help = hr || [];
    } catch (e) { /* ignorera */ }
    const byId = Object.fromEntries(audits.map(a => [a.id, a]));
    const helpRequests = help.filter(h => byId[h.audit_id]).map(h => ({
      id: h.id, message: h.message, status: h.status, createdAt: h.created_at,
      company: byId[h.audit_id].company_name, token: byId[h.audit_id].access_token
    }));

    // Företagets ekonomi (manuellt inmatad). Tabellen kan saknas tills migrationen körts.
    let finance = { available: false };
    try {
      const { data: fe, error: feErr } = await supabase
        .from('finance_entries').select('id,kind,amount,description,audit_id,entry_date')
        .order('entry_date', { ascending: false }).limit(5000);
      if (!feErr) {
        const rows = (fe || []).map(r => ({ ...r, amount: Number(r.amount) || 0 }));
        const mk = d => String(d).slice(0, 7);
        const d0 = new Date(now);
        const months = Array.from({ length: 12 }, (_, i) => {
          const d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() - (11 - i), 1));
          return d.toISOString().slice(0, 7);
        });
        const sum = (kind, pred) => rows.filter(r => r.kind === kind && pred(r)).reduce((s, r) => s + r.amount, 0);
        const cur = months[11], prev = months[10], year = cur.slice(0, 4);
        const incomeByCustomer = {};
        rows.filter(r => r.kind === 'income' && r.audit_id).forEach(r => { incomeByCustomer[r.audit_id] = (incomeByCustomer[r.audit_id] || 0) + r.amount; });
        const nameOf = Object.fromEntries(audits.map(a => [a.id, a.company_name]));
        const payingCustomers = Object.keys(incomeByCustomer).length;
        const incomeTotal = sum('income', () => true);
        finance = {
          available: true,
          month: { income: sum('income', r => mk(r.entry_date) === cur), cost: sum('cost', r => mk(r.entry_date) === cur) },
          prevMonth: { income: sum('income', r => mk(r.entry_date) === prev), cost: sum('cost', r => mk(r.entry_date) === prev) },
          year: { income: sum('income', r => mk(r.entry_date).startsWith(year)), cost: sum('cost', r => mk(r.entry_date).startsWith(year)) },
          allTime: { income: incomeTotal, cost: sum('cost', () => true) },
          avgPerCustomer: payingCustomers ? Math.round(incomeTotal / payingCustomers) : 0,
          payingCustomers,
          byMonth: months.map(m => ({ month: m, income: sum('income', r => mk(r.entry_date) === m), cost: sum('cost', r => mk(r.entry_date) === m) })),
          topCustomers: Object.entries(incomeByCustomer).map(([id, v]) => ({ name: nameOf[id] || 'Okänd kund', income: v })).sort((x, y) => y.income - x.income).slice(0, 6),
          entries: rows.slice(0, 40).map(r => ({ id: r.id, kind: r.kind, amount: r.amount, description: r.description, date: r.entry_date, customer: nameOf[r.audit_id] || null }))
        };
      }
    } catch (e) { /* ignorera */ }

    const list = audits.map(a => {
      const start = new Date(a.start_date || a.created_at).getTime();
      const dayNumber = Math.min(7, Math.max(1, Math.floor((now - start) / DAY) + 1));
      const research = a.company_research || null;
      const potential = Number(a.lost_revenue_data?.totalYear) || 0;
      return {
        id: a.id, token: a.access_token, name: a.company_name, email: a.company_email,
        industry: a.industry || 'Okänd', city: a.company_city || '',
        status: a.status, createdAt: a.created_at, dayNumber,
        researched: !!(research && research.found === true),
        researchFailed: !!(research && research.found === false),
        tracking: (pvBy[a.id] || 0) > 0,
        setup: !!a.setup_complete,
        reported: !!(a.report_id || a.status === 'completed'),
        potential, dataQuality: research?.dataQuality || null,
        pageviews: pvBy[a.id] || 0, emails: emBy[a.id] || 0, bookings: bkBy[a.id] || 0
      };
    });

    const inLast = (a, days, from = 0) => {
      const t = new Date(a.createdAt).getTime();
      return t >= now - (days + from) * DAY && t < now - from * DAY;
    };
    const withPotential = list.filter(a => a.potential > 0);
    const potentialTotal = withPotential.reduce((s, a) => s + a.potential, 0);

    const byIndustry = Object.values(list.reduce((m, a) => {
      const g = m[a.industry] || (m[a.industry] = { industry: a.industry, count: 0, potential: 0 });
      g.count++; g.potential += a.potential; return m;
    }, {})).sort((a, b) => b.count - a.count);

    // Kunder som behöver uppmärksamhet
    const attention = [];
    list.filter(a => a.status === 'active').forEach(a => {
      const age = now - new Date(a.createdAt).getTime();
      const add = (issue, severity) => attention.push({ id: a.id, token: a.token, name: a.name, issue, severity });
      if (a.researchFailed) add('Research hittade inget om företaget', 'high');
      else if (!a.researched && age > 10 * 60 * 1000) add('Research är inte klar', 'high');
      if (a.dayNumber >= 7 && !a.reported) add('Slutrapport är inte skapad', 'high');
      if (a.dayNumber >= 2 && !a.tracking) add('Ingen spårningsdata ännu', 'medium');
    });
    attention.sort((a, b) => (a.severity === 'high' ? 0 : 1) - (b.severity === 'high' ? 0 : 1));

    res.json({
      generatedAt: new Date(now).toISOString(),
      totals: {
        total: list.length,
        active: list.filter(a => a.status === 'active').length,
        completed: list.filter(a => a.status === 'completed').length,
        cancelled: list.filter(a => a.status === 'cancelled').length,
        last7: list.filter(a => inLast(a, 7)).length,
        prev7: list.filter(a => inLast(a, 7, 7)).length,
        last30: list.filter(a => inLast(a, 30)).length
      },
      funnel: {
        registered: list.length,
        researched: list.filter(a => a.researched).length,
        tracking: list.filter(a => a.tracking).length,
        setup: list.filter(a => a.setup).length,
        reported: list.filter(a => a.reported).length
      },
      potential: {
        total: potentialTotal,
        average: withPotential.length ? Math.round(potentialTotal / withPotential.length) : 0,
        customers: withPotential.length
      },
      activity: { pageviews: pv.length, emails: em.length, bookings: bk.length, truncated },
      signupsByDay: bucket(audits, lastDays(30), a => a.created_at),
      pageviewsByDay: bucket(pv, lastDays(14), r => r.created_at),
      byIndustry,
      attention,
      helpRequests,
      finance,
      audits: list
    });
  } catch (e) {
    console.error('admin overview error:', e);
    res.status(500).json({ error: 'Kunde inte hämta översikten' });
  }
});

// POST /api/admin/finance – lägg till intäkt eller kostnad
// Slå på eller av löpande bevakning för en kund (efter att de valt att gå vidare)
router.post('/monitoring/:auditId', adminAuth, async (req, res) => {
  const active = !!req.body?.active;
  const { data: a } = await supabase.from('audits').select('id, monitoring_since').eq('id', req.params.auditId).single();
  if (!a) return res.status(404).json({ error: 'Kunden hittades inte.' });
  const patch = { monitoring_active: active };
  if (active && !a.monitoring_since) patch.monitoring_since = new Date().toISOString();
  const { error } = await supabase.from('audits').update(patch).eq('id', a.id);
  if (error) return res.status(500).json({ error: 'Kunde inte spara. Har du kört migration_monitoring.sql?' });
  res.json({ ok: true, active });
});

router.post('/finance', adminAuth, async (req, res) => {
  const { kind, amount, description, auditId, date } = req.body || {};
  const amt = Number(amount);
  if (!['income', 'cost'].includes(kind)) return res.status(400).json({ error: 'Ogiltig typ' });
  if (!Number.isFinite(amt) || amt <= 0 || amt > 1e9) return res.status(400).json({ error: 'Ange ett belopp större än 0' });
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : new Date().toISOString().slice(0, 10);
  const { error } = await supabase.from('finance_entries').insert({
    kind, amount: amt, description: String(description || '').trim().slice(0, 200) || null,
    audit_id: auditId || null, entry_date: day
  });
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// DELETE /api/admin/finance/:id
router.delete('/finance/:id', adminAuth, async (req, res) => {
  const { error } = await supabase.from('finance_entries').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// POST /api/admin/sandbox-seed/:auditId – lägg övningsdata (Salong Lumi) på en testkund.
// Skyddat så att det aldrig kan köras mot en riktig kund: kundens e-post måste sluta på @sandbox.test.
router.post('/sandbox-seed/:auditId', adminAuth, async (req, res) => {
  const { data: audit } = await supabase.from('audits')
    .select('id, company_email, industry').eq('id', req.params.auditId).single();
  if (!audit) return res.status(404).json({ error: 'Kunden finns inte' });
  if (!String(audit.company_email || '').toLowerCase().endsWith('@sandbox.test')) {
    return res.status(400).json({ error: 'Bara testkunder med e-post som slutar på @sandbox.test kan fyllas med övningsdata.' });
  }
  const { research, buildBookings, buildEmails } = require('../lib/sandbox');
  const { calculateLostRevenue } = require('../lib/openai');
  const id = audit.id;

  await supabase.from('booking_events').delete().eq('audit_id', id);
  await supabase.from('email_events').delete().eq('audit_id', id);
  const b = await supabase.from('booking_events').insert(buildBookings().map(r => ({ ...r, audit_id: id })));
  const e = await supabase.from('email_events').insert(buildEmails().map(r => ({ ...r, audit_id: id })));
  const u = await supabase.from('audits').update({
    company_research: research,
    lost_revenue_data: calculateLostRevenue(research, audit.industry || 'Frisör'),
    welcome_complete: true
  }).eq('id', id);

  const err = b.error || e.error || u.error;
  if (err) return res.status(500).json({ error: err.message });
  res.json({ success: true, bookings: buildBookings().length, emails: buildEmails().length });
});

// POST /api/admin/help/:id/resolve – markera hjälpbegäran som hanterad
router.post('/help/:id/resolve', adminAuth, async (req, res) => {
  const { error } = await supabase
    .from('help_requests').update({ status: 'resolved', resolved_at: new Date().toISOString() })
    .eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// POST /api/admin/booking-import/:auditId – Manually import booking data
// For when client doesn't have a booking system API, they can paste CSV/JSON
router.post('/booking-import/:auditId', adminAuth, async (req, res) => {
  const { bookings } = req.body; // Array of { date, time, status, service }

  if (!bookings || !Array.isArray(bookings)) {
    return res.status(400).json({ error: 'bookings array required' });
  }

  const rows = bookings.map(b => ({
    audit_id: req.params.auditId,
    booking_date: b.date,
    booking_time: b.time || null,
    status: b.status || 'completed', // completed | no_show | cancelled
    service: b.service || null,
    duration_minutes: b.duration || null
  }));

  const { error } = await supabase.from('booking_events').insert(rows);

  if (error) {
    console.error('Booking import error:', error);
    return res.status(500).json({ error: 'Failed to import bookings' });
  }

  res.json({ success: true, imported: rows.length });
});

// POST /api/admin/trigger-report/:auditId – Force generate report
router.post('/trigger-report/:auditId', adminAuth, async (req, res) => {
  const { data: audit } = await supabase
    .from('audits')
    .select('*')
    .eq('id', req.params.auditId)
    .single();

  if (!audit) return res.status(404).json({ error: 'Audit not found' });

  // Call the report route with admin override
  req.audit = audit;
  req.headers['x-admin-password'] = process.env.ADMIN_PASSWORD;

  // Trigger report generation via internal call
  const reportRouter = require('./report');
  res.json({ message: 'Use POST /api/report/generate with x-audit-token and x-admin-password headers' });
});

module.exports = router;
