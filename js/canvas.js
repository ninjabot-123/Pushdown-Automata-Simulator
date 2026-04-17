// ── Canvas Renderer ───────────────────────────────────────────────────────────
class CanvasRenderer {
  constructor(canvas, pda) {
    this.canvas  = canvas;
    this.ctx     = canvas.getContext('2d');
    this.pda     = pda;

    // Current highlight (hot node / arc)
    this.activeState      = null;
    this.activeTransition = null;
    this.accentColor      = '#00e5ff';

    // Animation clock
    this._pulseT      = 0;
    this._trailOffset = 0;
    this._animId      = null;
    this._vfxT        = 0; // High-precision clock for VFX
    this.vfxEnabled   = true;
    this._particles   = []; // Active "data packet" particles
    this.hoverTransitionId = null;
    this._visitCounts = {};  // Frequency tracking for Heat Maps

    // Ripple effects on state entry
    this._ripples         = [];
    this._prevActiveState = null;

    // Progressive path
    this._visitedStates = [];      // [stateId, …]
    this._visitedTrans  = [];      // [transId | null, …]

    // Final result flash
    this._finalStatus  = null;     // 'accepted' | 'rejected' | null
    this._finalFlashT  = 0;

    // ── Zoom & Pan ────────────────────────────────────────────────────────────
    this._zoom    = 1.0;
    this._panX    = 0;
    this._panY    = 0;
    this._minZoom = 0.3;
    this._maxZoom = 2.5;
    this._isDragging  = false;
    this._dragStartX  = 0;
    this._dragStartY  = 0;
    this._dragPanX    = 0;
    this._dragPanY    = 0;

    // Ghost / Branching mode
    this._ghosts      = [];
    this._choiceModes = []; // transIds that are currently valid choices
    this.onGhostClick  = null;
    this.onChoiceClick = null;

    this._bindZoomPan();
    this._startLoop();
  }

  // ── Circular layout ─────────────────────────────────────────────────────────
  // Assigns state positions in a circle when there are 4+ states (0,0 placeholder).
  // Falls back to horizontal line for ≤3 states.
  applyLayout() {
    const states   = Object.values(this.pda.states);
    const n        = states.length;
    if (n === 0) return;

    const W  = this.canvas.width  || 900;
    const H  = this.canvas.height || 340;
    const cx = W / 2;
    const cy = H / 2;

    if (n <= 3) {
      // Horizontal line
      const spacing = Math.min(260, (W - 160) / Math.max(n - 1, 1));
      const totalW  = spacing * (n - 1);
      const startX  = cx - totalW / 2;
      states.forEach((s, i) => {
        s.x = startX + i * spacing;
        s.y = cy;
      });
    } else {
      // Circular: start at top (−π/2), go clockwise
      // Radius scales with state count so labels don't collide — slightly larger for breathing room
      const r = Math.min(cx - 70, cy - 60, 50 * n + 30);
      const startAngle = -Math.PI / 2;
      states.forEach((s, i) => {
        const angle = startAngle + (2 * Math.PI * i) / n;
        s.x = Math.round(cx + r * Math.cos(angle));
        s.y = Math.round(cy + r * Math.sin(angle));
      });
    }
  }



  // ── Public API ──────────────────────────────────────────────────────────────
  setAccent(color) { this.accentColor = color; }

  highlight(stateId, transId) {
    if (stateId !== this._prevActiveState && stateId && this.pda.states[stateId]) {
      const s = this.pda.states[stateId];
      const rippleColor = this.accentColor;
      
      this._ripples.push({ 
        x: s.x, y: s.y, r: 34, 
        maxR: this.vfxEnabled ? 120 : 95, 
        alpha: 0.8, 
        color: rippleColor,
        isShockwave: this.vfxEnabled && this.pda.states[stateId].isAccept
      });
      this._prevActiveState = stateId;
    }
    this.activeState      = stateId;
    this.activeTransition = transId;
    this._finalStatus     = null;

    if (stateId) this._visitCounts[stateId] = (this._visitCounts[stateId] || 0) + 1;
    if (transId) this._visitCounts[transId] = (this._visitCounts[transId] || 0) + 1;

    if (this.vfxEnabled && transId) {
      this._spawnParticle(transId);
    }
  }

  _spawnParticle(transId) {
    const t = this.pda.transitions.find(tr => tr.id === transId);
    if (!t) return;
    
    this._particles.push({
      transId,
      t: 0,
      speed: 0.02 + Math.random() * 0.015,
      color: this.accentColor
    });
  }

  _drawParticles() {
    this._particles.forEach((p, i) => {
      p.t += p.speed;
      if (p.t >= 1) {
        this._particles.splice(i, 1);
        return;
      }
      
      const trans = this.pda.transitions.find(tr => tr.id === p.transId);
      if (!trans) return;
      
      const from = this.pda.states[trans.from];
      const to = this.pda.states[trans.to];
      if (!from || !to) return;
      
      let pos = { x: 0, y: 0 };
      if (trans.from === trans.to) {
          // Loop geometry
          const r = 34;
          const nx = from.nx || 0, ny = from.ny || 0;
          const loopR = 20;
          const loopX = from.x + nx * (r + loopR + 2);
          const loopY = from.y + ny * (r + loopR + 2);
          
          // Approximating looping path as a circle
          const angleStart = Math.atan2(ny, nx) - Math.PI * 0.8;
          const angle = angleStart + p.t * Math.PI * 1.6;
          pos.x = loopX + Math.cos(angle) * loopR;
          pos.y = loopY + Math.sin(angle) * loopR;
      } else {
          // Quadratic bezier geometry
          const curve = trans._curve || 0;
          const dx = to.x - from.x, dy = to.y - from.y;
          const d  = Math.sqrt(dx*dx + dy*dy);
          const ux = dx/d, uy = dy/d;
          const r  = 35;
          const sx = from.x + ux*r, sy = from.y + uy*r;
          const ex = to.x   - ux*r, ey = to.y   - uy*r;
          const mx = (sx+ex)/2 - uy*curve, my = (sy+ey)/2 + ux*curve;
          
          const mt = 1 - p.t;
          pos.x = mt*mt*sx + 2*mt*p.t*mx + p.t*p.t*ex;
          pos.y = mt*mt*sy + 2*mt*p.t*my + p.t*p.t*ey;
      }
      
      this.ctx.beginPath();
      this.ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
      this.ctx.fillStyle = p.color;
      this.ctx.shadowBlur = 12;
      this.ctx.shadowColor = p.color;
      this.ctx.fill();
      this.ctx.shadowBlur = 0;
    });
  }

  clearHighlight() {
    this.activeState      = null;
    this.activeTransition = null;
    this._prevActiveState = null;
  }

  /** Record one step into the progressive path. */
  addToPath(stateId, transId) {
    this._visitedStates.push(stateId);
    this._visitedTrans.push(transId);
  }

  /** Wipe the progressive path (on load / reset). */
  clearPath() {
    this._visitedStates = [];
    this._visitedTrans  = [];
    this._finalStatus   = null;
    this._finalFlashT   = 0;
  }

  /** Called when the simulation ends. */
  setFinalStatus(status) {
    this._finalStatus = status;   // 'accepted' | 'rejected'
    this._finalFlashT = 0;
  }

  // ── Zoom / Pan ──────────────────────────────────────────────────────────────
  _bindZoomPan() {
    const c = this.canvas;

    c.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      this._applyZoom(factor, e.offsetX, e.offsetY);
    }, { passive: false });

    c.addEventListener('mousedown', e => {
      if (e.button !== 0) return;

      // ── Check for choice clicks FIRST, before drag starts ──────────────────
      if (this._choiceModes.length > 0 && this.onChoiceClick) {
        const rect = this.canvas.getBoundingClientRect();
        const cx = (e.clientX - rect.left - this._panX) / this._zoom;
        const cy = (e.clientY - rect.top  - this._panY) / this._zoom;
        for (const t of this.pda.transitions) {
          if (!this._choiceModes.includes(t.id)) continue;
          const lx = t._lx || 0;
          const ly = t._ly || 0;
          const dist = Math.sqrt((cx - lx)**2 + (cy - ly)**2);
          if (dist < 45) { this.onChoiceClick(t.id); return; }
        }
      }

      this._isDragging = true;
      this._dragStartX = e.clientX;
      this._dragStartY = e.clientY;
      this._dragPanX   = this._panX;
      this._dragPanY   = this._panY;
      c.style.cursor   = 'grabbing';
    });
    window.addEventListener('mousemove', e => {
      if (!this._isDragging) return;
      this._panX = this._dragPanX + (e.clientX - this._dragStartX);
      this._panY = this._dragPanY + (e.clientY - this._dragStartY);
    });
    window.addEventListener('mouseup', () => {
      this._isDragging = false;
      c.style.cursor   = 'default';
    });

    // Touch pinch-zoom
    let lastDist = null;
    c.addEventListener('touchstart', e => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        lastDist = Math.sqrt(dx*dx + dy*dy);
      }
    });
    c.addEventListener('touchmove', e => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (lastDist) {
          const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
          const rect = this.canvas.getBoundingClientRect();
          this._applyZoom(dist / lastDist, cx - rect.left, cy - rect.top);
        }
        lastDist = dist;
      }
    }, { passive: false });
    c.addEventListener('touchend', () => { lastDist = null; });

    // ── CLICK HANDLER ──
    c.addEventListener('click', e => {
      if (this._isDragging && (Math.abs(e.clientX - this._dragStartX) > 5 || Math.abs(e.clientY - this._dragStartY) > 5)) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left - this._panX) / this._zoom;
      const y = (e.clientY - rect.top  - this._panY) / this._zoom;

      // 1. Check for choices (transitions)
      if (this._choiceModes.length > 0 && this.onChoiceClick) {
         for (const t of this.pda.transitions) {
           if (!this._choiceModes.includes(t.id)) continue;
           
           const lx = t._lx || 0;
           const ly = t._ly || 0;
           
           const dist = Math.sqrt((x - lx)**2 + (y - ly)**2);
           if (dist < 45) { this.onChoiceClick(t.id); return; }
         }
      }

      // 2. Check for Ghost clicks (jump to state)
      if (this._ghosts.length > 0 && this.onGhostClick) {
        for (const g of this._ghosts) {
          const s = this.pda.states[g.snap.state];
          const dist = Math.sqrt((x - s.x)**2 + (y - s.y)**2);
          if (dist < 45) { this.onGhostClick(g.snap); return; }
        }
      }
    });
  }

  _applyZoom(factor, cx, cy) {
    const newZoom = Math.min(this._maxZoom, Math.max(this._minZoom, this._zoom * factor));
    const scale   = newZoom / this._zoom;
    this._panX    = cx + (this._panX - cx) * scale;
    this._panY    = cy + (this._panY - cy) * scale;
    this._zoom    = newZoom;
    if (window._zoomDisplay) {
      window._zoomDisplay.textContent = Math.round(this._zoom * 100) + '%';
    }
  }

  zoomIn()    { this._applyZoom(1.2, this.canvas.width/2, this.canvas.height/2); }
  zoomOut()   { this._applyZoom(0.83, this.canvas.width/2, this.canvas.height/2); }
  zoomReset() {
    this._zoom = 1.0; this._panX = 0; this._panY = 0;
    if (window._zoomDisplay) window._zoomDisplay.textContent = '100%';
  }

  resize() {
    const p = this.canvas.parentElement;
    this.canvas.width  = p.clientWidth;
    this.canvas.height = p.clientHeight || 340;
    this.applyLayout();
  }

  // ── Animation loop ──────────────────────────────────────────────────────────
  _startLoop() {
    const loop = (time) => {
      this._vfxT = time; // Use performance.now() time for smooth calc
      
      // VFX Hover Pulse: Frequent particles on hover
      if (this.vfxEnabled && this.hoverTransitionId && Math.random() < 0.15) {
        this._spawnParticle(this.hoverTransitionId);
      }
      
      this.render();
      this._animId = requestAnimationFrame(loop);
    };
    this._animId = requestAnimationFrame(loop);
  }

  _drawStartBeacon(s) {
    if (!s) return;
    const t = this._vfxT * 0.002;
    const rBase = 34;
    
    for (let i = 0; i < 2; i++) {
      const p = (t + i * 0.5) % 1; // progress 0-1
      const r = rBase + p * 40;
      const alpha = (1 - p) * 0.4;
      
      this.ctx.beginPath();
      this.ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      this.ctx.strokeStyle = `rgba(0, 229, 255, ${alpha})`;
      this.ctx.lineWidth = 1;
      this.ctx.stroke();
    }
  }

  _drawRipples() {
    this._ripples.forEach((rip, i) => {
      rip.r += (rip.isShockwave ? 3.5 : 2.0);
      rip.alpha -= (rip.isShockwave ? 0.015 : 0.025);
      if (rip.alpha <= 0) {
        this._ripples.splice(i, 1);
        return;
      }
      this.ctx.beginPath();
      this.ctx.arc(rip.x, rip.y, rip.r, 0, Math.PI * 2);
      this.ctx.strokeStyle = rip.color + Math.floor(rip.alpha * 255).toString(16).padStart(2, '0');
      this.ctx.lineWidth = rip.isShockwave ? 4 : 2;
      this.ctx.stroke();
      
      if (rip.isShockwave) {
          // Inner ring for shockwave
          this.ctx.beginPath();
          this.ctx.arc(rip.x, rip.y, rip.r * 0.8, 0, Math.PI * 2);
          this.ctx.stroke();
      }
    });
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  render() {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    this._drawGrid(W, H);
    // Re-apply layout every frame so it adapts to panel resize immediately
    if (Object.keys(this.pda.states).length > 0) this.applyLayout();

    ctx.save();
    ctx.translate(this._panX, this._panY);
    ctx.scale(this._zoom, this._zoom);

    this._drawGhostMarkers();
    this._drawTransitions();
    this._drawStates();

    // 3. VFX Layer: Start Beacon
    if (this.vfxEnabled && this.pda.startState) {
      this._drawStartBeacon(this.pda.states[this.pda.startState]);
    }

    // 4. Draw Ripples
    this._drawRipples();

    // 5. VFX Layer: Particles
    if (this.vfxEnabled) {
      this._drawParticles();
    }

    ctx.restore();
  }

  setGhosts(ghosts) { this._ghosts = ghosts; }
  setChoiceModes(ids) { this._choiceModes = ids; }

  _drawGhostMarkers() {
    const ctx = this.ctx;
    const pulse = Math.sin(this._pulseT * 2) * 0.5 + 0.5;
    this._ghosts.forEach(g => {
      const s = this.pda.states[g.snap.state];
      if (!s) return;
      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, 44 + pulse * 10, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.15 + pulse * 0.2;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      
      ctx.font = 'italic 10px "Outfit", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.6;
      ctx.textAlign = 'center';
      ctx.fillText("GHOST PATH", s.x, s.y + 55);
      ctx.restore();
    });
  }

  _drawGrid(W, H) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
    for (let y = 0; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  }

  // ── Colour helpers ──────────────────────────────────────────────────────────

  /** How "visited" a state / transition is (0 = not visited, 1 = just visited). */
  _visitedStateStrength(stateId) {
    let best = 0;
    for (let i = 0; i < this._visitedStates.length; i++) {
      if (this._visitedStates[i] === stateId) {
        // More recent = stronger glow; oldest ≈ 0.25, newest = 1.0
        const age = (i + 1) / this._visitedStates.length;
        if (age > best) best = age;
      }
    }
    return best;
  }

  _visitedTransStrength(transId) {
    let best = 0;
    for (let i = 0; i < this._visitedTrans.length; i++) {
      if (this._visitedTrans[i] === transId && transId !== null) {
        const age = (i + 1) / this._visitedTrans.length;
        if (age > best) best = age;
      }
    }
    return best;
  }

  // ── Transition drawing ──────────────────────────────────────────────────────
  _transLabel(t) {
    return `${t.input}, ${t.stackTop} / ${t.push}`;
  }

  _drawTransitions() {
    const groups = {};
    for (const t of this.pda.transitions) {
      const key = `${t.from}->${t.to}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    }
    const grouped = Object.values(groups);
    grouped.forEach(group => {
      const from = this.pda.states[group[0].from], to = this.pda.states[group[0].to];
      if (!from || !to) return;

      const activeT = group.find(t => t.id === this.activeTransition);
      const isHover = group.some(t => t.id === this.hoverTransitionId);
      const isActive = !!activeT;
      const choiceT = group.find(t => this._choiceModes.includes(t.id));
      const isChoice = !!choiceT;

      let visitStr = 0;
      group.forEach(t => { 
        const vs = this._visitedTransStrength(t.id); 
        if (vs > visitStr) visitStr = vs; 
      });
      const hasVisit = visitStr > 0;

      const color = isActive ? '#ffffff' : (isChoice ? '#ffffff' : (hasVisit ? this.accentColor : '#4a6a8a'));
      const opacity = isActive ? 1.0 : (isChoice ? 0.7 + Math.sin(this._vfxT * 0.005) * 0.2 : (hasVisit ? 0.5 + visitStr * 0.4 : 0.3));

      this.ctx.save();
      this.ctx.globalAlpha = opacity;
      this.ctx.strokeStyle = isHover ? this.accentColor : color;
      this.ctx.lineWidth = (isActive || isHover) ? 2.5 : (isChoice ? 2.0 : 1.5);

      if (isActive || (isHover && this.vfxEnabled)) {
        this.ctx.shadowColor = this.accentColor;
        this.ctx.shadowBlur = isHover ? 20 : 12;
      }

      if (from.id === to.id) {
        this._selfLoop(this.ctx, from, group, color, isActive, hasVisit);
      } else {
        const hasRev = this.pda.transitions.some(r => r.from === to.id && r.to === from.id);
        const nStates = Object.keys(this.pda.states).length;
        let curve = hasRev ? 35 : 0;
        if (nStates >= 4 && !hasRev) curve = 20;
        
        // Cache curve for particles
        group.forEach(t => t._curve = curve);
        this._arrow(this.ctx, from, to, group, curve, color, isActive, hasVisit);
      }
      this.ctx.restore();
    });
  }

  _selfLoop(ctx, s, group, color, isActive, hasVisit) {
    const r = 34;
    // Calculate normal from circle center if circular layout (for outward loops)
    const W = this.canvas.width / this._zoom, H = this.canvas.height / this._zoom;
    const dx = s.x - W/2, dy = s.y - H/2;
    const len = Math.sqrt(dx*dx + dy*dy) || 1;
    const nx = dx/len, ny = dy/len;
    s.nx = nx; s.ny = ny; // Store for particle

    const loopR = 20;
    const loopX = s.x + nx * (r + loopR + 2);
    const loopY = s.y + ny * (r + loopR + 2);

    ctx.beginPath();
    ctx.arc(loopX, loopY, loopR, 0, Math.PI * 2);
    ctx.stroke();

    const farX = loopX + nx * loopR;
    const farY = loopY + ny * loopR;
    const arrowAngle = Math.atan2(ny, nx) - Math.PI / 2;
    this._head(ctx, farX, farY, arrowAngle);

    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    const baseX = loopX + nx * (loopR + 16);
    let baseY = loopY + ny * (loopR + 16);
    baseY -= Math.max(0, group.length - 1) * 7;
    
    group.forEach((t, i) => {
      const lx = baseX, ly = baseY + (i * 14);
      t._lx = lx; t._ly = ly;
      if (this._choiceModes.includes(t.id)) this._drawChoiceRing(ctx, lx, ly);
      ctx.fillText(this._transLabel(t), lx, ly);
    });
    ctx.textAlign = 'left';
  }

  _arrow(ctx, from, to, group, curve, color, isActive, hasVisit) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const d  = Math.sqrt(dx*dx + dy*dy);
    const ux = dx/d, uy = dy/d;
    const r  = 35;
    const sx = from.x + ux*r, sy = from.y + uy*r;
    const ex = to.x   - ux*r, ey = to.y   - uy*r;
    const mx = (sx+ex)/2 - uy*curve, my = (sy+ey)/2 + ux*curve;

    ctx.beginPath();
    if (curve) { ctx.moveTo(sx,sy); ctx.quadraticCurveTo(mx,my,ex,ey); }
    else        { ctx.moveTo(sx,sy); ctx.lineTo(ex,ey); }
    ctx.stroke();

    const angle = curve ? Math.atan2(ey-my, ex-mx) : Math.atan2(uy,ux);
    this._head(ctx, ex, ey, angle);

    const lx = curve ? mx : (sx+ex)/2 - uy*14;
    let ly = (curve ? my : (sy+ey)/2 + ux*14) - 9;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = color;
    ly -= Math.max(0, group.length - 1) * 7;
    
    group.forEach((t, i) => {
      const glx = lx, gly = ly + (i * 14) + 7;
      t._lx = glx; t._ly = gly;
      if (this._choiceModes.includes(t.id)) this._drawChoiceRing(ctx, glx, gly);
      ctx.fillText(this._transLabel(t), glx, gly);
    });
  }

  _drawChoiceRing(ctx, x, y) {
    const pulse = Math.sin(this._vfxT * 0.008) * 0.5 + 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y - 4, 18 + pulse * 6, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.globalAlpha = 0.3 + pulse * 0.3;
    ctx.stroke();
    ctx.restore();
  }

  _head(ctx, x, y, angle) {
    const s = 10;
    ctx.save(); ctx.translate(x,y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(-s,-s/2); ctx.lineTo(-s,s/2); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ── State drawing ───────────────────────────────────────────────────────────
  _drawStates() {
    Object.values(this.pda.states).forEach(s => this._drawNode(s));
  }

  _drawNode(s) {
    const isActive = (s.id === this.activeState);
    const isGhost  = this._ghosts.some(g => g.stateId === s.id);
    const visitStr = this._visitedStateStrength(s.id);
    const hasVisit = visitStr > 0;
    const heat     = Math.min(1, (this._visitCounts[s.id] || 0) / 10); // Heat caps at 10 visits

    // Breathing calculation
    let breathe = 0;
    if (this.vfxEnabled) {
      const offset = (parseInt(s.id.replace(/\D/g,'')) || 0) * 0.5;
      breathe = Math.sin(this._vfxT * 0.003 + offset) * 1.5;
    }

    const baseRadius = 34;
    const r = baseRadius + breathe;

    this.ctx.save();
    this.ctx.translate(s.x, s.y);

    // Active Flare / Glow (Increased by heat)
    if (isActive) {
      const heatScale = 1 + heat * 1.5;
      const glowScale = this.vfxEnabled ? (1 + Math.sin(this._vfxT * 0.01) * 0.1) : 1;
      const gradient = this.ctx.createRadialGradient(0, 0, r, 0, 0, r * (this.vfxEnabled ? 2.5 : 1.8) * glowScale * heatScale);
      gradient.addColorStop(0, this.accentColor + '55');
      gradient.addColorStop(1, 'transparent');
      this.ctx.fillStyle = gradient;
      this.ctx.beginPath();
      this.ctx.arc(0, 0, r * 4, 0, Math.PI * 2);
      this.ctx.fill();
    }

    // Body
    this.ctx.beginPath();
    this.ctx.arc(0, 0, r, 0, Math.PI * 2);
    this.ctx.fillStyle = isGhost ? '#2a2a2a' : '#1a1a1a';
    this.ctx.fill();
    
    this.ctx.lineWidth = isActive ? 3 : 2;
    this.ctx.strokeStyle = isActive ? this.accentColor : (hasVisit ? this.accentColor : '#555');
    
    if (this.vfxEnabled && isActive) {
        this.ctx.shadowBlur = 15;
        this.ctx.shadowColor = this.accentColor;
    }
    
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    // Accept double ring
    if (s.isAccept) {
      this.ctx.beginPath(); this.ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
      this.ctx.strokeStyle = isActive || hasVisit ? this.accentColor : '#4db8ff';
      this.ctx.lineWidth   = 1;
      this.ctx.stroke();
    }

    // Start arrow
    if (s.isStart) {
      this.ctx.strokeStyle = this.accentColor;
      this.ctx.lineWidth   = 2;
      this.ctx.fillStyle   = this.accentColor;
      this.ctx.shadowColor = this.accentColor;
      this.ctx.shadowBlur  = 8;
      this.ctx.beginPath(); this.ctx.moveTo(-r - 36, 0); this.ctx.lineTo(-r - 2, 0); this.ctx.stroke();
      this._head(this.ctx, -r, 0, 0);
    }

    // Label
    this.ctx.shadowBlur = 0;
    this.ctx.font = `bold 14px "JetBrains Mono", monospace`;
    this.ctx.fillStyle = isActive
      ? '#fff'
      : (hasVisit ? `rgba(180,240,255,${0.6 + visitStr * 0.4})` : 'rgba(180,210,240,0.5)');
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(s.label, 0, 0);

    this.ctx.restore();
  }
}
window.CanvasRenderer = CanvasRenderer;
