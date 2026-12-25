/**
 * BC Mortgage Services Mastery (2026 Edition) — Main Application Controller
 *
 * Hash-based SPA router, persistent localStorage state (Obsidian | Snow | Paper themes),
 * Etude-native Open Editorial Canvas Lesson Reader, Interactive Lab Hub,
 * Persistent Timed & Untimed Mock Exam Simulator, SM-2 Flashcard Studio,
 * Searchable Glossary, and Printable Formula & Regulatory Reference Sheet.
 */
(function (root) {
  'use strict';

  const MD = root.BCMarkdown;
  const SIMS = root.BCSimulators;
  const STORAGE_KEY = 'bc_mortgage_mastery_2026_v1';
  const ACTIVE_EXAM_KEY = 'bc_mort_active_exam_v1';
  const THEME_ORDER = ['dark', 'light', 'paper'];
  const THEME_LABELS = { dark: 'Obsidian', light: 'Snow', paper: 'Paper' };

  function esc(s) {
    return MD ? MD.escapeHtml(s == null ? '' : s) : String(s == null ? '' : s);
  }

  /* =========================================================================
   * PERSISTENT STATE
   * ========================================================================= */
  function defaultState() {
    return {
      theme: 'dark',
      lastChapterId: null,
      completedChapters: {},     // { ch01: true }
      quizAnswers: {},           // { ch01: { 'ch01-q1': 2 } }
      quizScores: {},            // { ch01: { correct: 5, total: 6 } }
      flashcards: {},            // { fcId: { reps, interval, ease, due } }
      examHistory: []            // [{ id, date, mode, score, total, pct, domains }]
    };
  }

  function loadState() {
    try {
      const raw = root.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed || {});
    } catch (_err) {
      return defaultState();
    }
  }

  function saveState() {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch (_err) {
      // Ignore private-mode storage quota failures gracefully
    }
  }

  const appState = loadState();

  function getCourse() {
    return root.BC_MORTGAGE_COURSE || null;
  }

  /* =========================================================================
   * THEME & DRAWERS (Obsidian | Snow | Paper)
   * ========================================================================= */
  const THEME_ICONS = {
    dark: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>',
    light: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"></circle><line x1="12" y1="2" x2="12" y2="4.5"></line><line x1="12" y1="19.5" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="6.7" y2="6.7"></line><line x1="17.3" y1="17.3" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="4.5" y2="12"></line><line x1="19.5" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="6.7" y2="17.3"></line><line x1="17.3" y1="6.7" x2="19.07" y2="4.93"></line></svg>',
    paper: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>'
  };

  function applyTheme(theme) {
    const valid = THEME_ORDER.includes(theme) ? theme : 'dark';
    appState.theme = valid;
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', valid);
      document.querySelectorAll('[data-theme-set]').forEach((btn) => {
        const isCur = btn.dataset.themeSet === valid;
        btn.setAttribute('aria-pressed', isCur ? 'true' : 'false');
        btn.classList.toggle('is-active', isCur);
      });
      document.querySelectorAll('[data-theme-cycle]').forEach((btn) => {
        const nextTheme = THEME_ORDER[(THEME_ORDER.indexOf(valid) + 1) % THEME_ORDER.length];
        btn.setAttribute('aria-label', `Switch theme (current: ${THEME_LABELS[valid]}, next: ${THEME_LABELS[nextTheme]})`);
        btn.setAttribute('title', `Theme: ${THEME_LABELS[valid]} — click for ${THEME_LABELS[nextTheme]}`);
        const iconHost = btn.querySelector('.theme-icon');
        if (iconHost) iconHost.innerHTML = THEME_ICONS[valid] || THEME_ICONS.dark;
      });
    }
    saveState();
  }

  function closeAllDrawers() {
    const sb = document.getElementById('sidebar');
    const calc = document.getElementById('calc-drawer');
    const bd = document.getElementById('drawer-backdrop');
    if (sb) sb.classList.remove('is-open');
    if (calc) {
      calc.classList.remove('is-open');
      calc.setAttribute('aria-hidden', 'true');
    }
    if (bd) bd.classList.remove('is-open');
  }

  function toggleSidebar(forceOpen) {
    const sb = document.getElementById('sidebar');
    const bd = document.getElementById('drawer-backdrop');
    if (!sb) return;
    const willOpen = typeof forceOpen === 'boolean' ? forceOpen : !sb.classList.contains('is-open');
    closeAllDrawers();
    if (willOpen) {
      sb.classList.add('is-open');
      if (bd) bd.classList.add('is-open');
    }
  }

  function toggleCalcDrawer(forceOpen) {
    const calc = document.getElementById('calc-drawer');
    const bd = document.getElementById('drawer-backdrop');
    if (!calc) return;
    const willOpen = typeof forceOpen === 'boolean' ? forceOpen : !calc.classList.contains('is-open');
    closeAllDrawers();
    if (willOpen) {
      calc.classList.add('is-open');
      calc.setAttribute('aria-hidden', 'false');
      if (bd) bd.classList.add('is-open');
    }
  }

  /* =========================================================================
   * PROGRESS & METRICS HELPERS
   * ========================================================================= */
  function getCourseStats(course) {
    const chapters = course.allChapters || [];
    const totalChapters = chapters.length;
    const completedCount = chapters.filter((c) => appState.completedChapters[c.id]).length;

    let quizCorrect = 0;
    let quizTotal = 0;
    Object.values(appState.quizScores).forEach((s) => {
      quizCorrect += s.correct || 0;
      quizTotal += s.total || 0;
    });
    const quizAcc = quizTotal > 0 ? Math.round((quizCorrect / quizTotal) * 100) : null;

    const now = Date.now();
    const cards = course.allFlashcards || [];
    const dueCards = cards.filter((fc) => {
      const rec = appState.flashcards[fc.id];
      return !rec || (rec.due || 0) <= now;
    }).length;

    const bestExam = appState.examHistory.length
      ? Math.max(...appState.examHistory.map((e) => e.pct))
      : null;

    return { totalChapters, completedCount, quizAcc, dueCards, totalCards: cards.length, bestExam };
  }

  function checkSvg() {
    return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  }

  function updateSidebar(course, route) {
    const navEl = document.getElementById('sidebar-nav');
    if (!navEl || !course) return;
    const stats = getCourseStats(course);
    const pct = stats.totalChapters ? Math.round((stats.completedCount / stats.totalChapters) * 100) : 0;

    const primaryLinks = [
      { hash: '#overview', label: 'Course Overview', active: route.view === 'overview' },
      { hash: '#labs', label: 'Interactive Labs', meta: '7', active: route.view === 'labs' },
      { hash: '#exam', label: 'Mock Exam', meta: examSession && !examSession.submitted ? 'Live' : '', active: route.view === 'exam' },
      { hash: '#flashcards', label: 'Flashcards', meta: stats.dueCards ? `${stats.dueCards} due` : 'Done', active: route.view === 'flashcards' },
      { hash: '#glossary', label: 'Glossary', active: route.view === 'glossary' },
      { hash: '#formulas', label: 'Formula Sheet', active: route.view === 'formulas' }
    ];

    navEl.innerHTML = `
      <div class="sb-progress-quiet">
        <div class="sb-progress-meta">
          <span class="num">${stats.completedCount} / ${stats.totalChapters} chapters</span>
          <span class="num">${pct}%</span>
        </div>
        <div class="sb-progress-hairline"><i style="width:${pct}%"></i></div>
      </div>

      <div class="sb-group">
        ${primaryLinks.map((l) => `
          <a href="${l.hash}" class="sb-link ${l.active ? 'is-active' : ''}">
            <span>${esc(l.label)}</span>
            ${l.meta ? `<span class="sb-link-meta num">${esc(l.meta)}</span>` : ''}
          </a>
        `).join('')}
      </div>

      <div class="sb-divider"></div>
      <div class="sb-section-title">Curriculum</div>

      ${(course.modules || []).map((mod) => `
        <div class="sb-module">
          <div class="sb-mod-head">Module ${mod.number} · ${esc(mod.shortTitle || mod.title)}</div>
          ${(mod.chapters || []).map((ch) => {
            const done = Boolean(appState.completedChapters[ch.id]);
            const isCur = route.view === 'chapter' && route.param === ch.id;
            const numLabel = String(ch.number).padStart(2, '0');
            return `
              <a href="#chapter/${esc(ch.id)}" class="sb-ch-link ${isCur ? 'is-active' : ''} ${done ? 'is-done' : ''}">
                <span class="sb-ch-num num" aria-hidden="true">${done ? checkSvg() : numLabel}</span>
                <span class="sb-ch-title">${esc(ch.title)}</span>
              </a>`;
          }).join('')}
        </div>
      `).join('')}
    `;

    // Close mobile sidebar when clicking a link
    navEl.querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', () => {
        if (window.innerWidth <= 960) closeAllDrawers();
      });
    });
  }

  function updateChromeAndBars(course, route) {
    const mobileTitleEl = document.getElementById('topbar-title');
    const desktopCrumbEl = document.getElementById('desktop-crumb');
    const desktopFill = document.getElementById('desktop-progress-fill');
    const mobileFill = document.getElementById('mobile-progress-fill');
    const bottomBar = document.getElementById('lesson-bottom-bar');
    const stats = course ? getCourseStats(course) : { totalChapters: 0, completedCount: 0 };
    const coursePct = stats.totalChapters ? Math.round((stats.completedCount / stats.totalChapters) * 100) : 0;

    let progressPct = coursePct;

    if (route.view === 'chapter' && course) {
      const chapters = course.allChapters || [];
      const idx = chapters.findIndex((c) => c.id === route.param);
      const ch = chapters[idx];
      if (ch) {
        const mod = (course.modules || []).find((m) => (m.chapters || []).some((x) => x.id === ch.id));
        progressPct = Math.round(((idx + 1) / Math.max(1, chapters.length)) * 100);
        if (mobileTitleEl) mobileTitleEl.textContent = `Ch ${ch.number} · ${ch.title}`;
        if (desktopCrumbEl) {
          desktopCrumbEl.innerHTML = `<a href="#overview">Overview</a><span class="crumb-sep">/</span><span>Module ${mod ? mod.number : ''} · Ch ${ch.number}</span><span class="crumb-sep">/</span><strong class="crumb-current">${esc(ch.title)}</strong>`;
        }
        if (bottomBar) {
          const prev = idx > 0 ? chapters[idx - 1] : null;
          const next = idx < chapters.length - 1 ? chapters[idx + 1] : null;
          const done = Boolean(appState.completedChapters[ch.id]);
          bottomBar.hidden = false;
          bottomBar.className = 'lesson-bottom-bar is-chapter-bar';
          bottomBar.innerHTML = `
            <a class="bar-btn ${prev ? '' : 'is-disabled'}" href="${prev ? '#chapter/' + esc(prev.id) : '#overview'}">← Prev</a>
            <button type="button" class="bar-btn bar-btn-check ${done ? 'is-done' : ''}" data-toggle-complete="${esc(ch.id)}">${done ? '✓ Completed' : '✓ Complete'}</button>
            <a class="bar-btn bar-btn-primary" href="${next ? '#chapter/' + esc(next.id) : '#exam'}">${next ? 'Next →' : 'Exam →'}</a>
          `;
          const btn = bottomBar.querySelector('[data-toggle-complete]');
          if (btn) {
            btn.addEventListener('click', () => toggleChapterComplete(ch.id, course, route));
          }
        }
        if (desktopFill) desktopFill.style.width = progressPct + '%';
        if (mobileFill) mobileFill.style.width = progressPct + '%';
        return;
      }
    }

    const titles = {
      overview: 'Course Overview',
      labs: 'Interactive Laboratories',
      exam: 'Mock Exam Simulator',
      flashcards: 'Flashcard Studio',
      glossary: 'Glossary',
      formulas: 'Formula Sheet'
    };
    const curTitle = titles[route.view] || 'BC Mortgage Mastery';

    if (mobileTitleEl) mobileTitleEl.textContent = route.view === 'overview' ? 'BC Mortgage' : curTitle;
    if (desktopCrumbEl) {
      desktopCrumbEl.innerHTML = route.view === 'overview'
        ? `<strong class="crumb-current">Course Overview</strong>`
        : `<a href="#overview">Overview</a><span class="crumb-sep">/</span><strong class="crumb-current">${esc(curTitle)}</strong>`;
    }
    if (desktopFill) desktopFill.style.width = progressPct + '%';
    if (mobileFill) mobileFill.style.width = progressPct + '%';

    if (bottomBar) {
      bottomBar.hidden = false;
      bottomBar.className = 'lesson-bottom-bar is-dock-bar';
      const dockItems = [
        { hash: '#overview', label: 'Overview', active: route.view === 'overview' },
        { hash: '#labs', label: 'Labs', active: route.view === 'labs' },
        { hash: '#exam', label: 'Exam', active: route.view === 'exam' },
        { hash: '#flashcards', label: 'Cards', active: route.view === 'flashcards' }
      ];
      bottomBar.innerHTML = dockItems.map((d) => `
        <a href="${d.hash}" class="dock-btn ${d.active ? 'is-active' : ''}">${esc(d.label)}</a>
      `).join('');
    }
  }

  function toggleChapterComplete(chId, course, route) {
    if (appState.completedChapters[chId]) delete appState.completedChapters[chId];
    else appState.completedChapters[chId] = true;
    saveState();
    updateSidebar(course, route);
    updateChromeAndBars(course, route);
    document.querySelectorAll(`[data-complete-btn="${chId}"]`).forEach((btn) => {
      const done = Boolean(appState.completedChapters[chId]);
      btn.textContent = done ? '✓ Chapter Completed' : 'Mark Chapter Complete';
      btn.classList.toggle('is-done', done);
    });
  }

  /* =========================================================================
   * VIEW 1: COURSE OVERVIEW (`#overview`) — Etude A · Dissolve + Open Canvas
   * ========================================================================= */
  function renderOverview(main, course) {
    const stats = getCourseStats(course);
    const chapters = course.allChapters || [];
    const resumeCh = chapters.find((c) => c.id === appState.lastChapterId)
      || chapters.find((c) => !appState.completedChapters[c.id])
      || chapters[0];

    const pct = stats.totalChapters ? Math.round((stats.completedCount / stats.totalChapters) * 100) : 0;
    const rawTitle = (course.meta && course.meta.title) || 'British Columbia Mortgage Services Mastery';
    const cleanTitle = rawTitle.replace(/\s*\(2026 Edition\)\s*$/i, '').trim();

    main.innerHTML = `
      <div class="editorial-shell editorial-wide">
        <section class="hero-dissolve">
          <div class="hero-plate-dissolve">
            <img src="assets/cover.webp" alt="BC Mortgage Services Mastery architectural cover" class="hero-plate-img" onerror="this.parentElement.style.display='none'">
          </div>
          <div class="hero-copy">
            <div class="hero-kicker">Independent Study Series · Post–Oct 13, 2026 MSA</div>
            <h1>${esc(cleanTitle)} <em class="hero-edition">2026 Edition</em></h1>
            <p class="hero-subtitle">${esc((course.meta && course.meta.subtitle) || 'Complete independent study system for BC mortgage licensing law, Canadian mortgage mathematics, OSFI B-20 underwriting, commercial appraisal, and Torrens property law.')}</p>
            <div class="hero-actions">
              ${resumeCh ? `<a href="#chapter/${esc(resumeCh.id)}" class="btn btn-hero-primary">${appState.lastChapterId ? 'Continue · Chapter ' + resumeCh.number : 'Start Chapter 1'}</a>` : ''}
              <a href="#labs" class="btn btn-tonal">Interactive Labs</a>
              <a href="#exam" class="btn btn-tonal">Mock Exam</a>
            </div>
          </div>
        </section>

        <section class="open-stats-strip" aria-label="Course progress summary">
          <div class="open-stat">
            <span class="open-stat-label">Chapters Completed</span>
            <strong class="open-stat-val num">${stats.completedCount}<em> / ${stats.totalChapters}</em></strong>
            <div class="open-stat-bar"><i style="width:${pct}%"></i></div>
          </div>
          <div class="open-stat">
            <span class="open-stat-label">Chapter Quiz Accuracy</span>
            <strong class="open-stat-val num">${stats.quizAcc !== null ? stats.quizAcc + '%' : '—'}</strong>
            <span class="open-stat-sub">Across completed checks</span>
          </div>
          <div class="open-stat">
            <span class="open-stat-label">Flashcards Due</span>
            <strong class="open-stat-val num accent">${stats.dueCards}</strong>
            <span class="open-stat-sub">of ${stats.totalCards} SM-2 cards</span>
          </div>
          <div class="open-stat">
            <span class="open-stat-label">Mock Exam Best</span>
            <strong class="open-stat-val num ${stats.bestExam !== null && stats.bestExam >= 70 ? 'green' : ''}">${stats.bestExam !== null ? stats.bestExam + '%' : '—'}</strong>
            <span class="open-stat-sub">70% benchmark</span>
          </div>
        </section>

        <section class="notice-strip" role="note">
          <span class="notice-kicker">Independent Study Notice</span>
          <p>Independent study material (as of December 24, 2026). <strong>Not affiliated with UBC Sauder School of Business or BCFSA</strong>, and not an accredited pre-licensing substitute. Primary public sources (BC <em>Mortgage Services Act</em> effective October 13, 2026, OSFI Guideline B-20, CMHC Purchase / Home Start, BC Property Transfer Tax, and FINTRAC PCMLTFA) are linked in each chapter and lab; verify current rules and lender policies before relying on them in practice.</p>
        </section>

        <section class="curriculum-section">
          <div class="section-heading-row">
            <h2>Curriculum · ${(course.modules || []).length} Modules, ${stats.totalChapters} Chapters</h2>
            <div class="quick-links-inline">
              <a href="#formulas">Formula Sheet</a>
              <a href="#glossary">Glossary (${(course.allGlossary || []).length})</a>
            </div>
          </div>

          <div class="modules-grid">
            ${(course.modules || []).map((mod) => {
              const modDone = (mod.chapters || []).filter((c) => appState.completedChapters[c.id]).length;
              const modTotal = (mod.chapters || []).length;
              return `
                <article class="module-card">
                  <div class="module-plate-dissolve">
                    <img src="${esc(mod.plate || 'assets/cover.webp')}" alt="${esc(mod.title)}" class="module-plate-img" decoding="async" onerror="this.parentElement.style.display='none'">
                  </div>
                  <div class="module-body">
                    <div class="module-meta">
                      <span>Module ${mod.number}</span>
                      <span class="num">${modDone}/${modTotal} done · ~${mod.estimatedMinutes || 120} min</span>
                    </div>
                    <h3>${esc(mod.title)}</h3>
                    <p class="module-sub">${esc(mod.subtitle)}</p>
                    <ul class="chapter-list">
                      ${(mod.chapters || []).map((ch) => {
                        const done = Boolean(appState.completedChapters[ch.id]);
                        return `
                          <li>
                            <a href="#chapter/${esc(ch.id)}" class="chapter-row ${done ? 'is-done' : ''}">
                              <span class="ch-idx num">${done ? checkSvg() : String(ch.number).padStart(2, '0')}</span>
                              <span class="ch-name">${esc(ch.title)}</span>
                              <span class="ch-mins num">${ch.minutes || 25}m</span>
                            </a>
                          </li>`;
                      }).join('')}
                    </ul>
                  </div>
                </article>`;
            }).join('')}
          </div>
        </section>
      </div>
    `;
  }

  /* =========================================================================
   * HP 10bII+ WORKED-EXAMPLE KEYSTROKE PARSER (ZERO DOUBLE-CONVERSION)
   * ========================================================================= */
  function parseHp10bPresetFromBlock(block) {
    if (block.hp10bPreset) return block.hp10bPreset;
    const rawTape = Array.isArray(block.hp10b) ? block.hp10b : [];

    // Isolate the primary self-contained calculation sequence (stop once a TVM target is solved
    // so multi-part examples like Part A / Part B or Old / New don't mix registers).
    const primaryLines = [];
    for (let idx = 0; idx < rawTape.length; idx++) {
      const line = rawTape[idx];
      if (idx > 0 && /^(?:Part\s+[B-Z]|Option\s+[B-Z]|BEG\s+PV|Discount\s+VTB|Contract\s+j2|1st\s+\(|Net\s+Yield)/i.test(line.trim())) {
        break;
      }
      primaryLines.push(line);
      if (/\[(PMT|FV|PV|I\/YR|N)\]\s*(?:->|→|=)\s*-?[\d,.]+/i.test(line)) {
        break;
      }
    }
    const seg = primaryLines.join(' \n ');

    function extractReg(tagRe) {
      const re = new RegExp('(-?[\\d,.]+)\\s*(\\[\\+\\/-\\]\\s*)?' + tagRe, 'i');
      const m = seg.match(re);
      if (!m) return null;
      let val = parseFloat(m[1].replace(/,/g, ''));
      if (!Number.isFinite(val)) return null;
      if (m[2]) val = -val;
      return val;
    }

    const n = extractReg('\\[N\\]');
    const pv = extractReg('\\[PV\\]');
    const pmt = extractReg('\\[PMT\\]');
    const fv = extractReg('\\[FV\\]');
    let iYr = extractReg('\\[I\\/YR\\]');

    // Determine compounding (cYr) and payment frequency (pYr) WITHOUT double-converting!
    // On physical HP 10bII+, `12 [SHIFT] [P/YR]` sets BOTH P/YR = 12 and C/YR = 12.
    let pYr = 12;
    let cYr = 12;

    const explicitCYrMatch = seg.match(/(\d+)\s*\[C\/YR\]/i);
    const allPYrMatches = Array.from(seg.matchAll(/(\d+)\s*(?:\[SHIFT\]\s*)?\[P\/YR\]/gi)).map((m) => parseInt(m[1], 10));
    const lastPYr = allPYrMatches.length ? allPYrMatches[allPYrMatches.length - 1] : null;
    if (lastPYr && [1, 2, 4, 12, 24, 26, 52].includes(lastPYr)) {
      pYr = lastPYr;
    }

    // Check for physical HP 10bII+ NOM% -> EFF% -> NOM% conversion sequences
    // Prefer the LAST conversion right before [I/YR] when an earlier line did a non-TVM calc (e.g. SFAM IO line)
    const nomToEffMatches = Array.from(seg.matchAll(/([\d.]+)\s*\[SHIFT\]\s*\[NOM%\][\s\S]*?\[SHIFT\]\s*\[EFF%\]/gi));
    const nomToEffMatch = nomToEffMatches.length ? nomToEffMatches[nomToEffMatches.length - 1] : null;
    const convertedNomMatches = Array.from(seg.matchAll(/\[SHIFT\]\s*\[NOM%\]\s*(?:->|→)\s*([\d.]+)%?\s*(?:\|\s*)?\[I\/YR\]/gi));
    const anyConvertedNomMatches = Array.from(seg.matchAll(/\[SHIFT\]\s*\[NOM%\]\s*(?:->|→)\s*([\d.]+)%?/gi));
    const convertedNomOutMatch = convertedNomMatches.length
      ? convertedNomMatches[convertedNomMatches.length - 1]
      : (anyConvertedNomMatches.length ? anyConvertedNomMatches[anyConvertedNomMatches.length - 1] : null);
    const inlineJ12Match = seg.match(/(?:j_?12\s*=\s*([\d.]+)%?|([\d.]+)%?\s*j_?12)/i);
    const inlineJ2Match = seg.match(/(?:j_?2\s*=\s*([\d.]+)%?|([\d.]+)%?\s*j_?2)/i);

    if (explicitCYrMatch) {
      cYr = parseInt(explicitCYrMatch[1], 10) || 2;
    } else if (iYr !== null) {
      if (lastPYr) {
        cYr = pYr;
      } else if (inlineJ12Match || /\[SHIFT\]\s*\[NOM%\]/i.test(seg)) {
        cYr = pYr;
      } else if (inlineJ2Match) {
        cYr = 2;
      } else {
        cYr = pYr;
      }
    } else if (convertedNomOutMatch) {
      iYr = parseFloat(convertedNomOutMatch[1]);
      cYr = pYr;
    } else if (inlineJ12Match) {
      iYr = parseFloat(inlineJ12Match[1] || inlineJ12Match[2]);
      cYr = 12;
      pYr = 12;
    } else if (nomToEffMatch) {
      iYr = parseFloat(nomToEffMatch[1]);
      cYr = allPYrMatches.length >= 2 ? allPYrMatches[0] : 2;
    } else if (inlineJ2Match) {
      iYr = parseFloat(inlineJ2Match[1] || inlineJ2Match[2]);
      cYr = 2;
    } else if (lastPYr) {
      cYr = pYr;
    } else {
      cYr = 2;
    }

    const begMode = /\[BEG\]|BEGIN\s+on/i.test(seg);

    // Detect chained solve like `[PMT], 36 [N], [FV] -> -609,602.11`
    let solve = null;
    let solveChain = null;
    const chainPmtFv = seg.match(/\[PMT\][,\s|]+(\d+)\s*\[N\][,\s|]+\[FV\]\s*(?:->|→|=)/i);
    if (chainPmtFv) {
      solveChain = ['PMT', { n: parseInt(chainPmtFv[1], 10) }, 'FV'];
    } else {
      const solveMatch = seg.match(/\[(PMT|FV|PV|I\/YR|N)\]\s*(?:->|→|=)/i);
      if (solveMatch) {
        solve = solveMatch[1].toUpperCase() === 'I/YR' ? 'IYR' : solveMatch[1].toUpperCase();
      }
    }

    return {
      title: block.title || 'Worked Example',
      state: {
        n: n != null ? n : 300,
        iYr: iYr != null ? iYr : 5.5,
        pv: pv != null ? pv : 0,
        pmt: pmt != null ? pmt : 0,
        fv: fv != null ? fv : 0,
        pYr,
        cYr,
        begMode
      },
      solve,
      solveChain,
      tape: primaryLines.length ? primaryLines : ['Loaded values from worked example']
    };
  }

  /* =========================================================================
   * VIEW 2: LESSON READER (`#chapter/<chId>`)
   * ========================================================================= */
  const CALLOUT_LABELS = {
    'msa-change': '2026 MSA Regulatory Change',
    'osfi-update': 'Federal OSFI Policy Update',
    'regulatory-update': 'Regulatory Update',
    'exam-trap': 'Exam Trap',
    'formula': 'Key Formula',
    'statute': 'Statutory Rule',
    'intuition': 'Core Intuition',
    'notice': 'Independent Study Notice',
    'note': 'Study Note'
  };

  function renderBlockHtml(block, simMounts, workedPresets) {
    if (!block || !block.type) return '';

    if (block.type === 'prose') {
      return `<div class="prose-block">${MD.renderBlock(block.markdown)}</div>`;
    }

    if (block.type === 'callout') {
      const variant = block.variant || 'intuition';
      const tag = block.kicker || CALLOUT_LABELS[variant] || 'Note';
      return `
        <aside class="callout callout-${esc(variant)}">
          <div class="callout-head">
            <span class="callout-kicker">${esc(tag)}</span>
            ${block.title ? `<strong class="callout-title">${MD.renderInline(block.title)}</strong>` : ''}
          </div>
          <div class="callout-body">${MD.renderBlock(block.markdown)}</div>
        </aside>`;
    }

    if (block.type === 'table') {
      const headers = Array.isArray(block.headers) ? block.headers : [];
      const numCols = new Set(Array.isArray(block.numericCols) ? block.numericCols : []);
      const stripLabel = (s) => String(s || '').replace(/\*\*/g, '').replace(/\*/g, '').replace(/`/g, '').trim();
      const responsiveCls = headers.length >= 3 ? 'booktabs booktabs-cards' : 'booktabs';
      return `
        <figure class="table-figure">
          ${block.caption ? `<figcaption>${MD.renderInline(block.caption)}</figcaption>` : ''}
          <div class="table-wrap">
            <table class="${responsiveCls}">
              <thead>
                <tr>
                  ${headers.map((h, idx) => `<th class="${numCols.has(idx) ? 'num' : ''}">${MD.renderInline(h)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${(block.rows || []).map((row) => `
                  <tr>
                    ${(row || []).map((cell, idx) => `<td class="${numCols.has(idx) ? 'num' : ''}" data-label="${esc(stripLabel(headers[idx]))}">${MD.renderInline(cell)}</td>`).join('')}
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </figure>`;
    }

    if (block.type === 'worked-example') {
      const presetIdx = workedPresets.length;
      const hasHp = Array.isArray(block.hp10b) && block.hp10b.length > 0;
      if (hasHp) workedPresets.push(parseHp10bPresetFromBlock(block));
      return `
        <section class="worked-example">
          <div class="we-head">
            <div>
              <span class="callout-kicker">Worked Example</span>
              <h4>${MD.renderInline(block.title || 'Calculation Walkthrough')}</h4>
            </div>
            ${hasHp ? `<button type="button" class="btn btn-tonal btn-sm" data-load-hp="${presetIdx}">Load in HP 10bII+</button>` : ''}
          </div>
          ${Array.isArray(block.given) && block.given.length ? `
            <div class="we-given">
              <span class="we-sublabel">Given</span>
              <ul>${block.given.map((g) => `<li>${MD.renderInline(g)}</li>`).join('')}</ul>
            </div>` : ''}
          ${Array.isArray(block.steps) && block.steps.length ? `
            <div class="we-steps">
              <span class="we-sublabel">Step-by-Step Solution</span>
              <ol>${block.steps.map((st) => `<li>${MD.renderInline(st)}</li>`).join('')}</ol>
            </div>` : ''}
          ${hasHp ? `
            <div class="we-hp">
              <span class="we-sublabel">HP 10bII+ Keystrokes</span>
              <div class="keystroke-chips">
                ${block.hp10b.map((k) => `<code class="keystroke-line">${esc(k)}</code>`).join('')}
              </div>
            </div>` : ''}
          ${block.takeaway ? `<div class="we-takeaway"><strong>Takeaway:</strong> ${MD.renderInline(block.takeaway)}</div>` : ''}
        </section>`;
    }

    if (block.type === 'video') {
      return `
        <figure class="video-figure">
          ${block.title ? `<div class="video-title">${MD.renderInline(block.title)}</div>` : ''}
          <div class="video-frame">
            <video controls playsinline preload="metadata" src="${esc(block.src)}">
              Your browser does not support embedded HTML5 video.
            </video>
          </div>
          ${block.caption ? `<figcaption>${MD.renderInline(block.caption)}</figcaption>` : ''}
        </figure>`;
    }

    if (block.type === 'simulator') {
      const mountId = 'inline-sim-' + simMounts.length;
      simMounts.push({ mountId, simId: block.simId, preset: block.preset || {} });
      return `
        <section class="sim-embed">
          <div class="sim-embed-head">
            <span class="callout-kicker">Interactive Laboratory</span>
            <h4>${MD.renderInline(block.title || (SIMS.REGISTRY[block.simId] && SIMS.REGISTRY[block.simId].title) || 'Simulator')}</h4>
            ${block.caption ? `<p class="sim-embed-cap">${MD.renderInline(block.caption)}</p>` : ''}
          </div>
          <div id="${mountId}" class="sim-mount"></div>
        </section>`;
    }

    return '';
  }

  function renderChapter(main, course, chId, route) {
    const chapters = course.allChapters || [];
    const idx = chapters.findIndex((c) => c.id === chId);
    const ch = chapters[idx];
    if (!ch) {
      main.innerHTML = `<div class="editorial-shell"><h1>Chapter Not Found</h1><p><a href="#overview">Return to Course Overview</a></p></div>`;
      return;
    }

    appState.lastChapterId = ch.id;
    saveState();

    const mod = (course.modules || []).find((m) => (m.chapters || []).some((x) => x.id === ch.id));
    const prev = idx > 0 ? chapters[idx - 1] : null;
    const next = idx < chapters.length - 1 ? chapters[idx + 1] : null;
    const done = Boolean(appState.completedChapters[ch.id]);

    const simMounts = [];
    const workedPresets = [];

    const sectionsHtml = (ch.sections || []).map((sec) => `
      <section class="lesson-section" id="${esc(sec.id || '')}">
        <h2>${MD.renderInline(sec.heading)}</h2>
        ${(sec.blocks || []).map((b) => renderBlockHtml(b, simMounts, workedPresets)).join('\n')}
      </section>
    `).join('\n');

    main.innerHTML = `
      <article class="editorial-shell lesson-article">
        <header class="lesson-header">
          <div class="lesson-crumb">
            <span>Module ${mod ? mod.number : ''} · Chapter ${ch.number}</span>
            <span class="num">${ch.minutes || 25} min</span>
            ${ch.examWeight ? `<span title="Independent study priority estimate — not an official UBC Sauder or BCFSA exam weighting">Study Priority: ${esc(ch.examWeight)} (est.)</span>` : ''}
          </div>
          <h1>${MD.renderInline(ch.title)}</h1>
          ${ch.subtitle ? `<p class="lesson-subtitle">${MD.renderInline(ch.subtitle)}</p>` : ''}
          <div class="lesson-head-actions">
            <button type="button" class="btn btn-tonal btn-sm desktop-only-complete ${done ? 'is-done' : ''}" data-complete-btn="${esc(ch.id)}">${done ? '✓ Chapter Completed' : 'Mark Chapter Complete'}</button>
            <button type="button" class="btn btn-tonal btn-sm" data-open-calc>HP 10bII+ Calculator</button>
          </div>
        </header>

        ${Array.isArray(ch.objectives) && ch.objectives.length ? `
          <section class="objectives-open">
            <h3 class="open-section-kicker">Learning Objectives</h3>
            <ul>${ch.objectives.map((o) => `<li>${MD.renderInline(o)}</li>`).join('')}</ul>
          </section>` : ''}

        ${sectionsHtml}

        ${Array.isArray(ch.keyTakeaways) && ch.keyTakeaways.length ? `
          <section class="takeaways-open">
            <h2>Key Takeaways</h2>
            <ul>${ch.keyTakeaways.map((t) => `<li>${MD.renderInline(t)}</li>`).join('')}</ul>
          </section>` : ''}

        ${Array.isArray(ch.sources) && ch.sources.length ? `
          <section class="chapter-sources-box" aria-label="Official primary sources">
            <h3>Official Primary Sources (as of December 24, 2026)</h3>
            <ul>
              ${ch.sources.map((src) => {
                const safeUrl = /^https?:\/\//i.test(String(src.url || '').trim()) ? src.url.trim() : null;
                const asOf = src.asOf ? ` <span class="source-asof">(as of ${esc(src.asOf)})</span>` : '';
                return safeUrl
                  ? `<li><a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(src.title)}</a>${asOf}</li>`
                  : `<li>${esc(src.title)}${asOf}</li>`;
              }).join('')}
            </ul>
          </section>` : ''}

        <section class="chapter-quiz-section" id="chapter-quiz-mount"></section>

        <nav class="lesson-footer-nav" aria-label="Chapter navigation">
          <div>
            ${prev ? `<a href="#chapter/${esc(prev.id)}" class="btn btn-tonal">← Ch ${prev.number}: ${esc(prev.title)}</a>` : `<a href="#overview" class="btn btn-tonal">← Course Overview</a>`}
          </div>
          <div class="lesson-footer-right">
            <button type="button" class="btn btn-tonal ${done ? 'is-done' : ''}" data-complete-btn="${esc(ch.id)}">${done ? '✓ Chapter Completed' : 'Mark Chapter Complete'}</button>
            ${next ? `<a href="#chapter/${esc(next.id)}" class="btn btn-primary">Next: Ch ${next.number} →</a>` : `<a href="#exam" class="btn btn-primary">Take Mock Exam →</a>`}
          </div>
        </nav>
      </article>
    `;

    // Mount inline simulators
    simMounts.forEach((m) => {
      const el = document.getElementById(m.mountId);
      if (el) SIMS.mountSimulator(m.simId, el, m.preset);
    });

    // Bind worked example "Load in HP 10bII+" buttons
    main.querySelectorAll('[data-load-hp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = workedPresets[parseInt(btn.dataset.loadHp, 10)];
        SIMS.loadIntoDrawer(preset);
      });
    });

    // Bind completion & calculator buttons
    main.querySelectorAll(`[data-complete-btn="${ch.id}"]`).forEach((btn) => {
      btn.addEventListener('click', () => toggleChapterComplete(ch.id, course, route));
    });
    main.querySelectorAll('[data-open-calc]').forEach((btn) => {
      btn.addEventListener('click', () => toggleCalcDrawer(true));
    });

    // Mount Interactive Chapter Quiz
    const quizEl = document.getElementById('chapter-quiz-mount');
    if (quizEl && Array.isArray(ch.quiz) && ch.quiz.length) {
      mountChapterQuiz(quizEl, ch, course, route);
    }
  }

  function mountChapterQuiz(container, ch, course, route) {
    let mode = 'one'; // 'one' | 'all'
    let curIdx = 0;
    const saved = appState.quizAnswers[ch.id] || {};

    function saveQuizScore() {
      let correct = 0;
      let answered = 0;
      ch.quiz.forEach((q) => {
        if (saved[q.id] !== undefined) {
          answered++;
          if (saved[q.id] === q.answerIndex) correct++;
        }
      });
      appState.quizAnswers[ch.id] = saved;
      if (answered > 0) {
        appState.quizScores[ch.id] = { correct, total: ch.quiz.length };
      }
      saveState();
      updateSidebar(course, route);
    }

    function renderQuestionCard(q, idx) {
      const picked = saved[q.id];
      const answered = picked !== undefined;
      const isRight = answered && picked === q.answerIndex;
      return `
        <div class="quiz-card">
          <div class="quiz-q-meta">
            <span class="num">Question ${idx + 1} of ${ch.quiz.length}</span>
            ${q.difficulty ? `<span class="quiz-diff">${esc(q.difficulty)}</span>` : ''}
          </div>
          <div class="quiz-prompt">${MD.renderInline(q.prompt)}</div>
          <div class="quiz-options">
            ${(q.options || []).map((opt, oIdx) => {
              let cls = 'quiz-opt';
              if (answered) {
                if (oIdx === q.answerIndex) cls += ' is-correct';
                else if (oIdx === picked) cls += ' is-wrong';
              }
              return `
                <button type="button" class="${cls}" data-qid="${esc(q.id)}" data-oidx="${oIdx}" ${answered ? 'disabled' : ''}>
                  <span class="quiz-opt-letter">${String.fromCharCode(65 + oIdx)}</span>
                  <span class="quiz-opt-text">${MD.renderInline(opt)}</span>
                </button>`;
            }).join('')}
          </div>
          ${answered ? `
            <div class="quiz-feedback ${isRight ? 'is-correct' : 'is-wrong'}">
              <strong>${isRight ? 'Correct' : 'Incorrect — Correct answer is ' + String.fromCharCode(65 + q.answerIndex)}</strong>
              <p>${MD.renderInline(q.explanation)}</p>
            </div>` : ''}
        </div>`;
    }

    function render() {
      const answeredCount = ch.quiz.filter((q) => saved[q.id] !== undefined).length;
      const correctCount = ch.quiz.filter((q) => saved[q.id] === q.answerIndex).length;

      container.innerHTML = `
        <div class="quiz-header">
          <div>
            <h2>Chapter ${ch.number} Knowledge Check</h2>
            <span class="quiz-score-line num">${answeredCount}/${ch.quiz.length} answered · ${correctCount} correct</span>
          </div>
          <div class="quiz-controls">
            <button type="button" class="btn btn-tonal btn-sm ${mode === 'one' ? 'is-active' : ''}" data-qmode="one">One-by-One</button>
            <button type="button" class="btn btn-tonal btn-sm ${mode === 'all' ? 'is-active' : ''}" data-qmode="all">All at Once</button>
            ${answeredCount > 0 ? `<button type="button" class="btn btn-tonal btn-sm" data-qreset>Reset</button>` : ''}
          </div>
        </div>
        ${mode === 'one' ? `
          ${renderQuestionCard(ch.quiz[curIdx], curIdx)}
          <div class="quiz-stepper">
            <button type="button" class="btn btn-tonal btn-sm" data-qnav="prev" ${curIdx === 0 ? 'disabled' : ''}>← Previous</button>
            <span class="num">${curIdx + 1} / ${ch.quiz.length}</span>
            <button type="button" class="btn btn-tonal btn-sm" data-qnav="next" ${curIdx === ch.quiz.length - 1 ? 'disabled' : ''}>Next →</button>
          </div>` : `
          <div class="quiz-stack">
            ${ch.quiz.map((q, idx) => renderQuestionCard(q, idx)).join('')}
          </div>`}
      `;

      container.querySelectorAll('[data-qmode]').forEach((btn) => {
        btn.addEventListener('click', () => { mode = btn.dataset.qmode; render(); });
      });
      const resetBtn = container.querySelector('[data-qreset]');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          Object.keys(saved).forEach((k) => delete saved[k]);
          delete appState.quizScores[ch.id];
          appState.quizAnswers[ch.id] = {};
          saveState();
          updateSidebar(course, route);
          curIdx = 0;
          render();
        });
      }
      container.querySelectorAll('[data-qid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          saved[btn.dataset.qid] = parseInt(btn.dataset.oidx, 10);
          saveQuizScore();
          render();
        });
      });
      container.querySelectorAll('[data-qnav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.qnav === 'prev' && curIdx > 0) curIdx--;
          if (btn.dataset.qnav === 'next' && curIdx < ch.quiz.length - 1) curIdx++;
          render();
        });
      });
    }

    render();
  }

  /* =========================================================================
   * VIEW 3: INTERACTIVE LAB HUB (`#labs` / `#labs/<simId>`)
   * ========================================================================= */
  function renderLabs(main, simParam) {
    const labIds = Object.keys(SIMS.REGISTRY);
    const activeId = SIMS.REGISTRY[simParam] ? simParam : labIds[0];
    const activeDef = SIMS.REGISTRY[activeId];

    const shortNames = {
      'hp10b': 'HP 10bII+',
      'rate-amort': 'Rate & Amort',
      'stress-test': 'Stress Test & PTT',
      'commercial': 'Commercial NOI',
      'refi-vtb': 'Refi / APR / VTB',
      'title-foreclosure': 'Title & Foreclosure',
      'msa-compliance': 'MSA & FINTRAC'
    };

    main.innerHTML = `
      <div class="editorial-shell editorial-wide">
        <header class="page-head labs-header">
          <h1>Interactive Laboratories</h1>
          <p>Seven verified Canadian mortgage compounding and BC regulatory simulators with explicit formula assumptions.</p>
        </header>

        <div class="notion-tabs notion-tabs-scroll" role="tablist">
          ${labIds.map((id) => `
            <a href="#labs/${id}" class="notion-tab ${id === activeId ? 'is-active' : ''}">${esc(shortNames[id] || id)}</a>
          `).join('')}
        </div>

        <section class="lab-stage">
          <div class="lab-stage-head">
            <h2>${esc(activeDef.title)}</h2>
            <p>${esc(activeDef.subtitle)}</p>
          </div>
          <div id="lab-hub-mount"></div>
        </section>
      </div>
    `;

    const mount = document.getElementById('lab-hub-mount');
    if (mount) SIMS.mountSimulator(activeId, mount, {});
  }

  /* =========================================================================
   * VIEW 4: LICENSING MOCK EXAM SIMULATOR (`#exam`)
   * Dynamic pool counts, reload persistence + deadlineEpochMs, unanswered confirm, delete attempt
   * ========================================================================= */
  let examSession = null;
  let examTimerId = null;

  function stopExamTimer() {
    if (examTimerId) {
      clearInterval(examTimerId);
      examTimerId = null;
    }
  }

  function persistActiveExam() {
    try {
      if (!examSession || examSession.submitted) {
        root.localStorage.removeItem(ACTIVE_EXAM_KEY);
        return;
      }
      const payload = {
        modeLabel: examSession.modeLabel,
        questionIds: examSession.questions.map((q) => q.id),
        answers: examSession.answers,
        flagged: examSession.flagged,
        curIdx: examSession.curIdx,
        timed: examSession.timed,
        deadlineEpochMs: examSession.deadlineEpochMs || null,
        instantFeedback: examSession.instantFeedback,
        startedAt: examSession.startedAt || Date.now()
      };
      root.localStorage.setItem(ACTIVE_EXAM_KEY, JSON.stringify(payload));
    } catch (_err) {}
  }

  function clearActiveExamStorage() {
    try {
      root.localStorage.removeItem(ACTIVE_EXAM_KEY);
    } catch (_err) {}
  }

  function getRemainingSec(session) {
    if (!session || !session.timed || !session.deadlineEpochMs) return 0;
    return Math.max(0, Math.floor((session.deadlineEpochMs - Date.now()) / 1000));
  }

  function startExamTicker(main, course) {
    stopExamTimer();
    if (!examSession || !examSession.timed || examSession.submitted) return;
    examTimerId = setInterval(() => {
      if (!examSession || examSession.submitted) { stopExamTimer(); return; }
      const rem = getRemainingSec(examSession);
      examSession.remainingSec = rem;
      const el = document.getElementById('exam-timer-val');
      if (el) el.textContent = fmtTimer(rem);
      if (rem <= 0) {
        const activeMain = document.getElementById('app-main') || main;
        submitExam(activeMain, course, { autoExpired: true });
      }
    }, 1000);
  }

  function restoreActiveExam(course) {
    if (examSession || !course) return null;
    try {
      const raw = root.localStorage.getItem(ACTIVE_EXAM_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (!saved || !Array.isArray(saved.questionIds) || !saved.questionIds.length) {
        clearActiveExamStorage();
        return null;
      }
      const qMap = new Map((course.allMockQuestions || []).map((q) => [q.id, q]));
      const qs = saved.questionIds.map((id) => qMap.get(id)).filter(Boolean);
      if (!qs.length) {
        clearActiveExamStorage();
        return null;
      }
      examSession = {
        modeLabel: saved.modeLabel || `Practice (${qs.length} Q)`,
        questions: qs,
        answers: saved.answers || {},
        flagged: saved.flagged || {},
        curIdx: Math.min(Math.max(0, saved.curIdx || 0), qs.length - 1),
        timed: Boolean(saved.timed),
        deadlineEpochMs: saved.deadlineEpochMs || null,
        remainingSec: saved.timed && saved.deadlineEpochMs ? Math.max(0, Math.floor((saved.deadlineEpochMs - Date.now()) / 1000)) : 0,
        instantFeedback: Boolean(saved.instantFeedback),
        submitted: false,
        confirmingSubmit: false,
        autoExpired: false,
        reviewFilter: 'all',
        startedAt: saved.startedAt || Date.now()
      };
      return examSession;
    } catch (_err) {
      clearActiveExamStorage();
      return null;
    }
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function fmtTimer(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function renderExam(main, course, opts = {}) {
    const pool = course.allMockQuestions || [];
    const fullCount = Math.min(100, pool.length);
    const isPartial = pool.length < 100;
    const sprintCount = Math.min(25, pool.length);

    if (!examSession) {
      restoreActiveExam(course);
    }

    if (examSession && !examSession.submitted && examSession.timed && examSession.deadlineEpochMs && Date.now() >= examSession.deadlineEpochMs) {
      submitExam(main, course, { autoExpired: true });
      return;
    }

    if (!examSession) {
      const domains = Array.from(new Set(pool.map((q) => q.domain).filter(Boolean)));
      main.innerHTML = `
        <div class="editorial-shell editorial-wide">
          <header class="page-head">
            <h1>Licensing Mock Exam Simulator</h1>
            <p>Practice across ${pool.length} distinct exam-grade questions with full worked explanations and integrated HP 10bII+ calculator access.</p>
          </header>

          <div class="notice-strip" role="note">
            <span class="notice-kicker">Practice Benchmark</span>
            <p>Independent practice simulation mirroring the public <strong>100-question, 3-hour, 70% pass benchmark</strong> (1 mark per question) — 100% original questions, <strong>not an official UBC Sauder or BCFSA examination and not a pass guarantee</strong>.</p>
          </div>

          <div class="exam-modes-grid">
            <div class="exam-mode-card">
              <h3>${isPartial ? `Partial Simulation (${fullCount} Q)` : 'Timed Exam Simulation'}</h3>
              <p>${fullCount} questions${isPartial ? ' (full available pool)' : ''}, strict 3-hour countdown timer, 1 mark each, 70% pass benchmark. Full scorecard on submit.</p>
              <button type="button" class="btn btn-primary" data-start-exam="timed-full">${isPartial ? `Start Partial Simulation (${fullCount} Q · 3h)` : `Start ${fullCount}-Q Timed Exam (3h)`}</button>
            </div>
            <div class="exam-mode-card">
              <h3>Untimed Practice Mode</h3>
              <p>${fullCount} questions with no countdown pressure. Optionally check your answer and worked solution immediately after each question.</p>
              <label class="sim-check exam-instant-chk"><input type="checkbox" id="instant-fb-chk" checked> Show instant feedback &amp; explanation</label>
              <button type="button" class="btn btn-tonal" data-start-exam="untimed-full">Start Untimed Practice (${fullCount} Q)</button>
            </div>
            <div class="exam-mode-card">
              <h3>Quick ${sprintCount}-Question Sprint</h3>
              <p>${sprintCount} balanced questions across all domains in 45 minutes — ideal for daily timed calculation &amp; statutory speed drills.</p>
              <button type="button" class="btn btn-tonal" data-start-exam="sprint-25">Start ${sprintCount}-Q Sprint (45m)</button>
            </div>
            <div class="exam-mode-card">
              <h3>Domain-Focused Drill</h3>
              <p>Target a specific exam blueprint domain until your accuracy exceeds 85%.</p>
              <select id="exam-domain-sel" class="exam-select">
                ${domains.map((d) => `<option value="${esc(d)}">${esc(d)} (${pool.filter((q) => q.domain === d).length} Q)</option>`).join('')}
              </select>
              <button type="button" class="btn btn-tonal" data-start-exam="domain">Start Domain Drill</button>
            </div>
          </div>

          ${appState.examHistory.length ? `
            <section class="exam-history">
              <h2>Recent Attempts</h2>
              <div class="table-wrap">
                <table class="booktabs">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Mode</th>
                      <th class="num">Score</th>
                      <th class="num">Result</th>
                      <th class="num" aria-label="Remove attempt"></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${appState.examHistory.map((h, origIdx) => ({ h, origIdx })).reverse().slice(0, 12).map(({ h, origIdx }) => `
                      <tr>
                        <td class="num">${esc(h.date)}</td>
                        <td>${esc(h.mode)}</td>
                        <td class="num">${h.score} / ${h.total} (${h.pct}%)</td>
                        <td class="num ${h.pct >= 70 ? 'green' : 'rose'}">${h.pct >= 70 ? 'Benchmark Met' : 'Needs Review'}</td>
                        <td class="num"><button type="button" class="attempt-del-btn" data-del-attempt="${origIdx}" aria-label="Remove attempt from ${esc(h.date)}" title="Remove attempt">×</button></td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </section>` : ''}
        </div>
      `;

      main.querySelectorAll('[data-del-attempt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.dataset.delAttempt, 10);
          if (Number.isInteger(idx) && idx >= 0 && idx < appState.examHistory.length) {
            appState.examHistory.splice(idx, 1);
            saveState();
            renderExam(main, course);
          }
        });
      });

      main.querySelectorAll('[data-start-exam]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = btn.dataset.startExam;
          let qs = [];
          let seconds = 0;
          let modeLabel = '';
          let instantFeedback = false;

          if (kind === 'timed-full') {
            qs = shuffle(pool).slice(0, fullCount);
            seconds = 3 * 3600;
            modeLabel = isPartial ? `Partial Simulation (${qs.length} Q · 3h)` : `Timed Exam (${qs.length} Q · 3h)`;
          } else if (kind === 'untimed-full') {
            qs = shuffle(pool).slice(0, fullCount);
            seconds = 0;
            modeLabel = `Untimed Practice (${qs.length} Q)`;
            const chk = document.getElementById('instant-fb-chk');
            instantFeedback = chk ? chk.checked : true;
          } else if (kind === 'sprint-25') {
            qs = shuffle(pool).slice(0, sprintCount);
            seconds = 45 * 60;
            modeLabel = `${qs.length}-Question Sprint (45m)`;
          } else {
            const sel = document.getElementById('exam-domain-sel');
            const dom = sel ? sel.value : domains[0];
            qs = shuffle(pool.filter((q) => q.domain === dom));
            seconds = 0;
            modeLabel = `Domain Drill: ${dom} (${qs.length} Q)`;
            instantFeedback = true;
          }

          if (!qs.length) return;
          const now = Date.now();
          examSession = {
            modeLabel,
            questions: qs,
            answers: {},
            flagged: {},
            curIdx: 0,
            timed: seconds > 0,
            deadlineEpochMs: seconds > 0 ? now + seconds * 1000 : null,
            remainingSec: seconds,
            instantFeedback,
            submitted: false,
            confirmingSubmit: false,
            autoExpired: false,
            reviewFilter: 'all',
            startedAt: now
          };
          persistActiveExam();
          startExamTicker(main, course);
          updateSidebar(course, parseRoute());
          renderExam(main, course, { focusQuestion: true });
        });
      });
      return;
    }

    if (examSession.submitted) {
      renderExamScorecard(main, course);
      return;
    }

    // Ensure ticker is running when returning to an active timed exam (including after reload)
    if (examSession.timed) {
      examSession.remainingSec = getRemainingSec(examSession);
      if (!examTimerId) startExamTicker(main, course);
    }

    // Active Exam Runner
    const qs = examSession.questions;
    const q = qs[examSession.curIdx];
    const picked = examSession.answers[q.id];
    const isFlagged = Boolean(examSession.flagged[q.id]);
    const answeredTotal = Object.keys(examSession.answers).length;
    const unansweredTotal = qs.length - answeredTotal;
    const showInstant = examSession.instantFeedback && picked !== undefined;

    main.innerHTML = `
      <div class="editorial-shell editorial-wide">
        <div class="exam-topbar">
          <div>
            <strong>${esc(examSession.modeLabel)}</strong>
            <span class="exam-sub num">Answered ${answeredTotal}/${qs.length}</span>
          </div>
          <div class="exam-topbar-actions">
            ${examSession.timed ? `<span class="exam-timer num" id="exam-timer-val">${fmtTimer(examSession.remainingSec)}</span>` : `<span class="exam-timer">Untimed</span>`}
            <button type="button" class="btn btn-tonal btn-sm" data-exam-calc>HP 10bII+</button>
            <button type="button" class="btn btn-primary btn-sm" data-exam-submit>Submit Exam</button>
          </div>
        </div>

        ${examSession.confirmingSubmit ? `
          <div class="exam-confirm-banner" role="alertdialog" aria-label="Confirm exam submission">
            <div class="exam-confirm-copy">
              <strong>You have ${unansweredTotal} unanswered question${unansweredTotal === 1 ? '' : 's'}. Submit anyway?</strong>
              <span>Unanswered items are scored as 0. You can return to finish them or submit now.</span>
            </div>
            <div class="exam-confirm-actions">
              <button type="button" class="btn btn-tonal btn-sm" data-confirm-cancel>Cancel / Return to Exam</button>
              <button type="button" class="btn btn-primary btn-sm" data-confirm-submit>Confirm Submit</button>
            </div>
          </div>` : ''}

        <div class="exam-workspace">
          <div class="exam-main-col">
            <div class="quiz-card">
              <div class="quiz-q-meta">
                <span class="num">Question ${examSession.curIdx + 1} of ${qs.length} · ${esc(q.domain || '')}</span>
                <button type="button" class="btn btn-tonal btn-sm ${isFlagged ? 'is-flagged' : ''}" data-exam-flag>${isFlagged ? '⚑ Flagged' : '⚐ Flag for Review'}</button>
              </div>
              <div class="quiz-prompt" tabindex="-1" id="exam-question-stem">${MD.renderInline(q.prompt)}</div>
              <div class="quiz-options">
                ${(q.options || []).map((opt, oIdx) => {
                  let cls = 'quiz-opt';
                  if (showInstant) {
                    if (oIdx === q.answerIndex) cls += ' is-correct';
                    else if (oIdx === picked) cls += ' is-wrong';
                  } else if (oIdx === picked) {
                    cls += ' is-selected';
                  }
                  return `
                    <button type="button" class="${cls}" data-exam-opt="${oIdx}">
                      <span class="quiz-opt-letter">${String.fromCharCode(65 + oIdx)}</span>
                      <span class="quiz-opt-text">${MD.renderInline(opt)}</span>
                    </button>`;
                }).join('')}
              </div>
              ${showInstant ? `
                <div class="quiz-feedback ${picked === q.answerIndex ? 'is-correct' : 'is-wrong'}">
                  <strong>${picked === q.answerIndex ? 'Correct' : 'Incorrect — Correct answer is ' + String.fromCharCode(65 + q.answerIndex)}</strong>
                  <p>${MD.renderInline(q.explanation)}</p>
                </div>` : ''}
            </div>

            <div class="quiz-stepper">
              <button type="button" class="btn btn-tonal" data-exam-nav="prev" ${examSession.curIdx === 0 ? 'disabled' : ''}>← Previous</button>
              <button type="button" class="btn btn-ghost" data-exam-quit>Abandon Exam</button>
              <button type="button" class="btn btn-primary" data-exam-nav="next" ${examSession.curIdx === qs.length - 1 ? 'disabled' : ''}>Next →</button>
            </div>
          </div>

          <aside class="exam-nav-panel">
            <div class="exam-nav-head">Question Navigator</div>
            <div class="exam-grid">
              ${qs.map((item, idx) => {
                const a = examSession.answers[item.id] !== undefined;
                const fl = Boolean(examSession.flagged[item.id]);
                const cur = idx === examSession.curIdx;
                return `<button type="button" class="exam-cell ${cur ? 'is-current' : ''} ${a ? 'is-answered' : ''} ${fl ? 'is-flagged' : ''}" data-exam-jump="${idx}">${idx + 1}</button>`;
              }).join('')}
            </div>
          </aside>
        </div>
      </div>
    `;

    main.querySelector('[data-exam-calc]')?.addEventListener('click', () => toggleCalcDrawer(true));
    main.querySelector('[data-exam-flag]')?.addEventListener('click', () => {
      examSession.flagged[q.id] = !examSession.flagged[q.id];
      persistActiveExam();
      renderExam(main, course);
    });
    main.querySelectorAll('[data-exam-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        examSession.answers[q.id] = parseInt(btn.dataset.examOpt, 10);
        examSession.confirmingSubmit = false;
        persistActiveExam();
        renderExam(main, course);
      });
    });
    main.querySelectorAll('[data-exam-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.examNav === 'prev' && examSession.curIdx > 0) examSession.curIdx--;
        if (btn.dataset.examNav === 'next' && examSession.curIdx < qs.length - 1) examSession.curIdx++;
        persistActiveExam();
        renderExam(main, course, { focusQuestion: true });
      });
    });
    main.querySelectorAll('[data-exam-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        examSession.curIdx = parseInt(btn.dataset.examJump, 10);
        persistActiveExam();
        renderExam(main, course, { focusQuestion: true });
      });
    });
    main.querySelector('[data-exam-quit]')?.addEventListener('click', () => {
      stopExamTimer();
      examSession = null;
      clearActiveExamStorage();
      updateSidebar(course, parseRoute());
      renderExam(main, course);
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
    main.querySelector('[data-exam-submit]')?.addEventListener('click', () => {
      const remainingUnanswered = qs.length - Object.keys(examSession.answers).length;
      if (remainingUnanswered > 0) {
        examSession.confirmingSubmit = true;
        renderExam(main, course);
        window.scrollTo({ top: 0, behavior: 'auto' });
        main.querySelector('.exam-confirm-banner')?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        return;
      }
      submitExam(main, course);
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
    main.querySelector('[data-confirm-cancel]')?.addEventListener('click', () => {
      examSession.confirmingSubmit = false;
      renderExam(main, course);
    });
    main.querySelector('[data-confirm-submit]')?.addEventListener('click', () => {
      submitExam(main, course);
      window.scrollTo({ top: 0, behavior: 'auto' });
    });

    if (opts && opts.focusQuestion) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      const stem = main.querySelector('#exam-question-stem');
      if (stem) {
        stem.focus({ preventScroll: true });
        const rect = stem.getBoundingClientRect();
        if (rect.top < 56 || rect.top > window.innerHeight * 0.5) {
          stem.scrollIntoView({ block: 'start', behavior: 'auto' });
        }
      }
    }
  }

  function submitExam(main, course, opts) {
    stopExamTimer();
    if (!examSession) return;
    examSession.submitted = true;
    examSession.confirmingSubmit = false;
    examSession.autoExpired = Boolean(opts && opts.autoExpired);
    clearActiveExamStorage();

    const qs = examSession.questions;
    let correct = 0;
    const domains = {};
    qs.forEach((q) => {
      const d = q.domain || 'General';
      if (!domains[d]) domains[d] = { correct: 0, total: 0 };
      domains[d].total++;
      if (examSession.answers[q.id] === q.answerIndex) {
        correct++;
        domains[d].correct++;
      }
    });
    const pct = Math.round((correct / Math.max(1, qs.length)) * 100);
    appState.examHistory.push({
      id: 'att-' + Date.now(),
      date: new Date().toLocaleDateString('en-CA'),
      mode: examSession.modeLabel,
      score: correct,
      total: qs.length,
      pct,
      domains
    });
    saveState();
    updateSidebar(course, parseRoute());
    renderExamScorecard(main, course);
  }

  function renderExamScorecard(main, course) {
    const qs = examSession.questions;
    let correct = 0;
    const domains = {};
    qs.forEach((q) => {
      const d = q.domain || 'General';
      if (!domains[d]) domains[d] = { correct: 0, total: 0 };
      domains[d].total++;
      if (examSession.answers[q.id] === q.answerIndex) {
        correct++;
        domains[d].correct++;
      }
    });
    const pct = Math.round((correct / Math.max(1, qs.length)) * 100);
    const passed = pct >= 70;

    const filter = examSession.reviewFilter || 'all';
    const filtered = qs.filter((q) => {
      if (filter === 'missed') return examSession.answers[q.id] !== q.answerIndex;
      if (filter === 'flagged') return Boolean(examSession.flagged[q.id]);
      return true;
    });

    const chMap = {};
    (course.allChapters || []).forEach((c) => { chMap[c.number] = c; });

    main.innerHTML = `
      <div class="editorial-shell editorial-wide">
        <header class="page-head">
          <div class="scorecard-head">
            <div>
              <h1>Exam Scorecard · ${esc(examSession.modeLabel)}</h1>
              <p class="num">Score: <strong>${correct} / ${qs.length} (${pct}%)</strong> · Benchmark: 70%</p>
            </div>
            <span class="verdict-badge ${passed ? 'is-pass' : 'is-fail'}">${passed ? '70% Benchmark Met' : 'Below 70% Benchmark'}</span>
          </div>
        </header>

        ${examSession.autoExpired ? `
          <div class="notice-strip" role="status">
            <span class="notice-kicker">Timer Expired</span>
            <p>Time expired while away — exam automatically submitted with your saved answers.</p>
          </div>` : ''}

        <section class="ratio-visual-block">
          <strong>Per-Domain Mastery (70% Benchmark Line)</strong>
          ${Object.entries(domains).map(([dom, stat]) => {
            const dp = Math.round((stat.correct / stat.total) * 100);
            return `
              <div class="ratio-bar-row">
                <div class="ratio-bar-meta">
                  <span>${esc(dom)}</span>
                  <strong class="num ${dp >= 70 ? 'green' : 'rose'}">${stat.correct}/${stat.total} (${dp}%)</strong>
                </div>
                <div class="ratio-track">
                  <div class="ratio-fill ${dp >= 70 ? 'fill-pass' : 'fill-fail'}" style="width:${dp}%"></div>
                  <div class="ratio-tick" style="left:70%"><span>70%</span></div>
                </div>
              </div>`;
          }).join('')}
        </section>

        <div class="exam-review-bar">
          <div class="notion-tabs">
            <button type="button" class="notion-tab ${filter === 'all' ? 'is-active' : ''}" data-rf="all">All (${qs.length})</button>
            <button type="button" class="notion-tab ${filter === 'missed' ? 'is-active' : ''}" data-rf="missed">Missed (${qs.length - correct})</button>
            <button type="button" class="notion-tab ${filter === 'flagged' ? 'is-active' : ''}" data-rf="flagged">Flagged (${Object.values(examSession.flagged).filter(Boolean).length})</button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-new-exam>Start New Exam</button>
        </div>

        <div class="quiz-stack">
          ${filtered.map((q) => {
            const picked = examSession.answers[q.id];
            const ok = picked === q.answerIndex;
            const srcCh = chMap[q.chapter];
            return `
              <div class="quiz-card">
                <div class="quiz-q-meta">
                  <span>${esc(q.domain || '')} ${srcCh ? `· <a href="#chapter/${esc(srcCh.id)}">Review Ch ${srcCh.number}: ${esc(srcCh.title)}</a>` : ''}</span>
                  <span class="${ok ? 'green' : 'rose'}">${ok ? 'Correct' : (picked === undefined ? 'Unanswered' : 'Missed')}</span>
                </div>
                <div class="quiz-prompt">${MD.renderInline(q.prompt)}</div>
                <div class="quiz-options">
                  ${(q.options || []).map((opt, oIdx) => {
                    let cls = 'quiz-opt';
                    if (oIdx === q.answerIndex) cls += ' is-correct';
                    else if (oIdx === picked) cls += ' is-wrong';
                    return `<div class="${cls}"><span class="quiz-opt-letter">${String.fromCharCode(65 + oIdx)}</span><span class="quiz-opt-text">${MD.renderInline(opt)}</span></div>`;
                  }).join('')}
                </div>
                <div class="quiz-feedback ${ok ? 'is-correct' : 'is-wrong'}">
                  <p>${MD.renderInline(q.explanation)}</p>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>
    `;

    main.querySelectorAll('[data-rf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        examSession.reviewFilter = btn.dataset.rf;
        renderExamScorecard(main, course);
      });
    });
    main.querySelector('[data-new-exam]')?.addEventListener('click', () => {
      examSession = null;
      renderExam(main, course);
    });
  }

  /* =========================================================================
   * VIEW 5: SPACED-REPETITION FLASHCARD STUDIO (`#flashcards`)
   * ========================================================================= */
  let fcKeyHandler = null;

  function detachFcKeys() {
    if (fcKeyHandler) {
      document.removeEventListener('keydown', fcKeyHandler);
      fcKeyHandler = null;
    }
  }

  function sm2Schedule(prev, quality) {
    const now = Date.now();
    const DAY = 86400000;
    let reps = prev ? prev.reps : 0;
    let interval = prev ? prev.interval : 0;
    let ease = prev ? prev.ease : 2.5;

    if (quality === 1) {
      reps = 0;
      interval = 0;
      ease = Math.max(1.3, ease - 0.2);
      return { reps, interval, ease, due: now + 10 * 60000 };
    }

    if (reps === 0) interval = quality === 2 ? 1 : (quality === 3 ? 1 : 4);
    else if (reps === 1) interval = quality === 2 ? 3 : (quality === 3 ? 6 : 10);
    else {
      const mult = quality === 2 ? 1.2 : (quality === 4 ? ease * 1.3 : ease);
      interval = Math.max(1, Math.round(interval * mult));
    }
    reps++;
    ease = Math.max(1.3, ease + (quality === 4 ? 0.15 : (quality === 2 ? -0.15 : 0)));
    return { reps, interval, ease, due: now + interval * DAY };
  }

  function renderFlashcards(main, course, route) {
    const allCards = course.allFlashcards || [];
    let filterMod = 'all';
    let onlyDue = true;
    let flipped = false;
    let showHint = false;
    let curCardId = null;

    function getQueue() {
      const now = Date.now();
      return allCards.filter((fc) => {
        if (filterMod !== 'all') {
          const mod = (course.modules || []).find((m) => String(m.number) === filterMod);
          const chNums = new Set((mod && mod.chapters || []).map((c) => c.number));
          if (!chNums.has(fc.chapter)) return false;
        }
        if (onlyDue) {
          const rec = appState.flashcards[fc.id];
          return !rec || (rec.due || 0) <= now;
        }
        return true;
      });
    }

    function rateCard(card, quality) {
      appState.flashcards[card.id] = sm2Schedule(appState.flashcards[card.id], quality);
      saveState();
      updateSidebar(course, route);
      flipped = false;
      showHint = false;
      curCardId = null;
      draw();
    }

    function draw() {
      const queue = getQueue();
      let card = queue.find((c) => c.id === curCardId) || queue[0] || null;
      if (card) curCardId = card.id;

      main.innerHTML = `
        <div class="editorial-shell">
          <header class="page-head">
            <h1>Spaced-Repetition Flashcard Studio</h1>
            <p>Active retrieval powered by persistent SM-2 scheduling. Press Space to flip, or 1–4 to rate once revealed.</p>
          </header>

          <div class="fc-toolbar">
            <select id="fc-mod-filter" class="exam-select">
              <option value="all" ${filterMod === 'all' ? 'selected' : ''}>All Modules (${allCards.length} cards)</option>
              ${(course.modules || []).map((m) => `<option value="${m.number}" ${filterMod === String(m.number) ? 'selected' : ''}>Module ${m.number}: ${esc(m.shortTitle || m.title)}</option>`).join('')}
            </select>
            <label class="sim-check"><input type="checkbox" id="fc-due-chk" ${onlyDue ? 'checked' : ''}> Due for Review Only (${queue.length})</label>
            <button type="button" class="btn btn-tonal btn-sm" id="fc-export-btn">Export JSON</button>
          </div>

          ${card ? `
            <div class="fc-stage">
              <div class="fc-meta">
                <span>Chapter ${card.chapter} · ${(card.tags || []).join(', ')}</span>
                <span class="num">${queue.length} remaining in queue</span>
              </div>
              <div class="fc-card ${flipped ? 'is-flipped' : ''}" id="fc-card-surface" tabindex="0" role="button" aria-label="Flip flashcard">
                <div class="fc-side-label">${flipped ? 'Answer' : 'Prompt'}</div>
                <div class="fc-text">${MD.renderInline(flipped ? card.back : card.front)}</div>
                ${!flipped && card.hint ? `
                  <div class="fc-hint-row">
                    ${showHint ? `<div class="fc-hint-text">Hint: ${MD.renderInline(card.hint)}</div>` : `<button type="button" class="btn btn-tonal btn-sm" id="fc-hint-btn">Show Hint</button>`}
                  </div>` : ''}
              </div>
              ${!flipped ? `
                <div class="fc-actions">
                  <button type="button" class="btn btn-hero-primary" id="fc-flip-btn">Show Answer</button>
                </div>` : `
                <div class="fc-rate-grid">
                  <button type="button" class="fc-rate-btn rate-again" data-rate="1"><strong>Again</strong><span>10 min</span></button>
                  <button type="button" class="fc-rate-btn rate-hard" data-rate="2"><strong>Hard</strong><span>Soon</span></button>
                  <button type="button" class="fc-rate-btn rate-good" data-rate="3"><strong>Good</strong><span>Standard</span></button>
                  <button type="button" class="fc-rate-btn rate-easy" data-rate="4"><strong>Easy</strong><span>Extended</span></button>
                </div>`}
            </div>` : `
            <div class="empty-state">
              <h3>All Due Flashcards Reviewed</h3>
              <p>You have cleared every due card in this filter. Uncheck "Due for Review Only" to drill all ${allCards.length} cards immediately.</p>
              <button type="button" class="btn btn-tonal" id="fc-show-all-btn">Practice All Cards</button>
            </div>`}

          <p class="sim-footnote">Flashcard scheduling (SM-2) saves automatically in your browser. Filter by module or toggle due cards above at any time.</p>
        </div>
      `;

      main.querySelector('#fc-mod-filter')?.addEventListener('change', (e) => {
        filterMod = e.target.value; flipped = false; showHint = false; curCardId = null; draw();
      });
      main.querySelector('#fc-due-chk')?.addEventListener('change', (e) => {
        onlyDue = e.target.checked; flipped = false; showHint = false; curCardId = null; draw();
      });
      main.querySelector('#fc-show-all-btn')?.addEventListener('click', () => {
        onlyDue = false; draw();
      });
      main.querySelector('#fc-hint-btn')?.addEventListener('click', (e) => {
        e.stopPropagation(); showHint = true; draw();
      });
      main.querySelector('#fc-flip-btn')?.addEventListener('click', () => { flipped = true; draw(); });
      main.querySelector('#fc-card-surface')?.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        flipped = !flipped; draw();
      });
      main.querySelectorAll('[data-rate]').forEach((btn) => {
        btn.addEventListener('click', () => rateCard(card, parseInt(btn.dataset.rate, 10)));
      });
      main.querySelector('#fc-export-btn')?.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(allCards, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'bc-mortgage-2026-flashcards.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });

      detachFcKeys();
      fcKeyHandler = (e) => {
        if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
        if (!card) return;
        if (e.code === 'Space') {
          e.preventDefault();
          flipped = !flipped;
          draw();
        } else if (flipped && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
          e.preventDefault();
          rateCard(card, parseInt(e.code.replace('Digit', ''), 10));
        }
      };
      document.addEventListener('keydown', fcKeyHandler);
    }

    draw();
  }

  /* =========================================================================
   * VIEW 6: SEARCHABLE GLOSSARY (`#glossary`)
   * ========================================================================= */
  function renderGlossary(main, course) {
    const terms = (course.allGlossary || []).slice().sort((a, b) => a.term.localeCompare(b.term));
    const cats = ['All', ...Array.from(new Set(terms.map((t) => t.category).filter(Boolean))).sort()];
    let query = '';
    let activeCat = 'All';

    const chMap = {};
    (course.allChapters || []).forEach((c) => { chMap[c.number] = c; });

    function draw() {
      const q = query.trim().toLowerCase();
      const visible = terms.filter((t) => {
        if (activeCat !== 'All' && t.category !== activeCat) return false;
        if (!q) return true;
        return t.term.toLowerCase().includes(q)
          || (t.definition || '').toLowerCase().includes(q)
          || (t.statuteOrFormula || '').toLowerCase().includes(q);
      });

      const listEl = document.getElementById('glossary-results');
      if (!listEl) return;
      document.getElementById('glossary-count').textContent = `${visible.length} of ${terms.length} terms`;
      listEl.innerHTML = visible.length ? visible.map((t) => {
        const ch = chMap[t.chapter];
        return `
          <article class="gloss-item">
            <div class="gloss-top">
              <h3>${esc(t.term)}</h3>
              <div class="gloss-meta">
                <span>${esc(t.category || '')}</span>
                ${ch ? `<a href="#chapter/${esc(ch.id)}">Ch ${ch.number}</a>` : ''}
              </div>
            </div>
            <p>${MD.renderInline(t.definition)}</p>
            ${t.statuteOrFormula ? `<div class="gloss-ref">${MD.renderInline(t.statuteOrFormula)}</div>` : ''}
          </article>`;
      }).join('') : `<div class="empty-state"><p>No glossary entries match "${esc(query)}".</p></div>`;
    }

    main.innerHTML = `
      <div class="editorial-shell editorial-wide">
        <header class="page-head">
          <h1>Glossary of BC Mortgage Law &amp; Finance</h1>
          <p id="glossary-count">${terms.length} verified terms across 2026 MSA legislation, BC Torrens property law, finance, underwriting, and appraisal.</p>
        </header>

        <div class="gloss-controls">
          <input type="search" id="gloss-search" class="gloss-search" placeholder="Search terms, statutes (e.g. Form 1A, s. 347, Order Nisi, DCR)..." aria-label="Search glossary">
          <div class="gloss-cats">
            ${cats.map((c) => `<button type="button" class="filter-chip ${c === activeCat ? 'is-active' : ''}" data-gcat="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>
        </div>

        <div id="glossary-results" class="gloss-list"></div>
      </div>
    `;

    document.getElementById('gloss-search')?.addEventListener('input', (e) => {
      query = e.target.value;
      draw();
    });
    main.querySelectorAll('[data-gcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCat = btn.dataset.gcat;
        main.querySelectorAll('[data-gcat]').forEach((b) => b.classList.toggle('is-active', b === btn));
        draw();
      });
    });

    draw();
  }

  /* =========================================================================
   * VIEW 7: PRINTABLE FORMULA & 2026 REGULATORY QUICK-REFERENCE (`#formulas`)
   * ========================================================================= */
  function renderFormulas(main) {
    const blocks = [
      {
        title: '1. Canadian Interest Rates & Compounding Conventions',
        markdown: [
          '**Semi-Annual Compounding ($j_2$) → Equivalent Monthly Rate ($i_{mo}$):** Standard Canadian fixed-rate blended mortgage convention (*Interest Act* s. 6 disclosure rule):',
          '$$i_{mo} = \\left(1 + \\frac{j_2}{2}\\right)^{1/6} - 1 \\qquad \\text{EAR} = \\left(1 + \\frac{j_2}{2}\\right)^2 - 1$$',
          '**General Equivalent Periodic Rate ($p$ payments/yr from nominal $j_m$ compounded $m$ times/yr):**',
          '$$i_p = \\left(1 + \\frac{j_m}{m}\\right)^{m/p} - 1$$',
          'Note: Monthly compounding ($j_{12}$, where $i_{mo} = j_{12}/12$) is widely used on variable-rate mortgages and HELOCs; *Interest Act* s. 6 is a rate-disclosure rule for sinking-fund, blended P&I, or stipulated-repayment mortgages rather than a blanket ban on monthly compounding.'
        ].join('\n\n')
      },
      {
        title: '2. Level Payment, Outstanding Balance (OSB) & HP 10bII+ Setup',
        markdown: [
          '$$\\text{PMT} = PV \\cdot \\frac{i_p}{1 - (1 + i_p)^{-N}} \\qquad \\text{OSB}_k = PV(1 + i_p)^k - \\text{PMT}\\,\\frac{(1 + i_p)^k - 1}{i_p}$$',
          '- **HP 10bII+ Fixed Canadian Setup:** Set `12 [P/YR]` and `2 [C/YR]` (or convert $j_2 \\to j_{12}$ via `NOM%`/`EFF%`). Enter `PV` positive (loan received), `PMT` negative (outflow), `FV` negative (remaining OSB at term end).',
          '- **Accelerated Bi-Weekly:** $\\text{PMT}_{\\text{accel BW}} = \\text{Monthly PMT} / 2$ paid 26 times/yr (= 13 monthly payments/yr).',
          '- **Interest Act s. 10 (5-Year Prepayment Rule):** Applies when principal or interest secured by a real-property mortgage is **not contractually payable until more than 5 years after the mortgage date**. After 5 years from the mortgage date, tender/payment of principal + accrued interest (under ss. 6–9) **plus 3 months’ further interest in lieu of notice** stops all further interest. **Exclusions (s. 10(2)):** Does **not** apply to (a) mortgages/debentures given by a **corporation** (joint stock company or other corporation), or (b) **prescribed mortgages/debentures given by prescribed entities** under regulations.'
        ].join('\n\n')
      },
      {
        title: '3. Residential Qualification, OSFI B-20 & CMHC (2025–2026)',
        markdown: [
          '$$\\text{GDS} = \\frac{\\text{PITH} + 0.50 \\times \\text{Strata} + \\text{Site Lease}}{\\text{Gross Monthly Income}} \\le 39\\% \\qquad \\text{TDS} = \\frac{\\text{GDS Items} + \\text{Other Debts}}{\\text{Gross Monthly Income}} \\le 44\\%$$',
          '- **OSFI Guideline B-20 MQR:** $\\max(\\text{Contract Rate} + 2.00\\%,\\ 5.25\\%)$. **Exempt** for uninsured straight-switch renewals at FRFIs (eff. Nov 21, 2024) with no loan or amortization increase.',
          '- **Tiered Minimum Down Payment (< $1,500,000):** $5\\%$ on first $\\$500,000$ + $10\\%$ on portion from $\\$500,000.01$ to $\\$1,499,999.99$. Properties $\\ge \\$1,500,000$ require $\\ge 20\\%$ down.',
          '- **CMHC Purchase (25-Yr):** $\\le 65\\%$: 0.60% · 65.01–75%: 1.70% · 75.01–80%: 2.40% · 80.01–85%: 2.80% · 85.01–90%: 3.10% · 90.01–95%: 4.00% (4.50% non-trad). **BC PST = 0%.**',
          '- **CMHC Home Start (30-Yr, >80% LTV, FTHB or New Build):** 80.01–85%: **3.00%** · 85.01–90%: **3.30%** · 90.01–95%: **4.20%** (4.70% non-trad).'
        ].join('\n\n')
      },
      {
        title: '4. Commercial Underwriting, Income Appraisal & VTB Adjustments',
        markdown: [
          '$$\\text{NOI} = \\text{PGI} - \\text{Vacancy} + \\text{Other Income} - \\text{OpEx} \\qquad V = \\frac{\\text{NOI}}{R_O} \\qquad \\text{DCR} = \\frac{\\text{NOI}}{\\text{Annual Debt Service}}$$',
          '$$\\text{Illustrative Constrained Maximum} = \\min\\left(V \\times \\text{Max LTV},\\ \\text{PV}\\left(\\frac{\\text{NOI}}{12 \\times \\text{Min DCR}}\\right)\\right)$$',
          '- **VTB Cash-Equivalent Value:** $\\text{Down Payment} + \\text{PV}_{i_{\\text{market}}}(\\text{VTB Payments} + \\text{VTB Term OSB})$.',
          '- **Criminal Code s. 347 (Eff. Jan 1, 2025):** Consumer cap lowered from 60% EAR to **35% actuarial APR** on credit advanced; commercial loans $>\\$10\\text{K}$–$\\$500\\text{K}$ capped at **48% APR**; commercial loans $>\\$500\\text{K}$ conditionally exempt (`SOR/2024-114`).'
        ].join('\n\n')
      },
      {
        title: '5. BC Property Transfer Tax (PTT) & 2026 MSA Regulatory Quick Facts',
        markdown: [
          '- **BC General PTT:** 1% on first $\\$200\\text{K}$ · 2% on $\\$200\\text{K}$–$\\$2\\text{M}$ · 3% over $\\$2\\text{M}$ · further **+2%** on residential portion over $\\$3\\text{M}$.',
          '- **BC FTHB Exemption:** First $\\$500\\text{K}$ ($\\$8,000$ relief) up to $\\$835\\text{K}$ FMV; phased $\\$835\\text{K}$–$\\$860\\text{K}$. **Newly Built:** 100% up to $\\$1.10\\text{M}$; phased $\\$1.10\\text{M}$–$\\$1.15\\text{M}$.',
          '- **2026 MSA (Eff. Oct 13, 2026):** Consolidated **s. 9(1)** establishes **3** licence levels (*Mortgage Brokerage*, *Principal Broker*, *Mortgage Broker*; non-individuals may only be licensed as a Mortgage Brokerage *unless permitted by the regulations*, s. 9(3)). **4** licence categories (Rules s. 2): *Dealing*, *Trading*, *Administering*, *Mortgage Lending*.',
          '- **Disclosures (MSA Rules ss. 68–74), E&O & Caps:** **s. 68** Representation Disclosure (Form 1A) before dealing/trading services (subject to s. 68(3) factual-response exception); **s. 69** Risks to Unrepresented Party (subject to s. 69(3) excluding permitted persons); **s. 70** reasonable steps on suitability & material risks for borrower/lender (subject to s. 70(3) exceptions); **s. 71** prompt non-client remuneration (`s. 71(3)/(4)`); **s. 72** Form 4 expected remuneration (expressed as a dollar amount under `s. 72(3)` when received as money); **s. 74** specified direct/indirect transaction interest (≥ 2 business days before agreement or signing, whichever is earlier). **E&O Insurance (Rules s. 62):** $\\$500,000$ per single occurrence AND $\\$1,000,000$ per 365-day period with extended fraud coverage. Principal Broker cap (ss. 4–5): up to 4 related brokerages + branch offices combined (or greater max approved by Superintendent). Residential office (s. 6): max 2 licensees.',
          '- **Own-Money Exemptions & Enforcement:** **Reg. s. 39** exempts lending own/spouse’s money ONLY when all 3 conditions hold (own/spouse’s money + acting for no one else + not carrying on a lending business); **Reg. s. 40** provides a particular-mortgage exception for licensees with written disclosure to the Principal Broker. Under **s. 59(7)(a)**, once an administrative penalty is imposed, no further Part 4 proceedings may be taken except enforcement (after a 30-day hearing request under s. 59(4)(b), the Superintendent may cancel and issue a discipline notice). **FST appeals (s. 57(2))** apply to specified decisions/orders, distinct from s. 59 penalty hearing requests.',
          '- **FINTRAC PCMLTFA (Eff. Oct 11, 2024):** Brokers, administrators, and non-FE lenders are independent reporting entities (5-element compliance program, ID verification, PEP/HIO, STR/LCTR/LVCTR, 5-year records).'
        ].join('\n\n')
      }
    ];

    main.innerHTML = `
      <div class="editorial-shell editorial-wide">
        <header class="page-head formula-head">
          <div>
            <h1>Formula, HP 10bII+ &amp; 2026 Regulatory Sheet</h1>
            <p>Concise single-page exam reference covering Canadian mortgage mathematics, OSFI B-20, CMHC schedules, BC PTT, and the October 13, 2026 MSA.</p>
          </div>
          <button type="button" class="btn btn-tonal no-print" id="print-sheet-btn">Print / Save PDF</button>
        </header>

        <div class="formula-sheet-stack">
          ${blocks.map((b) => `
            <section class="formula-section">
              <h2>${esc(b.title)}</h2>
              <div class="prose-block">${MD.renderBlock(b.markdown)}</div>
            </section>`).join('')}
        </div>
      </div>
    `;

    document.getElementById('print-sheet-btn')?.addEventListener('click', () => window.print());
  }

  /* =========================================================================
   * ROUTER & BOOTSTRAP
   * ========================================================================= */
  function parseRoute() {
    const hash = (window.location.hash || '#overview').replace(/^#/, '');
    const parts = hash.split('/').filter(Boolean);
    const view = parts[0] || 'overview';
    const param = parts[1] || null;
    return { view, param };
  }

  function renderCurrentRoute() {
    detachFcKeys();
    const course = getCourse();
    const main = document.getElementById('app-main');
    if (!main) return;

    if (!course) {
      main.innerHTML = `
        <div class="editorial-shell">
          <div class="empty-state">
            <h2>Course Data Bundle Not Loaded</h2>
            <p>Expected compiled bundle at <code>./data/course-data.js</code>. Run the course build/assembly script to compile <code>module1.json</code>–<code>module6.json</code> into <code>course-data.js</code>.</p>
          </div>
        </div>`;
      return;
    }

    const route = parseRoute();
    updateSidebar(course, route);
    updateChromeAndBars(course, route);

    if (route.view === 'overview') renderOverview(main, course);
    else if (route.view === 'chapter') renderChapter(main, course, route.param, route);
    else if (route.view === 'labs') renderLabs(main, route.param);
    else if (route.view === 'exam') renderExam(main, course);
    else if (route.view === 'flashcards') renderFlashcards(main, course, route);
    else if (route.view === 'glossary') renderGlossary(main, course);
    else if (route.view === 'formulas') renderFormulas(main);
    else renderOverview(main, course);

    markScrollableMath(main);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function markScrollableMath(root) {
    if (!root) return;
    requestAnimationFrame(() => {
      root.querySelectorAll('.md-math-display, .katex-display').forEach((el) => {
        if (el.parentElement && el.parentElement.classList.contains('md-math-display')) return;
        const overflows = el.scrollWidth > el.clientWidth + 4;
        el.classList.toggle('is-scrollable', overflows);
        const next = el.nextElementSibling;
        const hasHint = next && next.classList.contains('math-scroll-hint');
        if (overflows && !hasHint) {
          const hint = document.createElement('span');
          hint.className = 'math-scroll-hint';
          hint.textContent = 'Swipe ↔ to view full formula';
          el.insertAdjacentElement('afterend', hint);
        } else if (!overflows && hasHint) {
          next.remove();
        }
      });
    });
  }

  function boot() {
    applyTheme(appState.theme);

    // Restore any in-progress mock exam before first render
    const course = getCourse();
    if (course) {
      const restored = restoreActiveExam(course);
      if (restored && (!window.location.hash || window.location.hash === '#exam')) {
        // If user reloaded while on #exam (or root with active exam), keep them on #exam seamlessly
        if (window.location.hash === '#exam') {
          // renderCurrentRoute will resume or auto-finalize
        }
      }
    }

    // Initialize slide-over HP 10bII+ calculator
    const drawerMount = document.getElementById('calc-drawer-mount');
    if (drawerMount && SIMS) {
      SIMS.initDrawerCalculator(drawerMount);
    }

    // Bind 3-way desktop theme segmented switcher & mobile cycler
    document.querySelectorAll('[data-theme-set]').forEach((btn) => {
      btn.addEventListener('click', () => applyTheme(btn.dataset.themeSet));
    });
    document.querySelectorAll('[data-theme-cycle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextIdx = (THEME_ORDER.indexOf(appState.theme) + 1) % THEME_ORDER.length;
        applyTheme(THEME_ORDER[nextIdx]);
      });
    });

    document.getElementById('sidebar-toggle-btn')?.addEventListener('click', () => toggleSidebar());
    document.getElementById('sidebar-close-btn')?.addEventListener('click', () => closeAllDrawers());
    document.getElementById('sidebar-collapse-btn')?.addEventListener('click', () => {
      document.body.classList.add('sidebar-collapsed');
    });
    document.getElementById('sidebar-expand-btn')?.addEventListener('click', () => {
      document.body.classList.remove('sidebar-collapsed');
    });
    document.getElementById('calc-open-btn')?.addEventListener('click', () => toggleCalcDrawer());
    document.getElementById('desktop-calc-btn')?.addEventListener('click', () => toggleCalcDrawer());
    document.getElementById('calc-close-btn')?.addEventListener('click', () => closeAllDrawers());
    document.getElementById('drawer-backdrop')?.addEventListener('click', () => closeAllDrawers());

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllDrawers();
    });

    window.addEventListener('beforeunload', (e) => {
      if (examSession && !examSession.submitted) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    window.addEventListener('hashchange', renderCurrentRoute);
    renderCurrentRoute();
  }

  // Expose parser helper for automated Node verification
  root.BCAppUtils = { parseHp10bPresetFromBlock };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseHp10bPresetFromBlock };
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
