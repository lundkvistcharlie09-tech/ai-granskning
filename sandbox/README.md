# Övningsföretaget Salong Lumi

En påhittad frisörsalong med egen hemsida, så att du kan öva hela flödet exakt som med en riktig kund.
Hemsidan ligger på `/sandbox/` (inte indexerad av sökmotorer, men inte lösenordsskyddad).

## Så lägger du in en kund, steg för steg

1. **Skapa kunden.** Gå till `/admin` och klicka på + i listan. Fyll i:
   - Företagsnamn: `Salong Lumi`
   - Bransch: `Frisör`
   - E-post: `test@sandbox.test` (måste sluta på `@sandbox.test`, annars blockeras övningsdata)
   - Webbplats: `https://ai-granskning.vercel.app/sandbox/`
2. **Hämta spårningssnippeten.** På kundens sida i `/admin`, under "Installation på kundens hemsida", klicka på "Visa spårningssnippet". Den kopieras automatiskt.
3. **Installera den på hemsidan.** Klistra in snippeten i filen `sandbox/tracking-snippet.html` (ersätt kommentaren) och pusha till GitHub. Den sätts då in i `<head>` på alla sidor. Det motsvarar att klistra in den i en riktig kunds hemsida.
4. **Skapa trafik.** Öppna `/sandbox/` och klicka runt: tjänster, boka tid (skicka formuläret), omdömen, kontakt. Varje besök och klick registreras. Det kan ta en liten stund innan det syns.
5. **Lägg in data som i verkligheten.**
   - Bokningar: i en riktig kund importerar du en bokningslista via `POST /api/admin/booking-import/:id`.
   - Mejl: kundens inkorg skickas in via `POST /api/email/import`.
   - Research och omdömen: görs normalt automatiskt från offentliga källor när kunden fyller i `/welcome`.
   För övningskunden finns det en genväg: klicka "Fyll med övningsdata" under installationen, så läggs en veckas bokningar (med uteblivna besök), 24 mejl, research och sex omdömen in direkt.
6. **Titta på resultatet.** Öppna kundens dashboard från `/admin` och kolla `/oversikt` för din egen vy.

## Viktigt att veta

- Salong Lumi finns inte på Google, så den automatiska researchen hittar ingenting. Därför läggs research och omdömen in som övningsdata. Hos en riktig kund hämtas de från offentliga källor.
- Bokningsformuläret på övningssidan skickar inget till något riktigt bokningssystem, och kontaktformuläret skickar inget mejl.
- Allt som övningsdata skapar är påhittat. Använd aldrig övningsdata för att visa upp som riktiga resultat.
