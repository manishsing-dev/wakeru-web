import { useEffect, useState } from 'react';

export function useDebounce<T>(value: T, delay = 250): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = window.setTimeout(
      () => {
        setDebouncedValue(value);
      },
      delay <= 0 ? 0 : delay,
    );

    return () => {
      window.clearTimeout(handler);
    };
  }, [value, delay]);

  return delay <= 0 ? value : debouncedValue;
}

export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  return useDebounce(value, delayMs);
}
