// Roller och behörigheter i kundens team. Det här är enda stället att ändra när vi bestämmer
// vad mer en ansvarig eller medarbetare ska få göra: lägg till en behörighet och ge den till rätt roll.
const PERMS = {
  manageTeam: 'Bjuda in och ta bort medarbetare',
  manageGroups: 'Skapa och hantera chattgrupper',
  contactSupport: 'Chatta med oss och boka möten'
};
const ROLES = {
  owner: { label: 'Ägare', perms: Object.keys(PERMS) },
  admin: { label: 'Ansvarig', perms: ['manageTeam', 'manageGroups', 'contactSupport'] },
  member: { label: 'Medarbetare', perms: ['contactSupport'] }
};
const permsFor = role => (ROLES[role] || ROLES.member).perms;
const need = perm => (req, res, next) => (req.perms || []).includes(perm) ? next() : res.status(403).json({ error: 'Du har inte behörighet till det här.' });

module.exports = { PERMS, ROLES, permsFor, need };
