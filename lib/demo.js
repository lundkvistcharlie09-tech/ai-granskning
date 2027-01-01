// Demo-kund för att visa produkten utan en riktig kund. Allt här är påhittat och märkt som exempeldata.
// Inget sparas i databasen, så demon påverkar aldrig riktig statistik.
function buildDemo() {
  const now = new Date();
  const start = new Date(now.getTime() - 4 * 86400000); // dag 5 av 7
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
          { day: 'Dag 5-7', focus: 'Sammanställning och rekommendationer', why: 'Vi räknar ihop vad som kostar mest.', ai_will_check: ['Sammanställning av uppmätta värden', 'Prioriterad lista'] }
        ],
        online_checks: ['Google-omdömen och betyg', 'Hemsidans kontaktinformation', 'Konkurrenters starka sidor'],
        week_goal: 'Visa vilka tre saker som kostar mest tid och pengar, och vad som kan automatiseras först.',
        ai_recommendation: 'Automatiska första svar och färdiga svar på vanliga frågor'
      },
      welcomeWebsite: 'https://exempel.se', companyResearch: { found: true }
    },
    watch: [
      { key: 'bookings', label: 'Bokningar', total: 436, last24h: 14, lastAt: new Date(Date.now() - 12 * 60000).toISOString() },
      { key: 'emails', label: 'Mejl', total: 107, last24h: 6, lastAt: new Date(Date.now() - 95 * 60000).toISOString() },
      { key: 'site', label: 'Webbplats', total: 9840, last24h: 412, lastAt: new Date(Date.now() - 2 * 60000).toISOString() }
    ],
    // Löpande bevakning (demo): granskningsveckan jämförd med senaste 7 dagarna
    baseline: {
      bookings: { total: 380, noShows: 31, noShowRate: 8.2, perDay: [] },
      emails: { total: 98, unanswered: 31, avgResponseHours: 9.1, categories: [] },
      site: { visitors: 2740, pageviews: 8400, conversions: 49, conversionRate: 1.8 }
    },
    allTime: { events: 21480 },
    facts: {
      bookings: { total: 436, noShows: 26, noShowRate: 6, perDay },
      emails: { total: 107, unanswered: 23, avgResponseHours: 6.4, categories: [{ name: 'fråga', count: 61 }, { name: 'retur', count: 34 }, { name: 'klagomål', count: 12 }] },
      site: { visitors: 3120, pageviews: 9840, conversions: 66, conversionRate: 2.1 }
    },
    funnel: [], dropoffStep: null, reportReady: false
  };
}

module.exports = { buildDemo };
