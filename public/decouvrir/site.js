// Page de présentation : bouton « Voir la vidéo », et boutons adaptés selon que la démonstration
// est disponible sur ce serveur (comptes de démonstration présents) ou non.

// « Voir la vidéo » : la page défile jusqu'à la vidéo, qui démarre aussitôt (le clic autorise
// la lecture avec le son). Le focus passe sur le lecteur, pour le piloter au clavier : le défilement
// est fait ici, car la navigation vers l'ancre #video retirerait ce focus.
const video = document.querySelector('#video video');
for (const a of document.querySelectorAll('[data-play-video]')) {
  a.addEventListener('click', (event) => {
    if (!video) return;
    event.preventDefault();
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    video.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
    video.focus({ preventScroll: true });
    video.play().catch(() => { /* lecture refusée (économiseur de données…) : le lecteur reste affiché */ });
  });
}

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
