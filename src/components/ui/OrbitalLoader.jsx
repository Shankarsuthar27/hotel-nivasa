import React from 'react';
import { motion } from 'motion/react';

const PLACEMENT_DIRECTION = {
  bottom: 'column',
  top: 'column-reverse',
  right: 'row',
  left: 'row-reverse'
};

export function OrbitalLoader({
  className = '',
  message,
  messagePlacement = 'bottom',
  color = '#0f172a',
  size = 64,
  style,
  ...props
}) {
  const flexDirection = PLACEMENT_DIRECTION[messagePlacement] || 'column';

  const ringBaseStyle = {
    position: 'absolute',
    borderWidth: '2px',
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderTopColor: color,
    borderRadius: '9999px',
    boxSizing: 'border-box'
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection,
        gap: '0.65rem',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <div
        className={className}
        style={{
          position: 'relative',
          width: `${size}px`,
          height: `${size}px`,
          ...style
        }}
        {...props}
      >
        <motion.div
          style={{ ...ringBaseStyle, inset: 0 }}
          animate={{ rotate: 360 }}
          transition={{
            duration: 1,
            repeat: Number.POSITIVE_INFINITY,
            ease: 'linear'
          }}
        />
        <motion.div
          style={{ ...ringBaseStyle, inset: '8px' }}
          animate={{ rotate: -360 }}
          transition={{
            duration: 1.5,
            repeat: Number.POSITIVE_INFINITY,
            ease: 'linear'
          }}
        />
        <motion.div
          style={{ ...ringBaseStyle, inset: '16px' }}
          animate={{ rotate: 360 }}
          transition={{
            duration: 0.8,
            repeat: Number.POSITIVE_INFINITY,
            ease: 'linear'
          }}
        />
      </div>
      {message && (
        <div
          style={{
            fontSize: '0.88rem',
            fontWeight: 600,
            color: '#475569'
          }}
        >
          {message}
        </div>
      )}
    </div>
  );
}

export default OrbitalLoader;
