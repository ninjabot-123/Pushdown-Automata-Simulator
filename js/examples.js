// ── Example PDAs ──────────────────────────────────────────────────────────────
// NOTE: States are added with x=0, y=0 — the CanvasRenderer applies
// circular layout automatically for 4+ states (or linear for ≤3).
//
// ONE build() method per example — same PDA structure for both acceptance modes.
// The engine handles the distinction:
//   • Final-State: accepts when currentState.isAccept and input exhausted.
//   • Empty-Stack:  accepts when stack=[] and input exhausted.
//                   The auto-drain in step() pops the sole '$' sentinel the moment
//                   input is exhausted and only '$' remains, so the PDA "finishes
//                   one step earlier" in empty-stack mode without needing a
//                   separate state diagram.  The dedicated accept state (e.g. q₃)
//                   is simply never reached in empty-stack mode — acceptance fires
//                   in q₂ after the sentinel drain, just as the custom-tab does.

const EXAMPLES = {

  anbn: {
    name: 'aⁿbⁿ Language',
    notation: 'L = { aⁿbⁿ | n ≥ 1 }',
    description: 'Pushes an A for every "a" read, then pops one A for every "b". Accepts when stack returns to bottom marker.',
    pdaType: 'DPDA',
    pdaTypeNote: 'Fully deterministic — no conflicting transitions at any configuration.',
    color: '#00e5ff',
    testCases: ['ab', 'aabb', 'aaabbb', 'aaaabbbb', 'aab', 'abb', 'ba', 'abab'],
    build(pda) {
      pda.addState('q0', 'q₀', 0, 0, true,  false);
      pda.addState('q1', 'q₁', 0, 0, false, false);
      pda.addState('q2', 'q₂', 0, 0, false, false);
      pda.addState('q3', 'q₃', 0, 0, false, true);
      pda.addTransition('q0', 'q1', '',  '$', '$');
      pda.addTransition('q1', 'q1', 'a', 'ε', 'A');
      pda.addTransition('q1', 'q2', 'b', 'A', 'ε');
      pda.addTransition('q2', 'q2', 'b', 'A', 'ε');
      pda.addTransition('q2', 'q3', '',  '$', '$');
    }
  },

  anb2n: {
    name: 'aⁿb²ⁿ Language',
    notation: 'L = { aⁿb²ⁿ | n ≥ 1 }',
    description: 'Pushes two B-markers for each "a", pops one per "b". Exactly twice as many b\'s as a\'s.',
    pdaType: 'DPDA',
    pdaTypeNote: 'Fully deterministic — unique transition at each configuration.',
    color: '#00ff88',
    testCases: ['abb', 'aabbbb', 'aaabbbbbb', 'ab', 'aabb', 'aaabbb', 'abbb'],
    build(pda) {
      pda.addState('q0', 'q₀', 0, 0, true,  false);
      pda.addState('q1', 'q₁', 0, 0, false, false);
      pda.addState('q2', 'q₂', 0, 0, false, false);
      pda.addState('q3', 'q₃', 0, 0, false, true);
      pda.addTransition('q0', 'q1', '',  '$', '$');
      pda.addTransition('q1', 'q1', 'a', 'ε', 'BB');
      pda.addTransition('q1', 'q2', 'b', 'B', 'ε');
      pda.addTransition('q2', 'q2', 'b', 'B', 'ε');
      pda.addTransition('q2', 'q3', '',  '$', '$');
    }
  },

  anb3n: {
    name: 'aⁿb³ⁿ Language',
    notation: 'L = { aⁿb³ⁿ | n ≥ 1 }',
    description: 'Pushes three C-markers per "a", pops one per "b". Exactly three times as many b\'s as a\'s.',
    pdaType: 'DPDA',
    pdaTypeNote: 'Fully deterministic — unique transition at each configuration.',
    color: '#ff6b6b',
    testCases: ['abbb', 'aabbbbbb', 'aaabbbbbbbbb', 'ab', 'abb', 'aabbb', 'abbbbb'],
    build(pda) {
      pda.addState('q0', 'q₀', 0, 0, true,  false);
      pda.addState('q1', 'q₁', 0, 0, false, false);
      pda.addState('q2', 'q₂', 0, 0, false, false);
      pda.addState('q3', 'q₃', 0, 0, false, true);
      pda.addTransition('q0', 'q1', '',  '$', '$');
      pda.addTransition('q1', 'q1', 'a', 'ε', 'CCC');
      pda.addTransition('q1', 'q2', 'b', 'C', 'ε');
      pda.addTransition('q2', 'q2', 'b', 'C', 'ε');
      pda.addTransition('q2', 'q3', '',  '$', '$');
    }
  },

  palindrome: {
    name: 'Palindromes',
    notation: 'L = { wwᴿ }  or  { wxwᴿ }',
    description: 'Even: pushes first half, pops to match reversed second half. Odd: also skips the centre character.',
    pdaType: 'NPDA',
    pdaTypeNote: 'NPDA required — the midpoint ε-transition is genuinely non-deterministic. No DPDA exists without a centre marker.',
    color: '#ff9500',
    defaultVariant: 'even',
    testCases: ['abba', 'abccba', 'baab', 'aa', 'aba', 'abcba', 'bab', 'abc'],
    variants: {
      even: {
        label: 'Even (wwᴿ)',
        notation: 'L = { wwᴿ | w ∈ {a,b,c}⁺ }',
        testCases: ['abba', 'abccba', 'baab', 'aa', 'cc', 'abab', 'aabb', 'cbbc'],
        useMidpoint: true,
        build(pda) {
          pda.addState('q0', 'q₀', 0, 0, true,  false);
          pda.addState('q1', 'q₁', 0, 0, false, false);
          pda.addState('q2', 'q₂', 0, 0, false, false);
          pda.addState('q3', 'q₃', 0, 0, false, true);
          pda.addTransition('q0', 'q1', '',  '$', '$');
          pda.addTransition('q1', 'q1', 'a', 'ε', 'A');
          pda.addTransition('q1', 'q1', 'b', 'ε', 'B');
          pda.addTransition('q1', 'q1', 'c', 'ε', 'C');
          pda.addTransition('q1', 'q2', '',  'ε', 'ε');
          pda.addTransition('q2', 'q2', 'a', 'A', 'ε');
          pda.addTransition('q2', 'q2', 'b', 'B', 'ε');
          pda.addTransition('q2', 'q2', 'c', 'C', 'ε');
          pda.addTransition('q2', 'q3', '',  '$', '$');
        }
      },
      odd: {
        label: 'Odd (wxwᴿ)',
        notation: 'L = { wxwᴿ | w ∈ {a,b,c}*, x ∈ {a,b,c} }',
        testCases: ['aba', 'abcba', 'bab', 'abc', 'c', 'b', 'cabac', 'aab'],
        useOddMidpoint: true,
        build(pda) {
          pda.addState('q0', 'q₀', 0, 0, true,  false);
          pda.addState('q1', 'q₁', 0, 0, false, false);
          pda.addState('q2', 'q₂', 0, 0, false, false);
          pda.addState('q3', 'q₃', 0, 0, false, false);
          pda.addState('q4', 'q₄', 0, 0, false, true);
          pda.addTransition('q0', 'q1', '',  '$', '$');
          pda.addTransition('q1', 'q1', 'a', 'ε', 'A');
          pda.addTransition('q1', 'q1', 'b', 'ε', 'B');
          pda.addTransition('q1', 'q1', 'c', 'ε', 'C');
          pda.addTransition('q1', 'q2', '',  'ε', 'ε');
          pda.addTransition('q2', 'q3', 'a', 'ε', 'ε');
          pda.addTransition('q2', 'q3', 'b', 'ε', 'ε');
          pda.addTransition('q2', 'q3', 'c', 'ε', 'ε');
          pda.addTransition('q3', 'q3', 'a', 'A', 'ε');
          pda.addTransition('q3', 'q3', 'b', 'B', 'ε');
          pda.addTransition('q3', 'q3', 'c', 'C', 'ε');
          pda.addTransition('q3', 'q4', '',  '$', '$');
        }
      }
    },
    build(pda, variant) {
      const v = variant || this.defaultVariant;
      this.variants[v].build(pda);
    }
  },

  ambiguous: {
    name: 'Ambiguous Grammar',
    notation: 'L = { aⁿbᵐ | n≠m }',
    description: "The number of a's ≠ number of b's. Non-deterministically guesses which side is larger — a canonical DPDA failure.",
    pdaType: 'NPDA',
    pdaTypeNote: "DPDA fails — must simultaneously explore \"more a's\" and \"more b's\" branches.",
    color: '#ff3860',
    testCases: ['ab', 'aab', 'abb', 'aaab', 'abbb', 'aabb', 'a', 'b'],
    build(pda) {
      pda.addState('q0',  'q₀',  0, 0, true,  false);
      pda.addState('q1',  'q₁',  0, 0, false, false);
      pda.addState('q2',  'q₂',  0, 0, false, false);
      pda.addState('q3a', 'q₃a', 0, 0, false, true);
      pda.addState('q4',  'q₄',  0, 0, false, false);
      pda.addState('q5',  'q₅',  0, 0, false, false);
      pda.addState('q3b', 'q₃b', 0, 0, false, true);

      pda.addTransition('q0',  'q1',  '', '$', '$');
      pda.addTransition('q0',  'q4',  '', '$', '$');

      // Branch 1: n > m
      pda.addTransition('q1',  'q1',  'a', 'ε', 'A');
      pda.addTransition('q1',  'q2',  'b', 'A', 'ε');
      pda.addTransition('q2',  'q2',  'b', 'A', 'ε');
      pda.addTransition('q1',  'q3a', '',  'A', 'A');
      pda.addTransition('q2',  'q3a', '',  'A', 'A');
      pda.addTransition('q3a', 'q3a', '',  'A', 'ε');

      // Branch 2: n < m
      pda.addTransition('q4',  'q4',  'a', 'ε', 'A');
      pda.addTransition('q4',  'q3b', 'b', '$', '$');
      pda.addTransition('q4',  'q5',  'b', 'A', 'ε');
      pda.addTransition('q5',  'q5',  'b', 'A', 'ε');
      pda.addTransition('q5',  'q3b', 'b', '$', '$');
      pda.addTransition('q3b', 'q3b', 'b', '$', '$');
    }
  },

  brackets: {
    name: 'Balanced Parentheses',
    notation: "L = { w ∈ {(,)}* | w is balanced }",
    description: "Each '(' pushes a marker P onto the stack; each ')' pops P. Accepts when all parens are matched and the stack returns to just the bottom marker.",
    pdaType: 'DPDA',
    pdaTypeNote: 'Pure DPDA — 2 states. q₀ is start and accept; q₁ handles active nesting. $ sentinel is never replaced, so when all P markers are popped the top becomes $ again.',
    color: '#c0a0ff',
    testCases: ['()', '(())', '()()', '((()))', '(()(()))', ')', '(()', '(()))'],
    build(pda) {
      pda.addState('q0', 'q₀', 0, 0, true,  true);
      pda.addState('q1', 'q₁', 0, 0, false, false);
      // q0 -> q1: handle the very first '(' or top-level '('
      pda.addTransition('q0', 'q1', '(', '$', 'P$');
      // q1 -> q1: handle nested '('
      pda.addTransition('q1', 'q1', '(', 'P', 'PP');
      // q1 -> q1: handle matching ')'
      pda.addTransition('q1', 'q1', ')', 'P', 'ε');
      // q1 -> q0: return to accept state when all nested matched
      pda.addTransition('q1', 'q0', 'ε', '$', '$');
    }
  },

  generated: {
    name: 'Generated Language',
    notation: 'L = { aⁿ bⁿ | n ≥ 1 }',
    description: 'Auto-generated. Use the Generator bar to set the multipliers and symbols.',
    pdaType: 'DPDA',
    pdaTypeNote: 'Always deterministic — push/pop counts fixed at generation time.',
    color: '#e040fb',
    testCases: ['ab', 'aabb', 'aaabbb'],
    _p: 1, _q: 1, _sym1: 'a', _sym2: 'b',
    build(pda) {
      const p  = this._p;
      const q  = this._q;
      const s1 = this._sym1;
      const s2 = this._sym2;
      const M  = 'M';

      pda.addState('q0', 'q₀', 0, 0, true, false);

      const pushChain = [];
      for (let i = 0; i < p; i++) {
        const sid = `qp${i}`;
        pda.addState(sid, p === 1 ? 'q₁' : `p${i}`, 0, 0, false, false);
        pushChain.push(sid);
      }
      pda.addTransition('q0', pushChain[0], '', '$', '$');
      for (let i = 0; i < p; i++) {
        pda.addTransition(pushChain[i], pushChain[(i + 1) % p], s1, 'ε', M.repeat(q));
      }

      const q1 = pushChain[0];

      if (p === 1) {
        pda.addState('q2', 'q₂', 0, 0, false, false);
        pda.addState('q3', 'q₃', 0, 0, false, true);
        pda.addTransition(q1, 'q2', s2, M, 'ε');
        pda.addTransition('q2', 'q2', s2, M, 'ε');
        pda.addTransition('q2', 'q3', '',  '$', '$');
      } else {
        const popChain = [];
        for (let i = 0; i < p - 1; i++) {
          const sid = `dp${i}`;
          pda.addState(sid, `d${i}`, 0, 0, false, false);
          popChain.push(sid);
        }
        pda.addState('qacc', 'qₐ', 0, 0, false, true);

        pda.addTransition(q1, popChain[0], s2, M, 'ε');
        for (let i = 0; i < popChain.length - 1; i++) {
          pda.addTransition(popChain[i], popChain[i + 1], '', M, 'ε');
        }
        pda.addTransition(popChain[popChain.length - 1], q1, '', M, 'ε');
        pda.addTransition(q1, 'qacc', '', '$', '$');
      }
    },
    generateTestCases() {
      const p = this._p, q = this._q;
      const s1 = this._sym1, s2 = this._sym2;
      const tc = [];
      for (let n = 1; n <= 4; n++) {
        tc.push(s1.repeat(p * n) + s2.repeat(q * n));
      }
      tc.push(s1.repeat(p) + s2.repeat(q + 1));
      tc.push(s1.repeat(p + 1) + s2.repeat(q));
      return tc;
    }
  },

  // ── Custom PDA ────────────────────────────────────────────────────────────
  custom: {
    name: 'Custom PDA',
    notation: 'User-defined',
    description: 'Define your own states, transitions and stack alphabet in the Custom tab.',
    pdaType: null,
    pdaTypeNote: 'Type auto-detected from your transitions when you run simulation.',
    color: '#bf5af2',
    testCases: [],
    isCustom: true,
    _states:      [],
    _transitions: [],
    build(pda) {
      this._states.forEach(s => {
        pda.addState(s.id, s.label, 0, 0, s.isStart, s.isAccept);
      });
      this._transitions.forEach(t => {
        pda.addTransition(t.from, t.to, t.input, t.stackTop, t.push);
      });
    }
  }
};

window.EXAMPLES = EXAMPLES;
