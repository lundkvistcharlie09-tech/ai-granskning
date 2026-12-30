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

module.exports = router;
