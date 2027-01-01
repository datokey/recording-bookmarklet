import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { DETAIL_CASES } from '../data/options';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightedText({ text, tokens }) {
  if (!tokens.length) return text;
  const ordered = [...tokens].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${ordered.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? <mark key={idx}>{part}</mark> : part
  );
}

const detailLookup = new Map(DETAIL_CASES.map((opt) => [opt.toLowerCase(), opt]));

export function canonicalDetailFor(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return '';
  return detailLookup.get(trimmed.toLowerCase()) || '';
}

export default function DetailCombobox({
  inputRef,
  value,
  onChange,
  onBlurCommit,
  onSelect,
  error,
  invalid,
}) {
  const wrapperRef = useRef(null);
  const listRef = useRef(null);
  const skipBlurCommitRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [lastSelected, setLastSelected] = useState(() => canonicalDetailFor(value) || null);

  useEffect(() => {
    const canonical = canonicalDetailFor(value);
    if (canonical) setLastSelected(canonical);
    else if (!value) setLastSelected(null);
  }, [value]);

  const queryTokens = useMemo(() => {
    if (showAll) return [];
    return value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  }, [showAll, value]);

  const filtered = useMemo(() => {
    if (!queryTokens.length) return DETAIL_CASES;
    return DETAIL_CASES.filter((opt) => {
      const lower = opt.toLowerCase();
      return queryTokens.every((t) => lower.includes(t));
    });
  }, [queryTokens]);

  const selectedNow = canonicalDetailFor(value);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        commit();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  });

  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const node = listRef.current.children[activeIndex];
    if (!node) return;
    const listRect = listRef.current.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    if (nodeRect.top < listRect.top) {
      listRef.current.scrollTop -= listRect.top - nodeRect.top + 6;
    } else if (nodeRect.bottom > listRect.bottom) {
      listRef.current.scrollTop += nodeRect.bottom - listRect.bottom + 6;
    }
  }, [activeIndex, open]);

  function openMenu(forceAll) {
    setOpen(true);
    setShowAll(!!forceAll);
    let desired = 0;
    if (forceAll && selectedNow) {
      const idx = DETAIL_CASES.indexOf(selectedNow);
      if (idx !== -1) desired = idx;
    }
    setActiveIndex(desired);
  }

  function closeMenu() {
    setOpen(false);
    setShowAll(false);
    setActiveIndex(-1);
  }

  function selectOption(option) {
    setLastSelected(option);
    onChange(option);
    closeMenu();
    onBlurCommit?.(option);
    if (!onSelect) return;
    // Fokus berpindah tepat setelah opsi dipilih. Blur yang menyertai
    // perpindahan itu tidak boleh meng-commit nilai lama dari closure.
    skipBlurCommitRef.current = true;
    onSelect(option);
    window.setTimeout(() => {
      skipBlurCommitRef.current = false;
    }, 0);
  }

  function commit() {
    closeMenu();
    const trimmed = value.trim();
    const canonical = canonicalDetailFor(trimmed);
    const nextVal = canonical || trimmed;
    setLastSelected(canonical || null);
    if (nextVal !== value) onChange(nextVal);
    onBlurCommit?.(nextVal);
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing) return;
    const { key } = event;

    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        const typed = value.trim();
        const canonical = canonicalDetailFor(typed);
        openMenu(!typed || (!!canonical && typed === canonical));
        return;
      }
      if (!filtered.length) return;
      const delta = key === 'ArrowDown' ? 1 : -1;
      const start = activeIndex < 0 ? (delta > 0 ? -1 : 0) : activeIndex;
      setActiveIndex((start + delta + filtered.length) % filtered.length);
      return;
    }

    if (key === 'Enter') {
      if (open) {
        event.preventDefault();
        const opt = filtered[activeIndex];
        if (opt) selectOption(opt);
        return;
      }
      const exact = canonicalDetailFor(value);
      if (exact) {
        event.preventDefault();
        selectOption(exact);
      }
      return;
    }

    if (key === 'Escape') {
      if (!open) return;
      event.preventDefault();
      event.stopPropagation();
      const restored = lastSelected || '';
      onChange(restored);
      closeMenu();
      onBlurCommit?.(restored);
      return;
    }

    if (key === 'Home' || key === 'End') {
      if (!open || !filtered.length) return;
      event.preventDefault();
      setActiveIndex(key === 'Home' ? 0 : filtered.length - 1);
    }
  }

  return (
    <div
      ref={wrapperRef}
      className={`combobox${open ? ' is-open' : ''}${invalid ? ' is-invalid' : ''}`}
      onBlur={(e) => {
        if (e.relatedTarget && wrapperRef.current?.contains(e.relatedTarget)) return;
        if (skipBlurCommitRef.current) return;
        if (open) commit();
        else onBlurCommit?.(value);
      }}
    >
      <div className="combobox-control">
        <Search className="combobox-search" size={15} strokeWidth={2} aria-hidden="true" />
        <input
          ref={inputRef}
          className="input combobox-input"
          id="detailCases"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="detail-listbox"
          aria-autocomplete="list"
          aria-activedescendant={open && activeIndex >= 0 ? `detail-option-${activeIndex}` : undefined}
          aria-required="true"
          aria-invalid={invalid ? 'true' : 'false'}
          aria-describedby={error ? 'detail-help detailCases-error' : 'detail-help'}
          placeholder="Cari atau pilih Detail Cases…"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
            const canonical = canonicalDetailFor(next);
            if (canonical) setLastSelected(canonical);
            openMenu(false);
          }}
          onKeyDown={handleKeyDown}
          onClick={() => {
            if (open) return;
            const typed = value.trim();
            const canonical = canonicalDetailFor(typed);
            const isPristine = !!canonical && typed === canonical;
            openMenu(!typed || isPristine);
            if (isPristine) {
              try { inputRef?.current?.select(); } catch { /* ignore */ }
            }
          }}
          onFocus={() => {
            if (lastSelected && value === lastSelected) {
              try { inputRef?.current?.select(); } catch { /* ignore */ }
            }
          }}
        />
        {value.trim() && (
          <button
            className="combobox-clear"
            type="button"
            aria-label="Bersihkan Detail Cases"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setLastSelected(null);
              onChange('');
              inputRef?.current?.focus();
              openMenu(true);
            }}
          >
            <X size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
      </div>

      <div
        className="combobox-popup"
        hidden={!open}
        onMouseDown={(e) => e.preventDefault()}
      >
        <div className="combobox-meta">
          <span>
            {queryTokens.length
              ? `${filtered.length} dari ${DETAIL_CASES.length} pilihan`
              : `${DETAIL_CASES.length} pilihan`}
          </span>
          <span className="combobox-hint">↑↓ pilih · Enter konfirmasi</span>
        </div>
        {filtered.length > 0 ? (
          <ul ref={listRef} className="combobox-list" id="detail-listbox" role="listbox" aria-label="Detail Cases">
            {filtered.map((opt, idx) => (
              <li
                key={opt}
                id={`detail-option-${idx}`}
                className={`combobox-option${idx === activeIndex ? ' is-active' : ''}`}
                role="option"
                aria-selected={selectedNow === opt}
                onClick={() => selectOption(opt)}
              >
                <HighlightedText text={opt} tokens={queryTokens} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="combobox-empty">
            Tidak ada Detail Cases yang cocok dengan “{value.trim()}”. Coba kata kunci lain.
          </p>
        )}
      </div>
    </div>
  );
}
