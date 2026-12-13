(() => {
  'use strict';

  const LEFT_CONSONANTS = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ'];
  const RIGHT_CONSONANTS = ['ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const ALL_CONSONANTS = [...LEFT_CONSONANTS, ...RIGHT_CONSONANTS];

  const CHO_LIST = [
    'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
    'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'
  ];

  const DOUBLE_TO_BASE = {
    'ㄲ': 'ㄱ',
    'ㄸ': 'ㄷ',
    'ㅃ': 'ㅂ',
    'ㅆ': 'ㅅ',
    'ㅉ': 'ㅈ'
  };

  const state = {
    wordsByConsonant: Object.create(null),
    allEntries: [],
    pages: [],
    totalPages: 0,
    consonantFirstPage: Object.create(null),
    consonantRange: Object.create(null),
    wordsPerPage: 16,
    currentSpread: 0,
    preferredConsonant: null,
    loadErrorFileProtocol: false,
    isFlipping: false,
    holdUsed: false,
    holdHintShown: false,
    shortTaps: 0,
    activeFlipCleanup: null,
    highlightTimer: null,
    toastTimer: null
  };

  // DOM 요소 참조
  const el = {
    leftTabs: document.getElementById('left-tabs'),
    rightTabs: document.getElementById('right-tabs'),
    bookSpread: document.getElementById('book-spread'),
    pageLeft: document.getElementById('page-left'),
    pageRight: document.getElementById('page-right'),
    guideLeft: document.getElementById('guide-left'),
    guideRight: document.getElementById('guide-right'),
    consonantLeft: document.getElementById('consonant-left'),
    consonantRight: document.getElementById('consonant-right'),
    entriesLeft: document.getElementById('entries-left'),
    entriesRight: document.getElementById('entries-right'),
    pageNumLeft: document.getElementById('page-num-left'),
    pageNumRight: document.getElementById('page-num-right'),
    edgePrev: document.getElementById('edge-prev'),
    edgeNext: document.getElementById('edge-next'),
    flipSheet: document.getElementById('flip-sheet'),
    flipFront: document.querySelector('#flip-sheet .flip-face--front'),
    flipBack: document.querySelector('#flip-sheet .flip-face--back'),
    btnPrev: document.getElementById('btn-prev'),
    btnNext: document.getElementById('btn-next'),
    scrubberConsonant: document.getElementById('scrubber-consonant'),
    scrubber: document.getElementById('page-scrubber'),
    scrubberTooltip: document.getElementById('scrubber-tooltip'),
    pageIndicator: document.getElementById('page-indicator'),
    btnTeacher: document.getElementById('btn-teacher'),
    btnOrder: document.getElementById('btn-order'),
    pinModal: document.getElementById('pin-modal'),
    pinDots: document.getElementById('pin-dots'),
    pinKeys: document.getElementById('pin-keys'),
    pinMessage: document.getElementById('pin-message'),
    btnClosePin: document.getElementById('btn-close-pin'),
    orderModal: document.getElementById('order-modal'),
    btnCloseOrder: document.getElementById('btn-close-order'),
    examplePopover: document.getElementById('example-popover'),
    toast: document.getElementById('toast'),
    teacherModal: document.getElementById('teacher-modal'),
    btnCloseTeacher: document.getElementById('btn-close-teacher'),
    teacherSearchInput: document.getElementById('teacher-search-input'),
    teacherSearchResults: document.getElementById('teacher-search-results'),
    wppButtons: Array.from(document.querySelectorAll('.seg-btn[data-wpp]')),
    consonantSummary: document.getElementById('consonant-summary')
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeHangul(text) {
    return String(text || '').normalize('NFC').trim();
  }

  function getHangulParts(ch) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const offset = code - 0xac00;
      const cho = Math.floor(offset / 588);
      const jung = Math.floor((offset % 588) / 28);
      const jong = offset % 28;
      return { isSyllable: true, cho, jung, jong };
    }
    const jamoIdx = CHO_LIST.indexOf(ch);
    if (jamoIdx !== -1) {
      return { isSyllable: false, isCho: true, cho: jamoIdx };
    }
    return null;
  }

  /**
   * 한국어 종이 국어사전 표준 가나다순 정렬 (쌍자음 ㄲ·ㄸ·ㅃ·ㅆ·ㅉ은 기본 자음 뒤)
   */
  function compareKoreanWords(a, b) {
    const cleanA = normalizeHangul(a).replace(/[\s\-·.,!?'"()]/g, '');
    const cleanB = normalizeHangul(b).replace(/[\s\-·.,!?'"()]/g, '');
    const len = Math.min(cleanA.length, cleanB.length);

    for (let i = 0; i < len; i++) {
      const chA = cleanA[i];
      const chB = cleanB[i];
      if (chA === chB) continue;

      const partA = getHangulParts(chA);
      const partB = getHangulParts(chB);

      if (partA && partB) {
        if (partA.cho !== partB.cho) return partA.cho - partB.cho;
        if (partA.isSyllable && partB.isSyllable) {
          if (partA.jung !== partB.jung) return partA.jung - partB.jung;
          if (partA.jong !== partB.jong) return partA.jong - partB.jong;
        }
        if (partA.isSyllable !== partB.isSyllable) {
          return partA.isSyllable ? 1 : -1;
        }
      }

      const cmp = chA.localeCompare(chB, 'ko');
      if (cmp !== 0) return cmp;
      return chA < chB ? -1 : 1;
    }

    if (cleanA.length !== cleanB.length) {
      return cleanA.length - cleanB.length;
    }
    return normalizeHangul(a).localeCompare(normalizeHangul(b), 'ko');
  }

  function getInitialConsonant(word) {
    const norm = normalizeHangul(word);
    for (let i = 0; i < norm.length; i++) {
      const parts = getHangulParts(norm[i]);
      if (parts) return CHO_LIST[parts.cho];
    }
    return '';
  }

  function getBaseConsonant(word) {
    const init = getInitialConsonant(word);
    return DOUBLE_TO_BASE[init] || init;
  }

  function getChoseongString(text) {
    const norm = normalizeHangul(text);
    let out = '';
    for (let i = 0; i < norm.length; i++) {
      const ch = norm[i];
      const parts = getHangulParts(ch);
      if (parts) {
        out += CHO_LIST[parts.cho];
      } else if (!/\s/.test(ch)) {
        out += ch;
      }
    }
    return out;
  }

  function getPosBadgeClass(pos) {
    if (!pos) return 'pos-badge--other';
    if (pos.includes('형용사')) return 'pos-badge--adj';
    if (pos.includes('동사')) return 'pos-badge--verb';
    if (pos.includes('명사')) return '';
    return 'pos-badge--other';
  }

  function getTotalSpreads() {
    return Math.max(1, Math.ceil(state.pages.length / 2));
  }

  function getSpreadPages(spreadIndex) {
    const leftIdx = spreadIndex * 2;
    const rightIdx = leftIdx + 1;
    return {
      left: state.pages[leftIdx] || null,
      right: state.pages[rightIdx] || null
    };
  }

  function getActiveConsonantForSpread(spreadIndex) {
    const { left, right } = getSpreadPages(spreadIndex);
    if (
      state.preferredConsonant &&
      ((left && left.consonant === state.preferredConsonant) ||
        (right && right.consonant === state.preferredConsonant))
    ) {
      return state.preferredConsonant;
    }
    if (left) return left.consonant;
    if (right) return right.consonant;
    return 'ㄱ';
  }

  function showToast(message) {
    clearTimeout(state.toastTimer);
    el.toast.textContent = message;
    el.toast.hidden = false;
    state.toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2400);
  }

  /**
   * 14개 자음 JSON 파일(./data/ㄱ.json ~ ./data/ㅎ.json) 병렬 불러오기
   */
  async function loadAllData() {
    const results = await Promise.allSettled(
      ALL_CONSONANTS.map(async (c) => {
        const res = await fetch(`./data/${encodeURIComponent(c)}.json`, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        return { consonant: c, list: Array.isArray(json) ? json : [] };
      })
    );

    let successCount = 0;

    results.forEach((result, idx) => {
      const c = ALL_CONSONANTS[idx];
      if (result.status === 'fulfilled') {
        successCount += 1;
        const cleaned = result.value.list
          .filter((item) => item && typeof item.word === 'string' && item.word.trim().length > 0)
          .map((item) => ({
            word: normalizeHangul(item.word),
            sup: Number(item.sup) > 0 ? Number(item.sup) : 0,
            pos: normalizeHangul(item.pos || '낱말'),
            meaning: normalizeHangul(item.meaning || ''),
            example: typeof item.example === 'string' ? normalizeHangul(item.example) : null,
            initial: getInitialConsonant(item.word),
            tabConsonant: c
          }))
          .sort((a, b) => compareKoreanWords(a.word, b.word));
        state.wordsByConsonant[c] = cleaned;
      } else {
        state.wordsByConsonant[c] = [];
      }
    });

    state.loadErrorFileProtocol =
      successCount === 0 && window.location.protocol === 'file:';

    buildPages();
  }

  /**
   * 자음별 낱말을 한 쪽당 기본 16개씩(설정에 따라 10/12/16개) 페이지로 분할
   * 자음이 바뀔 때마다 항상 새 펼침면(왼쪽 쪽)에서 시작하도록 홀수 쪽 끝에는 빈 오른쪽 쪽(null)을 둔다.
   */
  function buildPages() {
    state.pages = [];
    state.totalPages = 0;
    state.allEntries = [];
    state.consonantFirstPage = Object.create(null);
    state.consonantRange = Object.create(null);

    let globalPrevInitial = '';
    let nextPageNumber = 1;

    ALL_CONSONANTS.forEach((c) => {
      const list = state.wordsByConsonant[c] || [];
      if (list.length === 0) return;

      if (state.pages.length % 2 === 1) {
        state.pages.push(null);
      }

      const firstPage = state.pages.length;
      state.consonantFirstPage[c] = firstPage;

      for (let i = 0; i < list.length; i += state.wordsPerPage) {
        const chunk = list.slice(i, i + state.wordsPerPage);
        const pageNumber = nextPageNumber;
        nextPageNumber += 1;
        const pageIndex = state.pages.length;

        const annotated = chunk.map((entry) => {
          const showDoubleMarker =
            Boolean(DOUBLE_TO_BASE[entry.initial]) &&
            entry.initial !== globalPrevInitial;
          globalPrevInitial = entry.initial;
          const record = { ...entry, showDoubleMarker, pageNumber, pageIndex };
          state.allEntries.push(record);
          return record;
        });

        state.pages.push({
          pageNumber,
          consonant: c,
          entries: annotated
        });
      }

      const lastPage = state.pages.length - 1;
      state.consonantRange[c] = {
        firstPage,
        lastPage,
        firstSpread: Math.floor(firstPage / 2),
        lastSpread: Math.floor(lastPage / 2)
      };
    });

    state.totalPages = nextPageNumber - 1;

    const totalSpreads = getTotalSpreads();
    if (state.currentSpread >= totalSpreads) {
      state.currentSpread = totalSpreads - 1;
    }
  }

  function renderEntriesHtml(page, side, highlightWord) {
    if (!page || page.entries.length === 0) {
      if (state.loadErrorFileProtocol && side === 'left') {
        return `
          <div class="page-empty">
            <div class="page-empty-icon">안내</div>
            <p class="page-empty-text">
              브라우저 보안 정책으로 파일(<code>file://</code>)을 직접 열면 사전 데이터를 불러올 수 없습니다.<br/>
              간단한 로컬 웹 서버나 GitHub Pages에서 실행해 주세요.
            </p>
          </div>
        `;
      }
      return `
        <div class="page-empty">
          <div class="page-empty-icon">· · ·</div>
          <p class="page-empty-text">${side === 'right' ? '이 자음의 마지막 쪽입니다.' : '표시할 낱말이 없습니다.'}</p>
        </div>
      `;
    }

    const entriesMarkup = page.entries
      .map((entry) => {
        const isHighlighted = highlightWord && entry.word === highlightWord;
        const posClass = getPosBadgeClass(entry.pos);
        const dividerHtml = entry.showDoubleMarker
          ? `<div class="subconsonant-marker" aria-label="쌍자음 ${escapeHtml(entry.initial)} 시작">
               <span class="subconsonant-pill">${escapeHtml(entry.initial)}</span>
               <span class="subconsonant-line"></span>
             </div>`
          : '';

        return `
          ${dividerHtml}
          <article class="dict-entry${isHighlighted ? ' is-highlighted' : ''}" data-word="${escapeHtml(entry.word)}" data-sup="${entry.sup || 0}">
            <div class="entry-head">
              <strong class="entry-word">${escapeHtml(entry.word)}${entry.sup ? `<sup class="entry-sup">${entry.sup}</sup>` : ''}</strong>
              <span class="pos-badge ${posClass}">${escapeHtml(entry.pos)}</span>
            </div>
            <p class="entry-meaning">${escapeHtml(entry.meaning)}</p>
          </article>
        `;
      })
      .join('');

    return `<div class="entries-columns">${entriesMarkup}</div>`;
  }

  function renderPageSnapshotHtml(page, side) {
    const guideWord =
      page && page.entries.length > 0
        ? side === 'left'
          ? page.entries[0].word
          : page.entries[page.entries.length - 1].word
        : '';

    const stampHtml = page
      ? `<span class="consonant-stamp"><span class="consonant-stamp-badge">${escapeHtml(page.consonant)}</span>${side === 'right' ? '초등 국어사전' : ''}</span>`
      : '';

    const headerHtml =
      side === 'left'
        ? `<header class="page-header page-header--left">
             <strong class="guide-word">${escapeHtml(guideWord)}</strong>
             ${stampHtml}
           </header>`
        : `<header class="page-header page-header--right">
             ${stampHtml}
             <strong class="guide-word">${escapeHtml(guideWord)}</strong>
           </header>`;

    const pageNumText = page ? `${page.pageNumber}쪽` : '';

    return `
      ${headerHtml}
      <div class="page-entries">${renderEntriesHtml(page, side, null)}</div>
      <footer class="page-footer page-footer--${side}">
        <span class="page-num">${escapeHtml(pageNumText)}</span>
      </footer>
    `;
  }

  function applyPageToDom(page, side, highlightWord) {
    const isLeft = side === 'left';
    const guideEl = isLeft ? el.guideLeft : el.guideRight;
    const stampEl = isLeft ? el.consonantLeft : el.consonantRight;
    const entriesEl = isLeft ? el.entriesLeft : el.entriesRight;
    const numEl = isLeft ? el.pageNumLeft : el.pageNumRight;

    if (page && page.entries.length > 0) {
      guideEl.textContent = isLeft
        ? page.entries[0].word
        : page.entries[page.entries.length - 1].word;
      stampEl.innerHTML = `<span class="consonant-stamp-badge">${escapeHtml(page.consonant)}</span>${isLeft ? '' : '<span>초등 국어사전</span>'}`;
      numEl.textContent = `${page.pageNumber}쪽`;
    } else {
      guideEl.textContent = '';
      stampEl.innerHTML = '';
      numEl.textContent = page ? `${page.pageNumber}쪽` : '';
    }

    entriesEl.innerHTML = renderEntriesHtml(page, side, highlightWord);
    entriesEl.scrollTop = 0;
  }

  function renderTabs() {
    const createRail = (railEl, consonants) => {
      railEl.innerHTML = consonants
        .map((c) => {
          const hasWords = (state.wordsByConsonant[c] || []).length > 0;
          return `
            <button
              type="button"
              class="consonant-tab${hasWords ? '' : ' is-empty'}"
              data-consonant="${c}"
              aria-label="${c} 자음으로 이동${hasWords ? '' : ' (준비 중)'}"
            >${c}</button>
          `;
        })
        .join('');
    };

    createRail(el.leftTabs, LEFT_CONSONANTS);
    createRail(el.rightTabs, RIGHT_CONSONANTS);
  }

  function updateControlsUi() {
    const totalSpreads = getTotalSpreads();
    const totalPages = state.totalPages;
    const { left, right } = getSpreadPages(state.currentSpread);
    const activeConsonant = getActiveConsonantForSpread(state.currentSpread);

    document.querySelectorAll('.consonant-tab').forEach((btn) => {
      const isMatch = btn.dataset.consonant === activeConsonant;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-current', isMatch ? 'true' : 'false');
    });

    if (totalPages === 0) {
      el.pageIndicator.textContent = '0쪽 / 총 0쪽';
    } else if (left && right) {
      el.pageIndicator.textContent = `${left.pageNumber}–${right.pageNumber}쪽 / 총 ${totalPages}쪽`;
    } else if (left) {
      el.pageIndicator.textContent = `${left.pageNumber}쪽 / 총 ${totalPages}쪽`;
    }

    const atStart = state.currentSpread <= 0;
    const atEnd = state.currentSpread >= totalSpreads - 1;
    el.btnPrev.disabled = atStart;
    el.btnNext.disabled = atEnd;
    el.edgePrev.disabled = atStart;
    el.edgeNext.disabled = atEnd;

    el.scrubberConsonant.textContent = activeConsonant;
    const range = state.consonantRange[activeConsonant];
    if (range) {
      el.scrubber.min = String(range.firstSpread);
      el.scrubber.max = String(range.lastSpread);
      const clampedVal = Math.max(range.firstSpread, Math.min(range.lastSpread, state.currentSpread));
      el.scrubber.value = String(clampedVal);
      el.scrubber.disabled = range.firstSpread >= range.lastSpread;
    } else {
      el.scrubber.min = '0';
      el.scrubber.max = '0';
      el.scrubber.value = '0';
      el.scrubber.disabled = true;
    }
  }

  function applyHighlightWord(word) {
    clearTimeout(state.highlightTimer);
    if (!word) return;
    const target = el.bookSpread.querySelector(`.dict-entry[data-word="${CSS.escape(word)}"]`);
    if (target) {
      target.classList.add('is-highlighted');
      target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      state.highlightTimer = setTimeout(() => {
        target.classList.remove('is-highlighted');
      }, 4500);
    }
  }

  function cancelActiveFlip() {
    if (state.activeFlipCleanup) {
      state.activeFlipCleanup();
      state.activeFlipCleanup = null;
    }
  }

  function commitSpreadDom(spreadIndex, highlightWord) {
    const { left, right } = getSpreadPages(spreadIndex);
    applyPageToDom(left, 'left', highlightWord);
    applyPageToDom(right, 'right', highlightWord);
    updateControlsUi();
    if (highlightWord) applyHighlightWord(highlightWord);
  }

  function goToSpread(targetSpread, options = {}) {
    hideExamplePopover();
    const totalSpreads = getTotalSpreads();
    const clamped = Math.max(0, Math.min(totalSpreads - 1, targetSpread));
    const {
      animate = true,
      fastFlip = false,
      direction = clamped >= state.currentSpread ? 'next' : 'prev',
      highlightWord = null,
      preferredConsonant
    } = options;

    if (preferredConsonant !== undefined) {
      state.preferredConsonant = preferredConsonant;
    } else {
      const targetPages = getSpreadPages(clamped);
      const keepsPreferred =
        state.preferredConsonant &&
        ((targetPages.left && targetPages.left.consonant === state.preferredConsonant) ||
          (targetPages.right && targetPages.right.consonant === state.preferredConsonant));
      if (!keepsPreferred) {
        state.preferredConsonant = null;
        state.preferredConsonant = getActiveConsonantForSpread(clamped);
      }
    }

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (clamped === state.currentSpread) {
      commitSpreadDom(clamped, highlightWord);
      return;
    }

    // 이전 애니메이션 중단 후 즉시 새 상태로 정돈
    cancelActiveFlip();

    const prevSpread = state.currentSpread;
    state.currentSpread = clamped;

    if (!animate || prefersReducedMotion) {
      commitSpreadDom(clamped, highlightWord);
      return;
    }

    const oldPages = getSpreadPages(prevSpread);
    const newPages = getSpreadPages(clamped);
    const fastClass = fastFlip ? ' is-fast-flip' : '';

    state.isFlipping = true;

    if (direction === 'next') {
      el.flipFront.innerHTML = renderPageSnapshotHtml(oldPages.right, 'right');
      el.flipBack.innerHTML = renderPageSnapshotHtml(newPages.left, 'left');
      applyPageToDom(oldPages.left, 'left', null);
      applyPageToDom(newPages.right, 'right', highlightWord);
      el.flipSheet.className = `flip-sheet is-visible dir-next${fastClass}`;
    } else {
      el.flipFront.innerHTML = renderPageSnapshotHtml(oldPages.left, 'left');
      el.flipBack.innerHTML = renderPageSnapshotHtml(newPages.right, 'right');
      applyPageToDom(newPages.left, 'left', highlightWord);
      applyPageToDom(oldPages.right, 'right', null);
      el.flipSheet.className = `flip-sheet is-visible dir-prev${fastClass}`;
    }

    updateControlsUi();

    let finished = false;
    const finishFlip = () => {
      if (finished) return;
      finished = true;
      el.flipSheet.removeEventListener('transitionend', onTransitionEnd);
      clearTimeout(fallbackTimer);
      el.flipSheet.className = 'flip-sheet';
      el.flipFront.innerHTML = '';
      el.flipBack.innerHTML = '';
      state.isFlipping = false;
      state.activeFlipCleanup = null;
      commitSpreadDom(state.currentSpread, highlightWord);
    };

    const onTransitionEnd = (e) => {
      if (e.target === el.flipSheet && e.propertyName === 'transform') {
        finishFlip();
      }
    };

    const fallbackTimer = setTimeout(finishFlip, fastFlip ? 230 : 560);
    el.flipSheet.addEventListener('transitionend', onTransitionEnd);

    state.activeFlipCleanup = () => {
      if (finished) return;
      finished = true;
      el.flipSheet.removeEventListener('transitionend', onTransitionEnd);
      clearTimeout(fallbackTimer);
      el.flipSheet.className = 'flip-sheet';
      el.flipFront.innerHTML = '';
      el.flipBack.innerHTML = '';
      state.isFlipping = false;
    };

    // 다음 프레임에 회전 클래스 부여
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!finished) {
          el.flipSheet.classList.add('is-flipping');
        }
      });
    });
  }

  function jumpToConsonant(consonant) {
    const firstPageIdx = state.consonantFirstPage[consonant];
    if (firstPageIdx === undefined) {
      showToast(`"${consonant}" 자음 낱말은 아직 준비 중이에요.`);
      return;
    }
    const targetSpread = Math.floor(firstPageIdx / 2);
    goToSpread(targetSpread, {
      animate: true,
      preferredConsonant: consonant
    });
  }

  function updateScrubberTooltip(spreadIdx, activeConsonant) {
    const consonant = activeConsonant || getActiveConsonantForSpread(state.currentSpread);
    const { left, right } = getSpreadPages(spreadIdx);
    const matching = [left, right].filter((p) => p && p.consonant === consonant);
    const scopedPages = matching.length > 0 ? matching : [left, right].filter(Boolean);

    let pagesText = '';
    if (scopedPages.length === 2) {
      pagesText = `${scopedPages[0].pageNumber}~${scopedPages[1].pageNumber}쪽`;
    } else if (scopedPages.length === 1) {
      pagesText = `${scopedPages[0].pageNumber}쪽`;
    }

    const firstPage = scopedPages[0];
    const lastPage = scopedPages[scopedPages.length - 1];
    const firstWord = firstPage && firstPage.entries.length > 0 ? firstPage.entries[0].word : '';
    const lastWord =
      lastPage && lastPage.entries.length > 0
        ? lastPage.entries[lastPage.entries.length - 1].word
        : '';

    const rangeWords = firstWord && lastWord
      ? firstWord === lastWord
        ? firstWord
        : `${firstWord} ~ ${lastWord}`
      : '';

    const parts = [consonant];
    if (pagesText) parts.push(pagesText);
    if (rangeWords) parts.push(rangeWords);
    el.scrubberTooltip.textContent = parts.join(' · ');

    const min = Number(el.scrubber.min) || 0;
    const max = Number(el.scrubber.max) || 0;
    const span = max - min;
    const ratio = span > 0 ? (spreadIdx - min) / span : 0.5;
    const clampedPct = Math.max(8, Math.min(92, ratio * 100));
    el.scrubberTooltip.style.left = `${clampedPct}%`;
    el.scrubberTooltip.classList.add('is-visible');
  }

  function hideScrubberTooltip() {
    el.scrubberTooltip.classList.remove('is-visible');
  }

  function renderConsonantSummary() {
    el.consonantSummary.innerHTML = ALL_CONSONANTS.map((c) => {
      const count = (state.wordsByConsonant[c] || []).length;
      return `
        <div class="summary-chip${count > 0 ? ' has-words' : ''}">
          <strong>${c}</strong>
          <span>${count}개</span>
        </div>
      `;
    }).join('');
  }

  function renderTeacherSearchResults(query) {
    const q = normalizeHangul(query).toLowerCase();
    const qCompact = q.replace(/\s+/g, '');

    // 검색어와 가까운 순서로 보여 준다.
    // 1) 낱말이 똑같음  2) 낱말이 검색어로 시작  3) 낱말에 검색어가 들어 있음
    // 4) 초성이 같음(검색어가 자음만일 때)  5) 뜻풀이에 들어 있음
    const isJamoOnly = /^[ㄱ-ㅎ]+$/.test(qCompact);
    const scoreEntry = (entry) => {
      const w = entry.word.toLowerCase();
      if (w === qCompact) return 0;
      if (w.startsWith(qCompact)) return 1;
      if (w.includes(qCompact)) return 2;
      if (isJamoOnly) {
        const cho = getChoseongString(entry.word);
        if (cho.startsWith(qCompact)) return 3;
        if (cho.includes(qCompact)) return 3.5;
      }
      if (entry.meaning.toLowerCase().includes(q)) return 4;
      return -1;
    };

    const matches = qCompact.length === 0
      ? state.allEntries.slice(0, 12)
      : state.allEntries
          .map((entry, order) => ({ entry, order, score: scoreEntry(entry) }))
          .filter((x) => x.score >= 0)
          .sort((a, b) => a.score - b.score || a.order - b.order)
          .map((x) => x.entry);

    if (matches.length === 0) {
      el.teacherSearchResults.innerHTML = `<li class="search-empty">일치하는 낱말이 없습니다.</li>`;
      return;
    }

    el.teacherSearchResults.innerHTML = matches
      .slice(0, 24)
      .map((entry) => `
        <li>
          <button
            type="button"
            class="search-result-btn"
            data-page-index="${entry.pageIndex}"
            data-word="${escapeHtml(entry.word)}"
            data-consonant="${escapeHtml(entry.tabConsonant)}"
          >
            <span class="search-result-main">
              <strong class="search-result-word">${escapeHtml(entry.word)}</strong>
              <span class="search-result-meaning">${escapeHtml(entry.meaning)}</span>
            </span>
            <span class="search-result-page">${entry.pageNumber}쪽</span>
          </button>
        </li>
      `)
      .join('');
  }

  function openTeacherModal() {
    renderConsonantSummary();
    renderTeacherSearchResults(el.teacherSearchInput.value);
    el.teacherModal.hidden = false;
    requestAnimationFrame(() => {
      el.teacherSearchInput.focus();
    });
  }

  // 설정 비밀번호 (수업 중 학생이 실수로 들어가지 않도록 막는 용도)
  const SETTINGS_PIN = '2026';
  let isSettingsUnlocked = false;
  let pinBuffer = '';
  let pinResetTimer = null;

  function renderPinDots() {
    el.pinDots.innerHTML = Array.from({ length: SETTINGS_PIN.length }, (_, i) =>
      `<span class="pin-dot${i < pinBuffer.length ? ' is-filled' : ''}"></span>`
    ).join('');
  }

  function renderPinKeys() {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '지우기', '0', '닫기'];
    el.pinKeys.innerHTML = keys
      .map((k) => {
        const isAction = k === '지우기' || k === '닫기';
        return `<button type="button" class="pin-key${isAction ? ' pin-key--action' : ''}" data-key="${k}">${k}</button>`;
      })
      .join('');
  }

  function openPinModal() {
    if (isSettingsUnlocked) {
      openTeacherModal();
      return;
    }
    clearTimeout(pinResetTimer);
    pinBuffer = '';
    el.pinMessage.textContent = '숫자 4자리를 눌러 주세요.';
    el.pinMessage.classList.remove('is-error');
    renderPinKeys();
    renderPinDots();
    el.pinModal.hidden = false;
  }

  function closePinModal() {
    clearTimeout(pinResetTimer);
    pinBuffer = '';
    el.pinModal.hidden = true;
  }

  function pressPinKey(key) {
    if (pinResetTimer) return; // 틀린 후 초기화되는 동안은 입력 막기
    if (key === '닫기') {
      closePinModal();
      return;
    }
    if (key === '지우기') {
      pinBuffer = pinBuffer.slice(0, -1);
      renderPinDots();
      return;
    }
    if (!/^\d$/.test(key) || pinBuffer.length >= SETTINGS_PIN.length) return;

    pinBuffer += key;
    el.pinMessage.classList.remove('is-error');
    renderPinDots();

    if (pinBuffer.length === SETTINGS_PIN.length) {
      if (pinBuffer === SETTINGS_PIN) {
        isSettingsUnlocked = true;
        closePinModal();
        openTeacherModal();
      } else {
        el.pinMessage.textContent = '비밀번호가 달라요. 다시 눌러 주세요.';
        el.pinMessage.classList.add('is-error');
        el.pinDots.classList.add('is-wrong');
        pinResetTimer = setTimeout(() => {
          pinResetTimer = null;
          pinBuffer = '';
          el.pinDots.classList.remove('is-wrong');
          renderPinDots();
        }, 600);
      }
    }
  }

  function closeTeacherModal() {
    el.teacherModal.hidden = true;
  }

  // 순서표: 사전에서 쓰는 자음·모음·받침 순서
  const ORDER_CONSONANTS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const ORDER_VOWELS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
  const ORDER_FINALS = ['없음', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

  function renderOrderChips() {
    const build = (list) =>
      list
        .map(
          (ch, i) => `
            <div class="order-chip${ch === '없음' ? ' order-chip--none' : ''}">
              <span class="order-chip-no">${i + 1}</span>
              <span class="order-chip-ch">${escapeHtml(ch)}</span>
            </div>`
        )
        .join('');
    document.getElementById('order-consonants').innerHTML = build(ORDER_CONSONANTS);
    document.getElementById('order-vowels').innerHTML = build(ORDER_VOWELS);
    document.getElementById('order-finals').innerHTML = build(ORDER_FINALS);
  }

  function openOrderModal() {
    renderOrderChips();
    el.orderModal.hidden = false;
  }

  function closeOrderModal() {
    el.orderModal.hidden = true;
  }

  function setWordsPerPage(nextCount) {
    if (state.wordsPerPage === nextCount) return;

    const { left } = getSpreadPages(state.currentSpread);
    const anchorWord = left && left.entries[0] ? left.entries[0].word : null;

    state.wordsPerPage = nextCount;
    el.wppButtons.forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.wpp) === nextCount);
    });

    buildPages();

    let nextSpread = state.currentSpread;
    if (anchorWord) {
      const found = state.allEntries.find((e) => e.word === anchorWord);
      if (found) {
        nextSpread = Math.floor(found.pageIndex / 2);
      }
    }

    cancelActiveFlip();
    state.currentSpread = Math.max(0, Math.min(getTotalSpreads() - 1, nextSpread));
    commitSpreadDom(state.currentSpread, null);
    renderTeacherSearchResults(el.teacherSearchInput.value);
  }

  function attachHoldNavButton(buttonEl, direction) {
    const HOLD_INITIAL_DELAY = 420;
    const delta = direction === 'next' ? 1 : -1;

    let holdTimer = null;
    let resetPointerFlagTimer = null;
    let handledByPointer = false;
    let activePointerId = null;
    let holdConsonant = null;
    let holdRange = null;
    let pressRepeated = false;

    // 짧게 여러 번 누르기만 하고 꾹 누르기를 써 본 적이 없으면 한 번 알려 준다.
    const noteShortTap = () => {
      if (state.holdUsed || state.holdHintShown) return;
      state.shortTaps += 1;
      if (state.shortTaps >= 3) {
        state.holdHintShown = true;
        showToast('버튼을 꾹 누르고 있으면 빨리 넘어가요');
      }
    };

    const canBookMove = () =>
      direction === 'next'
        ? state.currentSpread < getTotalSpreads() - 1
        : state.currentSpread > 0;

    const canHoldMove = () => {
      if (!holdRange) return false;
      return direction === 'next'
        ? state.currentSpread < holdRange.lastSpread
        : state.currentSpread > holdRange.firstSpread;
    };

    const stepInHoldRange = (stepOpts) => {
      if (!canHoldMove()) return false;
      goToSpread(state.currentSpread + delta, {
        direction,
        preferredConsonant: holdConsonant,
        ...stepOpts
      });
      return true;
    };

    const stepBookOnce = () => {
      if (!canBookMove()) return false;
      goToSpread(state.currentSpread + delta, {
        direction,
        animate: true,
        fastFlip: false
      });
      return true;
    };

    const detachEndListeners = () => {
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('blur', stopHold);
      buttonEl.removeEventListener('pointerleave', onPointerLeave);
    };

    const stopAutoRepeat = () => {
      clearTimeout(holdTimer);
      holdTimer = null;
      buttonEl.classList.remove('is-holding');
    };

    const stopHold = () => {
      stopAutoRepeat();
      activePointerId = null;
      holdConsonant = null;
      holdRange = null;
      detachEndListeners();
      clearTimeout(resetPointerFlagTimer);
      resetPointerFlagTimer = setTimeout(() => {
        handledByPointer = false;
      }, 80);
    };

    const onPointerEnd = (e) => {
      if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
        return;
      }
      if (!pressRepeated) noteShortTap();
      stopHold();
    };

    const onPointerLeave = (e) => {
      if (e.pointerType === 'mouse') {
        stopHold();
      }
    };

    const scheduleNextTick = (repeatCount) => {
      state.holdUsed = true;
      pressRepeated = true;
      const interval = Math.max(85, Math.round(380 * Math.pow(0.8, repeatCount)));
      const stepOpts =
        interval >= 220
          ? { animate: true, fastFlip: true }
          : { animate: false };

      if (!stepInHoldRange(stepOpts) || !canHoldMove()) {
        stopAutoRepeat();
        return;
      }

      holdTimer = setTimeout(() => scheduleNextTick(repeatCount + 1), interval);
    };

    buttonEl.addEventListener('pointerdown', (e) => {
      if (buttonEl.disabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      clearTimeout(resetPointerFlagTimer);
      clearTimeout(holdTimer);
      handledByPointer = true;
      pressRepeated = false;
      activePointerId = e.pointerId;
      holdConsonant = getActiveConsonantForSpread(state.currentSpread);
      holdRange = state.consonantRange[holdConsonant] || null;

      window.addEventListener('pointerup', onPointerEnd);
      window.addEventListener('pointercancel', onPointerEnd);
      window.addEventListener('blur', stopHold);
      buttonEl.addEventListener('pointerleave', onPointerLeave);

      if (canHoldMove()) {
        stepInHoldRange({ animate: true, fastFlip: false });
        if (canHoldMove()) {
          buttonEl.classList.add('is-holding');
          holdTimer = setTimeout(() => scheduleNextTick(0), HOLD_INITIAL_DELAY);
        }
      } else {
        stepBookOnce();
      }
    });

    buttonEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    buttonEl.addEventListener('click', () => {
      if (handledByPointer) {
        clearTimeout(resetPointerFlagTimer);
        handledByPointer = false;
        return;
      }
      stepBookOnce();
    });
  }

  function bindEvents() {
    const handleTabClick = (e) => {
      const btn = e.target.closest('.consonant-tab');
      if (!btn) return;
      jumpToConsonant(btn.dataset.consonant);
    };

    el.leftTabs.addEventListener('click', handleTabClick);
    el.rightTabs.addEventListener('click', handleTabClick);

    attachHoldNavButton(el.btnPrev, 'prev');
    attachHoldNavButton(el.btnNext, 'next');
    attachHoldNavButton(el.edgePrev, 'prev');
    attachHoldNavButton(el.edgeNext, 'next');

    // 태블릿 스와이프 (가로 드래그 제스처)
    let gestureStartX = 0;
    let gestureStartY = 0;
    let gestureActive = false;
    let gestureSwiped = false;

    el.bookSpread.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('button, input, a')) return;
      gestureActive = true;
      gestureSwiped = false;
      gestureStartX = e.clientX;
      gestureStartY = e.clientY;
    });

    el.bookSpread.addEventListener('pointerup', (e) => {
      if (!gestureActive) return;
      gestureActive = false;
      const dx = e.clientX - gestureStartX;
      const dy = e.clientY - gestureStartY;
      if (Math.hypot(dx, dy) > 12) {
        gestureSwiped = true;
      }
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (dx < 0) {
          goToSpread(state.currentSpread + 1, { animate: true, direction: 'next' });
        } else {
          goToSpread(state.currentSpread - 1, { animate: true, direction: 'prev' });
        }
      }
    });

    el.bookSpread.addEventListener('pointercancel', () => {
      gestureActive = false;
    });

    document.addEventListener(
      'pointerdown',
      () => {
        if (!el.examplePopover.hidden) {
          hideExamplePopover();
          clearTimeout(dismissedExampleResetTimer);
          dismissedExampleOnPointerDown = true;
        }
      },
      true
    );

    window.addEventListener('pointerup', () => {
      if (dismissedExampleOnPointerDown) {
        clearTimeout(dismissedExampleResetTimer);
        dismissedExampleResetTimer = setTimeout(() => {
          dismissedExampleOnPointerDown = false;
        }, 100);
      }
    });

    window.addEventListener('pointercancel', () => {
      clearTimeout(dismissedExampleResetTimer);
      dismissedExampleOnPointerDown = false;
    });

    el.bookSpread.addEventListener('click', (e) => {
      if (dismissedExampleOnPointerDown) {
        clearTimeout(dismissedExampleResetTimer);
        dismissedExampleOnPointerDown = false;
        return;
      }
      if (gestureSwiped) {
        gestureSwiped = false;
        return;
      }
      const entryEl = e.target.closest('.dict-entry');
      if (entryEl) {
        showExampleForEntry(entryEl);
      }
    });

    // 하단 훑어 넘기기 (현재 자음 범위 내 스크러버)
    el.scrubber.addEventListener('input', () => {
      const activeConsonant = getActiveConsonantForSpread(state.currentSpread);
      const range = state.consonantRange[activeConsonant];
      let targetSpread = Number(el.scrubber.value);
      if (range) {
        targetSpread = Math.max(range.firstSpread, Math.min(range.lastSpread, targetSpread));
      }
      updateScrubberTooltip(targetSpread, activeConsonant);
      goToSpread(targetSpread, { animate: false, preferredConsonant: activeConsonant });
    });

    el.scrubber.addEventListener('change', hideScrubberTooltip);
    el.scrubber.addEventListener('pointerup', hideScrubberTooltip);
    el.scrubber.addEventListener('touchend', hideScrubberTooltip);
    el.scrubber.addEventListener('blur', hideScrubberTooltip);

    // 키보드 좌우 화살표 & ESC
    document.addEventListener('keydown', (e) => {
      if (!el.pinModal.hidden) {
        if (e.key === 'Escape') closePinModal();
        else if (e.key === 'Backspace') pressPinKey('지우기');
        else if (/^\d$/.test(e.key)) pressPinKey(e.key);
        return;
      }
      if (!el.orderModal.hidden) {
        if (e.key === 'Escape') closeOrderModal();
        return;
      }
      if (!el.teacherModal.hidden) {
        if (e.key === 'Escape') {
          closeTeacherModal();
        }
        return;
      }
      if (e.key === 'Escape' && !el.examplePopover.hidden) {
        hideExamplePopover();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToSpread(state.currentSpread - 1, { animate: true, direction: 'prev' });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToSpread(state.currentSpread + 1, { animate: true, direction: 'next' });
      }
    });

    // 교사용 설정 모달
    el.btnTeacher.addEventListener('click', openPinModal);
    el.btnClosePin.addEventListener('click', closePinModal);
    el.pinKeys.addEventListener('click', (e) => {
      const btn = e.target.closest('.pin-key');
      if (btn) pressPinKey(btn.dataset.key);
    });
    el.pinModal.addEventListener('click', (e) => {
      if (e.target === el.pinModal) closePinModal();
    });
    el.btnCloseTeacher.addEventListener('click', closeTeacherModal);

    el.btnOrder.addEventListener('click', openOrderModal);
    el.btnCloseOrder.addEventListener('click', closeOrderModal);
    el.orderModal.addEventListener('click', (e) => {
      if (e.target === el.orderModal) closeOrderModal();
    });

    el.teacherModal.addEventListener('click', (e) => {
      if (e.target === el.teacherModal) {
        closeTeacherModal();
      }
    });

    el.teacherSearchInput.addEventListener('input', (e) => {
      renderTeacherSearchResults(e.target.value);
    });

    el.teacherSearchResults.addEventListener('click', (e) => {
      const btn = e.target.closest('.search-result-btn');
      if (!btn) return;
      const pageIdx = Number(btn.dataset.pageIndex);
      const word = btn.dataset.word;
      const consonant = btn.dataset.consonant;
      closeTeacherModal();
      goToSpread(Math.floor(pageIdx / 2), {
        animate: true,
        highlightWord: word,
        preferredConsonant: consonant
      });
    });

    el.wppButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        setWordsPerPage(Number(btn.dataset.wpp));
      });
    });
  }

  /**
   * 기준 화면(1366×768)을 화면 크기에 맞춰 비율 그대로 확대·축소한다.
   * 세로 화면이면 안내 문구만 보여 준다.
   */
  const BASE_WIDTH = 1366;
  const BASE_HEIGHT = 768;

  const exampleCache = new Map();
  let exampleRequestId = 0;
  let activeExampleEntryEl = null;
  let dismissedExampleOnPointerDown = false;
  let dismissedExampleResetTimer = null;

  function hideExamplePopover() {
    exampleRequestId += 1;
    if (el.examplePopover) {
      el.examplePopover.hidden = true;
    }
    if (activeExampleEntryEl) {
      activeExampleEntryEl.classList.remove('is-example-active');
      activeExampleEntryEl = null;
    }
  }

  function positionExamplePopover(entryEl) {
    const stage = document.getElementById('stage');
    if (!stage || !el.examplePopover || el.examplePopover.hidden) return;
    const stageRect = stage.getBoundingClientRect();
    const scale = stageRect.width / BASE_WIDTH || 1;
    const rect = entryEl.getBoundingClientRect();

    const leftLocal = (rect.left - stageRect.left) / scale;
    const topLocal = (rect.top - stageRect.top) / scale;
    const bottomLocal = (rect.bottom - stageRect.top) / scale;
    const widthLocal = rect.width / scale;

    const popW = el.examplePopover.offsetWidth;
    const popH = el.examplePopover.offsetHeight;

    let top = bottomLocal + 6;
    if (top + popH > BASE_HEIGHT - 84) {
      top = Math.max(16, topLocal - popH - 6);
    }

    let left = leftLocal + (widthLocal - popW) / 2;
    left = Math.max(16, Math.min(BASE_WIDTH - popW - 16, left));

    el.examplePopover.style.left = `${left}px`;
    el.examplePopover.style.top = `${top}px`;
  }

  function renderExamplePopover(word, sup, text, isMuted) {
    const supHtml = sup ? `<sup class="entry-sup">${sup}</sup>` : '';
    el.examplePopover.innerHTML = `
      <div class="example-popover-head">
        <span class="example-popover-badge">예문</span>
        <strong class="example-popover-word">${escapeHtml(word)}${supHtml}</strong>
      </div>
      <p class="example-popover-text${isMuted ? ' is-muted' : ''}">${escapeHtml(text)}</p>
    `;
  }

  async function showExampleForEntry(entryEl) {
    const word = entryEl.dataset.word || '';
    const sup = Number(entryEl.dataset.sup) || 0;
    if (!word) return;

    hideExamplePopover();
    const reqId = exampleRequestId;
    activeExampleEntryEl = entryEl;
    entryEl.classList.add('is-example-active');

    const { left, right } = getSpreadPages(state.currentSpread);
    const currentEntries = [
      ...(left ? left.entries : []),
      ...(right ? right.entries : [])
    ];
    const matched = currentEntries.find(
      (item) => item.word === word && (item.sup || 0) === sup
    );

    const cacheKey = `${word}|${sup}`;
    let knownExample = null;
    if (matched && matched.example !== null) {
      knownExample = matched.example;
    } else if (exampleCache.has(cacheKey)) {
      knownExample = exampleCache.get(cacheKey);
    }

    if (knownExample !== null) {
      const text = knownExample || '등록된 예문이 없어요.';
      renderExamplePopover(word, sup, text, !knownExample);
      el.examplePopover.hidden = false;
      positionExamplePopover(entryEl);
      return;
    }

    renderExamplePopover(word, sup, '예문을 불러오는 중...', true);
    el.examplePopover.hidden = false;
    positionExamplePopover(entryEl);

    try {
      const res = await fetch(
        `./api/example?word=${encodeURIComponent(word)}&sup=${sup}`,
        { cache: 'no-store' }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const example = normalizeHangul(data && data.example ? data.example : '');
      exampleCache.set(cacheKey, example);
      if (reqId !== exampleRequestId || el.examplePopover.hidden) return;
      renderExamplePopover(word, sup, example || '등록된 예문이 없어요.', !example);
      positionExamplePopover(entryEl);
    } catch {
      if (reqId !== exampleRequestId || el.examplePopover.hidden) return;
      renderExamplePopover(word, sup, '예문을 불러올 수 없어요.', true);
      positionExamplePopover(entryEl);
    }
  }

  function fitStage() {
    hideExamplePopover();
    const stage = document.getElementById('stage');
    if (!stage) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    document.body.classList.toggle('is-portrait', vh > vw);
    const scale = Math.min(vw / BASE_WIDTH, vh / BASE_HEIGHT);
    const offsetX = (vw - BASE_WIDTH * scale) / 2;
    const offsetY = (vh - BASE_HEIGHT * scale) / 2;
    stage.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
  }

  async function init() {
    fitStage();
    window.addEventListener('resize', fitStage);
    window.addEventListener('orientationchange', fitStage);
    renderTabs();
    bindEvents();
    await loadAllData();
    renderTabs();
    commitSpreadDom(0, null);
  }

  init();
})();
