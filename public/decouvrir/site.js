// Page de présentation : adapte les boutons selon que la démonstration est disponible
// sur ce serveur (comptes de démonstration présents) ou non.
const ctas = document.querySelectorAll('[data-demo-cta]');
const notes = document.querySelectorAll('[data-demo-note]');

try {
  const res = await fetch('/api/settings/public', { headers: { 'X-Requested-With': 'AideSoin' } });
  const info = res.ok ? await res.json() : null;
  if (info && !info.demo) {
    for (const a of ctas) a.textContent = 'Se connecter';
    for (const n of notes) n.hidden = true;
  }
} catch {
  // Hors ligne : les libellés par défaut restent affichés
}
