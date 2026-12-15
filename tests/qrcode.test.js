// Générateur de QR codes (ISO/IEC 18004) : structure, informations de format et de version,
// empreintes de non-régression (sorties vérifiées avec un décodeur indépendant), étiquettes des chambres.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { encodeQr, qrPath } from '../public/js/core/qrcode.js';
import { startServer } from './harness.js';

const ECL_BITS = { L: 1, M: 0, Q: 3, H: 2 };
const fingerprint = (qr) => crypto.createHash('sha256')
  .update(qr.modules.map((row) => row.map((b) => (b ? 1 : 0)).join('')).join('\n')).digest('hex').slice(0, 16);

/** Reste de la division polynomiale (codes BCH du format et de la version) */
function bchRemainder(value, generator, degree) {
  let rem = value;
  for (let i = 0; i < degree; i++) rem = (rem << 1) ^ ((rem >>> (degree - 1)) * generator);
  return rem & ((1 << degree) - 1);
}

function readFormat(qr) {
  const m = qr.modules;
  const n = qr.size;
  const bit = (x, y) => (m[y][x] ? 1 : 0);
  // Première copie, autour du repère en haut à gauche (bit 0 = poids faible)
  const a = [];
  for (let i = 0; i <= 5; i++) a.push(bit(8, i));
  a.push(bit(8, 7), bit(8, 8), bit(7, 8));
  for (let i = 9; i < 15; i++) a.push(bit(14 - i, 8));
  // Seconde copie, répartie sous le repère en bas à gauche et à droite du repère en haut à droite
  const b = [];
  for (let i = 0; i < 8; i++) b.push(bit(n - 1 - i, 8));
  for (let i = 8; i < 15; i++) b.push(bit(8, n - 15 + i));
  const toInt = (bits) => bits.reduce((acc, v, i) => acc | (v << i), 0);
  return { first: toInt(a), second: toInt(b) };
}

function finderAt(qr, x0, y0) {
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
      const expected = ring !== 2; // anneau extérieur et carré central foncés, anneau intermédiaire clair
      if (qr.modules[y0 + y][x0 + x] !== expected) return false;
    }
  }
  return true;
}

describe('QR codes', () => {
  test('taille, repères, motifs de synchronisation et module sombre', () => {
    for (const [text, ecl] of [['112', 'M'], ['https://aidesoin.example.fr/#/chambre/204B', 'Q'], ['é'.repeat(200), 'L'], ['A'.repeat(1200), 'M']]) {
      const qr = encodeQr(text, { ecl, boostEcl: false });
      const n = qr.size;
      assert.equal(n, qr.version * 4 + 17);
      assert.equal(qr.modules.length, n);
      assert.ok(qr.modules.every((row) => row.length === n && row.every((v) => typeof v === 'boolean')));
      assert.ok(finderAt(qr, 0, 0) && finderAt(qr, n - 7, 0) && finderAt(qr, 0, n - 7), `repères v${qr.version}`);
      for (let i = 8; i < n - 8; i++) {
        assert.equal(qr.modules[6][i], i % 2 === 0, `synchro horizontale ${i}`);
        assert.equal(qr.modules[i][6], i % 2 === 0, `synchro verticale ${i}`);
      }
      assert.equal(qr.modules[n - 8][8], true, 'module sombre');
      assert.equal(qr.ecl, ecl);
    }
  });

  test('informations de format : deux copies identiques, code BCH valide, niveau et masque annoncés', () => {
    for (const ecl of ['L', 'M', 'Q', 'H']) {
      for (let mask = 0; mask < 8; mask++) {
        const qr = encodeQr('Chambre 12 — étage 1', { ecl, mask, boostEcl: false });
        const { first, second } = readFormat(qr);
        assert.equal(first, second, `copies ${ecl}/${mask}`);
        const raw = first ^ 0x5412;
        const data = raw >>> 10;
        assert.equal(raw & 0x3ff, bchRemainder(data, 0x537, 10), 'code BCH du format');
        assert.equal(data >>> 3, ECL_BITS[ecl]);
        assert.equal(data & 7, mask);
        assert.equal(qr.mask, mask);
      }
    }
  });

  test('informations de version (à partir de la version 7)', () => {
    const qr = encodeQr('v'.repeat(400), { ecl: 'M', boostEcl: false });
    assert.ok(qr.version >= 7, `version ${qr.version}`);
    const n = qr.size;
    let bottomLeft = 0;
    let topRight = 0;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      bottomLeft |= (qr.modules[a][b] ? 1 : 0) << i;
      topRight |= (qr.modules[b][a] ? 1 : 0) << i;
    }
    assert.equal(bottomLeft, topRight);
    assert.equal(bottomLeft >>> 12, qr.version);
    assert.equal(bottomLeft & 0xfff, bchRemainder(qr.version, 0x1f25, 12));
  });

  test('choix de version, relèvement du niveau de correction et limites', () => {
    assert.equal(encodeQr('a', { ecl: 'L' }).version, 1);
    assert.equal(encodeQr('a', { ecl: 'L' }).ecl, 'H', 'niveau relevé quand la place le permet');
    assert.equal(encodeQr('a', { ecl: 'L', boostEcl: false }).ecl, 'L');
    assert.equal(encodeQr('a'.repeat(17), { ecl: 'L', boostEcl: false }).version, 1, '17 octets tiennent en 1-L');
    assert.equal(encodeQr('a'.repeat(18), { ecl: 'L', boostEcl: false }).version, 2);
    assert.equal(encodeQr('a'.repeat(2953), { ecl: 'L' }).version, 40, 'capacité maximale');
    assert.throws(() => encodeQr('a'.repeat(2954), { ecl: 'L' }), /trop long/);
    assert.throws(() => encodeQr('a', { ecl: 'X' }), /inconnu/);
  });

  test('sorties stables (empreintes vérifiées avec un décodeur indépendant)', () => {
    const cases = [
      ['https://ehpad.example.fr/#/chambre/112', 'Q', 4, 7, 'fcd6ebbddbb4f1ac'],
      ['Résidence « Les Tilleuls » — chambre 7', 'M', 4, 2, 'c444a612b160ff3b'],
      ['x'.repeat(300), 'L', 11, 0, 'd7800c87eac801b0'],
      ['WEBCAL://exemple.fr/ical/AbCdEf.ics', 'H', 5, 1, '1f6bc6c0cafebbf3'],
    ];
    for (const [text, ecl, version, mask, hash] of cases) {
      const qr = encodeQr(text, { ecl });
      assert.equal(qr.version, version);
      assert.equal(qr.mask, mask);
      assert.equal(fingerprint(qr), hash, `empreinte de ${text.slice(0, 20)}`);
      assert.equal(fingerprint(encodeQr(text, { ecl })), hash, 'déterministe');
    }
  });

  test('tracé SVG : un rectangle par suite de modules foncés, marge appliquée', () => {
    const qr = encodeQr('AideSoin', { ecl: 'M' });
    const d = qrPath(qr, 4);
    assert.match(d, /^(M\d+ \d+h\d+v1h-\d+z)+$/);
    let dark = 0;
    for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
      const [x, y, w] = [Number(m[1]) - 4, Number(m[2]) - 4, Number(m[3])];
      for (let i = 0; i < w; i++) assert.equal(qr.modules[y][x + i], true);
      dark += w;
    }
    assert.equal(dark, qr.modules.flat().filter(Boolean).length);
    assert.ok(d.startsWith('M4 4h7'), 'premier repère à la marge');
  });
});

describe('Étiquettes de chambre', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(async () => { await srv.stop(); });

  test('résident(s) actuellement dans une chambre', async () => {
    const q = srv.db.q;
    const r = q.get("SELECT id, room FROM residents WHERE status = 'present' AND archived = 0 AND room IS NOT NULL ORDER BY id LIMIT 1");
    const c = await srv.as('demo.as');
    const res = await c.get(`/api/residents/by-room/${encodeURIComponent(r.room)}`);
    assert.equal(res.status, 200);
    assert.ok(res.data.some((x) => x.id === r.id));
    assert.deepEqual(Object.keys(res.data[0]).sort(), ['first_name', 'id', 'last_name', 'room', 'sector_id', 'sex', 'status']);
    assert.deepEqual((await c.get('/api/residents/by-room/ZZ-999')).data, []);

    // Un résident sorti n'est plus proposé ; la nouvelle personne de la chambre l'est
    q.run("UPDATE residents SET status = 'sorti' WHERE id = ?", r.id);
    const after = await c.get(`/api/residents/by-room/${encodeURIComponent(r.room)}`);
    assert.ok(!after.data.some((x) => x.id === r.id));
    q.run("UPDATE residents SET status = 'present' WHERE id = ?", r.id);

    const anon = await srv.client().get(`/api/residents/by-room/${encodeURIComponent(r.room)}`);
    assert.equal(anon.status, 401, 'connexion requise');
  });
});
