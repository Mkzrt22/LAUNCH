// Déclaration d'un événement indésirable (chute, fausse route, agressivité…).
import { h, icon } from '../core/dom.js';
import { state } from '../core/store.js';
import { api } from '../core/api.js';
import { modal, field, select, segmented, checkbox, withLoading, ok, residentSelect } from '../core/ui.js';
import { localDateTimeInput, inputToIso } from '../core/format.js';
import { getResidents } from './residents-cache.js';

const LOCATIONS = ['Chambre', 'Salle de bain', 'Couloir', 'Salle à manger', 'Salon / espace commun', 'Jardin / extérieur', 'Ascenseur / escalier', 'Autre'];

export async function openIncidentForm(options = {}) {
  const residents = await getResidents();
  const resSel = residentSelect(residents, options.resident_id || '', { placeholder: '— Aucun résident concerné —' });
  const typeSel = select(state.meta.incident_types, options.type || 'chute');
  const when = h('input.input', { type: 'datetime-local', value: localDateTimeInput() });
  const location = h('input.input', { list: 'incident-locations', placeholder: 'Ex. : Chambre, couloir…', maxLength: 160 });
  const datalist = h('datalist#incident-locations', null, LOCATIONS.map((l) => h('option', { value: l })));
  const description = h('textarea.textarea', { placeholder: 'Que s\'est-il passé ? Décrivez les faits constatés.', rows: 3 });
  const circumstances = h('textarea.textarea', { placeholder: 'Circonstances (activité en cours, chaussage, éclairage, sol…)', rows: 2 });
  const injuries = h('textarea.textarea', { placeholder: 'Blessures ou douleurs constatées', rows: 2 });
  const actions = h('textarea.textarea', { placeholder: 'Mesures immédiates prises (installation, IDE appelé(e)…)', rows: 2 });
  const witness = h('input.input', { placeholder: 'Nom du ou des témoins', maxLength: 200 });
  let severity = 'mineure';
  const sevSel = segmented(state.meta.incident_severity, severity, (v) => { severity = v; });
  const nurse = checkbox('Infirmier(e) prévenu(e)', true);
  const doctor = checkbox('Médecin prévenu', false);
  const family = checkbox('Famille / personne de confiance prévenue', false);

  const fallTip = h('div.callout.callout-warning.small', null, icon('alert'), h('div', null,
    h('strong', null, 'Chute : '), 'ne relevez pas le résident s\'il a mal, s\'il ne peut pas bouger un membre ou s\'il a perdu connaissance. Appelez l\'infirmier(e) ; en cas d\'urgence vitale, appelez le 15.'));
  typeSel.addEventListener('change', () => { fallTip.hidden = typeSel.value !== 'chute'; });

  const btn = h('button.btn.btn-danger', { type: 'button' }, icon('flag'), 'Déclarer');
  const m = modal({
    title: 'Déclarer un événement indésirable',
    size: 'lg',
    body: h('div.stack', null,
      fallTip,
      h('div.form-grid', null,
        field('Type d\'événement', typeSel),
        field('Date et heure', when),
        field('Résident concerné', resSel),
        h('div', null, field('Lieu', location), datalist),
        field('Description', description, { cls: 'span-2', required: true }),
        field('Circonstances', circumstances, { cls: 'span-2' }),
        field('Blessures / conséquences', injuries),
        field('Mesures immédiates', actions),
        field('Témoin(s)', witness),
        field('Gravité', sevSel),
        h('div.field.span-2', null, h('label', null, 'Personnes prévenues'), h('div.checks', null, nurse, doctor, family))),
      h('p.tiny.muted', null, 'La déclaration est un outil d\'amélioration de la qualité, non de sanction. Elle sera analysée par l\'encadrement.')),
    footer: [h('button.btn', { type: 'button', onClick: () => m.close() }, 'Annuler'), btn],
  });
  btn.addEventListener('click', () => withLoading(btn, async () => {
    if (!description.value.trim()) { description.classList.add('invalid'); description.focus(); throw new Error('Décrivez l\'événement.'); }
    const body = {
      resident_id: resSel.value ? Number(resSel.value) : null,
      type: typeSel.value,
      occurred_at: inputToIso(when.value) || new Date().toISOString(),
      location: location.value.trim() || null,
      description: description.value.trim(),
      circumstances: circumstances.value.trim() || null,
      injuries: injuries.value.trim() || null,
      actions_taken: actions.value.trim() || null,
      witness: witness.value.trim() || null,
      severity,
      nurse_informed: nurse.input.checked,
      doctor_informed: doctor.input.checked,
      family_informed: family.input.checked,
    };
    const res = await api.post('/incidents', body, { queue: 'Déclaration d\'événement' });
    if (!res.queued) ok('Événement déclaré. L\'encadrement en est informé.');
    m.close();
    options.onSaved?.(res);
  }));
  return m;
}
