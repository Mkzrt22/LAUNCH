// Formation continue : quiz de connaissances, résultats personnels et suivi d'équipe.
import { h, icon, mount } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery } from '../core/router.js';
import { ring, hBars } from '../core/charts.js';
import { dateTime, relative, date as fmtDate, plural } from '../core/format.js';
import {
  pageHeader, tabs, empty, errorBox, loadingPage, badge, kpi, avatar, select,
} from '../core/ui.js';

const ROLE_LABELS = {
  aide_soignant: 'Aide-soignant(e)',
  infirmier: 'Infirmier(e)',
  cadre: 'Cadre de santé / IDEC',
  admin: 'Administrateur',
};
const pctOf = (r) => Math.round((r.score / r.total) * 100);
const tone = (p) => (p >= 80 ? 'success' : p >= 50 ? 'warning' : 'danger');

export default async function formationPage(ctx) {
  const teamView = can('quiz.results_all');
  let active = ['quiz', 'resultats', 'equipe'].includes(ctx.query.tab) ? ctx.query.tab : 'quiz';
  if (active === 'equipe' && !teamView) active = 'quiz';
  const content = h('div');
  let quizzes = null;

  const tabBar = tabs([
    ['quiz', 'Quiz'],
    ['resultats', 'Mes résultats'],
    teamView ? ['equipe', 'Équipe'] : null,
  ], active, (k) => { active = k; setQuery({ tab: k === 'quiz' ? null : k }); show(); });

  async function getQuizzes() {
    if (!quizzes) quizzes = await api.get('/quizzes');
    return quizzes;
  }

  // ── Liste des quiz ─────────────────────────────────────────────────
  async function renderQuizzes() {
    const list = await getQuizzes();
    const done = list.filter((q) => q.attempts > 0);
    const avg = done.length ? Math.round(done.reduce((s, q) => s + q.best_pct, 0) / done.length) : null;
    const mastered = list.filter((q) => (q.best_pct ?? 0) >= 80).length;

    const card = (q) => h('div.card.quiz-card', null,
      h('div.card-body.row.top', null,
        h('div.quiz-card-ring', null, q.best_pct !== null
          ? ring(q.best_pct, { label: 'meilleur' })
          : h('span.quiz-card-icon', null, icon('award'))),
        h('div.grow', null,
          h('div.strong', null, q.title),
          q.description ? h('div.small.text-2.mt-s', null, q.description) : null,
          h('div.row.wrap.gap-s.mt-s', null,
            badge(plural(q.questions_count, 'question', 'questions'), 'neutral', 'list'),
            q.attempts ? badge(plural(q.attempts, 'tentative', 'tentatives'), 'neutral', 'repeat') : badge('Jamais fait', 'info'),
            q.best_pct !== null && q.best_pct >= 80 ? badge('Acquis', 'success', 'check') : null))),
      h('div.card-footer', null,
        q.protocol_id ? h('a.btn.btn-sm.btn-ghost', { href: `#/protocoles/${q.protocol_id}`, attrs: { title: q.protocol_title || 'Protocole' } }, icon('book', 'icon-sm'), 'Lire le protocole') : null,
        h('div.spacer'),
        h('a.btn.btn-sm', { href: `#/formation/${q.id}`, class: q.attempts ? '' : 'btn-primary' }, icon(q.attempts ? 'repeat' : 'award', 'icon-sm'), q.attempts ? 'Refaire' : 'Commencer')));

    const sorted = [...list].sort((a, b) => (a.attempts ? 1 : 0) - (b.attempts ? 1 : 0) || a.title.localeCompare(b.title, 'fr'));
    return h('div.stack.gap-m', null,
      h('div.grid-3.formation-kpis', null,
        kpi('Quiz réalisés', `${done.length} / ${list.length}`, { ic: 'award', sub: 'au moins une fois' }),
        kpi('Score moyen', avg === null ? '–' : `${avg} %`, { ic: 'chart', tone: avg === null ? null : tone(avg), sub: 'meilleur score par quiz' }),
        kpi('Thèmes acquis', String(mastered), { ic: 'check-circle', tone: mastered ? 'success' : null, sub: 'score ≥ 80 %' })),
      h('div.callout.callout-info.small', null, icon('info'),
        h('div', null, 'Chaque quiz reprend les points clés d\'un protocole de l\'établissement. Vos résultats sont personnels ; l\'encadrement peut consulter les scores pour adapter le plan de formation.')),
      h('div.grid.quiz-grid', null, sorted.map(card)));
  }

  // ── Mes résultats ──────────────────────────────────────────────────
  async function renderMine() {
    const rows = await api.get('/quizzes/results');
    if (!rows.length) {
      return empty('award', 'Aucun résultat pour le moment', 'Faites un premier quiz pour suivre votre progression.',
        h('a.btn.btn-primary', { href: '#/formation' }, 'Voir les quiz'));
    }
    return h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table', null,
      h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Quiz'), h('th.num', null, 'Score'), h('th', null, 'Résultat'), h('th', null, ''))),
      h('tbody', null, rows.map((r) => {
        const p = pctOf(r);
        return h('tr', null,
          h('td.nowrap', { attrs: { title: dateTime(r.created_at) } }, relative(r.created_at)),
          h('td', null, r.quiz_title),
          h('td.num', null, `${r.score} / ${r.total}`),
          h('td', null, badge(`${p} %`, tone(p))),
          h('td', null, h('a.btn.btn-sm.btn-ghost', { href: `#/formation/${r.quiz_id}` }, icon('repeat', 'icon-sm'), 'Refaire')));
      }))));
  }

  // ── Suivi d'équipe (encadrement) ───────────────────────────────────
  async function renderTeam() {
    const [rows, list, users] = await Promise.all([
      api.get('/quizzes/results', { all: '1' }),
      getQuizzes(),
      api.get('/users').catch(() => []),
    ]);
    let roleFilter = '';
    const holder = h('div.stack.gap-m');

    const build = () => {
      const staff = users.filter((u) => u.role !== 'admin' && (!roleFilter || u.role === roleFilter));
      const staffIds = new Set(staff.map((u) => u.id));
      const res = rows.filter((r) => staffIds.has(r.user_id));
      // Meilleur score par agent et par quiz
      const best = new Map();
      for (const r of res) {
        const key = `${r.user_id}|${r.quiz_id}`;
        const p = pctOf(r);
        if (!best.has(key) || best.get(key) < p) best.set(key, p);
      }
      const perUser = staff.map((u) => {
        const mine = res.filter((r) => r.user_id === u.id);
        const scores = list.map((q) => best.get(`${u.id}|${q.id}`)).filter((v) => v !== undefined);
        return {
          u,
          quizzes: scores.length,
          attempts: mine.length,
          avg: scores.length ? Math.round(scores.reduce((s, v) => s + v, 0) / scores.length) : null,
          last: mine[0]?.created_at || null,
        };
      }).sort((a, b) => (a.avg ?? -1) - (b.avg ?? -1) || a.u.last_name.localeCompare(b.u.last_name, 'fr'));

      const perQuiz = list.map((q) => {
        const scores = staff.map((u) => best.get(`${u.id}|${q.id}`)).filter((v) => v !== undefined);
        return { q, n: scores.length, avg: scores.length ? Math.round(scores.reduce((s, v) => s + v, 0) / scores.length) : null };
      });
      const participants = perUser.filter((x) => x.quizzes > 0).length;
      const overall = perUser.filter((x) => x.avg !== null);
      const teamAvg = overall.length ? Math.round(overall.reduce((s, x) => s + x.avg, 0) / overall.length) : null;

      mount(holder,
        h('div.grid-3', null,
          kpi('Agents ayant participé', `${participants} / ${staff.length}`, { ic: 'users' }),
          kpi('Score moyen de l\'équipe', teamAvg === null ? '–' : `${teamAvg} %`, { ic: 'chart', tone: teamAvg === null ? null : tone(teamAvg) }),
          kpi('Quiz réalisés', String(res.length), { ic: 'award', sub: 'toutes tentatives' })),
        h('div.card', null,
          h('div.card-header', null, h('div.card-title', null, icon('chart'), 'Score moyen par thème'), h('span.small.muted', null, 'meilleur score de chaque agent')),
          h('div.card-body', null, hBars(perQuiz.filter((x) => x.avg !== null).map((x) => ({
            label: `${x.q.title} (${x.n})`,
            value: x.avg,
            color: x.avg >= 80 ? 'var(--success)' : x.avg >= 50 ? 'var(--warning)' : 'var(--danger)',
          })), { max: 100, unit: ' %' }),
          perQuiz.some((x) => x.avg === null) ? h('div.small.muted.mt-s', null, `Jamais réalisés : ${perQuiz.filter((x) => x.avg === null).map((x) => x.q.title).join(', ')}.`) : null)),
        h('div.card', null,
          h('div.card-header', null, h('div.card-title', null, icon('users'), 'Résultats par agent'), h('span.small.muted', null, 'les scores les plus faibles en premier')),
          h('div.table-wrap.flat', null, h('table.table', null,
            h('thead', null, h('tr', null, h('th', null, 'Agent'), h('th', null, 'Fonction'), h('th.num', null, 'Quiz faits'), h('th.num', null, 'Tentatives'), h('th', null, 'Moyenne'), h('th', null, 'Dernière activité'))),
            h('tbody', null, perUser.map((x) => h('tr', null,
              h('td', null, h('div.row.gap-s', null, avatar(x.u.first_name, x.u.last_name, 'avatar-sm'), `${x.u.first_name} ${x.u.last_name}`)),
              h('td.small', null, x.u.job_title || ROLE_LABELS[x.u.role] || x.u.role),
              h('td.num', null, `${x.quizzes} / ${list.length}`),
              h('td.num', null, String(x.attempts)),
              h('td', null, x.avg === null ? badge('Aucun', 'neutral') : badge(`${x.avg} %`, tone(x.avg))),
              h('td.small.nowrap', null, x.last ? fmtDate(x.last.slice(0, 10)) : '–'))))))));
    };

    const roleSel = select([['', 'Toutes les fonctions'], ['aide_soignant', 'Aides-soignant(e)s'], ['infirmier', 'Infirmier(e)s'], ['cadre', 'Encadrement']], '', {
      attrs: { 'aria-label': 'Filtrer par fonction' },
      onChange: (e) => { roleFilter = e.target.value; build(); },
    });
    build();
    return h('div.stack.gap-m', null, h('div.filters', null, roleSel), holder);
  }

  const RENDER = { quiz: renderQuizzes, resultats: renderMine, equipe: renderTeam };
  let seq = 0;
  async function show() {
    const id = ++seq;
    mount(content, loadingPage());
    try {
      const node = await RENDER[active]();
      if (id === seq && ctx.isActive()) mount(content, node);
    } catch (err) {
      if (id === seq && ctx.isActive()) mount(content, errorBox(err, show));
    }
  }

  show();
  return h('div.page.formation-page', null,
    pageHeader('Formation', `Quiz de connaissances${state.user?.first_name ? ` — bonne révision, ${state.user.first_name} !` : ''}`),
    tabBar,
    content);
}
