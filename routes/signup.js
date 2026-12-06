const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');

// POST /api/signup – Public endpoint for new customers signing up
// Creates audit, triggers AI research in background
router.post('/', async (req, res) => {
  const { companyName, companyEmail, industry, websiteUrl, companyCity, welcomeChallenge } = req.body;

  if (!companyName || !companyEmail || !industry) {
    return res.status(400).json({ error: 'Företagsnamn, e-post och bransch krävs.' });
  }

  // Basic email validation
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyEmail)) {
    return res.status(400).json({ error: 'Ogiltig e-postadress.' });
  }

  // Generate token
  const accessToken = Math.random().toString(36).substr(2, 16) + Date.now().toString(36);
  const startDate = new Date();
  const endDate = new Date(startDate.getTime() + 7 * 24 * 60 * 60 * 1000);

  // Build insert object – company_city only included if column exists (added in migration)
  const insertObj = {
    company_name: companyName,
    company_email: companyEmail,
    industry: industry,
    website_url: websiteUrl || null,
    access_token: accessToken,
    status: 'active',
    start_date: startDate.toISOString(),
    end_date: endDate.toISOString(),
    welcome_challenges: welcomeChallenge || '',
    welcome_complete: false,
    setup_complete: false
  };

  // Try with company_city first, fall back without if column missing
  let data, error;
  ({ data, error } = await supabase.from('audits').insert({
    ...insertObj,
    company_city: companyCity || ''
  }).select().single());

  if (error && error.message && error.message.includes('company_city')) {
    // Column doesn't exist yet – insert without it
    ({ data, error } = await supabase.from('audits').insert(insertObj).select().single());
  }

  if (error) {
    console.error('Signup error creating audit:', error);
    return res.status(500).json({ error: 'Kunde inte skapa granskning. Försök igen.', detail: error.message });
  }

  const dashboardUrl = `${process.env.FRONTEND_URL || 'https://ai-granskning.vercel.app'}/dashboard/${accessToken}`;

  // Respond immediately so the user is redirected quickly
  res.json({
    success: true,
    dashboardUrl,
    auditId: data.id
  });

  // Trigger AI research in background (don't await – let it run async)
  triggerAiResearch(data.id, companyName, companyCity, industry).catch(err => {
    console.error('Background AI research error:', err);
  });
});

async function triggerAiResearch(auditId, companyName, city, industry) {
  try {
    const { researchCompany, calculateLostRevenue } = require('../lib/openai');

    const researchData = await researchCompany(companyName, city, industry);
    const lostRevenue = calculateLostRevenue(researchData, industry);

    await supabase.from('audits').update({
      company_research: researchData,
      lost_revenue_data: lostRevenue,
      welcome_complete: true
    }).eq('id', auditId);

    console.log(`AI research complete for audit ${auditId}`);
  } catch (err) {
    console.error(`AI research failed for audit ${auditId}:`, err.message);
  }
}

module.exports = router;
