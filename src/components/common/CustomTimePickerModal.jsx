import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search } from 'lucide-react';
import { getCurrentTimeString, formatTimeToHhMm } from '../../services/dateUtils';
import './custom-picker.css';

const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const PERIODS = ['AM', 'PM'];

function to12HourParts(timeStr) {
  const hhmm = formatTimeToHhMm(timeStr) || getCurrentTimeString();
  const [hRaw, mRaw] = hhmm.split(':');
  const h24 = parseInt(hRaw, 10);
  const safeH24 = Number.isNaN(h24) ? 12 : Math.max(0, Math.min(23, h24));
  const period = safeH24 >= 12 ? 'PM' : 'AM';
  const h12 = safeH24 % 12 || 12;
  return {
    hour: String(h12).padStart(2, '0'),
    minute: String(mRaw || '00').padStart(2, '0'),
    period
  };
}

function to24HourString(hour12Str, minuteStr, period) {
  let h = parseInt(hour12Str, 10);
  if (Number.isNaN(h)) h = 12;
  if (period === 'PM' && h < 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(minuteStr || '00').padStart(2, '0')}`;
}

export default function CustomTimePickerModal({
  isOpen,
  onClose,
  value,
  initialTime,
  onSave,
  label = 'Select time',
  placement = 'left'
}) {
  const effectiveValue = initialTime || value || getCurrentTimeString();

  // Parse initial hour, minute, and AM/PM period
  const parsedTime = useMemo(() => {
    const liveDefault = getCurrentTimeString();
    return to12HourParts(effectiveValue || liveDefault);
  }, [effectiveValue]);

  const [selectedHour, setSelectedHour] = useState(parsedTime.hour);
  const [selectedMinute, setSelectedMinute] = useState(parsedTime.minute);
  const [selectedPeriod, setSelectedPeriod] = useState(parsedTime.period);
  const [searchTerm, setSearchTerm] = useState('');

  const containerRef = useRef(null);
  const hourListRef = useRef(null);
  const minuteListRef = useRef(null);
  const activeHourRef = useRef(null);
  const activeMinuteRef = useRef(null);

  // Sync state when opened with a value
  useEffect(() => {
    if (isOpen) {
      setSelectedHour(parsedTime.hour);
      setSelectedMinute(parsedTime.minute);
      setSelectedPeriod(parsedTime.period);
      setSearchTerm('');
      setTimeout(() => {
        if (activeHourRef.current) {
          activeHourRef.current.scrollIntoView({ block: 'center' });
        }
        if (activeMinuteRef.current) {
          activeMinuteRef.current.scrollIntoView({ block: 'center' });
        }
      }, 50);
    }
  }, [isOpen, parsedTime.hour, parsedTime.minute, parsedTime.period]);

  // Handle outside click & Escape key
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        onClose();
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Handle Search Input typing (supports 12h AM/PM and 24h HH:mm)
  const handleSearchChange = (val) => {
    setSearchTerm(val);
    const clean = val.trim().toLowerCase();
    if (!clean) return;

    if (clean.includes('pm')) setSelectedPeriod('PM');
    else if (clean.includes('am')) setSelectedPeriod('AM');

    const numericPart = clean.replace(/(am|pm)/g, '').trim();
    if (!numericPart) return;

    if (numericPart.includes(':')) {
      const parts = numericPart.split(':');
      const h = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (!isNaN(h)) {
        if (h >= 13 && h <= 23) {
          setSelectedHour(String(h - 12).padStart(2, '0'));
          setSelectedPeriod('PM');
        } else if (h === 0) {
          setSelectedHour('12');
          setSelectedPeriod('AM');
        } else if (h >= 1 && h <= 12) {
          setSelectedHour(String(h).padStart(2, '0'));
        }
      }
      if (!isNaN(m) && m >= 0 && m <= 59) {
        setSelectedMinute(String(m).padStart(2, '0'));
      }
    } else {
      const num = parseInt(numericPart, 10);
      if (!isNaN(num)) {
        if (num >= 13 && num <= 23) {
          setSelectedHour(String(num - 12).padStart(2, '0'));
          setSelectedPeriod('PM');
        } else if (num === 0) {
          setSelectedHour('12');
          setSelectedPeriod('AM');
        } else if (num >= 1 && num <= 12) {
          setSelectedHour(String(num).padStart(2, '0'));
        }
      }
    }
  };

  const handleSetCurrentTime = () => {
    const now = to12HourParts(getCurrentTimeString());
    setSelectedHour(now.hour);
    setSelectedMinute(now.minute);
    setSelectedPeriod(now.period);
  };

  const handleDone = () => {
    const finalTime = to24HourString(selectedHour, selectedMinute, selectedPeriod);
    if (onSave) {
      onSave(finalTime);
    }
    onClose();
  };

  // Filtered Hours & Minutes based on search
  const filteredHours = useMemo(() => {
    const term = searchTerm.trim().toLowerCase().replace(/(am|pm)/g, '').trim();
    if (!term) return HOURS_12;
    if (term.includes(':')) {
      const hPart = term.split(':')[0];
      return HOURS_12.filter((h) => h.includes(hPart));
    }
    return HOURS_12.filter((h) => h.includes(term));
  }, [searchTerm]);

  const filteredMinutes = useMemo(() => {
    const term = searchTerm.trim().toLowerCase().replace(/(am|pm)/g, '').trim();
    if (!term) return MINUTES;
    if (term.includes(':')) {
      const mPart = term.split(':')[1];
      return MINUTES.filter((m) => m.includes(mPart));
    }
    return MINUTES;
  }, [searchTerm]);

  if (!isOpen) return null;

  return (
    <div
      ref={containerRef}
      className={`custom-time-popover ${placement === 'right' ? 'placement-right' : ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* 1. Header: "Select time" and big display "12 : 00 PM" */}
      <div className="custom-time-header">
        <span className="custom-time-label">{label}</span>
        <div className="custom-time-display">
          <span className="custom-time-digits hour">{selectedHour}</span>
          <span className="custom-time-colon">:</span>
          <span className="custom-time-digits minute">{selectedMinute}</span>
          <span className="custom-time-digits period">{selectedPeriod}</span>
        </div>
      </div>

      {/* 2. Search Box */}
      <div className="custom-time-search-wrap">
        <Search size={14} className="custom-time-search-icon" />
        <input
          type="text"
          className="custom-time-search-input"
          placeholder="Search time..."
          value={searchTerm}
          onChange={(e) => handleSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleDone();
            }
          }}
        />
      </div>

      {/* 3. Dual Column Scrollable Selector */}
      <div className="custom-time-columns-wrap">
        {/* Hours Column */}
        <div className="custom-time-col" ref={hourListRef}>
          {filteredHours.map((h) => {
            const isSelected = h === selectedHour;
            return (
              <div
                key={`h-${h}`}
                ref={isSelected ? activeHourRef : null}
                className={`custom-time-item ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedHour(h)}
              >
                {h}
              </div>
            );
          })}
        </div>

        {/* Center Divider Colon */}
        <div className="custom-time-center-sep">:</div>

        {/* Minutes Column */}
        <div className="custom-time-col" ref={minuteListRef}>
          {filteredMinutes.map((m) => {
            const isSelected = m === selectedMinute;
            return (
              <div
                key={`m-${m}`}
                ref={isSelected ? activeMinuteRef : null}
                className={`custom-time-item ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedMinute(m)}
              >
                {m}
              </div>
            );
          })}
        </div>

        {/* AM / PM Column */}
        <div className="custom-time-period-col">
          {PERIODS.map((p) => {
            const isSelected = p === selectedPeriod;
            return (
              <div
                key={`p-${p}`}
                className={`custom-time-item custom-time-period-item ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedPeriod(p)}
              >
                {p}
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Action Buttons */}
      <div className="custom-time-actions">
        <button
          type="button"
          className="custom-time-btn-now"
          onClick={handleSetCurrentTime}
          title="Set time to right now"
        >
          Now
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            className="custom-time-btn-cancel"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="custom-time-btn-done"
            onClick={handleDone}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

