import { useState, useEffect, useCallback } from 'react';

export function useMediaQuery(query: string) {
  // Initialize with the correct value when possible to avoid hydration flash
  const [matches, setMatches] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia(query).matches;
    }
    return false;
  });

  const handleChange = useCallback((e: MediaQueryListEvent) => {
    setMatches(e.matches);
  }, []);

  useEffect(() => {
    const media = window.matchMedia(query);
    // Sync state in case it changed between SSR and mount
    setMatches(media.matches);

    // Use the more efficient and correct `change` event on MediaQueryList
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [query, handleChange]);

  return matches;
}
