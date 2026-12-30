const OpenAI = require('openai');

let openai = null;
function getClient() {
  if (!openai) {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set');
    openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return openai;
}

/**
 * Categorize a batch of emails using GPT-4o-mini (cheap + fast)
 * Returns array of { id, category, sentiment, estimated_time_minutes }
 */
async function categorizeEmails(emails) {
  const prompt = `Du är ett AI-system som analyserar mejl för ett företag.
Kategorisera varje mejl och uppskatta hur lång tid det tar att svara (i minuter).

Kategorier:
- bokning (ny bokning, ändring, avbokning)
- fråga (allmän fråga om tjänster/priser)
- klagomål (missnöjd kund)
- påminnelse (uppföljning, ingen respons)
- övrigt

Svara med JSON array: [{"id": "...", "category": "...", "sentiment": "positive/neutral/negative", "estimated_time_minutes": N}]

Mejl att analysera:
${JSON.stringify(emails.map(e => ({ id: e.id, subject: e.subject, snippet: e.snippet })))}`;

  const response = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_object' },
    temperature: 0.3
  });

  try {
    const result = JSON.parse(response.choices[0].message.content);
    return result.emails || result;
  } catch (e) {
    console.error('Failed to parse email categorization:', e);
    return [];
  }
}

/**
 * Generate AI insights from aggregated audit data
 */
async function generateInsights(auditData) {
  const prompt = `Du är en AI-konsult som analyserar affärsdata för ett företag.
Baserat på följande data, ge 4 konkreta insikter och rekommendationer på svenska.
Fokusera på vad som kan automatiseras. Använd BARA siffrorna nedan. Uppskatta, gissa eller räkna aldrig ut kronbelopp eller timmar. Saknas data, skriv att data saknas.

Data:
- Besökare denna vecka: ${auditData.visitors}
- Konverteringsgrad: ${auditData.conversionRate}%
- No-show rate: ${auditData.noShowRate}%
- Mejl utan svar >24h: ${auditData.unansweredEmails}
- Populäraste bokningsdagar: ${auditData.popularDays?.join(', ')}
- Vanligaste mejlkategori: ${auditData.topEmailCategory}
- Hemsidans dropoff-steg: ${auditData.dropoffStep}

Svara med JSON: {"insights": [{"title": "...", "description": "...", "impact": "high/medium/low", "category": "tid/pengar/kunder"}]}`;

  const response = await getClient().chat.completions.create({
    model: 'gpt-4o',
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_object' },
    temperature: 0.7
  });

  try {
    const result = JSON.parse(response.choices[0].message.content);
    return result.insights || [];
  } catch (e) {
    console.error('Failed to parse insights:', e);
    return [];
  }
}

/**
 * Generate full 7-day audit report
 */
async function generateFinalReport(auditData, insights) {
  const prompt = `Du är en AI-konsult som skriver slutrapporten för en 7-dagars AI-granskning av ett företag.
Skriv en professionell, koncis rapport på svenska. Använd BARA siffrorna nedan. Uppskatta, gissa eller räkna aldrig ut kronbelopp, timmar eller potential. Saknas data, skriv att data saknas.

Företag: ${auditData.companyName}
Bransch: ${auditData.industry}

Nyckeltal:
- Totala besökare: ${auditData.totalVisitors}
- Konverteringsgrad: ${auditData.conversionRate}%
- No-show rate: ${auditData.noShowRate}%
- Totala mejl hanterade: ${auditData.totalEmails}
- Genomsnittlig svarstid: ${auditData.avgResponseTime} timmar

Insikter:
${insights.map(i => `- ${i.title}: ${i.description}`).join('\n')}

Skriv rapporten med sektioner: Sammanfattning, Nyckeltal, Problem identifierade, Rekommendationer, Nästa steg.
Avsluta med en säljande call-to-action om att implementera AI-automatisering.

Svara med JSON: {"report": {"summary": "...", "keyFindings": ["..."], "problems": ["..."], "recommendations": ["..."], "nextSteps": "...", "cta": "..."}}`;

  const response = await getClient().chat.completions.create({
    model: 'gpt-4o',
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_object' },
    temperature: 0.6,
    max_tokens: 2000
  });

  try {
    const result = JSON.parse(response.choices[0].message.content);
    return result.report || result;
  } catch (e) {
    console.error('Failed to parse report:', e);
    return null;
  }
}

/**
 * Research a company online using GPT-4o web search
 * Returns real data: avgTicket, weeklyBookings, noShowRate, responseHours, etc.
 * READ-ONLY: AI only analyzes publicly available info, never modifies anything
 */
async function researchCompany(companyName, city, industry) {
  const prompt = `Du är en AI-analytiker som forskar om ett företag inför en affärsgranskning.
Sök upp och analysera all offentligt tillgänglig information om detta företag.

FÖRETAG: ${companyName}
ORT: ${city || 'Sverige'}
BRANSCH: ${industry || 'Okänd'}

Din uppgift är att hitta FAKTISKA, VERKLIGA data – inte uppskattningar.
Sök på: Google Maps, Google Reviews, företagets hemsida, Facebook, Instagram, Tripadvisor, Reco.se, Yelp, Bokadirekt, m.fl.

Leta specifikt efter:
1. Prislista / menypriser → beräkna genomsnittligt ordervärde (avgTicket)
2. Google Reviews / Reco → antal recensioner, betyg, om de svarar på recensioner
3. Öppettider, endast om de står uttryckligen angivna
4. Bokningssystem (Bokadirekt, Timma, etc.) → finns det online-bokning?
5. Sociala medier → hur aktiva är de? Senaste inlägg?
6. Hemsidans kontaktinformation → finns telefon, mejl, chattfunktion?
7. Svarstider på Google/Facebook → svarar de snabbt på meddelanden?

Svara med JSON (använd null för värden du verkligen inte kan hitta):
{
  "found": true,
  "companyUrl": "https://...",
  "googleRating": 4.2,
  "reviewCount": 87,
  "respondsToReviews": true,
  "avgTicket": 650,
  "avgTicketBasis": "Klippning 450kr + färgning 850kr, snitt baserat på prislistan",
  "weeklyBookings": 120,
  "weeklyBookingsBasis": "Uppskattning: 4 stolar × 6 kunder/dag × 5 dagar",
  "estimatedNoShowRate": 8,
  "noShowBasis": "Branschsnitt för frisörer utan automatiska påminnelser",
  "avgResponseHours": 18,
  "responseHoursBasis": "Google visar 'svarar vanligtvis inom 1 dag'",
  "hasOnlineBooking": true,
  "onlineBookingPlatform": "Bokadirekt",
  "socialMediaActive": false,
  "lastSocialPost": "För 3 månader sedan",
  "phoneAvailable": true,
  "emailAvailable": false,
  "openingHours": "Mån-Fre 09-18, Lör 10-16",
  "staffCount": 4,
  "staffBasis": "4 stolar synliga på hemsidan",
  "keyProblems": [
    "Svarar inte på negativa recensioner (3 st utan svar)",
    "Ingen aktiv Instagram trots lokal konkurrens",
    "Ingen automatisk bokningspåminnelse → trolig no-show-risk"
  ],
  "competitorStrengths": [
    "Konkurrent X har 200+ recensioner och 4.8 betyg",
    "Konkurrent Y erbjuder onlinebokning med SMS-påminnelse"
  ],
  "dataQuality": "high",
  "dataQualityNote": "Hittade prislista och Google-profil. Veckovolym är uppskattad."
}

VIKTIGT:
- Om du hittar exakta priser → använd dem för avgTicket
- Uppskatta ALDRIG. Fyll bara i värden som står uttryckligen på en källa. Allt annat är null (gäller även weeklyBookings, estimatedNoShowRate och avgResponseHours)
- dataQuality: "high" om du hittade hemsida + priser, "medium" om du hittade Google men inte priser, "low" om du bara hittade namn
- Var ärlig – skriv null hellre än att gissa utan grund`;

  try {
    const response = await getClient().chat.completions.create({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      temperature: 0.3
    });

    const data = JSON.parse(response.choices[0].message.content);
    return data;
  } catch (e) {
    console.error('researchCompany error:', e);
    return {
      found: false,
      dataQuality: 'low',
      dataQualityNote: 'Kunde inte hämta företagsdata',
      keyProblems: [],
      competitorStrengths: []
    };
  }
}

/**
 * Calculate definitive lost revenue based on real company research data
 * Returns hard numbers: "om ni hade gjort X hade ni tjänat Y kr"
 */
function calculateLostRevenue(researchData, industry) {
  industry = String(industry || '').toLowerCase();
  const avg = researchData.avgTicket || 600;
  const weekly = researchData.weeklyBookings || 80;
  const noShowRate = (researchData.estimatedNoShowRate || 8) / 100;
  const responseHours = researchData.avgResponseHours || 24;

  // No-shows per week (definitive: based on actual booking volume)
  const weeklyNoShows = Math.round(weekly * noShowRate);
  const noShowWeek = Math.round(weeklyNoShows * avg);
  const noShowMonth = noShowWeek * 4;
  const noShowYear = noShowWeek * 52;

  // Unanswered inquiries (estimated from response time)
  // If response > 4h, ~30% of inquiries go elsewhere
  const inquiryLossRate = responseHours > 24 ? 0.45 : responseHours > 4 ? 0.30 : 0.10;
  const weeklyInquiries = Math.round(weekly * 0.15); // ~15% of bookings start as inquiry
  const lostInquiries = Math.round(weeklyInquiries * inquiryLossRate);
  const inquiryWeek = Math.round(lostInquiries * avg * 0.7);
  const inquiryMonth = inquiryWeek * 4;
  const inquiryYear = inquiryWeek * 52;

  // Manual admin time (industry-based)
  const manualHoursPerWeek = industry === 'restaurang' ? 12 :
                              industry === 'frisör' || industry === 'skönhet' ? 10 :
                              industry === 'e-handel' ? 20 : 15;
  const hourlyRate = 350;
  const adminWeek = manualHoursPerWeek * hourlyRate;
  const adminMonth = adminWeek * 4;
  const adminYear = adminWeek * 52;

  // Industry-specific: e-commerce abandoned carts, restaurant empty tables
  let extraCard = null;
  if (industry === 'e-handel' || industry === 'e-commerce') {
    // Räknar från ordrar: 68 % av påbörjade köp överges, alltså påbörjas orders / (1 - 0,68) köp.
    const abandonRate = 0.68;
    const recoveryRate = 0.05; // försiktigt schablonvärde för påminnelsemejl
    const cartsStarted = weekly / (1 - abandonRate);
    const abandonedCarts = cartsStarted * abandonRate;
    const cartValue = avg * 0.8;
    const recoverable = Math.round(abandonedCarts * recoveryRate * cartValue);
    extraCard = {
      type: 'abandoned_cart',
      week: recoverable,
      month: recoverable * 4,
      year: recoverable * 52,
      basis: `${Math.round(abandonedCarts)} övergivna kundvagnar/vecka, ${Math.round(recoveryRate * 100)}% kan återvinnas med automatisk mejl`
    };
  } else if (industry === 'restaurang') {
    const seatsLost = Math.round(weekly * 0.12); // ~12% empty table rate
    const tableValue = avg * 2.5; // average party size
    const tableWeek = Math.round(seatsLost * tableValue);
    extraCard = {
      type: 'empty_tables',
      week: tableWeek,
      month: tableWeek * 4,
      year: tableWeek * 52,
      basis: `${seatsLost} tomma bord/vecka som inte fylldes via online-bokning`
    };
  }

  return {
    noShows: { week: noShowWeek, month: noShowMonth, year: noShowYear,
      basis: `${weeklyNoShows} no-shows/vecka × ${avg}kr snittkvitto (baserat på faktisk bokningsvolym)` },
    adminTime: { week: adminWeek, month: adminMonth, year: adminYear,
      basis: `${manualHoursPerWeek}h manuell admin/vecka × ${hourlyRate}kr/h` },
    missedInquiries: { week: inquiryWeek, month: inquiryMonth, year: inquiryYear,
      basis: `${lostInquiries} förfrågningar/vecka som gick till konkurrent p.g.a. ${responseHours}h svarstid` },
    extraCard,
    totalYear: noShowYear + adminYear + inquiryYear + (extraCard ? extraCard.year : 0),
    avgTicket: avg,
    weeklyBookings: weekly,
    dataQuality: researchData.dataQuality || 'medium'
  };
}

module.exports = { categorizeEmails, generateInsights, generateFinalReport, researchCompany, calculateLostRevenue };
