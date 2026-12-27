// Tests : node notation/tests/autoeval.test.mjs — coches ✔ lues sur une image (tableau dessiné).
import assert from "node:assert/strict";
import { completerAutoEvaluation } from "../analyse-autoeval.js";

const W = 1600, H = 900, data = new Uint8ClampedArray(W * H * 4).fill(255);
const rect = (x, y, w, h, v) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.fill(v, (j * W + i) * 4, (j * W + i) * 4 + 3); };
const coches = [1, 0, 2, 1, 2];
for (const x of [1380, 1424, 1470, 1516]) rect(x, 100, 2, 480, 200);
for (let k = 0; k <= 6; k++) rect(100, 100 + 80 * k, 1418, 2, 200);
rect(1380, 100, 137, 80, 90);                                   // en-tête coloré
coches.forEach((c, k) => rect(1392 + 45 * c, 210 + 80 * k, 18, 20, 0));
const r = { autoevaluation: ["APP", "REA", "ANA", "VAL", "COM"].map(sigle => ({ sigle, niveau: null })), avertissements: [] };
completerAutoEvaluation(r, [{ data, width: W, height: H }]);
assert.deepEqual(r.autoevaluation.map(a => a.niveau), coches);
assert.deepEqual(r.avertissements, []);
console.log("auto-évaluation : OK");
