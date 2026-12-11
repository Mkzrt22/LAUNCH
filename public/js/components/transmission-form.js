// Formulaire de transmission ciblée (DAR) — utilisable depuis n'importe quelle page.
import { h, icon } from '../core/dom.js';
import { state } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, select, segmented, withLoading, ok, residentSelect } from '../core/ui.js';
import { getResidents } from './residents-cache.js';

// Cibles fréquentes proposées selon la catégorie
const SUGGESTIONS = {
  soins: ['Refus de soin', 'Toilette difficile', 'Soins de confort'],
  alimentation: ['Refus alimentaire', 'Appétit diminué', 'Difficultés de déglutition', 'Bon appétit'],
  hydratation: ['Hydratation insuffisante', 'Soif importante'],
  elimination: ['Constipation', 'Diarrhée', 'Urines foncées', 'Incontinence nouvelle'],
  sommeil: ['Nuit agitée', 'Insomnie', 'Bonne nuit', 'Déambulation nocturne'],
  comportement: ['Anxiété', 'Agitation', 'Agressivité', 'Repli sur soi', 'Désorientation'],
  douleur: ['Douleur', 'Douleur à la mobilisation'],
  peau: ['Rougeur', 'Hématome', 'Plaie', 'Peau sèche'],
  mobilite: ['Marche difficile', 'Perte d\'équilibre', 'Chute évitée'],
  chute: ['Chute', 'Retrouvé(e) au sol'],
  respiratoire: ['Toux', 'Encombrement', 'Essoufflement'],
  famille: ['Visite de la famille', 'Appel de la famille', 'Demande de la famille'],
  medical: ['Visite du médecin', 'Retour d\'hospitalisation', 'Rendez-vous extérieur'],
  animation: ['Participation à l\'animation', 'Sortie'],
  organisation: ['Matériel', 'Information équipe'],
  autre: [],
};

/**
 * Ouvre le formulaire. options : { resident_id, category, target, data, priority, onSaved(transmission), transmission (édition) }
 */
export async function openTransmissionForm(options = {}) {
  const editing = options.transmission || null;
  const residents = await getResidents();
  const values = {
    resident_id: editing ? editing.resident_id : options.resident_id ?? '',
    category: editing?.category || options.category || 'soins',
    target: editing?.target || options.target || '',
    data: editing?.data || options.data || '',
    action: editing?.action || '',
    result: editing?.result || '',
    priority: editing?.priority || options.priority || 'normale',
  };

  const resSel = residentSelect(residents, values.resident_id, { placeholder: '— Transmission générale (sans résident) —', disabled: !!editing });
  const catSel = select(state.meta.transmission_categories, values.category);
  const target = h('input.input', { value: values.target, maxLength: 160, placeholder: 'Ex. : Refus alimentaire, Nuit agitée…', required: true });
  const suggestions = h('div.cible-suggestions');
  const renderSuggestions = () => {
    suggestions.replaceChildren(...(SUGGESTIONS[catSel.value] || []).map((s) => h('button.chip', { type: 'button', onClick: () => { target.value = s; target.focus(); } }, s)));
  };
  catSel.addEventListener('change', renderSuggestions);
  renderSuggestions();
  const data = h('textarea.textarea', { value: values.data, placeholder: 'Ce que j\'ai observé (faits, paroles du résident, mesures)…', rows: 3 });
  const action = h('textarea.textarea', { value: values.action, placeholder: 'Ce que j\'ai fait (soins, information de l\'IDE…)', rows: 3 });
  const result = h('textarea.textarea', { value: values.result, placeholder: 'Le résultat, l\'évolution, ce qui reste à surveiller…', rows: 2 });
  let priority = values.priority;
  const prio = segmented(state.meta.priorities, priority, (v) => { priority = v; });
  const error = h('div.callout.callout-danger', { hidden: true });

  const btn = h('button.btn.btn-primary', { type: 'button' }, icon('send'), editing ? 'Enregistrer' : 'Transmettre');
  const m = modal({
    title: editing ? 'Modifier la transmission' : 'Nouvelle transmission ciblée',
    size: 'lg',
    body: h('div.stack', null,
      error,
      h('div.form-grid', null,
        field('Résident', resSel, { cls: 'span-2' }),
        field('Catégorie', catSel),
        field('Priorité', prio, { hint: 'Une transmission urgente déclenche une alerte pour l\'équipe.' }),
        h('div.field.span-2', null, h('label', null, 'Cible', h('span.req', null, ' *')), target, suggestions),
        field('D — Données', data, { cls: 'span-2' }),
        field('A — Actions', action, { cls: 'span-2' }),
        field('R — Résultats', result, { cls: 'span-2' })),
      h('div.callout.callout-info.small', null, icon('info'), h('div', null, 'Écrivez des faits observables, sans jugement. Mentionnez si l\'infirmier(e) a été prévenu(e).'))),
    footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
  });

  btn.addEventListener('click', () => withLoading(btn, async () => {
    error.hidden = true;
    const body = {
      category: catSel.value, target: target.value.trim(), data: data.value.trim() || null,
      action: action.value.trim() || null, result: result.value.trim() || null, priority,
    };
    if (!body.target) { target.classList.add('invalid'); target.focus(); throw new Error('Indiquez la cible de la transmission.'); }
    if (!body.data && !body.action && !body.result) throw new Error('Renseignez au moins les Données, les Actions ou les Résultats.');
    let saved;
    if (editing) {
      saved = await api.patch(`/transmissions/${editing.id}`, body);
    } else {
      body.resident_id = resSel.value ? Number(resSel.value) : null;
      saved = await api.post('/transmissions', body, { queue: 'Transmission' });
    }
    if (!saved?.queued) ok(editing ? 'Transmission modifiée.' : 'Transmission enregistrée.');
    m.close();
    options.onSaved?.(saved);
  }));
  setTimeout(() => (values.resident_id || editing ? target : resSel).focus(), 50);
  return m;
}
