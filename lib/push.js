// Mobilnotis via ntfy.sh (gratis). Sätt NTFY_TOPIC i Vercel till ett långt, hemligt ämne
// och prenumerera på det i ntfy-appen. Fel här får aldrig stoppa själva förfrågan.
async function pushToOwner({ title, message, click, priority = 5, tags = ['rotating_light'] }) {
  const topic = process.env.NTFY_TOPIC;
  if (!topic) return false;
  try {
    const r = await fetch(process.env.NTFY_SERVER || 'https://ntfy.sh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, title, message, priority, tags, click }),
      signal: AbortSignal.timeout(5000)
    });
    return r.ok;
  } catch (e) {
    console.error('push failed:', e.message);
    return false;
  }
}
module.exports = { pushToOwner };
