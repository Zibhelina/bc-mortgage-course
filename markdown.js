/**
 * BC Mortgage Services Mastery (2026 Edition) — Currency-Safe Markdown + KaTeX Renderer
 *
 * Safely renders prose, lists, inline code, links, blockquotes, nested bold/italic emphasis,
 * and LaTeX ($...$ / $$...$$) without ever confusing Canadian dollar figures ($500,000, $835,000)
 * for inline math or leaving stray asterisks next to punctuation/parentheses.
 */
(function (root) {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderLatex(expr, displayMode) {
    const clean = expr.trim();
    if (!clean) return '';
    if (root.katex && typeof root.katex.renderToString === 'function') {
      try {
        return root.katex.renderToString(clean, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: false,
          trust: false
        });
      } catch (_err) {
        return displayMode
          ? '<div class="math-fallback math-display">' + escapeHtml(clean) + '</div>'
          : '<span class="math-fallback">' + escapeHtml(clean) + '</span>';
      }
    }
    return displayMode
      ? '<div class="math-fallback math-display">$$' + escapeHtml(clean) + '$$</div>'
      : '<span class="math-fallback">$' + escapeHtml(clean) + '$</span>';
  }

  /**
   * Decide whether a candidate `$inner$` span (bounded by consecutive unescaped `$` on one line)
   * is genuine LaTeX math vs Canadian currency prose.
   */
  function isLikelyLatex(inner, charAfterClose) {
    if (!inner || !inner.trim()) return false;
    // Standard Pandoc/KaTeX boundary rules: no leading/trailing space, closing $ not followed by digit
    if (/^\s/.test(inner) || /\s$/.test(inner)) return false;
    if (charAfterClose && /[0-9]/.test(charAfterClose)) return false;
    // Never cross markdown bold markers or inline code ticks
    if (inner.includes('**') || inner.includes('`')) return false;

    // Strip \text{...}, \mathrm{...}, \mathbf{...} when inspecting for accidental prose spans
    const withoutTextCmd = inner.replace(/\\(?:text|mathrm|mathbf|textit|operatorname)\{[^}]*\}/g, ' ');
    const hasLatexSyntax = /[\\^_{}]/.test(inner);

    // Reject spans containing sentence boundaries or multi-word plain English prose
    if (/[.!?]\s+[A-Z]/.test(withoutTextCmd)) return false;
    if (/\b[A-Za-z]{3,}\s+[A-Za-z]{3,}\b/.test(withoutTextCmd)) return false;

    // If span starts with a digit, require explicit LaTeX syntax (e.g. $500{,}000$, $5\%$, $10^6$)
    // or a compact purely algebraic expression without English words.
    if (/^\d/.test(inner)) {
      if (!hasLatexSyntax) {
        // Plain currency/numbers like $500,000 or $500,000–$800,000 are NOT LaTeX
        if (/^[0-9,.]+(\s*[kKmMbB])?$/.test(inner)) return false;
        // Reject currency-like text containing commas + spaces or slashes like "480,000 private..."
        if (/[A-Za-z]{2,}/.test(inner)) return false;
        // Only allow pure compact numeric/operator math like $5 \times 12$ (which has \) or $1+r$
        if (!/[=<>+\-*/×÷^]/.test(inner)) return false;
      }
    }

    return true;
  }

  /**
   * Extract display ($$...$$), inline ($...$), and inline code (`...`) into placeholders
   * so Markdown emphasis never corrupts LaTeX subscripts, operators, or code literals.
   */
  function extractMathAndCode(src, tokens) {
    let out = '';
    let i = 0;
    const len = src.length;

    while (i < len) {
      // Inline code backticks (protect from math & emphasis parsing)
      if (src[i] === '`') {
        let j = i + 1;
        while (j < len && src[j] !== '`') j++;
        if (j < len) {
          const codeText = src.slice(i + 1, j);
          const idx = tokens.length;
          tokens.push('<code>' + escapeHtml(codeText) + '</code>');
          out += '\u0000T' + idx + '\u0000';
          i = j + 1;
          continue;
        }
      }

      // Escaped dollar \$ -> literal $
      if (src[i] === '\\' && src[i + 1] === '$') {
        out += '$';
        i += 2;
        continue;
      }

      // Display math $$...$$
      if (src[i] === '$' && src[i + 1] === '$') {
        const close = src.indexOf('$$', i + 2);
        if (close !== -1) {
          const expr = src.slice(i + 2, close);
          const idx = tokens.length;
          tokens.push('<div class="math-block md-math-display" tabindex="0">' + renderLatex(expr, true) + '</div>');
          out += '\u0000T' + idx + '\u0000';
          i = close + 2;
          continue;
        }
      }

      // Inline math $...$ — ONLY test against the very next unescaped single $ on the same line
      // so a currency literal like "$140,000" can never jump across prose to steal a later "$V = ...$"!
      if (src[i] === '$' && src[i + 1] !== '$') {
        let j = i + 1;
        let nextDollar = -1;
        while (j < len && src[j] !== '\n') {
          if (src[j] === '\\' && src[j + 1] === '$') {
            j += 2;
            continue;
          }
          if (src[j] === '`') {
            // Do not cross inline code when looking for a closing $
            break;
          }
          if (src[j] === '$') {
            if (src[j + 1] !== '$') {
              nextDollar = j;
            }
            break;
          }
          j++;
        }

        if (nextDollar !== -1) {
          const inner = src.slice(i + 1, nextDollar);
          const after = nextDollar + 1 < len ? src[nextDollar + 1] : '';
          if (isLikelyLatex(inner, after)) {
            const idx = tokens.length;
            tokens.push('<span class="math-inline">' + renderLatex(inner, false) + '</span>');
            out += '\u0000T' + idx + '\u0000';
            i = nextDollar + 1;
            continue;
          }
        }
      }

      out += src[i];
      i++;
    }

    return out;
  }

  function sanitizeUrl(url) {
    const trimmed = String(url || '').trim();
    if (/^(https?:\/\/|#|\/|\.\.?\/)/i.test(trimmed)) {
      return trimmed;
    }
    return '#';
  }

  function isWhitespaceChar(ch) {
    return !ch || /\s/.test(ch);
  }

  function isPunctChar(ch) {
    if (!ch) return false;
    return /[\p{P}\p{S}]/u.test(ch);
  }

  /**
   * CommonMark-compliant delimiter-stack parser for `*`, `**`, `***` emphasis.
   * Cleanly supports nested bold + italic such as:
   *   - `***Mortgage Services Act* (MSA, S.B.C. 2022, c. 27)**`
   *   - `**Right to be heard (*audi alteram partem*):**`
   *   - `**s. 459.1 of the federal *Bank Act* and s. 77 of the *Competition Act***`
   *   - `*every single remaining payment*—all`
   *   - `*Proceeds of Crime (Money Laundering) and Terrorist Financing Act* (**PCMLTFA**)`
   */
  function parseAsteriskEmphasis(src) {
    if (!src || !src.includes('*')) return src;

    // Split text into literal segments and `*` delimiter runs
    const nodes = [];
    const delims = [];
    let i = 0;
    const len = src.length;

    while (i < len) {
      if (src[i] === '*') {
        const start = i;
        while (i < len && src[i] === '*') i++;
        const count = i - start;
        const prev = start > 0 ? src[start - 1] : '';
        const next = i < len ? src[i] : '';

        const prevWS = isWhitespaceChar(prev);
        const nextWS = isWhitespaceChar(next);
        const prevPunct = isPunctChar(prev);
        const nextPunct = isPunctChar(next);

        const leftFlanking = !nextWS && (!nextPunct || prevWS || prevPunct);
        const rightFlanking = !prevWS && (!prevPunct || nextWS || nextPunct);

        const nodeIdx = nodes.length;
        nodes.push({ type: 'delim', text: '*'.repeat(count), count, openTags: [], closeTags: [] });
        delims.push({
          nodeIdx,
          count,
          origCount: count,
          canOpen: leftFlanking,
          canClose: rightFlanking
        });
      } else {
        const start = i;
        while (i < len && src[i] !== '*') i++;
        nodes.push({ type: 'text', text: src.slice(start, i) });
      }
    }

    // Match closing delimiters to nearest valid opening delimiters (CommonMark rule)
    let closerPos = 0;
    while (closerPos < delims.length) {
      const closer = delims[closerPos];
      if (!closer.canClose || closer.count === 0) {
        closerPos++;
        continue;
      }

      let openerPos = closerPos - 1;
      let matched = false;
      while (openerPos >= 0) {
        const opener = delims[openerPos];
        if (opener.canOpen && opener.count > 0) {
          // CommonMark rule 9/10: prevent intra-word sum-of-3 mismatches only when ambiguous
          const oddMatch = (opener.canClose || closer.canOpen) &&
            (closer.origCount % 3 !== 0) &&
            ((opener.origCount + closer.origCount) % 3 === 0);
          if (!oddMatch) {
            const useStrong = opener.count >= 2 && closer.count >= 2;
            const consumed = useStrong ? 2 : 1;
            const openTag = useStrong ? '<strong>' : '<em>';
            const closeTag = useStrong ? '</strong>' : '</em>';

            opener.count -= consumed;
            closer.count -= consumed;

            // Innermost wraps closest to content:
            // opener emits inner tags rightmost (unshift outer tags to front)
            // closer emits inner tags leftmost (push outer tags to back)
            nodes[opener.nodeIdx].openTags.unshift(openTag);
            nodes[closer.nodeIdx].closeTags.push(closeTag);

            // Invalidate any unmatched delimiters strictly between opener and closer
            for (let k = openerPos + 1; k < closerPos; k++) {
              delims[k].canOpen = false;
              delims[k].canClose = false;
            }

            matched = true;
            break;
          }
        }
        openerPos--;
      }

      if (!matched || closer.count === 0) {
        closerPos++;
      }
    }

    // Reassemble: remaining unconsumed asterisks + closeTags + openTags
    let out = '';
    for (let idx = 0; idx < nodes.length; idx++) {
      const n = nodes[idx];
      if (n.type === 'text') {
        out += n.text;
      } else {
        const d = delims.find((x) => x.nodeIdx === idx);
        const rem = d ? d.count : 0;
        out += n.closeTags.join('') + (rem > 0 ? '*'.repeat(rem) : '') + n.openTags.join('');
      }
    }
    return out;
  }

  function formatInline(text) {
    if (text === null || text === undefined) return '';
    const tokens = [];
    let s = extractMathAndCode(String(text), tokens);

    // Extract markdown links [label](url) BEFORE HTML-escaping & emphasis,
    // formatting the link label recursively so emphasis works inside link labels too.
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_m, label, url) {
      const safe = sanitizeUrl(url);
      const ext = /^https?:\/\//i.test(safe) ? ' target="_blank" rel="noopener noreferrer"' : '';
      const formattedLabel = parseAsteriskEmphasis(escapeHtml(label));
      const idx = tokens.length;
      tokens.push('<a href="' + escapeHtml(safe) + '"' + ext + '>' + formattedLabel + '</a>');
      return '\u0000T' + idx + '\u0000';
    });

    // Escape HTML entities on raw prose before emphasis so literal quotes/angles are safe
    // Temporarily keep raw ASCII quotes/apostrophes until after emphasis boundary detection,
    // then escape them cleanly.
    s = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Parse bold & italic asterisks (supports nested ***...*...** and punctuation adjacency)
    s = parseAsteriskEmphasis(s);

    // Underscore italics _..._ (strict word-boundary to avoid snake_case identifiers)
    s = s.replace(/(^|[\s(\[—–"'“‘])_([^_\n]+?)_(?=[\s.,;:!?)\]—–"'”’]|$)/g, '$1<em>$2</em>');

    // Restore math, links, and inline code tokens
    s = s.replace(/\u0000T(\d+)\u0000/g, function (_m, idx) {
      return tokens[Number(idx)] || '';
    });

    return s;
  }

  function renderBlock(markdown) {
    if (!markdown) return '';
    const raw = String(markdown).replace(/\r\n/g, '\n');

    const blocks = [];
    const lines = raw.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Fenced code block
      if (/^```/.test(line.trim())) {
        const lang = line.trim().slice(3).trim();
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        blocks.push(
          '<pre class="code-block"' +
          (lang ? ' data-lang="' + escapeHtml(lang) + '"' : '') +
          '><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>'
        );
        continue;
      }

      // Standalone display math block $$ ... $$
      if (line.trim().startsWith('$$')) {
        const trimmed = line.trim();
        if (trimmed.length > 4 && trimmed.endsWith('$$')) {
          const expr = trimmed.slice(2, -2);
          blocks.push('<div class="math-block md-math-display" tabindex="0">' + renderLatex(expr, true) + '</div>');
          i++;
          continue;
        }
        const mathLines = [trimmed.slice(2)];
        i++;
        while (i < lines.length && !lines[i].trim().endsWith('$$')) {
          mathLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          mathLines.push(lines[i].trim().slice(0, -2));
          i++;
        }
        blocks.push('<div class="math-block md-math-display" tabindex="0">' + renderLatex(mathLines.join('\n'), true) + '</div>');
        continue;
      }

      // Headings
      const hMatch = line.match(/^(#{2,4})\s+(.+)$/);
      if (hMatch) {
        const level = Math.min(4, hMatch[1].length + 1); // shift down inside section
        blocks.push('<h' + level + ' class="md-h">' + formatInline(hMatch[2]) + '</h' + level + '>');
        i++;
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(line.trim())) {
        blocks.push('<hr class="md-hr">');
        i++;
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(line.trim())) {
        const quoteLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        blocks.push('<blockquote class="md-quote">' + renderBlock(quoteLines.join('\n')) + '</blockquote>');
        continue;
      }

      // Unordered list
      if (/^[-*]\s+/.test(line.trim())) {
        const items = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push('<li>' + formatInline(lines[i].trim().replace(/^[-*]\s+/, '')) + '</li>');
          i++;
        }
        blocks.push('<ul class="md-list">' + items.join('') + '</ul>');
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(line.trim())) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push('<li>' + formatInline(lines[i].trim().replace(/^\d+\.\s+/, '')) + '</li>');
          i++;
        }
        blocks.push('<ol class="md-list md-olist">' + items.join('') + '</ol>');
        continue;
      }

      // Paragraph (accumulate consecutive plain lines)
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{2,4}\s|```|\$\$|>\s?|[-*]\s+|\d+\.\s+|---+$)/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      if (paraLines.length) {
        blocks.push('<p>' + formatInline(paraLines.join(' ')) + '</p>');
      }
    }

    return blocks.join('\n');
  }

  const BCMarkdown = {
    escapeHtml,
    renderLatex,
    renderInline: formatInline,
    renderBlock
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BCMarkdown;
  }
  root.BCMarkdown = BCMarkdown;
})(typeof globalThis !== 'undefined' ? globalThis : window);
