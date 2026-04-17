// ══════════════════════════════════════════════════════════════════════════════
// GAMES.JS  —  Gloomy Dark Laboratory Games Core
// ══════════════════════════════════════════════════════════════════════════════

(function initGames() {
  document.addEventListener('DOMContentLoaded', () => {

    function el(id) { return document.getElementById(id); }

    // ── DFS/BFS NPDA Evaluator ────────────────────────────────────────────────
    // Uses BFS over all non-deterministic branches to find if ANY path accepts.
    function findAcceptingPath(pdaInstance, inputStr, maxDepth = 10000) {
      pdaInstance.load(inputStr);
      let queue = [pdaInstance.getSnapshot()];
      let depth = 0;

      while (queue.length > 0 && depth++ < maxDepth) {
        const snap = queue.shift();
        pdaInstance.loadSnapshot(snap);

        const opts = pdaInstance.getOptions();

        if (opts.length === 0) {
          // Use the engine's own acceptance check (respects finalState vs emptyStack)
          if (pdaInstance._checkAcceptance()) return true;
          continue;
        }

        for (const t of opts) {
          pdaInstance.loadSnapshot(snap);
          pdaInstance.step(t.id);
          if (pdaInstance.status === 'accepted') return true;
          if (pdaInstance.status === 'running') {
            queue.push(pdaInstance.getSnapshot());
          }
        }
      }
      return false;
    }

    // ── Pre-build PDA instances for games ─────────────────────────────────────
    function buildAnbnPDA() {
      const pda = new PDA();
      pda.addState('q0', 'q₀', 0, 0, true,  false);
      pda.addState('q1', 'q₁', 0, 0, false, false);
      pda.addState('q2', 'q₂', 0, 0, false, false);
      pda.addState('q3', 'q₃', 0, 0, false, true);
      pda.addTransition('q0', 'q1', '',  '$', '$');
      pda.addTransition('q1', 'q1', 'a', 'ε', 'A');
      pda.addTransition('q1', 'q2', 'b', 'A', 'ε');
      pda.addTransition('q2', 'q2', 'b', 'A', 'ε');
      pda.addTransition('q2', 'q3', '',  '$', '$');
      return pda;
    }

    function buildPalindromePDA() {
      // Accepts ALL palindromes (odd & even length) over alphabet {a, b, c}
      // via NPDA non-deterministic midpoint guess.
      const pda = new PDA();
      pda.addState('q0', 'q₀', 0, 0, true,  false);
      pda.addState('q1', 'q₁', 0, 0, false, false);
      pda.addState('q2', 'q₂', 0, 0, false, false);
      pda.addState('q3', 'q₃', 0, 0, false, true);
      pda.addTransition('q0', 'q1', '',  '$', '$');
      // Push phase — push symbol onto stack
      pda.addTransition('q1', 'q1', 'a', 'ε', 'A');
      pda.addTransition('q1', 'q1', 'b', 'ε', 'B');
      pda.addTransition('q1', 'q1', 'c', 'ε', 'C');
      // Even-palindrome midpoint: ε-transition to pop phase
      pda.addTransition('q1', 'q2', '',  'ε', 'ε');
      // Odd-palindrome midpoint: consume middle character without touching stack
      pda.addTransition('q1', 'q2', 'a', 'ε', 'ε');
      pda.addTransition('q1', 'q2', 'b', 'ε', 'ε');
      pda.addTransition('q1', 'q2', 'c', 'ε', 'ε');
      // Pop phase — match and pop
      pda.addTransition('q2', 'q2', 'a', 'A', 'ε');
      pda.addTransition('q2', 'q2', 'b', 'B', 'ε');
      pda.addTransition('q2', 'q2', 'c', 'C', 'ε');
      pda.addTransition('q2', 'q3', '',  '$', '$');
      return pda;
    }

    // ── Rules Modal ────────────────────────────────────────────────────────────
    const RULES = {
      submarine: {
        title: '🤿 Mission Briefing: Submarine',
        rules: [
          'You are piloting a deep-sea submersible using an aⁿbⁿ PDA.',
          'Action "a": Take on ballast. This pushes "A" onto the stack, causing the sub to dive deeper.',
          'Action "b": Release ballast. This pops "A" from the stack, causing the sub to rise.',
          'Goal: Maintain structural integrity and return to the surface with an empty stack.',
          'Warning: Unbalanced ballast or bottoming out will cause a lethal hull breach.'
        ]
      },
      blackhole: {
        title: '🚀 Mission Briefing: Event Horizon',
        rules: [
          'You are trapped in orbit around a singularity.',
          'To escape, your flight computer must verify a palindrome over {a, b, c} — odd or even length.',
          'Examples: "aba", "abba", "abcba", "abccba" all qualify.',
          'The NPDA non-deterministically guesses the midpoint of the string.',
          'Success: The ship engages warp speed and escapes the black hole.',
          'Failure: The string is rejected. The ship is pulled past the event horizon.'
        ]
      },
      ghost_vision: {
        title: '🧠 Mission Briefing: Ghost Vision',
        rules: [
          'This is a visualizer for the internal processing of a Non-Deterministic PDA.',
          'It connects directly to the core state-machine rendering engine.',
          'Input symbols travel as data packets processed by the palindrome PDA.',
          'Every non-deterministic choice spawns a parallel "Ghost Path".',
          'This tool dynamically explores all branches for palindromes automatically.'
        ]
      }
    };

    function openRulesModal(gameKey) {
      const r = RULES[gameKey];
      if (!r) return;
      el('gm-modal-title').textContent = r.title;
      el('gm-modal-body').innerHTML = r.rules.map(rule =>
        `<div class="gm-rule-item"><span class="gm-rule-dot"></span>${rule}</div>`
      ).join('');
      el('gm-modal').classList.add('open');
    }

    document.querySelectorAll('.gm-rules-btn').forEach(btn => {
      btn.addEventListener('click', e => { e.stopPropagation(); openRulesModal(btn.dataset.game); });
    });
    el('gm-modal-close')?.addEventListener('click', () => el('gm-modal').classList.remove('open'));

    // ── Game card click → open game ────────────────────────────────────────────
    document.querySelectorAll('.gm-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('.gm-rules-btn')) return;
        openGame(card.dataset.game);
      });
    });

    function openGame(gameKey) {
      el('gm-lobby').style.display = 'none';
      el('gm-arena').classList.add('immersive-active');
      el('gm-back-btn').classList.add('show-btn');
      document.body.classList.add('gm-game-active');
      el('tab-games').classList.add('gm-game-active');
      if (window._gmTimer) clearInterval(window._gmTimer);
      if (gameKey === 'submarine')   initSubmarine();
      if (gameKey === 'blackhole')   initBlackHole();
      if (gameKey === 'ghost_vision') initGhostVision();
    }

    el('gm-back-btn')?.addEventListener('click', () => {
      el('gm-lobby').style.display = '';
      el('gm-arena').classList.remove('immersive-active');
      el('gm-back-btn').classList.remove('show-btn');
      el('gm-arena').innerHTML = '';
      document.body.classList.remove('gm-game-active');
      el('tab-games').classList.remove('gm-game-active');
      if (window._gmTimer) clearInterval(window._gmTimer);
      if (window._gvRenderer) {
        cancelAnimationFrame(window._gvRenderer._animId);
        window._gvRenderer = null;
      }
      document.body.classList.remove('gm-hull-breach');
    });

    // ════════════════════════════════════════════════════════════════════════════
    // GAME 1: SUBMARINE EXPLORATION (aⁿbⁿ)
    // ════════════════════════════════════════════════════════════════════════════
    function initSubmarine() {
      const arena = el('gm-arena');
      arena.innerHTML = `
        <div class="gm-sub-wrap">
          <div class="gm-sub-header">
            <div class="gm-sub-title">Submarine Exploration</div>
            <div class="gm-sub-sub">Language: aⁿbⁿ &nbsp;|&nbsp; Depth Log</div>
          </div>

          <div class="gm-sub-sea-container" id="sub-sea">
            <div class="gm-sea-fish">🐟 🐠 🐡</div>
            <div class="gm-sea-grass"></div>
            <div class="gm-sub-depth-marker" id="sub-depth">0m</div>

            <!-- SVG Submarine (no external image required) -->
            <div class="gm-sub-vehicle" id="sub-vehicle" style="top:80px;">
              <svg viewBox="0 0 120 60" width="170" height="85" xmlns="http://www.w3.org/2000/svg">
                <!-- Hull -->
                <ellipse cx="60" cy="36" rx="52" ry="20" fill="#1a3a2a" stroke="#39ff14" stroke-width="1.5"/>
                <!-- Conning tower -->
                <rect x="48" y="14" width="24" height="22" rx="4" fill="#0f2518" stroke="#39ff14" stroke-width="1.2"/>
                <!-- Periscope -->
                <rect x="57" y="4" width="4" height="12" rx="1" fill="#39ff14"/>
                <rect x="55" y="4" width="8" height="3" rx="1" fill="#39ff14"/>
                <!-- Propeller -->
                <ellipse cx="111" cy="36" rx="5" ry="12" fill="none" stroke="#39ff14" stroke-width="1.5" opacity="0.7"/>
                <!-- Porthole 1 -->
                <circle cx="72" cy="36" r="7" fill="none" stroke="#39ff14" stroke-width="1.5"/>
                <circle cx="72" cy="36" r="4" fill="#39ff1440"/>
                <!-- Porthole 2 -->
                <circle cx="52" cy="36" r="5" fill="none" stroke="#39ff14" stroke-width="1"/>
                <circle cx="52" cy="36" r="2.5" fill="#39ff1430"/>
                <!-- Engine glow -->
                <ellipse cx="14" cy="36" rx="8" ry="6" fill="#39ff1460"/>
                <!-- Detail lines on hull -->
                <line x1="30" y1="28" x2="90" y2="28" stroke="#39ff1425" stroke-width="1"/>
                <line x1="30" y1="44" x2="90" y2="44" stroke="#39ff1425" stroke-width="1"/>
              </svg>
            </div>

            <div class="gm-sonar" id="sub-sonar"></div>

            <!-- DIVE SEQUENCE BOX — LEFT SIDE -->
            <div class="gm-sub-controls" id="sub-controls">
              <div class="gm-input-group" style="margin:0">
                <label class="gm-input-label">Dive Sequence (a=dive, b=rise)</label>
                <input type="text" id="sub-input" class="gm-text-input" value="aaabbb" style="width:200px;letter-spacing:3px"/>
              </div>
              <button class="gm-btn-primary" id="sub-start">▶ Execute Dive</button>

              <div class="gm-input-group" style="margin:0">
                <label class="gm-input-label">PDA Stack</label>
                <div class="gm-stack" id="sub-stack">
                  <div class="gm-stack-cell bottom">$</div>
                </div>
              </div>

              <div class="gm-input-group" style="margin:0">
                <label class="gm-input-label">System Status</label>
                <div class="gm-status-badge" id="sub-status">AWAITING SEQUENCE</div>
              </div>
            </div>
          </div>
        </div>

        <!-- EXTRAVAGANT RESULT OVERLAY -->
        <div class="gm-sub-result-overlay" id="sub-result-overlay" style="display:none">
          <div class="gm-sub-result-box" id="sub-result-box">
            <div class="gm-sub-result-icon" id="sub-result-icon"></div>
            <div class="gm-sub-result-title" id="sub-result-title"></div>
            <div class="gm-sub-result-msg" id="sub-result-msg"></div>
            <button class="gm-sub-result-btn" id="sub-result-retry">↩ Try Again</button>
          </div>
        </div>
      `;
      el('sub-start').addEventListener('click', runSubmarinePDA);
      el('sub-result-retry')?.addEventListener('click', () => {
        el('sub-result-overlay').style.display = 'none';
        document.body.classList.remove('gm-hull-breach');
        el('sub-sea').classList.remove('gm-screen-shake');
      });

      // Spawn persistent bubbles in the sea
      function spawnBubbles() {
        const sea = el('sub-sea');
        if (!sea) return;
        for (let i = 0; i < 18; i++) {
          const b = document.createElement('div');
          b.className = 'gm-sub-bubble';
          const size = 4 + Math.random() * 14;
          const dur = 3 + Math.random() * 5;
          const delay = Math.random() * 6;
          const drift = (Math.random() - 0.5) * 40;
          const leftPct = 10 + Math.random() * 80;
          b.style.cssText = `
            width: ${size}px; height: ${size}px;
            left: ${leftPct}%;
            bottom: ${Math.random() * 60}px;
            --dur: ${dur}s;
            --delay: ${delay}s;
            --drift: ${drift}px;
          `;
          sea.appendChild(b);
        }
      }
      spawnBubbles();
    }

    function runSubmarinePDA() {
      if (window._gmTimer) clearInterval(window._gmTimer);
      document.body.classList.remove('gm-hull-breach');
      el('sub-result-overlay').style.display = 'none';
      const seaEl = el('sub-sea');

      // Validate: submarine only accepts 'a' and 'b'
      const inputVal = el('sub-input').value;
      if (/[^abAB\s]/.test(inputVal)) {
        el('sub-status').textContent = 'ONLY a AND b ARE VALID COMMANDS!';
        el('sub-status').className = 'gm-status-badge rejected';
        return;
      }
      const raw = inputVal.toLowerCase().replace(/[^ab]/g, '');
      if (!raw) { el('sub-status').textContent = 'ENTER A SEQUENCE FIRST'; return; }

      if (seaEl) {
        seaEl.classList.remove('gm-screen-shake');
        // Pre-expand the full ocean depth based on max dives in this input
        const maxAs = raw.split('').filter(c => c === 'a').length;
        const maxVisualY = 80 + maxAs * 55;
        seaEl.style.height = (maxVisualY + 400) + 'px';
        // Pre-place depth flavor text markers
        seaEl.querySelectorAll('.gm-sub-flavor').forEach(f => f.remove());
        const flavors = [
          { y: 0.15,  msg: '🌊 The surface shimmers above... dive deep, Captain.' },
          { y: 0.30,  msg: '🐠 Mid waters — the crew is counting on you!' },
          { y: 0.50,  msg: '🌑 The abyss begins here. Maintain stack integrity.' },
          { y: 0.65,  msg: '💀 Few subs return from this depth. You\'ve got this.' },
          { y: 0.80,  msg: '🔱 The pressure is immense. Ballast must balance.' },
          { y: 0.92,  msg: '✨ Almost at the bottom. Release the ballast... now!' },
        ];
        const totalH = maxVisualY + 400;
        flavors.forEach(f => {
          const div = document.createElement('div');
          div.className = 'gm-sub-flavor';
          div.textContent = f.msg;
          div.style.top = Math.round(f.y * totalH) + 'px';
          seaEl.appendChild(div);
        });
      }

      const pda = buildAnbnPDA();
      pda.load(raw);

      el('sub-status').textContent = 'DIVING...';
      el('sub-status').className = 'gm-status-badge';

      // Remove old animals
      document.querySelectorAll('.gm-sea-animal').forEach(a => a.remove());
      // Scroll arena back to top for fresh dive
      const arenaStart = el('gm-arena');
      if (arenaStart) arenaStart.scrollTo({ top: 0, behavior: 'smooth' });

      window._gmTimer = setInterval(() => {
        if (pda.status !== 'running') {
          clearInterval(window._gmTimer);
          finishSubmarinePDA(pda);
          return;
        }

        pda.step();

        // Render stack (column, top-to-bottom = stack top first)
        const stackEl = el('sub-stack');
        if (stackEl) {
          stackEl.innerHTML = '';
          const stackArr = [...pda.stack];
          for (let i = stackArr.length - 1; i >= 0; i--) {
            const cell = document.createElement('div');
            cell.className = 'gm-stack-cell' +
              (i === stackArr.length - 1 ? ' top' : '') +
              (i === 0 ? ' bottom' : '');
            cell.textContent = stackArr[i];
            stackEl.appendChild(cell);
          }
        }

        // Depth = stack height in metres
        const depth = Math.max(0, (pda.stack.length - 1) * 40); // exclude $ sentinel
        if (el('sub-depth')) el('sub-depth').textContent = depth + 'm';

        // Sub position: unbounded — grows with depth so page can scroll
        const visualY = 80 + (pda.stack.length - 1) * 55;
        const vehicleEl = el('sub-vehicle');
        if (vehicleEl) vehicleEl.style.top = visualY + 'px';

        // Expand sea container height to fit the submarine
        const needed = visualY + 300;
        if (seaEl && needed > seaEl.offsetHeight) {
          seaEl.style.height = needed + 'px';
        }

        // Auto-scroll the arena so submarine stays roughly in view
        const arena = el('gm-arena');
        if (arena) {
          const targetScroll = visualY - window.innerHeight * 0.42;
          if (targetScroll > arena.scrollTop) {
            arena.scrollTo({ top: targetScroll, behavior: 'smooth' });
          }
        }


        // Progressive sea darkness: get darker the deeper we go
        const depthProgress = Math.min(1, depth / 400);
        const topR = Math.round(10 * (1 - depthProgress));
        const topG = Math.round(25 * (1 - depthProgress));
        const topB = Math.round(47 * (1 - depthProgress));
        const botR = Math.round(2  * (1 - depthProgress * 0.9));
        const botG = Math.round(12 * (1 - depthProgress * 0.9));
        const botB = Math.round(27 * (1 - depthProgress * 0.9));
        if (seaEl) seaEl.style.background =
          `linear-gradient(180deg, rgb(${topR},${topG},${topB}) 0%, rgb(${botR},${botG},${botB}) 100%)`;

        // Sonar pulse
        const sonarEl = el('sub-sonar');
        if (sonarEl && depth > 0) {
          sonarEl.style.top = (visualY + 40) + 'px';
          sonarEl.style.animation = 'none';
          void sonarEl.offsetWidth;
          sonarEl.style.animation = 'gm-sonar-pulse 1s ease-out';
        }

        // Random sea critters
        if (depth >= 120 && Math.random() > 0.7 && !el('gm-animal-1')) spawnAnimal('gm-animal-1', '🦑', visualY + 50);
        else if (depth >= 200 && Math.random() > 0.8 && !el('gm-animal-2')) spawnAnimal('gm-animal-2', '🐙', visualY - 60);
      }, 750);
    }

    function spawnAnimal(id, emoji, top) {
      const wrap = document.createElement('div');
      wrap.id = id;
      wrap.className = 'gm-sea-animal';
      wrap.textContent = emoji;
      wrap.style.top = Math.max(30, top) + 'px';
      wrap.style.left = '100%';
      const sea = el('sub-sea');
      if (sea) sea.appendChild(wrap);
      setTimeout(() => { wrap.classList.add('visible'); wrap.style.transform = 'translateX(-120vw)'; }, 50);
    }

    function finishSubmarinePDA(pda) {
      const overlay = el('sub-result-overlay');
      const box = el('sub-result-box');
      const icon = el('sub-result-icon');
      const title = el('sub-result-title');
      const msg = el('sub-result-msg');

      if (pda.status === 'accepted') {
        el('sub-status').textContent = 'SURFACED. MISSION SUCCESS.';
        el('sub-status').className = 'gm-status-badge accepted';
        const v = el('sub-vehicle');
        if (v) v.style.top = '80px';
        // Scroll back to top so user sees submarine surface
        const arenaEl = el('gm-arena');
        if (arenaEl) arenaEl.scrollTo({ top: 0, behavior: 'smooth' });

        // Extravagant success overlay
        box.className = 'gm-sub-result-box accepted';
        icon.textContent = '🏆';
        title.textContent = 'MISSION SUCCESS';
        msg.textContent = 'Perfect ballast control. The submersible has surfaced safely.';
        overlay.style.display = 'flex';
        box.style.animation = 'gm-result-pop 0.6s cubic-bezier(.34,1.56,.64,1)';
      } else {
        el('sub-status').textContent = 'CRITICAL FAILURE. HULL BREACH.';
        el('sub-status').className = 'gm-status-badge rejected';
        const sea = el('sub-sea');
        if (sea) sea.classList.add('gm-screen-shake');
        document.body.classList.add('gm-hull-breach');

        // Extravagant failure overlay (delayed for shake effect)
        setTimeout(() => {
          box.className = 'gm-sub-result-box rejected';
          icon.textContent = '💀';
          title.textContent = 'HULL BREACH';
          msg.textContent = 'Critical structural failure. The submersible has been crushed by pressure.';
          overlay.style.display = 'flex';
          box.style.animation = 'gm-result-pop 0.6s cubic-bezier(.34,1.56,.64,1)';
        }, 600);
      }
    }

    // ════════════════════════════════════════════════════════════════════════════
    // GAME 2: BLACK HOLE VOYAGE (wwᴿ palindrome)
    // ════════════════════════════════════════════════════════════════════════════
    function initBlackHole() {
      const arena = el('gm-arena');
      arena.innerHTML = `
        <div class="gm-bh-wrap" id="bh-space">
          <div class="gm-bh-header">
            <div class="gm-bh-title">Black Hole Voyage</div>
            <div class="gm-bh-sub">Language: wwᴿ &nbsp;|&nbsp; Event Horizon Escape</div>
          </div>

          <div class="gm-bh-space-container">
            <!-- Stars field -->
            <div class="gm-bh-stars" id="bh-stars"></div>
            <!-- Singularity -->
            <div class="gm-bh-singularity"></div>
            <!-- SVG Spaceship (no external image) -->
            <div class="gm-bh-spaceship" id="bh-ship">
              <svg viewBox="0 0 100 60" width="100" height="60" xmlns="http://www.w3.org/2000/svg">
                <!-- Main body -->
                <polygon points="20,30 80,10 80,50" fill="#1a1a2e" stroke="#ff5f1f" stroke-width="1.5"/>
                <!-- Cockpit -->
                <ellipse cx="60" cy="30" rx="12" ry="8" fill="#0d1117" stroke="#ff9f4f" stroke-width="1"/>
                <ellipse cx="60" cy="30" rx="7" ry="5" fill="#ff5f1f30"/>
                <!-- Engine exhaust -->
                <ellipse cx="22" cy="30" rx="6" ry="10" fill="#ff5f1f60"/>
                <ellipse cx="16" cy="30" rx="4" ry="7" fill="#ffaa0060"/>
                <!-- Wing fins -->
                <polygon points="70,50 90,65 80,50" fill="#0f0f1a" stroke="#ff5f1f" stroke-width="1"/>
                <polygon points="70,10 90,-5 80,10" fill="#0f0f1a" stroke="#ff5f1f" stroke-width="1"/>
              </svg>
              <!-- Engine flame particle -->
              <div class="gm-bh-engine-flame" id="bh-flame"></div>
            </div>
          </div>

          <!-- Screen blackout overlay for spaghettification -->
          <div class="gm-bh-blackout" id="bh-blackout"></div>

          <!-- TELEMETRY BOX — LEFT SIDE -->
          <div class="gm-bh-telemetry" id="bh-telemetry">
            <div class="gm-input-group" style="margin:0">
              <label class="gm-input-label">Palindrome Sequence (odd or even — use a, b, c only)</label>
              <input type="text" id="bh-input" class="gm-text-input" value="abba" style="letter-spacing:3px" placeholder="e.g. aba, abba, abcba"/>
            </div>
            <button class="gm-btn-primary" id="bh-start" style="width:100%">🚀 Engage Flight Computer</button>
            <div class="gm-status-badge" id="bh-status" style="text-align:center">AWAITING CALCULATION</div>
          </div>

          <!-- EXTRAVAGANT RESULT OVERLAY -->
          <div class="gm-bh-result-overlay" id="bh-result-overlay" style="display:none">
            <div class="gm-bh-result-box" id="bh-result-box">
              <div class="gm-bh-result-particles" id="bh-result-particles"></div>
              <div class="gm-bh-result-icon" id="bh-result-icon"></div>
              <div class="gm-bh-result-title" id="bh-result-title"></div>
              <div class="gm-bh-result-msg" id="bh-result-msg"></div>
              <button class="gm-bh-result-btn" id="bh-result-back">↩ Return to Orbit</button>
            </div>
          </div>
        </div>
      `;

      // Seed stars
      const starsEl = el('bh-stars');
      if (starsEl) {
        for (let i = 0; i < 150; i++) {
          const s = document.createElement('div');
          s.className = 'gm-bh-star';
          s.style.cssText = `left:${Math.random()*100}%;top:${Math.random()*100}%;width:${1+Math.random()*2}px;height:${1+Math.random()*2}px;animation-delay:${Math.random()*4}s;animation-duration:${2+Math.random()*3}s`;
          starsEl.appendChild(s);
        }
      }

      // Scatter atmospheric flavor text across the space scene
      const spaceScene = el('bh-space');
      if (spaceScene) {
        const bhFlavors = [
          { text: '⚠ Event horizon in 3,000 km — symmetry required', x: 25, y: 20 },
          { text: '📡 Flight computer online... awaiting palindrome signal', x: 75, y: 15 },
          { text: '🌀 Gravitational lensing detected — time is distorted here', x: 5, y: 70 },
          { text: '🛸 You must escape. A palindrome is your only key.', x: 65, y: 85 },
          { text: '☠ No ship has survived an asymmetric approach', x: 30, y: 88 },
          { text: '✨ The universe demands balance. Give it one.', x: 80, y: 30 },
        ];
        bhFlavors.forEach((f, i) => {
          const div = document.createElement('div');
          div.className = 'gm-bh-flavor';
          div.textContent = f.text;
          div.style.cssText = `left:${f.x}%;top:${f.y}%;animation-delay:${i * 0.4}s`;
          spaceScene.appendChild(div);
        });
      }

      // Start ship idle bob animation
      const shipEl = el('bh-ship');
      if (shipEl) shipEl.classList.add('gm-bh-idle');

      el('bh-start').addEventListener('click', runBlackHolePDA);
      el('bh-result-back')?.addEventListener('click', () => {
        el('bh-result-overlay').style.display = 'none';
        const spaceEl = el('bh-space');
        const ship = el('bh-ship');
        const blackout = el('bh-blackout');
        if (spaceEl) spaceEl.classList.remove('gm-space-warp');
        if (ship) {
          ship.style.animation = 'none';
          ship.className = 'gm-bh-spaceship gm-bh-idle';
        }
        if (blackout) blackout.classList.remove('active');
        el('bh-status').textContent = 'AWAITING CALCULATION';
        el('bh-status').className = 'gm-status-badge';
        el('bh-start').disabled = false;
      });
    }

    function _spawnBhParticles(containerId, color) {
      const c = el(containerId);
      if (!c) return;
      c.innerHTML = '';
      for (let i = 0; i < 20; i++) {
        const p = document.createElement('div');
        p.className = 'gm-bh-particle';
        const angle = (Math.random() * 360);
        const dist  = 60 + Math.random() * 80;
        p.style.cssText = `
          --angle: ${angle}deg;
          --dist:  ${dist}px;
          --dur:   ${0.6 + Math.random() * 0.8}s;
          background: ${color};
          animation-delay: ${Math.random() * 0.3}s;
        `;
        c.appendChild(p);
      }
    }

    function runBlackHolePDA() {
      if (window._gmTimer) clearInterval(window._gmTimer);
      const spaceEl = el('bh-space');
      const shipEl  = el('bh-ship');
      el('bh-result-overlay').style.display = 'none';
      if (spaceEl) spaceEl.classList.remove('gm-space-warp');
      if (shipEl)  {
        shipEl.style.animation = 'none';
        void shipEl.offsetWidth;
        shipEl.className = 'gm-bh-spaceship';
      }

      // Validate: black hole only accepts a, b, c
      const bhInputVal = el('bh-input').value;
      if (/[^abcABC\s]/.test(bhInputVal)) {
        el('bh-status').textContent = 'ONLY a, b, c ARE VALID — REROUTING!';
        el('bh-status').className = 'gm-status-badge rejected';
        return;
      }
      const raw = bhInputVal.toLowerCase().replace(/[^abc]/g, '');
      if (!raw) { el('bh-status').textContent = 'ENTER A STRING FIRST'; return; }

      const pda = buildPalindromePDA();
      const statusEl = el('bh-status');
      const btn = el('bh-start');

      statusEl.textContent = 'CALCULATING MIDPOINT (PARALLEL SEARCH)…';
      statusEl.className = 'gm-status-badge';
      btn.disabled = true;

      // Animate ship while computing
      if (shipEl) shipEl.classList.add('gm-bh-computing');

      // Run BFS off the main thread tick so UI can paint first
      setTimeout(() => {
        const isAccepted = findAcceptingPath(pda, raw);
        setTimeout(() => {
          if (isAccepted) {
            statusEl.textContent = 'PALINDROME CONFIRMED. WARPING OUT.';
            statusEl.className = 'gm-status-badge accepted';

            // Accepted: dramatic engine ignition → warp escape
            if (shipEl) {
              shipEl.className = 'gm-bh-spaceship';
              void shipEl.offsetWidth;
              // Phase 1: engine ignite
              shipEl.classList.add('gm-bh-ignite');
              setTimeout(() => {
                shipEl.classList.remove('gm-bh-ignite');
                shipEl.classList.add('gm-warp-escape');
              }, 600);
            }

            // Accepted result overlay (delayed to let warp start)
            setTimeout(() => {
              const box = el('bh-result-box');
              box.className = 'gm-bh-result-box accepted';
              el('bh-result-icon').textContent = '🌟';
              el('bh-result-title').textContent = 'WARP ESCAPE SUCCESSFUL';
              el('bh-result-msg').textContent = 'The palindrome was verified. You have escaped the event horizon!';
              _spawnBhParticles('bh-result-particles', '#ffdd57');
              el('bh-result-overlay').style.display = 'flex';
              box.style.animation = 'gm-result-pop 0.6s cubic-bezier(.34,1.56,.64,1)';
            }, 1800);
          } else {
            statusEl.textContent = 'REJECTED. SPAGHETTIFICATION IMMINENT.';
            statusEl.className = 'gm-status-badge rejected';

            if (shipEl) {
              shipEl.className = 'gm-bh-spaceship';
              void shipEl.offsetWidth;
              shipEl.classList.add('gm-bh-spaghetti');
            }

            // Phase 1: spaghettification animation plays (1.6s)
            // Phase 2: screen goes black (fade in black over 0.8s starting at 1.4s)
            // Phase 3: result modal appears (at 2.5s)
            const blackout = el('bh-blackout');
            setTimeout(() => {
              if (blackout) blackout.classList.add('active');
            }, 1400);

            setTimeout(() => {
              const box = el('bh-result-box');
              box.className = 'gm-bh-result-box rejected';
              el('bh-result-icon').textContent = '☠️';
              el('bh-result-title').textContent = 'SPAGHETTIFICATION';
              el('bh-result-msg').textContent = 'String rejected. The ship has crossed the event horizon and been torn apart.';
              _spawnBhParticles('bh-result-particles', '#ff3333');
              el('bh-result-overlay').style.display = 'flex';
              box.style.animation = 'gm-result-pop 0.6s cubic-bezier(.34,1.56,.64,1)';
            }, 2500);
          }
        }, 900);
      }, 50);
    }

    // ════════════════════════════════════════════════════════════════════════════
    // GAME 3: NPDA GHOST VISION
    // ════════════════════════════════════════════════════════════════════════════
    function initGhostVision() {
      const arena = el('gm-arena');
      arena.innerHTML = `
        <div class="gm-gv-wrap">
          <div class="gm-gv-header">
            <div class="gm-gv-title">NPDA Ghost Vision</div>
            <div class="gm-gv-sub">Robotic Diagnostic: Path Tracer for wwᴿ</div>
          </div>
          <div class="gm-gv-grid">
            <div class="gm-gv-sidebar">
              <div class="gm-input-group">
                <label class="gm-input-label">Data Stream</label>
                <input type="text" id="gv-input" class="gm-text-input" value="abba" style="border-color:var(--ghostly-purple);letter-spacing:3px"/>
              </div>
              <button class="gm-btn-primary" id="gv-start" style="width:100%;background:var(--ghostly-purple);color:#fff">⚡ Initialize Matrix</button>
              <div style="margin-top:20px;flex:1;display:flex;flex-direction:column;min-height:0">
                <label class="gm-input-label">System Logs</label>
                <div class="gm-log-panel" id="gv-log"></div>
              </div>
            </div>
            <div class="gm-gv-visualizer" id="gv-visual">
              <canvas id="gv-canvas"></canvas>
            </div>
          </div>

          <!-- EXTRAVAGANT NPDA RESULT OVERLAY -->
          <div class="gm-gv-result-overlay" id="gv-result-overlay" style="display:none">
            <div class="gm-gv-result-box" id="gv-result-box">
              <div class="gm-gv-result-icon" id="gv-result-icon"></div>
              <div class="gm-gv-result-title" id="gv-result-title"></div>
              <div class="gm-gv-result-msg" id="gv-result-msg"></div>
              <div class="gm-gv-result-glitch" id="gv-result-glitch"></div>
              <button class="gm-gv-result-btn" id="gv-result-ok">↩ Run Another</button>
            </div>
          </div>
        </div>
      `;

      // Wait one frame so the canvas is in the DOM and has real dimensions
      requestAnimationFrame(() => {
        const canvas = el('gv-canvas');
        const pda = buildPalindromePDA();

        // Fix canvas size to match its container
        const visualEl = el('gv-visual');
        if (visualEl) {
          canvas.width  = visualEl.clientWidth  || 600;
          canvas.height = visualEl.clientHeight || 400;
        }

        const renderer = new window.CanvasRenderer(canvas, pda);
        renderer.setAccent('#7b2cbf');
        renderer.applyLayout();

        // ── Robotic square-node style ──────────────────────────────────────
        renderer._drawNode = function(s) {
          const ctx = this.ctx;
          const isActive = s.id === this.activeState;
          const r = 38;

          ctx.save();
          ctx.translate(s.x, s.y);

          // Glow halo
          if (isActive) {
            ctx.shadowColor = this.accentColor;
            ctx.shadowBlur  = 24;
          }

          // Robotic square body
          ctx.beginPath();
          ctx.rect(-r, -r, r * 2, r * 2);
          ctx.fillStyle = isActive ? 'rgba(123,44,191,0.25)' : '#070710';
          ctx.fill();
          ctx.lineWidth   = isActive ? 3 : 2;
          ctx.strokeStyle = isActive ? this.accentColor : '#6644aa';
          // Glitch jitter on active
          if (isActive && Math.random() > 0.85) {
            ctx.translate(Math.random() * 3 - 1.5, Math.random() * 3 - 1.5);
          }
          ctx.stroke();
          ctx.shadowBlur = 0;

          // Accept inner square
          if (s.isAccept) {
            ctx.beginPath();
            ctx.rect(-r + 7, -r + 7, (r - 7) * 2, (r - 7) * 2);
            ctx.strokeStyle = isActive ? this.accentColor : '#8866dd';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // Start arrow
          if (s.isStart) {
            ctx.strokeStyle = this.accentColor;
            ctx.lineWidth = 2;
            ctx.fillStyle  = this.accentColor;
            ctx.beginPath();
            ctx.moveTo(-r - 28, 0);
            ctx.lineTo(-r, 0);
            ctx.stroke();
            this._head(ctx, -r, 0, 0);
          }

          // Label
          ctx.font = 'bold 16px "JetBrains Mono", monospace';
          ctx.fillStyle   = isActive ? '#fff' : '#aa88ff';
          ctx.textAlign   = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(s.label, 0, 0);
          ctx.restore();
        };

        // ── Darker, bolder circuit-trace arrow style ───────────────────────
        renderer._arrow = function(ctx, from, to, group, curve, color, isActive, hasVisit) {
          const dx = to.x - from.x, dy = to.y - from.y;
          const d  = Math.sqrt(dx * dx + dy * dy);
          const ux = dx / d, uy = dy / d;
          const r  = 40;
          const sx = from.x + ux * r, sy = from.y + uy * r;
          const ex = to.x   - ux * r, ey = to.y   - uy * r;

          // Use quadratic bezier for all arrows for visibility
          const mx = (sx + ex) / 2 - uy * (curve || 30);
          const my = (sy + ey) / 2 + ux * (curve || 30);

          // Bolder line
          ctx.lineWidth   = isActive ? 3 : 2.5;
          ctx.strokeStyle = isActive ? '#ffffff' : (hasVisit ? '#bb88ff' : '#8855cc');

          if (isActive) {
            ctx.shadowColor = this.accentColor;
            ctx.shadowBlur  = 18;
          } else {
            ctx.shadowColor = '#7b2cbf';
            ctx.shadowBlur  = 8;
          }

          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(mx, my, ex, ey);
          ctx.stroke();
          ctx.shadowBlur = 0;

          const angle = Math.atan2(ey - my, ex - mx);
          this._head(ctx, ex, ey, angle);

          let ly = my - (group.length - 1) * 7;
          ctx.font = 'bold 12px "JetBrains Mono", monospace';
          ctx.fillStyle = isActive ? '#ffffff' : (hasVisit ? '#cc99ff' : '#9966dd');
          ctx.textAlign = 'center';
          group.forEach((t, i) => {
            t._lx = mx; t._ly = ly + i * 16;
            ctx.fillText(this._transLabel(t), mx, ly + i * 16);
          });
          ctx.textAlign = 'left';
        };

        // Override selfLoop for bolder appearance too
        renderer._selfLoop = function(ctx, s, group, color, isActive, hasVisit) {
          const r = 34;
          const W = this.canvas.width / this._zoom, H = this.canvas.height / this._zoom;
          const dx = s.x - W/2, dy = s.y - H/2;
          const len = Math.sqrt(dx*dx + dy*dy) || 1;
          const nx = dx/len, ny = dy/len;
          s.nx = nx; s.ny = ny;

          const loopR = 22;
          const loopX = s.x + nx * (r + loopR + 2);
          const loopY = s.y + ny * (r + loopR + 2);

          ctx.lineWidth   = isActive ? 3 : 2.5;
          ctx.strokeStyle = isActive ? '#ffffff' : (hasVisit ? '#bb88ff' : '#8855cc');
          if (isActive) { ctx.shadowColor = this.accentColor; ctx.shadowBlur = 18; }
          else          { ctx.shadowColor = '#7b2cbf';        ctx.shadowBlur =  8; }

          ctx.beginPath();
          ctx.arc(loopX, loopY, loopR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.shadowBlur = 0;

          const farX = loopX + nx * loopR;
          const farY = loopY + ny * loopR;
          const arrowAngle = Math.atan2(ny, nx) - Math.PI / 2;
          this._head(ctx, farX, farY, arrowAngle);

          ctx.font = 'bold 12px "JetBrains Mono", monospace';
          ctx.fillStyle = isActive ? '#ffffff' : (hasVisit ? '#cc99ff' : '#9966dd');
          ctx.textAlign = 'center';
          const baseX = loopX + nx * (loopR + 18);
          let baseY = loopY + ny * (loopR + 18);
          baseY -= Math.max(0, group.length - 1) * 7;

          group.forEach((t, i) => {
            const lx = baseX, ly = baseY + (i * 16);
            t._lx = lx; t._ly = ly;
            if (this._choiceModes.includes(t.id)) this._drawChoiceRing(ctx, lx, ly);
            ctx.fillText(this._transLabel(t), lx, ly);
          });
          ctx.textAlign = 'left';
        };

        renderer.resize = function() {
          const par = this.canvas.parentElement;
          if (!par) return;
          this.canvas.width  = par.clientWidth;
          this.canvas.height = par.clientHeight;
          this.applyLayout();
        };

        renderer.resize();
        window._gvRenderer = renderer;

        el('gv-start').addEventListener('click', runGhostVisionPDA);
        el('gv-result-ok')?.addEventListener('click', () => {
          el('gv-result-overlay').style.display = 'none';
        });

        // Auto-run with default input
        runGhostVisionPDA();
      });
    }

    function runGhostVisionPDA() {
      if (window._gmTimer) clearInterval(window._gmTimer);
      if (!window._gvRenderer) return;
      el('gv-result-overlay').style.display = 'none';

      const raw = el('gv-input')?.value.toLowerCase().replace(/[^abc]/g, '') ?? '';
      const pda = buildPalindromePDA();
      pda.load(raw);

      const renderer = window._gvRenderer;
      renderer.pda = pda;
      renderer.clearHighlight();
      renderer.clearPath();
      renderer.applyLayout();

      const logEl = el('gv-log');
      if (logEl) logEl.innerHTML = '<div class="gm-log-line">&gt; Diagnostic matrix initialized…</div>';

      function logMsg(msg, isError) {
        if (!logEl) return;
        const div = document.createElement('div');
        div.className = 'gm-log-line';
        if (isError) div.style.color = 'var(--warning-red)';
        div.textContent = '> ' + msg;
        logEl.appendChild(div);
        logEl.scrollTop = logEl.scrollHeight;
      }

      let queue = [pda.getSnapshot()];
      let maxSteps = 150, stepsTaken = 0;

      window._gmTimer = setInterval(() => {
        if (!window._gvRenderer) { clearInterval(window._gmTimer); return; }
        if (queue.length === 0 || stepsTaken++ > maxSteps) {
          clearInterval(window._gmTimer);
          logMsg('PROCESS TERMINATED. ALL PATHS EXHAUSTED.', true);
          renderer.clearHighlight();
          // Show rejected overlay
          _showGvResult(false);
          return;
        }

        const snap = queue.shift();
        pda.loadSnapshot(snap);
        renderer.highlight(pda.currentState, null);

        const opts = pda.getOptions();

        if (opts.length === 0) {
          if (pda._checkAcceptance()) {
            logMsg('GOLDEN PATH FOUND. SYSTEM ACCEPTED ✓', false);
            clearInterval(window._gmTimer);
            _showGvResult(true);
            return;
          }
          logMsg(`Dead end at ${pda.states[pda.currentState]?.label || '?'}`, true);
          return;
        }

        if (opts.length > 1) logMsg(`Ghost split → spawning ${opts.length} branches`, false);
        else logMsg(`Step: ${pda.states[pda.currentState]?.label} via ${opts[0].input},${opts[0].stackTop}/${opts[0].push}`, false);

        for (const t of opts) {
          pda.loadSnapshot(snap);
          pda.step(t.id);
          if (pda.status === 'accepted') {
            logMsg('GOLDEN PATH FOUND. SYSTEM ACCEPTED ✓', false);
            clearInterval(window._gmTimer);
            _showGvResult(true);
            return;
          }
          if (pda.status === 'running') queue.push(pda.getSnapshot());
        }
      }, 700);
    }

    function _showGvResult(accepted) {
      const overlay = el('gv-result-overlay');
      const box     = el('gv-result-box');
      const icon    = el('gv-result-icon');
      const title   = el('gv-result-title');
      const msg     = el('gv-result-msg');
      const glitch  = el('gv-result-glitch');

      if (accepted) {
        box.className     = 'gm-gv-result-box accepted';
        icon.textContent  = '✅';
        title.textContent = 'STRING ACCEPTED';
        msg.textContent   = 'All ghost paths converged. The NPDA has confirmed acceptance.';
        glitch.textContent = '';
      } else {
        box.className     = 'gm-gv-result-box rejected';
        icon.textContent  = '❌';
        title.textContent = 'STRING REJECTED';
        msg.textContent   = 'No accepting path found. All branches exhausted and rejected.';
        glitch.textContent = 'ERR::0x0F4D ACCEPTANCE_FAILURE — PATHS_EXHAUSTED';
      }

      overlay.style.display = 'flex';
      box.style.animation = 'gm-result-pop 0.6s cubic-bezier(.34,1.56,.64,1)';
    }

  });
})();
