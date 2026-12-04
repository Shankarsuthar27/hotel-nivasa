import React, { useState, useRef, useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { ChevronLeft, ChevronRight, ChevronDown, Calendar, Check } from 'lucide-react';
import './custom-picker.css';

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const WEEKDAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/**
 * Parses YYYY-MM-DD, DD/MM/YYYY, or Date object into { year, month (0-11), day }
 */
export function parseDateValue(val) {
  if (!val) return null;

  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    return {
      year: val.getFullYear(),
      month: val.getMonth(),
      day: val.getDate()
    };
  }

  if (typeof val === 'string') {
    const clean = val.trim();
    if (!clean) return null;

    // YYYY-MM-DD or YYYY/MM/DD
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(clean)) {
      const parts = clean.split(/[-/T ]/).map(Number);
      return {
        year: parts[0],
        month: Math.max(0, Math.min(11, parts[1] - 1)),
        day: parts[2] || 1
      };
    }

    // DD/MM/YYYY or DD-MM-YYYY
    if (/^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(clean)) {
      const parts = clean.split(/[-/ ]/).map(Number);
      return {
        day: parts[0] || 1,
        month: Math.max(0, Math.min(11, parts[1] - 1)),
        year: parts[2] || new Date().getFullYear()
      };
    }

    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return {
        year: d.getFullYear(),
        month: d.getMonth(),
        day: d.getDate()
      };
    }
  }

  return null;
}

/**
 * Format helpers
 */
export function toIsoDate(year, month, day) {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function toDmyDate(year, month, day) {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${dd}-${mm}-${year}`;
}

/**
 * Compare two { year, month, day }
 * < 0 if d1 < d2, 0 if equal, > 0 if d1 > d2
 */
export function compareDates(d1, d2) {
  if (!d1 || !d2) return 0;
  if (d1.year !== d2.year) return d1.year - d2.year;
  if (d1.month !== d2.month) return d1.month - d2.month;
  return d1.day - d2.day;
}

/**
 * CustomCalendar Popover Component
 * Exactly matches the visual design in the reference screenshot
 */
export function CustomCalendar({
  value,
  onChange,
  minDate,
  maxDate,
  highlightDate,
  rangeFrom,
  rangeTo,
  minYear = 1940,
  maxYear = 2035,
  closeOnSelect = true,
  footer = null,
  outputFormat = 'iso', // 'iso' ('YYYY-MM-DD') or 'dmy' ('DD/MM/YYYY')
  onClose,
  ignoreRef = null,
  className = '',
  style = {},
  placement = 'bottom'
}) {
  const popoverRef = useRef(null);
  const monthMenuRef = useRef(null);
  const yearMenuRef = useRef(null);

  // Parse current values
  const parsedValue = useMemo(() => parseDateValue(value), [value]);
  const parsedMin = useMemo(() => parseDateValue(minDate), [minDate]);
  const parsedMax = useMemo(() => parseDateValue(maxDate), [maxDate]);
  const parsedHighlight = useMemo(() => parseDateValue(highlightDate), [highlightDate]);
  const parsedFrom = useMemo(() => parseDateValue(rangeFrom), [rangeFrom]);
  const parsedTo = useMemo(() => parseDateValue(rangeTo), [rangeTo]);

  // Today
  const today = useMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  }, []);

  // Calendar View month & year
  const [viewYear, setViewYear] = useState(() => {
    if (parsedValue) return parsedValue.year;
    if (parsedFrom) return parsedFrom.year;
    if (parsedMin) return parsedMin.year;
    return today.year;
  });

  const [viewMonth, setViewMonth] = useState(() => {
    if (parsedValue) return parsedValue.month;
    if (parsedFrom) return parsedFrom.month;
    if (parsedMin) return parsedMin.month;
    return today.month;
  });

  // Floating Month / Year dropdown menus (matching reference screenshots)
  const [showMonthMenu, setShowMonthMenu] = useState(false);
  const [showYearMenu, setShowYearMenu] = useState(false);
  const [autoPlacement, setAutoPlacement] = useState(placement);

  // Scroll active month/year into view when dropdown opens
  useEffect(() => {
    if (showMonthMenu && monthMenuRef.current) {
      const activeEl = monthMenuRef.current.querySelector('.custom-cal-dropdown-item.active');
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [showMonthMenu]);

  useEffect(() => {
    if (showYearMenu && yearMenuRef.current) {
      const activeEl = yearMenuRef.current.querySelector('.custom-cal-dropdown-item.active');
      if (activeEl) {
        yearMenuRef.current.scrollTop = Math.max(
          0,
          activeEl.offsetTop - yearMenuRef.current.clientHeight + activeEl.offsetHeight + 8
        );
      }
    }
  }, [showYearMenu]);

  // Auto detect viewport boundary overflow to keep calendar fully on screen (for inline/non-portal popovers)
  useEffect(() => {
    if (placement === 'portal' || className?.includes('portal-popover')) return;
    if (!popoverRef.current) return;
    const rect = popoverRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const popoverHeight = rect.height || 340;
    const triggerTopApprox = rect.top - 52;
    const spaceBelow = viewportHeight - rect.top;

    const isRight = placement.includes('right') || rect.right > viewportWidth - 12;
    const isTop =
      placement.includes('top') ||
      (rect.bottom > viewportHeight - 12 &&
        triggerTopApprox >= popoverHeight + 16 &&
        triggerTopApprox > spaceBelow);

    const calculated = `${isTop ? 'top' : 'bottom'}-${isRight ? 'right' : 'left'}`;
    setAutoPlacement(calculated);
  }, [placement, className]);

  // Sync view when external value changes
  useEffect(() => {
    const src = parsedValue || parsedFrom;
    if (src) {
      setViewYear(src.year);
      setViewMonth(src.month);
    }
  }, [parsedValue?.year, parsedValue?.month, parsedFrom?.year, parsedFrom?.month]);

  // Outside click listener
  useEffect(() => {
    function handleDocClick(e) {
      if (ignoreRef?.current && ignoreRef.current.contains(e.target)) {
        return;
      }
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setShowMonthMenu(false);
        setShowYearMenu(false);
        if (onClose) onClose();
      }
    }
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [onClose, ignoreRef]);

  // Navigation handlers
  const handlePrevMonth = (e) => {
    e.stopPropagation();
    setShowMonthMenu(false);
    setShowYearMenu(false);
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e) => {
    e.stopPropagation();
    setShowMonthMenu(false);
    setShowYearMenu(false);
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Select day handler
  const handleDaySelect = (day, month = viewMonth, year = viewYear, e) => {
    if (e) e.stopPropagation();
    setShowMonthMenu(false);
    setShowYearMenu(false);

    // Check min/max disabled
    const targetDate = { year, month, day };
    if (parsedMin && compareDates(targetDate, parsedMin) < 0) return;
    if (parsedMax && compareDates(targetDate, parsedMax) > 0) return;

    const isoStr = toIsoDate(year, month, day);
    const dmyStr = toDmyDate(year, month, day);
    const result = outputFormat === 'dmy' ? dmyStr : isoStr;

    if (onChange) {
      onChange(result, { year, month, day, iso: isoStr, dmy: dmyStr });
    }
    if (closeOnSelect && onClose) {
      onClose();
    }
  };

  // Calendar Day Grid calculations
  const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0 = Sun
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  // Previous month trailing days
  const prevDays = [];
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    prevDays.push(daysInPrevMonth - i);
  }

  // Current month days
  const currentDays = [];
  for (let i = 1; i <= daysInCurrentMonth; i++) {
    currentDays.push(i);
  }

  // Next month leading days (complete to 35 or 42 cells)
  const totalCells = prevDays.length + currentDays.length > 35 ? 42 : 35;
  const nextDays = [];
  const remainingCells = totalCells - (prevDays.length + currentDays.length);
  for (let i = 1; i <= remainingCells; i++) {
    nextDays.push(i);
  }

  // Year options for floating dropdown
  const yearOptions = useMemo(() => {
    const startY = Math.min(minYear, viewYear, parsedMin?.year || minYear);
    const endY = Math.max(maxYear, viewYear, today.year + 5, parsedMax?.year || maxYear);
    const list = [];
    for (let y = startY; y <= endY; y++) {
      list.push(y);
    }
    return list;
  }, [minYear, maxYear, viewYear, today.year, parsedMin?.year, parsedMax?.year]);

  const checkDayFlags = (targetDate) => {
    const iso = toIsoDate(targetDate.year, targetDate.month, targetDate.day);
    const fromIso = parsedFrom ? toIsoDate(parsedFrom.year, parsedFrom.month, parsedFrom.day) : '';
    const toIso = parsedTo ? toIsoDate(parsedTo.year, parsedTo.month, parsedTo.day) : '';

    const isSingleSelected =
      parsedValue &&
      parsedValue.year === targetDate.year &&
      parsedValue.month === targetDate.month &&
      parsedValue.day === targetDate.day;

    const isRangeEdge = (fromIso && iso === fromIso) || (toIso && iso === toIso);
    const isInRange = Boolean(fromIso && toIso && iso > fromIso && iso < toIso);

    const isToday =
      today.year === targetDate.year &&
      today.month === targetDate.month &&
      today.day === targetDate.day;

    const isHighlighted =
      (parsedHighlight &&
        parsedHighlight.year === targetDate.year &&
        parsedHighlight.month === targetDate.month &&
        parsedHighlight.day === targetDate.day) ||
      isToday;

    const isDisabled =
      (parsedMin && compareDates(targetDate, parsedMin) < 0) ||
      (parsedMax && compareDates(targetDate, parsedMax) > 0);

    return {
      isSelected: Boolean(isSingleSelected || isRangeEdge),
      isInRange,
      isHighlighted,
      isDisabled
    };
  };

  return (
    <div
      ref={popoverRef}
      className={`custom-calendar-popover placement-${autoPlacement || placement} ${className}`}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        setShowMonthMenu(false);
        setShowYearMenu(false);
      }}
    >
      {/* Header Bar matching Reference Screenshots */}
      <div className="custom-cal-header">
        <button
          type="button"
          className="custom-cal-nav-btn"
          onClick={handlePrevMonth}
          aria-label="Previous month"
        >
          <ChevronLeft size={15} strokeWidth={2.3} />
        </button>

        <div className="custom-cal-selectors-wrap">
          {/* Month Dropdown Pill */}
          <div className="custom-cal-pill-anchor">
            <button
              type="button"
              className={`custom-cal-pill-btn ${showMonthMenu ? 'open' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setShowMonthMenu((prev) => !prev);
                setShowYearMenu(false);
              }}
            >
              <span>{MONTH_NAMES[viewMonth]}</span>
              <ChevronDown
                size={14}
                strokeWidth={2.2}
                style={{
                  transform: showMonthMenu ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.15s ease'
                }}
              />
            </button>

            {showMonthMenu && (
              <div
                ref={monthMenuRef}
                className="custom-cal-pill-menu month-menu"
                onClick={(e) => e.stopPropagation()}
              >
                {MONTH_NAMES.map((name, idx) => {
                  const isCurrent = viewMonth === idx;
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`custom-cal-dropdown-item ${isCurrent ? 'active' : ''}`}
                      onClick={() => {
                        setViewMonth(idx);
                        setShowMonthMenu(false);
                      }}
                    >
                      <span>{name}</span>
                      {isCurrent && <Check size={14} strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Year Dropdown Pill */}
          <div className="custom-cal-pill-anchor">
            <button
              type="button"
              className={`custom-cal-pill-btn ${showYearMenu ? 'open' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setShowYearMenu((prev) => !prev);
                setShowMonthMenu(false);
              }}
            >
              <span>{viewYear}</span>
              <ChevronDown
                size={14}
                strokeWidth={2.2}
                style={{
                  transform: showYearMenu ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.15s ease'
                }}
              />
            </button>

            {showYearMenu && (
              <div
                ref={yearMenuRef}
                className="custom-cal-pill-menu year-menu"
                onClick={(e) => e.stopPropagation()}
              >
                {yearOptions.map((y) => {
                  const isCurrent = viewYear === y;
                  return (
                    <button
                      key={y}
                      type="button"
                      className={`custom-cal-dropdown-item ${isCurrent ? 'active' : ''}`}
                      onClick={() => {
                        setViewYear(y);
                        setShowYearMenu(false);
                      }}
                    >
                      <span>{y}</span>
                      {isCurrent && <Check size={14} strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className="custom-cal-nav-btn"
          onClick={handleNextMonth}
          aria-label="Next month"
        >
          <ChevronRight size={15} strokeWidth={2.3} />
        </button>
      </div>

      {/* Weekday Row (Su Mo Tu We Th Fr Sa) */}
      <div className="custom-cal-weekdays">
        {WEEKDAY_NAMES.map((w) => (
          <span key={w} className="custom-cal-weekday">
            {w}
          </span>
        ))}
      </div>

      {/* Days Grid */}
      <div className="custom-cal-grid">
        {/* Trailing Days of Previous Month */}
        {prevDays.map((d) => {
          const prevMonthIdx = viewMonth === 0 ? 11 : viewMonth - 1;
          const prevYearVal = viewMonth === 0 ? viewYear - 1 : viewYear;
          const targetDate = { year: prevYearVal, month: prevMonthIdx, day: d };
          const flags = checkDayFlags(targetDate);

          return (
            <div key={`prev-${d}`} className={`custom-cal-day-cell ${flags.isInRange ? 'in-range' : ''}`}>
              <button
                type="button"
                className={`custom-cal-day-btn other-month ${flags.isSelected ? 'selected' : ''} ${
                  flags.isDisabled ? 'disabled' : ''
                }`}
                onClick={(e) => handleDaySelect(d, prevMonthIdx, prevYearVal, e)}
                disabled={flags.isDisabled}
              >
                {d}
              </button>
            </div>
          );
        })}

        {/* Current Month Days */}
        {currentDays.map((d) => {
          const targetDate = { year: viewYear, month: viewMonth, day: d };
          const flags = checkDayFlags(targetDate);

          return (
            <div key={`curr-${d}`} className={`custom-cal-day-cell ${flags.isInRange ? 'in-range' : ''}`}>
              <button
                type="button"
                className={`custom-cal-day-btn ${
                  flags.isSelected ? 'selected' : ''
                } ${flags.isHighlighted && !flags.isSelected ? 'highlighted' : ''} ${
                  flags.isInRange && !flags.isSelected ? 'in-range-day' : ''
                } ${flags.isDisabled ? 'disabled' : ''}`}
                onClick={(e) => handleDaySelect(d, viewMonth, viewYear, e)}
                disabled={flags.isDisabled}
              >
                {d}
              </button>
            </div>
          );
        })}

        {/* Leading Days of Next Month */}
        {nextDays.map((d) => {
          const nextMonthIdx = viewMonth === 11 ? 0 : viewMonth + 1;
          const nextYearVal = viewMonth === 11 ? viewYear + 1 : viewYear;
          const targetDate = { year: nextYearVal, month: nextMonthIdx, day: d };
          const flags = checkDayFlags(targetDate);

          return (
            <div key={`next-${d}`} className={`custom-cal-day-cell ${flags.isInRange ? 'in-range' : ''}`}>
              <button
                type="button"
                className={`custom-cal-day-btn other-month ${flags.isSelected ? 'selected' : ''} ${
                  flags.isDisabled ? 'disabled' : ''
                }`}
                onClick={(e) => handleDaySelect(d, nextMonthIdx, nextYearVal, e)}
                disabled={flags.isDisabled}
              >
                {d}
              </button>
            </div>
          );
        })}
      </div>

      {footer}
    </div>
  );
}

/**
 * CustomDatePicker Field Component
 * Supports trigger input box with calendar popover dropdown
 */
export default function CustomDatePicker({
  value,
  onChange,
  placeholder = 'Select date',
  disabled = false,
  readOnly = false,
  minDate,
  maxDate,
  highlightDate,
  outputFormat = 'iso', // 'iso' ('YYYY-MM-DD') or 'dmy' ('DD/MM/YYYY')
  displayFormat = 'dmy', // 'dmy' ('DD/MM/YYYY') or 'iso' ('YYYY-MM-DD')
  label,
  required = false,
  className = '',
  inputClassName = '',
  placement = 'auto',
  style = {}
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0 });
  const containerRef = useRef(null);
  const popoverPortalRef = useRef(null);

  const parsed = useMemo(() => parseDateValue(value), [value]);

  // Formatted display text
  const displayText = useMemo(() => {
    if (!parsed) return '';
    if (displayFormat === 'iso') {
      return toIsoDate(parsed.year, parsed.month, parsed.day);
    }
    return toDmyDate(parsed.year, parsed.month, parsed.day);
  }, [parsed, displayFormat]);

  // Dynamic placement calculation
  const updatePopoverPos = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1200;
    const popoverHeight = 330;
    const popoverWidth = 320;

    let top = rect.bottom + 6;
    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;

    // Prefer opening below; only flip to top if space below is too small AND ample space above exists
    if (placement === 'top' || (placement === 'auto' && spaceBelow < popoverHeight && spaceAbove >= popoverHeight + 20)) {
      top = rect.top - popoverHeight - 6;
    } else if (spaceBelow < popoverHeight && spaceAbove < popoverHeight + 20) {
      // If neither side has enough clearance, clamp so top is never cut off
      top = Math.max(16, viewportHeight - popoverHeight - 16);
    }

    // Horizontal alignment: align with left of trigger, clamp to screen width
    let left = rect.left;
    if (placement.includes('right') || left + popoverWidth > viewportWidth - 16) {
      left = Math.max(16, rect.right - popoverWidth);
    }
    if (left < 16) {
      left = 16;
    }

    setPopoverPos({ top, left });
  };

  const toggleOpen = () => {
    if (disabled || readOnly) return;
    if (!isOpen) {
      updatePopoverPos();
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  // Keep popover position synchronized on scroll and resize
  useEffect(() => {
    if (!isOpen) return;
    updatePopoverPos();

    const handleScroll = (e) => {
      // Don't reposition if scroll event happened inside calendar dropdown
      if (popoverPortalRef.current && popoverPortalRef.current.contains(e.target)) return;
      updatePopoverPos();
    };
    const handleResize = () => updatePopoverPos();

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen]);

  // Click outside listener
  useEffect(() => {
    if (!isOpen) return;
    function handleDocClick(e) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target) &&
        popoverPortalRef.current &&
        !popoverPortalRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleDateChange = (val) => {
    if (onChange) {
      onChange(val);
    }
    setIsOpen(false);
  };

  return (
    <div className={`custom-picker-wrap custom-datetime-control ${className}`} ref={containerRef} style={style}>
      {label && (
        <label className="custom-cal-label custom-picker-label">
          {label} {required && <span className="custom-cal-star custom-picker-star">*</span>}
        </label>
      )}

      {/* Input Trigger Button */}
      <div
        className={`custom-date-box custom-picker-trigger ${isOpen ? 'active' : ''} ${
          disabled ? 'disabled' : ''
        } ${inputClassName}`}
        onClick={toggleOpen}
      >
        {displayText ? (
          <span className="custom-date-text custom-picker-value">{displayText}</span>
        ) : (
          <span className="custom-picker-placeholder">{placeholder}</span>
        )}
        <Calendar size={16} color="#64748b" style={{ flexShrink: 0 }} />
      </div>

      {/* Calendar Popover - Portal rendered at document body with clamped position */}
      {isOpen && typeof document !== 'undefined'
        ? ReactDOM.createPortal(
            <div
              ref={popoverPortalRef}
              className="custom-calendar-portal-wrapper"
              style={{
                position: 'fixed',
                top: `${popoverPos.top}px`,
                left: `${popoverPos.left}px`,
                zIndex: 9999999,
                width: '320px'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <CustomCalendar
                value={value}
                onChange={handleDateChange}
                minDate={minDate}
                maxDate={maxDate}
                highlightDate={highlightDate}
                outputFormat={outputFormat}
                onClose={() => setIsOpen(false)}
                ignoreRef={containerRef}
                className="portal-popover"
                placement="portal"
              />
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
