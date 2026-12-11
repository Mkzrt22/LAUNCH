// Échelles d'évaluation gériatriques.
// Le score est TOUJOURS calculé côté serveur à partir des réponses (intégrité des données).
//
// ⚠️ Propriété intellectuelle : certaines échelles sont protégées (ex. Braden © Braden & Bergstrom,
// MNA® © Nestlé). Leur utilisation clinique est courante, mais une diffusion commerciale dans un
// logiciel peut nécessiter une autorisation des ayants droit. À vérifier avant commercialisation.

export const SCALES = {
  norton: {
    id: 'norton',
    title: 'Échelle de Norton',
    purpose: "Évaluation du risque d'escarre",
    description: "5 critères notés de 1 à 4. Plus le score est bas, plus le risque d'escarre est élevé.",
    items: [
      { key: 'etat_general', label: 'État physique général', options: [[4, 'Bon'], [3, 'Moyen'], [2, 'Mauvais'], [1, 'Très mauvais']] },
      { key: 'etat_mental', label: 'État mental', options: [[4, 'Alerte'], [3, 'Apathique'], [2, 'Confus'], [1, 'Inconscient / stuporeux']] },
      { key: 'activite', label: 'Activité', options: [[4, 'Ambulant'], [3, 'Marche avec aide'], [2, 'Assis au fauteuil'], [1, 'Alité']] },
      { key: 'mobilite', label: 'Mobilité', options: [[4, 'Totale'], [3, 'Diminuée'], [2, 'Très limitée'], [1, 'Immobile']] },
      { key: 'incontinence', label: 'Incontinence', options: [[4, 'Aucune'], [3, 'Occasionnelle'], [2, 'Urinaire'], [1, 'Urinaire et fécale']] },
    ],
    interpret(score) {
      if (score <= 12) return { level: 'eleve', text: "Risque élevé d'escarre (≤ 12)" };
      if (score <= 14) return { level: 'modere', text: "Risque modéré d'escarre (13–14)" };
      return { level: 'faible', text: "Risque faible d'escarre (> 14)" };
    },
    range: [5, 20],
    advice: {
      eleve: 'Support anti-escarres, changements de position programmés, surveillance cutanée quotidienne des points d\'appui, hydratation et nutrition. Informer l\'infirmier(e).',
      modere: 'Surveillance cutanée quotidienne, encourager la mobilisation, veiller à l\'hydratation et à l\'hygiène (protection de la peau).',
      faible: 'Prévention habituelle, réévaluer en cas de changement de l\'état de santé.',
    },
  },

  braden: {
    id: 'braden',
    title: 'Échelle de Braden',
    purpose: "Évaluation du risque d'escarre",
    description: '6 critères. Score de 6 à 23 : plus il est bas, plus le risque est élevé.',
    items: [
      { key: 'perception', label: 'Perception sensorielle', options: [[1, 'Complètement limitée'], [2, 'Très limitée'], [3, 'Légèrement limitée'], [4, 'Aucune atteinte']] },
      { key: 'humidite', label: 'Humidité de la peau', options: [[1, 'Constamment humide'], [2, 'Très humide'], [3, 'Occasionnellement humide'], [4, 'Rarement humide']] },
      { key: 'activite', label: 'Activité', options: [[1, 'Alité(e)'], [2, 'Confiné(e) au fauteuil'], [3, 'Marche occasionnellement'], [4, 'Marche fréquemment']] },
      { key: 'mobilite', label: 'Mobilité', options: [[1, 'Complètement immobile'], [2, 'Très limitée'], [3, 'Légèrement limitée'], [4, 'Aucune limitation']] },
      { key: 'nutrition', label: 'Nutrition', options: [[1, 'Très pauvre'], [2, 'Probablement inadéquate'], [3, 'Adéquate'], [4, 'Excellente']] },
      { key: 'friction', label: 'Friction et cisaillement', options: [[1, 'Problème'], [2, 'Problème potentiel'], [3, 'Pas de problème apparent']] },
    ],
    interpret(score) {
      if (score <= 9) return { level: 'tres_eleve', text: 'Risque très élevé (≤ 9)' };
      if (score <= 12) return { level: 'eleve', text: 'Risque élevé (10–12)' };
      if (score <= 14) return { level: 'modere', text: 'Risque modéré (13–14)' };
      if (score <= 18) return { level: 'faible', text: 'Risque faible (15–18)' };
      return { level: 'aucun', text: 'Pas de risque particulier (≥ 19)' };
    },
    range: [6, 23],
    advice: {
      tres_eleve: 'Matelas à air, changements de position au moins toutes les 2 à 3 h selon prescription, protection des talons, surveillance pluriquotidienne. Informer l\'infirmier(e).',
      eleve: 'Support adapté, changements de position programmés, surveillance cutanée à chaque soin, hydratation/nutrition.',
      modere: 'Surveillance cutanée quotidienne, mobilisation encouragée, effleurage interdit sur rougeur, peau propre et sèche.',
      faible: 'Prévention habituelle, réévaluer si l\'état change.',
      aucun: 'Réévaluer en cas de changement de l\'état de santé.',
    },
  },

  algoplus: {
    id: 'algoplus',
    title: 'Échelle Algoplus',
    purpose: 'Repérage de la douleur aiguë chez la personne âgée ayant des troubles de la communication',
    description: "5 domaines d'observation, cotés oui/non (1 point par « oui »). Observer le résident environ 1 minute, au repos et à la mobilisation.",
    items: [
      { key: 'visage', label: 'Visage', hint: 'Froncement des sourcils, grimaces, crispation, mâchoires serrées, visage figé', options: [[1, 'Oui'], [0, 'Non']] },
      { key: 'regard', label: 'Regard', hint: 'Regard inattentif, fixe, lointain ou suppliant, pleurs, yeux fermés', options: [[1, 'Oui'], [0, 'Non']] },
      { key: 'plaintes', label: 'Plaintes', hint: '« Aïe », « Ouille », « J\'ai mal », gémissements, cris', options: [[1, 'Oui'], [0, 'Non']] },
      { key: 'corps', label: 'Corps', hint: "Retrait ou protection d'une zone, refus de mobilisation, attitudes figées", options: [[1, 'Oui'], [0, 'Non']] },
      { key: 'comportements', label: 'Comportements', hint: 'Agitation ou agressivité, agrippement', options: [[1, 'Oui'], [0, 'Non']] },
    ],
    interpret(score) {
      if (score >= 2) return { level: 'douleur', text: 'Douleur probable (score ≥ 2)' };
      return { level: 'absence', text: 'Douleur peu probable (score < 2)' };
    },
    range: [0, 5],
    advice: {
      douleur: 'Prévenir l\'infirmier(e) pour la prise en charge de la douleur, puis réévaluer après traitement.',
      absence: 'Poursuivre l\'observation, réévaluer en cas de changement de comportement.',
    },
  },

  mnasf: {
    id: 'mnasf',
    title: 'MNA® — forme courte (MNA-SF)',
    purpose: 'Dépistage de la dénutrition',
    description: '6 questions. Score sur 14 : plus il est bas, plus le risque de dénutrition est important.',
    items: [
      { key: 'appetit', label: "A. Baisse des apports alimentaires ces 3 derniers mois (perte d'appétit, problèmes digestifs, difficultés de mastication ou de déglutition)", options: [[0, 'Baisse sévère'], [1, 'Baisse modérée'], [2, 'Pas de baisse']] },
      { key: 'poids', label: 'B. Perte récente de poids (< 3 mois)', options: [[0, 'Perte > 3 kg'], [1, 'Ne sait pas'], [2, 'Perte entre 1 et 3 kg'], [3, 'Pas de perte']] },
      { key: 'motricite', label: 'C. Motricité', options: [[0, 'Du lit au fauteuil'], [1, 'Autonome à l\'intérieur'], [2, 'Sort du domicile / de l\'établissement']] },
      { key: 'stress', label: 'D. Maladie aiguë ou stress psychologique ces 3 derniers mois', options: [[0, 'Oui'], [2, 'Non']] },
      { key: 'neuro', label: 'E. Problèmes neuropsychologiques', options: [[0, 'Démence ou dépression sévère'], [1, 'Démence légère'], [2, 'Pas de problème psychologique']] },
      { key: 'imc', label: 'F. Indice de masse corporelle (IMC = poids / taille²)', options: [[0, 'IMC < 19'], [1, '19 ≤ IMC < 21'], [2, '21 ≤ IMC < 23'], [3, 'IMC ≥ 23']] },
    ],
    interpret(score) {
      if (score >= 12) return { level: 'normal', text: 'État nutritionnel normal (12–14)' };
      if (score >= 8) return { level: 'risque', text: 'Risque de dénutrition (8–11)' };
      return { level: 'denutrition', text: 'Dénutrition probable (0–7)' };
    },
    range: [0, 14],
    advice: {
      normal: 'Réévaluer régulièrement (pesée mensuelle).',
      risque: 'Surveiller les apports (fiche alimentaire), pesée rapprochée, enrichissement à discuter avec l\'infirmier(e) et la diététicienne.',
      denutrition: 'Informer l\'infirmier(e) et le médecin : évaluation complète et plan nutritionnel.',
    },
  },
};

/** Définitions publiques (sans les fonctions) pour l'interface */
export function scaleDefinitions() {
  return Object.values(SCALES).map(({ interpret, ...rest }) => rest);
}

/**
 * Calcule le score à partir des réponses { item_key: valeur }.
 * @throws Error si une réponse est manquante ou invalide
 */
export function computeScore(scaleId, answers) {
  const scale = SCALES[scaleId];
  if (!scale) throw new Error('Échelle inconnue');
  let score = 0;
  for (const item of scale.items) {
    const v = Number(answers?.[item.key]);
    if (!item.options.some(([val]) => val === v)) {
      throw new Error(`Réponse manquante ou invalide pour « ${item.label} »`);
    }
    score += v;
  }
  const { level, text } = scale.interpret(score);
  return { score, level, interpretation: text, advice: scale.advice?.[level] || null };
}
