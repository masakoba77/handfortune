/**
 * カメラ・手の検出・画面遷移を担当する。
 * 解析そのものは palm.js、占い文は fortune.js を使う。
 */
(function () {
  const STABLE_FRAMES = 30;          // 手が安定して検出されたら自動撮影するフレーム数
  const PALM_SIZE = 256;             // 解析用に正方形へ切り出すサイズ
  const LINE_COLORS = {
    heart: '#ff7a9c',
    head: '#7ad1ff',
    life: '#7aff9c',
    fate: '#ffd27a',
    marriage: '#ffb3ff',
  };

  const $ = (id) => document.getElementById(id);
  const startSec = $('start');
  const cameraSec = $('camera');
  const resultSec = $('result');
  const startBtn = $('startBtn');
  const startError = $('startError');
  const video = $('video');
  const overlay = $('overlay');
  const overlayCtx = overlay.getContext('2d');
  const statusEl = $('status');
  const captureBtn = $('captureBtn');
  const palmCanvas = $('palmCanvas');
  const palmCtx = palmCanvas.getContext('2d', { willReadFrequently: true });
  const retryBtn = $('retryBtn');

  let stream = null;
  let hands = null;
  let running = false;
  let busy = false;
  let stable = 0;
  let captured = false;
  let lastLandmarks = null;

  function showOnly(section) {
    for (const s of [startSec, cameraSec, resultSec]) s.hidden = s !== section;
  }

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function ensureHands() {
    if (!window.Hands) throw new Error('手の検出ライブラリを読み込めませんでした。通信状態を確認してください。');
    if (!hands) {
      hands = new window.Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
      });
      hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.5,
      });
      hands.onResults(onResults);
    }
  }

  async function getCamera() {
    const constraints = {
      video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    };
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (e) {
      // 背面カメラが無い端末(PC など)では制約を緩めて再試行する
      if (e.name === 'OverconstrainedError') {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      throw e;
    }
  }

  function stopCamera() {
    running = false;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    video.srcObject = null;
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  }

  async function startCamera() {
    showOnly(cameraSec);
    setStatus('カメラを準備しています…');
    captureBtn.disabled = true;
    try {
      ensureHands();
      stream = await getCamera();
      video.srcObject = stream;
      await video.play();
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
      stable = 0;
      captured = false;
      lastLandmarks = null;
      running = true;
      captureBtn.disabled = false;
      setStatus('手のひらをカメラに映してください');
      requestAnimationFrame(loop);
    } catch (e) {
      stopCamera();
      showOnly(startSec);
      startError.textContent = `カメラを使えませんでした: ${e.message}`;
      startError.hidden = false;
      startBtn.disabled = false;
    }
  }

  async function loop() {
    if (!running) return;
    if (!busy && video.readyState >= 2) {
      busy = true;
      try {
        await hands.send({ image: video });
      } catch (e) {
        console.error(e);
      }
      busy = false;
    }
    requestAnimationFrame(loop);
  }

  // 指の付け根〜手首を含む正方形の切り出し範囲を、映像の座標で求める
  function cropRect(lm, vw, vh) {
    const wrist = { x: lm[0].x * vw, y: lm[0].y * vh };
    const midMcp = { x: lm[9].x * vw, y: lm[9].y * vh };
    const palmLen = Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y);
    const cx = wrist.x + (midMcp.x - wrist.x) * 0.55;
    const cy = wrist.y + (midMcp.y - wrist.y) * 0.55;
    const side = Math.min(palmLen * 1.9, vw, vh);
    const sx = Math.min(Math.max(cx - side / 2, 0), vw - side);
    const sy = Math.min(Math.max(cy - side / 2, 0), vh - side);
    return { sx, sy, side };
  }

  function drawOverlay(lm) {
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
    if (!lm) return;
    const { width: w, height: h } = overlay;
    const { sx, sy, side } = cropRect(lm, w, h);
    overlayCtx.strokeStyle = 'rgba(199,166,255,0.9)';
    overlayCtx.lineWidth = Math.max(2, w / 300);
    overlayCtx.strokeRect(sx, sy, side, side);
    overlayCtx.fillStyle = '#c7a6ff';
    for (const i of [0, 5, 9, 13, 17]) {
      overlayCtx.beginPath();
      overlayCtx.arc(lm[i].x * w, lm[i].y * h, Math.max(3, w / 200), 0, Math.PI * 2);
      overlayCtx.fill();
    }
  }

  function onResults(results) {
    if (!running) return;
    const lm = results.multiHandLandmarks && results.multiHandLandmarks[0];
    const label = results.multiHandedness && results.multiHandedness[0] && results.multiHandedness[0].label;
    drawOverlay(lm);
    lastLandmarks = null;
    if (!lm) {
      stable = 0;
      setStatus('手をカメラに映してください');
      return;
    }
    if (!window.Palm.isPalmFacing(lm, label)) {
      stable = 0;
      setStatus('手のひら側をカメラに向けてください');
      return;
    }
    if (!window.Palm.isHandOpen(lm)) {
      stable = 0;
      setStatus('指を大きく広げてください');
      return;
    }
    lastLandmarks = lm;
    stable++;
    setStatus(`手を検出しました。そのまま止めてください… ${Math.min(stable, STABLE_FRAMES)}/${STABLE_FRAMES}`);
    if (stable >= STABLE_FRAMES && !captured) capture(lm);
  }

  function capture(lm) {
    captured = true;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const { sx, sy, side } = cropRect(lm, vw, vh);
    palmCtx.drawImage(video, sx, sy, side, side, 0, 0, PALM_SIZE, PALM_SIZE);
    stopCamera();

    const img = palmCtx.getImageData(0, 0, PALM_SIZE, PALM_SIZE).data;
    const gray = new Float32Array(PALM_SIZE * PALM_SIZE);
    for (let i = 0; i < gray.length; i++) {
      const p = i * 4;
      gray[i] = 0.299 * img[p] + 0.587 * img[p + 1] + 0.114 * img[p + 2];
    }

    // 親指が画像の右側にあるかどうか(小指の付け根より親指の先が右にあれば右)
    const thumbIsRight = lm[4].x > lm[17].x;
    const { scores } = window.Palm.analyzePalm(gray, PALM_SIZE, PALM_SIZE, thumbIsRight);
    drawZones(thumbIsRight);
    showResult(window.Fortune.makeFortune(scores));
  }

  function drawZones(thumbIsRight) {
    const S = PALM_SIZE;
    palmCtx.lineWidth = 2;
    palmCtx.font = '14px sans-serif';
    for (const [key, zone] of Object.entries(window.Palm.ZONES)) {
      const uA = thumbIsRight ? zone.t0 : 1 - zone.t0;
      const uB = thumbIsRight ? zone.t1 : 1 - zone.t1;
      const x = Math.min(uA, uB) * S;
      const w = Math.abs(uB - uA) * S;
      const y = zone.v0 * S;
      const h = (zone.v1 - zone.v0) * S;
      palmCtx.strokeStyle = LINE_COLORS[key];
      palmCtx.strokeRect(x, y, w, h);
      palmCtx.fillStyle = LINE_COLORS[key];
      palmCtx.fillText(zone.name, x + 4, y - 4 < 12 ? y + 14 : y - 4);
    }
  }

  function showResult(fortune) {
    $('fortuneTitle').textContent = fortune.title;
    $('fortuneSummary').textContent = fortune.summary;

    const list = $('fortuneLines');
    list.textContent = '';
    for (const line of fortune.lines) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'line-name';
      name.textContent = line.name;
      const score = document.createElement('span');
      score.className = 'line-score';
      score.textContent = `(${line.score})`;
      li.append(name, score, document.createElement('br'), document.createTextNode(line.text));
      list.appendChild(li);
    }
    showOnly(resultSec);
  }

  startBtn.addEventListener('click', () => {
    startError.hidden = true;
    startBtn.disabled = true;
    startCamera();
  });

  captureBtn.addEventListener('click', () => {
    if (!lastLandmarks) {
      setStatus('手のひら側を、指を広げて映してください');
      return;
    }
    if (!captured) capture(lastLandmarks);
  });

  retryBtn.addEventListener('click', () => {
    startCamera();
  });

  window.addEventListener('pagehide', stopCamera);
})();
