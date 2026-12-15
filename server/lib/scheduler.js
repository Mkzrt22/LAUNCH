// Tâches à la minute : rappels de l'agenda (départs, résidents à jeun), surveillance des contentions
// et rappel de fin de poste.
// Les contrôles plus lourds (alertes de suivi) restent dans runPeriodicChecks (toutes les 30 min).
import { agendaReminders } from './agenda.js';
import { restraintReminders } from './restraints.js';
import { endOfShiftReminders } from './endshift.js';

const jobs = [
  ['agenda', agendaReminders],
  ['contentions', restraintReminders],
  ['fin de poste', endOfShiftReminders],
];

/** Exécute toutes les tâches ; une tâche en échec n'empêche pas les suivantes. */
export function tick(now = new Date()) {
  const out = {};
  for (const [name, fn] of jobs) {
    try {
      out[name] = fn(now);
    } catch (err) {
      console.error(`[planificateur] ${name} :`, err);
      out[name] = null;
    }
  }
  return out;
}

/** Ajoute une tâche (utilisé par les autres modules). */
export function addJob(name, fn) {
  if (!jobs.some(([n]) => n === name)) jobs.push([name, fn]);
}

let timer = null;

export function startScheduler() {
  stopScheduler();
  // Aligné sur le début de chaque minute
  const first = setTimeout(() => {
    tick();
    timer = setInterval(() => tick(), 60 * 1000);
  }, 60000 - (Date.now() % 60000) + 500);
  timer = first;
}

export function stopScheduler() {
  if (timer) { clearTimeout(timer); clearInterval(timer); timer = null; }
}
