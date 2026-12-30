'use client';

import { forwardRef, type SelectHTMLAttributes } from 'react';

/**
 * Native single-choice control with Wakeru's shared field tokens. Keep the
 * actual select element (including names, validation, keyboard and FormData);
 * select-controls.css enhances the picker on supporting browsers.
 */
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className = '', ...props }, ref) => (
    <select {...props} ref={ref} className={`wakeru-select ${className}`} />
  ),
);
Select.displayName = 'Select';
