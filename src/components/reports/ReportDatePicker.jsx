import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { Calendar } from 'lucide-react';
import { CustomCalendar, parseDateValue } from '../common/CustomDatePicker';
import './reports.css';

export default function ReportDatePicker({
  label,
  value,
  onChange,
  onOpenChange,
  placement = 'auto',
  align = 'auto',
  minYear = 2020,
  maxYear = 2035
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0 });
  const containerRef = useRef(null);
  const portalRef = useRef(null);

  useEffect(() => {
    if (onOpenChange) {
      onOpenChange(isOpen);
    }
  }, [isOpen, onOpenChange]);

  const updatePopoverPos = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1200;
    const popoverHeight = 335;
    const popoverWidth = 320;

    let top = rect.bottom + 6;
    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;

    if (placement === 'top' || (placement === 'auto' && spaceBelow < popoverHeight && spaceAbove > spaceBelow)) {
      top = Math.max(12, rect.top - popoverHeight - 6);
    } else if (spaceBelow < popoverHeight && spaceAbove < popoverHeight) {
      top = Math.max(12, viewportHeight - popoverHeight - 12);
    }

    let left = rect.left;
    if (align === 'right' || (align === 'auto' && left + popoverWidth > viewportWidth - 16)) {
      left = Math.max(16, rect.right - popoverWidth);
    }
    if (left < 16) left = 16;

    setPopoverPos({ top, left });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePopoverPos();
    const handleScrollOrResize = (e) => {
      if (portalRef.current && portalRef.current.contains(e.target)) return;
      updatePopoverPos();
    };
    const handleDocClick = (e) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target) &&
        (!portalRef.current || !portalRef.current.contains(e.target))
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleDocClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleDocClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, placement, align]);

  const toggleOpen = () => {
    if (!isOpen) {
      updatePopoverPos();
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  const parsedValue = parseDateValue(value);
  const calendarValue = parsedValue ? value : undefined;

  return (
    <div
      className={`report-field-item ${isOpen ? 'active-picker-open' : ''}`}
      ref={containerRef}
      style={{ position: 'relative' }}
    >
      {label && <label className="report-field-label">{label}</label>}

      <div
        className="report-input-wrapper"
        onClick={toggleOpen}
        style={{ cursor: 'pointer' }}
      >
        <input
          type="text"
          className="report-text-input"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => {
            e.stopPropagation();
            if (!isOpen) toggleOpen();
          }}
          placeholder="DD/MM/YYYY"
          style={{ cursor: 'pointer' }}
        />
        <Calendar
          size={15}
          className="report-input-icon"
          onClick={(e) => {
            e.stopPropagation();
            toggleOpen();
          }}
          style={{ cursor: 'pointer' }}
        />
      </div>

      {isOpen && typeof document !== 'undefined' &&
        ReactDOM.createPortal(
          <div
            ref={portalRef}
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
              value={calendarValue}
              minYear={minYear}
              maxYear={maxYear}
              outputFormat="dmy"
              onChange={(dmyStr) => {
                onChange(dmyStr);
                setIsOpen(false);
              }}
              onClose={() => setIsOpen(false)}
              ignoreRef={containerRef}
              className="portal-popover"
              placement="portal"
            />
          </div>,
          document.body
        )}
    </div>
  );
}
