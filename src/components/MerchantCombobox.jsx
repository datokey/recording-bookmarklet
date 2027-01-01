import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  MAX_MERCHANT_SUGGESTIONS,
  canonicalMerchantFor,
  cleanMerchantText,
  searchMerchants,
} from '../lib/merchantSearch.js';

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

export default function MerchantCombobox({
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
  const [activeIndex, setActiveIndex] = useState(-1);
  const [lastSelected, setLastSelected] = useState(() => canonicalMerchantFor(value) || null);

  useEffect(() => {
    const canonical = canonicalMerchantFor(value);
    if (canonical) setLastSelected(canonical);
    else if (!value) setLastSelected(null);
  }, [value]);

  const queryTokens = useMemo(
    () => cleanMerchantText(value).toLowerCase().split(' ').filter(Boolean),
    [value]
  );

  const filtered = useMemo(() => searchMerchants(value, MAX_MERCHANT_SUGGESTIONS), [value]);
  const selectedNow = canonicalMerchantFor(value);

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
    if (!open) return;
    setActiveIndex(filtered.length ? 0 : -1);
  }, [filtered, open]);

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

  function closeMenu() {
    setOpen(false);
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
    const cleaned = cleanMerchantText(value);
    const canonical = canonicalMerchantFor(cleaned);
    const nextVal = canonical || cleaned;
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
        setOpen(true);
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
        else commit();
        return;
      }
      const canonical = canonicalMerchantFor(value);
      if (canonical) {
        event.preventDefault();
        selectOption(canonical);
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
          id="merchant"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="merchant-listbox"
          aria-autocomplete="list"
          aria-activedescendant={open && activeIndex >= 0 ? `merchant-option-${activeIndex}` : undefined}
          aria-required="true"
          aria-invalid={invalid ? 'true' : 'false'}
          aria-describedby={error ? 'merchant-hint merchant-error' : 'merchant-hint'}
          placeholder="Cari atau pilih Nama Merchant…"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          onClick={() => {
            if (open) return;
            setOpen(true);
            const typed = cleanMerchantText(value);
            const canonical = canonicalMerchantFor(typed);
            if (canonical && typed === canonical) {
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
            aria-label="Bersihkan Nama Merchant"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setLastSelected(null);
              onChange('');
              setOpen(true);
              inputRef?.current?.focus();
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
          <span className="combobox-hint">↑↓ pilih · Enter konfirmasi</span>
        </div>
        {filtered.length > 0 ? (
          <ul ref={listRef} className="combobox-list" id="merchant-listbox" role="listbox" aria-label="Nama Merchant">
            {filtered.map((opt, idx) => (
              <li
                key={opt}
                id={`merchant-option-${idx}`}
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
            Tidak ada merchant yang cocok dengan “{cleanMerchantText(value)}”. Teks bebas tetap bisa dipakai.
          </p>
        )}
      </div>
    </div>
  );
}
