// Quiz de formation continue (les bonnes réponses ne sont jamais envoyées avant correction).
import { Router } from 'express';
import { q } from '../db/index.js';
import { can } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { validate } from '../lib/validate.js';
import { HttpError, nowIso, parseJson } from '../lib/util.js';
import { AUTHOR_SQL } from '../lib/helpers.js';
import QUIZZES from '../data/quizzes.js';

const router = Router();
const byId = new Map(QUIZZES.map((qz) => [qz.id, qz]));

router.get('/', (req, res) => {
  const best = q.all('SELECT quiz_id, MAX(CAST(score AS REAL) / total) AS best, COUNT(*) AS attempts FROM quiz_results WHERE user_id = ? GROUP BY quiz_id', req.user.id);
  const bestMap = new Map(best.map((b) => [b.quiz_id, b]));
  res.json(QUIZZES.map((qz) => {
    const b = bestMap.get(qz.id);
    const protocol = qz.protocol_slug ? q.get('SELECT id, title FROM protocols WHERE slug = ?', qz.protocol_slug) : null;
    return {
      id: qz.id, title: qz.title, description: qz.description, questions_count: qz.questions.length,
      protocol_id: protocol?.id || null, protocol_title: protocol?.title || null,
      best_pct: b ? Math.round(b.best * 100) : null, attempts: b?.attempts || 0,
    };
  }));
});

router.get('/results', (req, res) => {
  const all = can(req.user, 'quiz.results_all') && req.query.all === '1';
  const rows = q.all(
    `SELECT qr.id, qr.user_id, qr.quiz_id, qr.score, qr.total, qr.created_at, ${AUTHOR_SQL} AS user_name, u.role
     FROM quiz_results qr JOIN users u ON u.id = qr.user_id
     ${all ? '' : 'WHERE qr.user_id = ?'} ORDER BY qr.created_at DESC LIMIT 500`, ...(all ? [] : [req.user.id]),
  );
  res.json(rows.map((r) => ({ ...r, quiz_title: byId.get(r.quiz_id)?.title || r.quiz_id })));
});

router.get('/:id', (req, res) => {
  const qz = byId.get(req.params.id);
  if (!qz) throw new HttpError(404, 'Quiz introuvable');
  res.json({
    id: qz.id, title: qz.title, description: qz.description,
    questions: qz.questions.map((x, i) => ({ index: i, q: x.q, choices: x.choices })),
  });
});

router.post('/:id/submit', (req, res) => {
  const qz = byId.get(req.params.id);
  if (!qz) throw new HttpError(404, 'Quiz introuvable');
  const body = validate({
    answers: { type: 'array', required: true, max: 100, of: { type: 'int', min: -1, max: 10 }, label: 'Réponses' },
  }, req.body || {});
  if (body.answers.length !== qz.questions.length) throw new HttpError(400, 'Répondez à toutes les questions');
  const corrections = qz.questions.map((x, i) => ({
    index: i, q: x.q, choices: x.choices, answer: x.answer, given: body.answers[i],
    correct: body.answers[i] === x.answer, explanation: x.explanation,
  }));
  const score = corrections.filter((c) => c.correct).length;
  const id = q.insert('quiz_results', { user_id: req.user.id, quiz_id: qz.id, score, total: qz.questions.length, answers: body.answers, created_at: nowIso() });
  audit(req, 'submit', 'quiz', qz.id, { score, total: qz.questions.length });
  res.json({ id, score, total: qz.questions.length, pct: Math.round((score / qz.questions.length) * 100), corrections });
});

export default router;
