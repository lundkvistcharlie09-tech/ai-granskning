const express = require('express');
const router = express.Router();
const { auditAuth } = require('./audits');
const { render, validate, clean } = require('../lib/pdf');

// Demokunden har ingen databas: PDF:en byggs av det webbläsaren skickar, precis som för riktiga kunder
const demoOr = (req, res, next) => req.headers['x-audit-token'] === 'demo' ? next() : auditAuth(req, res, next);

// POST /api/documents/pdf: dokumentet som visas på skärmen blir en PDF. Samma innehåll, ingen egen uträkning.
router.post('/pdf', demoOr, (req, res) => {
  const doc = req.body && req.body.doc;
  if (!validate(doc)) return res.status(400).json({ error: 'Dokumentet kunde inte skapas.' });
  const slug = clean(doc.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dokument';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${slug}.pdf"`);
  try { render(doc, res); } catch (e) { console.error('pdf error', e); if (!res.headersSent) res.status(500).json({ error: 'Kunde inte skapa PDF.' }); else res.end(); }
});

// GET /api/documents/health: prövar att skapa en liten PDF och visar eventuellt fel. Inga kunduppgifter.
router.get('/health', (req, res) => {
  const { PassThrough } = require('stream');
  const sink = new PassThrough(); let bytes = 0;
  sink.on('data', c => { bytes += c.length; });
  sink.on('end', () => res.json({ ok: bytes > 500, bytes, node: process.version }));
  sink.on('error', e => res.status(500).json({ ok: false, error: String(e && e.message) }));
  try { render({ title: 'Test', company: 'Test', blocks: [{ t: 'h', text: 'Test' }, { t: 'p', text: 'åäö ÅÄÖ' }] }, sink); }
  catch (e) { res.status(500).json({ ok: false, error: String(e && e.message), where: String(e && e.stack || '').split('\n').slice(0, 3).join(' | ') }); }
});

module.exports = router;
