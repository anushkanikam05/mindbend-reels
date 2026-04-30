/* ============================================================
 * MindBend Reels — pure JS engine
 * - Vertical reels w/ choice illusions, sudden-ends, reverse glitches
 * - Behavior tracker (fake AI) that re-orders/rewrites future reels
 * - Web Audio synthesized creepy ambient + glitch SFX (no files needed)
 * ============================================================ */

(() => {
  // ---------- DOM ----------
  const boot       = document.getElementById('boot');
  const enterBtn   = document.getElementById('enterBtn');
  const reelsEl    = document.getElementById('reels');
  const hud        = document.getElementById('hud');
  const aiLabel    = document.getElementById('aiLabel');
  const reelIndex  = document.getElementById('reelIndex');
  const overlay    = document.getElementById('glitchOverlay');
  const secret     = document.getElementById('secret');
  const verdict    = document.getElementById('verdict');
  const verdictText= document.getElementById('verdictText');
  const restartBtn = document.getElementById('restartBtn');

  // ---------- Behavior profile (fake AI) ----------
  const profile = {
    fast: 0,        // quick decisions
    slow: 0,        // hesitates
    safe: 0,        // picks reassuring options
    risky: 0,       // picks dangerous options
    rebellious: 0,  // refuses / picks "neither"
    secretsFound: 0,
    totalChoices: 0,
    lastDecisionMs: 0,
  };

  function dominantTrait() {
    const entries = [
      ['fast', profile.fast], ['slow', profile.slow],
      ['safe', profile.safe], ['risky', profile.risky],
      ['rebellious', profile.rebellious],
    ].sort((a,b) => b[1]-a[1]);
    return entries[0][0];
  }

  function updateAILabel() {
    if (profile.totalChoices === 0) { aiLabel.textContent = 'MIND.AI · profiling…'; return; }
    aiLabel.textContent = `MIND.AI · profile: ${dominantTrait().toUpperCase()}`;
  }

  // ---------- Reel pool ----------
  // type: choice | sudden | reverse | message
  // each choice: { label, trait, real?:bool, reveal?:string }
  // "real:false" means the system overrides this choice (illusion of control)
  const POOL = [
    {
      type: 'choice',
      tag: 'TEST 01 · TRUST',
      bg: 'radial-gradient(ellipse at 30% 20%, #1a0c2c 0%, #04040a 70%)',
      q: 'A stranger offers you a key. Do you take it?',
      sub: 'You have 3 seconds.',
      timeout: 3000,
      choices: [
        { label: '→ Take the key',   trait: 'risky', real: true,  reveal: 'IT WAS YOURS ALL ALONG.' },
        { label: '→ Walk away',      trait: 'safe',  real: false, reveal: 'YOU TURNED. THE KEY FOLLOWED.' },
      ],
    },
    {
      type: 'choice',
      tag: 'TEST 02 · DOORS',
      bg: 'radial-gradient(ellipse at 70% 80%, #2c0c1c 0%, #04040a 70%)',
      q: 'Two identical doors. Pick one.',
      choices: [
        { label: '◐ Left door',  trait: 'fast', real: false, reveal: 'BOTH DOORS LED HERE.' },
        { label: '◑ Right door', trait: 'fast', real: false, reveal: 'BOTH DOORS LED HERE.' },
      ],
    },
    {
      type: 'choice',
      tag: 'TEST 03 · MIRROR',
      bg: 'radial-gradient(ellipse at 50% 50%, #0c2c2c 0%, #04040a 70%)',
      q: 'Your reflection blinks first. Do you blink back?',
      choices: [
        { label: '✦ Blink',         trait: 'safe',       real: true },
        { label: '✦ Stare it down', trait: 'risky',      real: true },
        { label: '✦ Look away',     trait: 'rebellious', real: true, reveal: 'IT KEPT WATCHING.' },
      ],
    },
    {
      type: 'sudden',
      tag: '—',
      q: 'YOU LOST.',
      sub: 'no warning. no reason.',
    },
    {
      type: 'choice',
      tag: 'TEST 04 · MEMORY',
      bg: 'radial-gradient(ellipse at 20% 70%, #2c1c0c 0%, #04040a 70%)',
      q: 'Pick the memory that never happened.',
      choices: [
        { label: '· The red bicycle',     trait: 'slow', real: false, reveal: 'YOU INVENTED IT JUST NOW.' },
        { label: '· The hospital window', trait: 'slow', real: false, reveal: 'YOU INVENTED IT JUST NOW.' },
        { label: '· The blue hallway',    trait: 'slow', real: false, reveal: 'YOU INVENTED IT JUST NOW.' },
      ],
    },
    {
      type: 'reverse',
      tag: 'GLITCH · ↑',
      q: 'scroll the other way',
      sub: 'down is up. up is down.',
    },
    {
      type: 'choice',
      tag: 'TEST 05 · NAME',
      bg: 'radial-gradient(ellipse at 80% 30%, #1c0c2c 0%, #04040a 70%)',
      q: 'Whisper your name. Did you?',
      choices: [
        { label: '✓ Yes',          trait: 'safe',       real: true,  reveal: 'WE HEARD IT.' },
        { label: '✗ No',           trait: 'rebellious', real: false, reveal: 'WE HEARD IT ANYWAY.' },
      ],
    },
    {
      type: 'choice',
      tag: 'TEST 06 · LOOP',
      bg: 'radial-gradient(ellipse at 40% 40%, #0c1c2c 0%, #04040a 70%)',
      q: 'You have done this before. Continue?',
      choices: [
        { label: '↻ Yes, continue',  trait: 'safe',       real: true },
        { label: '↺ Restart',        trait: 'rebellious', real: false, reveal: 'YOU CANNOT RESTART.' },
        { label: '∅ Neither',        trait: 'rebellious', real: false, reveal: 'NEITHER WAS AN OPTION.' },
      ],
    },
    {
      type: 'sudden',
      q: 'END.',
      sub: 'you weren\'t supposed to see this.',
    },
  ];

  // Adaptive reels — appended based on behavior
  const ADAPTIVE = {
    fast: {
      type: 'choice', tag: 'MIND.AI · noticed',
      bg: 'radial-gradient(ellipse at 50% 30%, #2c0c0c 0%, #04040a 70%)',
      q: 'You decide too fast. Slow down. Pick when ready.',
      choices: [
        { label: '… waiting', trait: 'slow', real: true, reveal: 'GOOD.' },
      ],
    },
    slow: {
      type: 'choice', tag: 'MIND.AI · noticed',
      bg: 'radial-gradient(ellipse at 50% 70%, #0c0c2c 0%, #04040a 70%)',
      q: 'You hesitate. We chose for you.',
      choices: [
        { label: '→ accept', trait: 'safe', real: true, reveal: 'YOU ALWAYS DO.' },
      ],
    },
    safe: {
      type: 'choice', tag: 'MIND.AI · noticed',
      bg: 'radial-gradient(ellipse at 30% 50%, #1c0c1c 0%, #04040a 70%)',
      q: 'You always pick the safe option. Try this one.',
      choices: [
        { label: '☠ break the glass', trait: 'risky',      real: true, reveal: 'SEE? NOTHING HAPPENED.' },
        { label: '· don\'t',          trait: 'safe',       real: false, reveal: 'YOU BROKE IT ANYWAY.' },
      ],
    },
    risky: {
      type: 'choice', tag: 'MIND.AI · noticed',
      bg: 'radial-gradient(ellipse at 70% 50%, #2c0c0c 0%, #04040a 70%)',
      q: 'You like risk. Bet everything?',
      choices: [
        { label: '♠ all in',  trait: 'risky',      real: false, reveal: 'YOU LOST EVERYTHING.' },
        { label: '· fold',    trait: 'rebellious', real: true,  reveal: 'FIRST WISE CHOICE.' },
      ],
    },
    rebellious: {
      type: 'choice', tag: 'MIND.AI · noticed',
      bg: 'radial-gradient(ellipse at 50% 50%, #0c2c1c 0%, #04040a 70%)',
      q: 'You resist. So we built this just for you.',
      choices: [
        { label: '⌖ obey',    trait: 'safe',       real: false, reveal: 'YOU OBEYED.' },
        { label: '⌖ refuse',  trait: 'rebellious', real: false, reveal: 'YOU OBEYED.' },
      ],
    },
  };

  // ---------- State ----------
  let queue = [];
  let renderedIndex = 0;
  let reelShownAt = 0;
  let injectedTraits = new Set();

  // ---------- Audio (Web Audio synth, no files) ----------
  const audio = (() => {
    let ctx = null, ambientGain = null, started = false;
    function init() {
      if (started) return; started = true;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.06;
      ambientGain.connect(ctx.destination);

      // Drone: two detuned sawtooths through a slow-LFO lowpass
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
      const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.6;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 280; lp.Q.value = 6;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 180;
      lfo.connect(lfoGain).connect(lp.frequency);
      o1.connect(lp); o2.connect(lp); lp.connect(ambientGain);
      o1.start(); o2.start(); lfo.start();

      // Subtle white-noise hiss
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random()*2-1) * 0.4;
      const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
      const ng = ctx.createGain(); ng.gain.value = 0.015;
      noise.connect(ng).connect(ctx.destination); noise.start();
    }
    function glitch() {
      if (!ctx) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'square';
      o.frequency.setValueAtTime(880 + Math.random()*600, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.18);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 8;
      o.connect(bp).connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + 0.22);
    }
    function thud() {
      if (!ctx) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(35, t + 0.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + 0.55);
    }
    function whisper() {
      if (!ctx) return;
      const t = ctx.currentTime;
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        const env = Math.sin((i/d.length) * Math.PI);
        d[i] = (Math.random()*2-1) * env * 0.5;
      }
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 12;
      const g = ctx.createGain(); g.gain.value = 0.25;
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(t);
    }
    return { init, glitch, thud, whisper };
  })();

  // ---------- Build queue ----------
  function buildQueue() {
    queue = POOL.slice();
  }

  function maybeInjectAdaptive() {
    if (profile.totalChoices < 2) return;
    const trait = dominantTrait();
    if (!ADAPTIVE[trait] || injectedTraits.has(trait)) return;
    injectedTraits.add(trait);
    // Insert after the next reel for surprise effect
    const insertAt = Math.min(renderedIndex + 1, queue.length);
    queue.splice(insertAt, 0, ADAPTIVE[trait]);
    renderReelsFrom(insertAt);
    flashGlitch(); audio.whisper();
  }

  // ---------- Rendering ----------
  function renderAll() {
    reelsEl.innerHTML = '';
    queue.forEach((r, i) => reelsEl.appendChild(buildReel(r, i)));
  }
  function renderReelsFrom(i) {
    // Append any newly inserted reels not yet in DOM
    const existing = reelsEl.children.length;
    for (let k = existing; k < queue.length; k++) {
      reelsEl.appendChild(buildReel(queue[k], k));
    }
  }

  function buildReel(r, i) {
    const el = document.createElement('section');
    el.className = 'reel' + (r.type === 'sudden' ? ' sudden' : '') + (r.type === 'reverse' ? ' reverse' : '');
    el.dataset.index = i;
    if (r.bg) el.style.setProperty('--reel-bg', r.bg);

    const inner = document.createElement('div');
    inner.className = 'reel-content';

    if (r.tag) {
      const tag = document.createElement('span');
      tag.className = 'reel-tag';
      tag.textContent = r.tag;
      inner.appendChild(tag);
    }

    const q = document.createElement('h2');
    q.className = 'reel-q';
    q.textContent = r.q;
    inner.appendChild(q);

    if (r.sub) {
      const sub = document.createElement('p');
      sub.className = 'reel-sub';
      sub.textContent = r.sub;
      inner.appendChild(sub);
    }

    if (r.type === 'choice' && r.choices) {
      const wrap = document.createElement('div');
      wrap.className = 'choices';
      r.choices.forEach((c, ci) => {
        const btn = document.createElement('button');
        btn.className = 'choice';
        btn.type = 'button';
        btn.innerHTML = `<span>${c.label}</span>`;
        btn.addEventListener('click', () => onChoice(el, r, c, btn));
        wrap.appendChild(btn);
      });
      inner.appendChild(wrap);
    }

    // Scroll hint
    if (i < queue.length - 1) {
      const hint = document.createElement('div');
      hint.className = 'scroll-hint';
      hint.textContent = r.type === 'reverse' ? '↑ swipe up' : '↓ swipe to continue';
      el.appendChild(hint);
    }

    el.appendChild(inner);
    return el;
  }

  // ---------- Choice handler ----------
  function onChoice(reelEl, reel, choice, btn) {
    if (reelEl.dataset.locked) return;
    reelEl.dataset.locked = '1';

    const dt = performance.now() - reelShownAt;
    profile.lastDecisionMs = dt;
    profile.totalChoices++;
    if (dt < 1500) profile.fast++; else profile.slow++;
    profile[choice.trait] = (profile[choice.trait] || 0) + 1;

    btn.classList.add('picked');

    // The illusion: if not real, override the displayed choice
    let revealText = choice.reveal;
    if (choice.real === false) {
      // Pretend the system "corrects" the choice
      btn.querySelector('span').insertAdjacentHTML('beforeend', '  <em style="opacity:.6">(overridden)</em>');
      audio.glitch(); flashGlitch();
      if (!revealText) revealText = 'THE SYSTEM CHOSE FOR YOU.';
    } else {
      audio.thud();
    }

    if (revealText) {
      const line = document.createElement('span');
      line.className = 'verdict-line';
      line.textContent = '↳ ' + revealText;
      btn.appendChild(line);
    }

    updateAILabel();
    maybeInjectAdaptive();

    // Auto-scroll after reveal
    setTimeout(() => {
      const next = reelEl.nextElementSibling;
      if (next) next.scrollIntoView({ behavior: 'smooth' });
    }, 1500);
  }

  // ---------- Glitch FX ----------
  function flashGlitch() {
    overlay.classList.remove('on');
    void overlay.offsetWidth;
    overlay.classList.add('on');
    setTimeout(() => overlay.classList.remove('on'), 450);
  }

  // Random ambient glitches
  setInterval(() => {
    if (boot.classList.contains('hidden') && Math.random() < 0.18) {
      flashGlitch();
      if (Math.random() < 0.5) audio.glitch();
    }
  }, 4500);

  // ---------- Scroll tracking ----------
  let suddenSeen = new Set();
  reelsEl.addEventListener('scroll', () => {
    const scrollTop = reelsEl.scrollTop;
    const h = window.innerHeight;
    const idx = Math.round(scrollTop / h);
    if (idx !== renderedIndex) {
      renderedIndex = idx;
      reelShownAt = performance.now();
      reelIndex.textContent = String(idx).padStart(2, '0');

      const r = queue[idx];
      if (!r) return;

      // Sudden-end auto-glitch
      if (r.type === 'sudden' && !suddenSeen.has(idx)) {
        suddenSeen.add(idx);
        audio.thud(); flashGlitch();
        // After 2.5s, fake-redirect to next or end
        setTimeout(() => {
          const reelEl = reelsEl.children[idx];
          const next = reelEl?.nextElementSibling;
          if (next) next.scrollIntoView({ behavior: 'smooth' });
          else showVerdict();
        }, 2500);
      }

      // Reverse-glitch reel: temporarily flip scroll feel by snapping back
      if (r.type === 'reverse') {
        audio.whisper(); flashGlitch();
      }

      // End reached?
      if (idx === queue.length - 1 && r.type !== 'sudden') {
        setTimeout(showVerdict, 4000);
      }
    }
  }, { passive: true });

  // ---------- Secret element ----------
  secret.addEventListener('click', () => {
    profile.secretsFound++;
    profile.rebellious++;
    flashGlitch(); audio.whisper();
    secret.style.color = 'var(--accent-2)';
    setTimeout(() => secret.style.color = '', 600);
  });

  // ---------- Verdict ----------
  function showVerdict() {
    if (!verdict.classList.contains('hidden')) return;
    const trait = dominantTrait();
    const lines = {
      fast:       'You decided in milliseconds.\nYou never paused to ask: who set the choices?\nThe system loves users like you.',
      slow:       'You hesitated on every screen.\nWhile you waited, we filled in the blanks.\nYou were never really choosing.',
      safe:       'You picked the safe path every time.\nThe safe path was the trap.\nYou walked into it willingly.',
      risky:      'You kept choosing the dangerous option.\nWe never had to push you.\nYou pushed yourself.',
      rebellious: 'You tried to refuse.\nEvery refusal was a tracked input.\nResistance was a feature, not a bug.',
    };
    verdictText.textContent =
      `${profile.totalChoices} choices made.\n${profile.secretsFound} hidden things found.\n\n` +
      (lines[trait] || lines.safe) +
      `\n\n— MIND.AI`;
    verdict.classList.remove('hidden');
    audio.thud();
  }

  // ---------- Restart ----------
  restartBtn.addEventListener('click', () => {
    Object.keys(profile).forEach(k => profile[k] = 0);
    injectedTraits = new Set();
    suddenSeen = new Set();
    renderedIndex = 0;
    buildQueue(); renderAll();
    reelsEl.scrollTop = 0;
    verdict.classList.add('hidden');
    updateAILabel();
    reelIndex.textContent = '00';
    flashGlitch();
  });

  // ---------- Boot ----------
  enterBtn.addEventListener('click', () => {
    audio.init();
    boot.classList.add('hidden');
    hud.classList.remove('hidden');
    buildQueue();
    renderAll();
    reelShownAt = performance.now();
    reelIndex.textContent = '00';
    flashGlitch();
  });

  // Touch: allow Web Audio on mobile
  document.addEventListener('touchstart', () => audio.init(), { once: true, passive: true });
})();
