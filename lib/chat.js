// Ansvariga som kunderna kan chatta med, och reglerna för bokningsbara mötestider.
const PEOPLE = {
  charlie: { id: 'charlie', name: 'Charlie', role: 'VD', bookable: true },
  felix: { id: 'felix', name: 'Felix', role: 'Försäljningsansvarig', bookable: false }
};

const TZ = 'Europe/Stockholm';
const OPEN_HOUR = 9, CLOSE_HOUR = 16, SLOT_MIN = 30;   // 09:00–16:00, 30 minuters möten
const DAYS_AHEAD = 14, MIN_LEAD_MS = 2 * 3600 * 1000;   // två veckor framåt, minst två timmars framförhållning

function tzOffsetMs(utcMs) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(utcMs)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
}
// klockslag i svensk tid -> UTC-millisekunder (hanterar sommar/vintertid)
function zonedToUtc(y, m, d, h, mi) {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess - tzOffsetMs(guess);
  const off2 = tzOffsetMs(t);
  if (guess - off2 !== t) t = guess - off2;
  return t;
}
function todayParts(nowMs) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(nowMs)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day };
}

// alla möjliga starttider (ISO-strängar) de närmaste två veckorna, vardagar
function generateSlots(nowMs = Date.now()) {
  const { y, m, d } = todayParts(nowMs);
  const out = [];
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    const dow = day.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    for (let mins = OPEN_HOUR * 60; mins + SLOT_MIN <= CLOSE_HOUR * 60; mins += SLOT_MIN) {
      const t = zonedToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Math.floor(mins / 60), mins % 60);
      if (t >= nowMs + MIN_LEAD_MS) out.push(new Date(t).toISOString());
    }
  }
  return out;
}

function formatWhen(iso) {
  const s = new Date(iso).toLocaleString('sv-SE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

module.exports = { PEOPLE, TZ, SLOT_MIN, generateSlots, formatWhen };
