require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const app = express();

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-audit-token', 'x-admin-password']
}));
// text/plain behövs: webbläsarens sendBeacon (spårningssnippeten) skickar JSON som text/plain
app.set('trust proxy', 1);
app.use(express.json({ type: ['application/json', 'text/plain'] }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 200
});
app.use('/api/', limiter);

// Tracking endpoint gets higher limit (lots of pageviews)
const trackingLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 min
  max: 500
});
app.use('/track/', trackingLimiter);

// Public signup endpoint – creates a new audit and triggers AI research
app.use('/api/signup', require('./routes/signup'));

// Routes
app.use('/api/audits', require('./routes/audits'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/email', require('./routes/email'));
app.use('/api/report', require('./routes/report'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/notes', require('./routes/notes'));
app.use('/api/help', require('./routes/help'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/team', require('./routes/team'));
app.use('/api/documents', require('./routes/documents'));
app.use('/api/groups', require('./routes/groups'));
app.use('/track', require('./routes/tracking'));

// Serve dashboard HTML
// HTML-sidor får aldrig sparas i webbläsarens cache, så att ändringar syns direkt efter en deploy
app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use(express.static('public', { etag: false, lastModified: false }));

// Dashboard route – serves dashboard.html for /dashboard/:token
app.get('/dashboard/:token', (req, res) => {
  res.sendFile(__dirname + '/public/dashboard.html');
});

// Report route – serves report.html for /dashboard/:token/report
app.get('/dashboard/:token/report', (req, res) => {
  res.sendFile(__dirname + '/public/report.html');
});

// Inkorg för Charlie och Felix: svara kunder och se bokade möten
app.get('/inkorg', (req, res) => {
  res.sendFile(__dirname + '/public/inkorg.html');
});

// Admin panel
app.get('/admin', (req, res) => {
  res.sendFile(__dirname + '/public/admin.html');
});

// Övningsföretaget Salong Lumi: en privat testhemsida där spårningssnippeten kan installeras
const fs = require('fs');
const path = require('path');
const SANDBOX_PAGES = ['index', 'tjanster', 'boka', 'bekraftelse', 'omdomen', 'kontakt'];
app.get(['/sandbox', '/sandbox/', '/sandbox/:page'], (req, res) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  const page = req.params.page || 'index';
  if (page === 'style.css') return res.sendFile(path.join(__dirname, 'sandbox/site/style.css'));
  if (!SANDBOX_PAGES.includes(page)) return res.status(404).send('Sidan finns inte');
  try {
    const html = fs.readFileSync(path.join(__dirname, 'sandbox/site', page + '.html'), 'utf8');
    const snippet = fs.readFileSync(path.join(__dirname, 'sandbox/tracking-snippet.html'), 'utf8');
    res.type('html').send(html.replace('<!--TRACKING-->', snippet));
  } catch (e) { res.status(500).send('Kunde inte ladda sidan'); }
});
app.get('/robots.txt', (req, res) => res.type('text').send('User-agent: *\nDisallow: /sandbox\nDisallow: /dashboard\nDisallow: /admin\nDisallow: /oversikt\n'));

// Demo-dashboard med exempeldata
app.get('/demo', (req, res) => {
  res.sendFile(__dirname + '/public/dashboard.html');
});

// Owner overview (statistics for the whole company)
app.get('/oversikt', (req, res) => {
  res.sendFile(__dirname + '/public/owner.html');
});

// Welcome / signup page for new customers
app.get('/welcome', (req, res) => {
  res.sendFile(__dirname + '/public/welcome.html');
});
// Gamla välkomstlänkar leder till kundens dashboard (signupformuläret finns bara på /welcome)
app.get('/welcome/:token', (req, res) => {
  res.redirect(302, '/dashboard/' + encodeURIComponent(req.params.token));
});

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'ai-granskning', version: '1.0.0' });
});

// Debug endpoint – check env vars and Supabase connection
app.get('/api/debug', async (req, res) => {
  const supabase = require('./lib/supabase');
  const hasSupabaseUrl = !!process.env.SUPABASE_URL;
  const hasServiceKey = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const hasAdminPw = !!process.env.ADMIN_PASSWORD;

  let dbStatus = 'untested';
  let dbError = null;
  let latestAudits = [];
  try {
    const { data, error } = await supabase
      .from('audits')
      .select('id, company_name, access_token, created_at')
      .order('created_at', { ascending: false })
      .limit(3);
    if (error) { dbStatus = 'error'; dbError = error.message; }
    else { dbStatus = 'ok'; latestAudits = data; }
  } catch(e) { dbStatus = 'exception'; dbError = e.message; }

  // Test looking up the latest token directly
  let tokenLookup = null;
  if (latestAudits.length > 0) {
    const testToken = latestAudits[0].access_token;
    const { data: td, error: te } = await supabase
      .from('audits')
      .select('id, company_name, access_token, industry, status, start_date, end_date, report_url')
      .eq('access_token', testToken)
      .single();
    tokenLookup = { testToken, found: !!td, error: te?.message, data: td };
  }

  res.json({
    env: { hasSupabaseUrl, hasServiceKey, hasAdminPw },
    supabaseUrl: process.env.SUPABASE_URL?.substring(0, 30) + '...',
    db: { status: dbStatus, error: dbError, latestAudits },
    tokenLookup
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3001;
process.on('unhandledRejection', e => console.error('unhandledRejection', e));
process.on('uncaughtException', e => console.error('uncaughtException', e));

app.listen(PORT, () => {
  console.log(`AI-granskning server running on port ${PORT}`);
});

module.exports = app;
