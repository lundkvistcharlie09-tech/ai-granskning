// Övningsföretaget "Salong Lumi": exempeldata som läggs in på en testkund,
// så att du kan öva hela flödet precis som med en riktig kund.
const reviews = require('../sandbox/data/reviews.json').map(([author, rating, date, text]) => (
  { author, rating, date, text, replied: rating >= 4 && author !== 'Sara M.' }
));

const research = {
  found: true,
  googleRating: 4.4,
  reviewCount: 212,
  respondsToReviews: false,
  avgTicket: 850,
  avgTicketBasis: 'Genomsnitt av prislistan på salongens hemsida (övningsdata)',
  weeklyBookings: 85,
  weeklyBookingsBasis: 'Uppskattat utifrån antal stolar och öppettider (övningsdata)',
  estimatedNoShowRate: 9,
  noShowBasis: 'Branschsnitt för frisörer i större städer (övningsdata)',
  avgResponseHours: 20,
  responseHoursBasis: 'Utifrån omdömen som nämner långsamma svar (övningsdata)',
  dataQuality: 'medel',
  dataQualityNote: 'Övningsföretag. Uppgifterna är påhittade.',
  ratingDistribution: { 5: 118, 4: 49, 3: 19, 2: 11, 1: 15 },
  reviewThemes: [
    { label: 'Duktiga frisörer', mentions: 96, tone: 'pos' },
    { label: 'Mysig miljö', mentions: 61, tone: 'pos' },
    { label: 'Svårt att få tag på dem', mentions: 38, tone: 'neg' },
    { label: 'Långsamma svar på mejl', mentions: 27, tone: 'neg' },
    { label: 'Väntetid förbi bokad tid', mentions: 19, tone: 'neg' }
  ],
  reviews
};

const pick = (arr, i) => arr[i % arr.length];

function buildBookings(now = new Date()) {
  const services = ['Damklippning', 'Herrklippning', 'Färgning', 'Slingor', 'Behandling'];
  const mins = [60, 30, 120, 150, 45];
  const rows = [];
  let n = 0;
  for (let back = 6; back >= 0; back--) {
    const d = new Date(now.getTime() - back * 86400000);
    const day = d.toISOString().slice(0, 10);
    const count = 10 + ((back * 7) % 6);
    for (let i = 0; i < count; i++, n++) {
      const s = (n * 3) % services.length;
      const status = n % 11 === 0 ? 'no_show' : n % 17 === 0 ? 'cancelled' : 'completed';
      rows.push({ booking_date: day, booking_time: `${String(9 + (i % 8)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, status, service: services[s], duration_minutes: mins[s] });
    }
  }
  return rows;
}

function buildEmails(now = new Date()) {
  const tpl = [
    ['bokning', 'Kan jag boka om min tid på fredag?', true, 95],
    ['fråga', 'Vad kostar slingor på långt hår?', true, 420],
    ['klagomål', 'Besviken över väntetiden i lördags', false, null],
    ['bokning', 'Finns det tider i veckan som kommer?', true, 1500],
    ['fråga', 'Använder ni veganska produkter?', false, null],
    ['påminnelse', 'Påminnelse: bokning imorgon 10:00', true, 5],
    ['bokning', 'Vill boka färgning före jul', false, null],
    ['fråga', 'Har ni presentkort?', true, 760],
    ['övrigt', 'Erbjudande om annonsering', false, null],
    ['klagomål', 'Ingen svarade i telefon igår', true, 1900]
  ];
  return Array.from({ length: 24 }, (_, i) => {
    const [category, subject, responded, mins] = pick(tpl, i);
    return {
      email_id: `sandbox-${i}-${now.getTime()}`, subject, snippet: subject + ' …', from_address: `kund${i}@sandbox.test`,
      thread_id: `sandbox-t-${i}`, category,
      sentiment: category === 'klagomål' ? 'negative' : category === 'påminnelse' ? 'neutral' : 'positive',
      estimated_time_minutes: category === 'klagomål' ? 15 : 8,
      requires_response: category !== 'påminnelse', responded, response_time_minutes: mins,
      email_date: new Date(now.getTime() - (i % 7) * 86400000 - i * 3600000).toISOString()
    };
  });
}

module.exports = { research, buildBookings, buildEmails };
