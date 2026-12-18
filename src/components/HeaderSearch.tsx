import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';

interface Ctx { placeholder: string | null; setPlaceholder: (p: string | null) => void; value: string; setValue: (v: string) => void }
const HeaderSearchContext = createContext<Ctx>({ placeholder: null, setPlaceholder: () => undefined, value: '', setValue: () => undefined });

/** Lets a page take over the search box in the top header, so the page itself carries no second search bar. */
export function HeaderSearchProvider({ children }: { children: React.ReactNode }) {
  const [placeholder, setPlaceholder] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const ctx = useMemo(() => ({ placeholder, setPlaceholder, value, setValue }), [placeholder, value]);
  return <HeaderSearchContext.Provider value={ctx}>{children}</HeaderSearchContext.Provider>;
}

/** Claims the header search box for this page while it is open; returns what has been typed in it. */
export function useHeaderSearch(placeholder: string): string {
  const { setPlaceholder, value, setValue } = useContext(HeaderSearchContext);
  useEffect(() => {
    setPlaceholder(placeholder);
    return () => { setPlaceholder(null); setValue(''); };
  }, [placeholder, setPlaceholder, setValue]);
  return value;
}

/** The header's search box while a page has claimed it; null otherwise (the normal ⌘K search shows then). */
export function HeaderPageSearch() {
  const { placeholder, value, setValue } = useContext(HeaderSearchContext);
  if (placeholder === null) return null;
  return (
    <div style={{ position: 'relative', width: 340 }}>
      <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)', pointerEvents: 'none' }} />
      <input className="tv-input" style={{ paddingLeft: 30, width: '100%' }} aria-label="Search" data-header-search value={value} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} />
    </div>
  );
}

export const useHasHeaderSearch = () => useContext(HeaderSearchContext).placeholder !== null;
