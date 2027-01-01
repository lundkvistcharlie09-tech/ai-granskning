const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { auditAuth } = require('./audits');
const { calculateFunnel, findDropoffStep } = require('../lib/tracker');

// GET /api/dashboard – Returns all data for the live dashboard
// Requires x-audit-token header
router.get('/', (req, res, next) => {
  // Demokund: påhittad data, ingen databas
  if (req.headers['x-audit-token'] === 'demo') return res.json(require('../lib/demo').buildDemo());
  next();
}, auditAuth, async (req, res) => {
  const auditId = req.audit.id;

  try {
    // Läge: audit (dag 1–7), ongoing (löpande bevakning efter dag 7) eller ended (avslutad, siffrorna fryses)
    const DAY = 864e5, startMs = new Date(req.audit.start_date).getTime();
    const rawDay = Math.floor((Date.now() - startMs) / DAY) + 1;
    const mode = rawDay <= 7 ? 'audit' : (req.audit.monitoring_active ? 'ongoing' : 'ended');
    const auditEnd = new Date(startMs + 7 * DAY);
    const until = mode === 'ended' ? auditEnd : null;
    const raw = await fetchRaw(auditId);
    const win = mode === 'ended' ? { until: auditEnd } : mode === 'ongoing' ? { from: new Date(Date.now() - 7 * DAY) } : null;
    const [pageviews, emails, bookings] = await Promise.all([getPageviewData(auditId, win, raw), getEmailData(auditId, win, raw), getBookingData(auditId, win, raw)]);
    // Löpande bevakning: jämför senaste 7 dagarna med granskningsveckan. Båda är rena mätningar.
    let baseline = null, watchSrc = { pageviews, emails, bookings };
    if (mode === 'ongoing') {
      const b = { until: auditEnd };
      const [bp, be, bb] = await Promise.all([getPageviewData(auditId, b, raw), getEmailData(auditId, b, raw), getBookingData(auditId, b, raw)]);
      baseline = factsOf(bp, be, bb);
      const [ap, ae, ab] = await Promise.all([getPageviewData(auditId, null, raw), getEmailData(auditId, null, raw), getBookingData(auditId, null, raw)]);
      watchSrc = { pageviews: ap, emails: ae, bookings: ab };
    }

    const funnel = calculateFunnel(pageviews.events);

    // Day number
    const now = new Date();
    const start = new Date(req.audit.start_date);
    const dayNumber = Math.min(7, Math.max(1, Math.floor((now - start) / (1000 * 60 * 60 * 24)) + 1));

    res.json({
      me: req.member ? { role: req.member.role, name: req.member.name, perms: req.perms } : { role: 'owner', perms: req.perms },
      audit: {
        id: req.audit.id,
        companyName: req.audit.company_name,
        industry: req.audit.industry || '',
        dayNumber,
        mode,
        runningDays: rawDay,
        monitoringSince: req.audit.monitoring_since || null,
        measuredUntil: until ? until.toISOString() : null,
        daysLeft: Math.max(0, 7 - dayNumber + 1),
        startDate: req.audit.start_date,
        endDate: req.audit.end_date,
        aiModules: req.audit.ai_modules || [],
        aiSummary: req.audit.ai_summary || '',
        setupComplete: req.audit.setup_complete || false,
        welcomeComplete: req.audit.welcome_complete || false,
        aiWelcomeAnalysis: req.audit.ai_welcome_analysis || null,
        welcomeWebsite: req.audit.welcome_website || '',
        welcomeGoals: req.audit.welcome_goals || '',
        welcomeChallenges: req.audit.welcome_challenges || '',
        welcomeExpectations: req.audit.welcome_expectations || '',
        companyResearch: { found: !!(req.audit.company_research && req.audit.company_research.found) }
      },
      // Bara det som faktiskt registrerats. Saknas underlag är värdet null, aldrig en uppskattning.
      facts: factsOf(pageviews, emails, bookings),
      baseline,
      allTime: { events: raw.pv.length + raw.em.length + raw.bk.length },
      // Vad som bevakas: per källa antal registrerade händelser, när den senaste kom och hur många de senaste 24 timmarna.
      watch: [
        watchOf('bookings', 'Bokningar', watchSrc.bookings.times),
        watchOf('emails', 'Mejl', watchSrc.emails.times),
        watchOf('site', 'Webbplats', watchSrc.pageviews.times)
      ],
      funnel,
      dropoffStep: findDropoffStep(funnel),
      reportReady: dayNumber >= 7 && req.audit.report_url != null
    });

  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard data' });
  }
});

function factsOf(pageviews, emails, bookings) {
  return {
    bookings: { total: bookings.total, noShows: bookings.noShows, noShowRate: bookings.total > 0 ? bookings.noShowRate : null, perDay: bookings.perDay },
    emails: { total: emails.total, unanswered: emails.unansweredCount, avgResponseHours: emails.avgResponseMinutes > 0 ? Math.round(emails.avgResponseMinutes / 60 * 10) / 10 : null, categories: emails.categories },
    site: { visitors: pageviews.uniqueVisitors, pageviews: pageviews.totalPageviews, conversions: pageviews.convertedSessions, conversionRate: pageviews.uniqueVisitors > 0 ? pageviews.conversionRate : null }
  };
}

function watchOf(key, label, times) {
  const ts = (times || []).filter(Boolean).map(t => new Date(t).getTime()).filter(n => !isNaN(n));
  const day = Date.now() - 864e5;
  return { key, label, total: ts.length, last24h: ts.filter(n => n >= day).length, lastAt: ts.length ? new Date(Math.max(...ts)).toISOString() : null };
}

// Efter granskningen räknas bara det som hände under de sju dagarna, om kunden inte har löpande bevakning.
const cut = (rows, win) => {
  if (win instanceof Date) win = { until: win };
  if (!win || (!win.until && !win.from)) return rows || [];
  return (rows || []).filter(r => !r.created_at || ((!win.until || new Date(r.created_at) <= win.until) && (!win.from || new Date(r.created_at) >= win.from)));
};
// Hämtar allt en gång. Fönstren (granskningsveckan, senaste 7 dagarna) räknas sedan i minnet.
async function fetchRaw(auditId) {
  const [pv, em, bk] = await Promise.all([
    supabase.from('pageview_events').select('session_id, url, event_type, created_at').eq('audit_id', auditId).order('created_at', { ascending: true }),
    supabase.from('email_events').select('*').eq('audit_id', auditId),
    supabase.from('booking_events').select('*').eq('audit_id', auditId)
  ]);
  return { pv: pv.data || [], em: em.data || [], bk: bk.data || [] };
}

async function getPageviewData(auditId, until, raw) {
  const { data: events } = raw ? { data: raw.pv } : await supabase
    .from('pageview_events')
    .select('session_id, url, event_type, created_at')
    .eq('audit_id', auditId)
    .order('created_at', { ascending: true });

  const allEvents = cut(events, until);
  const pageviews = allEvents.filter(e => e.event_type === 'pageview');
  const uniqueSessions = new Set(pageviews.map(e => e.session_id)).size;

  // Count sessions that reached a booking confirmation
  const convertedSessions = new Set(
    allEvents
      .filter(e => e.url && (e.url.includes('bekraftelse') || e.url.includes('confirmation') || e.url.includes('tack')))
      .map(e => e.session_id)
  ).size;

  const conversionRate = uniqueSessions > 0
    ? Math.round((convertedSessions / uniqueSessions) * 1000) / 10
    : 0;

  return {
    events: allEvents,
    times: allEvents.map(e => e.created_at),
    uniqueVisitors: uniqueSessions,
    totalPageviews: pageviews.length,
    conversionRate,
    convertedSessions
  };
}

async function getEmailData(auditId, until, raw) {
  const { data: emails } = raw ? { data: raw.em } : await supabase
    .from('email_events')
    .select('*')
    .eq('audit_id', auditId);

  const allEmails = cut(emails, until);
  const total = allEmails.length;
  const unansweredCount = allEmails.filter(e => !e.responded && e.requires_response).length;
  const unansweredPct = total > 0 ? Math.round((unansweredCount / total) * 100) : 0;

  // Average response time for responded emails
  const responded = allEmails.filter(e => e.responded && e.response_time_minutes);
  const avgResponseMinutes = responded.length > 0
    ? responded.reduce((sum, e) => sum + e.response_time_minutes, 0) / responded.length
    : 0;

  // Category breakdown
  const categoryMap = {};
  allEmails.forEach(e => {
    const cat = e.category || 'övrigt';
    categoryMap[cat] = (categoryMap[cat] || 0) + 1;
  });
  const categories = Object.entries(categoryMap).map(([name, count]) => ({ name, count }));

  return {
    times: allEmails.map(e => e.created_at),
    total,
    unansweredCount,
    unansweredPct,
    avgResponseHours: Math.round(avgResponseMinutes / 60 * 10) / 10,
    avgResponseMinutes,
    categories,
    topCategory: categories.sort((a, b) => b.count - a.count)[0]?.name || 'okänd'
  };
}

async function getBookingData(auditId, until, raw) {
  const { data: bookings } = raw ? { data: raw.bk } : await supabase
    .from('booking_events')
    .select('*')
    .eq('audit_id', auditId);

  const allBookings = cut(bookings, until);
  const total = allBookings.length;
  const noShows = allBookings.filter(b => b.status === 'no_show').length;
  const noShowRate = total > 0 ? Math.round((noShows / total) * 1000) / 10 : 0;

  // Bookings per day (last 7 days)
  const now = new Date();
  const perDay = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now);
    day.setDate(day.getDate() - i);
    const dayStr = day.toISOString().split('T')[0];
    const count = allBookings.filter(b => b.booking_date && b.booking_date.startsWith(dayStr)).length;
    perDay.push({
      date: dayStr,
      day: ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'][day.getDay()],
      count,
      isFuture: day > now
    });
  }

  return {
    times: allBookings.map(b => b.created_at),
    total,
    noShows,
    noShowRate,
    perDay
  };
}

async function getInsights(auditId) {
  const { data } = await supabase
    .from('audit_insights')
    .select('*')
    .eq('audit_id', auditId)
    .order('created_at', { ascending: false })
    .limit(4);

  return data || [];
}

module.exports = router;
