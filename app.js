/* ============================================================
   LUNA — THE TRANSCRIBER  |  app.js
   Fixes:
   - Mobile text duplication (track processed result index)
   - Faster response (no-lag interim display)
   - Stable restart without re-firing old finals
   ============================================================ */

/* ── ELEMENTS ── */
const micBtn         = document.getElementById('micBtn');
const orbitWrap      = document.getElementById('orbitWrap');
const wave           = document.getElementById('wave');
const statusTxt      = document.getElementById('statusTxt');
const liveDot        = document.getElementById('liveDot');
const cardLabel      = document.getElementById('cardLabel');
const transcriptBody = document.getElementById('transcriptBody');
const ph             = document.getElementById('ph');
const wordCountEl    = document.getElementById('wordCount');
const copyBtn        = document.getElementById('copyBtn');
const clearBtn       = document.getElementById('clearBtn');
const toastEl        = document.getElementById('toast');
const unsupportedEl  = document.getElementById('unsupported');

/* ── BROWSER / DEVICE ── */
const SR       = window.SpeechRecognition || window.webkitSpeechRecognition;
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const isIOS    = /iPhone|iPad|iPod/i.test(navigator.userAgent);

/* ── STATE ── */
let isListening    = false;
let finalText      = '';      // committed, non-repeating text
let interimText    = '';
let recognition    = null;
let restartTimer   = null;
let isRestarting   = false;
let lastResultIdx  = 0;       // tracks processed result index to avoid duplication

if (!SR) {
  unsupportedEl.style.display = 'block';
  micBtn.disabled      = true;
  micBtn.style.opacity = '0.3';
  micBtn.style.cursor  = 'not-allowed';
} else {
  buildRecognition();
}

/* ══════════════════════════════════════════════════════════
   RECOGNITION SETUP
   ══════════════════════════════════════════════════════════ */
function buildRecognition() {
  if (recognition) {
    recognition.onstart  = null;
    recognition.onresult = null;
    recognition.onerror  = null;
    recognition.onend    = null;
    try { recognition.abort(); } catch (e) {}
  }

  recognition = new SR();

  // iOS Safari doesn't support continuous well — use single-shot + auto restart
  // Desktop + Android → continuous for speed
  recognition.continuous     = !isIOS;
  recognition.interimResults = true;
  recognition.lang           = navigator.language || 'en-US';
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    isRestarting  = false;
    // Reset result index on each fresh start so old finals aren't re-read
    lastResultIdx = 0;
  };

  recognition.onresult = (e) => {
    let interim = '';

    // Only process results we haven't seen yet
    const startFrom = Math.max(e.resultIndex, lastResultIdx);

    for (let i = startFrom; i < e.results.length; i++) {
      const transcript = e.results[i][0].transcript;
      if (e.results[i].isFinal) {
        // Deduplicate: don't add if finalText already ends with this
        const trimmed = transcript.trim();
        if (trimmed && !finalText.trimEnd().endsWith(trimmed)) {
          finalText += trimmed + ' ';
        }
        lastResultIdx = i + 1; // mark as processed
      } else {
        interim += transcript;
      }
    }

    interimText = interim;
    render();
  };

  recognition.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'permission-denied') {
      showToast('MIC ACCESS DENIED — CHECK BROWSER SETTINGS');
      hardStop();
    } else if (e.error === 'no-speech') {
      // harmless — onend will fire and we restart
    } else if (e.error === 'aborted') {
      // our own abort — ignore
    } else {
      if (isListening && !isRestarting) scheduleRestart();
    }
  };

  recognition.onend = () => {
    interimText = ''; // clear any dangling interim on end
    render();
    if (isListening && !isRestarting) scheduleRestart();
  };
}

function scheduleRestart() {
  isRestarting = true;
  clearTimeout(restartTimer);
  // Short delay prevents rapid-fire restart loops
  restartTimer = setTimeout(() => {
    if (!isListening) return;
    // Don't rebuild on mobile — just restart same instance to keep resultIndex sane
    // On desktop rebuild for reliability
    if (!isMobile) buildRecognition();
    try {
      recognition.start();
    } catch (e) {
      // If start() throws (already started), ignore
      isRestarting = false;
    }
  }, isMobile ? 300 : 120);
}

/* ══════════════════════════════════════════════════════════
   START / STOP
   ══════════════════════════════════════════════════════════ */
function startListening() {
  buildRecognition(); // fresh instance every new session
  finalText    = finalText; // preserve existing text
  interimText  = '';
  lastResultIdx = 0;
  isListening  = true;

  try {
    recognition.start();
  } catch (e) {
    showToast('COULD NOT START MIC — TRY AGAIN');
    isListening = false;
    return;
  }

  micBtn.classList.add('active');
  orbitWrap.classList.add('active');
  wave.classList.add('active');
  statusTxt.textContent = 'LISTENING...';
  statusTxt.classList.add('live');
  liveDot.classList.add('on');
  cardLabel.textContent = 'LIVE TRANSCRIPT';
}

function stopListening() {
  isListening  = false;
  isRestarting = false;
  clearTimeout(restartTimer);
  interimText  = '';

  try { recognition && recognition.stop(); } catch (e) {}

  micBtn.classList.remove('active');
  orbitWrap.classList.remove('active');
  wave.classList.remove('active');
  statusTxt.textContent = 'TAP TO SPEAK';
  statusTxt.classList.remove('live');
  liveDot.classList.remove('on');
  cardLabel.textContent = 'TRANSCRIPT';
  render();
}

function hardStop() {
  isListening  = false;
  isRestarting = false;
  clearTimeout(restartTimer);
  interimText  = '';
  try { recognition && recognition.abort(); } catch (e) {}
  micBtn.classList.remove('active');
  orbitWrap.classList.remove('active');
  wave.classList.remove('active');
  statusTxt.textContent = 'TAP TO SPEAK';
  statusTxt.classList.remove('live');
  liveDot.classList.remove('on');
  cardLabel.textContent = 'TRANSCRIPT';
  render();
}

/* ── MIC BUTTON ── */
let tapping = false;
micBtn.addEventListener('touchend', (e) => {
  e.preventDefault();
  if (tapping) return;
  tapping = true;
  setTimeout(() => tapping = false, 400);
  if (!SR) return;
  isListening ? stopListening() : startListening();
}, { passive: false });

micBtn.addEventListener('click', (e) => {
  if (tapping) return; // already handled by touchend
  if (!SR) return;
  isListening ? stopListening() : startListening();
});

/* ══════════════════════════════════════════════════════════
   RENDER
   ══════════════════════════════════════════════════════════ */
function render() {
  const hasContent = finalText.trim() || interimText;
  if (hasContent) {
    ph.style.display = 'none';
    transcriptBody.innerHTML =
      finalText +
      (interimText
        ? `<span class="interim-text">${interimText}</span>`
        : '');
    const words = finalText.trim().split(/\s+/).filter(Boolean).length;
    wordCountEl.textContent = words ? `${words} WORD${words === 1 ? '' : 'S'}` : '';
  } else {
    transcriptBody.innerHTML = '';
    transcriptBody.appendChild(ph);
    ph.style.display = '';
    wordCountEl.textContent = '';
  }
}

/* ══════════════════════════════════════════════════════════
   COPY
   ══════════════════════════════════════════════════════════ */
copyBtn.addEventListener('click', () => {
  const text = finalText.trim();
  if (!text) { showToast('NOTHING TO COPY YET'); return; }

  const onSuccess = () => {
    copyBtn.classList.add('copied');
    copyBtn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none">
        <polyline points="20 6 9 17 4 12"
                  stroke="currentColor" stroke-width="1.8"
                  stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      COPIED`;
    showToast('COPIED TO CLIPBOARD');
    setTimeout(() => {
      copyBtn.classList.remove('copied');
      copyBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none">
          <rect x="9" y="9" width="13" height="13" rx="2"
                stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
                stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        COPY TEXT`;
    }, 2500);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
      fallbackCopy(text); onSuccess();
    });
  } else {
    fallbackCopy(text); onSuccess();
  }
});

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0;';
  document.body.appendChild(ta);
  ta.focus(); ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
}

/* ── CLEAR ── */
clearBtn.addEventListener('click', () => {
  finalText   = '';
  interimText = '';
  render();
  showToast('TRANSCRIPT CLEARED');
});

/* ── TOAST ── */
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove('show'), 2500);
}

/* ══════════════════════════════════════════════════════════
   STAR FIELD CANVAS
   ══════════════════════════════════════════════════════════ */
const canvas = document.getElementById('spaceCanvas');
const ctx    = canvas.getContext('2d');
let stars = [], shootingStars = [];

function resizeCanvas() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
}

function createStars(count) {
  stars = [];
  for (let i = 0; i < count; i++) {
    const sz = Math.random();
    stars.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: sz < 0.6 ? 0.4 : sz < 0.85 ? 0.8 : 1.4,
      o: 0.2 + Math.random() * 0.8,
      ts: 0.003 + Math.random() * 0.009,
      td: Math.random() > 0.5 ? 1 : -1,
      hue: Math.random() > 0.85
        ? (Math.random() > 0.5 ? '210,160,255' : '180,220,255')
        : '255,255,255',
    });
  }
}

function spawnShootingStar() {
  if (shootingStars.length >= 2) return;
  shootingStars.push({
    x:  Math.random() * canvas.width * 0.7,
    y:  Math.random() * canvas.height * 0.4,
    vx: 3 + Math.random() * 4,
    vy: 1.5 + Math.random() * 2,
    len: 80 + Math.random() * 80,
    alpha: 1,
    fade: 0.014 + Math.random() * 0.008,
  });
}

function drawFrame() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  stars.forEach(s => {
    s.o += s.ts * s.td;
    if (s.o >= 1)   { s.o = 1;   s.td = -1; }
    if (s.o <= 0.1) { s.o = 0.1; s.td =  1; }
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${s.hue},${s.o})`;
    ctx.fill();
  });

  shootingStars.forEach((ss, i) => {
    const g = ctx.createLinearGradient(ss.x, ss.y, ss.x - ss.len, ss.y - ss.len * 0.4);
    g.addColorStop(0, `rgba(220,200,255,${ss.alpha})`);
    g.addColorStop(1, `rgba(220,200,255,0)`);
    ctx.beginPath();
    ctx.moveTo(ss.x, ss.y);
    ctx.lineTo(ss.x - ss.len, ss.y - ss.len * 0.4);
    ctx.strokeStyle = g;
    ctx.lineWidth   = 1.5;
    ctx.stroke();
    ss.x += ss.vx; ss.y += ss.vy; ss.alpha -= ss.fade;
    if (ss.alpha <= 0) shootingStars.splice(i, 1);
  });

  requestAnimationFrame(drawFrame);
}

setInterval(spawnShootingStar, 4000);
resizeCanvas();
createStars(260);
drawFrame();
window.addEventListener('resize', () => { resizeCanvas(); createStars(260); });