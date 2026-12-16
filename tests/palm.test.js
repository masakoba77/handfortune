// 実行: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const Palm = require('../palm.js');
const Fortune = require('../fortune.js');

const W = 256;
const H = 256;

// 明るい背景に、指定した領域へ暗い線を引いた画像を作る
function makeImage(lines) {
  const img = new Float32Array(W * H).fill(230);
  for (const line of lines) {
    const { x0, x1, y0, y1 } = line;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) img[y * W + x] = 40;
    }
  }
  return img;
}

// 指定ゾーンの中央に 3px 幅の水平線を引く(親指側基準の t を x に変換)
function lineFor(zone, thumbIsRight) {
  const uA = thumbIsRight ? zone.t0 : 1 - zone.t0;
  const uB = thumbIsRight ? zone.t1 : 1 - zone.t1;
  const yMid = Math.round(((zone.v0 + zone.v1) / 2) * H);
  return {
    x0: Math.round(Math.min(uA, uB) * W),
    x1: Math.round(Math.max(uA, uB) * W),
    y0: yMid - 1,
    y1: yMid + 2,
  };
}

test('感情線だけ引いた画像では感情線のスコアが最も高い', () => {
  const img = makeImage([lineFor(Palm.ZONES.heart, true)]);
  const { scores } = Palm.analyzePalm(img, W, H, true);
  for (const key of ['head', 'life', 'fate']) {
    assert.ok(scores.heart.score > scores[key].score, `heart > ${key}`);
  }
  assert.ok(scores.heart.score >= 15, 'heart score is detectable');
});

test('線がない画像ではスコアがほぼ 0', () => {
  const img = makeImage([]);
  const { scores } = Palm.analyzePalm(img, W, H, true);
  for (const key of Object.keys(scores)) {
    assert.ok(scores[key].score <= 5, `${key} should be near zero, got ${scores[key].score}`);
  }
});

test('親指が左側のとき、生命線は左側の領域で検出される', () => {
  const img = makeImage([lineFor(Palm.ZONES.life, false)]);
  const { scores } = Palm.analyzePalm(img, W, H, false);
  assert.ok(scores.life.score > scores.fate.score, 'life detected on thumb side (left)');
  assert.ok(scores.life.score >= 15);
});

test('占い文は全4本の線と称号・総評を含む', () => {
  const fortune = Fortune.makeFortune({
    heart: { score: 40 },
    head: { score: 20 },
    life: { score: 5 },
    fate: { score: 0 },
  });
  assert.equal(fortune.lines.length, 4);
  assert.equal(fortune.lines[0].level, 'strong');
  assert.equal(fortune.lines[2].level, 'weak');
  assert.equal(fortune.title, '感情豊かで、情に厚いタイプ');
  assert.ok(fortune.summary.length > 0);
});
