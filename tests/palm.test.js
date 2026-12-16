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

// 手のランドマーク(21点)を作る。指定しなかった点は手首の近くに置く。
function hand(points) {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.9, z: 0 }));
  for (const [i, x, y] of points) lm[i] = { x, y, z: 0 };
  return lm;
}

// 手のひら側: 親指(画面右)・小指(画面左)。手首は下、指は上。
const palmSide = [[0, 0.5, 0.9], [5, 0.55, 0.6], [17, 0.45, 0.62]];
// 手の甲側: 人差し指が画面左、小指が画面右
const backSide = [[0, 0.5, 0.9], [5, 0.45, 0.6], [17, 0.55, 0.62]];

test('手のひら側は反転していない映像の Left(実際の右手)で判定できる', () => {
  assert.equal(Palm.isPalmFacing(hand(palmSide), 'Left'), true);
  assert.equal(Palm.isPalmFacing(hand(backSide), 'Left'), false);
});

test('手の甲側は反転していない映像の Right(実際の左手)で判定できる', () => {
  // 実際の左手の手のひら側は親指が画面左になるので、配置を入れ替える
  assert.equal(Palm.isPalmFacing(hand(backSide), 'Right'), true);
  assert.equal(Palm.isPalmFacing(hand(palmSide), 'Right'), false);
});

test('指を広げた手は開いていると判定し、握った手は開いていないと判定する', () => {
  const open = hand([[0, 0.5, 0.9], [9, 0.5, 0.6], [8, 0.5, 0.2], [12, 0.5, 0.2], [16, 0.5, 0.2], [20, 0.5, 0.2]]);
  const fist = hand([[0, 0.5, 0.9], [9, 0.5, 0.6], [8, 0.5, 0.75], [12, 0.5, 0.75], [16, 0.5, 0.75], [20, 0.5, 0.75]]);
  assert.equal(Palm.isHandOpen(open), true);
  assert.equal(Palm.isHandOpen(fist), false);
});

test('結婚線は小指側の領域で検出される', () => {
  const img = makeImage([lineFor(Palm.ZONES.marriage, true)]);
  const { scores } = Palm.analyzePalm(img, W, H, true);
  for (const key of ['heart', 'head', 'life', 'fate']) {
    assert.ok(scores.marriage.score > scores[key].score, `marriage > ${key}`);
  }
  assert.ok(scores.marriage.score >= 15, 'marriage score is detectable');
});

test('占い文は全5本の線と称号・総評を含む', () => {
  const fortune = Fortune.makeFortune({
    heart: { score: 40 },
    head: { score: 20 },
    life: { score: 5 },
    fate: { score: 0 },
    marriage: { score: 30 },
  });
  assert.equal(fortune.lines.length, 5);
  assert.equal(fortune.lines[4].name, '結婚線');
  assert.equal(fortune.lines[4].level, 'strong');
  assert.equal(fortune.lines[0].level, 'strong');
  assert.equal(fortune.lines[2].level, 'weak');
  assert.equal(fortune.title, '感情豊かで、情に厚いタイプ');
  assert.ok(fortune.summary.length > 0);
});
