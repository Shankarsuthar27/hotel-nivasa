import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './global-tooltip.css';

export default function GlobalTooltip() {
  const [tooltip, setTooltip] = useState(null);
  const activeElRef = useRef(null);
  const tooltipRef = useRef(null);
  const [coords, setCoords] = useState({ left: 0, top: 0, placement: 'top', arrowLeft: '50%' });

  useEffect(() => {
    const hide = () => {
      activeElRef.current = null;
      setTooltip(null);
    };

    const getTooltipTarget = (node) => {
      if (!node || typeof node.closest !== 'function') return null;
      return node.closest('[title], [data-tooltip]');
    };

    const readText = (el) => {
      if (!el) return '';
      const rawTitle = el.getAttribute('title');
      if (rawTitle && rawTitle.trim() !== '') {
        el.setAttribute('data-tooltip', rawTitle);
        el.removeAttribute('title');
        return rawTitle.trim();
      }
      const dataTip = el.getAttribute('data-tooltip');
      return dataTip ? dataTip.trim() : '';
    };

    const handleMouseOver = (e) => {
      const target = getTooltipTarget(e.target);
      if (!target) {
        if (activeElRef.current) hide();
        return;
      }
      const text = readText(target);
      if (!text) {
        if (activeElRef.current) hide();
        return;
      }
      if (activeElRef.current === target) return;
      activeElRef.current = target;
      const rect = target.getBoundingClientRect();
      setTooltip({ text, rect });
    };

    const handleMouseOut = (e) => {
      if (!activeElRef.current) return;
      const related = e.relatedTarget;
      if (related && activeElRef.current.contains(related)) return;
      const nextTarget = getTooltipTarget(related);
      if (nextTarget) {
        const text = readText(nextTarget);
        if (text) {
          activeElRef.current = nextTarget;
          setTooltip({ text, rect: nextTarget.getBoundingClientRect() });
          return;
        }
      }
      hide();
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') hide();
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('mousedown', hide, true);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', hide);

    return () => {
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('mousedown', hide, true);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;
    const { rect } = tooltip;
    const tipRect = tooltipRef.current.getBoundingClientRect();
    const gap = 9;
    const margin = 10;

    // Prefer top placement; flip to bottom if too close to top edge
    const fitsTop = rect.top - tipRect.height - gap >= margin;
    const placement = fitsTop ? 'top' : 'bottom';
    const top = placement === 'top'
      ? rect.top - tipRect.height - gap
      : rect.bottom + gap;

    const targetCenterX = rect.left + rect.width / 2;
    const halfWidth = tipRect.width / 2;
    const minCenter = margin + halfWidth;
    const maxCenter = window.innerWidth - margin - halfWidth;
    const clampedCenterX = Math.max(minCenter, Math.min(maxCenter, targetCenterX));
    const arrowOffsetPx = halfWidth + (targetCenterX - clampedCenterX);
    const safeArrowPx = Math.max(14, Math.min(tipRect.width - 14, arrowOffsetPx));

    setCoords({
      left: clampedCenterX,
      top,
      placement,
      arrowLeft: `${safeArrowPx}px`
    });
  }, [tooltip]);

  if (!tooltip) return null;

  const isMultiline = tooltip.text.length > 48 || tooltip.text.includes('\n');

  return createPortal(
    <div
      ref={tooltipRef}
      role="tooltip"
      className={`global-pill-tooltip ${coords.placement} ${isMultiline ? 'multiline' : ''}`}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`
      }}
    >
      <span>{tooltip.text}</span>
      <span
        className="global-pill-tooltip-arrow"
        style={{ left: coords.arrowLeft }}
      />
    </div>,
    document.body
  );
}
