// Demo-kund för att visa produkten utan en riktig kund. Allt här är påhittat och märkt som exempeldata.
// Inget sparas i databasen, så demon påverkar aldrig riktig statistik.
const { calculateLostRevenue } = require('./openai');

const research = {
  found: true,
  googleRating: 4.2,
  reviewCount: 1284,
  respondsToReviews: false,
  avgTicket: 890,
  avgTicketBasis: 'Genomsnittligt ordervärde utifrån priser på hemsidans mest sålda produkter (exempeldata)',
  weeklyBookings: 420,
  weeklyBookingsBasis: 'Uppskattat från antal omdömen och branschens vanliga köpfrekvens (exempeldata)',
  estimatedNoShowRate: 6,
  noShowBasis: 'Branschsnitt för e-handel med returer och uteblivna hämtningar (exempeldata)',
  avgResponseHours: 31,
  responseHoursBasis: 'Utifrån hur snabbt kundtjänst svarar i offentliga omdömen (exempeldata)',
  dataQuality: 'medel',
  dataQualityNote: 'Demoföretag. Alla uppgifter är exempeldata.',
  ratingDistribution: { 5: 702, 4: 281, 3: 118, 2: 74, 1: 109 },
  reviewThemes: [
    { label: 'Snabb leverans', mentions: 214, tone: 'pos' },
    { label: 'Bra kvalitet', mentions: 176, tone: 'pos' },
    { label: 'Långsamt svar från kundtjänst', mentions: 131, tone: 'neg' },
    { label: 'Krångliga returer', mentions: 96, tone: 'neg' },
    { label: 'Fint sortiment', mentions: 88, tone: 'pos' }
  ],
  reviews: [
    { author: 'Maria L.', rating: 5, date: '2026-12-02', text: 'Beställde i måndags och soffbordet stod hemma på onsdagen. Snyggare än på bilderna.', replied: false },
    { author: 'Johan K.', rating: 2, date: '2026-11-28', text: 'Fin produkt men jag mejlade om en skadad kartong och fick svar först efter fyra dagar.', replied: false },
    { author: 'Elin S.', rating: 4, date: '2026-11-21', text: 'Bra kvalitet och schysst pris. Hade önskat tydligare information om leveranstiden.', replied: true },
    { author: 'Anders P.', rating: 1, date: '2026-11-15', text: 'Ville returnera en lampa men hittade ingen tydlig instruktion. Gav upp efter tre mejl.', replied: false },
    { author: 'Sara M.', rating: 5, date: '2026-11-09', text: 'Tredje gången jag handlar här. Alltid smidigt och fint paketerat.', replied: false }
  ]
};

function buildDemo() {
  const now = new Date();
  const start = new Date(now.getTime() - 4 * 86400000); // dag 5 av 7
  const lost = calculateLostRevenue(research, 'E-handel');
  const days = ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'];
  const counts = [52, 58, 61, 55, 70, 74, 66];
  const perDay = counts.map((count, i) => {
    const d = new Date(now.getTime() - (6 - i) * 86400000);
    return { date: d.toISOString().slice(0, 10), day: days[d.getDay()], count, isFuture: false };
  });
  return {
    demo: true,
    audit: {
      id: 'demo', companyName: 'Nordlund Hem & Design', industry: 'E-handel', dayNumber: 5, daysLeft: 3,
      startDate: start.toISOString(), endDate: new Date(start.getTime() + 7 * 86400000).toISOString(),
      aiModules: [], aiSummary: '', setupComplete: true, welcomeComplete: true,
      welcomeGoals: 'Fler återkommande kunder och mindre tid på kundmejl.', welcomeChallenges: 'Många frågor om leverans och retur som tar tid varje dag.', welcomeExpectations: 'Tydliga förslag på vad vi kan automatisera först.',
      aiWelcomeAnalysis: {
        real_problem: 'Mycket av kundtiden går till frågor som kunde besvarats automatiskt, och förfrågningar får svar för sent.',
        customer_thinks: 'Att det saknas fler besökare på hemsidan.',
        likely_root_causes: ['Samma frågor om leverans och retur besvaras för hand.', 'Ingen första automatisk bekräftelse på mejl.', 'Svarstiden varierar mellan dagar.'],
        audit_plan: [
          { day: 'Dag 1-2', focus: 'Kartläggning av kundmejl och bokningar', why: 'Vi behöver se vad som tar mest tid.', ai_will_check: ['Vanligaste frågorna', 'Svarstid per dag'] },
          { day: 'Dag 3-4', focus: 'Hemsidans flöde från besök till köp', why: 'Här tappas ofta kunder.', ai_will_check: ['Var besökare lämnar', 'Kontaktvägar'] },
          { day: 'Dag 5-7', focus: 'Sammanställning och rekommendationer', why: 'Vi räknar ihop vad som kostar mest.', ai_will_check: ['Uppmätt mot uppskattat', 'Prioriterad lista'] }
        ],
        online_checks: ['Google-omdömen och betyg', 'Hemsidans kontaktinformation', 'Konkurrenters starka sidor'],
        week_goal: 'Visa vilka tre saker som kostar mest tid och pengar, och vad som kan automatiseras först.',
        ai_recommendation: 'Automatiska första svar och färdiga svar på vanliga frågor'
      },
      welcomeWebsite: 'https://exempel.se', companyResearch: research, lostRevenueData: lost
    },
    kpis: { visitors: 3120, conversionRate: 2.1, noShowRate: 6, unansweredEmails: 23 },
    funnel: [], dropoffStep: null, bookingsPerDay: perDay,
    emailCategories: [{ name: 'fråga', count: 61 }, { name: 'retur', count: 34 }, { name: 'klagomål', count: 12 }],
    manualTime: { total: 20 }, healthScore: 62, insights: [], reportReady: false
  };
}

module.exports = { buildDemo };
