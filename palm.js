/**
 * 手のひら画像から線の強さを推定する処理(カメラや DOM に依存しない純粋な関数)。
 *
 * 入力は正方形のグレースケール画像 (Float32Array / Uint8Array など, 長さ w*h)。
 * 手のひらは「指が上、手首が下」に写っている想定で解析します。
 */
(function (root) {
  // 手のひら上の各線の探索領域。
  // v: 0=指の付け根側(上) 〜 1=手首側(下)
  // t: 親指側を 1、小指側を 0 とした横方向の位置(親指の向きに依存しない正規化)
  // 結婚線は小指側の縁の少し内側にあるため、縁の影との混同を避けて領域を内側に寄せている
  const ZONES = {
    heart:    { name: '感情線', t0: 0.14, t1: 0.94, v0: 0.24, v1: 0.37 },
    head:     { name: '頭脳線', t0: 0.14, t1: 0.86, v0: 0.40, v1: 0.52 },
    life:     { name: '生命線', t0: 0.70, t1: 0.98, v0: 0.42, v1: 0.90 },
    fate:     { name: '運命線', t0: 0.44, t1: 0.56, v0: 0.50, v1: 0.92 },
    marriage: { name: '結婚線', t0: 0.04, t1: 0.13, v0: 0.30, v1: 0.46 },
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // 水平・垂直の箱型ブラー(スライディングウィンドウ)
  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    const k = 2 * r + 1;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = acc / k;
        acc += src[row + clamp(x + r + 1, 0, w - 1)] - src[row + clamp(x - r, 0, w - 1)];
      }
    }

    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / k;
        acc += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
      }
    }
    return out;
  }

  /**
   * 周囲より暗い部分(線の候補)を 1、それ以外を 0 とするマスクを作る。
   * 背景の明るさの変化に強いように、大きめのブラーとの差分で判定します。
   */
  function extractDarkMask(gray, w, h) {
    const smooth = boxBlur(gray, w, h, 1);
    const bg = boxBlur(smooth, w, h, 16);
    const diff = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) diff[i] = bg[i] - smooth[i];

    // 画像の端は影響が出やすいので、統計は内側だけで取る
    const m = Math.floor(Math.min(w, h) * 0.05);
    let sum = 0, sum2 = 0, n = 0;
    for (let y = m; y < h - m; y++) {
      for (let x = m; x < w - m; x++) {
        const d = diff[y * w + x];
        sum += d; sum2 += d * d; n++;
      }
    }
    const mean = sum / n;
    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    const threshold = Math.max(mean + 1.3 * std, 10);

    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = diff[i] > threshold ? 1 : 0;
    return mask;
  }

  // 指定した領域内で線の候補が占める割合(0〜1)
  function zoneDensity(mask, w, h, zone, thumbIsRight) {
    // 親指側基準の t を、画像の x 座標(u)に変換する
    const uA = thumbIsRight ? zone.t0 : 1 - zone.t0;
    const uB = thumbIsRight ? zone.t1 : 1 - zone.t1;
    const x0 = Math.floor(Math.min(uA, uB) * w);
    const x1 = Math.ceil(Math.max(uA, uB) * w);
    const y0 = Math.floor(zone.v0 * h);
    const y1 = Math.ceil(zone.v1 * h);

    let count = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) count += mask[y * w + x];
    }
    const area = Math.max(1, (x1 - x0) * (y1 - y0));
    return count / area;
  }

  /**
   * 手のひら画像を解析する。
   * @returns {{ scores: Object<string, {density:number, score:number}>, mask: Uint8Array }}
   *   score は 0〜100 の目安値(経験則によるざっくりとした値です)。
   */
  function analyzePalm(gray, w, h, thumbIsRight) {
    const mask = extractDarkMask(gray, w, h);
    const scores = {};
    for (const key of Object.keys(ZONES)) {
      const density = zoneDensity(mask, w, h, ZONES[key], thumbIsRight);
      // 線が占める割合が数%程度なので、見やすい 0〜100 に拡大する
      const score = clamp(Math.round(density * 400), 0, 100);
      scores[key] = { density, score };
    }
    return { scores, mask };
  }

  /**
   * 手のひら側がカメラを向いているかを判定する。
   * lm: MediaPipe の手のランドマーク(正規化座標, 映像は反転していない元の向き)
   * label: MediaPipe の handedness ('Left' / 'Right')
   *
   * MediaPipe の handedness は「鏡写しの映像」を前提にしているため、
   * 反転していない映像では 'Left' が実際の右手を指します。
   */
  function isPalmFacing(lm, label) {
    const W = lm[0], I = lm[5], P = lm[17]; // 手首・人差し指の付け根・小指の付け根
    const cross = (I.x - W.x) * (P.y - W.y) - (I.y - W.y) * (P.x - W.x);
    // 実際の右手の手のひら側は、画面上で親指が右に来るため cross < 0 になる
    const isActualRight = label === 'Left';
    return isActualRight ? cross < 0 : cross > 0;
  }

  /**
   * 指が十分に開いているかを判定する。
   * 指先の平均距離が手のひらの長さ(手首〜中指の付け根)の 1.5 倍より大きければ開いている。
   */
  function isHandOpen(lm) {
    const W = lm[0];
    const palmLen = Math.hypot(lm[9].x - W.x, lm[9].y - W.y);
    if (palmLen === 0) return false;
    const tips = [8, 12, 16, 20];
    const avg = tips.reduce((s, i) => s + Math.hypot(lm[i].x - W.x, lm[i].y - W.y), 0) / tips.length;
    return avg / palmLen > 1.5;
  }

  const api = { ZONES, analyzePalm, extractDarkMask, isPalmFacing, isHandOpen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Palm = api;
})(typeof self !== 'undefined' ? self : globalThis);
