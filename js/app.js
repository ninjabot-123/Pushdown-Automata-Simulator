// ── App ───────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {

  // ════════════════════════════════════════════════════════════════════════════
  // SHARED HELPERS
  // ════════════════════════════════════════════════════════════════════════════

  function switchTab(tabId) {
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    const tabBtn = document.querySelector(`.nav-tab[data-tab="${tabId}"]`);
    if (tabBtn) tabBtn.classList.add('active');
    const tabEl = document.getElementById('tab-' + tabId);
    if (tabEl) tabEl.classList.add('active');
    // Focus button visible on sim, custom-sim, and regular sub-view
    document.getElementById('btn-present').style.display =
      (tabId === 'simulator' || tabId === 'custom-sim' || tabId === 'regular') ? '' : 'none';
    // Regular is now a sub-view shown via tab-regular content but activated from simulator
    if (tabId === 'regular') {
      // Mark the regular button active in example-bar
      document.querySelectorAll('.ex-btn').forEach(b => b.classList.remove('active'));
      document.querySelector('.ex-btn-regular')?.classList.add('active');
      // Hide simulator-only bars
      document.getElementById('example-bar').style.display = '';
      setTimeout(() => { if (window._rlEngine) window._rlEngine.renderer.resize(); }, 50);
    }
    if (tabId === 'simulator') {
      document.querySelector('.ex-btn-regular')?.classList.remove('active');
    }
  }

  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      switchTab(tab.dataset.tab);
      if (tab.dataset.tab === 'simulator') { if (window._simEngine) window._simEngine.renderer.resize(); }
      if (tab.dataset.tab === 'custom-sim') { if (window._customEngine) window._customEngine.renderer.resize(); }
    });
  });

  // Presentation / Focus mode — wired AFTER engines are created (see below)

  // ════════════════════════════════════════════════════════════════════════════
  // SIMULATOR ENGINE FACTORY
  // Creates a self-contained simulator bound to a specific set of DOM elements.
  // ════════════════════════════════════════════════════════════════════════════
  function createSimEngine(cfg) {
    const pda = new PDA();
    const canvas = document.getElementById(cfg.canvasId);
    const renderer = new CanvasRenderer(canvas, pda);
    if (cfg.zoomDisplayId) window._zoomDisplay = document.getElementById(cfg.zoomDisplayId);

    // DOM refs
    const inputStr = cfg.inputStrEl || document.getElementById(cfg.inputStrId);
    const btnLoad = document.getElementById(cfg.btnLoadId);
    const btnStep = document.getElementById(cfg.btnStepId);
    const btnBack = document.getElementById(cfg.btnBackId);
    const btnReset = document.getElementById(cfg.btnResetId);
    const btnAuto = document.getElementById(cfg.btnAutoId);
    const speedSlider = document.getElementById(cfg.speedSliderId);
    const speedLabel = document.getElementById(cfg.speedLabelId);
    const statusBox = document.getElementById(cfg.statusBoxId);
    const statusTxt = document.getElementById(cfg.statusTxtId);
    const tapeEl = document.getElementById(cfg.tapeElId);
    const logEl = document.getElementById(cfg.logElId);
    const stepNum = document.getElementById(cfg.stepNumId);
    const transBody = document.getElementById(cfg.transBodyId);
    const testGrid = cfg.testGridEl || document.getElementById(cfg.testGridId);
    const floatInner = document.getElementById(cfg.floatStackInnerId);
    const floatEmpty = document.getElementById(cfg.floatStackEmptyId);
    const floatBadge = document.getElementById(cfg.floatStackBadgeId);
    const acceptSel = document.getElementById(cfg.acceptModeId);
    const execSel = document.getElementById(cfg.execModeId);
    const typeBadge = document.getElementById(cfg.typeBadgeId);
    const btnZoomIn = document.getElementById(cfg.zoomInId);
    const btnZoomOut = document.getElementById(cfg.zoomOutId);
    const btnZoomReset = document.getElementById(cfg.zoomResetId);

    let loaded = false, stepCount = 0, prevStack = [];
    let autoRunning = false, autoTimer = null;
    let ghosts = []; // Array of { pdaSnapshot, transitionDescription }
    const SPEED_MAP = { 1: 2000, 2: 1200, 3: 700, 4: 350, 5: 150 };
    const SPEED_LABEL = { 1: '1×', 2: '2×', 3: '3×', 4: '4×', 5: '8×' };

    let _inputErrEl = null;
    if (inputStr && inputStr.parentNode) {
      _inputErrEl = document.createElement('div');
      _inputErrEl.className = 'input-str-error-badge';
      inputStr.parentNode.style.position = 'relative';
      inputStr.parentNode.appendChild(_inputErrEl);

      inputStr.addEventListener('input', () => {
        inputStr.classList.remove('input-str-invalid');
        if (_inputErrEl) _inputErrEl.style.display = 'none';
        if (btnLoad) btnLoad.disabled = false;

        const str = inputStr.value;
        if (!str) return;

        const alphabet = new Set();
        pda.transitions.forEach(t => { if (t.input !== 'ε') alphabet.add(t.input); });

        const invalidChars = new Set();
        for (const char of str) { if (alphabet.size > 0 && !alphabet.has(char)) invalidChars.add(char); }

        if (invalidChars.size > 0) {
          inputStr.classList.add('input-str-invalid');
          if (btnLoad) btnLoad.disabled = true;
          _inputErrEl.textContent = `⚠ ${Array.from(invalidChars).slice(0, 3).join(',')}`;
          _inputErrEl.title = `Allowed: ${Array.from(alphabet).join(', ')}`;
          _inputErrEl.style.display = 'flex';
        }
      });
    }

    function getAcceptMode() { return acceptSel ? acceptSel.value : 'finalState'; }
    function getExecMode() { return execSel ? execSel.value : 'auto'; }
    function getBranchMode() { const el = document.getElementById('branch-mode'); return el ? el.value : 'ghosts'; }
    function getDelay() { return SPEED_MAP[speedSlider?.value] ?? 2000; }

    // Lock dropdowns during execution — changes only apply when PDA is idle
    function lockDropdownsDuringExec() {
      const isRunning = loaded && pda.status === 'running';
      if (acceptSel) {
        acceptSel.disabled = isRunning;
        acceptSel.title = isRunning ? 'Cannot change acceptance mode during execution — reset first' : '';
        acceptSel.style.opacity = isRunning ? '0.45' : '';
        acceptSel.style.cursor = isRunning ? 'not-allowed' : '';
      }
      if (execSel) {
        execSel.disabled = isRunning;
        execSel.title = isRunning ? 'Cannot change execution mode during execution — reset first' : '';
        execSel.style.opacity = isRunning ? '0.45' : '';
        execSel.style.cursor = isRunning ? 'not-allowed' : '';
      }
    }
    if (acceptSel) acceptSel.addEventListener('change', () => {
      if (loaded && pda.status === 'running') { acceptSel.value = pda.acceptanceMode; return; }
      pda.acceptanceMode = getAcceptMode();
    });
    if (execSel) execSel.addEventListener('change', () => {
      if (loaded && pda.status === 'running') { execSel.value = pda.executionMode; return; }
      pda.executionMode = getExecMode(); updateBadge();
    });

    if (speedSlider) speedSlider.addEventListener('input', () => {
      if (speedLabel) speedLabel.textContent = SPEED_LABEL[speedSlider.value];
      if (autoRunning) { clearInterval(autoTimer); autoTimer = setInterval(autoTick, getDelay()); }
    });

    function updateBadge() {
      if (!typeBadge) return;
      if (!pda.transitions.length) { typeBadge.className = 'pda-badge hidden'; return; }
      const t = pda.effectiveType();
      typeBadge.textContent = t;
      typeBadge.className = 'pda-badge ' + t.toLowerCase();

      // Show/Hide branching controls based on DPDA/NPDA
      const branchLabel = document.querySelector('.exec-bar-label[style*="margin-left:14px;"]');
      const branchSel = document.getElementById('branch-mode');
      const showBranch = (t === 'NPDA');
      if (branchLabel) branchLabel.style.display = showBranch ? '' : 'none';
      if (branchSel) branchSel.style.display = showBranch ? '' : 'none';
    }

    function autoTick() {
      if (!loaded || pda.status !== 'running') { stopAuto(); return; }
      doStep();
      if (pda.status !== 'running') stopAuto();
    }
    function startAuto() {
      if (!loaded) doLoad(); if (pda.status !== 'running') return;
      autoRunning = true;
      if (btnAuto) { btnAuto.textContent = '⏸ Pause'; btnAuto.classList.add('active'); }
      if (btnStep) btnStep.disabled = true;
      if (btnBack) btnBack.disabled = true;
      autoTimer = setInterval(autoTick, getDelay());
    }
    function stopAuto() {
      autoRunning = false; clearInterval(autoTimer); autoTimer = null;
      if (btnAuto) { btnAuto.textContent = '▶▶ Auto'; btnAuto.classList.remove('active'); }
      if (btnStep) btnStep.disabled = false;
      if (btnBack) btnBack.disabled = false;
    }

    if (btnAuto) btnAuto.addEventListener('click', () => { autoRunning ? stopAuto() : startAuto(); });
    if (btnZoomIn) btnZoomIn.addEventListener('click', () => { renderer.zoomIn(); updateZoom(); });
    if (btnZoomOut) btnZoomOut.addEventListener('click', () => { renderer.zoomOut(); updateZoom(); });
    if (btnZoomReset) btnZoomReset.addEventListener('click', () => { renderer.zoomReset(); updateZoom(); });
    function updateZoom() {
      const el = document.getElementById(cfg.zoomDisplayId);
      if (el) el.textContent = Math.round(renderer._zoom * 100) + '%';
    }

    // ── Load example into this engine ────────────────────────────────────────
    function loadEx(key, pVariant) {
      stopAuto();
      const ex = EXAMPLES[key];
      if (!ex) return;
      renderer.setAccent(ex.color);

      pda.clear();
      pda.acceptanceMode = getAcceptMode();
      pda.executionMode = getExecMode();

      if (key === 'palindrome') {
        ex.build(pda, pVariant || 'even');
      } else {
        ex.build(pda);
      }

      updateBadge();

      // Transition table (δ notation)
      if (transBody) {
        transBody.innerHTML = '';
        pda.transitions.forEach(t => {
          const tr = document.createElement('tr');
          tr.dataset.id = t.id;
          const fl = pda.states[t.from]?.label || t.from;
          const tl = pda.states[t.to]?.label || t.to;
          tr.innerHTML = `<td>${fl}</td><td>${t.input}</td><td>${t.stackTop}</td><td>${tl}</td><td>${t.push}</td>`;
          // Build tooltip in δ form
          const pushStr = t.push === 'ε' ? 'ε' : t.push;
          tr.title = `δ(${fl}, ${t.input}, ${t.stackTop}) = (${tl}, ${pushStr})`;

          // VFX Hover Pulse logic
          tr.addEventListener('mouseenter', () => { if (renderer) renderer.hoverTransitionId = t.id; });
          tr.addEventListener('mouseleave', () => { if (renderer) renderer.hoverTransitionId = null; });

          transBody.appendChild(tr);
        });
      }

      // Info fields
      const nameEl = document.getElementById(cfg.exNameId);
      const notationEl = document.getElementById(cfg.exNotationId);
      const descEl = document.getElementById(cfg.exDescId);
      const typeNoteEl = document.getElementById(cfg.exTypeNoteId);
      let name = ex.name, notation = ex.notation, desc = ex.description;
      let tcList = ex.testCases || [];
      if (key === 'palindrome') {
        const v = ex.variants[pVariant || 'even'];
        name = `Palindromes — ${pVariant === 'odd' ? 'Odd' : 'Even'}`;
        notation = v.notation; tcList = v.testCases;
      }
      if (nameEl) { nameEl.textContent = name; nameEl.style.color = ex.color; }
      if (notationEl) { notationEl.textContent = notation; notationEl.style.color = ex.color; }
      if (descEl) descEl.textContent = desc;
      if (typeNoteEl) {
        if (ex.pdaType) {
          typeNoteEl.textContent = ex.pdaTypeNote;
          typeNoteEl.className = 'ex-type-note ' + ex.pdaType.toLowerCase();
          typeNoteEl.style.display = '';
        } else { typeNoteEl.style.display = 'none'; }
      }

      // Test cases
      if (testGrid) {
        testGrid.innerHTML = '';
        tcList.forEach(tc => {
          const pill = document.createElement('div');
          pill.className = 'test-pill';
          pill.textContent = tc || 'ε';
          pill.addEventListener('click', () => { if (inputStr) { inputStr.value = tc; inputStr.classList.remove('input-str-invalid'); if (_inputErrEl) _inputErrEl.style.display = 'none'; } doLoad(); });
          testGrid.appendChild(pill);
        });
      }

      resetSim();
      renderer.resize();  // triggers applyLayout()
      renderer.clearHighlight();
      if (pda.startState) renderer.highlight(pda.startState, null);

      // Link renderer for ghost interaction
      renderer.onGhostClick = (snap) => {
        stopAuto();
        pda.loadSnapshot(snap);
        renderer.clearFinalStatus();
        loaded = true;
        setStatus('running', '⟳', `Timeline Restored: ${pda.states[pda.currentState]?.label}`);
        addLog(stepCount, `⏳ Jumped to Ghost Timeline: ${pda.states[pda.currentState]?.label}`, 'move');
        applySnap({ action: 'move', state: pda.currentState, stack: pda.stack, head: pda.inputHead, inputStr: pda.inputString }, pda.stack);
        updateBackBtn();
      };

      renderer.onChoiceClick = (transId) => {
        renderer._finalStatus = null;    // clear any terminal flash
        renderer.setChoiceModes([]);
        if (!loaded || pda.status !== 'running') return;
        const before = [...pda.stack];
        const snap = pda.step(transId);
        if (!snap) return;
        stepCount++; if (stepNum) stepNum.textContent = stepCount; prevStack = before;
        applySnap(snap, before); updateBackBtn();
        if (autoRunning) startAuto();
      };
    }

    // ── Reset sim UI ──────────────────────────────────────────────────────────
    function resetSim() {
      stopAuto(); loaded = false; stepCount = 0; prevStack = ['$']; ghosts = [];
      renderer.setGhosts([]);
      if (typeof lockDropdownsDuringExec === 'function') lockDropdownsDuringExec();
      if (stepNum) stepNum.textContent = '—';
      setStatus('idle', '◌', 'Load a string to begin');
      renderTape('', 0);
      renderStack(['$']);
      hlTransRow(null);
      renderer.clearHighlight(); renderer.clearPath();
      if (pda.startState) renderer.highlight(pda.startState, null);
      if (logEl) logEl.innerHTML = '<div class="log-row"><span class="log-msg" style="color:var(--text-dim);">Waiting…</span></div>';
      if (inputStr) { inputStr.classList.remove('input-str-invalid'); }
      if (_inputErrEl) { _inputErrEl.style.display = 'none'; }
      if (floatBadge) { floatBadge.className = floatBadge.textContent = ''; }
      // Clear ghost tape
      if (cfg._ghostTapeEl) cfg._ghostTapeEl.innerHTML = '';
      updateBackBtn();
    }

    function updateBackBtn() {
      // Enable as long as there is history to rewind — even on rejection/acceptance
      if (btnBack) btnBack.disabled = pda.history.length <= 1;
    }

    // ── doLoad ────────────────────────────────────────────────────────────────
    function doLoad() {
      stopAuto(); resetSim();
      if (btnLoad) btnLoad.disabled = false;
      if (!inputStr) return;
      const str = inputStr.value;

      // If the acceptance mode changed since the last loadEx, rebuild the PDA
      // so baked-in transitions (e.g. drain) reflect the new mode correctly.
      // (With the fixed engine this matters mainly for custom PDAs; built-in
      //  examples no longer bake mode into transitions, but rebuild is cheap.)
      const newAcceptMode = getAcceptMode();
      const newExecMode = getExecMode();
      if (pda.acceptanceMode !== newAcceptMode || pda.executionMode !== newExecMode) {
        pda.acceptanceMode = newAcceptMode;
        pda.executionMode = newExecMode;
        const rebuildKey = cfg._currentEx || 'anbn';
        if (EXAMPLES[rebuildKey]) {
          const rebuildVariant = cfg._palindromeVariant || 'even';
          loadEx(rebuildKey, rebuildVariant);
        }
      }

      pda.acceptanceMode = getAcceptMode();
      pda.executionMode = getExecMode();

      // STRICT Force Mode Check: Block if Forced DPDA but machine is NPDA
      const actualType = pda.detectType();
      let forceFail = false;
      if (pda.executionMode === 'dpda' && actualType === 'NPDA') {
        forceFail = true;
      }

      const curKey = cfg._currentEx || 'anbn';
      const ex = EXAMPLES[curKey];
      // Build alphabet after loading the PDA (because transitions might not be set in pda if custom? Wait, custom has ex.isCustom).
      let currentTransitions = pda.transitions;
      if (ex && ex.isCustom && ex._transitions) currentTransitions = ex._transitions;
      const alphabet = new Set();
      currentTransitions.forEach(t => { if (t.input !== 'ε') alphabet.add(t.input); });
      const invalidChars = new Set();
      for (const char of str) { if (alphabet.size > 0 && !alphabet.has(char)) invalidChars.add(char); }
      if (invalidChars.size > 0) {
        inputStr.classList.add('input-str-invalid');
        if (btnLoad) btnLoad.disabled = true;
        if (_inputErrEl) {
          _inputErrEl.textContent = `⚠ ${Array.from(invalidChars).slice(0, 3).join(',')}`;
          _inputErrEl.title = `Allowed: ${Array.from(alphabet).join(', ')}`;
          _inputErrEl.style.display = 'flex';
        }
        setStatus('idle', '⚠', 'Invalid input string');
        return;
      }

      function rejectImmediately(reason) {
        pda.load(str); prevStack = [...pda.stack];
        if (stepNum) stepNum.textContent = '0';
        renderTape(str, 0); renderStack(pda.stack);
        renderer.highlight(pda.currentState, null);
        pda.status = 'rejected'; pda._snap('reject', null);
        setStatus('rejected', '✗', `REJECTED — ${reason}`);
        addLog(1, `✗ Rejected (${reason})`, 'reject'); loaded = false;
      }

      const curVariant = cfg._palindromeVariant || 'even';


      if (ex && ex.isCustom) {
        if (!ex._states.length) { setStatus('idle', '⚠', 'Add states in Builder first'); return; }
        pda.load(str);
      } else if (curKey === 'palindrome') {
        const v = ex.variants[curVariant];
        if (v.useMidpoint) {
          if (str.length % 2 !== 0) { rejectImmediately('odd length — cannot be even palindrome'); return; }
          pda.load(str, { midpoint: str.length / 2 });
        } else if (v.useOddMidpoint) {
          if (str.length % 2 === 0) { rejectImmediately('even length — cannot be odd palindrome'); return; }
          pda.load(str, { midpoint: Math.floor(str.length / 2) });
        }
      } else {
        pda.load(str);
      }

      loaded = true; stepCount = 0; prevStack = [...pda.stack];
      if (typeof lockDropdownsDuringExec === 'function') lockDropdownsDuringExec();
      if (stepNum) stepNum.textContent = '0';
      const mTag = getAcceptMode() === 'emptyStack' ? '[Empty Stack]' : '[Final State]';
      if (forceFail) {
        setStatus('idle', '⚠', 'Strict DPDA failure: Conflict detected.');
        addLog(0, '❌ Incompatible mode: Force DPDA active on NPDA machine.', 'reject');
      } else {
        setStatus('running', '⟳', `${pda.states[pda.currentState]?.label} — ${str.length} chars ${mTag}`);
        addLog(0, `Loaded "${str || 'ε'}" in ${pda.states[pda.currentState]?.label} ${mTag}`, '');
      }
      updateBackBtn();
    }

    if (btnLoad) btnLoad.addEventListener('click', doLoad);
    if (inputStr) inputStr.addEventListener('keydown', e => { if (e.key === 'Enter') doLoad(); });



    // ── doStep ────────────────────────────────────────────────────────────────
    function doStep() {
      if (!loaded) { doLoad(); return; }
      if (pda.status !== 'running') return;

      const options = pda.getOptions();
      if (options.length > 1) {
        const branchMode = getBranchMode();
        if (branchMode === 'manual') {
          stopAuto();
          setStatus('running', '?', 'Non-deterministic CHOICE: Click a highlighted label to proceed');
          renderer.setChoiceModes(options.map(o => o.id));
          return;
        } else {
          // Ghost mode: fire alternatives as ghosts, primary path advances.
          // IMPORTANT: always prefer a consuming transition as primary — this matches
          // pda.step()'s own greedy logic and prevents epsilon jumps firing too early
          // when the user has reordered transitions so an ε-transition appears first.
          const consuming = options.filter(o => o.input !== 'ε');
          const epsilons = options.filter(o => o.input === 'ε');
          const primaryT = consuming.length ? consuming[0] : options[0];
          // Alternatives = everything that isn't the chosen primary
          const alternatives = options.filter(o => o.id !== primaryT.id);

          for (const alt of alternatives) {
            // Fully save ALL PDA state before firing the alternative
            const savedState = pda.currentState;
            const savedStack = [...pda.stack];
            const savedHead = pda.inputHead;
            const savedSeen = new Set(pda._seenConfigs);
            const savedStatus = pda.status;
            const savedHistory = pda.history.map(h => ({ ...h, stack: [...h.stack] }));
            const savedInput = pda.inputString;

            pda.step(alt.id);
            const snap = pda.getSnapshot();
            snap.inputString = pda.inputString;
            const toLbl = pda.states[snap.state]?.label || snap.state;
            ghosts.push({ snap, label: `Ghost: timeline via ${toLbl}` });

            // Fully restore ALL PDA state
            pda.currentState = savedState;
            pda.stack = savedStack;
            pda.inputHead = savedHead;
            pda._seenConfigs = savedSeen;
            pda.status = savedStatus;
            pda.history = savedHistory;
            pda.inputString = savedInput;
          }
          renderer.setGhosts(ghosts);

          const before = [...pda.stack];
          const snap = pda.step(primaryT.id);
          stepCount++; if (stepNum) stepNum.textContent = stepCount; prevStack = before;
          applySnap(snap, before); updateBackBtn();
        }
      } else {
        renderer.setChoiceModes([]);
        const before = [...pda.stack];
        const snap = pda.step(); if (!snap) return;
        stepCount++; if (stepNum) stepNum.textContent = stepCount; prevStack = before;
        applySnap(snap, before); updateBackBtn();
      }
    }
    if (btnStep) btnStep.addEventListener('click', () => { if (!loaded) { doLoad(); return; } doStep(); });

    // ── doStepBack ────────────────────────────────────────────────────────────
    function doStepBack() {
      if (pda.history.length <= 1) return;

      // VFX: Rewind Glitch
      if (renderer.vfxEnabled) {
        const wrap = renderer.canvas.parentElement;
        if (wrap) {
          wrap.classList.remove('vfx-glitch');
          void wrap.offsetWidth;
          wrap.classList.add('vfx-glitch');
          setTimeout(() => wrap.classList.remove('vfx-glitch'), 450);
        }
      }

      const snap = pda.stepBack(); if (!snap) return;
      loaded = true; // Still loaded even if we were rejected/accepted
      stepCount = Math.max(0, pda.history.length - 1);
      if (stepNum) stepNum.textContent = stepCount;
      if (renderer._visitedStates.length > 1) { renderer._visitedStates.pop(); renderer._visitedTrans.pop(); }
      renderer._finalStatus = null;
      renderer.setChoiceModes([]); // clear any stale choice highlights
      renderTape(snap.inputStr, snap.head); renderStack(snap.stack);
      renderer.highlight(snap.state, snap.transition?.id || null);
      hlTransRow(snap.transition?.id || null);
      const stLbl = pda.states[snap.state]?.label || snap.state;

      // After stepping back, check if the current state is a branch point again
      // (so manual mode can re-offer the choice)
      const optsNow = pda.getOptions();
      const branchMode = getBranchMode();
      if (branchMode === 'manual' && optsNow.length > 1) {
        setStatus('running', '?', 'Non-deterministic CHOICE: Click a highlighted label to proceed');
        renderer.setChoiceModes(optsNow.map(o => o.id));
      } else {
        setStatus('running', snap.action === 'init' ? '⟳' : '●',
          snap.action === 'init' ? `${stLbl} — rewound` : `${stLbl} — pos ${snap.head}`);
      }

      // Remove the last log row (the rejected/move entry we're undoing)
      const lastRow = logEl?.querySelector('.log-row:last-child');
      if (lastRow) lastRow.remove();
      // Also remove any "try next" or "dead end" button rows that are now stale
      logEl?.querySelectorAll('.log-row .log-try-next-btn').forEach(btn => btn.closest('.log-row')?.remove());

      if (floatBadge) { floatBadge.className = floatBadge.textContent = ''; }
      updateBackBtn();
    }
    if (btnBack) btnBack.addEventListener('click', doStepBack);
    if (btnReset) btnReset.addEventListener('click', () => { pda.reset(); pda.currentState = pda.startState; resetSim(); });

    // ── applySnap ─────────────────────────────────────────────────────────────
    function applySnap(snap, before) {
      const action = snap.action;
      renderTape(snap.inputStr, snap.head);
      renderStackAnim(before, snap.stack, action);
      renderer.highlight(snap.state, snap.transition?.id || null);
      renderer.addToPath(snap.state, snap.transition?.id || null);
      hlTransRow(snap.transition?.id || null);
      showBadge(action);
      const stLbl = pda.states[snap.state]?.label || snap.state;
      const modeLabel = `[${getAcceptMode() === 'emptyStack' ? 'Empty Stack' : 'Final State'}]`;
      if (snap.status === 'accepted') {
        setStatus('accepted', '✓', `ACCEPTED ${stLbl} ${modeLabel}`);
        addLog(stepCount, `✓ ACCEPTED ${modeLabel}`, 'accept');
        renderer.setFinalStatus('accepted');
        if (typeof lockDropdownsDuringExec === 'function') lockDropdownsDuringExec();
      } else if (snap.status === 'rejected') {
        stopAuto();
        renderer.setFinalStatus('rejected');
        if (typeof lockDropdownsDuringExec === 'function') lockDropdownsDuringExec();

        const branchMode = getBranchMode();

        if (ghosts.length > 0 && branchMode !== 'manual') {
          // AUTO/GHOST MODE: path rejected — automatically try next ghost
          addLog(stepCount, `✗ Path rejected — trying next timeline (${ghosts.length} left)…`, 'reject');
          function tryNextGhost() {
            if (ghosts.length === 0) {
              setStatus('rejected', '✗', 'REJECTED — all paths exhausted');
              addLog(stepCount, '✗ REJECTED — all timelines exhausted', 'reject');
              renderer.setFinalStatus('rejected');
              return;
            }
            const nextGhost = ghosts.shift();
            renderer.setGhosts(ghosts);
            pda.loadSnapshot(nextGhost.snap);
            pda.status = 'running';
            loaded = true;
            renderer._finalStatus = null;
            renderer.clearPath();
            renderer.setChoiceModes([]);
            renderer.highlight(pda.currentState, null);
            renderer.addToPath(pda.currentState, null);
            renderTape(pda.inputString, pda.inputHead);
            renderStack(pda.stack);
            setStatus('running', '↩', `Trying ghost timeline from ${pda.states[pda.currentState]?.label}…`);
            updateBackBtn();
            // Auto-step this ghost path to completion
            function autoStepGhost() {
              if (!loaded || pda.status !== 'running') return;
              const before2 = [...pda.stack];
              const s2 = pda.step();
              if (!s2) return;
              stepCount++; if (stepNum) stepNum.textContent = stepCount;
              applySnap(s2, before2);
              updateBackBtn();
              if (pda.status === 'running') {
                setTimeout(autoStepGhost, getDelay());
              }
            }
            setTimeout(autoStepGhost, getDelay());
          }
          setTimeout(tryNextGhost, getDelay());

        } else if (branchMode === 'manual' && pda.history.length > 1) {
          // MANUAL MODE: tell user to go back and pick a different transition
          setStatus('rejected', '✗', 'Dead end — press ← Back to try a different path');
          addLog(stepCount, '✗ Dead end — press ← Back to return to the last choice point', 'reject');

        } else {
          setStatus('rejected', '✗', 'REJECTED');
          addLog(stepCount, '✗ REJECTED', 'reject');
        }
      } else {
        setStatus('running', '●', `${stLbl} — pos ${snap.head}`);
        const t = snap.transition;
        if (t) {
          const fr = pda.states[t.from]?.label || t.from, to = pda.states[t.to]?.label || t.to;
          const pushStr = t.push === 'ε' ? 'ε' : t.push;
          const topBefore = before[before.length - 1] || '—';
          let verb = '';
          if (action === 'push') verb = `↓ Push '${pushStr}'`;
          else if (action === 'pop') verb = `↑ Pop '${topBefore}'`;
          else if (action === 'replace') verb = `⇅ Replace '${topBefore}' → '${pushStr}'`;
          else verb = `→ Move (stack intact)`;
          const logMsg = `${verb}  [${fr}→${to}, in:${t.input}, top:${t.stackTop}]`;
          addLog(stepCount, logMsg, action === 'push' ? 'push' : action === 'pop' ? 'pop' : '');
        }
      }
    }

    // ── Tape ──────────────────────────────────────────────────────────────────
    function renderTape(str, head) {
      if (!tapeEl) return;
      tapeEl.innerHTML = '';
      if (!str && str !== '') { tapeEl.innerHTML = '<span style="color:var(--text-dim);font-size:12px;padding:20px;">—</span>'; return; }
      str.split('').forEach((ch, i) => {
        const cell = document.createElement('div');
        cell.className = 'tape-cell';
        if (i === head) cell.classList.add('active');
        if (i < head) cell.classList.add('consumed');
        cell.textContent = ch; tapeEl.appendChild(cell);
      });
      const end = document.createElement('div');
      end.className = 'tape-cell';
      if (head >= str.length) end.classList.add('active');
      end.textContent = '⊣'; end.style.fontSize = '13px'; tapeEl.appendChild(end);

      // Scroll active cell into view *within the tape container only* — never scroll the page
      const active = tapeEl.querySelector('.tape-cell.active');
      if (active) {
        // Use scrollLeft on the container instead of scrollIntoView (which can scroll the page)
        const tapeRect = tapeEl.getBoundingClientRect();
        const activeRect = active.getBoundingClientRect();
        const offsetLeft = activeRect.left - tapeRect.left + tapeEl.scrollLeft;
        const targetScroll = offsetLeft - tapeEl.clientWidth / 2 + activeRect.width / 2;
        tapeEl.scrollLeft = Math.max(0, targetScroll);
      }

      // Also update ghost tape if it exists
      if (cfg._ghostTapeEl) renderGhostTape(str, head);
    }
    // Shared reference for engines
    cfg._renderTape = renderTape;

    // ── Ghost Tape (overlay on canvas) ────────────────────────────────────────
    // Inject a miniature semi-transparent tape overlay in the top-left of the diagram
    function setupGhostTape() {
      // Find the diagram-area sibling of the canvas
      const diagramArea = canvas.closest('#diagram-area, #custom-diagram-area, #rl-diagram-area');
      if (!diagramArea) return;
      // Avoid duplicates
      if (diagramArea.querySelector('.ghost-tape-overlay')) return;
      const ghost = document.createElement('div');
      ghost.className = 'ghost-tape-overlay';
      ghost.title = 'Input tape — live preview (scroll down to see full tape)';
      diagramArea.appendChild(ghost);
      cfg._ghostTapeEl = ghost;
    }

    function renderGhostTape(str, head) {
      const ghost = cfg._ghostTapeEl;
      if (!ghost) return;
      if (!str && str !== '') { ghost.innerHTML = ''; return; }
      ghost.innerHTML = '';
      str.split('').forEach((ch, i) => {
        const cell = document.createElement('div');
        cell.className = 'ghost-cell';
        if (i === head) cell.classList.add('active');
        else if (i < head) cell.classList.add('consumed');
        cell.textContent = ch;
        ghost.appendChild(cell);
      });
      const end = document.createElement('div');
      end.className = 'ghost-cell end-marker';
      if (head >= str.length) end.classList.add('active');
      end.textContent = '⊣';
      ghost.appendChild(end);
      // Scroll active cell within ghost tape
      const activeCell = ghost.querySelector('.ghost-cell.active');
      if (activeCell) {
        const ghostRect = ghost.getBoundingClientRect();
        const cellRect = activeCell.getBoundingClientRect();
        const offsetLeft = cellRect.left - ghostRect.left + ghost.scrollLeft;
        ghost.scrollLeft = Math.max(0, offsetLeft - ghost.clientWidth / 2 + cellRect.width / 2);
      }
    }

    setupGhostTape();

    // ── Stack ─────────────────────────────────────────────────────────────────
    function buildStackCells(stack, accentColor, animTop, poppedSym) {
      if (!floatInner) return;

      function renderCells() {
        floatInner.innerHTML = '';
        if (!stack || !stack.length) { floatInner.appendChild(floatEmpty.cloneNode(true)); return; }
        // Render top-of-stack first (top visually at top)
        for (let i = stack.length - 1; i >= 0; i--) {
          const sym = stack[i];
          const cell = document.createElement('div');
          const iTop = i === stack.length - 1, iBot = i === 0;
          if (iBot && sym === '$') {
            cell.className = 'fstack-cell bottom-marker';
            cell.textContent = '$';
          }
          else {
            cell.className = 'fstack-cell symbol';
            cell.textContent = sym;
            if (animTop && iTop && renderer.vfxEnabled) {
              cell.classList.add('vfx-block-drop');
            }
          }
          floatInner.appendChild(cell);
        }
      }

      // Brief pop-indicator: ghost cell flying upward before showing new stack
      if (poppedSym && renderer.vfxEnabled) {
        floatInner.style.position = 'relative';
        const topCellEl = floatInner.querySelector('.fstack-cell.symbol:not(.vfx-block-shatter)');
        if (topCellEl) {
          topCellEl.classList.add('vfx-block-shatter');
          // Add a boing to everything else
          floatInner.querySelectorAll('.fstack-cell').forEach(c => {
            if (c !== topCellEl) {
              c.classList.remove('vfx-block-boing');
              void c.offsetWidth;
              c.classList.add('vfx-block-boing');
            }
          });
        }
        setTimeout(() => renderCells(), 300);
      } else {
        renderCells();
      }
    }
    function renderStack(stack) { buildStackCells(stack, null, false, null); }
    function renderStackAnim(before, after, action) {
      const isPush = action === 'push' || action === 'replace';
      const isPop = action === 'pop' || action === 'replace';
      // What symbol was popped (top of before stack that isn't in after)
      const poppedSym = (isPop && before.length > after.length) ? before[before.length - 1] : null;
      buildStackCells(after, cfg._accentColor || null, isPush, poppedSym);
    }

    // ── Stack badge ───────────────────────────────────────────────────────────
    function showBadge(action) {
      if (!floatBadge) return;
      floatBadge.className = floatBadge.textContent = '';
      if (!action || action === 'move' || action === 'init') return;
      const labels = { push: '↓ PUSH', pop: '↑ POP', replace: '⇅ REPLACE' };
      floatBadge.textContent = labels[action] || ''; floatBadge.className = action;
      clearTimeout(window['_bt_' + cfg.canvasId]);
      window['_bt_' + cfg.canvasId] = setTimeout(() => { floatBadge.className = floatBadge.textContent = ''; }, 1500);

      // Glow-flash the whole stack panel
      const stackPanel = floatBadge.closest('#float-stack, #custom-float-stack');
      if (stackPanel) {
        const flashClass = (action === 'push' || action === 'replace') ? 'push-flash' : 'pop-flash';
        stackPanel.classList.remove('push-flash', 'pop-flash');
        // Force reflow to restart animation
        void stackPanel.offsetWidth;
        stackPanel.classList.add(flashClass);
        setTimeout(() => stackPanel.classList.remove(flashClass), 520);
      }
    }

    // ── Transition row highlight ──────────────────────────────────────────────
    function hlTransRow(id) {
      if (!transBody) return;
      transBody.querySelectorAll('tr').forEach(tr => tr.classList.toggle('active', tr.dataset.id === id));
    }

    // ── Status ────────────────────────────────────────────────────────────────
    function setStatus(cls, icon, msg) {
      if (!statusBox) return;
      statusBox.className = cls;
      const ic = statusBox.querySelector('.status-icon'); if (ic) ic.textContent = icon;
      if (statusTxt) statusTxt.textContent = msg;

      // VFX Enhancement: Screen Shake on Rejected
      if (renderer.vfxEnabled && cls === 'rejected') {
        const wrap = renderer.canvas.parentElement;
        if (wrap) {
          wrap.classList.remove('vfx-shake');
          void wrap.offsetWidth; // trigger reflow
          wrap.classList.add('vfx-shake');
          setTimeout(() => wrap.classList.remove('vfx-shake'), 600);
        }
      }
    }

    // ── Log ───────────────────────────────────────────────────────────────────
    function addLog(step, msg, cls) {
      if (!logEl) return;
      const first = logEl.querySelector('.log-row:first-child span.log-msg');
      if (first?.style.color === 'var(--text-dim)') logEl.innerHTML = '';
      const row = document.createElement('div');
      row.className = 'log-row ' + (cls || '');
      row.innerHTML = `<span class="log-step">#${step}</span><span class="log-msg">${msg}</span>`;
      logEl.appendChild(row); logEl.scrollTop = logEl.scrollHeight;
    }

    // Canvas resize observer
    const diagramEl = canvas.parentElement;
    if (diagramEl) {
      const ro = new ResizeObserver(() => renderer.resize());
      ro.observe(diagramEl);
    }

    return {
      pda, renderer, loadEx, doLoad, resetSim, cfg,
      get currentEx() { return cfg._currentEx; },
      set currentEx(v) { cfg._currentEx = v; },
      get palindromeVariant() { return cfg._palindromeVariant; },
      set palindromeVariant(v) { cfg._palindromeVariant = v; }
    };
  }

  // ════════════════════════════════════════════════════════════════════════════
  // CREATE THE TWO SIMULATOR ENGINES
  // ════════════════════════════════════════════════════════════════════════════

  const simEngine = createSimEngine({
    canvasId: 'main-canvas',
    zoomDisplayId: 'zoom-pct',
    inputStrId: 'input-str',
    btnLoadId: 'btn-load',
    btnStepId: 'btn-step',
    btnBackId: 'btn-back',
    btnResetId: 'btn-reset',
    btnAutoId: 'btn-auto',
    speedSliderId: 'speed-slider',
    speedLabelId: 'speed-label',
    statusBoxId: 'status-box',
    statusTxtId: 'status-text',
    tapeElId: 'tape',
    logElId: 'log',
    stepNumId: 'step-num',
    transBodyId: 'trans-body',
    testGridId: 'test-grid',
    floatStackInnerId: 'float-stack-inner',
    floatStackEmptyId: 'float-stack-empty',
    floatStackBadgeId: 'float-stack-badge',
    acceptModeId: 'accept-mode',
    execModeId: 'exec-mode',
    typeBadgeId: 'pda-type-badge',
    zoomInId: 'btn-zoom-in',
    zoomOutId: 'btn-zoom-out',
    zoomResetId: 'btn-zoom-reset',
    exNameId: 'ex-name',
    exNotationId: 'ex-notation',
    exDescId: 'ex-desc',
    exTypeNoteId: 'ex-type-note',
    _currentEx: 'anbn',
    _palindromeVariant: 'even',
  });

  const customEngine = createSimEngine({
    canvasId: 'custom-main-canvas',
    zoomDisplayId: 'custom-zoom-pct',
    inputStrId: 'custom-input-str',
    btnLoadId: 'custom-btn-load',
    btnStepId: 'custom-btn-step',
    btnBackId: 'custom-btn-back',
    btnResetId: 'custom-btn-reset',
    btnAutoId: 'custom-btn-auto',
    speedSliderId: 'custom-speed-slider',
    speedLabelId: 'custom-speed-label',
    statusBoxId: 'custom-status-box',
    statusTxtId: 'custom-status-text',
    tapeElId: 'custom-tape',
    logElId: 'custom-log',
    stepNumId: 'custom-step-num',
    transBodyId: 'custom-trans-body',
    testGridId: 'custom-test-grid',
    floatStackInnerId: 'custom-float-stack-inner',
    floatStackEmptyId: 'custom-float-stack-empty',
    floatStackBadgeId: 'custom-float-stack-badge',
    acceptModeId: 'custom-accept-mode',
    execModeId: 'custom-exec-mode',
    typeBadgeId: 'custom-pda-type-badge',
    zoomInId: 'custom-btn-zoom-in',
    zoomOutId: 'custom-btn-zoom-out',
    zoomResetId: 'custom-btn-zoom-reset',
    exNameId: 'custom-ex-name',
    exNotationId: 'custom-ex-notation',
    exDescId: 'custom-ex-desc',
    exTypeNoteId: 'custom-ex-type-note',
    _currentEx: 'custom',
    _palindromeVariant: 'even',
  });

  // Expose engines globally so early-registered handlers and switchTab can reach them
  window._simEngine = simEngine;
  window._customEngine = customEngine;

  // ── Make Stack Panels Draggable ───────────────────────────────────────────
  function makeDraggable(el, handle) {
    if (!el || !handle) return;
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;

    handle.onmousedown = (e) => {
      e.preventDefault();
      pos3 = e.clientX;
      pos4 = e.clientY;
      document.onmouseup = closeDragElement;
      document.onmousemove = elementDrag;
      el.classList.add('dragging');
    };

    function elementDrag(e) {
      e.preventDefault();
      pos1 = pos3 - e.clientX;
      pos2 = pos4 - e.clientY;
      pos3 = e.clientX;
      pos4 = e.clientY;

      let newTop = el.offsetTop - pos2;
      let newLeft = el.offsetLeft - pos1;

      // Keep within viewport boundaries
      const rect = el.getBoundingClientRect();
      const margin = 10;
      if (newTop < margin) newTop = margin;
      if (newLeft < margin) newLeft = margin;
      if (newTop + rect.height > window.innerHeight - margin) newTop = window.innerHeight - rect.height - margin;
      if (newLeft + rect.width > window.innerWidth - margin) newLeft = window.innerWidth - rect.width - margin;

      el.style.top = newTop + "px";
      el.style.left = newLeft + "px";
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    }

    function closeDragElement() {
      document.onmouseup = null;
      document.onmousemove = null;
      el.classList.remove('dragging');
    }
  }

  // Init draggable components
  makeDraggable(document.getElementById('float-stack'), document.getElementById('float-stack-hd'));
  makeDraggable(document.getElementById('custom-float-stack'), document.getElementById('custom-float-stack-hd'));
  makeDraggable(document.getElementById('focus-stack-panel'), document.querySelector('#focus-stack-panel .focus-stack-hd'));
  makeDraggable(document.getElementById('custom-focus-stack-panel'), document.querySelector('#custom-focus-stack-panel .focus-stack-hd'));

  // ════════════════════════════════════════════════════════════════════════════
  // EXAMPLES TAB → SIMULATOR example bar
  // ════════════════════════════════════════════════════════════════════════════

  const palindromeBar = document.getElementById('palindrome-variant-bar');
  const palindromeVariants = document.querySelectorAll('.pv-btn');
  const generatorBar = document.getElementById('generator-bar');

  document.querySelectorAll('.ex-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.exMode === 'regular') {
        // Switch to Regular sub-view
        switchTab('regular');
        palindromeBar.style.display = 'none';
        generatorBar.style.display = 'none';
        if (window._rlEngine) {
          window._rlEngine.renderer.resize();
        }
        return;
      }
      const key = btn.dataset.ex;
      document.querySelectorAll('.ex-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      simEngine.currentEx = key;
      palindromeBar.style.display = key === 'palindrome' ? 'flex' : 'none';
      generatorBar.style.display = key === 'generated' ? 'flex' : 'none';
      simEngine.loadEx(key, simEngine.palindromeVariant);
    });
  });

  // "← Back to PDAs" from regular sub-view
  document.getElementById('rl-back-to-pda')?.addEventListener('click', () => {
    switchTab('simulator');
    // Restore last active ex-btn
    const lastEx = simEngine.currentEx || 'anbn';
    document.querySelectorAll('.ex-btn').forEach(b => b.classList.toggle('active', b.dataset.ex === lastEx));
  });

  palindromeVariants.forEach(btn => {
    btn.addEventListener('click', () => {
      simEngine.palindromeVariant = btn.dataset.variant;
      palindromeVariants.forEach(b => b.classList.toggle('active', b.dataset.variant === btn.dataset.variant));
      if (simEngine.currentEx === 'palindrome') simEngine.loadEx('palindrome', btn.dataset.variant);
    });
  });

  // Quick-load preset
  const langPreset = document.getElementById('lang-preset');
  const btnLoadPreset = document.getElementById('btn-load-preset');
  if (btnLoadPreset) btnLoadPreset.addEventListener('click', () => {
    const v = langPreset?.value;
    if (v && EXAMPLES[v]) {
      document.querySelectorAll('.ex-btn').forEach(b => b.classList.toggle('active', b.dataset.ex === v));
      simEngine.currentEx = v;
      palindromeBar.style.display = v === 'palindrome' ? 'flex' : 'none';
      generatorBar.style.display = v === 'generated' ? 'flex' : 'none';
      simEngine.loadEx(v, simEngine.palindromeVariant);
    }
  });

  // Gallery "Load in Simulator" buttons
  document.querySelectorAll('.btn-load-sim').forEach(btn => {
    btn.addEventListener('click', () => {
      const exKey = btn.dataset.ex;
      const variant = btn.dataset.variant;
      if (exKey === 'custom') { switchTab('builder'); return; }
      switchTab('simulator');
      simEngine.currentEx = exKey;
      if (variant) {
        simEngine.palindromeVariant = variant;
        palindromeVariants.forEach(b => b.classList.toggle('active', b.dataset.variant === variant));
      }
      palindromeBar.style.display = exKey === 'palindrome' ? 'flex' : 'none';
      generatorBar.style.display = exKey === 'generated' ? 'flex' : 'none';
      document.querySelectorAll('.ex-btn').forEach(b => b.classList.toggle('active', b.dataset.ex === exKey));
      simEngine.loadEx(exKey, simEngine.palindromeVariant);
      simEngine.renderer.resize();
      const ex = EXAMPLES[exKey];
      const tc = exKey === 'palindrome'
        ? ex.variants[simEngine.palindromeVariant]?.testCases?.[0] ?? ''
        : ex.testCases?.[0] ?? '';
      const si = document.getElementById('input-str');
      if (si) si.value = tc;
      setTimeout(() => simEngine.doLoad(), 80);
    });
  });

  // Gallery "Load in Regular Sim" buttons
  document.querySelectorAll('.btn-load-rl').forEach(btn => {
    btn.addEventListener('click', () => {
      const rlKey = btn.dataset.rl;
      // Switch to regular sub-view
      switchTab('regular');
      document.querySelectorAll('.rl-btn').forEach(b => b.classList.toggle('active', b.dataset.rl === rlKey));
      if (window._rlEngine && window._rlLoadRegular) {
        window._rlLoadRegular(rlKey);
        // Load first test case
        const rlEx = window._rlExamples?.[rlKey];
        if (rlEx?.testCases?.length) {
          const inp = document.getElementById('rl-input-str');
          if (inp) inp.value = rlEx.testCases[0];
          setTimeout(() => window._rlEngine.doLoad(), 80);
        }
      }
    });
  });

  // ── Generator bar ────────────────────────────────────────────────────────────
  (function wireGenerator() {
    const sym1Mult = document.getElementById('gen-sym1-mult');
    const sym2Mult = document.getElementById('gen-sym2-mult');
    const sym1Sel = document.getElementById('gen-sym1');
    const sym2Sel = document.getElementById('gen-sym2');
    const btnApply = document.getElementById('btn-gen-apply');
    const genPreview = document.getElementById('gen-preview');
    if (!btnApply) return;

    function updatePreview() {
      const p = parseInt(sym1Mult.value) || 1;
      const q = parseInt(sym2Mult.value) || 1;
      const s1 = sym1Sel.value;
      const s2 = sym2Sel.value;
      if (genPreview) genPreview.textContent = `L = { ${s1}^(${p}n) ${s2}^(${q}n) | n ≥ 1 }`;
    }
    [sym1Mult, sym2Mult, sym1Sel, sym2Sel].forEach(el => {
      if (el) { el.addEventListener('change', updatePreview); el.addEventListener('input', updatePreview); }
    });
    updatePreview();

    btnApply.addEventListener('click', () => {
      const p = Math.max(1, Math.min(9, parseInt(sym1Mult.value) || 1));
      const q = Math.max(1, Math.min(9, parseInt(sym2Mult.value) || 1));
      const s1 = sym1Sel.value;
      const s2 = sym2Sel.value;
      if (s1 === s2) {
        if (genPreview) { genPreview.textContent = '⚠ Symbols must differ'; genPreview.style.color = 'var(--red)'; }
        setTimeout(() => { if (genPreview) { genPreview.style.color = ''; updatePreview(); } }, 1800); return;
      }
      const ex = EXAMPLES.generated;
      ex._p = p; ex._q = q; ex._sym1 = s1; ex._sym2 = s2;
      ex.name = `${s1}^(${p}n) ${s2}^(${q}n) Language`;
      ex.notation = `L = { ${s1}^(${p}n) ${s2}^(${q}n) | n ≥ 1 }`;
      ex.description = `Push ${q} markers per '${s1}'. Pop-chain of ${p} per '${s2}'. Ratio ${s1}:${s2} = ${p}:${q}.`;
      ex.testCases = ex.generateTestCases();
      simEngine.currentEx = 'generated';
      document.querySelectorAll('.ex-btn').forEach(b => b.classList.toggle('active', b.dataset.ex === 'generated'));
      simEngine.loadEx('generated');
      const si = document.getElementById('input-str');
      if (si && ex.testCases.length) si.value = ex.testCases[0];
      setTimeout(() => simEngine.doLoad(), 80);
    });
  })();

  // ── Panel sub-tabs (Simulator) ────────────────────────────────────────────
  document.querySelectorAll('.ptab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#panel-info .ptab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('#panel-info .ptab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      const el = document.getElementById('ptab-' + tab.dataset.ptab);
      if (el) el.classList.add('active');
    });
  });

  // ── Panel sub-tabs (Custom sim) ───────────────────────────────────────────
  document.querySelectorAll('.cptab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#custom-panel-info .cptab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('#custom-panel-info .cptab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      const el = document.getElementById('cptab-' + tab.dataset.cptab);
      if (el) el.classList.add('active');
    });
  });

  // ── Collapsible panels ────────────────────────────────────────────────────
  function wireCollapse(btnId, panelId, rendererToResize) {
    const btn = document.getElementById(btnId);
    const panel = document.getElementById(panelId);
    if (!btn || !panel) return;
    let collapsed = false;
    btn.addEventListener('click', () => {
      collapsed = !collapsed;
      panel.classList.toggle('panel-collapsed', collapsed);
      btn.textContent = collapsed ? '▶' : '◀';
      btn.title = collapsed ? 'Expand panel' : 'Collapse panel';
      setTimeout(() => { rendererToResize.resize(); }, 320);
    });
  }
  wireCollapse('btn-collapse-panel', 'panel-info', simEngine.renderer);
  wireCollapse('btn-collapse-custom', 'custom-panel-info', customEngine.renderer);

  // ── Builder CTA card ─────────────────────────────────────────────────────
  function updateBuilderCta() {
    const custom = EXAMPLES.custom;
    const dot = document.getElementById('bcta-dot');
    const label = document.getElementById('bcta-status-label');
    const stats = document.getElementById('bcta-stats');
    const hint = document.getElementById('bcta-hint');
    const btnTxt = document.getElementById('bcta-btn-text');
    const stateCount = document.getElementById('bcta-state-count');
    const transCount = document.getElementById('bcta-trans-count');
    const typeBadge = document.getElementById('bcta-type-badge');
    const card = document.getElementById('builder-cta-card');

    const ns = custom._states.length;
    const nt = custom._transitions.length;
    const hasStart = custom._states.some(s => s.isStart);
    const hasAccept = custom._states.some(s => s.isAccept);

    if (ns === 0) {
      dot?.setAttribute('data-state', 'empty');
      if (label) label.textContent = 'No PDA built yet';
      if (stats) stats.style.display = 'none';
      if (hint) hint.textContent = 'Design states and transitions in the Builder, then come back here to simulate.';
      if (btnTxt) btnTxt.textContent = 'Open Builder';
      card?.setAttribute('data-state', 'empty');
    } else if (!hasStart || !hasAccept || nt === 0) {
      dot?.setAttribute('data-state', 'partial');
      const missing = [];
      if (!hasStart) missing.push('start state');
      if (!hasAccept) missing.push('accept state');
      if (nt === 0) missing.push('transitions');
      if (label) label.textContent = 'Incomplete PDA';
      if (stats) { stats.style.display = 'flex'; }
      if (stateCount) stateCount.textContent = ns;
      if (transCount) transCount.textContent = nt;
      if (typeBadge) typeBadge.textContent = '?';
      if (hint) hint.textContent = `Missing: ${missing.join(', ')}.`;
      if (btnTxt) btnTxt.textContent = 'Fix in Builder';
      card?.setAttribute('data-state', 'partial');
    } else {
      dot?.setAttribute('data-state', 'ready');
      if (label) label.textContent = 'PDA ready to simulate';
      if (stats) { stats.style.display = 'flex'; }
      if (stateCount) stateCount.textContent = ns;
      if (transCount) transCount.textContent = nt;
      // Detect DPDA/NPDA from custom transitions
      const tmpPDA = new PDA();
      custom.build(tmpPDA);
      const detectedType = tmpPDA.detectType();
      if (typeBadge) {
        typeBadge.textContent = detectedType;
        typeBadge.className = 'bcta-stat-num ' + detectedType.toLowerCase();
      }
      if (hint) hint.textContent = `${ns} state${ns !== 1 ? 's' : ''}, ${nt} transition${nt !== 1 ? 's' : ''}. Click to edit or add more.`;
      if (btnTxt) btnTxt.textContent = 'Edit in Builder';
      card?.setAttribute('data-state', 'ready');
    }
  }

  // Go to Builder button (from custom tab definition panel)
  document.getElementById('btn-goto-builder')?.addEventListener('click', () => {
    switchTab('builder');
  });

  // Update CTA whenever custom tab is focused
  document.querySelector('.nav-tab[data-tab="custom-sim"]')?.addEventListener('click', updateBuilderCta);
  // Also update after builder is applied
  // Run once on init
  updateBuilderCta();

  // ════════════════════════════════════════════════════════════════════════════
  // CUSTOM PDA BUILDER
  // ════════════════════════════════════════════════════════════════════════════

  const custom = EXAMPLES.custom;

  const cbStateId = document.getElementById('cb-state-id');
  const cbStateLabel = document.getElementById('cb-state-label');
  const cbIsStart = document.getElementById('cb-is-start');
  const cbIsAccept = document.getElementById('cb-is-accept');
  const btnAddState = document.getElementById('btn-add-state');
  const cbStateList = document.getElementById('cb-state-list');
  const cbTransTbody = document.getElementById('cb-trans-tbody');     // may be null now
  const cbTransTable = document.getElementById('cb-trans-table');     // may be null now
  const cbDeltaEntries = document.getElementById('cb-delta-entries');   // new container
  const btnAddTransRow = document.getElementById('btn-add-trans-row');
  const btnApplyCustom = document.getElementById('btn-apply-custom');
  const cbTestInput = document.getElementById('cb-test-input');
  const btnAddTestCase = document.getElementById('btn-add-test-case');

  // Custom tab inline test-string add
  const customTcInput = document.getElementById('custom-tc-input');
  const customBtnAddTc = document.getElementById('custom-btn-add-tc');
  if (customBtnAddTc) customBtnAddTc.addEventListener('click', () => {
    const tc = customTcInput?.value.trim() ?? '';
    if (!custom.testCases.includes(tc)) custom.testCases.push(tc);
    if (customTcInput) customTcInput.value = '';
    const grid = document.getElementById('custom-test-grid');
    if (grid) {
      const pill = document.createElement('div');
      pill.className = 'test-pill'; pill.textContent = tc || 'ε';
      pill.addEventListener('click', () => {
        const inp = document.getElementById('custom-input-str');
        if (inp) { inp.value = tc; inp.classList.remove('input-str-invalid'); }
        const errBadge = inp?.parentNode?.querySelector('.input-str-error-badge');
        if (errBadge) errBadge.style.display = 'none';
        customEngine.doLoad();
      });
      grid.appendChild(pill);
    }
  });
  if (customTcInput) customTcInput.addEventListener('keydown', e => { if (e.key === 'Enter') customBtnAddTc?.click(); });

  let dragSrcIndex = null;

  function getStateOpts(selectedId = '') {
    let opts = '<option value="">—</option>';
    custom._states.forEach(s => {
      opts += `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${s.label || s.id}</option>`;
    });
    return opts;
  }

  // ── δ-notation transition editor ─────────────────────────────────────────
  // Each transition is shown as: δ(from, input, stackTop) = (to, push)
  // with an inline text field users type into, plus parse/validate on change.
  function parseOneDelta(raw) {
    // Accepts: δ(q0, a, $) = (q1, A$)  or  d(q0, a, $) = (q1, A$)
    // Returns {from,to,input,stackTop,push} or null
    const s = raw.replace(/\s/g, '').replace(/^[δd\u03b4]/, '');
    const m = s.match(/^\(([^,]+),([^,]+),([^)]+)\)=\(([^,]+),([^)]+)\)$/);
    if (!m) return null;
    const norm = v => (v === '\u03b5' || v === '' || v.toLowerCase() === 'eps') ? '\u03b5' : v;
    return { from: m[1], to: m[4], input: norm(m[2]), stackTop: norm(m[3]), push: norm(m[5]) };
  }

  function fmtDelta(t) {
    const fromLbl = custom._states.find(s => s.id === t.from)?.label || t.from || '?';
    const toLbl = custom._states.find(s => s.id === t.to)?.label || t.to || '?';
    const push = (t.push === '\u03b5' || !t.push) ? '\u03b5' : t.push;
    return `\u03b4(${fromLbl}, ${t.input}, ${t.stackTop}) = (${toLbl}, ${push})`;
  }

  function renderTransTable() {
    const container = cbDeltaEntries;
    if (!container) return;
    container.innerHTML = '';

    if (!custom._transitions.length) {
      const hint = document.createElement('div');
      hint.className = 'cb-delta-hint';
      hint.textContent = 'No transitions yet. Click “+ Add Transition” below.';
      container.appendChild(hint);
      return;
    }

    const INPUT_SYMS = ['ε', 'a', 'b', 'c', '(', ')', '0', '1', 'x', 'y', 'z'];
    const STACK_SYMS = ['ε', '$', 'A', 'B', 'C', 'P', 'M', 'D', 'X', 'Y', 'Z'];

    function mkSel(opts, curVal, cls) {
      const sel = document.createElement('select');
      sel.className = cls;
      opts.forEach(o => {
        const op = document.createElement('option');
        op.value = op.textContent = o;
        if (o === curVal) op.selected = true;
        sel.appendChild(op);
      });
      const oth = document.createElement('option');
      oth.value = '__other__'; oth.textContent = 'other…';
      sel.appendChild(oth);
      return sel;
    }

    function stateSelOpts(selId) {
      const labels = ['—', ...custom._states.map(s => s.label || s.id)];
      const curLbl = custom._states.find(s => s.id === selId)?.label || selId || '—';
      return mkSel(labels, curLbl, 'cb-dd cb-dd-state');
    }

    function labelToId(lbl) {
      const f = custom._states.find(s => s.label === lbl || s.id === lbl);
      return f ? f.id : (lbl === '—' ? '' : lbl);
    }

    function lbl(txt) {
      const s = document.createElement('span');
      s.className = 'cb-dd-lbl'; s.textContent = txt; return s;
    }

    custom._transitions.forEach((t, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'cb-delta-wrap';
      wrap.dataset.idx = i;
      wrap.draggable = true;

      // ── Drag handle ───────────────────────────────────────────────────────
      const dragHandle = document.createElement('div');
      dragHandle.className = 'cb-drag-handle';
      dragHandle.title = 'Drag to reorder';
      dragHandle.textContent = '⠿';
      dragHandle.addEventListener('mousedown', () => { wrap.draggable = true; });

      wrap.addEventListener('dragstart', e => {
        dragSrcIndex = i;
        wrap.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(i));
      });
      wrap.addEventListener('dragend', () => {
        wrap.classList.remove('dragging');
        document.querySelectorAll('.cb-delta-wrap').forEach(w => w.classList.remove('drag-over-above', 'drag-over-below'));
      });
      wrap.addEventListener('dragover', e => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = wrap.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        wrap.classList.remove('drag-over-above', 'drag-over-below');
        wrap.classList.add(e.clientY < mid ? 'drag-over-above' : 'drag-over-below');
      });
      wrap.addEventListener('dragleave', () => {
        wrap.classList.remove('drag-over-above', 'drag-over-below');
      });
      wrap.addEventListener('drop', e => {
        e.preventDefault();
        wrap.classList.remove('drag-over-above', 'drag-over-below');
        const dest = i;
        if (dragSrcIndex === null || dragSrcIndex === dest) return;
        const rect = wrap.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        const insertAfter = e.clientY >= mid;
        const moved = custom._transitions.splice(dragSrcIndex, 1)[0];
        const adjustedDest = dragSrcIndex < dest ? dest - 1 : dest;
        const insertIdx = insertAfter ? adjustedDest + 1 : adjustedDest;
        custom._transitions.splice(insertIdx, 0, moved);
        dragSrcIndex = null;
        renderTransTable();
      });

      // ── Dropdown row ──────────────────────────────────────────────────
      const ddRow = document.createElement('div');
      ddRow.className = 'cb-dd-row';

      const ddFrom = stateSelOpts(t.from);
      const ddInput = mkSel(INPUT_SYMS, t.input === 'ε' ? 'ε' : t.input, 'cb-dd cb-dd-sym');
      const ddStack = mkSel(STACK_SYMS, t.stackTop === 'ε' ? 'ε' : t.stackTop, 'cb-dd cb-dd-sym');
      const ddTo = stateSelOpts(t.to);
      const ddPush = mkSel(STACK_SYMS, t.push === 'ε' ? 'ε' : t.push, 'cb-dd cb-dd-sym');

      ddRow.append(lbl('δ('), ddFrom, lbl(','), ddInput, lbl(','), ddStack, lbl(') ='), lbl('('), ddTo, lbl(','), ddPush, lbl(')'));

      function syncDropdownsToField() {
        if (ddFrom.value === '__other__' || ddTo.value === '__other__') return;
        const newT = {
          from: labelToId(ddFrom.value === '—' ? '' : ddFrom.value),
          input: ddInput.value === '__other__' ? t.input : ddInput.value,
          stackTop: ddStack.value === '__other__' ? t.stackTop : ddStack.value,
          to: labelToId(ddTo.value === '—' ? '' : ddTo.value),
          push: ddPush.value === '__other__' ? t.push : ddPush.value,
        };
        custom._transitions[i] = newT;
        const tf = wrap.querySelector('.cb-delta-inp');
        const st = wrap.querySelector('.cb-delta-status');
        if (tf) { tf.value = fmtDelta(newT); tf.classList.remove('error'); }
        if (st) { st.textContent = '✓'; st.className = 'cb-delta-status ok'; }
      }

      [ddFrom, ddInput, ddStack, ddTo, ddPush].forEach(sel => {
        sel.addEventListener('change', () => {
          if (sel.value === '__other__') { wrap.querySelector('.cb-delta-inp')?.focus(); return; }
          syncDropdownsToField();
        });
      });

      // ── Text field row ────────────────────────────────────────────────
      const tfRow = document.createElement('div');
      tfRow.className = 'cb-delta-row';

      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'cb-delta-inp';
      inp.value = fmtDelta(t);
      inp.placeholder = 'δ(from, input, stackTop) = (to, push)';
      inp.spellcheck = false;

      const status = document.createElement('span');
      status.className = 'cb-delta-status';

      function validate() {
        const parsed = parseOneDelta(inp.value);
        if (parsed) {
          const newT = {
            from: labelToId(parsed.from),
            to: labelToId(parsed.to),
            input: parsed.input,
            stackTop: parsed.stackTop,
            push: parsed.push
          };
          custom._transitions[i] = newT;
          status.textContent = '✓';
          status.className = 'cb-delta-status ok';
          inp.classList.remove('error');
          // sync dropdowns
          const fromLbl = custom._states.find(s => s.id === newT.from)?.label || newT.from || '—';
          const toLbl = custom._states.find(s => s.id === newT.to)?.label || newT.to || '—';
          [...ddFrom.options].forEach(o => { o.selected = o.value === fromLbl; });
          [...ddTo.options].forEach(o => { o.selected = o.value === toLbl; });
          [...ddInput.options].forEach(o => { o.selected = o.value === newT.input; });
          [...ddStack.options].forEach(o => { o.selected = o.value === newT.stackTop; });
          [...ddPush.options].forEach(o => { o.selected = o.value === newT.push; });
        } else {
          status.textContent = '✗ — use: δ(from, input, stack) = (to, push)';
          status.className = 'cb-delta-status err';
          inp.classList.add('error');
        }
      }

      inp.addEventListener('input', validate);
      inp.addEventListener('change', validate);
      inp.addEventListener('blur', () => { if (!inp.classList.contains('error')) inp.value = fmtDelta(custom._transitions[i]); });

      const del = document.createElement('button');
      del.className = 'cb-del'; del.textContent = '✕'; del.title = 'Delete';
      del.addEventListener('click', () => { custom._transitions.splice(i, 1); renderTransTable(); });

      // VFX Hover Pulse logic for Builder
      wrap.addEventListener('mouseenter', () => { if (window._customEngine?.renderer) window._customEngine.renderer.hoverTransitionId = t.id; });
      wrap.addEventListener('mouseleave', () => { if (window._customEngine?.renderer) window._customEngine.renderer.hoverTransitionId = null; });

      tfRow.append(inp, status, del);
      wrap.append(dragHandle, ddRow, tfRow);
      container.appendChild(wrap);
    });
  }
  if (btnAddTransRow) btnAddTransRow.addEventListener('click', () => {
    custom._transitions.push({ from: '', to: '', input: 'ε', stackTop: 'ε', push: 'ε' });
    renderTransTable();
    // Focus the last new input
    const entries = cbDeltaEntries?.querySelectorAll('.cb-delta-inp');
    if (entries?.length) entries[entries.length - 1].focus();
    cbDeltaEntries?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  });

  // ── Pretty-print state labels with superscripts ───────────────────────────
  // Converts patterns like "q0", "q₀", superscript digits, and math notation
  // into a display HTML string with proper <sup> for exponents.
  // e.g. "q0" → "q<sub>0</sub>", "aⁿbⁿ" → "a<sup>n</sup>b<sup>n</sup>"
  function renderLabelHTML(raw) {
    if (!raw) return '';
    const SUP_MAP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', 'ⁿ': 'n', 'ᵐ': 'm', 'ᵏ': 'k', 'ᵢ': 'i' };
    const SUB_MAP = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x' };
    let out = '';
    for (const ch of raw) {
      if (SUP_MAP[ch]) out += `<sup>${SUP_MAP[ch]}</sup>`;
      else if (SUB_MAP[ch]) out += `<sub>${SUB_MAP[ch]}</sub>`;
      else out += ch.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    return out;
  }

  function renderStateList() {
    if (!cbStateList) return;
    cbStateList.innerHTML = '';
    custom._states.forEach((s, i) => {
      const row = document.createElement('div');
      row.className = 'cb-item';

      // ── Chip (click-to-rename inline) ──────────────────────────────────────
      const chip = document.createElement('span');
      chip.className = `cb-chip${s.isStart ? ' start' : ''}${s.isAccept ? ' accept' : ''}`;
      chip.innerHTML = renderLabelHTML(s.label || s.id);
      chip.title = 'Click to rename';
      chip.style.cursor = 'text';
      chip.addEventListener('click', () => startInlineRename(chip, s, i));

      const meta = document.createElement('span');
      meta.className = 'cb-meta';
      meta.textContent = (s.isStart ? '▶ start  ' : '') + (s.isAccept ? '✓ accept' : '');

      const del = document.createElement('button');
      del.className = 'cb-del';
      del.dataset.i = i;
      del.textContent = '✕';
      del.addEventListener('click', () => { custom._states.splice(i, 1); renderStateList(); renderTransTable(); });

      row.append(chip, meta, del);
      cbStateList.appendChild(row);
    });
    renderTransTable();
  }

  // ── Inline rename for state chips ─────────────────────────────────────────
  function startInlineRename(chip, stateObj, idx) {
    if (chip.querySelector('input')) return; // already editing
    const currentLabel = stateObj.label || stateObj.id;

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = currentLabel;
    inp.className = 'cb-rename-inp';
    inp.placeholder = 'e.g. q₀  or  aⁿ';
    inp.title = 'Type label. Use Unicode: ₀₁₂ for subscripts, ⁿ²³ for superscripts, or just plain text.';

    // live preview as superscript-rendered HTML in a tooltip-like sibling
    const preview = document.createElement('span');
    preview.className = 'cb-rename-preview';
    preview.innerHTML = renderLabelHTML(currentLabel);

    inp.addEventListener('input', () => {
      preview.innerHTML = renderLabelHTML(inp.value) || '<span style="opacity:.4">preview</span>';
    });

    const commit = () => {
      const newLabel = inp.value.trim() || currentLabel;
      custom._states[idx].label = newLabel;
      // Also update any transitions referencing this state by id (labels used in display only)
      renderStateList(); // re-renders all chips including the updated one
      renderTransTable();
    };

    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
      if (e.key === 'Escape') { inp.value = currentLabel; inp.blur(); }
    });
    inp.addEventListener('blur', commit);

    chip.innerHTML = '';
    chip.style.cursor = 'default';
    chip.appendChild(inp);
    chip.appendChild(preview);
    inp.focus();
    inp.select();
  }

  if (btnAddState) btnAddState.addEventListener('click', () => {
    const id = cbStateId.value.trim(), label = cbStateLabel.value.trim() || id;
    if (!id) { cbStateId.focus(); return; }
    // Duplicate ID check — show clear error message
    if (custom._states.find(s => s.id === id)) {
      cbStateId.style.borderColor = 'var(--red)';
      const existingErr = cbStateId.parentNode.querySelector('.cb-state-err');
      if (!existingErr) {
        const errMsg = document.createElement('span');
        errMsg.className = 'cb-state-err';
        errMsg.style.cssText = 'color:var(--red);font-size:11px;margin-left:6px;';
        errMsg.textContent = `State ID "${id}" already exists`;
        cbStateId.parentNode.appendChild(errMsg);
        setTimeout(() => { errMsg.remove(); cbStateId.style.borderColor = ''; }, 2000);
      }
      return;
    }
    if (cbIsStart.checked) custom._states.forEach(s => s.isStart = false);
    custom._states.push({ id, label, isStart: cbIsStart.checked, isAccept: cbIsAccept.checked });
    cbStateId.value = cbStateLabel.value = ''; cbIsStart.checked = cbIsAccept.checked = false;
    renderStateList();
  });

  if (btnAddTestCase) btnAddTestCase.addEventListener('click', () => {
    const tc = cbTestInput.value.trim();
    if (!custom.testCases.includes(tc)) custom.testCases.push(tc);
    cbTestInput.value = '';
  });

  // ── Builder validation helper ─────────────────────────────────────────────
  function validateCustomPDA() {
    const warnings = [];

    // 1. No start state
    if (!custom._states.some(s => s.isStart))
      warnings.push('No start state defined. Mark one state as the start state.');

    // 2. No accept state
    if (!custom._states.some(s => s.isAccept))
      warnings.push('No accept state defined. Mark at least one state as accepting.');

    // 3. Incomplete transitions (empty from/to)
    const incomplete = custom._transitions.filter(t => !t.from || !t.to);
    if (incomplete.length)
      warnings.push(`${incomplete.length} transition(s) have empty from/to state — fill or delete them.`);

    // 4. Conflicting transitions — same (from, input, stackTop) fires multiple times
    const conflicts = [];
    for (let i = 0; i < custom._transitions.length; i++) {
      for (let j = i + 1; j < custom._transitions.length; j++) {
        const a = custom._transitions[i], b = custom._transitions[j];
        if (a.from !== b.from) continue;
        const inputMatch = a.input === b.input || a.input === 'ε' || b.input === 'ε';
        const stackMatch = a.stackTop === b.stackTop || a.stackTop === 'ε' || b.stackTop === 'ε';
        if (inputMatch && stackMatch) {
          const fa = custom._states.find(s => s.id === a.from)?.label || a.from;
          conflicts.push(`δ(${fa}, ${a.input}, ${a.stackTop}) and δ(${fa}, ${b.input}, ${b.stackTop}) conflict → NPDA`);
        }
      }
    }
    if (conflicts.length)
      warnings.push(`Non-deterministic conflict(s) detected (${conflicts.length}). This PDA will run as NPDA:\n• ${conflicts.slice(0, 3).join('\n• ')}${conflicts.length > 3 ? '\n  …and ' + (conflicts.length - 3) + ' more' : ''}`);

    return warnings;
  }

  function showBuilderWarnings(warnings, onProceed) {
    document.getElementById('cb-validation-banner')?.remove();
    if (!warnings.length) { onProceed(); return; }

    const banner = document.createElement('div');
    banner.id = 'cb-validation-banner';
    banner.style.cssText = [
      'background:rgba(255,56,96,0.12)',
      'border:1px solid var(--red)',
      'border-radius:8px',
      'padding:12px 14px',
      'margin:10px 0',
      'font-size:12px',
      'line-height:1.6',
      'color:var(--text)'
    ].join(';');

    const title = document.createElement('div');
    title.style.cssText = 'font-weight:700;color:var(--red);margin-bottom:6px;';
    title.textContent = `⚠ ${warnings.length} validation issue${warnings.length > 1 ? 's' : ''} found`;
    banner.appendChild(title);

    warnings.forEach(w => {
      const item = document.createElement('div');
      item.style.cssText = 'white-space:pre-wrap;margin-bottom:4px;padding-left:8px;border-left:2px solid var(--red);';
      item.textContent = w;
      banner.appendChild(item);
    });

    const hardErrors = warnings.filter(w => !w.includes('NPDA'));
    if (!hardErrors.length) {
      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'margin-top:8px;display:flex;gap:8px;';
      const proceedBtn = document.createElement('button');
      proceedBtn.style.cssText = 'background:var(--amber);color:#000;border:none;padding:4px 12px;border-radius:4px;cursor:pointer;font-size:11px;';
      proceedBtn.textContent = 'Proceed anyway (NPDA)';
      proceedBtn.addEventListener('click', () => { banner.remove(); onProceed(); });
      const dismissBtn = document.createElement('button');
      dismissBtn.style.cssText = 'background:transparent;color:var(--text-dim);border:1px solid var(--border);padding:4px 10px;border-radius:4px;cursor:pointer;font-size:11px;';
      dismissBtn.textContent = 'Fix first';
      dismissBtn.addEventListener('click', () => banner.remove());
      btnRow.appendChild(proceedBtn);
      btnRow.appendChild(dismissBtn);
      banner.appendChild(btnRow);
    } else {
      const note = document.createElement('div');
      note.style.cssText = 'margin-top:6px;color:var(--text-dim);font-size:11px;';
      note.textContent = 'Fix the errors above before simulating.';
      banner.appendChild(note);
    }

    btnApplyCustom.parentNode.insertBefore(banner, btnApplyCustom);
  }

  if (btnApplyCustom) btnApplyCustom.addEventListener('click', () => {
    if (!custom._states.length) return;

    const warnings = validateCustomPDA();
    showBuilderWarnings(warnings, () => {
      if (!custom.testCases.length) custom.testCases.push('');
      switchTab('custom-sim');
      customEngine.currentEx = 'custom';
      customEngine.loadEx('custom');
      customEngine.renderer.resize();
      // Switch to test cases sub-tab
      document.querySelectorAll('#custom-panel-info .cptab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('#custom-panel-info .cptab-content').forEach(c => c.classList.remove('active'));
      document.querySelector('.cptab[data-cptab="testcases"]')?.classList.add('active');
      document.getElementById('cptab-testcases')?.classList.add('active');
      const inp = document.getElementById('custom-input-str');
      if (inp && custom.testCases.length) inp.value = custom.testCases[0];
      setTimeout(() => customEngine.doLoad(), 80);
      // Refresh CTA card now that a PDA is loaded
      updateBuilderCta();
    });
  });

  // ── Builder presets ───────────────────────────────────────────────────────
  const BUILDER_PRESETS = {
    anbn: {
      states: [
        { id: 'q0', label: 'q₀', isStart: true, isAccept: false },
        { id: 'q1', label: 'q₁', isStart: false, isAccept: false },
        { id: 'q2', label: 'q₂', isStart: false, isAccept: false },
        { id: 'q3', label: 'q₃', isStart: false, isAccept: true }
      ],
      transitions: [
        { from: 'q0', to: 'q1', input: 'ε', stackTop: '$', push: '$' },
        { from: 'q1', to: 'q1', input: 'a', stackTop: 'ε', push: 'A' },
        { from: 'q1', to: 'q2', input: 'b', stackTop: 'A', push: 'ε' },
        { from: 'q2', to: 'q2', input: 'b', stackTop: 'A', push: 'ε' },
        { from: 'q2', to: 'q3', input: 'ε', stackTop: '$', push: '$' }
      ],
      testCases: ['ab', 'aabb', 'aaabbb', 'aaaabbbb', 'aab', 'abb']
    },
    brackets: {
      states: [
        { id: 'q0', label: 'q₀', isStart: true, isAccept: true },
        { id: 'q1', label: 'q₁', isStart: false, isAccept: false }
      ],
      transitions: [
        { from: 'q0', to: 'q1', input: '(', stackTop: 'ε', push: 'P' },
        { from: 'q1', to: 'q1', input: '(', stackTop: 'ε', push: 'P' },
        { from: 'q1', to: 'q1', input: ')', stackTop: 'P', push: 'ε' },
        { from: 'q1', to: 'q0', input: 'ε', stackTop: '$', push: '$' }
      ],
      testCases: ['()', '(())', '()()', '((()))', '(()(()))', ')', '(()']
    },

    palindrome: {
      states: [
        { id: 'q0', label: 'q₀', isStart: true, isAccept: false },
        { id: 'q1', label: 'q₁', isStart: false, isAccept: false },
        { id: 'q2', label: 'q₂', isStart: false, isAccept: false },
        { id: 'q3', label: 'q₃', isStart: false, isAccept: true }
      ],
      transitions: [
        { from: 'q0', to: 'q1', input: 'ε', stackTop: '$', push: '$' },
        { from: 'q1', to: 'q1', input: 'a', stackTop: 'ε', push: 'A' },
        { from: 'q1', to: 'q1', input: 'b', stackTop: 'ε', push: 'B' },
        { from: 'q1', to: 'q2', input: 'ε', stackTop: 'ε', push: 'ε' },
        { from: 'q2', to: 'q2', input: 'a', stackTop: 'A', push: 'ε' },
        { from: 'q2', to: 'q2', input: 'b', stackTop: 'B', push: 'ε' },
        { from: 'q2', to: 'q3', input: 'ε', stackTop: '$', push: '$' }
      ],
      testCases: ['abba', 'baab', 'aa', 'bb', 'abccba', 'abab', 'abc', 'a']
    },

    anb2n: {
      states: [
        { id: 'q0', label: 'q₀', isStart: true, isAccept: false },
        { id: 'q1', label: 'q₁', isStart: false, isAccept: false },
        { id: 'q2', label: 'q₂', isStart: false, isAccept: false },
        { id: 'q3', label: 'q₃', isStart: false, isAccept: true }
      ],
      transitions: [
        { from: 'q0', to: 'q1', input: 'ε', stackTop: '$', push: '$' },
        { from: 'q1', to: 'q1', input: 'a', stackTop: 'ε', push: 'BB' },
        { from: 'q1', to: 'q2', input: 'b', stackTop: 'B', push: 'ε' },
        { from: 'q2', to: 'q2', input: 'b', stackTop: 'B', push: 'ε' },
        { from: 'q2', to: 'q3', input: 'ε', stackTop: '$', push: '$' }
      ],
      testCases: ['abb', 'aabbbb', 'aaabbbbbb', 'ab', 'aabb', 'abbb']
    },

    endsa: {
      states: [
        { id: 'q1', label: 'q₁', isStart: true, isAccept: false },
        { id: 'q2', label: 'qₐ', isStart: false, isAccept: true }
      ],
      transitions: [
        { from: 'q1', to: 'q2', input: 'a', stackTop: 'ε', push: 'ε' },
        { from: 'q2', to: 'q2', input: 'a', stackTop: 'ε', push: 'ε' },
        { from: 'q2', to: 'q1', input: 'b', stackTop: 'ε', push: 'ε' },
        { from: 'q1', to: 'q1', input: 'b', stackTop: 'ε', push: 'ε' }
      ],
      testCases: ['a', 'ba', 'aba', 'abba', 'b', 'bb', 'ab']
    },

    noBothAA: {
      states: [
        { id: 'q1', label: 'qₒ', isStart: true, isAccept: true },
        { id: 'q2', label: 'qₐ', isStart: false, isAccept: true },
        { id: 'q3', label: 'qₓ', isStart: false, isAccept: false }
      ],
      transitions: [
        { from: 'q1', to: 'q2', input: 'a', stackTop: 'ε', push: 'ε' },
        { from: 'q1', to: 'q1', input: 'b', stackTop: 'ε', push: 'ε' },
        { from: 'q2', to: 'q3', input: 'a', stackTop: 'ε', push: 'ε' },
        { from: 'q2', to: 'q1', input: 'b', stackTop: 'ε', push: 'ε' },
        { from: 'q3', to: 'q3', input: 'a', stackTop: 'ε', push: 'ε' },
        { from: 'q3', to: 'q3', input: 'b', stackTop: 'ε', push: 'ε' }
      ],
      testCases: ['a', 'b', 'ab', 'ba', 'aba', 'bab', 'aa', 'baa', 'aab']
    }
  };

  function exportToBuilder(engine) {
    const enginePda = engine.pda;
    // Import structural data from current PDA
    custom._states = Object.values(enginePda.states).map(s => ({
      id: s.id,
      label: s.label,
      isStart: s.id === enginePda.startState,
      isAccept: !!s.isAccept
    }));
    custom._transitions = enginePda.transitions.map(t => ({
      from: t.from,
      to: t.to,
      input: t.input,
      stackTop: t.stackTop,
      push: t.push
    }));
    // Test cases from active example
    const curKey = engine.currentEx;
    if (curKey && EXAMPLES[curKey]) {
      const ex = EXAMPLES[curKey];
      custom.testCases = [...(curKey === 'palindrome'
        ? ex.variants[engine.palindromeVariant || 'even'].testCases
        : ex.testCases || [])];
    }
    // Switch tabs and refresh UI
    switchTab('builder');
    renderStateList();
    updateBuilderCta();
  }

  document.getElementById('btn-edit-in-builder')?.addEventListener('click', () => {
    exportToBuilder(simEngine);
  });

  document.getElementById('rl-btn-edit-in-builder')?.addEventListener('click', () => {
    exportToBuilder(rlEngine);
  });

  document.querySelectorAll('.preset-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.preset;
      if (key === 'clear') {
        custom._states = []; custom._transitions = []; custom.testCases = [];
      } else if (BUILDER_PRESETS[key]) {
        custom._states = BUILDER_PRESETS[key].states.map(s => ({ ...s }));
        custom._transitions = BUILDER_PRESETS[key].transitions.map(t => ({ ...t }));
        custom.testCases = [...(BUILDER_PRESETS[key].testCases || [])];
      }
      renderStateList();
      updateBuilderCta();
    });
  });

  // ════════════════════════════════════════════════════════════════════════════
  // BUILDER SAVE / LOAD  (localStorage slots + JSON file export/import)
  // ════════════════════════════════════════════════════════════════════════════

  const SL_KEY = 'pdasim_saved_slots';  // localStorage key
  const SL_SLOTS = 3;                   // number of named slots

  // ── Helpers ───────────────────────────────────────────────────────────────
  function slGetAll() {
    try { return JSON.parse(localStorage.getItem(SL_KEY) || '[]'); }
    catch { return []; }
  }
  function slSetAll(slots) {
    localStorage.setItem(SL_KEY, JSON.stringify(slots));
  }

  function slSnapshot(existingName) {
    // Capture the current builder state as a plain JSON-safe object
    const defaultName = existingName || (custom._states.length
      ? (custom._states.find(s => s.isStart)?.label || custom._states[0].label) + ' PDA'
      : 'Unnamed PDA');
    return {
      name: defaultName,
      savedAt: Date.now(),
      states: custom._states.map(s => ({ ...s })),
      transitions: custom._transitions.map(t => ({ ...t })),
      testCases: [...custom.testCases]
    };
  }

  function slRestore(snap) {
    custom._states = (snap.states || []).map(s => ({ ...s }));
    custom._transitions = (snap.transitions || []).map(t => ({ ...t }));
    custom.testCases = [...(snap.testCases || [])];
    renderStateList();
    updateBuilderCta();
  }

  function slToast(msg, ok = true) {
    const el = document.getElementById('sl-toast');
    if (!el) return;
    el.textContent = msg;
    el.style.cssText = [
      'display:block',
      'padding:7px 14px',
      'border-radius:6px',
      'font-size:11px',
      'margin-top:8px',
      'font-weight:600',
      `background:${ok ? 'rgba(0,229,80,0.15)' : 'rgba(255,56,96,0.15)'}`,
      `color:${ok ? 'var(--green)' : 'var(--red)'}`,
      `border:1px solid ${ok ? 'rgba(0,229,80,0.4)' : 'rgba(255,56,96,0.4)'}`
    ].join(';');
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.display = 'none'; }, 2500);
  }

  // ── Rename a saved slot ──────────────────────────────────────────────────
  function slStartRename(slot) {
    const saved = slGetAll();
    const snap = saved[slot];
    if (!snap) return;
    const nameEl = document.getElementById(`sl-slot-name-${slot}`);
    if (!nameEl || nameEl.querySelector('input')) return; // already editing

    const currentName = snap.name || 'Saved PDA';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = currentName;
    inp.style.cssText = [
      'width:100%', 'background:rgba(255,255,255,0.08)', 'border:1px solid var(--cyan)',
      'border-radius:4px', 'color:var(--text)', 'font-size:12px', 'font-weight:600',
      'padding:2px 6px', 'outline:none', 'box-sizing:border-box'
    ].join(';');

    const commit = () => {
      const newName = inp.value.trim() || currentName;
      const s = slGetAll();
      if (s[slot]) { s[slot].name = newName; slSetAll(s); }
      slRenderSlots();
      slToast(`Renamed to "${newName}".`);
    };
    inp.addEventListener('blur', commit);
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
      if (e.key === 'Escape') { inp.value = currentName; inp.blur(); }
    });

    nameEl.textContent = '';
    nameEl.appendChild(inp);
    inp.focus();
    inp.select();
  }

  // ── Render slot cards ────────────────────────────────────────────────────
  function slRenderSlots() {
    const saved = slGetAll();
    const defaultNames = ['save_slot_1', 'save_slot_2', 'save_slot_3'];
    for (let i = 0; i < SL_SLOTS; i++) {
      const snap = saved[i] || null;
      const nameEl = document.getElementById(`sl-slot-name-${i}`);
      const metaEl = document.getElementById(`sl-slot-meta-${i}`);
      const statusEl = document.getElementById(`sl-slot-status-${i}`);
      const btnLoad = document.querySelector(`.sl-btn-load[data-slot="${i}"]`);
      const btnDel = document.querySelector(`.sl-btn-del[data-slot="${i}"]`);
      const slotEl = document.querySelector(`.sl-slot[data-slot="${i}"]`);

      if (snap) {
        if (nameEl) {
          nameEl.textContent = snap.name || defaultNames[i];
          nameEl.title = 'Click to rename';
          nameEl.style.cursor = 'text';
          // Re-attach rename listener (remove old one first via clone)
          const fresh = nameEl.cloneNode(true);
          nameEl.parentNode.replaceChild(fresh, nameEl);
          fresh.addEventListener('click', () => slStartRename(i));
        }
        if (metaEl) {
          const d = new Date(snap.savedAt);
          const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
          const timeStr = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
          metaEl.textContent = `${snap.states?.length || 0} states · ${snap.transitions?.length || 0} transitions · ${dateStr} ${timeStr}`;
        }
        if (statusEl) { statusEl.textContent = 'saved'; statusEl.setAttribute('data-state', 'saved'); }
        if (btnLoad) btnLoad.disabled = false;
        if (btnDel) btnDel.disabled = false;
        if (slotEl) slotEl.classList.add('sl-slot-filled');
      } else {
        if (nameEl) {
          nameEl.textContent = defaultNames[i];
          nameEl.title = '';
          nameEl.style.cursor = '';
        }
        if (metaEl) metaEl.textContent = '';
        if (statusEl) { statusEl.textContent = 'empty'; statusEl.setAttribute('data-state', 'empty'); }
        if (btnLoad) btnLoad.disabled = true;
        if (btnDel) btnDel.disabled = true;
        if (slotEl) slotEl.classList.remove('sl-slot-filled');
      }
    }
  }

  // ── Slot save button ────────────────────────────────────────────────────
  const defaultSlotNames = ['save_slot_1', 'save_slot_2', 'save_slot_3'];
  document.querySelectorAll('.sl-btn-save').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!custom._states.length) { slToast('Nothing to save — add states first.', false); return; }
      const slot = parseInt(btn.dataset.slot, 10);
      const saved = slGetAll();
      while (saved.length < SL_SLOTS) saved.push(null);

      // If slot already has data, ask for overwrite confirmation inline
      if (saved[slot]) {
        const slotEl = document.querySelector(`.sl-slot[data-slot="${slot}"]`);
        const existing = slotEl?.querySelector('.sl-overwrite-confirm');
        if (existing) { existing.remove(); return; }

        const confirm = document.createElement('div');
        confirm.className = 'sl-overwrite-confirm';
        confirm.innerHTML = `<span>Overwrite <strong>${saved[slot].name}</strong>?</span>
          <button class="sl-ow-yes">Yes</button>
          <button class="sl-ow-no">No</button>`;
        slotEl?.querySelector('.sl-slot-btns')?.after(confirm);

        confirm.querySelector('.sl-ow-yes').addEventListener('click', () => {
          confirm.remove();
          saved[slot] = slSnapshot(saved[slot].name); // preserve existing name
          slSetAll(saved);
          slRenderSlots();
          slToast(`Saved to "${saved[slot].name}".`);
        });
        confirm.querySelector('.sl-ow-no').addEventListener('click', () => confirm.remove());
        return;
      }

      saved[slot] = slSnapshot(defaultSlotNames[slot]);
      slSetAll(saved);
      slRenderSlots();
      slToast(`Saved to slot ${slot + 1}.`);
    });
  });

  // ── Slot load button ─────────────────────────────────────────────────────
  document.querySelectorAll('.sl-btn-load').forEach(btn => {
    btn.addEventListener('click', () => {
      const slot = parseInt(btn.dataset.slot, 10);
      const saved = slGetAll();
      const snap = saved[slot];
      if (!snap) return;
      slRestore(snap);
      slToast(`Loaded "${snap.name}" from Slot ${slot + 1}.`);
    });
  });

  // ── Slot delete button ───────────────────────────────────────────────────
  document.querySelectorAll('.sl-btn-del').forEach(btn => {
    btn.addEventListener('click', () => {
      const slot = parseInt(btn.dataset.slot, 10);
      const saved = slGetAll();
      while (saved.length < SL_SLOTS) saved.push(null);
      const name = saved[slot]?.name || 'slot';
      saved[slot] = null;
      slSetAll(saved);
      slRenderSlots();
      slToast(`Deleted "${name}".`);
    });
  });

  // ── File export ──────────────────────────────────────────────────────────
  document.getElementById('sl-btn-export')?.addEventListener('click', () => {
    if (!custom._states.length) { slToast('Nothing to export — add states first.', false); return; }
    const snap = slSnapshot();
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safe = snap.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    a.href = url;
    a.download = `${safe}.json`;
    a.click();
    URL.revokeObjectURL(url);
    slToast('PDA exported as JSON file.');
  });

  // ── File import ──────────────────────────────────────────────────────────
  document.getElementById('sl-file-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const snap = JSON.parse(ev.target.result);
        if (!Array.isArray(snap.states) || !Array.isArray(snap.transitions)) {
          slToast('Invalid file — missing states or transitions.', false);
          return;
        }
        slRestore(snap);
        slToast(`Imported "${snap.name || file.name}".`);
      } catch {
        slToast('Could not parse JSON file.', false);
      }
      e.target.value = ''; // reset so same file can be re-imported
    };
    reader.readAsText(file);
  });

  // Initial render of slot cards on page load
  slRenderSlots();

  // ════════════════════════════════════════════════════════════════════════════
  // REGULAR LANGUAGES TAB
  // PDAs that only use the stack bottom marker — equivalent to finite automata
  // ════════════════════════════════════════════════════════════════════════════
  const REGULAR_EXAMPLES = {
    endsa: {
      name: "Ends in 'a'",
      notation: "L = { w ∈ {a,b}* | w ends with 'a' }",
      desc: "Accepts any string over {a,b} whose last symbol is 'a'. No stack needed — just two states tracking the last character seen.",
      pdaNote: "✓ Regular — DFA with 2 states. Stack stays idle (only $ ever present). PDA degrades to a finite automaton.",
      color: '#39d353',
      testCases: ['a', 'ba', 'aba', 'abba', 'aaa', 'b', 'bb', 'ab', 'ba', 'bba'],
      build(pda) {
        // q1 = last was b (or start), q2 = last was a (Accept)
        pda.addState('q1', 'q₁', 0, 0, true, false);
        pda.addState('q2', 'qₐ', 0, 0, false, true);
        pda.addTransition('q1', 'q2', 'a', 'ε', 'ε');
        pda.addTransition('q2', 'q2', 'a', 'ε', 'ε');
        pda.addTransition('q2', 'q1', 'b', 'ε', 'ε');
        pda.addTransition('q1', 'q1', 'b', 'ε', 'ε');
      }
    },
    evenlen: {
      name: "Even Length Strings",
      notation: "L = { w ∈ {a,b}* | |w| is even }",
      desc: "Accepts strings of even length. A 2-state FA toggles on each input symbol.",
      pdaNote: "✓ Regular — parity tracking needs no stack. Classic 2-state DFA.",
      color: '#39d353',
      testCases: ['', 'aa', 'ab', 'ba', 'bb', 'aabb', 'abab', 'a', 'b', 'aba', 'aaa'],
      build(pda) {
        pda.addState('q_even', 'qₑ', 0, 0, true, true);
        pda.addState('q_odd', 'qₒ', 0, 0, false, false);
        pda.addTransition('q_even', 'q_odd', 'a', 'ε', 'ε');
        pda.addTransition('q_even', 'q_odd', 'b', 'ε', 'ε');
        pda.addTransition('q_odd', 'q_even', 'a', 'ε', 'ε');
        pda.addTransition('q_odd', 'q_even', 'b', 'ε', 'ε');
      }
    },
    contains: {
      name: "Contains Substring 'ab'",
      notation: "L = { w ∈ {a,b}* | w contains 'ab' }",
      desc: "Accepts strings containing the substring 'ab'. 3-state DFA: not seen a yet → seen a → seen ab.",
      pdaNote: "✓ Regular — substring detection is a classic DFA problem. No counting needed.",
      color: '#39d353',
      testCases: ['ab', 'aab', 'abb', 'abc', 'xaby', 'b', 'ba', 'a', 'aabb', 'bbba', 'abba'],
      build(pda) {
        pda.addState('q1', 'q₁', 0, 0, true, false);
        pda.addState('q2', 'q₂', 0, 0, false, false);
        pda.addState('q3', 'qₐ', 0, 0, false, true);
        // q1: haven't seen a yet (or last was b)
        pda.addTransition('q1', 'q2', 'a', 'ε', 'ε');  // saw a
        pda.addTransition('q1', 'q1', 'b', 'ε', 'ε');  // irrelevant
        // q2: last saw a
        pda.addTransition('q2', 'q3', 'b', 'ε', 'ε');  // saw ab!
        pda.addTransition('q2', 'q2', 'a', 'ε', 'ε');  // still in a-run
        // q3: found ab, stay accepting forever
        pda.addTransition('q3', 'q3', 'a', 'ε', 'ε');
        pda.addTransition('q3', 'q3', 'b', 'ε', 'ε');
      }
    },
    nocons: {
      name: "No Consecutive a's",
      notation: "L = { w ∈ {a,b}* | w has no 'aa' }",
      desc: "Rejects any string containing 'aa'. A 3-state DFA: normal → saw a → dead (trap).",
      pdaNote: "✓ Regular — avoidance of a fixed pattern is solvable by DFA. Only 3 states needed.",
      color: '#39d353',
      testCases: ['', 'a', 'b', 'ab', 'ba', 'aba', 'bab', 'aa', 'baa', 'abb', 'abab', 'aab'],
      build(pda) {
        pda.addState('q1', 'qₒ', 0, 0, true, true);  // ok state (Accepts)
        pda.addState('q2', 'qₐ', 0, 0, false, true);  // saw-a (Accepts)
        pda.addState('qdead', 'qₓ', 0, 0, false, false);  // dead
        pda.addTransition('q1', 'q2', 'a', 'ε', 'ε');
        pda.addTransition('q1', 'q1', 'b', 'ε', 'ε');
        pda.addTransition('q2', 'qdead', 'a', 'ε', 'ε'); // aa → dead
        pda.addTransition('q2', 'q1', 'b', 'ε', 'ε');
        pda.addTransition('qdead', 'qdead', 'a', 'ε', 'ε');
        pda.addTransition('qdead', 'qdead', 'b', 'ε', 'ε');
      }
    },
    divtwo: {
      name: "Binary Numbers Divisible by 2",
      notation: "L = { w ∈ {0,1}* | w in binary is divisible by 2 }",
      desc: "Accepts binary strings (read left to right) whose value is divisible by 2 — i.e., ends in '0'. Equivalent to 'ends in 0'.",
      pdaNote: "✓ Regular — divisibility by 2 only depends on the last bit. 2-state DFA suffices.",
      color: '#39d353',
      testCases: ['0', '10', '100', '110', '1000', '1', '11', '101', '111', '1010', '1100'],
      build(pda) {
        pda.addState('q1', 'q₁', 0, 0, true, false);
        pda.addState('q2', 'qₐ', 0, 0, false, true);
        pda.addTransition('q1', 'q1', '1', 'ε', 'ε');
        pda.addTransition('q1', 'q2', '0', 'ε', 'ε');
        pda.addTransition('q2', 'q2', '0', 'ε', 'ε');
        pda.addTransition('q2', 'q1', '1', 'ε', 'ε');
      }
    }
  };

  // Create a sim engine for the Regular Languages tab
  const rlEngine = createSimEngine({
    canvasId: 'rl-main-canvas',
    zoomDisplayId: 'rl-zoom-pct',
    inputStrId: 'rl-input-str',
    btnLoadId: 'rl-btn-load',
    btnStepId: 'rl-btn-step',
    btnBackId: 'rl-btn-back',
    btnResetId: 'rl-btn-reset',
    btnAutoId: 'rl-btn-auto',
    speedSliderId: 'rl-speed-slider',
    speedLabelId: 'rl-speed-label',
    statusBoxId: 'rl-status-box',
    statusTxtId: 'rl-status-text',
    tapeElId: 'rl-tape',
    logElId: 'rl-log',
    stepNumId: 'rl-step-num',
    transBodyId: 'rl-trans-body',
    testGridId: 'rl-test-grid',
    floatStackInnerId: 'rl-float-stack-inner',
    floatStackEmptyId: 'rl-float-stack-empty',
    floatStackBadgeId: 'rl-float-stack-badge',
    acceptModeId: null,
    execModeId: null,
    typeBadgeId: null,
    zoomInId: 'rl-btn-zoom-in',
    zoomOutId: 'rl-btn-zoom-out',
    zoomResetId: 'rl-btn-zoom-reset',
    exNameId: 'rl-name',
    exNotationId: 'rl-notation',
    exDescId: 'rl-desc',
    exTypeNoteId: null,
    _currentEx: 'endsa',
    _palindromeVariant: 'even',
  });
  window._rlEngine = rlEngine;
  window._rlExamples = REGULAR_EXAMPLES;
  // Patch loadEx to use REGULAR_EXAMPLES instead of EXAMPLES
  const _origRlLoadEx = rlEngine.loadEx.bind(rlEngine);
  rlEngine.loadRegular = function (key) {
    const ex = REGULAR_EXAMPLES[key];
    if (!ex) return;
    // Update cfg to track current ex (so resetSim etc. work)
    rlEngine.cfg._currentEx = key;
    rlEngine.pda.clear();
    rlEngine.pda.acceptanceMode = 'finalState';
    rlEngine.pda.executionMode = 'auto';
    ex.build(rlEngine.pda);
    rlEngine.renderer.setAccent(ex.color);

    // Transition table
    const transBody = document.getElementById('rl-trans-body');
    if (transBody) {
      transBody.innerHTML = '';
      rlEngine.pda.transitions.forEach(t => {
        const tr = document.createElement('tr');
        tr.dataset.id = t.id;
        const fl = rlEngine.pda.states[t.from]?.label || t.from;
        const tl = rlEngine.pda.states[t.to]?.label || t.to;
        tr.innerHTML = `<td>${fl}</td><td>${t.input}</td><td>${t.stackTop}</td><td>${tl}</td><td>${t.push}</td>`;
        transBody.appendChild(tr);
      });
    }
    // Info
    const nameEl = document.getElementById('rl-name');
    const notEl = document.getElementById('rl-notation');
    const descEl = document.getElementById('rl-desc');
    const noteEl = document.getElementById('rl-pda-note');
    if (nameEl) { nameEl.textContent = ex.name; nameEl.style.color = ex.color; }
    if (notEl) { notEl.textContent = ex.notation; notEl.style.color = ex.color; }
    if (descEl) descEl.textContent = ex.desc;
    if (noteEl) noteEl.textContent = ex.pdaNote;

    // Test cases
    const grid = document.getElementById('rl-test-grid');
    if (grid) {
      grid.innerHTML = '';
      ex.testCases.forEach(tc => {
        const pill = document.createElement('div');
        pill.className = 'test-pill';
        pill.textContent = tc || 'ε';
        pill.addEventListener('click', () => {
          const inp = document.getElementById('rl-input-str');
          if (inp) { inp.value = tc; inp.classList.remove('input-str-invalid'); }
          const errBadge = inp?.parentNode?.querySelector('.input-str-error-badge');
          if (errBadge) errBadge.style.display = 'none';
          rlEngine.doLoad();
        });
        grid.appendChild(pill);
      });
    }

    rlEngine.resetSim();
    rlEngine.renderer.resize();
    rlEngine.renderer.clearHighlight();
    if (rlEngine.pda.startState) rlEngine.renderer.highlight(rlEngine.pda.startState, null);
  };

  // Wire RL buttons
  document.querySelectorAll('.rl-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.rl-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      rlEngine.loadRegular(btn.dataset.rl);
    });
  });

  // Expose globally for gallery "Load in Regular Sim" buttons
  window._rlLoadRegular = (key) => rlEngine.loadRegular(key);

  // Patch nav tab click to resize rl canvas
  const origSwitchTab = switchTab;
  // Already using the same switchTab; add resize on regular tab
  document.querySelectorAll('.nav-tab').forEach(tab => {
    if (tab.dataset.tab === 'regular') {
      tab.addEventListener('click', () => {
        setTimeout(() => { rlEngine.renderer.resize(); }, 50);
      });
    }
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 3-SYMBOL GENERATOR
  // ════════════════════════════════════════════════════════════════════════════
  (function wire3SymbolGenerator() {
    const sym1Sel = document.getElementById('gen3-sym1');
    const sym2Sel = document.getElementById('gen3-sym2');
    const sym3Sel = document.getElementById('gen3-sym3');
    const pInp = document.getElementById('gen3-p');
    const qnInp = document.getElementById('gen3-q-n');
    const qmInp = document.getElementById('gen3-q-m');
    const rInp = document.getElementById('gen3-r');
    const preview = document.getElementById('gen3-preview');
    const btnApply = document.getElementById('btn-gen3-apply');
    if (!btnApply) return;

    // Impossible banner element — insert after generator-bar in DOM
    const banner = document.createElement('div');
    banner.className = 'gen3-impossible-banner';
    banner.id = 'gen3-impossible-banner';
    const genBar = document.getElementById('generator-bar');
    if (genBar) genBar.parentNode.insertBefore(banner, genBar.nextSibling);

    function sup(n) { return n === 1 ? 'ⁿ' : `^(${n}n)`; }
    function updatePreview3() {
      if (!sym1Sel || !sym2Sel || !sym3Sel) return;
      const s1 = sym1Sel.value, s2 = sym2Sel.value, s3 = sym3Sel.value;
      const p = parseInt(pInp?.value) || 1;
      const qn = parseInt(qnInp?.value) || 1, qm = parseInt(qmInp?.value) || 0;
      const r = parseInt(rInp?.value) || 1;
      let mid;
      if (qm === 0) mid = `${s2}${sup(qn)}`;
      else if (qn === 0) mid = `${s2}^(${qm}m)`;
      else mid = `${s2}^(${qn}n+${qm}m)`;
      if (preview) preview.textContent = `L = { ${s1}${sup(p)} ${mid} ${s3}${sup(r)} | n,m≥1 }`;
    }
    [sym1Sel, sym2Sel, sym3Sel, pInp, qnInp, qmInp, rInp].forEach(el => {
      if (el) { el.addEventListener('change', updatePreview3); el.addEventListener('input', updatePreview3); }
    });
    updatePreview3();

    function hideBanner() { banner.classList.remove('visible'); banner.innerHTML = ''; }

    function showImpossibleBanner(reason, details) {
      banner.classList.add('visible');
      banner.innerHTML = `<div class="why-title">⚠ Not a CFL — PDA cannot simulate this language</div>
<strong>Why:</strong> ${reason}
<div style="margin-top:6px;color:var(--text-dim);">${details}</div>`;
    }

    btnApply.addEventListener('click', () => {
      hideBanner();
      const s1 = sym1Sel.value, s2 = sym2Sel.value, s3 = sym3Sel.value;
      const p = Math.max(1, parseInt(pInp?.value) || 1);
      const qn = Math.max(0, parseInt(qnInp?.value) || 1);
      const qm = Math.max(0, parseInt(qmInp?.value) || 0);
      const r = Math.max(1, parseInt(rInp?.value) || 1);

      // Validation
      const syms = [s1, s2, s3];
      if (new Set(syms).size < 3) {
        showImpossibleBanner(
          'All three symbols must be distinct.',
          'Choose different symbols for each position (e.g. a, b, c).'
        ); return;
      }

      // Detect impossible cases:
      const isAnBnCn = (qm === 0 && qn === p && p === r);
      const hasBothNM = (qn > 0 && qm > 0);

      if (isAnBnCn) {
        showImpossibleBanner(
          `L = { ${s1}ⁿ${s2}ⁿ${s3}ⁿ | n≥1 } is the canonical non-context-free language.`,
          `The Pumping Lemma for CFLs proves this impossible: to accept, a PDA would need to <em>simultaneously</em> count 
          both ${s1}-symbols and ${s3}-symbols against the middle — but a stack can only track one count at a time.`
        ); return;
      }

      if (hasBothNM) {
        showImpossibleBanner(
          `L uses two <em>independent</em> counters (n and m) for the middle symbol — no PDA can track both simultaneously.`,
          `A PDA's stack is linear (LIFO) and can only maintain one counter at a time. When the middle symbol count is 
          ${qn}n + ${qm}m, you need to verify both the n-relationship (with ${s1}) and the m-relationship independently.`
        ); return;
      }

      if (qm > 0 && qn === 0) {
        showImpossibleBanner(
          `L uses variable m for ${s2} independently of n — these are two separate unbounded variables.`,
          `With L = { ${s1}^(${p}n) ${s2}^(${qm}m) ${s3}^(${r}n) }, the count of ${s2}s is unrelated to ${s1}/${s3}.`
        ); return;
      }

      hideBanner();

      // Official example registration
      window.EXAMPLES.generated3 = {
        _p: p, _qn: qn, _r: r, _s1: s1, _s2: s2, _s3: s3,
        name: `3-Symbol Generated`,
        notation: `L = { ${s1}^(${p}n) ${s2}^(${qn}n) ${s3}^(${r}n) | n≥1 }`,
        description: `Push ${qn} A-markers and ${r} D-markers per '${s1}'. Pop ${p}-per-'${s2}' chain (A), then ${r}-per-'${s3}' chain (D).`,
        pdaType: 'DPDA',
        pdaTypeNote: 'Fully deterministic — push/pop counts fixed at generation time.',
        color: '#e040fb',
        testCases: (function () {
          const t = [];
          for (let n = 1; n <= 3; n++) t.push(s1.repeat(p * n) + s2.repeat(qn * n) + s3.repeat(r * n));
          t.push(s1.repeat(p) + s2.repeat(qn) + s3.repeat(r + 1));
          return [...new Set(t)];
        })(),
        build(pda) {
          const A = 'A', D = 'D';
          pda.addState('q0', 'q₀', 0, 0, true, false);
          pda.addState('q1', 'q₁', 0, 0, false, false);
          pda.addTransition('q0', 'q1', '', '$', '$');
          // Phase 1: push qn A's + r D's per s1 (D's go first = lower on stack)
          // push string: A^qn D^r reversed = D^r A^qn (push leftmost = top)
          const phase1Push = A.repeat(qn) + D.repeat(r);
          pda.addTransition('q1', 'q1', s1, 'ε', phase1Push);

          // Phase 2: pop A's (p per s2 using p-step chain)
          if (p === 1) {
            pda.addState('q2', 'q₂', 0, 0, false, false);
            pda.addTransition('q1', 'q2', s2, A, 'ε');
            pda.addTransition('q2', 'q2', s2, A, 'ε');
            // After all A's popped, move to phase 3
            // q2 now has only D's on stack
            if (r === 1) {
              pda.addState('q3', 'q₃', 0, 0, false, false);
              pda.addState('q4', 'q₄', 0, 0, false, true);
              pda.addTransition('q2', 'q3', s3, D, 'ε');
              pda.addTransition('q3', 'q3', s3, D, 'ε');
              pda.addTransition('q3', 'q4', '', '$', '$');
            } else {
              // r-step chain for s3
              const rChain = [];
              for (let i = 0; i < r - 1; i++) { const id = `dr${i}`; pda.addState(id, `d${i}`, 0, 0, false, false); rChain.push(id); }
              pda.addState('qacc3', 'qₐ', 0, 0, false, true);
              pda.addTransition('q2', rChain[0], s3, D, 'ε');
              for (let i = 0; i < rChain.length - 1; i++) pda.addTransition(rChain[i], rChain[i + 1], '', D, 'ε');
              pda.addTransition(rChain[rChain.length - 1], 'q2', '', D, 'ε');
              pda.addTransition('q2', 'qacc3', '', '$', '$');
            }
          } else {
            // p-step chain for s2
            const pChain = [];
            for (let i = 0; i < p - 1; i++) { const id = `dp${i}`; pda.addState(id, `p${i}`, 0, 0, false, false); pChain.push(id); }
            pda.addState('q2', 'q₂', 0, 0, false, false); // restart state after each s2 group
            pda.addTransition('q1', pChain[0], s2, A, 'ε');
            for (let i = 0; i < pChain.length - 1; i++) pda.addTransition(pChain[i], pChain[i + 1], '', A, 'ε');
            pda.addTransition(pChain[pChain.length - 1], 'q1', '', A, 'ε');
            // When all A's gone, q1 sees D on top → go to phase 3
            if (r === 1) {
              pda.addState('q3', 'q₃', 0, 0, false, false);
              pda.addState('qacc3', 'qₐ', 0, 0, false, true);
              pda.addTransition('q1', 'q3', s3, D, 'ε');
              pda.addTransition('q3', 'q3', s3, D, 'ε');
              pda.addTransition('q3', 'qacc3', '', '$', '$');
            } else {
              const rChain = [];
              for (let i = 0; i < r - 1; i++) { const id = `dr${i}`; pda.addState(id, `r${i}`, 0, 0, false, false); rChain.push(id); }
              pda.addState('q3start', 'q₃', 0, 0, false, false);
              pda.addState('qacc3', 'qₐ', 0, 0, false, true);
              pda.addTransition('q1', 'rChain0' in window ? rChain[0] : rChain[0] || 'q3start', s3, D, 'ε');
              // simplified: use q3start as loop
              if (rChain.length) {
                pda.addTransition('q1', rChain[0], s3, D, 'ε');
                for (let i = 0; i < rChain.length - 1; i++) pda.addTransition(rChain[i], rChain[i + 1], '', D, 'ε');
                pda.addTransition(rChain[rChain.length - 1], 'q1', '', D, 'ε');
              }
              pda.addTransition('q1', 'qacc3', '', '$', '$');
            }
          }
        }
      };

      // Generate test cases
      const tcList = [];
      for (let n = 1; n <= 4; n++) tcList.push(s1.repeat(p * n) + s2.repeat(qn * n) + s3.repeat(r * n));
      tcList.push(s1.repeat(p) + s2.repeat(qn + 1) + s3.repeat(r)); // reject
      tcList.push(s1.repeat(p) + s2.repeat(qn) + s3.repeat(r + 1)); // reject
      ex3.testCases = tcList;

      // Load into main sim via a temporary EXAMPLES slot
      window.EXAMPLES._gen3 = ex3;
      simEngine.pda.clear();
      simEngine.pda.acceptanceMode = 'finalState';
      simEngine.pda.executionMode = 'auto';
      ex3.build(simEngine.pda);
      simEngine.renderer.setAccent(ex3.color);

      // Manually populate UI fields since loadEx expects EXAMPLES key
      const transBody = document.getElementById('trans-body');
      if (transBody) {
        transBody.innerHTML = '';
        simEngine.pda.transitions.forEach(t => {
          const tr = document.createElement('tr'); tr.dataset.id = t.id;
          const fl = simEngine.pda.states[t.from]?.label || t.from;
          const tl = simEngine.pda.states[t.to]?.label || t.to;
          tr.innerHTML = `<td>${fl}</td><td>${t.input}</td><td>${t.stackTop}</td><td>${tl}</td><td>${t.push}</td>`;
          transBody.appendChild(tr);
        });
      }
      ['ex-name', 'ex-notation', 'ex-desc'].forEach((id, i) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (i === 0) { el.textContent = ex3.name; el.style.color = ex3.color; }
        else if (i === 1) { el.textContent = ex3.notation; el.style.color = ex3.color; }
        else el.textContent = ex3.description;
      });
      const typeNoteEl = document.getElementById('ex-type-note');
      if (typeNoteEl) { typeNoteEl.textContent = ex3.pdaTypeNote; typeNoteEl.className = 'ex-type-note dpda'; typeNoteEl.style.display = ''; }

      const grid = document.getElementById('test-grid');
      if (grid) {
        grid.innerHTML = '';
        ex3.testCases.forEach(tc => {
          const pill = document.createElement('div');
          pill.className = 'test-pill'; pill.textContent = tc || 'ε';
          pill.addEventListener('click', () => {
            const inp = document.getElementById('input-str');
            if (inp) { inp.value = tc; inp.classList.remove('input-str-invalid'); }
            const errBadge = inp?.parentNode?.querySelector('.input-str-error-badge');
            if (errBadge) errBadge.style.display = 'none';
            simEngine.doLoad();
          });
          grid.appendChild(pill);
        });
      }
      simEngine.resetSim();
      simEngine.renderer.resize();
      simEngine.renderer.clearHighlight();
      if (simEngine.pda.startState) simEngine.renderer.highlight(simEngine.pda.startState, null);

      document.querySelectorAll('.ex-btn').forEach(b => b.classList.remove('active'));
      const inp = document.getElementById('input-str');
      if (inp && ex3.testCases.length) inp.value = ex3.testCases[0];
      setTimeout(() => simEngine.doLoad(), 80);
    });
  })();

  // ── 3-Symbol generator pattern tabs (ordered vs wrap) ──────────────────────
  document.querySelectorAll('.gen3-pat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.gen3-pat-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const pat = btn.dataset.pat;
      document.querySelectorAll('.gen3-sub').forEach(s => s.classList.remove('active'));
      document.getElementById(`gen3-sub-${pat}`)?.classList.add('active');
      const banner = document.getElementById('gen3-impossible-banner');
      if (banner) banner.classList.remove('visible');
    });
  });

  // ── Wrap-pattern generator: L = { s1^(p·n)  s2^(q·m)  s1^(p·n) | n,m≥1 } ─
  (function wireWrapGenerator() {
    const sym1Sel = document.getElementById('gen3w-sym1');
    const sym2Sel = document.getElementById('gen3w-sym2');
    const sym1bSel = document.getElementById('gen3w-sym1b');
    const pInp = document.getElementById('gen3w-p');
    const qInp = document.getElementById('gen3w-q');
    const preview = document.getElementById('gen3w-preview');
    const btnApply = document.getElementById('btn-gen3w-apply');
    if (!btnApply) return;

    // Keep sym1b mirror in sync with sym1
    function syncMirror() {
      if (sym1bSel && sym1Sel) {
        sym1bSel.innerHTML = `<option value="${sym1Sel.value}">${sym1Sel.value}</option>`;
      }
    }

    function updatePreviewW() {
      if (!sym1Sel || !sym2Sel) return;
      const s1 = sym1Sel.value, s2 = sym2Sel.value;
      const p = parseInt(pInp?.value) || 1;
      const q = parseInt(qInp?.value) || 1;
      const s1sup = p === 1 ? 'ⁿ' : `^(${p}n)`;
      const s2sup = q === 1 ? 'ᵐ' : `^(${q}m)`;
      if (preview) preview.textContent = `L = { ${s1}${s1sup} ${s2}${s2sup} ${s1}${s1sup} | n,m≥1 }`;
      syncMirror();
    }

    [sym1Sel, sym2Sel, pInp, qInp].forEach(el => {
      if (el) { el.addEventListener('change', updatePreviewW); el.addEventListener('input', updatePreviewW); }
    });
    updatePreviewW();

    btnApply.addEventListener('click', () => {
      const banner = document.getElementById('gen3-impossible-banner');
      if (banner) banner.classList.remove('visible');

      const s1 = sym1Sel.value;
      const s2 = sym2Sel.value;
      const p = Math.max(1, Math.min(9, parseInt(pInp?.value) || 1));
      const q = Math.max(1, Math.min(9, parseInt(qInp?.value) || 1));

      if (s1 === s2) {
        if (banner) {
          banner.classList.add('visible');
          banner.innerHTML = `<div class="why-title">⚠ Symbols must differ</div>The outer and middle symbols must be distinct.`;
        }
        return;
      }

      // Official example registration for gen3_wrap
      window.EXAMPLES.gen3_wrap = {
        _p: p, _q: q, _s1: s1, _s2: s2,
        name: `Wrap: ${s1}ⁿ ${s2}ᵐ ${s1}ⁿ`,
        notation: `L = { ${s1}^(${p}n) ${s2}^(${q}m) ${s1}^(${p}n) | n,m≥1 }`,
        description: `Push ${p} markers per '${s1}' in first half; consume '${s2}'s freely in middle; pop ${p} per '${s1}' in second half. Strictly deterministic when symbols differ.`,
        pdaType: 'DPDA',
        pdaTypeNote: 'Deterministic — the transition from outer symbol to middle symbol and back is uniquely determined by the input characters.',
        color: '#e040fb',
        testCases: (function () {
          const t = [];
          for (let n = 1; n <= 2; n++) {
            for (let m = 1; m <= 2; m++) t.push(s1.repeat(p * n) + s2.repeat(q * m) + s1.repeat(p * n));
          }
          t.push(s1.repeat(p) + s2.repeat(q) + s1.repeat(p + 1));
          return [...new Set(t)];
        })(),
        build(pda) {
          const A = 'A';
          pda.addState('q0', 'q₀', 0, 0, true, false);
          pda.addState('q1', 'q₁', 0, 0, false, false);
          pda.addState('q2', 'q₂', 0, 0, false, false);
          pda.addState('q3', 'q₃', 0, 0, false, false);
          pda.addState('qacc', 'qₐ', 0, 0, false, true);

          pda.addTransition('q0', 'q1', '', '$', '$');
          pda.addTransition('q1', 'q1', s1, 'ε', A.repeat(p));
          pda.addTransition('q1', 'q2', s2, A, 'A');
          pda.addTransition('q2', 'q2', s2, 'ε', 'ε');

          if (p === 1) {
            pda.addTransition('q2', 'q3', s1, A, 'ε');
            pda.addTransition('q3', 'q3', s1, A, 'ε');
          } else {
            const chain = [];
            for (let i = 0; i < p - 1; i++) {
              const sid = `pc${i}`;
              pda.addState(sid, `d${i}`, 0, 0, false, false);
              chain.push(sid);
            }
            pda.addTransition('q2', chain[0], s1, A, 'ε');
            pda.addTransition('q3', chain[0], s1, A, 'ε');
            for (let i = 0; i < chain.length - 1; i++) pda.addTransition(chain[i], chain[i + 1], '', A, 'ε');
            pda.addTransition(chain[chain.length - 1], 'q3', '', A, 'ε');
          }
          pda.addTransition('q3', 'qacc', '', '$', '$');
        }
      };

      simEngine.currentEx = 'gen3_wrap';
      simEngine.loadEx('gen3_wrap');

      document.querySelectorAll('.ex-btn').forEach(b => b.classList.remove('active'));
      const inp = document.getElementById('input-str');
      if (inp && window.EXAMPLES.gen3_wrap.testCases.length) inp.value = window.EXAMPLES.gen3_wrap.testCases[0];
      setTimeout(() => simEngine.doLoad(), 80);
    });
  })();

  // ── Generator subtab switching ──────────────────────────────────────────────
  document.querySelectorAll('.gen-subtab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.gen-subtab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.gen-panel').forEach(p => p.classList.remove('active'));
      const panel = document.getElementById(`gen-panel-${btn.dataset.gentab}`);
      if (panel) panel.classList.add('active');
      // Hide impossible banner when switching tabs
      const banner = document.getElementById('gen3-impossible-banner');
      if (banner) banner.classList.remove('visible');
    });
  });

  // ════════════════════════════════════════════════════════════════════════════
  // FOCUS / PRESENTATION MODE — works for both simulator and custom-sim tabs
  // ════════════════════════════════════════════════════════════════════════════
  (function wireFocusMode() {
    const btnPresent = document.getElementById('btn-present');
    const btnExitPresent = document.getElementById('btn-exit-present');
    const btnCustomExitPresent = document.getElementById('custom-btn-exit-present');
    if (!btnPresent) return;

    // Which engine is active?
    function activeEngine() {
      return document.getElementById('tab-custom-sim')?.classList.contains('active')
        ? customEngine : simEngine;
    }
    function activeTab() {
      return document.getElementById('tab-custom-sim')?.classList.contains('active')
        ? 'custom' : 'sim';
    }

    // ── HUD element refs per tab ──────────────────────────────────────────────
    const HUD = {
      sim: {
        focusHud: document.getElementById('focus-hud'),
        stackPanel: document.getElementById('focus-stack-panel'),
        logPanel: document.getElementById('focus-log-panel'),
        floatStack: document.getElementById('float-stack'),
        statusBox: document.getElementById('focus-status-box'),
        statusTxt: document.getElementById('focus-status-text'),
        stepNum: document.getElementById('focus-step-num'),
        curTrans: document.getElementById('focus-current-transition'),
        stackInner: document.getElementById('focus-stack-inner'),
        log: document.getElementById('focus-log'),
        btnBack: document.getElementById('focus-btn-back'),
        btnStep: document.getElementById('focus-btn-step'),
        btnAuto: document.getElementById('focus-btn-auto'),
        btnReload: document.getElementById('focus-btn-reload'),
        srcStatus: () => document.getElementById('status-box'),
        srcTxt: () => document.getElementById('status-text'),
        srcStepNum: () => document.getElementById('step-num'),
        srcLog: () => document.getElementById('log'),
        srcBtn: (id) => document.getElementById(id),
      },
      custom: {
        focusHud: document.getElementById('custom-focus-hud'),
        stackPanel: document.getElementById('custom-focus-stack-panel'),
        logPanel: document.getElementById('custom-focus-log-panel'),
        floatStack: document.getElementById('custom-float-stack'),
        statusBox: document.getElementById('custom-focus-status-box'),
        statusTxt: document.getElementById('custom-focus-status-text'),
        stepNum: document.getElementById('custom-focus-step-num'),
        curTrans: document.getElementById('custom-focus-current-transition'),
        stackInner: document.getElementById('custom-focus-stack-inner'),
        log: document.getElementById('custom-focus-log'),
        btnBack: document.getElementById('custom-focus-btn-back'),
        btnStep: document.getElementById('custom-focus-btn-step'),
        btnAuto: document.getElementById('custom-focus-btn-auto'),
        btnReload: document.getElementById('custom-focus-btn-reload'),
        srcStatus: () => document.getElementById('custom-status-box'),
        srcTxt: () => document.getElementById('custom-status-text'),
        srcStepNum: () => document.getElementById('custom-step-num'),
        srcLog: () => document.getElementById('custom-log'),
        srcBtn: (id) => document.getElementById('custom-' + id),
      }
    };

    let focusAutoRunning = false, focusAutoTimer = null;
    const FOCUS_SPEED = 700;

    function syncFocusHUD() {
      if (!document.body.classList.contains('present-mode')) return;
      const tab = activeTab();
      const eng = activeEngine();
      const h = HUD[tab];
      if (!h) return;
      const pda = eng.pda;

      // Status
      const srcStat = h.srcStatus();
      const srcTxt = h.srcTxt();
      if (h.statusBox && srcStat) {
        h.statusBox.className = srcStat.className;
        if (h.statusTxt && srcTxt) h.statusTxt.textContent = srcTxt.textContent;
      }
      // Step
      const srcStep = h.srcStepNum();
      if (h.stepNum && srcStep) h.stepNum.textContent = srcStep.textContent;
      // Transition
      if (h.curTrans) {
        const srcLog = h.srcLog();
        const last = srcLog?.querySelector('.log-row:last-child .log-msg');
        h.curTrans.textContent = last ? last.textContent : '—';
      }
      // Stack (animated — mirrors main sim push/pop VFX)
      if (h.stackInner) {
        const stack = pda.stack;
        const prevCells = Array.from(h.stackInner.querySelectorAll('.focus-stack-cell'));
        const prevLen = prevCells.length;
        const newLen = stack ? stack.length : 0;
        const isPop = newLen < prevLen;
        const isPush = newLen > prevLen;

        const renderFocusCells = (animate) => {
          h.stackInner.innerHTML = '';
          if (!stack?.length) {
            h.stackInner.innerHTML = '<div class="focus-stack-empty">— empty —</div>';
          } else {
            for (let i = stack.length - 1; i >= 0; i--) {
              const cell = document.createElement('div');
              const isBottom = i === 0 && stack[i] === '$';
              const isNew = animate && isPush && i === stack.length - 1;
              cell.className = 'focus-stack-cell' + (isBottom ? ' bottom-marker' : '') + (isNew ? ' vfx-block-drop' : '');
              cell.textContent = stack[i];
              h.stackInner.appendChild(cell);
            }
          }
        };

        if (isPop && prevCells.length > 0) {
          const topEl = prevCells[0]; // first child = top of stack visually
          if (topEl && !topEl.classList.contains('bottom-marker')) {
            topEl.classList.add('vfx-block-shatter');
            prevCells.forEach(c => { if (c !== topEl) { c.classList.remove('vfx-block-boing'); void c.offsetWidth; c.classList.add('vfx-block-boing'); } });
            setTimeout(() => renderFocusCells(false), 280);
          } else { renderFocusCells(false); }
        } else {
          renderFocusCells(true);
        }
      }
      // Back btn
      if (h.btnBack) h.btnBack.disabled = pda.history.length <= 1;
      // Log mirror
      if (h.log) {
        const srcLog = h.srcLog();
        if (srcLog) h.log.innerHTML = srcLog.innerHTML;
        h.log.scrollTop = h.log.scrollHeight;
      }
    }

    function stopFocusAuto() {
      focusAutoRunning = false; clearInterval(focusAutoTimer); focusAutoTimer = null;
      ['sim', 'custom'].forEach(tab => {
        const h = HUD[tab];
        if (h.btnAuto) { h.btnAuto.textContent = '▶▶ Auto'; h.btnAuto.classList.remove('active'); }
        if (h.btnStep) h.btnStep.disabled = false;
        if (h.btnBack) h.btnBack.disabled = activeEngine().pda.history.length <= 1;
      });
    }
    function startFocusAuto() {
      const eng = activeEngine();
      const tab = activeTab();
      const h = HUD[tab];
      if (eng.pda.status !== 'running') return;
      focusAutoRunning = true;
      if (h.btnAuto) { h.btnAuto.textContent = '⏸ Pause'; h.btnAuto.classList.add('active'); }
      if (h.btnStep) h.btnStep.disabled = true;
      if (h.btnBack) h.btnBack.disabled = true;
      const stepBtnId = tab === 'custom' ? 'custom-btn-step' : 'btn-step';
      focusAutoTimer = setInterval(() => {
        if (activeEngine().pda.status !== 'running') { stopFocusAuto(); return; }
        document.getElementById(stepBtnId)?.click();
        syncFocusHUD();
        if (activeEngine().pda.status !== 'running') stopFocusAuto();
      }, FOCUS_SPEED);
    }

    // Wire buttons for both tabs
    ['sim', 'custom'].forEach(tab => {
      const h = HUD[tab];
      const stepId = tab === 'custom' ? 'custom-btn-step' : 'btn-step';
      const backId = tab === 'custom' ? 'custom-btn-back' : 'btn-back';
      const loadId = tab === 'custom' ? 'custom-btn-load' : 'btn-load';

      if (h.btnStep) h.btnStep.addEventListener('click', () => {
        document.getElementById(stepId)?.click(); syncFocusHUD();
      });
      if (h.btnBack) h.btnBack.addEventListener('click', () => {
        document.getElementById(backId)?.click(); syncFocusHUD();
      });
      if (h.btnReload) h.btnReload.addEventListener('click', () => {
        stopFocusAuto();
        document.getElementById(loadId)?.click();
        setTimeout(syncFocusHUD, 50);
      });
      if (h.btnAuto) h.btnAuto.addEventListener('click', () => {
        focusAutoRunning ? stopFocusAuto() : startFocusAuto();
      });
    });

    function enterFocusMode() {
      document.body.classList.add('present-mode');
      simEngine.renderer.resize();
      customEngine.renderer.resize();
      syncFocusHUD();
    }
    function exitFocusMode() {
      stopFocusAuto();
      document.body.classList.remove('present-mode');
      simEngine.renderer.resize();
      customEngine.renderer.resize();
    }

    btnPresent.addEventListener('click', enterFocusMode);
    btnExitPresent?.addEventListener('click', exitFocusMode);
    btnCustomExitPresent?.addEventListener('click', exitFocusMode);

    // Auto-sync on both engines' DOM updates
    ['step-num', 'custom-step-num'].forEach(id => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(syncFocusHUD).observe(el, { childList: true, subtree: true, characterData: true });
    });
    ['status-box', 'custom-status-box'].forEach(id => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(syncFocusHUD).observe(el, { attributes: true, childList: true, subtree: true });
    });

    window._syncFocusHUD = syncFocusHUD;
  })();

  // ════════════════════════════════════════════════════════════════════════════
  // INIT
  // ════════════════════════════════════════════════════════════════════════════
  simEngine.renderer.resize();
  simEngine.loadEx('anbn');
  document.getElementById('input-str').value = 'aabb';

  customEngine.renderer.resize();
  customEngine.loadEx('custom');

  rlEngine.renderer.resize();
  rlEngine.loadRegular('endsa');
  const rlInp = document.getElementById('rl-input-str');
  if (rlInp) rlInp.value = 'ba';

  // ════════════════════════════════════════════════════════════════════════════
  // TOOLTIP SYSTEM
  // ════════════════════════════════════════════════════════════════════════════
  (function initTooltips() {
    // Create floating tooltip element
    const tip = document.createElement('div');
    tip.id = 'pda-tooltip';
    tip.style.cssText = `
      position: fixed;
      z-index: 9000;
      pointer-events: none;
      background: rgba(4,8,22,0.96);
      border: 1px solid rgba(0,180,255,0.3);
      border-radius: 9px;
      padding: 9px 13px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      color: #b8d4f0;
      line-height: 1.65;
      max-width: 280px;
      box-shadow: 0 4px 24px rgba(0,0,0,0.6), 0 0 0 1px rgba(0,229,255,0.06);
      backdrop-filter: blur(14px);
      opacity: 0;
      transition: opacity 0.15s ease;
      white-space: normal;
    `;
    document.body.appendChild(tip);

    let hideTimer = null;

    function showTip(el, html) {
      clearTimeout(hideTimer);
      tip.innerHTML = html;
      tip.style.opacity = '1';
      positionTip(el);
    }
    function hideTip() {
      hideTimer = setTimeout(() => { tip.style.opacity = '0'; }, 80);
    }
    function positionTip(el) {
      const rect = el.getBoundingClientRect();
      const tw = tip.offsetWidth || 240;
      const th = tip.offsetHeight || 80;
      let x = rect.left + rect.width / 2 - tw / 2;
      let y = rect.top - th - 10;
      if (y < 8) y = rect.bottom + 10;
      if (x < 8) x = 8;
      if (x + tw > window.innerWidth - 8) x = window.innerWidth - tw - 8;
      tip.style.left = x + 'px';
      tip.style.top = y + 'px';
    }

    // Helper to wire hover on elements matching a selector, with a content fn
    function wire(selector, contentFn) {
      document.querySelectorAll(selector).forEach(el => {
        el.addEventListener('mouseenter', () => showTip(el, contentFn(el)));
        el.addEventListener('mouseleave', hideTip);
      });
    }

    // Use a MutationObserver to also catch dynamically inserted rows
    function wireElement(el, html) {
      el.addEventListener('mouseenter', () => showTip(el, html));
      el.addEventListener('mouseleave', hideTip);
    }

    // ── DPDA / NPDA badges ────────────────────────────────────────────────────
    const DPDA_TIP = `<span style="color:#00e5ff;font-weight:700;">DPDA</span> — Deterministic PDA<br>
At most one applicable transition per configuration (state + input + stack top).<br>
<span style="color:#3a5a7a;">Strictly less powerful than NPDA — e.g. palindromes without a centre marker require non-determinism.</span>`;

    const NPDA_TIP = `<span style="color:#ff3860;font-weight:700;">NPDA</span> — Non-deterministic PDA<br>
Multiple transitions may apply; the machine accepts if <em>any</em> path accepts.<br>
<span style="color:#3a5a7a;">More expressive than DPDA. Every context-free language has an NPDA.</span>`;

    function pdaBadgeTip(el) {
      return el.classList.contains('dpda') ? DPDA_TIP : NPDA_TIP;
    }

    wire('.pda-badge:not(.hidden)', pdaBadgeTip);

    // Re-wire badges whenever they update (badge class changes)
    const badgeObserver = new MutationObserver(() => {
      document.querySelectorAll('.pda-badge:not(.hidden)').forEach(el => {
        // Remove old listeners by cloning (lightweight approach)
        if (!el._tipWired) {
          el._tipWired = true;
          el.addEventListener('mouseenter', () => showTip(el, pdaBadgeTip(el)));
          el.addEventListener('mouseleave', hideTip);
        }
      });
    });
    document.querySelectorAll('.pda-badge').forEach(b =>
      badgeObserver.observe(b, { attributes: true, attributeFilter: ['class'] })
    );

    // ── Acceptance mode select ─────────────────────────────────────────────────
    const ACCEPT_TIP = {
      finalState: `<span style="color:#00e5ff;">Final State</span> acceptance<br>
Input is accepted when it is fully consumed and the machine is in an accepting state (double-circle).<br>
<span style="color:#3a5a7a;">Most common mode. Stack contents are irrelevant at the end.</span>`,
      emptyStack: `<span style="color:#ff9500;">Empty Stack</span> acceptance<br>
Input is accepted when consumed with only the bottom marker <span style="color:#00ff88;">$</span> (or empty) on the stack.<br>
<span style="color:#3a5a7a;">Equivalent power to Final State — same language class.</span>`
    };
    ['accept-mode', 'custom-accept-mode'].forEach(id => {
      const sel = document.getElementById(id);
      if (!sel) return;
      sel.addEventListener('mouseenter', () => showTip(sel, ACCEPT_TIP[sel.value] || ACCEPT_TIP.finalState));
      sel.addEventListener('change', () => showTip(sel, ACCEPT_TIP[sel.value] || ACCEPT_TIP.finalState));
      sel.addEventListener('mouseleave', hideTip);
    });

    // ── Edit in Builder (Export) Warning ────────────────────────────────────────
    ['#btn-edit-in-builder', '#rl-btn-edit-in-builder'].forEach(id => {
      wire(id, () => `
        <strong style="color:var(--amber);">⚠ Overwrite Warning</strong><br>
        Sending this example to the <strong>Builder</strong> will replace any machine you are currently building there.
      `);
    });

    // ── Exec mode select ──────────────────────────────────────────────────────
    const EXEC_TIP = {
      auto: `<span style="color:#00e5ff;">Auto-detect</span> mode<br>Detects DPDA or NPDA from transitions. Non-deterministic if any configuration has multiple applicable transitions.`,
      dpda: `<span style="color:#00e5ff;">Force DPDA</span><br>Treats the PDA as deterministic. Uses the first applicable transition (consuming preferred). May miss accepting paths on NPDAs.`,
      npda: `<span style="color:#ff3860;">Force NPDA</span><br>Treats the PDA as non-deterministic. Explores the consuming path first; ideal for palindromes and ambiguous grammars.`
    };
    ['exec-mode', 'custom-exec-mode'].forEach(id => {
      const sel = document.getElementById(id);
      if (!sel) return;
      sel.addEventListener('mouseenter', () => showTip(sel, EXEC_TIP[sel.value] || EXEC_TIP.auto));
      sel.addEventListener('change', () => showTip(sel, EXEC_TIP[sel.value] || EXEC_TIP.auto));
      sel.addEventListener('mouseleave', hideTip);
    });

    // ── Transition table rows ─────────────────────────────────────────────────
    function transRowTip(row) {
      const cells = row.querySelectorAll('td');
      if (cells.length < 5) return '';
      const from = cells[0].textContent.trim();
      const inp = cells[1].textContent.trim();
      const stk = cells[2].textContent.trim();
      const to = cells[3].textContent.trim();
      const push = cells[4].textContent.trim();

      const inputDesc = inp === 'ε' ? '<span style="color:#3a5a7a;">ε — consume nothing (epsilon move)</span>' : `Read <span style="color:#00e5ff;">${inp}</span> from input tape`;
      const stackDesc = stk === 'ε' ? '<span style="color:#3a5a7a;">ε — ignore stack top</span>' : `Stack top must be <span style="color:#ff9500;">${stk}</span> (pop it)`;
      let pushDesc;
      if (push === 'ε') pushDesc = '<span style="color:#3a5a7a;">ε — push nothing</span>';
      else if (push.length > 1) pushDesc = `Push <span style="color:#00ff88;">${push.split('').join(' ')}</span> (left = top)`;
      else pushDesc = `Push <span style="color:#00ff88;">${push}</span>`;

      const stackOp = (stk !== 'ε' && push !== 'ε') ? '🔄 Replace'
        : (push !== 'ε') ? '⬆ Push'
          : (stk !== 'ε') ? '⬇ Pop'
            : '— No-op';

      return `<span style="color:#b8d4f0;font-weight:600;">${from} → ${to}</span> &nbsp;<span style="color:#3a5a7a;font-size:10px;">${stackOp}</span><br>
${inputDesc}<br>${stackDesc}<br>${pushDesc}`;
    }

    function wireTransTables() {
      ['trans-body', 'custom-trans-body'].forEach(id => {
        const tbody = document.getElementById(id);
        if (!tbody) return;
        // Use event delegation so dynamically inserted rows are covered
        tbody.addEventListener('mouseover', e => {
          const row = e.target.closest('tr');
          if (row && row.querySelectorAll('td').length >= 5) showTip(row, transRowTip(row));
        });
        tbody.addEventListener('mouseleave', hideTip);
      });
    }
    wireTransTables();

    // ── Regular Languages tab tooltips ─────────────────────────────────────
    // Wire trans table hover for rl tab
    (function wireRlTooltips() {
      const rlTransBody = document.getElementById('rl-trans-body');
      if (rlTransBody) {
        rlTransBody.addEventListener('mouseover', e => {
          const row = e.target.closest('tr');
          if (row && row.querySelectorAll('td').length >= 5) showTip(row, transRowTip(row));
        });
        rlTransBody.addEventListener('mouseleave', hideTip);
      }

      // RL example button tooltips
      const RL_BTN_TIPS = {
        endsa: `<span style="color:#39d353;font-weight:700;">Ends in 'a'</span><br>L = { w ∈ {a,b}* | w ends with 'a' }<br><span style="color:var(--text-dim);">2-state DFA — no stack needed. PDA acts as a finite automaton.</span>`,
        evenlen: `<span style="color:#39d353;font-weight:700;">Even Length</span><br>L = { w | |w| is even }<br><span style="color:var(--text-dim);">Toggle parity on every symbol. Regular — no counting required.</span>`,
        contains: `<span style="color:#39d353;font-weight:700;">Contains 'ab'</span><br>L = { w | w contains substring ab }<br><span style="color:var(--text-dim);">3-state DFA tracking: unseen → saw a → saw ab. Classic substring search.</span>`,
        nocons: `<span style="color:#39d353;font-weight:700;">No Consecutive a's</span><br>L = { w | w has no 'aa' }<br><span style="color:var(--text-dim);">Trap state approach: normal → saw a → dead (trap). Regular avoidance pattern.</span>`,
        divtwo: `<span style="color:#39d353;font-weight:700;">Binary ÷ 2</span><br>L = { w ∈ {0,1}* | val(w) div by 2 }<br><span style="color:var(--text-dim);">Divisibility by 2 depends only on last bit. Minimal 2-state DFA.</span>`,
      };
      document.querySelectorAll('.rl-btn').forEach(btn => {
        const key = btn.dataset.rl;
        if (!RL_BTN_TIPS[key]) return;
        btn.addEventListener('mouseenter', () => showTip(btn, RL_BTN_TIPS[key]));
        btn.addEventListener('mouseleave', hideTip);
      });

      // RL status box tooltip
      const rlStatusBox = document.getElementById('rl-status-box');
      if (rlStatusBox) {
        rlStatusBox.addEventListener('mouseenter', () => {
          const cls = rlStatusBox.className;
          const tip = cls.includes('accepted')
            ? '<span style="color:var(--green);">✓ ACCEPTED</span><br>Input fully consumed in an accepting state. The PDA stack only ever held $ — confirming this is a <strong>regular language</strong>.'
            : cls.includes('rejected')
              ? '<span style="color:var(--red);">✗ REJECTED</span><br>Input did not lead to an accepting configuration. String is not in this regular language.'
              : '<span style="color:var(--text-dim);">Status: Idle</span><br>Load a string and step through the simulation.';
          showTip(rlStatusBox, tip);
        });
        rlStatusBox.addEventListener('mouseleave', hideTip);
      }

      // RL stack badge tooltip
      const rlFloatBadge = document.getElementById('rl-float-stack-badge');
      if (rlFloatBadge) {
        rlFloatBadge.addEventListener('mouseenter', () => {
          const cls = rlFloatBadge.className;
          const STACK_OPS = { push: '<span style="color:#00e5ff;">⬆ PUSH</span>', pop: '<span style="color:#ff9500;">⬇ POP</span>', replace: '<span style="color:#c084fc;">🔄 REPLACE</span>' };
          if (cls.includes('push')) showTip(rlFloatBadge, STACK_OPS.push + '<br>A symbol was pushed.');
          else if (cls.includes('pop')) showTip(rlFloatBadge, STACK_OPS.pop + '<br>The top symbol was removed.');
          else if (cls.includes('replace')) showTip(rlFloatBadge, STACK_OPS.replace + '<br>Stack top replaced.');
        });
        rlFloatBadge.addEventListener('mouseleave', hideTip);
      }

      // Note box — explain why stack stays idle for regular langs
      const rlNoteBox = document.getElementById('rl-pda-note');
      if (rlNoteBox) {
        rlNoteBox.addEventListener('mouseenter', () => showTip(rlNoteBox,
          '<span style="color:#39d353;font-weight:700;">PDA acting as FA</span><br>Regular languages only need finite state — no stack memory. The stack in these PDAs only ever holds the bottom marker $, so they behave exactly like <strong>Deterministic Finite Automata</strong>.<br><span style="color:var(--text-dim);">Regular ⊊ Context-Free ⊊ Context-Sensitive ⊊ RE</span>'
        ));
        rlNoteBox.addEventListener('mouseleave', hideTip);
      }
    })();

    // ── Stack cells (floating stack) ──────────────────────────────────────────
    const STACK_OPS = {
      push: `<span style="color:#00e5ff;">⬆ PUSH</span><br>A symbol was pushed onto the stack top. The stack grows up.`,
      pop: `<span style="color:#ff9500;">⬇ POP</span><br>The top symbol was removed from the stack.`,
      replace: `<span style="color:#c084fc;">🔄 REPLACE</span><br>Stack top was popped and new symbol(s) pushed in its place.`
    };

    function wireFloatStack(innerId) {
      const inner = document.getElementById(innerId);
      if (!inner) return;
      inner.addEventListener('mouseover', e => {
        const cell = e.target.closest('.fstack-cell');
        if (!cell) return;
        const sym = cell.textContent.trim();
        if (sym === '$') {
          showTip(cell, `<span style="color:#00ff88;">$ — Bottom marker</span><br>The initial stack symbol. Detecting $ confirms the stack is empty above it.`);
        } else {
          showTip(cell, `Stack symbol: <span style="color:#00e5ff;font-weight:700;">${sym}</span><br><span style="color:#3a5a7a;">Top of stack → bottom reads downward.</span>`);
        }
      });
      inner.addEventListener('mouseleave', hideTip);
    }
    wireFloatStack('float-stack-inner');
    wireFloatStack('custom-float-stack-inner');
    wireFloatStack('rl-float-stack-inner');

    // ── Float stack action badges ─────────────────────────────────────────────
    ['float-stack-badge', 'custom-float-stack-badge'].forEach(id => {
      const badge = document.getElementById(id);
      if (!badge) return;
      const observer = new MutationObserver(() => {
        const op = badge.className.replace('push', '').replace('pop', '').replace('replace', '').trim();
        badge._lastClass = badge.className;
      });
      badge.addEventListener('mouseenter', () => {
        const cls = badge.className;
        if (cls.includes('push')) showTip(badge, STACK_OPS.push);
        else if (cls.includes('pop')) showTip(badge, STACK_OPS.pop);
        else if (cls.includes('replace')) showTip(badge, STACK_OPS.replace);
      });
      badge.addEventListener('mouseleave', hideTip);
    });

    // ── Accept state double-ring hint (canvas tooltip via mousemove) ──────────
    // We show a tooltip near the cursor when hovering over a state that is an accept state
    function bindCanvasTooltip(canvasId, engineRef) {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;
      canvas.addEventListener('mousemove', e => {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const mx = (e.clientX - rect.left) * scaleX;
        const my = (e.clientY - rect.top) * scaleY;

        // Transform mouse into PDA-space (account for pan/zoom)
        const r = engineRef.renderer;
        const pdaX = (mx - r._panX) / r._zoom;
        const pdaY = (my - r._panY) / r._zoom;

        const R = 34;
        let hovered = null;
        Object.values(engineRef.pda.states).forEach(s => {
          const d2 = (pdaX - s.x) ** 2 + (pdaY - s.y) ** 2;
          if (d2 <= R * R) hovered = s;
        });

        if (hovered) {
          const isStart = hovered.isStart;
          const isAccept = hovered.isAccept;
          const isActive = hovered.id === engineRef.pda.currentState;
          let html = `<span style="color:#00e5ff;font-weight:700;">${hovered.label}</span>`;
          const tags = [];
          if (isStart) tags.push(`<span style="color:#00e5ff;">▶ Start state</span>`);
          if (isAccept) tags.push(`<span style="color:#00ff88;">✓ Accepting state</span> — double ring indicates acceptance. Simulation halts here as <span style="color:#00ff88;">ACCEPTED</span> when input is fully consumed.`);
          if (isActive) tags.push(`<span style="color:#ff9500;">◉ Currently active</span>`);
          if (tags.length) html += '<br>' + tags.join('<br>');
          showTip(canvas, html);
          // Position near mouse
          const tw = tip.offsetWidth || 220;
          let tx = e.clientX + 14;
          let ty = e.clientY - 10;
          if (tx + tw > window.innerWidth - 8) tx = e.clientX - tw - 14;
          tip.style.left = tx + 'px';
          tip.style.top = ty + 'px';
        } else {
          hideTip();
        }
      });
      canvas.addEventListener('mouseleave', hideTip);
    }
    bindCanvasTooltip('main-canvas', simEngine);
    bindCanvasTooltip('custom-main-canvas', customEngine);
    bindCanvasTooltip('rl-main-canvas', rlEngine);

  })();
  // ════════════════════════════════════════════════════════════════════════════
  // ════════════════════════════════════════════════════════════════════════════
  // THEORY TAB — Interactive wiring
  // ════════════════════════════════════════════════════════════════════════════
  (function initTheory() {
    // ── Collapsible sections — multiple can be open simultaneously ───────────
    document.querySelectorAll('.th-section-hd').forEach(hd => {
      hd.addEventListener('click', () => {
        const sec = document.getElementById(hd.dataset.target);
        if (!sec) return;
        // Simply toggle this section — others stay as they are
        sec.classList.toggle('open');
        const chevron = hd.querySelector('.th-chevron');
        if (chevron) chevron.textContent = sec.classList.contains('open') ? '▲' : '▼';
      });
    });
    // Open first two by default
    document.getElementById('ths-definition')?.classList.add('open');
    document.getElementById('ths-stack')?.classList.add('open');

    // ── Acceptance mode toggle ────────────────────────────────────────────────
    document.querySelectorAll('.th-acc-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.th-acc-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.th-acc-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('th-acc-' + btn.dataset.mode)?.classList.add('active');
      });
    });

    // ── Chomsky hierarchy interactive ─────────────────────────────────────────
    const CH_DATA = {
      re: { title: 'Recursively Enumerable Languages', body: 'Recognised by <strong>Turing Machines</strong>. The most general class — includes everything that\'s semi-decidable. Not all problems here are solvable (halting problem is undecidable).<br><br><strong>Examples:</strong> Post correspondence problem, halting problem languages.<br><strong>Closure:</strong> Union, intersection, concatenation — but not complement.' },
      cs: { title: 'Context-Sensitive Languages', body: 'Recognised by <strong>Linear Bounded Automata (LBAs)</strong> — Turing machines restricted to tape length ≤ |w|. Strictly between CFL and RE.<br><br><strong>Examples:</strong> aⁿbⁿcⁿ, {ww | w∈{a,b}*}, {aⁿ | n is composite}.<br><strong>Closure:</strong> Union, intersection, complement, concatenation, Kleene star.' },
      cf: { title: 'Context-Free Languages', body: 'Recognised by <strong>Pushdown Automata (NPDAs)</strong>. Closed under union, concatenation, Kleene star — but NOT under intersection or complement.<br><br><strong>Examples:</strong> aⁿbⁿ, palindromes, balanced brackets, most programming language grammars.<br><strong>Non-examples:</strong> aⁿbⁿcⁿ, {ww}, {aⁿ | n is prime}' },
      reg: { title: 'Regular Languages', body: 'Recognised by <strong>Finite Automata (DFA/NFA)</strong>. The most restricted class — no counting, no nesting. DFA ≡ NFA here (unlike PDAs).<br><br><strong>Examples:</strong> Strings ending in "a", strings with even length, binary multiples of 3.<br><strong>Closure:</strong> All boolean operations, concatenation, Kleene star, reversal.' }
    };
    document.querySelectorAll('.th-ch-level').forEach(lvl => {
      lvl.addEventListener('click', () => {
        document.querySelectorAll('.th-ch-level').forEach(l => l.classList.remove('active'));
        lvl.classList.add('active');
        const d = CH_DATA[lvl.dataset.level];
        if (!d) return;
        const dt = document.getElementById('th-ch-d-title');
        const db = document.getElementById('th-ch-d-body');
        if (dt) dt.textContent = d.title;
        if (db) db.innerHTML = d.body;
        const detail = document.getElementById('th-ch-detail');
        if (detail) { detail.style.animation = 'none'; void detail.offsetWidth; detail.style.animation = ''; }
      });
    });

    // ── Stack demo (aabb on aⁿbⁿ PDA) ────────────────────────────────────────
    const DEMO_STEPS = [
      { tape: 'aabb', head: 0, stack: ['$'], trans: '— initial configuration', state: 'q₀→q₁' },
      { tape: 'aabb', head: 1, stack: ['$', 'A'], trans: 'δ(q₁, a, ε) = (q₁, A)  — push A', state: 'q₁' },
      { tape: 'aabb', head: 2, stack: ['$', 'A', 'A'], trans: 'δ(q₁, a, ε) = (q₁, A)  — push A', state: 'q₁' },
      { tape: 'aabb', head: 3, stack: ['$', 'A'], trans: 'δ(q₁, b, A) = (q₂, ε)  — pop A', state: 'q₁→q₂' },
      { tape: 'aabb', head: 4, stack: ['$'], trans: 'δ(q₂, b, A) = (q₂, ε)  — pop A', state: 'q₂' },
      { tape: 'aabb', head: 4, stack: ['$'], trans: 'δ(q₂, ε, $) = (q₃, $)  — accept!', state: 'q₂→q₃' },
    ];

    let demoStep = 0;
    const demoTape = document.getElementById('th-demo-tape');
    const demoStack = document.getElementById('th-demo-stack');
    const demoTrans = document.getElementById('th-demo-trans');
    const demoStepLbl = document.getElementById('th-demo-step');
    const demoPrev = document.getElementById('th-demo-prev');
    const demoNext = document.getElementById('th-demo-next');
    const demoReset = document.getElementById('th-demo-reset');

    function renderDemo(s) {
      const step = DEMO_STEPS[s];
      if (!step || !demoTape) return;
      // Tape
      demoTape.innerHTML = '';
      for (let i = 0; i < step.tape.length; i++) {
        const c = document.createElement('div');
        c.className = 'th-dt-cell' + (i === step.head ? ' head' : i < step.head ? ' consumed' : '');
        c.textContent = step.tape[i];
        demoTape.appendChild(c);
      }
      const end = document.createElement('div');
      end.className = 'th-dt-cell end' + (step.head >= step.tape.length ? ' head' : '');
      end.textContent = '⊣'; demoTape.appendChild(end);
      // Stack
      if (demoStack) {
        const prevStack = s > 0 ? DEMO_STEPS[s - 1].stack : [];
        const isPop = prevStack.length > step.stack.length;
        const poppedSym = isPop ? prevStack[prevStack.length - 1] : null;

        const renderRealCells = () => {
          demoStack.innerHTML = '';
          for (let i = step.stack.length - 1; i >= 0; i--) {
            const c = document.createElement('div');
            const isNew = step.stack[i] !== (prevStack[i] ?? '__');
            // Use the same vfx-block-drop animation used in the main simulator stack
            c.className = 'th-ds-cell' + (i === 0 ? ' bottom' : '') + (isNew ? ' new-push vfx-block-drop' : '');
            c.textContent = step.stack[i];
            demoStack.appendChild(c);
          }
        };

        if (poppedSym) {
          // Play shatter animation on the current top element first (mirrors main sim)
          const topEl = demoStack.querySelector('.th-ds-cell:first-child');
          if (topEl && !(topEl.classList.contains('bottom'))) {
            topEl.classList.add('pop-anim', 'vfx-block-shatter');
            // Boing all remaining cells
            demoStack.querySelectorAll('.th-ds-cell').forEach(c => {
              if (c !== topEl) {
                c.classList.remove('vfx-block-boing'); void c.offsetWidth; c.classList.add('vfx-block-boing');
              }
            });
            setTimeout(renderRealCells, 300);
          } else {
            renderRealCells();
          }
        } else {
          renderRealCells();
        }
      }
      if (demoTrans) demoTrans.textContent = step.trans;
      if (demoStepLbl) demoStepLbl.textContent = `Step ${s} of ${DEMO_STEPS.length - 1}`;
      if (demoPrev) demoPrev.disabled = s === 0;
      if (demoNext) demoNext.disabled = s === DEMO_STEPS.length - 1;
    }

    if (demoPrev) demoPrev.addEventListener('click', () => { if (demoStep > 0) { demoStep--; renderDemo(demoStep); } });
    if (demoNext) demoNext.addEventListener('click', () => { if (demoStep < DEMO_STEPS.length - 1) { demoStep++; renderDemo(demoStep); } });
    if (demoReset) demoReset.addEventListener('click', () => { demoStep = 0; renderDemo(0); });
    renderDemo(0);
  })();

  // ════════════════════════════════════════════════════════════════════════════
  // QUIZ TAB — Enhanced
  // ════════════════════════════════════════════════════════════════════════════
  (function initQuiz() {
    const arena = document.getElementById('quiz-arena');
    const pills = document.getElementById('quiz-progress-pills');
    const progBar = document.getElementById('quiz-progress-bar');
    const scoreCor = document.getElementById('quiz-correct');
    const scoreWrong = document.getElementById('quiz-wrong-count');
    const scoreStreak = document.getElementById('quiz-streak');
    const footer = document.getElementById('quiz-footer');
    const restartBtn = document.getElementById('quiz-restart-btn');
    const reviewBtn = document.getElementById('quiz-review-btn');
    if (!arena) return;

    const ALL_QUESTIONS = [
      // ── EASY ─────────────────────────────────────────────────────────────
      {
        diff: 'easy', cat: 'Fundamentals',
        q: 'What data structure does a Pushdown Automaton use beyond its finite control?',
        opts: ['Queue', 'Stack', 'Tape', 'Hash table'], ans: 1,
        exp: 'A PDA extends a finite automaton with a <strong>stack</strong> (LIFO). This single addition gives it the power to recognise context-free languages.'
      },

      {
        diff: 'easy', cat: 'Languages',
        q: 'Which is the canonical context-free language recognised by a DPDA?',
        opts: ['aⁿbⁿcⁿ', 'aⁿbⁿ', 'aⁿ where n is prime', 'ww (word repeated)'], ans: 1,
        exp: '<code>aⁿbⁿ</code> is the classic CFL: push A per <code>a</code>, pop A per <code>b</code>. <code>aⁿbⁿcⁿ</code> requires counting three independent quantities simultaneously — impossible with one stack.'
      },

      {
        diff: 'easy', cat: 'Transitions',
        q: 'In δ(q, a, A) = (p, BA), what is the net effect on the stack?',
        opts: ['A stays, B pushed on top', 'A popped, BA pushed (B on top)', 'Entire stack replaced by BA', 'Nothing changes'], ans: 1,
        exp: 'A is <strong>popped</strong>, then BA is pushed left-to-right — so B lands on top. The leftmost character of the push string always becomes the new top.'
      },

      {
        diff: 'easy', cat: 'Fundamentals',
        q: 'Which symbol typically marks the bottom of a PDA\'s stack?',
        opts: ['#', 'Z₀ or $', 'ε', '∅'], ans: 1,
        exp: '<strong>Z₀</strong> (or <code>$</code> in this tool) is the initial stack bottom marker. Detecting it tells the PDA the stack above it is empty — crucial for acceptance by empty stack.'
      },

      // ── MEDIUM ───────────────────────────────────────────────────────────
      {
        diff: 'medium', cat: 'NPDA',
        q: 'Why do even palindromes require an NPDA rather than a DPDA?',
        opts: ['PDAs cannot push multiple symbols at once', 'The midpoint cannot be determined deterministically', 'Palindromes need a queue not a stack', 'Even-length strings always need non-determinism'], ans: 1,
        exp: 'Without a centre marker, no DPDA can tell when it has reached the midpoint. The machine must <em>guess</em> the midpoint non-deterministically — this guess is not possible in a DPDA.'
      },

      {
        diff: 'medium', cat: 'Acceptance',
        q: 'Which acceptance condition is equivalent to acceptance by final state?',
        opts: ['Acceptance by empty tape', 'Acceptance by empty stack', 'Acceptance by trap state', 'They are not equivalent'], ans: 1,
        exp: 'Empty stack and final state acceptance define <strong>identical language classes</strong> — both recognise exactly the CFLs. Any PDA using one mode can be converted to the other.'
      },

      {
        diff: 'medium', cat: 'Languages',
        q: 'How many stack symbols are pushed per "a" in a standard DPDA for aⁿb²ⁿ?',
        opts: ['1', '2', 'n', 'Depends on input'], ans: 1,
        exp: 'Push <strong>2 markers</strong> per <code>a</code>, pop 1 per <code>b</code>. After n a\'s: 2n markers on stack. After 2n b\'s: stack empty. The ratio is fixed at PDA construction time — not at runtime.'
      },

      {
        diff: 'medium', cat: 'Transitions',
        q: 'An ε-transition in a PDA means:',
        opts: ['The machine halts', 'A symbol is read without advancing the head', 'No symbol is read from input — the machine moves spontaneously', 'The stack must be empty'], ans: 2,
        exp: 'An <strong>ε-transition</strong> (epsilon move) fires without consuming any input character. The head doesn\'t advance. This is how non-determinism is often introduced — especially at the palindrome midpoint.'
      },

      // ── HARD ─────────────────────────────────────────────────────────────
      {
        diff: 'hard', cat: 'Pumping Lemma',
        q: 'Why is L = {aⁿbⁿcⁿ | n≥1} not context-free?',
        opts: ['No PDA can handle three symbols', 'Pumping Lemma: any pump mismatches at least one pair of counts', 'NPDAs can but DPDAs cannot', 'It requires two stacks, allowed in CFLs'], ans: 1,
        exp: 'By the CFL Pumping Lemma, any long enough string can be pumped. Any pump region spans at most 2 symbol types, so pumping increases one or two counts while the third stays fixed — breaking the a=b=c constraint.'
      },

      {
        diff: 'hard', cat: 'Chomsky Hierarchy',
        q: 'Which machine model corresponds <em>exactly</em> to context-free languages?',
        opts: ['Deterministic Finite Automaton', 'NPDA (Non-deterministic PDA)', 'Linear Bounded Automaton', 'Turing Machine'], ans: 1,
        exp: '<strong>NPDAs</strong> recognise exactly the CFLs. DPDAs recognise a strict subset (DCFLs). LBAs recognise context-sensitive languages; TMs recognise recursively enumerable languages. Unlike FAs, DPDA ⊊ NPDA.'
      },

      {
        diff: 'hard', cat: 'Closure',
        q: 'Which operation is CFLs NOT closed under?',
        opts: ['Union', 'Kleene Star', 'Intersection of two CFLs', 'Concatenation'], ans: 2,
        exp: 'CFLs are NOT closed under <strong>intersection</strong>: {aⁿbⁿcᵐ} ∩ {aᵐbⁿcⁿ} = {aⁿbⁿcⁿ} which is not a CFL. They ARE closed under union, concatenation, and Kleene star.'
      },

      {
        diff: 'hard', cat: 'DPDA vs NPDA',
        q: 'For finite automata, DFA ≡ NFA. Why does the same NOT hold for PDAs?',
        opts: ['PDAs use a different alphabet', 'The stack\'s LIFO nature means some guesses cannot be "undone" deterministically', 'PDAs are always non-deterministic by definition', 'It does hold — DPDA ≡ NPDA'], ans: 1,
        exp: 'For FAs, the subset construction converts any NFA to a DFA. For PDAs, no such construction exists — the stack is infinite and branching paths each modify the stack independently, so they cannot be merged into a single deterministic computation.'
      },
    ];

    let questions = [], current = 0, correctCount = 0, wrongCount = 0, streak = 0, maxStreak = 0;
    let mistakes = [];  // {q, yourAns, correctAns, exp, diff, cat}
    let questionCount = 8;  // default

    // ── Question count selector ───────────────────────────────────────────────
    document.querySelectorAll('.quiz-count-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.quiz-count-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        questionCount = parseInt(btn.dataset.count) || 8;
        // Restart immediately with new count
        startQuiz();
      });
    });

    function shuffle(arr) {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; }
      return a;
    }

    function bumpScore(elId, cls) {
      const el = document.getElementById(elId);
      if (!el) return;
      el.classList.remove('bump', 'correct-bump', 'wrong-bump');
      void el.offsetWidth;
      el.classList.add('bump', cls);
      setTimeout(() => el.classList.remove('bump', 'correct-bump', 'wrong-bump'), 400);
    }

    function startQuiz() {
      // Pick stratified sample: proportional from each difficulty
      const easy = shuffle(ALL_QUESTIONS.filter(q => q.diff === 'easy'));
      const medium = shuffle(ALL_QUESTIONS.filter(q => q.diff === 'medium'));
      const hard = shuffle(ALL_QUESTIONS.filter(q => q.diff === 'hard'));
      const n = Math.min(questionCount, ALL_QUESTIONS.length);
      // Distribute: ~33% easy, ~42% medium, ~25% hard, then fill with any remainder
      const ne = Math.max(1, Math.round(n * 0.33));
      const nh = Math.max(1, Math.round(n * 0.25));
      const nm = n - ne - nh;
      const pool = [
        ...easy.slice(0, ne),
        ...medium.slice(0, nm),
        ...hard.slice(0, nh)
      ];
      // If pool < n (shouldn't happen with 12 questions), pad with remaining shuffled
      if (pool.length < n) {
        const remaining = shuffle(ALL_QUESTIONS.filter(q => !pool.includes(q)));
        pool.push(...remaining.slice(0, n - pool.length));
      }
      questions = shuffle(pool).slice(0, n);
      current = 0; correctCount = 0; wrongCount = 0; streak = 0; maxStreak = 0; mistakes = [];
      if (footer) footer.style.display = 'none';
      buildPills();
      renderQuestion(0);
      updateScores();
    }

    function buildPills() {
      if (!pills) return;
      pills.innerHTML = '';
      questions.forEach((q, i) => {
        const p = document.createElement('div');
        p.className = 'qpill' + (i === 0 ? ' active' : '');
        p.id = `qpill-${i}`;
        p.title = q.diff;
        p.setAttribute('data-diff', q.diff);
        pills.appendChild(p);
      });
    }

    function updateScores() {
      if (scoreCor) scoreCor.textContent = correctCount;
      if (scoreWrong) scoreWrong.textContent = wrongCount;
      if (scoreStreak) scoreStreak.textContent = streak;
      const pct = (current / questions.length) * 100;
      if (progBar) progBar.style.setProperty('--pct', pct + '%');
    }

    function showStreakPopup(n) {
      const msgs = { 2: 'Double! 🔥', 3: 'Triple! 🔥🔥', 4: 'On fire! 🔥🔥🔥', 5: 'Unstoppable! ⚡', 6: 'Legendary! ⭐' };
      const msg = msgs[n] || (n >= 7 ? '🤯 Genius!' : null);
      if (!msg) return;
      const pop = document.createElement('div');
      pop.className = 'streak-popup'; pop.textContent = msg;
      document.body.appendChild(pop);
      setTimeout(() => pop.remove(), 900);
    }

    function renderQuestion(idx) {
      if (!arena) return;
      const q = questions[idx];
      const shuffled = shuffle(q.opts.map((o, i) => ({ text: o, origIdx: i })));
      const correctShuffledIdx = shuffled.findIndex(o => o.origIdx === q.ans);
      const letters = ['A', 'B', 'C', 'D'];

      document.querySelectorAll('.qpill').forEach((p, i) => p.classList.toggle('active', i === idx));

      arena.innerHTML = '';
      const card = document.createElement('div');
      card.className = `quiz-card ${q.diff}`;
      // Animate card in
      card.style.animation = 'none';
      void card.offsetWidth;
      card.style.animation = '';

      const meta = document.createElement('div');
      meta.className = 'quiz-card-meta';
      meta.innerHTML = `<span class="quiz-q-num">Q${idx + 1} of ${questions.length}</span>
        <span class="quiz-diff-badge ${q.diff}">${q.diff}</span>
        <span class="quiz-cat-badge">${q.cat}</span>`;

      const qText = document.createElement('div');
      qText.className = 'quiz-question'; qText.innerHTML = q.q;

      const grid = document.createElement('div');
      grid.className = 'quiz-options';

      shuffled.forEach((opt, oi) => {
        const btn = document.createElement('div');
        btn.className = 'quiz-opt';
        btn.setAttribute('data-letter', letters[oi]);
        btn.innerHTML = `<span class="quiz-opt-letter">${letters[oi]}</span><span class="quiz-opt-text">${opt.text}</span>`;
        btn.addEventListener('click', e => {
          if (btn.classList.contains('locked')) return;

          // Ripple
          const ripple = document.createElement('span'); ripple.className = 'ripple';
          const rect = btn.getBoundingClientRect(), size = Math.max(rect.width, rect.height);
          ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size / 2}px;top:${e.clientY - rect.top - size / 2}px`;
          btn.appendChild(ripple); setTimeout(() => ripple.remove(), 600);

          btn.classList.add('selecting');
          grid.querySelectorAll('.quiz-opt').forEach(b => b.classList.add('locked'));

          setTimeout(() => {
            btn.classList.remove('selecting');
            const isCorrect = (oi === correctShuffledIdx);

            if (isCorrect) {
              btn.classList.add('correct');
              correctCount++; streak++; if (streak > maxStreak) maxStreak = streak;
              bumpScore('quiz-correct', 'correct-bump');
              bumpScore('quiz-streak', 'correct-bump');
              const pill = document.getElementById(`qpill-${idx}`);
              if (pill) { pill.classList.remove('active'); pill.classList.add('correct'); }
              showStreakPopup(streak);
            } else {
              btn.classList.add('wrong');
              grid.querySelectorAll('.quiz-opt')[correctShuffledIdx].classList.add('reveal-correct');
              wrongCount++; streak = 0;
              bumpScore('quiz-wrong-count', 'wrong-bump');
              bumpScore('quiz-streak', 'wrong-bump');
              const pill = document.getElementById(`qpill-${idx}`);
              if (pill) { pill.classList.remove('active'); pill.classList.add('wrong'); }
              mistakes.push({ q: q.q, yourAns: opt.text, correctAns: q.opts[q.ans], exp: q.exp, diff: q.diff, cat: q.cat });
            }

            updateScores();

            // Explanation
            const exp = document.createElement('div');
            exp.className = `quiz-explanation ${isCorrect ? 'correct-exp' : 'wrong-exp'}`;
            exp.innerHTML = `<span class="quiz-exp-icon">${isCorrect ? '✓' : '✗'}</span>${q.exp}`;
            card.appendChild(exp);

            // Next btn
            const nextBtn = document.createElement('button');
            nextBtn.className = 'quiz-next-btn';
            const isLast = idx === questions.length - 1;
            nextBtn.textContent = isLast ? '⭐ See Results' : 'Next Question →';
            nextBtn.addEventListener('click', () => {
              if (isLast) showResults();
              else { current = idx + 1; renderQuestion(current); updateScores(); }
            });
            card.appendChild(nextBtn);
          }, 220);
        });
        grid.appendChild(btn);
      });

      card.appendChild(meta); card.appendChild(qText); card.appendChild(grid);
      arena.appendChild(card);
    }

    function showResults() {
      if (!arena) return;
      arena.innerHTML = '';
      const pct = correctCount / questions.length;

      // Grade thresholds
      let grade, emoji, color, headline, msg, confettiColor;
      if (pct === 1) { grade = 'S'; emoji = '🏆'; color = 'var(--cyan)'; headline = 'Perfect!'; confettiColor = '#00e5ff'; msg = 'Flawless run. You know your PDAs inside out — every question, every nuance.'; }
      else if (pct >= 0.83) { grade = 'A'; emoji = '🎯'; color = 'var(--green)'; headline = 'Excellent!'; confettiColor = '#00ff88'; msg = 'Outstanding work. One or two edges slipped through — nearly perfect.'; }
      else if (pct >= 0.67) { grade = 'B'; emoji = '⭐'; color = 'var(--cyan)'; headline = 'Great work!'; confettiColor = '#00e5ff'; msg = 'Strong understanding. Review the mistakes below to sharpen the last details.'; }
      else if (pct >= 0.5) { grade = 'C'; emoji = '📚'; color = 'var(--amber)'; headline = 'Good effort!'; confettiColor = '#ff9500'; msg = 'Halfway there! A few tricky concepts to revisit — check the Theory tab.'; }
      else { grade = 'D'; emoji = '🔄'; color = 'var(--red)'; headline = 'Keep going!'; confettiColor = '#ff3860'; msg = 'Theory is tough. Hit the Theory tab, explore examples, then try again!'; }

      // Confetti burst for high scores
      if (pct >= 0.67) launchConfetti(confettiColor);

      // Build result card
      const res = document.createElement('div');
      res.className = 'quiz-results';

      // Grade circle
      const gradeCircle = document.createElement('div');
      gradeCircle.className = 'qr-grade-circle';
      gradeCircle.style.cssText = `--grade-color:${color};`;
      gradeCircle.innerHTML = `<span class="qr-grade-letter">${grade}</span><span class="qr-grade-emoji">${emoji}</span>`;

      // Score fraction
      const scoreFrac = document.createElement('div');
      scoreFrac.className = 'qr-score-frac';
      scoreFrac.innerHTML = `<span class="qr-score-num" style="color:${color}">${correctCount}</span><span class="qr-score-sep">/</span><span class="qr-score-denom">${questions.length}</span>`;

      // Score bar
      const barWrap = document.createElement('div');
      barWrap.className = 'qr-bar-wrap';
      const bar = document.createElement('div');
      bar.className = 'qr-bar';
      bar.style.cssText = `--bar-color:${color}; width:0%;`;
      barWrap.appendChild(bar);
      setTimeout(() => { bar.style.width = Math.round(pct * 100) + '%'; }, 80);

      const headlineEl = document.createElement('div');
      headlineEl.className = 'qr-headline'; headlineEl.textContent = headline;

      const msgEl = document.createElement('div');
      msgEl.className = 'qr-msg'; msgEl.textContent = msg;

      const statsRow = document.createElement('div');
      statsRow.className = 'qr-stats-row';
      statsRow.innerHTML = `
        <div class="qr-stat"><span class="qr-stat-num" style="color:var(--green)">${correctCount}</span><span class="qr-stat-lbl">correct</span></div>
        <div class="qr-stat"><span class="qr-stat-num" style="color:var(--red)">${wrongCount}</span><span class="qr-stat-lbl">wrong</span></div>
        <div class="qr-stat"><span class="qr-stat-num" style="color:var(--amber)">${maxStreak}🔥</span><span class="qr-stat-lbl">best streak</span></div>
        <div class="qr-stat"><span class="qr-stat-num">${questions.length}</span><span class="qr-stat-lbl">questions</span></div>
      `;

      // Diff breakdown
      const diffBreak = document.createElement('div');
      diffBreak.className = 'qr-diff-breakdown';
      ['easy', 'medium', 'hard'].forEach(d => {
        const qd = questions.filter(q => q.diff === d);
        const cd = mistakes.filter(m => m.diff === d).length;
        const correct = qd.length - cd;
        if (!qd.length) return;
        const pctD = correct / qd.length;
        const bar2 = document.createElement('div');
        bar2.className = 'qr-diff-row';
        bar2.innerHTML = `
          <span class="quiz-diff-badge ${d}" style="min-width:52px;">${d}</span>
          <div class="qr-diff-bar-wrap"><div class="qr-diff-bar" style="width:${Math.round(pctD * 100)}%;background:${d === 'easy' ? 'var(--green)' : d === 'medium' ? 'var(--amber)' : 'var(--red)'};"></div></div>
          <span class="qr-diff-fraction">${correct}/${qd.length}</span>
        `;
        diffBreak.appendChild(bar2);
      });

      res.appendChild(gradeCircle);
      res.appendChild(scoreFrac);
      res.appendChild(barWrap);
      res.appendChild(headlineEl);
      res.appendChild(msgEl);
      res.appendChild(statsRow);
      res.appendChild(diffBreak);
      arena.appendChild(res);

      if (progBar) progBar.style.setProperty('--pct', '100%');
      if (footer) footer.style.display = 'flex';
      if (reviewBtn) reviewBtn.style.display = mistakes.length ? '' : 'none';
    }

    function launchConfetti(color) {
      const colors = [color, '#ffffff', color + 'aa', '#ffff88'];
      for (let i = 0; i < 40; i++) {
        const c = document.createElement('div');
        c.className = 'confetti-piece';
        c.style.cssText = `
          position:fixed; pointer-events:none; z-index:9999;
          width:${6 + Math.random() * 6}px; height:${6 + Math.random() * 10}px;
          background:${colors[Math.floor(Math.random() * colors.length)]};
          border-radius:${Math.random() > 0.5 ? '50%' : '2px'};
          left:${10 + Math.random() * 80}vw; top:-12px;
          animation: confettiFall ${1.2 + Math.random() * 1.4}s ease-in forwards;
          animation-delay:${Math.random() * 0.6}s;
          transform: rotate(${Math.random() * 360}deg);
        `;
        document.body.appendChild(c);
        setTimeout(() => c.remove(), 3000);
      }
    }

    function showReview() {
      let panel = document.getElementById('quiz-review-panel-el');
      if (panel) { panel.remove(); reviewBtn.textContent = '📋 Review Mistakes'; return; }
      reviewBtn.textContent = '✕ Close Review';

      panel = document.createElement('div');
      panel.id = 'quiz-review-panel-el';
      panel.className = 'quiz-review-panel';

      const title = document.createElement('div');
      title.className = 'quiz-review-title';
      title.innerHTML = `<span>📋 Mistakes (${mistakes.length})</span><span class="qr-review-hint">Study these — they'll come back!</span>`;
      panel.appendChild(title);

      mistakes.forEach((m, i) => {
        const item = document.createElement('div');
        item.className = 'quiz-mistake-item';
        item.style.animationDelay = `${i * 0.07}s`;
        item.innerHTML = `
          <div class="qmi-header">
            <span class="quiz-diff-badge ${m.diff}">${m.diff}</span>
            <span class="quiz-cat-badge">${m.cat}</span>
          </div>
          <div class="quiz-mi-q">${m.q}</div>
          <div class="qmi-ans-row">
            <div class="quiz-mi-yours"><span class="qmi-icon wrong">✗</span>${m.yourAns}</div>
            <div class="qmi-arrow">→</div>
            <div class="quiz-mi-correct"><span class="qmi-icon correct">✓</span>${m.correctAns}</div>
          </div>
          <div class="quiz-mi-exp"><span class="qmi-exp-tag">Explanation</span>${m.exp}</div>
        `;
        panel.appendChild(item);
      });

      document.querySelector('.quiz-results')?.appendChild(panel);
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    if (restartBtn) restartBtn.addEventListener('click', startQuiz);
    if (reviewBtn) reviewBtn.addEventListener('click', showReview);

    document.querySelector('.nav-tab[data-tab="quiz"]')?.addEventListener('click', () => {
      if (questions.length === 0) startQuiz();
    });

    // ── VFX Toggle Global Wiring ──────────────────────────────────────────────
    (function wireVfx() {
      const toggles = [
        document.getElementById('toggle-visuals'),
        document.getElementById('custom-toggle-visuals')
      ];

      const stored = localStorage.getItem('pda_vfx_enabled');
      let vfxActive = stored === null ? true : (stored === 'true');

      const updateEngines = (val) => {
        vfxActive = val;
        localStorage.setItem('pda_vfx_enabled', val);

        const engines = [window._simEngine, window._customEngine, window._rlEngine];
        engines.forEach(eng => {
          if (eng && eng.renderer) {
            eng.renderer.vfxEnabled = val;
          }
        });

        toggles.forEach(t => { if (t) t.checked = val; });
      };

      toggles.forEach(t => {
        t?.addEventListener('change', (e) => updateEngines(e.target.checked));
      });

      // Initial sync
      setTimeout(() => updateEngines(vfxActive), 100);
    })();

    startQuiz();
  })();
});
