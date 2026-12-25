/**
 * BC Mortgage Services Mastery (2026 Edition) — Interactive Simulators & HP 10bII+ Engine
 *
 * Implements all 7 interactive course laboratories plus the slide-over HP 10bII+ calculator drawer.
 * All financial math delegates strictly to window.BCMath (verified IEEE-754 engine).
 */
(function (root) {
  'use strict';

  const M = root.BCMath;

  function fmtCur(n, decimals = 2) {
    if (!Number.isFinite(n)) return '—';
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    return sign + '$' + abs.toLocaleString('en-CA', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmtPct(n, decimals = 2) {
    if (!Number.isFinite(n)) return '—';
    return n.toFixed(decimals) + '%';
  }

  function fmtNum(n, decimals = 2) {
    if (!Number.isFinite(n)) return '—';
    return n.toLocaleString('en-CA', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function compoundingLabel(cYr) {
    return Number(cYr) === 12
      ? 'j₁₂ Monthly compounding (common for variable-rate mortgages & HELOCs)'
      : 'j₂ Semi-annual compounding (standard Canadian fixed-rate blended mortgage convention under Interest Act s. 6)';
  }

  function parseLiveNumber(raw, minVal) {
    const str = String(raw == null ? '' : raw).trim();
    if (str === '' || str === '-' || str === '.' || str === '-.') return { ok: false };
    const n = Number(str);
    if (!Number.isFinite(n)) return { ok: false };
    if (typeof minVal === 'number' && n < minVal) return { ok: false };
    return { ok: true, value: n };
  }

  function pendingBannerHtml(pendingSet) {
    if (!pendingSet || pendingSet.size === 0) return '';
    return '<div class="sim-pending-badge" role="status" aria-live="polite">Enter a valid value to update</div>';
  }

  /* =========================================================================
   * 1. HP 10bII+ CANADIAN FINANCIAL CALCULATOR
   * ========================================================================= */
  const HP_PRESETS = [
    {
      id: 'fcac',
      label: 'FCAC Fixed PMT',
      desc: '$100K, 5.00% j₂, 25 yr -> PMT',
      state: { n: 300, iYr: 5.0, pv: 100000, pmt: 0, fv: 0, pYr: 12, cYr: 2, begMode: false },
      solve: 'PMT',
      tapeBuilder: (st) => [
        '12 [P/YR], 2 [C/YR] (Canadian fixed semi-annual)',
        '300 [N]  |  5.00 [I/YR]  |  100000 [PV]  |  0 [FV]',
        `Solve [PMT] -> ${fmtCur(st.pmt)} / month`
      ]
    },
    {
      id: 'osb5',
      label: '5-Yr Term OSB',
      desc: '$500K, 5.50% j₂, 25 yr -> 5-Yr FV',
      state: { n: 300, iYr: 5.5, pv: 500000, pmt: 0, fv: 0, pYr: 12, cYr: 2, begMode: false },
      solveChain: ['PMT', { n: 60 }, 'FV'],
      tapeBuilder: (st) => [
        '12 [P/YR], 2 [C/YR]  |  300 [N]  |  5.5 [I/YR]  |  500000 [PV]  |  0 [FV]',
        `Solve [PMT] -> ${fmtCur(st.pmt)}`,
        `60 [N]  ->  Solve [FV] -> ${fmtCur(st.fv)} (5-Yr OSB)`
      ]
    },
    {
      id: 'eff-fee',
      label: 'Fee Effective j₂',
      desc: '$300K face ($6K fee) 8% j₂ 5-yr term',
      state: { n: 60, iYr: 0, pv: 294000, pmt: -2289.65, fv: -274945.49, pYr: 12, cYr: 2, begMode: false },
      solve: 'IYR',
      tapeBuilder: (st) => [
        'Contract PMT on $300K @ 8% j₂ (25 yr) = -$2,289.65; 5-yr OSB = -$274,945.49',
        'Enter Net Proceeds: 294000 [PV], -2289.65 [PMT], -274945.49 [FV], 60 [N]',
        `Solve [I/YR] -> ${fmtPct(st.iYr, 2)} j₂ (${fmtPct(st.iYr, 4)} exact)`
      ]
    },
    {
      id: 'dcr-pv',
      label: 'Commercial Max PV',
      desc: '$14,000/mo @ 6.00% j₂, 25 yr -> PV',
      state: { n: 300, iYr: 6.0, pv: 0, pmt: -14000, fv: 0, pYr: 12, cYr: 2, begMode: false },
      solve: 'PV',
      tapeBuilder: (st) => [
        'NOI $210,000 / 1.25 DCR = $168,000/yr = -$14,000/mo max payment',
        '12 [P/YR], 2 [C/YR]  |  300 [N]  |  6.0 [I/YR]  |  -14000 [PMT]  |  0 [FV]',
        `Solve [PV] -> ${fmtCur(st.pv)} max loan by DCR`
      ]
    },
    {
      id: 'beg-lease',
      label: 'BEG Mode Annuity',
      desc: '$2,500/mo BEG @ 5.0% j₂, 5 yr -> PV',
      state: { n: 60, iYr: 5.0, pv: 0, pmt: -2500, fv: 0, pYr: 12, cYr: 2, begMode: true },
      solve: 'PV',
      tapeBuilder: (st) => [
        'Toggle [BEG] mode (payments at start of period)',
        '60 [N]  |  5.0 [I/YR]  |  -2500 [PMT]  |  0 [FV]',
        `Solve [PV] -> ${fmtCur(st.pv)} present value`
      ]
    }
  ];

  function createHp10b(container, initialPreset) {
    const state = {
      n: 300,
      iYr: 5.5,
      pv: 500000,
      pmt: 0,
      fv: 0,
      pYr: 12,
      cYr: 2,
      begMode: false,
      display: '0',
      typing: false,
      accumulator: null,
      pendingOp: null,
      statusMsg: 'Ready — enter a number then tap a TVM key to store, or tap a TVM key directly to solve.',
      tape: ['12 [P/YR], 2 [C/YR] (Canadian fixed semi-annual)'],
      showAmort: false,
      amortP1: 1,
      amortP2: 60,
      showNomEff: false,
      activePresetId: null
    };

    function applyPresetObject(preset) {
      if (!preset) return;
      state.activePresetId = preset.id || null;
      if (preset.state) {
        Object.assign(state, {
          n: preset.state.n ?? state.n,
          iYr: preset.state.iYr ?? state.iYr,
          pv: preset.state.pv ?? state.pv,
          pmt: preset.state.pmt ?? state.pmt,
          fv: preset.state.fv ?? state.fv,
          pYr: preset.state.pYr ?? 12,
          cYr: preset.state.cYr ?? 2,
          begMode: Boolean(preset.state.begMode)
        });
      }
      state.typing = false;
      state.accumulator = null;
      state.pendingOp = null;

      if (preset.solveChain) {
        for (const step of preset.solveChain) {
          if (typeof step === 'string') {
            solveKey(step, true);
          } else if (typeof step === 'object') {
            Object.assign(state, step);
          }
        }
      } else if (preset.solve) {
        solveKey(preset.solve, true);
      } else {
        state.display = String(state.pv || 0);
      }

      if (typeof preset.tapeBuilder === 'function') {
        state.tape = preset.tapeBuilder(state).slice(-5);
      } else if (Array.isArray(preset.tape)) {
        state.tape = preset.tape.slice(-5);
      } else if (preset.title) {
        state.tape = ['Loaded: ' + preset.title];
      }
      render();
    }

    function pushTape(line) {
      state.tape.push(line);
      if (state.tape.length > 6) state.tape.shift();
    }

    function currentNumber() {
      const val = parseFloat(state.display);
      return Number.isFinite(val) ? val : 0;
    }

    function fmtDisp(n) {
      if (!Number.isFinite(n)) return 'Error';
      if (Math.abs(n) < 1e-10) return '0.00';
      return Number(n.toFixed(6)).toString();
    }

    function solveKey(key, silent) {
      try {
        const val = M.solveTVM(key, state);
        if (key === 'N') state.n = val;
        else if (key === 'IYR') state.iYr = val;
        else if (key === 'PV') state.pv = val;
        else if (key === 'PMT') state.pmt = val;
        else if (key === 'FV') state.fv = val;
        state.display = fmtDisp(val);
        state.typing = false;
        const label = key === 'IYR' ? 'I/YR' : key;
        const formatted = key === 'IYR' ? val.toFixed(4) + '%' : (key === 'N' ? val.toFixed(2) : fmtCur(val));
        state.statusMsg = `Solved ${label} = ${formatted}`;
        if (!silent) pushTape(`Solve [${label}] -> ${formatted}`);
      } catch (err) {
        state.statusMsg = err.message || 'Calculation error';
        if (!silent) pushTape(`Error solving [${key}]: ${state.statusMsg}`);
      }
    }

    function handleTvmKey(key) {
      const label = key === 'IYR' ? 'I/YR' : key;
      if (state.typing) {
        const num = currentNumber();
        if (key === 'N') state.n = num;
        else if (key === 'IYR') state.iYr = num;
        else if (key === 'PV') state.pv = num;
        else if (key === 'PMT') state.pmt = num;
        else if (key === 'FV') state.fv = num;
        state.typing = false;
        state.statusMsg = `Stored ${label} = ${num}`;
        pushTape(`${num} -> [${label}]`);
      } else {
        solveKey(key, false);
      }
      render();
    }

    function handleDigit(d) {
      if (!state.typing) {
        state.display = d === '.' ? '0.' : d;
        state.typing = true;
      } else {
        if (d === '.' && state.display.includes('.')) return;
        if (state.display === '0' && d !== '.') state.display = d;
        else state.display += d;
      }
      render();
    }

    function handleOp(op) {
      const cur = currentNumber();
      if (state.accumulator !== null && state.pendingOp && state.typing) {
        const res = evalOp(state.accumulator, cur, state.pendingOp);
        state.accumulator = res;
        state.display = fmtDisp(res);
      } else {
        state.accumulator = cur;
      }
      state.pendingOp = op;
      state.typing = false;
      state.statusMsg = `${fmtDisp(state.accumulator)} ${op}`;
      render();
    }

    function evalOp(a, b, op) {
      if (op === '+') return a + b;
      if (op === '-') return a - b;
      if (op === '×') return a * b;
      if (op === '÷') return b === 0 ? NaN : a / b;
      return b;
    }

    function handleEquals() {
      if (state.accumulator !== null && state.pendingOp) {
        const b = currentNumber();
        const res = evalOp(state.accumulator, b, state.pendingOp);
        pushTape(`${fmtDisp(state.accumulator)} ${state.pendingOp} ${fmtDisp(b)} = ${fmtDisp(res)}`);
        state.display = fmtDisp(res);
        state.accumulator = null;
        state.pendingOp = null;
        state.typing = true; // allow immediate store into a TVM key!
        state.statusMsg = `Result = ${state.display} (tap N, I/YR, PV, PMT, or FV to store)`;
        render();
      }
    }

    function render() {
      const iPerPct = M.periodicRate(state.iYr, state.cYr, state.pYr) * 100;
      const earPct = M.nominalToEar(state.iYr, state.cYr) * 100;
      const j12Pct = M.periodicToNominal(M.periodicRate(state.iYr, state.cYr, 12), 12, 12);

      let amortHtml = '';
      if (state.showAmort) {
        let pmtToUse = state.pmt;
        if (Math.abs(pmtToUse) < 1e-6 && state.pv !== 0 && state.n > 0) {
          try { pmtToUse = M.solveTVM('PMT', state); } catch (_e) { pmtToUse = 0; }
        }
        const aRes = M.calcAmortRange({
          pv: state.pv,
          pmt: pmtToUse,
          iYr: state.iYr,
          cYr: state.cYr,
          pYr: state.pYr,
          p1: state.amortP1,
          p2: state.amortP2,
          begMode: state.begMode
        });
        amortHtml = `
          <div class="hp-panel">
            <div class="hp-panel-head">
              <strong>AMORT Schedule Range</strong>
              <div class="hp-amort-inputs">
                <label>P1 <input type="number" class="hp-mini-in" data-amort="p1" min="1" max="600" value="${state.amortP1}"></label>
                <label>P2 <input type="number" class="hp-mini-in" data-amort="p2" min="1" max="600" value="${state.amortP2}"></label>
              </div>
            </div>
            <div class="hp-kv-grid" data-amort-out>
              <div><span>Principal (P${aRes.p1}–P${aRes.p2})</span><strong class="num">${fmtCur(aRes.principal)}</strong></div>
              <div><span>Interest (P${aRes.p1}–P${aRes.p2})</span><strong class="num">${fmtCur(aRes.interest)}</strong></div>
              <div><span>Remaining Balance</span><strong class="num accent">${fmtCur(aRes.balance)}</strong></div>
            </div>
            <div data-amort-pending></div>
          </div>`;
      }

      let nomEffHtml = '';
      if (state.showNomEff) {
        nomEffHtml = `
          <div class="hp-panel">
            <div class="hp-panel-head"><strong>NOM% ↔ EFF% Rate Equivalents (at ${fmtPct(state.iYr, 3)} j<sub>${state.cYr}</sub>)</strong></div>
            <div class="hp-kv-grid">
              <div><span>Effective Annual (EAR)</span><strong class="num accent">${fmtPct(earPct, 4)}</strong></div>
              <div><span>Equiv. Monthly (j₁₂)</span><strong class="num">${fmtPct(j12Pct, 4)}</strong></div>
              <div><span>Periodic i (${state.pYr}/yr)</span><strong class="num">${fmtPct(iPerPct, 5)}</strong></div>
            </div>
          </div>`;
      }

      container.innerHTML = `
        <div class="hp-calc hp-chassis">
          <div class="hp-presets" role="group" aria-label="Exam presets">
            ${HP_PRESETS.map((p) => `<button type="button" class="hp-preset-btn ${state.activePresetId === p.id ? 'is-active' : ''}" data-preset="${p.id}" aria-pressed="${state.activePresetId === p.id ? 'true' : 'false'}" title="${esc(p.desc)}">${esc(p.label)}</button>`).join('')}
          </div>

          <div class="hp-lcd">
            <div class="hp-lcd-flags">
              <span class="hp-flag ${state.cYr === 2 ? 'is-on' : ''}">C/YR=${state.cYr}</span>
              <span class="hp-flag">P/YR=${state.pYr}</span>
              <span class="hp-flag ${state.begMode ? 'is-on' : ''}">${state.begMode ? 'BEG' : 'END'}</span>
              <span class="hp-flag-note">${state.cYr === 2 ? 'j₂ Semi-Annual' : 'j₁₂ Monthly'}</span>
            </div>
            <div class="hp-lcd-value num" aria-live="polite">${esc(state.display)}</div>
            <div class="hp-lcd-status">${esc(state.statusMsg)}</div>
            <div class="hp-regs" aria-label="Live TVM register readouts">
              <button type="button" class="hp-reg" data-solve="N" title="Click to solve N"><span>N</span><strong class="num">${fmtNum(state.n, 2)}</strong></button>
              <button type="button" class="hp-reg" data-solve="IYR" title="Click to solve I/YR"><span>I/YR</span><strong class="num">${fmtNum(state.iYr, 3)}%</strong></button>
              <button type="button" class="hp-reg" data-solve="PV" title="Click to solve PV"><span>PV</span><strong class="num">${fmtNum(state.pv, 2)}</strong></button>
              <button type="button" class="hp-reg" data-solve="PMT" title="Click to solve PMT"><span>PMT</span><strong class="num">${fmtNum(state.pmt, 2)}</strong></button>
              <button type="button" class="hp-reg" data-solve="FV" title="Click to solve FV"><span>FV</span><strong class="num">${fmtNum(state.fv, 2)}</strong></button>
            </div>
          </div>

          ${amortHtml}
          ${nomEffHtml}

          <div class="hp-keypad">
            <button type="button" class="hp-key hp-tvm" data-tvm="N">N</button>
            <button type="button" class="hp-key hp-tvm" data-tvm="IYR">I/YR</button>
            <button type="button" class="hp-key hp-tvm" data-tvm="PV">PV</button>
            <button type="button" class="hp-key hp-tvm" data-tvm="PMT">PMT</button>
            <button type="button" class="hp-key hp-tvm" data-tvm="FV">FV</button>

            <button type="button" class="hp-key hp-fn" data-act="cyr" title="Toggle compounding C/YR between 2 (semi-annual) and 12 (monthly)">C/YR ${state.cYr}</button>
            <button type="button" class="hp-key hp-fn" data-act="pyr" title="Cycle payments/yr: 12, 24, 26, 52">P/YR ${state.pYr}</button>
            <button type="button" class="hp-key hp-fn ${state.begMode ? 'is-active' : ''}" data-act="beg">BEG/END</button>
            <button type="button" class="hp-key hp-fn ${state.showAmort ? 'is-active' : ''}" data-act="amort">AMORT</button>
            <button type="button" class="hp-key hp-fn ${state.showNomEff ? 'is-active' : ''}" data-act="nomeff">NOM/EFF</button>

            <button type="button" class="hp-key" data-dig="7">7</button>
            <button type="button" class="hp-key" data-dig="8">8</button>
            <button type="button" class="hp-key" data-dig="9">9</button>
            <button type="button" class="hp-key hp-op" data-op="÷">÷</button>
            <button type="button" class="hp-key hp-warn" data-act="call">C ALL</button>

            <button type="button" class="hp-key" data-dig="4">4</button>
            <button type="button" class="hp-key" data-dig="5">5</button>
            <button type="button" class="hp-key" data-dig="6">6</button>
            <button type="button" class="hp-key hp-op" data-op="×">×</button>
            <button type="button" class="hp-key hp-fn" data-act="sign">±</button>

            <button type="button" class="hp-key" data-dig="1">1</button>
            <button type="button" class="hp-key" data-dig="2">2</button>
            <button type="button" class="hp-key" data-dig="3">3</button>
            <button type="button" class="hp-key hp-op" data-op="-">−</button>
            <button type="button" class="hp-key hp-fn" data-act="bksp">⌫</button>

            <button type="button" class="hp-key" data-dig="0">0</button>
            <button type="button" class="hp-key" data-dig=".">.</button>
            <button type="button" class="hp-key hp-fn" data-act="ce">CE</button>
            <button type="button" class="hp-key hp-op" data-op="+">+</button>
            <button type="button" class="hp-key hp-eq" data-act="eq">=</button>
          </div>

          <div class="hp-tape" aria-label="Keystroke tape">
            <div class="hp-tape-head">Keystroke Tape</div>
            ${state.tape.map((t) => `<div class="hp-tape-line">${esc(t)}</div>`).join('')}
          </div>
          <p class="sim-footnote">Compounding assumption: ${esc(compoundingLabel(state.cYr))}. Tap any register box above to solve it directly, or type a number and press a TVM key to store it.</p>
        </div>
      `;

      // Bind controls
      container.querySelectorAll('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = HP_PRESETS.find((x) => x.id === btn.dataset.preset);
          if (p) applyPresetObject(p);
        });
      });
      container.querySelectorAll('[data-tvm]').forEach((btn) => {
        btn.addEventListener('click', () => handleTvmKey(btn.dataset.tvm));
      });
      container.querySelectorAll('[data-solve]').forEach((btn) => {
        btn.addEventListener('click', () => {
          solveKey(btn.dataset.solve, false);
          render();
        });
      });
      container.querySelectorAll('[data-dig]').forEach((btn) => {
        btn.addEventListener('click', () => handleDigit(btn.dataset.dig));
      });
      container.querySelectorAll('[data-op]').forEach((btn) => {
        btn.addEventListener('click', () => handleOp(btn.dataset.op));
      });
      container.querySelectorAll('[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.act;
          if (act === 'eq') handleEquals();
          else if (act === 'sign') {
            if (state.display.startsWith('-')) state.display = state.display.slice(1);
            else if (state.display !== '0') state.display = '-' + state.display;
            render();
          } else if (act === 'bksp') {
            if (state.typing && state.display.length > 1) state.display = state.display.slice(0, -1);
            else { state.display = '0'; state.typing = false; }
            render();
          } else if (act === 'ce') {
            state.display = '0';
            state.typing = false;
            render();
          } else if (act === 'call') {
            state.n = 0; state.iYr = 0; state.pv = 0; state.pmt = 0; state.fv = 0;
            state.display = '0'; state.typing = false; state.accumulator = null; state.pendingOp = null;
            state.activePresetId = null;
            state.statusMsg = 'Cleared all TVM registers (P/YR & C/YR preserved).';
            pushTape('[C ALL]');
            render();
          } else if (act === 'cyr') {
            state.cYr = state.cYr === 2 ? 12 : 2;
            state.statusMsg = state.cYr === 2 ? 'Compounding set to C/YR = 2 (j₂ semi-annual)' : 'Compounding set to C/YR = 12 (j₁₂ monthly)';
            pushTape(`${state.cYr} [C/YR]`);
            render();
          } else if (act === 'pyr') {
            const seq = [12, 24, 26, 52];
            state.pYr = seq[(seq.indexOf(state.pYr) + 1) % seq.length];
            state.statusMsg = `Payment frequency set to P/YR = ${state.pYr}`;
            pushTape(`${state.pYr} [P/YR]`);
            render();
          } else if (act === 'beg') {
            state.begMode = !state.begMode;
            state.statusMsg = state.begMode ? 'BEG mode (payments at beginning of period)' : 'END mode (payments at end of period)';
            pushTape(state.begMode ? '[BEG]' : '[END]');
            render();
          } else if (act === 'amort') {
            state.showAmort = !state.showAmort;
            render();
          } else if (act === 'nomeff') {
            state.showNomEff = !state.showNomEff;
            render();
          }
        });
      });
      const amortPending = new Set();
      container.querySelectorAll('[data-amort]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const parsed = parseLiveNumber(inp.value, 1);
          const pendingHost = container.querySelector('[data-amort-pending]');
          if (!parsed.ok) {
            amortPending.add(inp.dataset.amort);
            if (pendingHost) pendingHost.innerHTML = pendingBannerHtml(amortPending);
            return;
          }
          amortPending.delete(inp.dataset.amort);
          if (pendingHost) pendingHost.innerHTML = pendingBannerHtml(amortPending);
          const val = Math.max(1, Math.floor(parsed.value));
          if (inp.dataset.amort === 'p1') state.amortP1 = val;
          else state.amortP2 = Math.max(state.amortP1, val);
          let pmtToUse = state.pmt;
          if (Math.abs(pmtToUse) < 1e-6 && state.pv !== 0 && state.n > 0) {
            try { pmtToUse = M.solveTVM('PMT', state); } catch (_e) { pmtToUse = 0; }
          }
          const aRes = M.calcAmortRange({
            pv: state.pv,
            pmt: pmtToUse,
            iYr: state.iYr,
            cYr: state.cYr,
            pYr: state.pYr,
            p1: state.amortP1,
            p2: state.amortP2,
            begMode: state.begMode
          });
          const out = container.querySelector('[data-amort-out]');
          if (out) {
            out.innerHTML = `
              <div><span>Principal (P${aRes.p1}–P${aRes.p2})</span><strong class="num">${fmtCur(aRes.principal)}</strong></div>
              <div><span>Interest (P${aRes.p1}–P${aRes.p2})</span><strong class="num">${fmtCur(aRes.interest)}</strong></div>
              <div><span>Remaining Balance</span><strong class="num accent">${fmtCur(aRes.balance)}</strong></div>`;
          }
        });
      });
    }

    if (initialPreset && Object.keys(initialPreset).length) {
      applyPresetObject(initialPreset);
    } else {
      solveKey('PMT', true);
      render();
    }

    return { loadPreset: applyPresetObject };
  }

  /* =========================================================================
   * 2. EQUIVALENT RATE & AMORTIZATION VISUALIZER (`rate-amort`)
   * ========================================================================= */
  function createRateAmort(container, preset) {
    const s = Object.assign({
      principal: 600000,
      nominalPct: 5.25,
      cYr: 2,
      amortYears: 25,
      termYears: 5,
      frequency: 'monthly',
      showTable: false,
      hoverYear: null
    }, preset || {});
    const pending = new Set();

    container.innerHTML = `
      <div class="sim-body">
        <div class="sim-controls-grid">
          <label class="sim-field">
            <span>Loan Principal ($)</span>
            <input type="number" data-k="principal" min="1" max="50000000" step="10000" value="${s.principal}">
          </label>
          <label class="sim-field">
            <span>Nominal Rate (%)</span>
            <input type="number" data-k="nominalPct" min="0" max="50" step="0.05" value="${s.nominalPct}">
          </label>
          <label class="sim-field">
            <span>Compounding Convention</span>
            <select data-k="cYr">
              <option value="2" ${Number(s.cYr) === 2 ? 'selected' : ''}>j₂ Semi-Annual (Canadian fixed)</option>
              <option value="12" ${Number(s.cYr) === 12 ? 'selected' : ''}>j₁₂ Monthly (variable / HELOC)</option>
            </select>
          </label>
          <label class="sim-field">
            <span>Amortization (Years): <strong class="num" data-lbl="amortYears">${s.amortYears}</strong></span>
            <input type="range" data-k="amortYears" min="5" max="30" step="1" value="${s.amortYears}">
          </label>
          <label class="sim-field">
            <span>Term (Years): <strong class="num" data-lbl="termYears">${s.termYears}</strong></span>
            <input type="range" data-k="termYears" min="1" max="10" step="1" value="${s.termYears}">
          </label>
          <label class="sim-field">
            <span>Payment Frequency</span>
            <select data-k="frequency">
              <option value="monthly" ${s.frequency === 'monthly' ? 'selected' : ''}>Monthly (12/yr)</option>
              <option value="semi-monthly" ${s.frequency === 'semi-monthly' ? 'selected' : ''}>Semi-Monthly (24/yr)</option>
              <option value="bi-weekly" ${s.frequency === 'bi-weekly' ? 'selected' : ''}>Bi-Weekly (26/yr)</option>
              <option value="accel-bi-weekly" ${s.frequency === 'accel-bi-weekly' ? 'selected' : ''}>Accelerated Bi-Weekly (26/yr)</option>
              <option value="weekly" ${s.frequency === 'weekly' ? 'selected' : ''}>Weekly (52/yr)</option>
              <option value="accel-weekly" ${s.frequency === 'accel-weekly' ? 'selected' : ''}>Accelerated Weekly (52/yr)</option>
            </select>
          </label>
        </div>
        <div class="sim-live-output" data-live-out></div>
      </div>
    `;

    const outEl = container.querySelector('[data-live-out]');

    function renderOutput() {
      const res = M.buildMortgageSchedule(s);
      const maxAnnualTotal = Math.max(1, ...res.yearly.map((y) => y.principal + y.interest));

      const W = 680;
      const H = 220;
      const padL = 58;
      const padR = 16;
      const padT = 18;
      const padB = 34;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const nBars = res.yearly.length;
      const gap = nBars > 20 ? 3 : 5;
      const barW = Math.max(6, (plotW - gap * (nBars - 1)) / Math.max(1, nBars));

      const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
        const y = padT + plotH * (1 - f);
        const val = maxAnnualTotal * f;
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="svg-grid"/>
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="svg-axis">$${Math.round(val / 1000)}k</text>`;
      }).join('');

      const bars = res.yearly.map((row, idx) => {
        const x = padL + idx * (barW + gap);
        const pH = (row.principal / maxAnnualTotal) * plotH;
        const iH = (row.interest / maxAnnualTotal) * plotH;
        const yPrin = padT + plotH - pH;
        const yInt = yPrin - iH;
        const isTermMark = row.year === res.termYears;
        const showLabel = nBars <= 12 || row.year === 1 || row.year % 5 === 0 || row.year === nBars;
        return `
          <g class="svg-bar-group" data-year="${row.year}">
            <rect x="${x.toFixed(1)}" y="${yPrin.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, pH).toFixed(1)}" rx="0" class="bar-principal"/>
            <rect x="${x.toFixed(1)}" y="${yInt.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, iH).toFixed(1)}" rx="0" class="bar-interest"/>
            ${isTermMark ? `<line x1="${(x + barW + gap / 2).toFixed(1)}" y1="${padT}" x2="${(x + barW + gap / 2).toFixed(1)}" y2="${padT + plotH}" class="svg-term-line"/>` : ''}
            ${showLabel ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" class="svg-axis">Yr ${row.year}</text>` : ''}
            <title>Year ${row.year}: Principal ${fmtCur(row.principal, 0)} | Interest ${fmtCur(row.interest, 0)} | Ending OSB ${fmtCur(row.endingBalance, 0)}</title>
          </g>`;
      }).join('');

      const selectedRow = res.yearly.find((y) => y.year === s.hoverYear) || res.yearly[Math.min(res.termYears - 1, res.yearly.length - 1)] || res.yearly[0];

      outEl.innerHTML = `
        ${pendingBannerHtml(pending)}
        <div class="sim-metrics-strip">
          <div class="sim-metric">
            <span class="sim-metric-label">Payment (${esc(res.frequencyLabel)})</span>
            <strong class="sim-metric-val accent num">${fmtCur(res.payment)}</strong>
          </div>
          <div class="sim-metric">
            <span class="sim-metric-label">Year-${res.termYears} Ending OSB</span>
            <strong class="sim-metric-val num">${fmtCur(res.termOsb, 0)}</strong>
          </div>
          <div class="sim-metric">
            <span class="sim-metric-label">Periodic Rate i<sub>${res.pYr}</sub></span>
            <strong class="sim-metric-val num">${fmtPct(res.iPeriodic * 100, 4)}</strong>
          </div>
          <div class="sim-metric">
            <span class="sim-metric-label">Equiv. j₁₂ / EAR</span>
            <strong class="sim-metric-val num">${fmtPct(res.j12Pct, 3)} / ${fmtPct(res.earPct, 3)}</strong>
          </div>
          <div class="sim-metric">
            <span class="sim-metric-label">Total Interest (${res.payoffYears.toFixed(1)} yrs)</span>
            <strong class="sim-metric-val num">${fmtCur(res.totalInterest, 0)}</strong>
          </div>
          <div class="sim-metric">
            <span class="sim-metric-label">Savings vs. Monthly</span>
            <strong class="sim-metric-val ${res.interestSavedVsMonthly > 100 ? 'green' : ''} num">${fmtCur(res.interestSavedVsMonthly, 0)}</strong>
          </div>
        </div>

        <div class="sim-chart-block">
          <div class="sim-chart-head">
            <div class="sim-legend">
              <span><i class="swatch swatch-principal"></i>Principal</span>
              <span><i class="swatch swatch-interest"></i>Interest</span>
              <span class="sim-legend-note">Dashed line = Year ${res.termYears} term renewal</span>
            </div>
            ${selectedRow ? `<div class="sim-chart-readout num">Year ${selectedRow.year}: Principal ${fmtCur(selectedRow.principal, 0)} · Interest ${fmtCur(selectedRow.interest, 0)} · OSB ${fmtCur(selectedRow.endingBalance, 0)}</div>` : ''}
          </div>
          <svg viewBox="0 0 ${W} ${H}" class="sim-svg" role="img" aria-label="Annual principal versus interest stacked bar chart">
            ${yTicks}
            ${bars}
          </svg>
        </div>

        <div class="sim-actions-row">
          <button type="button" class="btn btn-secondary" data-toggle-table>${s.showTable ? 'Hide' : 'Show'} Full Year-by-Year Amortization Table</button>
          <span class="sim-footnote-inline">${esc(compoundingLabel(s.cYr))}</span>
        </div>

        ${s.showTable ? `
          <div class="table-wrap">
            <table class="booktabs">
              <thead>
                <tr>
                  <th>Year</th>
                  <th class="num">Principal Paid</th>
                  <th class="num">Interest Paid</th>
                  <th class="num">Cumul. Interest</th>
                  <th class="num">Ending OSB</th>
                </tr>
              </thead>
              <tbody>
                ${res.yearly.map((y) => `
                  <tr class="${y.year === res.termYears ? 'row-highlight' : ''}">
                    <td>Year ${y.year}${y.year === res.termYears ? ' (Term)' : ''}</td>
                    <td class="num">${fmtCur(y.principal)}</td>
                    <td class="num">${fmtCur(y.interest)}</td>
                    <td class="num">${fmtCur(y.cumulativeInterest)}</td>
                    <td class="num">${fmtCur(y.endingBalance)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : ''}
      `;

      outEl.querySelectorAll('.svg-bar-group').forEach((g) => {
        g.addEventListener('click', () => {
          s.hoverYear = parseInt(g.dataset.year, 10);
          renderOutput();
        });
      });
      const tblBtn = outEl.querySelector('[data-toggle-table]');
      if (tblBtn) tblBtn.addEventListener('click', () => { s.showTable = !s.showTable; renderOutput(); });
    }

    container.querySelectorAll('[data-k]').forEach((el) => {
      const k = el.dataset.k;
      const isSelect = el.tagName === 'SELECT';
      el.addEventListener(isSelect ? 'change' : 'input', () => {
        if (k === 'frequency') {
          s[k] = el.value;
          renderOutput();
          return;
        }
        const minV = k === 'principal' ? 1 : 0;
        const parsed = parseLiveNumber(el.value, minV);
        if (!parsed.ok) {
          pending.add(k);
          renderOutput();
          return;
        }
        pending.delete(k);
        s[k] = parsed.value;
        if (s.termYears > s.amortYears) {
          s.termYears = s.amortYears;
          const termInp = container.querySelector('[data-k="termYears"]');
          if (termInp) termInp.value = String(s.termYears);
        }
        const lbl = container.querySelector(`[data-lbl="${k}"]`);
        if (lbl) lbl.textContent = String(s[k]);
        const tLbl = container.querySelector('[data-lbl="termYears"]');
        if (tLbl) tLbl.textContent = String(s.termYears);
        renderOutput();
      });
    });

    renderOutput();
  }

  /* =========================================================================
   * 3. BC RESIDENTIAL QUALIFICATION, OSFI B-20, CMHC & BC PTT LAB (`stress-test`)
   * ========================================================================= */
  function createStressTest(container, preset) {
    const p = preset || {};
    const defaultFthb = p.isFthb !== undefined ? Boolean(p.isFthb) : true;
    const s = Object.assign({
      purchasePrice: 825000,
      downPayment: 82500,
      grossAnnualIncome: 165000,
      contractRatePct: 4.89,
      amortYears: 25,
      monthlyPropertyTax: 350,
      monthlyHeat: 120,
      monthlyStrata: 420,
      monthlyOtherDebts: 450,
      mortgageType: 'high-ratio-insured',
      assumeCmhcHomeStartFthb: p.assumeCmhcHomeStartFthb !== undefined ? Boolean(p.assumeCmhcHomeStartFthb) : defaultFthb,
      assumeBcPttFthb: p.assumeBcPttFthb !== undefined ? Boolean(p.assumeBcPttFthb) : defaultFthb,
      isNewBuild: false,
      nonTraditionalDown: false,
      cYr: 2
    }, p);
    const pending = new Set();

    container.innerHTML = `
      <div class="sim-body">
        <div class="sim-controls-grid">
          <label class="sim-field">
            <span>Purchase Price ($)</span>
            <input type="number" data-k="purchasePrice" min="1" max="50000000" step="5000" value="${s.purchasePrice}">
          </label>
          <div class="sim-field">
            <span>Down Payment ($) — <strong class="num" data-dp-pct></strong></span>
            <input type="number" data-k="downPayment" min="0" max="50000000" step="2500" value="${s.downPayment}">
            <div class="sim-chip-row">
              <button type="button" class="sim-mini-chip" data-dp="min">Min (<span data-min-dp></span>)</button>
              <button type="button" class="sim-mini-chip" data-dp="0.10">10%</button>
              <button type="button" class="sim-mini-chip" data-dp="0.20">20%</button>
            </div>
          </div>
          <label class="sim-field">
            <span>Gross Annual Household Income ($)</span>
            <input type="number" data-k="grossAnnualIncome" min="1" max="10000000" step="5000" value="${s.grossAnnualIncome}">
          </label>
          <label class="sim-field">
            <span>Contract Rate (% — <span data-cyr-lbl>j<sub>${s.cYr}</sub></span>)</span>
            <input type="number" data-k="contractRatePct" min="0" max="30" step="0.05" value="${s.contractRatePct}">
          </label>
          <label class="sim-field">
            <span>Transaction / Stress-Test Category</span>
            <select data-k="mortgageType">
              <option value="high-ratio-insured" ${s.mortgageType === 'high-ratio-insured' ? 'selected' : ''}>High-Ratio Insured (MQR applies)</option>
              <option value="new-uninsured" ${s.mortgageType === 'new-uninsured' ? 'selected' : ''}>New Uninsured FRFI (OSFI B-20 MQR)</option>
              <option value="uninsured-switch" ${s.mortgageType === 'uninsured-switch' ? 'selected' : ''}>Uninsured Straight Switch Renewal (MQR Exempt)</option>
            </select>
          </label>
          <label class="sim-field">
            <span>Amortization</span>
            <select data-k="amortYears">
              <option value="25" ${Number(s.amortYears) === 25 ? 'selected' : ''}>25 Years (Standard)</option>
              <option value="30" ${Number(s.amortYears) === 30 ? 'selected' : ''}>30 Years (CMHC Home Start if Insured)</option>
            </select>
          </label>
          <label class="sim-field">
            <span>Monthly Property Tax ($)</span>
            <input type="number" data-k="monthlyPropertyTax" min="0" max="50000" step="25" value="${s.monthlyPropertyTax}">
          </label>
          <label class="sim-field">
            <span>Monthly Heat ($)</span>
            <input type="number" data-k="monthlyHeat" min="0" max="10000" step="10" value="${s.monthlyHeat}">
          </label>
          <label class="sim-field">
            <span>Monthly Strata Fees (50% counted)</span>
            <input type="number" data-k="monthlyStrata" min="0" max="20000" step="20" value="${s.monthlyStrata}">
          </label>
          <label class="sim-field">
            <span>Other Monthly Debts (Car/LOC/Cards)</span>
            <input type="number" data-k="monthlyOtherDebts" min="0" max="50000" step="50" value="${s.monthlyOtherDebts}">
          </label>
        </div>

        <fieldset class="sim-assumptions">
          <legend>User-supplied eligibility assumptions (illustrative — not an automatic legal determination)</legend>
          <label class="sim-check sim-check-block">
            <input type="checkbox" data-chk="assumeCmhcHomeStartFthb" ${s.assumeCmhcHomeStartFthb ? 'checked' : ''}>
            <span><strong>Assume qualifying CMHC Home Start eligibility</strong> <small>(30-yr insured high-ratio amortization: qualifying federal FTHB under Footnote 1’s 3-alternative test OR newly built home, owner-occupied)</small></span>
          </label>
          <label class="sim-check sim-check-block">
            <input type="checkbox" data-chk="assumeBcPttFthb" ${s.assumeBcPttFthb ? 'checked' : ''}>
            <span><strong>Assume qualifying BC PTT First-Time Home Buyers’ Exemption</strong> <small>(distinct provincial criteria: Canadian citizen/PR, BC residency/tax history, never owned a principal residence anywhere in the world)</small></span>
          </label>
          <div class="sim-toggle-row">
            <label class="sim-check"><input type="checkbox" data-chk="isNewBuild" ${s.isNewBuild ? 'checked' : ''}> Newly Built Home</label>
            <label class="sim-check"><input type="checkbox" data-chk="nonTraditionalDown" ${s.nonTraditionalDown ? 'checked' : ''}> Non-Traditional Down Payment (90.01–95%: 4.50% / 4.70%)</label>
            <label class="sim-check"><input type="checkbox" data-chk="j12" ${Number(s.cYr) === 12 ? 'checked' : ''}> Use j₁₂ monthly compounding (variable/HELOC)</label>
          </div>
        </fieldset>

        <div class="sim-live-output" data-live-out></div>
      </div>
    `;

    const outEl = container.querySelector('[data-live-out]');
    const dpPctEl = container.querySelector('[data-dp-pct]');
    const minDpEl = container.querySelector('[data-min-dp]');
    const cyrLblEl = container.querySelector('[data-cyr-lbl]');

    function renderOutput() {
      const q = M.calcResidentialQualification(s);
      if (dpPctEl) dpPctEl.textContent = fmtPct(q.downPct, 1);
      if (minDpEl) minDpEl.textContent = fmtCur(q.minDown.minDown, 0);
      if (cyrLblEl) cyrLblEl.innerHTML = `j<sub>${s.cYr}</sub>`;

      const scaleMax = 60;
      const gdsW = Math.min(100, (q.gdsPct / scaleMax) * 100);
      const tdsW = Math.min(100, (q.tdsPct / scaleMax) * 100);
      const gdsTick = (q.gdsLimitPct / scaleMax) * 100;
      const tdsTick = (q.tdsLimitPct / scaleMax) * 100;

      let scenarioBadgeCls = 'is-pass';
      let scenarioBadgeText = 'Scenario Valid — Within 39% / 44% Insured Reference Ceilings';
      if (q.isCashPurchase) {
        scenarioBadgeCls = 'is-neutral';
        scenarioBadgeText = 'N/A (Cash Purchase — $0 Mortgage)';
      } else if (q.scenarioBlocked) {
        scenarioBadgeCls = 'is-fail';
        scenarioBadgeText = 'Blocked: see validation warning above';
      } else if (!q.ratiosWithinThresholds) {
        scenarioBadgeCls = 'is-fail';
        scenarioBadgeText = 'Exceeds 39% / 44% Reference Ceiling';
      }

      const ratioSummaryNote = q.isCashPurchase
        ? 'Debt-service qualification does not apply to a $0 mortgage (cash purchase).'
        : (q.ratiosWithinThresholds
          ? 'GDS/TDS Ratios within illustrative thresholds (39% / 44%).'
          : 'GDS/TDS Ratios exceed illustrative 39% / 44% thresholds.');

      const breakdownHeading = q.isCashPurchase
        ? 'N/A (Cash Purchase)'
        : (q.cmhc.insured ? esc(q.cmhc.programLabel || 'CMHC Insurance') : 'Conventional / Uninsured');

      outEl.innerHTML = `
        ${pendingBannerHtml(pending)}
        ${q.isCashPurchase ? `<div class="sim-alert sim-alert-neutral"><strong>Cash Purchase ($0 Loan):</strong> Down payment meets or exceeds purchase price — $0 mortgage principal required; mortgage insurance and debt-service qualification do not apply.</div>` : ''}
        ${q.validationReasons.map((msg) => `<div class="sim-alert sim-alert-rose"><strong>Validation Warning:</strong> ${esc(msg)}</div>`).join('')}

        <div class="ratio-visual-block">
          <div class="ratio-verdict-row">
            <strong>Applicable Insured / Lender Underwriting Ratios (Common 0–60% Scale)</strong>
            <span class="verdict-badge ${scenarioBadgeCls}">${scenarioBadgeText}</span>
          </div>
          ${!q.isCashPurchase ? `
            <div class="ratio-bar-row">
              <div class="ratio-bar-meta">
                <span>GDS (PITH + 50% Strata)</span>
                <strong class="num ${q.gdsPass ? 'green' : 'rose'}">${fmtPct(q.gdsPct, 2)} / ${q.gdsLimitPct}%</strong>
              </div>
              <div class="ratio-track">
                <div class="ratio-fill ${q.gdsPass ? 'fill-pass' : 'fill-fail'}" style="width:${gdsW.toFixed(2)}%"></div>
                <div class="ratio-tick" style="left:${gdsTick.toFixed(2)}%" title="39% GDS insured guideline reference"><span>39%</span></div>
              </div>
            </div>
            <div class="ratio-bar-row">
              <div class="ratio-bar-meta">
                <span>TDS (GDS + Other Debts)</span>
                <strong class="num ${q.tdsPass ? 'green' : 'rose'}">${fmtPct(q.tdsPct, 2)} / ${q.tdsLimitPct}%</strong>
              </div>
              <div class="ratio-track">
                <div class="ratio-fill ${q.tdsPass ? 'fill-pass' : 'fill-fail'}" style="width:${tdsW.toFixed(2)}%"></div>
                <div class="ratio-tick" style="left:${tdsTick.toFixed(2)}%" title="44% TDS insured guideline reference"><span>44%</span></div>
              </div>
            </div>
            <p class="sim-footnote"><strong>Ratio Check:</strong> ${ratioSummaryNote} ${esc(q.stressTestNote)} Qualifying Rate: <strong class="num">${fmtPct(q.qualifyingRatePct, 2)}</strong> (Qualifying P&amp;I: <strong class="num">${fmtCur(q.qualifyingPI)}/mo</strong> vs. Actual Contract P&amp;I: <strong class="num">${fmtCur(q.contractPI)}/mo</strong>). <em>Guideline Scope:</em> 39% GDS / 44% TDS markers reflect standard CMHC insured maximums. CMHC Purchase / Home Start specifies a minimum credit score of 600 for at least one borrower or guarantor (with possible alternative creditworthiness methods); individual lenders or insurers may still apply stricter internal ratio overlays.</p>
          ` : `<p class="sim-footnote">${ratioSummaryNote}</p>`}
        </div>

        <div class="sim-two-col">
          <div class="sim-subpanel">
            <h4>Mortgage &amp; ${breakdownHeading} Breakdown</h4>
            <dl class="sim-dl">
              <div><dt>Base Loan / LTV</dt><dd class="num">${q.isCashPurchase ? '$0 (0.00% — Cash Purchase)' : `${fmtCur(q.cmhc.baseLoan, 0)} (${fmtPct(q.cmhc.ltv, 2)})`}</dd></div>
              <div><dt>Tiered Min. Down Payment</dt><dd class="num">${fmtCur(q.minDown.minDown, 0)}</dd></div>
              <div><dt>CMHC Premium (${q.isCashPurchase ? 'N/A' : fmtPct(q.cmhc.totalRatePct, 2) + (q.cmhc.surchargePct > 0 ? ' — Home Start 30-yr' : '')})</dt><dd class="num">${q.isCashPurchase ? 'N/A' : fmtCur(q.cmhc.premiumAmount, 0)}</dd></div>
              <div><dt>BC PST on Insurance Premium</dt><dd class="num">$0 (BC exempt)</dd></div>
              <div><dt>Total Mortgage Principal</dt><dd class="num accent">${fmtCur(q.cmhc.totalLoan, 0)}</dd></div>
              <div><dt>Max Qualifying Purchase Price (${q.limitingRatio} binds)</dt><dd class="num accent">${fmtCur(q.maxQualifyingPurchasePrice, 0)}</dd></div>
            </dl>
            <p class="sim-footnote"><strong>CMHC Purchase (25-yr) vs. CMHC Home Start (30-yr, &gt;80% LTV):</strong> Home Start rates are 3.00% (80.01–85%), 3.30% (85.01–90%), 4.20% (90.01–95% traditional), and 4.70% (90.01–95% non-traditional). Federal FTHB criteria at closing (Footnote 1): (1) never purchased a home in Canada; OR (2) no occupancy of a Canadian principal residence owned by self or current spouse/partner in the current + 4 preceding calendar years; OR (3) qualifying separation after relationship breakdown for ≥ 90 days beginning in that period.</p>
          </div>
          <div class="sim-subpanel">
            <h4>BC Property Transfer Tax (2025–2026)</h4>
            <dl class="sim-dl">
              <div><dt>Gross General PTT (1% / 2% / 3% / +2% &gt;$3M)</dt><dd class="num">${fmtCur(q.ptt.grossPtt, 0)}</dd></div>
              <div><dt>Applied Exemption</dt><dd>${esc(q.ptt.exemptionLabel)}</dd></div>
              <div><dt>Exemption Savings</dt><dd class="num green">−${fmtCur(q.ptt.appliedExemption, 0)}</dd></div>
              <div><dt>Net BC PTT Payable at Closing</dt><dd class="num accent">${fmtCur(q.ptt.netPtt, 0)}</dd></div>
            </dl>
            <p class="sim-footnote"><strong>BC PTT FTHB rules (distinct from CMHC Home Start):</strong> Requires Canadian citizen/PR who has never owned a principal residence anywhere in the world + BC residency/tax-filing test. Exempts first $500K ($8,000) up to $835K FMV (phased $835K–$860K). Newly Built Home exempts 100% up to $1.10M FMV (phased $1.10M–$1.15M).</p>
          </div>
        </div>
      `;
    }

    container.querySelectorAll('[data-k]').forEach((el) => {
      const k = el.dataset.k;
      const isSelect = el.tagName === 'SELECT';
      el.addEventListener(isSelect ? 'change' : 'input', () => {
        if (k === 'mortgageType') {
          s[k] = el.value;
          renderOutput();
          return;
        }
        const minV = (k === 'purchasePrice' || k === 'grossAnnualIncome') ? 1 : 0;
        const parsed = parseLiveNumber(el.value, minV);
        if (!parsed.ok) {
          pending.add(k);
          renderOutput();
          return;
        }
        pending.delete(k);
        s[k] = parsed.value;
        renderOutput();
      });
    });

    container.querySelectorAll('[data-dp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dpVal = btn.dataset.dp === 'min'
          ? Math.ceil(M.calcMinimumDownPayment(s.purchasePrice).minDown)
          : Math.round(s.purchasePrice * parseFloat(btn.dataset.dp));
        s.downPayment = dpVal;
        pending.delete('downPayment');
        const dpInp = container.querySelector('[data-k="downPayment"]');
        if (dpInp) dpInp.value = String(dpVal);
        renderOutput();
      });
    });

    container.querySelectorAll('[data-chk]').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (chk.dataset.chk === 'j12') s.cYr = chk.checked ? 12 : 2;
        else s[chk.dataset.chk] = chk.checked;
        renderOutput();
      });
    });

    renderOutput();
  }

  /* =========================================================================
   * 4. COMMERCIAL UNDERWRITING & INCOME APPRAISAL LAB (`commercial`)
   * ========================================================================= */
  function createCommercial(container, preset) {
    const s = Object.assign({
      pgi: 320000,
      vacancyPct: 5.0,
      otherIncome: 12000,
      opEx: 96000,
      capRatePct: 5.75,
      maxLtvPct: 75,
      minDcr: 1.25,
      nominalRatePct: 5.95,
      amortYears: 25,
      cYr: 2
    }, preset || {});
    const pending = new Set();

    container.innerHTML = `
      <div class="sim-body">
        <div class="sim-controls-grid">
          <label class="sim-field">
            <span>Potential Gross Income (PGI / yr)</span>
            <input type="number" data-k="pgi" min="0" max="50000000" step="5000" value="${s.pgi}">
          </label>
          <label class="sim-field">
            <span>Vacancy &amp; Bad Debt (%)</span>
            <input type="number" data-k="vacancyPct" min="0" max="100" step="0.5" value="${s.vacancyPct}">
          </label>
          <label class="sim-field">
            <span>Other Income (Parking/Laundry / yr)</span>
            <input type="number" data-k="otherIncome" min="0" max="5000000" step="1000" value="${s.otherIncome}">
          </label>
          <label class="sim-field">
            <span>Operating Expenses (OpEx / yr)</span>
            <input type="number" data-k="opEx" min="0" max="50000000" step="2000" value="${s.opEx}">
          </label>
          <label class="sim-field">
            <span>Market Cap Rate R<sub>O</sub> (%)</span>
            <input type="number" data-k="capRatePct" min="0" max="40" step="0.25" value="${s.capRatePct}">
          </label>
          <label class="sim-field">
            <span>Max Lender LTV (%)</span>
            <input type="number" data-k="maxLtvPct" min="0" max="100" step="5" value="${s.maxLtvPct}">
          </label>
          <label class="sim-field">
            <span>Min Lender DCR (×)</span>
            <input type="number" data-k="minDcr" min="0" max="5" step="0.05" value="${s.minDcr}">
          </label>
          <label class="sim-field">
            <span>Interest Rate (% — j<sub>${s.cYr}</sub>)</span>
            <input type="number" data-k="nominalRatePct" min="0" max="30" step="0.05" value="${s.nominalRatePct}">
          </label>
          <label class="sim-field">
            <span>Amortization (Years)</span>
            <input type="number" data-k="amortYears" min="1" max="50" step="5" value="${s.amortYears}">
          </label>
        </div>
        <div class="sim-live-output" data-live-out></div>
      </div>
    `;

    const outEl = container.querySelector('[data-live-out]');

    function renderOutput() {
      const c = M.calcCommercialUnderwriting(s);
      const W = 640;
      const H = 164;
      const padL = 178;
      const padR = 112;
      const trackW = W - padL - padR;

      let chartHtml = '';
      if (c.invalid) {
        chartHtml = `<div class="sim-alert sim-alert-rose"><strong>Invalid Underwriting Parameter:</strong> ${esc(c.error)}</div>`;
      } else {
        const scaleMax = Math.max(1, c.directCapValue);
        const ltvW = Math.min(1, c.maxLoanByLtv / scaleMax) * trackW;
        const dcrW = Math.min(1, c.maxLoanByDcr / scaleMax) * trackW;
        const appW = Math.min(1, c.approvedLoan / scaleMax) * trackW;

        chartHtml = `
          <div class="sim-chart-block">
            <div class="sim-chart-head">
              <strong>Dual-Ceiling Loan Clamp: Illustrative Constrained Maximum = min(LTV Ceiling, DCR Ceiling)</strong>
              <span class="verdict-badge is-neutral">Binding Constraint: ${c.bindingConstraint}</span>
            </div>
            <svg viewBox="0 0 ${W} ${H}" class="sim-svg" role="img" aria-label="Commercial loan ceiling comparison by LTV and DCR">
              <text x="${padL - 10}" y="34" text-anchor="end" class="svg-label">Direct Cap Value</text>
              <rect x="${padL}" y="18" width="${trackW}" height="22" rx="0" class="bar-track"/>
              <text x="${padL + trackW + 10}" y="34" class="svg-val">${fmtCur(c.directCapValue, 0)}</text>

              <text x="${padL - 10}" y="72" text-anchor="end" class="svg-label">Max Loan (LTV ${s.maxLtvPct}%)</text>
              <rect x="${padL}" y="56" width="${trackW}" height="22" rx="0" class="bar-track-dim"/>
              <rect x="${padL}" y="56" width="${ltvW.toFixed(1)}" height="22" rx="0" class="${c.bindingConstraint === 'LTV' ? 'bar-principal' : 'bar-muted'}"/>
              <text x="${padL + trackW + 10}" y="72" class="svg-val">${fmtCur(c.maxLoanByLtv, 0)}</text>

              <text x="${padL - 10}" y="110" text-anchor="end" class="svg-label">Max Loan (DCR ${s.minDcr}×)</text>
              <rect x="${padL}" y="94" width="${trackW}" height="22" rx="0" class="bar-track-dim"/>
              <rect x="${padL}" y="94" width="${dcrW.toFixed(1)}" height="22" rx="0" class="${c.bindingConstraint === 'DCR' ? 'bar-interest' : 'bar-muted'}"/>
              <text x="${padL + trackW + 10}" y="110" class="svg-val">${fmtCur(c.maxLoanByDcr, 0)}</text>

              <text x="${padL - 10}" y="148" text-anchor="end" class="svg-label-strong">Constrained Maximum</text>
              <rect x="${padL}" y="132" width="${trackW}" height="22" rx="0" class="bar-track-dim"/>
              <rect x="${padL}" y="132" width="${appW.toFixed(1)}" height="22" rx="0" class="bar-pass"/>
              <line x1="${(padL + appW).toFixed(1)}" y1="52" x2="${(padL + appW).toFixed(1)}" y2="158" class="svg-term-line"/>
              <text x="${padL + trackW + 10}" y="148" class="svg-val-strong">${fmtCur(c.approvedLoan, 0)}</text>
            </svg>
          </div>`;
      }

      outEl.innerHTML = `
        ${pendingBannerHtml(pending)}
        ${chartHtml}

        <div class="sim-two-col">
          <div class="sim-subpanel">
            <h4>NOI Pro Forma &amp; Direct Capitalization</h4>
            <dl class="sim-dl">
              <div><dt>Potential Gross Income (PGI)</dt><dd class="num">${fmtCur(c.pgi, 0)}</dd></div>
              <div><dt>Less: Vacancy (${fmtPct(s.vacancyPct, 1)})</dt><dd class="num">−${fmtCur(c.vacLoss, 0)}</dd></div>
              <div><dt>Effective Gross Income (EGI)</dt><dd class="num">${fmtCur(c.egi, 0)}</dd></div>
              <div><dt>Less: Operating Expenses (${fmtPct(c.opExRatioPct, 1)} of EGI)</dt><dd class="num">−${fmtCur(c.opEx, 0)}</dd></div>
              <div><dt>Net Operating Income (NOI)</dt><dd class="num accent">${fmtCur(c.noi, 0)}</dd></div>
              <div><dt>Direct Cap Value (NOI ÷ ${fmtPct(s.capRatePct, 2)})</dt><dd class="num accent">${c.invalid ? 'Undefined' : fmtCur(c.directCapValue, 0)}</dd></div>
            </dl>
          </div>
          <div class="sim-subpanel">
            <h4>Underwriting Ratios at Illustrative Constrained Maximum</h4>
            <dl class="sim-dl">
              <div><dt>Illustrative Constrained Maximum</dt><dd class="num accent">${c.invalid ? '—' : fmtCur(c.approvedLoan, 0)}</dd></div>
              <div><dt>Implied LTV / Implied DCR</dt><dd class="num">${c.invalid ? '—' : `${fmtPct(c.actualLtvPct, 2)} / ${c.actualDcr.toFixed(2)}×`}</dd></div>
              <div><dt>Monthly / Annual Debt Service</dt><dd class="num">${c.invalid ? '—' : `${fmtCur(c.actualMonthlyPmt, 0)} / ${fmtCur(c.actualAnnualDS, 0)}`}</dd></div>
              <div><dt>Debt Yield (NOI ÷ Loan)</dt><dd class="num">${c.invalid ? '—' : fmtPct(c.debtYieldPct, 2)}</dd></div>
              <div><dt>Break-Even Occupancy Ratio</dt><dd class="num">${c.invalid ? '—' : fmtPct(c.breakEvenOccupancyPct, 1)}</dd></div>
            </dl>
            <p class="sim-footnote">Illustrative underwriting sizing only — not a lender commitment or credit approval. Compounding assumption: ${esc(compoundingLabel(s.cYr))}.</p>
          </div>
        </div>
      `;
    }

    container.querySelectorAll('[data-k]').forEach((el) => {
      const k = el.dataset.k;
      el.addEventListener('input', () => {
        // Allow typing 0 on capRatePct / minDcr / amortYears so calcCommercialUnderwriting surfaces its explicit validation banner
        const parsed = parseLiveNumber(el.value, 0);
        if (!parsed.ok) {
          pending.add(k);
          renderOutput();
          return;
        }
        pending.delete(k);
        s[k] = parsed.value;
        renderOutput();
      });
    });

    renderOutput();
  }

  /* =========================================================================
   * 5. REFINANCING (IRD vs 3-MO), BROKERAGE FEE APR & VTB MARKET VALUE (`refi-vtb`)
   * ========================================================================= */
  function createRefiVtb(container, preset) {
    const s = Object.assign({
      tab: 'refi',
      balance: 450000,
      currentRatePct: 6.19,
      comparisonRatePct: 4.49,
      remainingMonths: 28,
      newRatePct: 4.39,
      remainingAmortYears: 20,
      legalFees: 1200,
      faceValue: 250000,
      feesDeducted: 12500,
      contractRatePct: 11.5,
      feeAmortYears: 25,
      feeTermYears: 1,
      loanCategory: 'consumer',
      nominalPrice: 950000,
      vtbDownPayment: 200000,
      vtbRatePct: 3.25,
      marketRatePct: 5.75,
      vtbAmortYears: 25,
      vtbTermYears: 5,
      cYr: 2
    }, preset || {});

    function mountTab() {
      const pending = new Set();
      let controlsHtml = '';

      if (s.tab === 'refi') {
        controlsHtml = `
          <div class="sim-controls-grid">
            <label class="sim-field"><span>Current Mortgage Balance ($)</span><input type="number" data-k="balance" min="1" step="5000" value="${s.balance}"></label>
            <label class="sim-field"><span>Current Contract Rate (% j₂)</span><input type="number" data-k="currentRatePct" min="0" step="0.05" value="${s.currentRatePct}"></label>
            <label class="sim-field"><span>Lender Comparison Rate (% j₂)</span><input type="number" data-k="comparisonRatePct" min="0" step="0.05" value="${s.comparisonRatePct}"></label>
            <label class="sim-field"><span>Remaining Term (Months)</span><input type="number" data-k="remainingMonths" min="1" max="120" value="${s.remainingMonths}"></label>
            <label class="sim-field"><span>New Refinance Rate (% j₂)</span><input type="number" data-k="newRatePct" min="0" step="0.05" value="${s.newRatePct}"></label>
            <label class="sim-field"><span>Legal / Discharge Fees ($)</span><input type="number" data-k="legalFees" min="0" step="100" value="${s.legalFees}"></label>
          </div>`;
      } else if (s.tab === 'fees') {
        controlsHtml = `
          <div class="sim-controls-grid">
            <label class="sim-field"><span>Mortgage Face Value ($)</span><input type="number" data-k="faceValue" min="1" step="5000" value="${s.faceValue}"></label>
            <label class="sim-field"><span>Upfront Fees / Lender Bonus Deducted ($)</span><input type="number" data-k="feesDeducted" min="0" step="500" value="${s.feesDeducted}"></label>
            <label class="sim-field"><span>Stated Contract Rate (% j₂)</span><input type="number" data-k="contractRatePct" min="0" step="0.25" value="${s.contractRatePct}"></label>
            <label class="sim-field"><span>Amortization (Years)</span><input type="number" data-k="feeAmortYears" min="1" max="30" value="${s.feeAmortYears}"></label>
            <label class="sim-field"><span>Loan Term (Years)</span><input type="number" data-k="feeTermYears" min="1" max="10" value="${s.feeTermYears}"></label>
            <label class="sim-field"><span>Borrower / Loan Category (s. 347 / SOR/2024-114)</span>
              <select data-k="loanCategory">
                <option value="consumer" ${s.loanCategory === 'consumer' ? 'selected' : ''}>Consumer / Individual (35% APR cap)</option>
                <option value="commercial-small" ${s.loanCategory === 'commercial-small' ? 'selected' : ''}>Commercial ≤ $10,000 (35% APR cap)</option>
                <option value="commercial-mid" ${s.loanCategory === 'commercial-mid' ? 'selected' : ''}>Commercial &gt;$10,000–$500,000 (48% APR cap)</option>
                <option value="commercial-large" ${s.loanCategory === 'commercial-large' ? 'selected' : ''}>Commercial &gt;$500,000 (Conditional Exemption)</option>
              </select>
            </label>
          </div>`;
      } else {
        controlsHtml = `
          <div class="sim-controls-grid">
            <label class="sim-field"><span>Nominal Sale Price ($)</span><input type="number" data-k="nominalPrice" min="1" step="10000" value="${s.nominalPrice}"></label>
            <label class="sim-field"><span>Cash Down Payment ($)</span><input type="number" data-k="vtbDownPayment" min="0" step="10000" value="${s.vtbDownPayment}"></label>
            <label class="sim-field"><span>VTB Contract Rate (% j₂)</span><input type="number" data-k="vtbRatePct" min="0" step="0.25" value="${s.vtbRatePct}"></label>
            <label class="sim-field"><span>Current Market Rate (% j₂)</span><input type="number" data-k="marketRatePct" min="0" step="0.25" value="${s.marketRatePct}"></label>
            <label class="sim-field"><span>VTB Amortization (Years)</span><input type="number" data-k="vtbAmortYears" min="1" max="30" value="${s.vtbAmortYears}"></label>
            <label class="sim-field"><span>VTB Term (Years)</span><input type="number" data-k="vtbTermYears" min="1" max="10" value="${s.vtbTermYears}"></label>
          </div>`;
      }

      container.innerHTML = `
        <div class="sim-body">
          <div class="notion-tabs" role="tablist">
            <button type="button" class="notion-tab ${s.tab === 'refi' ? 'is-active' : ''}" data-tab="refi">Refi &amp; IRD Break-Even</button>
            <button type="button" class="notion-tab ${s.tab === 'fees' ? 'is-active' : ''}" data-tab="fees">Fees &amp; Effective APR (s. 347)</button>
            <button type="button" class="notion-tab ${s.tab === 'vtb' ? 'is-active' : ''}" data-tab="vtb">VTB Market Value</button>
          </div>
          ${controlsHtml}
          <div class="sim-live-output" data-live-out></div>
        </div>
      `;

      const outEl = container.querySelector('[data-live-out]');

      function renderOutput() {
        if (s.tab === 'refi') {
          const r = M.calcRefinanceBreakEven(s);
          const maxPen = Math.max(1, r.threeMonthInterest, r.irdPenalty);
          const w3 = (r.threeMonthInterest / maxPen) * 100;
          const wIrd = (r.irdPenalty / maxPen) * 100;

          outEl.innerHTML = `
            ${pendingBannerHtml(pending)}
            <div class="ratio-visual-block">
              <div class="ratio-verdict-row">
                <strong>Illustrative Contract Prepayment Formula: max(3-Month Interest, IRD)</strong>
                <span class="verdict-badge ${r.worthRefinancing ? 'is-pass' : 'is-fail'}">${r.worthRefinancing ? 'Illustrative Net Gain' : 'Penalty Outweighs Savings'}</span>
              </div>
              <div class="ratio-bar-row">
                <div class="ratio-bar-meta"><span>3-Month Interest (illustrative)</span><strong class="num">${fmtCur(r.threeMonthInterest, 0)}</strong></div>
                <div class="ratio-track"><div class="ratio-fill ${r.penaltyType === '3-Month Interest' ? 'fill-warm' : 'fill-muted'}" style="width:${w3.toFixed(1)}%"></div></div>
              </div>
              <div class="ratio-bar-row">
                <div class="ratio-bar-meta"><span>Interest Rate Differential — IRD (illustrative)</span><strong class="num">${fmtCur(r.irdPenalty, 0)}</strong></div>
                <div class="ratio-track"><div class="ratio-fill ${r.penaltyType === 'IRD' ? 'fill-warm' : 'fill-muted'}" style="width:${wIrd.toFixed(1)}%"></div></div>
              </div>
            </div>

            <div class="sim-metrics-strip">
              <div class="sim-metric"><span class="sim-metric-label">Illustrative Penalty (${r.penaltyType})</span><strong class="sim-metric-val num">${fmtCur(r.penalty, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Total Switch Cost</span><strong class="sim-metric-val num">${fmtCur(r.totalSwitchCost, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Monthly Payment Savings</span><strong class="sim-metric-val accent num">${fmtCur(r.monthlySavings)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">PV of Payment Savings</span><strong class="sim-metric-val num">${fmtCur(r.pvOfSavings, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Net Economic Gain (incl. OSB)</span><strong class="sim-metric-val ${r.worthRefinancing ? 'green' : 'rose'} num">${fmtCur(r.netGainTotalEconomic, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Simple Break-Even</span><strong class="sim-metric-val num">${Number.isFinite(r.simpleBreakEvenMonths) ? r.simpleBreakEvenMonths.toFixed(1) + ' mo' : 'Never'}</strong></div>
            </div>
            <p class="sim-footnote"><strong>Illustrative Contract Formula Note:</strong> Actual prepayment privileges, comparison rates (posted rate vs. discounted rate vs. Government of Canada bond yield), and IRD methodologies vary significantly across lenders and individual mortgage contracts. For non-corporate mortgages whose principal or interest is not contractually payable until &gt;5 years after the mortgage date, <em>Interest Act</em> s. 10 provides a statutory payoff right after Year 5 with 3 months’ further interest (excluding corporate mortgages and prescribed entities under s. 10(2)). Assumes j₂ semi-annual compounding.</p>
          `;
        } else if (s.tab === 'fees') {
          const f = M.calcEffectiveCostWithFees({
            faceValue: s.faceValue,
            feesDeducted: s.feesDeducted,
            contractRatePct: s.contractRatePct,
            amortYears: s.feeAmortYears,
            termYears: s.feeTermYears,
            cYr: s.cYr,
            loanCategory: s.loanCategory
          });

          outEl.innerHTML = `
            ${pendingBannerHtml(pending)}
            <div class="sim-alert ${f.s347Flagged ? 'sim-alert-rose' : 'sim-alert-neutral'}">
              <strong>${esc(f.s347Status)} (Non-Conclusive Educational Indicator)</strong>
              <p>${esc(f.s347Note)}</p>
            </div>

            <div class="sim-metrics-strip">
              <div class="sim-metric"><span class="sim-metric-label">Net Proceeds Advanced</span><strong class="sim-metric-val num">${fmtCur(f.netProceeds, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Monthly Payment (on Face)</span><strong class="sim-metric-val num">${fmtCur(f.contractPmt)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Term-End OSB</span><strong class="sim-metric-val num">${fmtCur(f.termOsb, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Effective Nominal j₂</span><strong class="sim-metric-val accent num">${fmtPct(f.effectiveJ2Pct, 2)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Illustrative Monthly-Payment APR (j₁₂ = 12×i<sub>mo</sub>)</span><strong class="sim-metric-val ${f.s347Flagged ? 'rose' : 'accent'} num">${fmtPct(f.effectiveJ12Pct, 2)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Effective Annual Rate (EAR)</span><strong class="sim-metric-val num">${fmtPct(f.effectiveEarPct, 2)}</strong></div>
            </div>
            <p class="sim-footnote"><strong>Methodology &amp; Statutory Scope:</strong> Here <code>j₁₂ = 12 × i_mo</code> is shown as an <strong>illustrative monthly-payment APR estimate</strong> for the assumed equal monthly cash flows. <em>Criminal Code</em> s. 347 (eff. Jan 1, 2025) defines a criminal rate as an APR exceeding 35% calculated in accordance with <em>generally accepted actuarial practices and principles</em> on statutorily defined <em>credit advanced</em> (the statute does not itself prescribe <code>j₁₂</code>, and excludes certain items such as official public fees and permitted insurance charges). Under <code>SOR/2024-114</code>, conditional commercial-loan non-application rules cap loans &gt;$10,000–$500,000 at 48% APR and exempt commercial loans &gt;$500,000. Any flag above is strictly educational and non-conclusive.</p>
          `;
        } else {
          const v = M.calcVtbMarketValue({
            nominalPrice: s.nominalPrice,
            downPayment: s.vtbDownPayment,
            vtbRatePct: s.vtbRatePct,
            marketRatePct: s.marketRatePct,
            amortYears: s.vtbAmortYears,
            termYears: s.vtbTermYears,
            cYr: s.cYr
          });
          const maxVal = Math.max(1, v.vtbFace, v.vtbMarketValue);
          const wFace = (v.vtbFace / maxVal) * 100;
          const wPv = (v.vtbMarketValue / maxVal) * 100;

          outEl.innerHTML = `
            ${pendingBannerHtml(pending)}
            <div class="ratio-visual-block">
              <div class="ratio-verdict-row">
                <strong>VTB Face Value vs. Market Present Value (Discounted at ${fmtPct(s.marketRatePct, 2)} j₂)</strong>
                <span class="verdict-badge is-neutral">Financing ${v.financingPremium >= 0 ? 'Premium' : 'Discount'}: ${fmtCur(Math.abs(v.financingPremium), 0)}</span>
              </div>
              <div class="ratio-bar-row">
                <div class="ratio-bar-meta"><span>VTB Face Value (Nominal Loan)</span><strong class="num">${fmtCur(v.vtbFace, 0)}</strong></div>
                <div class="ratio-track"><div class="ratio-fill fill-muted" style="width:${wFace.toFixed(1)}%"></div></div>
              </div>
              <div class="ratio-bar-row">
                <div class="ratio-bar-meta"><span>Market Present Value of VTB Cash Flows</span><strong class="num accent">${fmtCur(v.vtbMarketValue, 0)}</strong></div>
                <div class="ratio-track"><div class="ratio-fill fill-accent" style="width:${wPv.toFixed(1)}%"></div></div>
              </div>
            </div>

            <div class="sim-metrics-strip">
              <div class="sim-metric"><span class="sim-metric-label">VTB Monthly PMT</span><strong class="sim-metric-val num">${fmtCur(v.vtbPmt)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">VTB Term-End OSB</span><strong class="sim-metric-val num">${fmtCur(v.vtbTermOsb, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">PV of VTB at Market Rate</span><strong class="sim-metric-val accent num">${fmtCur(v.vtbMarketValue, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Cash-Equivalent Market Value</span><strong class="sim-metric-val green num">${fmtCur(v.cashEquivalentPrice, 0)}</strong></div>
            </div>
            <p class="sim-footnote">When a seller offers below-market VTB financing, buyers pay a higher nominal purchase price. Appraisers discount the VTB payment stream and term OSB at the market rate (j₂) to strip out the financing premium.</p>
          `;
        }
      }

      container.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => { s.tab = btn.dataset.tab; mountTab(); });
      });

      container.querySelectorAll('[data-k]').forEach((el) => {
        const k = el.dataset.k;
        const isSelect = el.tagName === 'SELECT';
        el.addEventListener(isSelect ? 'change' : 'input', () => {
          if (k === 'loanCategory') {
            s[k] = el.value;
            renderOutput();
            return;
          }
          const minV = ['balance', 'remainingMonths', 'faceValue', 'feeAmortYears', 'feeTermYears', 'nominalPrice', 'vtbAmortYears', 'vtbTermYears'].includes(k) ? 1 : 0;
          const parsed = parseLiveNumber(el.value, minV);
          if (!parsed.ok) {
            pending.add(k);
            renderOutput();
            return;
          }
          pending.delete(k);
          s[k] = parsed.value;
          renderOutput();
        });
      });

      renderOutput();
    }

    mountTab();
  }

  /* =========================================================================
   * 6. BC TORRENS PRIORITY STACK & FORECLOSURE TIMELINE (`title-foreclosure`)
   * ========================================================================= */
  const FORECLOSURE_STAGES = [
    {
      step: 1,
      title: 'Default & Demand Letter',
      timing: 'Day 1 – 30+',
      actor: 'Mortgagee (Lender)',
      summary: 'Borrower misses scheduled payment, property tax, insurance, or covenant. Lender issues a formal Demand Letter (and notice of default) demanding arrears or full acceleration under the mortgage terms.',
      examKey: 'In BC, mortgages are charges registered on Torrens title (Land Title Act), NOT conveyances of legal title. Because BC uses judicial foreclosure through the BC Supreme Court, the lender cannot unilaterally seize title without court supervision.'
    },
    {
      step: 2,
      title: 'Petition Filed in BC Supreme Court',
      timing: 'Month 1 – 2',
      actor: 'Petitioner (Lender) vs. Respondents',
      summary: 'Lender files a Foreclosure Petition and registers a Certificate of Pending Litigation (CPL) on title. All subsequent chargeholders (2nd mortgagees, lienholders, judgment creditors) and tenants must be named as respondents so their interests can be bound.',
      examKey: 'Missing a junior registered chargeholder means that junior charge may survive foreclosure! Priority is governed by registration date/time under the BC Land Title Act (subject to statutory super-priorities).'
    },
    {
      step: 3,
      title: 'Order Nisi & 6-Month Redemption Period',
      timing: 'Default 6 Months',
      actor: 'BC Supreme Court Judge / Associate Judge',
      summary: 'The court grants an Order Nisi fixing the exact debt owed (principal, accrued interest, legal costs), setting the redemption period (standard 6 months in BC, though the court can shorten it if equity is nil/property is abandoned or extend it if substantial equity exists), and granting judgment on the personal covenant.',
      examKey: 'During the redemption period, the borrower can redeem by paying the full amount owing plus costs (or reinstate arrears if allowed by Law and Equity Act s. 25 / mortgage terms). Lender can also apply for Order for Conduct of Sale after or even during redemption.'
    },
    {
      step: 4,
      title: 'Redemption Period Expires Unpaid',
      timing: 'End of Month 6+',
      actor: 'Petitioner or Subsequent Chargeholder',
      summary: 'If the borrower fails to redeem by the last day of the redemption period, the lender must elect one of two final remedies: (A) Order Absolute of Foreclosure, or (B) Court-Approved Judicial Sale (Order for Conduct of Sale).',
      examKey: 'This election is one of the highest-frequency BC exam traps! Choosing Order Absolute vs. Judicial Sale directly determines whether the lender can pursue the borrower personally for any shortfall.'
    },
    {
      step: 5,
      title: 'Order Absolute vs. Order for Conduct of Sale',
      timing: 'Month 7 – 10+',
      actor: 'BC Supreme Court',
      summary: 'Under Order Absolute, the lender becomes the registered fee-simple owner free of subsequent charges — but Law and Equity Act s. 32 EXTINGUISHES the lender’s right to sue the borrower on the personal covenant for any deficiency. Under Conduct of Sale, the property is marketed, competing bids appear in court (sealed-bid court approval), and proceeds pay out the priority waterfall.',
      examKey: 'Order Absolute = take title + wipe out junior charges + NO deficiency claim (s. 32). Judicial Sale = sell under court supervision + distribute proceeds by priority + RETAIN personal covenant claim for any deficiency!'
    },
    {
      step: 6,
      title: 'Distribution, Deficiency & Personal Covenant',
      timing: 'Post-Sale Closing',
      actor: 'Court / Chargeholders / Borrower',
      summary: 'After a court-approved sale closes, net proceeds pay out strictly in priority order (super-priorities first, then registered charges by timestamp). Any surplus returns to the borrower; any unpaid shortfall remains an unsecured judgment against the borrower (and guarantors) on the personal covenant.',
      examKey: 'CMHC-insured lenders typically pursue Conduct of Sale so CMHC/insurer can subrogate against the borrower for the deficiency if needed. Under Order Absolute, even if the lender later sells the property at a loss, they cannot re-open the personal covenant.'
    }
  ];

  function createTitleForeclosure(container, preset) {
    const s = Object.assign({
      tab: 'priority',
      saleProceeds: 740000,
      stageIdx: 0,
      charges: [
        {
          name: 'Municipal Property Taxes (Community Charter s. 250 — special charge ahead of all claims except the Crown without registration)',
          rank: 'Super-Priority',
          amount: 11500
        },
        {
          name: 'Qualifying Strata Lien — Strata Fees & Special Levies, excl. bylaw fines (Strata Property Act s. 116(1)(a)–(b), s. 116(3); subject to s. 116(5) exceptions)',
          rank: 'Super-Priority*',
          amount: 8500
        },
        {
          name: '1st Registered Mortgage — Pre-Lien Advances (Builders Lien Act s. 32(1) — good-faith advances before lien filing rank AHEAD)',
          rank: '1st Charge (Pre-Lien)',
          amount: 540000
        },
        {
          name: 'Builders Lien — Filed After Initial Advance (Builders Lien Act s. 32(2) — behind pre-lien advances, ahead of non-court-ordered post-lien advances)',
          rank: 'Statutory Lien',
          amount: 24000
        },
        {
          name: '1st Mortgage — Post-Lien Further Advance, No s. 32(5)–(6) Court Order (Builders Lien Act s. 32(2) — subordinated behind filed builders lien)',
          rank: 'Post-Lien Advance',
          amount: 40000
        },
        {
          name: '2nd Registered Mortgage — LTSA Registration Priority (Land Title Act s. 28)',
          rank: '2nd Charge',
          amount: 165000
        },
        {
          name: 'Subsequent Registered Judgment (Land Title Act s. 28)',
          rank: '3rd Charge',
          amount: 40000
        }
      ]
    }, preset || {});

    function mountTab() {
      const pending = new Set();

      if (s.tab === 'priority') {
        container.innerHTML = `
          <div class="sim-body">
            <div class="notion-tabs" role="tablist">
              <button type="button" class="notion-tab is-active" data-tab="priority">Priority &amp; Payout Waterfall</button>
              <button type="button" class="notion-tab" data-tab="foreclosure">BC Supreme Court Foreclosure Stepper</button>
            </div>
            <div class="sim-controls-grid">
              <label class="sim-field sim-field-wide">
                <span>Net Court-Approved Sale Proceeds: <strong class="num accent" data-proceeds-lbl>${fmtCur(s.saleProceeds, 0)}</strong></span>
                <input type="range" data-proceeds min="200000" max="1100000" step="10000" value="${s.saleProceeds}">
              </label>
            </div>

            <div data-wf-pending></div>

            <div class="waterfall-list">
              ${s.charges.map((item, idx) => `
                <div class="wf-row" data-wf-row="${idx}">
                  <div class="wf-top">
                    <div class="wf-title">
                      <span class="wf-rank">${esc(item.rank)}</span>
                      <strong>${esc(item.name)}</strong>
                    </div>
                    <div class="wf-claim-edit">
                      <label>Claim $ <input type="number" class="hp-mini-in wf-in" data-charge="${idx}" step="5000" min="0" value="${item.amount}"></label>
                    </div>
                  </div>
                  <div class="ratio-track">
                    <div class="ratio-fill" data-wf-bar="${idx}" style="width:0%"></div>
                  </div>
                  <div class="wf-bottom num" data-wf-meta="${idx}"></div>
                </div>`).join('')}
            </div>

            <div class="sim-metrics-strip" data-wf-summary></div>
            <p class="sim-footnote"><strong>Scenario Assumptions (BC <em>Builders Lien Act</em> s. 32 &amp; <em>Strata Property Act</em> s. 116):</strong> Under <em>Builders Lien Act</em> s. 32(1), mortgage advances secured in good faith <em>before</em> a builders lien is filed rank <strong>ahead</strong> of the later-filed lien; under s. 32(2), the filed builders lien ranks ahead of <em>post-lien</em> further mortgage advances unless court-ordered under s. 32(5)–(6). Unpaid municipal property taxes (<em>Community Charter</em> s. 250) rank ahead of all claims except the Crown. The illustrative qualifying strata lien covers unpaid <strong>strata fees and special levies</strong> (<em>SPA</em> s. 116(1)(a)–(b), excluding bylaw fines under s. 116(3)). <strong>*Statutory Exceptions (<em>SPA</em> s. 116(5)):</strong> A strata lien does <strong>not</strong> take super-priority over (a) the s. 116(1)(d) judgment-share portion, (b) Crown charges (other than a mortgage of land), or (c) <strong>Builders Lien Act</strong> charges—so where a valid Builders Lien competes with a Strata Lien under s. 116(5)(c), the Strata Lien does not leapfrog the Builders Lien.</p>
          </div>
        `;

        const proceedsLbl = container.querySelector('[data-proceeds-lbl]');
        const pendingHost = container.querySelector('[data-wf-pending]');
        const summaryEl = container.querySelector('[data-wf-summary]');

        function updateWaterfallInPlace() {
          const wf = M.calcPriorityWaterfall(s.saleProceeds, s.charges);
          if (proceedsLbl) proceedsLbl.textContent = fmtCur(s.saleProceeds, 0);
          if (pendingHost) pendingHost.innerHTML = pendingBannerHtml(pending);

          wf.allocations.forEach((item, idx) => {
            const pct = item.claim > 0 ? (item.paid / item.claim) * 100 : 100;
            const cls = item.shortfall <= 0.01 ? 'fill-pass' : (item.paid > 0 ? 'fill-warm' : 'fill-fail');
            const bar = container.querySelector(`[data-wf-bar="${idx}"]`);
            if (bar) {
              bar.className = 'ratio-fill ' + cls;
              bar.style.width = pct.toFixed(1) + '%';
            }
            const meta = container.querySelector(`[data-wf-meta="${idx}"]`);
            if (meta) {
              meta.innerHTML = `
                <span>Paid: <strong>${fmtCur(item.paid, 0)}</strong> (${pct.toFixed(0)}%)</span>
                <span class="${item.shortfall > 0 ? 'rose' : 'green'}">${item.shortfall > 0 ? 'Deficiency: ' + fmtCur(item.shortfall, 0) : item.status}</span>`;
            }
          });

          if (summaryEl) {
            const totalClaims = wf.allocations.reduce((a, b) => a + b.claim, 0);
            summaryEl.innerHTML = `
              <div class="sim-metric"><span class="sim-metric-label">Net Sale Proceeds</span><strong class="sim-metric-val num">${fmtCur(wf.saleProceeds, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Total Claims on Title</span><strong class="sim-metric-val num">${fmtCur(totalClaims, 0)}</strong></div>
              <div class="sim-metric"><span class="sim-metric-label">Borrower Equity Surplus</span><strong class="sim-metric-val ${wf.borrowerSurplus > 0 ? 'green' : ''} num">${fmtCur(wf.borrowerSurplus, 0)}</strong></div>`;
          }
        }

        const slider = container.querySelector('[data-proceeds]');
        if (slider) {
          slider.addEventListener('input', () => {
            s.saleProceeds = parseFloat(slider.value);
            updateWaterfallInPlace();
          });
        }
        container.querySelectorAll('[data-charge]').forEach((inp) => {
          inp.addEventListener('input', () => {
            const idx = parseInt(inp.dataset.charge, 10);
            const parsed = parseLiveNumber(inp.value, 0);
            if (!parsed.ok) {
              pending.add('charge-' + idx);
              updateWaterfallInPlace();
              return;
            }
            pending.delete('charge-' + idx);
            s.charges[idx].amount = parsed.value;
            updateWaterfallInPlace();
          });
        });

        updateWaterfallInPlace();
      } else {
        const st = FORECLOSURE_STAGES[s.stageIdx] || FORECLOSURE_STAGES[0];
        container.innerHTML = `
          <div class="sim-body">
            <div class="notion-tabs" role="tablist">
              <button type="button" class="notion-tab" data-tab="priority">Priority &amp; Payout Waterfall</button>
              <button type="button" class="notion-tab is-active" data-tab="foreclosure">BC Supreme Court Foreclosure Stepper</button>
            </div>
            <div class="stepper-nav" role="tablist">
              ${FORECLOSURE_STAGES.map((x, idx) => `
                <button type="button" class="stepper-btn ${idx === s.stageIdx ? 'is-active' : ''}" data-step="${idx}">
                  <span class="stepper-num">${x.step}</span>
                  <span>${esc(x.title.split('&')[0].trim())}</span>
                </button>`).join('')}
            </div>

            <div class="stepper-stage">
              <div class="stepper-meta">
                <span>Stage ${st.step} of ${FORECLOSURE_STAGES.length}</span>
                <span>Typical Timing: <strong>${esc(st.timing)}</strong></span>
                <span>Key Actor: <strong>${esc(st.actor)}</strong></span>
              </div>
              <h4>${esc(st.title)}</h4>
              <p>${esc(st.summary)}</p>
              <div class="callout callout-exam-trap">
                <div class="callout-tag">Exam Distinction</div>
                <p>${esc(st.examKey)}</p>
              </div>
              <div class="stepper-controls">
                <button type="button" class="btn btn-secondary" data-nav="prev" ${s.stageIdx === 0 ? 'disabled' : ''}>Previous Stage</button>
                <button type="button" class="btn btn-primary" data-nav="next" ${s.stageIdx === FORECLOSURE_STAGES.length - 1 ? 'disabled' : ''}>Next Stage</button>
              </div>
            </div>
          </div>
        `;

        container.querySelectorAll('[data-step]').forEach((btn) => {
          btn.addEventListener('click', () => { s.stageIdx = parseInt(btn.dataset.step, 10); mountTab(); });
        });
        container.querySelectorAll('[data-nav]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (btn.dataset.nav === 'prev' && s.stageIdx > 0) s.stageIdx--;
            if (btn.dataset.nav === 'next' && s.stageIdx < FORECLOSURE_STAGES.length - 1) s.stageIdx++;
            mountTab();
          });
        });
      }

      container.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => { s.tab = btn.dataset.tab; mountTab(); });
      });
    }

    mountTab();
  }

  /* =========================================================================
   * 7. 2026 MSA LICENSING & FINTRAC COMPLIANCE CHECKER (`msa-compliance`)
   * ========================================================================= */
  const MSA_SCENARIOS = [
    {
      id: 'originate',
      label: 'Originating a Residential Mortgage for a Borrower',
      level: 'Mortgage Broker (individual) acting on behalf of a licensed Mortgage Brokerage overseen by a Principal Broker',
      category: 'Dealing in mortgages (MSA Rules s. 2)',
      forms: [
        'Representation Disclosure (MSA Rules s. 68 — Form 1A): Required before providing dealing or trading services, subject to s. 68(3)’s limited factual-response exception (providing factual responses to general questions without soliciting/receiving motivation, financial qualifications, or needs)',
        'Risks to Unrepresented Party (MSA Rules s. 69): Required before providing services to or on behalf of an unrepresented party, subject to s. 69(3) excluding permitted persons',
        'Suitability & Material Risks (MSA Rules s. 70): Requires reasonable steps to ensure suitability of a mortgage/transaction presented to a borrower or lender and disclosure of material risks, subject to s. 70(3) exceptions (client of another licensee, consenting licensee in approved form, non-individual permitted person, or individual permitted person on a non-qualified syndicated mortgage)',
        'Non-Client Remuneration (MSA Rules s. 71): Prompt disclosure of non-client remuneration (s. 71(3) designated agent; s. 71(4) related brokerage) — distinct from s. 72 Form 4',
        'Expected Remuneration (MSA Rules s. 72 — Form 4): Mandatory when presenting potential mortgage commitments; under s. 72(3), monetary remuneration must be expressed as a dollar amount',
        'Direct or Indirect Transaction Interest (MSA Rules s. 74): Disclose specified direct/indirect interest of licensee, associate, or related party at least 2 business days before entering mortgage agreement or signing mortgage instrument (whichever is earlier), plus BPCPA Cost of Credit / APR disclosure for consumer mortgages'
      ],
      fintrac: 'YES — Independently regulated reporting entity under PCMLTFA (eff. Oct 11, 2024). Must verify borrower identity, perform third-party determination, screen PEP/HIO, maintain 5-year records, and file STRs/LCTRs/LVCTRs independently of the lender.',
      note: 'Replaced MBA "submortgage broker registration" on October 13, 2026. Client confidentiality lasts indefinitely unless consent is given or disclosure is required by law.'
    },
    {
      id: 'trading',
      label: 'Buying, Selling, or Syndicating Existing Mortgages',
      level: 'Mortgage Broker (individual) licensed through a Mortgage Brokerage with a Principal Broker',
      category: 'Trading in mortgages (MSA Rules s. 2)',
      forms: [
        'Representation Disclosure (MSA Rules s. 68): Required before providing trading services, subject to s. 68(3)’s limited factual-response exception',
        'Risks to Unrepresented Party (MSA Rules s. 69): Required before serving an unrepresented party, subject to s. 69(3) excluding permitted persons',
        'Suitability & Material Risks (MSA Rules s. 70): Reasonable steps to ensure suitability and disclose material risks to the borrower or lender/investor, subject to s. 70(3) exceptions (including permitted-person carve-outs on non-qualified syndicated mortgages)',
        'Non-Client Remuneration (s. 71(3)/(4)) & Direct/Indirect Interest Disclosure (s. 74 — ≤ 2 business days before agreement or instrument signing, whichever is earlier), plus BC Securities Commission prospectus-exemption rules where syndicated'
      ],
      fintrac: 'YES — Reporting entity obligations apply (client ID, beneficial ownership of corporate investors, third-party determination, STR/LCTR/LVCTR, 5-year retention, 5-element compliance program).',
      note: 'Trading covers buying, selling, or exchanging existing mortgages or fractional interests in mortgages for remuneration.'
    },
    {
      id: 'servicing',
      label: 'Administering / Servicing Payments for Private Lenders',
      level: 'Mortgage Brokerage (with Principal Broker) and licensed individual Mortgage Brokers carrying out servicing activities',
      category: 'Administering mortgages (MSA Rules s. 2)',
      forms: [
        'Written Mortgage Administration / Servicing Agreement with the lender client',
        'Trust account compliance & annual accountant’s report / brokerage recordkeeping under MSA Rules',
        'Prompt disclosure of any non-client remuneration or conflicts (s. 71)'
      ],
      fintrac: 'YES — Mortgage administrators became federal FINTRAC reporting entities on October 11, 2024. Must run a full 5-element compliance program (Compliance Officer, written policies, NIRA risk assessment, ongoing training, 2-year effectiveness review).',
      note: 'Administering includes collecting mortgage payments, remitting funds to lenders, handling renewals, and enforcing mortgage terms on behalf of lenders.'
    },
    {
      id: 'own-money',
      label: 'Individual Lending Own (or Spouse’s) Personal Money',
      level: 'Exempt from MSA licensing ONLY if ALL THREE conditions under Mortgage Services Regulation s. 39 are met: (1) lending own or spouse’s money, (2) acting for no one else, AND (3) NOT carrying on the business of providing mortgage lending.',
      category: 'Statutory Exemption — Regulation s. 39 (and s. 40 for licensees)',
      forms: [
        'Regulation s. 39 (non-licensees): Exempt only when all 3 conditions hold simultaneously (own/spouse funds + acting for no one else + not carrying on a lending business)',
        'Regulation s. 40 (existing licensees): Particular-mortgage exception permits a licensee to lend own/spouse’s money under analogous conditions PLUS mandatory written disclosure to their Principal Broker',
        'Still bound by federal Interest Act (ss. 6–8, 10), Criminal Code s. 347 (35% actuarial APR cap for consumer loans), and BPCPA where applicable'
      ],
      fintrac: 'Generally outside PCMLTFA mortgage-lender reporting entity scope if NOT carrying on the business of mortgage lending, though any licensed broker arranging the loan MUST still complete full FINTRAC KYC/AML.',
      note: 'Exam Trap: Missing even ONE of the three s. 39 conditions (e.g., lending pooled funds, acting for another party, or operating a lending business) voids the exemption and triggers full Mortgage Brokerage licensing.'
    },
    {
      id: 'commercial-lender',
      label: 'Operating a Business of Lending Money on Real Property',
      level: 'Mortgage Brokerage (with a Principal Broker) — Consolidated MSA s. 9(1) establishes three licence levels (Mortgage Brokerage, Principal Broker, Mortgage Broker); under s. 9(3), non-individuals may only be licensed as a Mortgage Brokerage unless permitted by the regulations.',
      category: 'Mortgage lending (MSA Rules s. 2)',
      forms: [
        'Must hold a Mortgage Brokerage licence (with a Principal Broker) in the Mortgage Lending category unless exempt (e.g., FRFI/bank/credit union)',
        'Mandatory E&O Insurance (Rules s. 62): $500,000 per single occurrence AND $1,000,000 per 365-day period with extended fraud coverage',
        'Covers lending money on real property security, buying debt obligations secured by real property, plus related dealing/trading/administering solely when the brokerage itself is a party',
        'BPCPA cost-of-credit disclosure for consumer loans; Criminal Code s. 347 & SOR/2024-114 commercial rules ($10K / $500K)'
      ],
      fintrac: 'YES — Mortgage lenders (other than financial entities already covered under PCMLTFA) are independent FINTRAC reporting entities effective October 11, 2024.',
      note: 'Enforcement & Appeals: Once an administrative penalty is imposed under MSA s. 59(7)(a), no further Part 4 proceedings may be taken on the matter except enforcement (after a 30-day hearing request under s. 59(4)(b), the Superintendent may cancel the penalty and issue a discipline notice instead). FST appeals under s. 57(2) apply to specified decisions/orders (refusal, s. 20 conditions, s. 30 cancel/suspend, Div 2/3 orders), distinct from s. 59 penalty hearing requests.'
    },
    {
      id: 'principal-broker',
      label: 'Principal Broker Overseeing Multiple Brokerages / Branches',
      level: 'Principal Broker (individual) with statutory compliance oversight',
      category: 'Applies across all licensed categories held by the overseen brokerage(s)',
      forms: [
        'Combined Cap (MSA Rules ss. 4–5): May be licensed for up to 4 related mortgage brokerages AND branch office licences COMBINED — OR a greater maximum approved by the Superintendent of Mortgage Services',
        'Residential Office Rule (MSA Rules s. 6): Permitted in a related Principal Broker’s residence if local bylaws & ownership conditions are met and AT MOST 2 licensees are licensed in relation to that office',
        'Brokerage E&O Insurance (Rules s. 62): Maintain $500,000 per single occurrence and $1,000,000 per 365-day period with extended fraud coverage',
        'Ensure all licensees deliver Form 1A, Form 4, unrepresented risk disclosures, maintain trust accounts, and handle Regulation s. 40 written disclosures'
      ],
      fintrac: 'Principal Broker typically serves as (or directly oversees) the brokerage’s FINTRAC Compliance Officer and ensures the 2-year effectiveness review, NIRA-aligned risk assessment, and staff training are documented.',
      note: 'Never state an unconditional hard cap of 4! Remember BOTH nuances in MSA Rules ss. 4–5: (1) it counts related brokerages + branch offices combined, and (2) the Superintendent can approve a greater maximum.'
    }
  ];

  function createMsaCompliance(container, preset) {
    let selectedId = (preset && preset.scenario) || MSA_SCENARIOS[0].id;

    function render() {
      const sc = MSA_SCENARIOS.find((x) => x.id === selectedId) || MSA_SCENARIOS[0];
      container.innerHTML = `
        <div class="sim-body">
          <div class="msa-scenario-grid" role="radiogroup" aria-label="Select BC mortgage scenario">
            ${MSA_SCENARIOS.map((item) => `
              <button type="button" class="msa-choice ${item.id === sc.id ? 'is-active' : ''}" data-sc="${item.id}">
                ${esc(item.label)}
              </button>`).join('')}
          </div>

          <div class="msa-result">
            <div class="msa-res-grid">
              <div class="msa-res-item">
                <span class="sim-metric-label">Post–Oct 13, 2026 MSA Licence Level</span>
                <p><strong>${esc(sc.level)}</strong></p>
              </div>
              <div class="msa-res-item">
                <span class="sim-metric-label">MSA Licence Category (Rules s. 2)</span>
                <p><strong class="accent">${esc(sc.category)}</strong></p>
              </div>
            </div>

            <div class="msa-res-section">
              <span class="sim-metric-label">Mandatory BCFSA Forms &amp; Regulatory Rules</span>
              <ul class="md-list">
                ${sc.forms.map((f) => `<li>${esc(f)}</li>`).join('')}
              </ul>
            </div>

            <div class="msa-res-section">
              <span class="sim-metric-label">FINTRAC / PCMLTFA AML Obligation (Eff. Oct 11, 2024)</span>
              <p>${esc(sc.fintrac)}</p>
            </div>

            <div class="callout callout-msa-change">
              <div class="callout-tag">2026 Regulatory Note</div>
              <p>${esc(sc.note)}</p>
            </div>
          </div>
        </div>
      `;

      container.querySelectorAll('[data-sc]').forEach((btn) => {
        btn.addEventListener('click', () => { selectedId = btn.dataset.sc; render(); });
      });
    }

    render();
  }

  /* =========================================================================
   * REGISTRY & SLIDE-OVER DRAWER CONTROLLER
   * ========================================================================= */
  const REGISTRY = {
    'hp10b': {
      title: 'HP 10bII+ Canadian Financial Calculator',
      subtitle: 'Full TVM solver, AMORT range, NOM%/EFF% converter, BEG/END, and independent P/YR & C/YR.',
      sources: [
        { title: 'Interest Act (R.S.C., 1985, c. I-15)', url: 'https://laws-lois.justice.gc.ca/eng/acts/i-15/' },
        { title: 'FCAC Mortgage Calculator', url: 'https://itools-ioutils.fcac-acfc.gc.ca/MC-CH/MCCalc-CHCalc-eng.aspx' }
      ],
      mount: createHp10b
    },
    'rate-amort': {
      title: 'Equivalent Rate & Amortization Visualizer',
      subtitle: 'Compare j₂ semi-annual vs. j₁₂ monthly compounding, accelerated payments, and full amortization schedules.',
      sources: [
        { title: 'Interest Act ss. 6–10', url: 'https://laws-lois.justice.gc.ca/eng/acts/i-15/' },
        { title: 'FCAC Mortgage Calculator & Amortization Benchmark', url: 'https://itools-ioutils.fcac-acfc.gc.ca/MC-CH/MCCalc-CHCalc-eng.aspx' }
      ],
      mount: createRateAmort
    },
    'stress-test': {
      title: 'BC Residential Qualification, OSFI B-20, CMHC & BC PTT Lab',
      subtitle: 'Test tiered down payments, CMHC premiums, GDS/TDS ratio ceilings, straight-switch exemptions, and BC PTT.',
      sources: [
        { title: 'OSFI Guideline B-20', url: 'https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/residential-mortgage-underwriting-practices-and-procedures-guideline-2017' },
        { title: 'CMHC Mortgage Loan Insurance & Home Start', url: 'https://www.cmhc-schl.gc.ca/professionals/project-funding-and-mortgage-financing/mortgage-loan-insurance/mortgage-loan-insurance-homeownership-programs/cmhc-mortgage-loan-insurance-cost' },
        { title: 'BC Property Transfer Tax & Exemptions', url: 'https://www2.gov.bc.ca/gov/content/taxes/property-taxes/property-transfer-tax' }
      ],
      mount: createStressTest
    },
    'commercial': {
      title: 'Commercial Underwriting & Income Appraisal Lab',
      subtitle: 'Build an NOI pro forma, compute Direct Cap Value, and clamp loan size by LTV vs. DCR.',
      sources: [
        { title: 'Interest Act (R.S.C., 1985, c. I-15)', url: 'https://laws-lois.justice.gc.ca/eng/acts/i-15/' },
        { title: 'Appraisal Institute of Canada (CUSPAP)', url: 'https://www.aicanada.ca/' }
      ],
      mount: createCommercial
    },
    'refi-vtb': {
      title: 'Refinancing (IRD vs. 3-Mo), Brokerage Fee APR & VTB Analyzer',
      subtitle: 'Analyze prepayment penalties, s. 347 effective borrowing costs, and cash-equivalent VTB market values.',
      sources: [
        { title: 'Interest Act s. 10', url: 'https://laws-lois.justice.gc.ca/eng/acts/i-15/' },
        { title: 'Criminal Code s. 347', url: 'https://laws-lois.justice.gc.ca/eng/acts/C-46/section-347.html' },
        { title: 'Criminal Interest Rate Regulations (SOR/2024-114)', url: 'https://laws-lois.justice.gc.ca/eng/regulations/SOR-2024-114/' }
      ],
      mount: createRefiVtb
    },
    'title-foreclosure': {
      title: 'BC Torrens Priority Stack & Foreclosure Timeline Explorer',
      subtitle: 'Simulate court-approved sale payout waterfalls and step through BC Supreme Court foreclosure stages.',
      sources: [
        { title: 'BC Land Title Act', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96250_01' },
        { title: 'BC Builders Lien Act s. 32', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/97045_01' },
        { title: 'BC Strata Property Act s. 116', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/98043_01' },
        { title: 'BC Community Charter s. 250', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/03026_00' },
        { title: 'BC Law and Equity Act', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96253_01' }
      ],
      mount: createTitleForeclosure
    },
    'msa-compliance': {
      title: '2026 MSA Licensing & FINTRAC Compliance Checker',
      subtitle: 'Map real BC brokerage activities to post–Oct 13, 2026 licence levels, categories, forms, and AML duties.',
      sources: [
        { title: 'BC Mortgage Services Act (S.B.C. 2022, c. 27)', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/22027' },
        { title: 'Mortgage Services Rules (B.C. Reg. 110/2025)', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/110_2025' },
        { title: 'BCFSA Mortgage Services Information', url: 'https://www.bcfsa.ca/industry-resources/mortgage-services-resources' },
        { title: 'FINTRAC Mortgage Sector Guidance (PCMLTFA)', url: 'https://fintrac-canafe.canada.ca/re-ed/mortgage-eng' }
      ],
      mount: createMsaCompliance
    }
  };

  let drawerCalcApi = null;

  function renderSourcesStrip(sources) {
    if (!Array.isArray(sources) || !sources.length) return '';
    const links = sources.map((src) =>
      `<a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.title)}</a>`
    ).join(' · ');
    return `<div class="sim-sources-strip"><span>Official sources (as of Dec 24, 2026):</span> ${links}</div>`;
  }

  function mountSimulator(simId, container, preset) {
    const def = REGISTRY[simId];
    if (!def) {
      container.innerHTML = `<div class="sim-alert sim-alert-neutral">Unknown simulator: ${esc(simId)}</div>`;
      return null;
    }
    container.innerHTML = `<div class="sim-stage-host"></div>${renderSourcesStrip(def.sources)}`;
    const host = container.querySelector('.sim-stage-host');
    return def.mount(host, preset);
  }

  function initDrawerCalculator(container) {
    drawerCalcApi = createHp10b(container, null);
    return drawerCalcApi;
  }

  function loadIntoDrawer(preset) {
    const drawer = document.getElementById('calc-drawer');
    const backdrop = document.getElementById('drawer-backdrop');
    if (drawer) {
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
    }
    if (backdrop) backdrop.classList.add('is-open');
    if (drawerCalcApi && preset) {
      drawerCalcApi.loadPreset(preset);
    }
  }

  root.BCSimulators = {
    REGISTRY,
    mountSimulator,
    initDrawerCalculator,
    loadIntoDrawer
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
