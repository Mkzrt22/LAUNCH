// Passage d'un quiz : une question à la fois, puis correction détaillée.
import { h, icon, mount } from '../core/dom.js';
import { api } from '../core/api.js';
import { ring } from '../core/charts.js';
import { plural } from '../core/format.js';
import { badge, withLoading, confirm, progress } from '../core/ui.js';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default async function quizPage(ctx) {
  const quizId = ctx.params.id;
  const [quiz, list] = await Promise.all([
    api.get(`/quizzes/${encodeURIComponent(quizId)}`),
    api.get('/quizzes').catch(() => []),
  ]);
  const info = list.find((q) => q.id === quizId) || {};
  const n = quiz.questions.length;
  let answers = Array(n).fill(-1);
  let index = 0;
  let result = null;
  const root = h('div.page.page-narrow.quiz-page');

  const header = () => h('div.page-header', null, h('div', null,
    h('a.back-link', { href: '#/formation' }, icon('arrow-left', 'icon-sm'), 'Formation'),
    h('h1.page-title', null, quiz.title),
    quiz.description ? h('div.page-subtitle', null, quiz.description) : null));

  // ── Question en cours ──────────────────────────────────────────────
  function renderQuestion() {
    const q = quiz.questions[index];
    const answered = answers.filter((a) => a >= 0).length;
    const last = index === n - 1;
    const choose = (i) => { answers[index] = i; renderQuestion(); };

    mount(root,
      header(),
      h('div.card.quiz-box', null,
        h('div.card-body.stack', null,
          h('div.row.between.small', null,
            h('span.strong', null, `Question ${index + 1} sur ${n}`),
            h('span.muted', null, `${answered} / ${n} répondue(s)`)),
          progress(index + 1, n, 'primary', 'Avancement du quiz'),
          h('h2.quiz-question', { attrs: { id: 'quiz-q' } }, q.q),
          h('div.quiz-choices', { attrs: { role: 'radiogroup', 'aria-labelledby': 'quiz-q' } },
            q.choices.map((c, i) => h('button.quiz-choice', {
              type: 'button',
              class: { selected: answers[index] === i },
              attrs: { role: 'radio', 'aria-checked': String(answers[index] === i) },
              onClick: () => choose(i),
            }, h('span.quiz-letter', null, LETTERS[i]), h('span', null, c)))),
          h('div.tiny.muted.hide-mobile', null, 'Raccourcis clavier : touches A à D (ou 1 à 4) pour répondre, Entrée pour continuer, flèches pour naviguer.')),
        h('div.card-footer', null,
          h('button.btn', { disabled: index === 0, onClick: () => { index -= 1; renderQuestion(); } }, icon('chevron-left'), 'Précédente'),
          h('div.spacer'),
          last
            ? h('button.btn.btn-primary', { disabled: answers[index] < 0, onClick: (ev) => submit(ev.currentTarget) }, icon('check'), 'Valider mes réponses')
            : h('button.btn.btn-primary', { disabled: answers[index] < 0, onClick: () => { index += 1; renderQuestion(); } }, 'Suivante', icon('chevron-right')))),
      h('nav.quiz-dots', { attrs: { 'aria-label': 'Questions' } }, quiz.questions.map((_, i) => h('button.quiz-dot', {
        type: 'button',
        class: { current: i === index, answered: answers[i] >= 0 },
        attrs: { 'aria-label': `Question ${i + 1}${answers[i] >= 0 ? ' (répondue)' : ''}`, 'aria-current': i === index ? 'step' : null },
        onClick: () => { index = i; renderQuestion(); },
      }, String(i + 1)))));
  }

  async function submit(btn) {
    const missing = answers.map((a, i) => (a < 0 ? i + 1 : null)).filter(Boolean);
    if (missing.length) {
      const goTo = await confirm(`Il reste ${plural(missing.length, 'question', 'questions')} sans réponse (n° ${missing.join(', ')}).`, { title: 'Questions sans réponse', okLabel: 'Y aller' });
      if (goTo) { index = missing[0] - 1; renderQuestion(); }
      return;
    }
    await withLoading(btn, async () => {
      result = await api.post(`/quizzes/${encodeURIComponent(quizId)}/submit`, { answers });
      renderResult();
      window.scrollTo(0, 0);
    });
  }

  // ── Résultat et corrections ────────────────────────────────────────
  function renderResult() {
    const { score, total, pct, corrections } = result;
    const [title, text, tone] = pct >= 80
      ? ['Excellent !', 'Vous maîtrisez bien ce thème. Continuez ainsi !', 'success']
      : pct >= 50
        ? ['Pas mal !', 'Quelques points restent à consolider : relisez les corrections et le protocole associé.', 'warning']
        : ['À revoir', 'Prenez le temps de relire le protocole puis refaites le quiz.', 'danger'];

    const restart = () => {
      answers = Array(n).fill(-1);
      index = 0;
      result = null;
      renderQuestion();
      window.scrollTo(0, 0);
    };

    const correction = (c) => h('div.card.correction', { class: { ok: c.correct, ko: !c.correct } },
      h('div.card-body.stack.gap-s', null,
        h('div.row.top', null,
          h('span', { class: c.correct ? 'text-success' : 'text-danger' }, icon(c.correct ? 'check-circle' : 'x-circle')),
          h('div.strong.grow', null, `${c.index + 1}. ${c.q}`)),
        h('div', null, c.choices.map((ch, i) => h('div.quiz-choice.static', {
          class: { correct: i === c.answer, wrong: i === c.given && !c.correct },
        }, h('span.quiz-letter', null, LETTERS[i]), h('span.grow', null, ch),
        i === c.answer ? badge('Bonne réponse', 'success', 'check') : i === c.given ? badge('Votre réponse', 'danger', 'x') : null))),
        c.explanation ? h('div.callout.callout-info.small', null, icon('info'), h('div', null, c.explanation)) : null));

    mount(root,
      header(),
      h('div.card.quiz-result', null, h('div.card-body.stack.center', null,
        ring(pct, { label: `${score} / ${total}` }),
        h('h2.quiz-result-title', { class: `text-${tone}` }, title),
        h('p.text-2', null, text),
        h('div.row.wrap.center.gap-s', null,
          h('button.btn.btn-primary', { onClick: restart }, icon('repeat'), 'Recommencer'),
          info.protocol_id ? h('a.btn', { href: `#/protocoles/${info.protocol_id}` }, icon('book'), 'Lire le protocole') : null,
          h('a.btn.btn-ghost', { href: '#/formation' }, icon('arrow-left'), 'Retour à la formation')))),
      h('h2.section-title.mt-l', null, 'Corrections',
        h('span.badge.badge-success', null, `${score} juste(s)`),
        total - score ? h('span.badge.badge-danger', null, `${total - score} erreur(s)`) : null),
      h('div.stack', null, [...corrections].sort((a, b) => Number(a.correct) - Number(b.correct) || a.index - b.index).map(correction)));
  }

  // ── Raccourcis clavier ─────────────────────────────────────────────
  const onKey = (e) => {
    if (result || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.modal-backdrop')) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const q = quiz.questions[index];
    const key = e.key.toUpperCase();
    let choice = LETTERS.indexOf(key);
    if (choice < 0 && /^[1-9]$/.test(e.key)) choice = Number(e.key) - 1;
    if (choice >= 0 && choice < q.choices.length) {
      e.preventDefault();
      answers[index] = choice;
      renderQuestion();
    } else if ((e.key === 'Enter' || e.key === 'ArrowRight') && answers[index] >= 0) {
      if (e.key === 'Enter' && document.activeElement?.tagName === 'BUTTON') return;
      e.preventDefault();
      if (index < n - 1) { index += 1; renderQuestion(); } else if (e.key === 'Enter') submit(root.querySelector('.quiz-box .btn-primary'));
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      index -= 1;
      renderQuestion();
    }
  };
  document.addEventListener('keydown', onKey);
  ctx.onCleanup(() => document.removeEventListener('keydown', onKey));

  renderQuestion();
  return root;
}
