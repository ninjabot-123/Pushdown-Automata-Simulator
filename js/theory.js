/**
 * Theory Tab Interactive Components
 * Logic for: Build-a-Tuple, δ Anatomy, Pumping Lemma Stress-Test, and Closure Lab
 */

(function initTheoryInteractivity() {
  document.addEventListener('DOMContentLoaded', () => {

    // ── 1. Build-a-Tuple Game ───────────────────────────────────────────────
    const slots = document.querySelectorAll('.th-slot');
    const pills = document.querySelectorAll('.th-pill');
    const resetBtn = document.getElementById('th-tuple-reset');
    const revealBtn = document.getElementById('th-tuple-reveal');
    const theorySection = document.getElementById('th-tuple-theory');
    let currentSlotIdx = 0;

    function showTheory() {
      if (theorySection) {
        theorySection.style.display = 'block';
      }
    }

    pills.forEach(pill => {
      pill.addEventListener('click', () => {
        if (currentSlotIdx >= slots.length) return;

        const expected = slots[currentSlotIdx].dataset.ans;
        const actual = pill.dataset.sym;

        if (actual === expected) {
          slots[currentSlotIdx].textContent = actual;
          slots[currentSlotIdx].classList.add('filled');
          pill.classList.add('used');
          currentSlotIdx++;

          // Success check
          if (currentSlotIdx === slots.length) {
            slots.forEach(s => s.style.boxShadow = '0 0 20px var(--green)');
            showTheory();
            setTimeout(() => {
              slots.forEach(s => s.style.boxShadow = '');
            }, 2000);
          }
        } else {
          // Error shake
          pill.style.background = 'var(--red)';
          setTimeout(() => { pill.style.background = ''; }, 400);
        }
      });
    });

    if (resetBtn) resetBtn.addEventListener('click', () => {
      slots.forEach(s => { s.textContent = '?'; s.classList.remove('filled'); s.style.boxShadow = ''; });
      pills.forEach(p => p.classList.remove('used'));
      if (theorySection) theorySection.style.display = 'none';
      currentSlotIdx = 0;
    });

    if (revealBtn) revealBtn.addEventListener('click', () => {
      slots.forEach(s => {
        s.textContent = s.dataset.ans;
        s.classList.add('filled');
        s.style.boxShadow = '0 0 15px var(--cyan)';
      });
      pills.forEach(p => p.classList.add('used'));
      showTheory();
      currentSlotIdx = slots.length;

      setTimeout(() => {
        slots.forEach(s => s.style.boxShadow = '');
      }, 1500);
    });


    // ── 2. δ Anatomy Interactive ───────────────────────────────────────────
    const anatomySpans = {
      'states': document.querySelectorAll('.th-a-state'),
      'input': document.querySelectorAll('.th-a-input'),
      'stack': document.querySelectorAll('.th-a-stack'),
      'push': document.querySelectorAll('.th-a-push')
    };
    const anatomyLabels = {
      'states': document.getElementById('th-al-states'),
      'input': document.getElementById('th-al-input'),
      'stack': document.getElementById('th-al-stack'),
      'push': document.getElementById('th-al-push')
    };

    function setHighlight(key, active) {
      if (anatomySpans[key]) {
        anatomySpans[key].forEach(s => s.classList.toggle('th-a-hl-active', active));
      }
      if (anatomyLabels[key]) {
        anatomyLabels[key].classList.toggle('active', active);
      }
    }

    Object.keys(anatomySpans).forEach(key => {
      anatomySpans[key].forEach(span => {
        span.addEventListener('mouseenter', () => setHighlight(key, true));
        span.addEventListener('mouseleave', () => setHighlight(key, false));
      });
      if (anatomyLabels[key]) {
        anatomyLabels[key].addEventListener('mouseenter', () => setHighlight(key, true));
        anatomyLabels[key].addEventListener('mouseleave', () => setHighlight(key, false));
      }
    });


    // ── 3. Pumping Lemma Stress-Test ────────────────────────────────────────
    const btnPump = document.getElementById('btn-pump-test');
    const pumpTape = document.getElementById('th-pump-tape');
    const pumpStack = document.getElementById('th-pump-stack');
    const pumpMsg = document.getElementById('th-pump-msg');

    if (btnPump) {
      btnPump.addEventListener('click', async () => {
        btnPump.disabled = true;
        pumpMsg.style.display = 'none';

        const string = "aaabbbccc";
        const steps = [
          { t: 'a', s: ['$'], head: 0, msg: "Reading 'a'..." },
          { t: 'a', s: ['$', 'A'], head: 1, msg: "Reading 'a', Pushing 'A'..." },
          { t: 'a', s: ['$', 'A', 'A'], head: 2, msg: "Reading 'a', Pushing 'A'..." },
          { t: 'b', s: ['$', 'A', 'A', 'A'], head: 3, msg: "Reading 'b', Popping 'A'..." },
          { t: 'b', s: ['$', 'A', 'A'], head: 4, msg: "Reading 'b', Popping 'A'..." },
          { t: 'b', s: ['$', 'A'], head: 5, msg: "Reading 'b', Popping 'A'..." },
          { t: 'c', s: ['$'], head: 6, msg: "Reading 'c'..." },
          { t: 'c', s: ['$'], head: 7, msg: "Reading 'c'...", effect: 'shake' },
          { t: 'c', s: ['$'], head: 8, msg: "CRITICAL FAILURE: No 'c' counter!", effect: 'break' }
        ];

        for (const step of steps) {
          // Render Tape
          pumpTape.innerHTML = '';
          string.split('').forEach((ch, i) => {
            const c = document.createElement('div');
            c.className = 'th-dt-cell' + (i === step.head ? ' head' : i < step.head ? ' consumed' : '');
            c.textContent = ch; pumpTape.appendChild(c);
          });

          // Render Stack with VFX animations
          const prevCells = Array.from(pumpStack.querySelectorAll('.th-ds-cell'));
          const prevLen = prevCells.length;
          const newLen = step.s.length;
          const isPop = newLen < prevLen;
          const isPush = newLen > prevLen;

          const renderPumpCells = () => {
            pumpStack.innerHTML = '';
            for (let i = step.s.length - 1; i >= 0; i--) {
              const c = document.createElement('div');
              const isNew = isPush && i === step.s.length - 1;
              c.className = 'th-ds-cell' + (i === 0 ? ' bottom' : '') + (isNew ? ' new-push vfx-block-drop' : '');
              c.textContent = step.s[i];
              pumpStack.appendChild(c);
            }
          };

          if (isPop && prevCells.length > 0) {
            const topEl = prevCells[0];
            if (topEl && !topEl.classList.contains('bottom')) {
              topEl.classList.add('vfx-block-shatter');
              prevCells.forEach(c => { if (c !== topEl) { c.classList.remove('vfx-block-boing'); void c.offsetWidth; c.classList.add('vfx-block-boing'); } });
              setTimeout(renderPumpCells, 300);
            } else { renderPumpCells(); }
          } else {
            renderPumpCells();
          }

          if (step.effect === 'shake') pumpStack.classList.add('shake');
          if (step.effect === 'break') pumpStack.classList.add('breaking');

          await new Promise(r => setTimeout(r, 600));
        }

        pumpMsg.innerHTML = "<strong>RESULT: REJECTED</strong><br>The single stack was 'spent' matching aⁿ to bⁿ. It cannot count the c's!";
        pumpMsg.style.display = 'block';
        btnPump.disabled = false;

        setTimeout(() => {
          pumpStack.classList.remove('shake', 'breaking');
        }, 2000);
      });
    }


    // ── 4. Closure Lab Mixer ────────────────────────────────────────────────
    const btnMix = document.getElementById('btn-cl-mix');
    const clRes = document.getElementById('th-cl-res');
    const clResTag = document.getElementById('th-cl-res-tag');
    const clResMsg = document.getElementById('th-cl-res-msg');

    if (btnMix) {
      btnMix.addEventListener('click', () => {
        const l1 = document.getElementById('th-cl-l1').value;
        const l2 = document.getElementById('th-cl-l2').value;
        const op = document.getElementById('th-cl-op').value;

        let res = "CFL";
        let msg = "";

        // Closure Logic
        if (op === 'union' || op === 'concat') {
          if (l1 === 'CFL' || l2 === 'CFL') { res = 'CFL'; msg = `Union/Concatenation of CFLs is always context-free.`; }
          else if (l1 === 'DCFL' || l2 === 'DCFL') { res = 'CFL'; msg = `DCFLs are not closed under union/concat, but they result in a CFL.`; }
          else { res = 'REG'; msg = `Regular languages are closed under union and concatenation.`; }
        } else if (op === 'intersect') {
          if (l1 === 'CFL' && l2 === 'CFL') { res = 'CSL'; msg = `✗ NOT CLOSED! Intersection of two CFLs can be Context-Sensitive (e.g. aⁿbⁿcⁿ).`; }
          else if ((l1 === 'CFL' && l2 === 'REG') || (l1 === 'REG' && l2 === 'CFL')) { res = 'CFL'; msg = `✓ Intersection of a CFL and a Regular language is always context-free.`; }
          else if (l1 === 'REG' && l2 === 'REG') { res = 'REG'; msg = `Regular languages are closed under intersection.`; }
          else { res = 'CFL'; msg = `Intersection here usually yields a CFL.`; }
        } else if (op === 'comp') {
          if (l1 === 'REG') { res = 'REG'; msg = `Regular languages are closed under complement.`; }
          else if (l1 === 'DCFL') { res = 'DCFL'; msg = `DCFLs (Deterministic CFLs) are uniquely closed under complement!`; }
          else { res = 'CSL'; msg = `✗ NOT CLOSED! General CFLs are not closed under complement.`; }
        }

        clResTag.textContent = res;
        clResMsg.innerHTML = msg;
        clResTag.style.background = res === 'CSL' ? 'var(--red)' : (res === 'REG' ? 'var(--green)' : 'var(--purple)');

        clRes.style.display = 'flex';
        // Reset animation
        clRes.style.animation = 'none';
        void clRes.offsetWidth;
        clRes.style.animation = 'clResIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both';
      });
    }

  });
})();
