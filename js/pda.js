// ── PDA Engine ────────────────────────────────────────────────────────────────
class PDA {
  constructor() {
    this.states = {};
    this.transitions = [];
    this.startState = null;
    this._idCounter = 0;
    // Acceptance mode: 'finalState' | 'emptyStack'
    this.acceptanceMode = 'finalState';
    // Execution mode: 'auto' | 'dpda' | 'npda' (only enforced during execution display)
    this.executionMode = 'auto';
    this.reset();
  }

  // ── Configuration Hashing (for infinite loop detection) ──────────────
  _getConfigHash() {
    return `${this.currentState}|${this.inputHead}|${this.stack.join(',')}`;
  }

  addState(id, label, x, y, isStart = false, isAccept = false) {
    this.states[id] = { id, label, x, y, isStart, isAccept };
    if (isStart) this.startState = id;
    return this.states[id];
  }

  addTransition(from, to, input, stackTop, push) {
    const id = 't' + (this._idCounter++);
    const t = {
      id, from, to,
      input: input === '' ? 'ε' : input,
      stackTop: stackTop === '' ? 'ε' : stackTop,
      push: push === '' ? 'ε' : push
    };
    this.transitions.push(t);
    return t;
  }

  // ── DPDA / NPDA Detection ──────────────────────────────────────────────────
  detectType() {
    const states = Object.keys(this.states);
    for (const stateId of states) {
      const outgoing = this.transitions.filter(t => t.from === stateId);
      for (let i = 0; i < outgoing.length; i++) {
        for (let j = i + 1; j < outgoing.length; j++) {
          const a = outgoing[i], b = outgoing[j];
          // Input conflict: both transitions can fire on the same input symbol
          // ε-input means "fires without reading" — always conflicts with any other
          const inputConflict = a.input === b.input || a.input === 'ε' || b.input === 'ε';
          // Stack conflict: both transitions can fire with the same stack top.
          // ε stackTop means "don't pop / don't check top" which CAN match any top.
          // HOWEVER: if input symbols differ and are both non-ε, they won't both fire
          // at the same configuration — only flag if input also conflicts.
          const stackConflict = a.stackTop === b.stackTop || a.stackTop === 'ε' || b.stackTop === 'ε';
          if (inputConflict && stackConflict) return 'NPDA';
        }
      }
    }
    return 'DPDA';
  }

  effectiveType() {
    if (this.executionMode === 'dpda') return 'DPDA';
    if (this.executionMode === 'npda') return 'NPDA';
    return this.detectType();
  }

  reset() {
    this.currentState = this.startState;
    this.stack = ['$'];
    this.inputHead = 0;
    this.inputString = '';
    this.history = [];
    this.status = 'idle';
    this._seenConfigs = new Set();
  }

  load(str, options = {}) {
    this.reset();
    this.inputString = str;
    this.currentState = this.startState;
    this.status = 'running';
    this.midpoint = options.midpoint !== undefined ? options.midpoint : null;
    this._snap('init', null);
  }

  getSnapshot() {
    return {
      state: this.currentState,
      stack: [...this.stack],
      head: this.inputHead,
      status: this.status,
      midpoint: this.midpoint,
      inputString: this.inputString,
      history: this.history.map(h => ({ ...h, stack: [...h.stack] })),
      seenConfigs: new Set(this._seenConfigs)
    };
  }

  loadSnapshot(snap) {
    this.currentState = snap.state;
    this.stack = [...snap.stack];
    this.inputHead = snap.head;
    this.status = snap.status;
    if (snap.midpoint !== undefined) this.midpoint = snap.midpoint;
    if (snap.inputString !== undefined) this.inputString = snap.inputString;
    if (snap.history !== undefined) this.history = snap.history.map(h => ({ ...h, stack: [...h.stack] }));
    this._seenConfigs = new Set(snap.seenConfigs);
  }

  _snap(action, transition) {
    this.history.push({
      state: this.currentState,
      stack: [...this.stack],
      head: this.inputHead,
      action,
      transition,
      status: this.status,
      inputStr: this.inputString
    });
  }

  _applicable() {
    const curCh = this.inputHead < this.inputString.length ? this.inputString[this.inputHead] : null;
    const stackTp = this.stack.length ? this.stack[this.stack.length - 1] : null;
    return this.transitions.filter(t => {
      if (t.from !== this.currentState) return false;
      const inOk = t.input === 'ε' || t.input === curCh;
      const stOk = t.stackTop === 'ε' || t.stackTop === stackTp;
      return inOk && stOk;
    });
  }

  _checkAcceptance() {
    const done = this.inputHead >= this.inputString.length;
    if (!done) return false;
    if (this.acceptanceMode === 'emptyStack') {
      // Pure empty-stack semantics: input exhausted AND stack completely empty.
      // No accept-state check — the empty-stack PDAs are engineered so the stack
      // drains to [] on exactly the accepted strings. The isAccept flag is ignored
      // in this mode (empty-stack PDAs typically have no dedicated accept states).
      return this.stack.length === 0;
    }
    return !!this.states[this.currentState]?.isAccept;
  }

  // Returns all currently applicable transitions
  getOptions() {
    if (this.status !== 'running') return [];
    return this._applicable();
  }

  step(forcedTransitionId = null) {
    if (this.status !== 'running') return null;
    const opts = this._applicable();

    if (!opts.length) {
      if (this._checkAcceptance()) {
        this.status = 'accepted';
        this._snap('accept', null);
      } else {
        this.status = 'rejected';
        this._snap('reject', null);
      }
      return this.history[this.history.length - 1];
    }

    const cfgHash = this._getConfigHash();
    if (this._seenConfigs.has(cfgHash)) {
      // This exact (state, head, stack) config was visited before via an ε-chain
      // with no input consumed — genuine infinite loop. Reject.
      this.status = 'rejected';
      this._snap('reject', null);
      return this.history[this.history.length - 1];
    }

    let t;
    if (forcedTransitionId) {
      t = opts.find(o => o.id === forcedTransitionId);
      if (!t) return null; // Should not happen if UI is synced
    } else {
      if (this.midpoint !== undefined && this.midpoint !== null) {
        const atMid = this.inputHead === this.midpoint;
        const consuming = opts.filter(o => o.input !== 'ε');
        const epsilons = opts.filter(o => o.input === 'ε');
        if (atMid && epsilons.length) { t = epsilons[0]; }
        else { t = consuming.length ? consuming[0] : epsilons[0]; }
      } else {
        const consuming = opts.filter(o => o.input !== 'ε');
        t = consuming.length ? consuming[0] : opts[0];
      }
    }

    if (t.input !== 'ε') {
      this.inputHead++;
      this._seenConfigs.clear(); // Progress made! Cleared tracker.
    } else {
      this._seenConfigs.add(cfgHash); // Epsilon transition, log config
    }

    if (t.stackTop !== 'ε') this.stack.pop();
    if (t.push !== 'ε') { t.push.split('').reverse().forEach(s => this.stack.push(s)); }

    this.currentState = t.to;

    // ── emptyStack auto-drain ──────────────────────────────────────────────
    // In emptyStack mode the '$' sentinel is popped automatically once input
    // is exhausted and only the sentinel remains, turning the stack truly empty.
    // This fires regardless of accept-state flags — empty-stack PDAs don't use
    // dedicated accept states; the drain IS the acceptance signal.
    if (this.acceptanceMode === 'emptyStack'
        && this.inputHead >= this.inputString.length
        && this.stack.length === 1
        && this.stack[0] === '$') {
      this.stack.pop(); // drain sentinel
    }

    if (this._checkAcceptance()) {
      this.status = 'accepted';
    } else if (this.inputHead >= this.inputString.length && !this._applicable().length) {
      this.status = 'rejected';
    }

    let action = 'move';
    if (t.push !== 'ε' && t.stackTop === 'ε') action = 'push';
    else if (t.push === 'ε' && t.stackTop !== 'ε') action = 'pop';
    else if (t.push !== 'ε' && t.stackTop !== 'ε') action = 'replace';

    this._snap(action, t);
    return this.history[this.history.length - 1];
  }

  stepBack() {
    if (this.history.length <= 1) return null;
    this.history.pop();
    const prev = this.history[this.history.length - 1];
    this.currentState = prev.state;
    this.stack = [...prev.stack];
    this.inputHead = prev.head;
    this.status = 'running'; // always resume as running so next step works
    this.inputString = prev.inputStr;
    this._seenConfigs = new Set(); // clear loop detector — we rewound, fresh start
    return prev;
  }

  clear() {
    // Preserve user-selected modes across rebuilds — only reset structural data.
    const savedAcceptMode = this.acceptanceMode;
    const savedExecMode = this.executionMode;
    this.states = {};
    this.transitions = [];
    this.startState = null;
    this._idCounter = 0;
    this.acceptanceMode = savedAcceptMode;
    this.executionMode = savedExecMode;
    this.reset();
  }
}
window.PDA = PDA;
