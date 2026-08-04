import React, { useState, useRef, useEffect } from 'react';

const THEMES = [
  { id: '', name: 'None', logo: '' },
  { id: 'Minecraft', name: 'Minecraft', logo: '/assets/logos/minecraft.svg' },
  { id: 'Pokemon', name: 'Pokemon', logo: '/assets/logos/pokemon.svg' },
  { id: 'Mario Kart', name: 'Mario Kart', logo: '/assets/logos/mariokart.png' },
  { id: 'Pac-Man', name: 'Pac-Man', logo: '/assets/logos/pacman.png' },
  { id: 'Fortnite', name: 'Fortnite', logo: '/assets/logos/fortnite.svg' },
  { id: 'Roblox', name: 'Roblox', logo: '/assets/logos/roblox.svg' },
];

interface ThemeDropdownProps {
  value: string | number | undefined;
  onChange: (value: string) => void;
}

export const ThemeDropdown: React.FC<ThemeDropdownProps> = ({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const stringValue = typeof value === 'number' ? (value > 0 ? 'Custom/Legacy' : '') : (value || '');
  
  const selectedTheme = THEMES.find(t => t.id === stringValue) || 
                        (stringValue !== '' ? { id: stringValue, name: stringValue, logo: '' } : THEMES[0]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIsOpen(!isOpen); }}
        className="w-full bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg py-2 px-3 flex items-center justify-between border border-gray-800 shadow-inner hover:opacity-90 transition-opacity"
      >
        <div className="flex items-center gap-2 overflow-hidden h-6">
          {selectedTheme.logo ? (
            <img src={selectedTheme.logo} alt={selectedTheme.name} className="h-full w-auto object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          ) : (
            <>
              {selectedTheme.id !== '' && <span className="text-xl">🎮</span>}
              <span className="text-white text-sm font-bold truncate">{selectedTheme.name}</span>
            </>
          )}
        </div>
        <svg className={`w-4 h-4 text-gray-400 transition-transform flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
      </button>

      {isOpen && (
        <div className="absolute z-50 w-full bottom-full mb-1 bg-gray-900 border border-gray-700 rounded-lg shadow-xl overflow-hidden">
          {THEMES.map(theme => (
            <button
              key={theme.id}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onChange(theme.id);
                setIsOpen(false);
              }}
              className={`w-full flex items-center px-3 py-2.5 hover:bg-gray-800 transition-colors ${selectedTheme.id === theme.id ? 'bg-gray-800/50' : ''}`}
            >
              {theme.logo ? (
                <div className="w-full flex justify-start items-center">
                  <img src={theme.logo} alt={theme.name} className="h-8 w-auto max-w-[80%] object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                </div>
              ) : (
                <div className="flex items-center gap-3 w-full">
                  <div className="w-6 h-6 flex items-center justify-center flex-shrink-0">
                    {theme.id !== '' ? <span className="text-lg">🎮</span> : null}
                  </div>
                  <span className={`text-sm ${selectedTheme.id === theme.id ? 'text-[#00E5FF] font-bold' : 'text-gray-300 font-medium'}`}>
                    {theme.name}
                  </span>
                </div>
              )}
            </button>
          ))}
          {stringValue && !THEMES.find(t => t.id === stringValue) && (
             <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIsOpen(false); }}
              className="w-full flex items-center gap-3 px-3 py-2 hover:bg-gray-800 transition-colors bg-gray-800/50"
            >
              <span className="text-lg w-6 h-6 flex items-center justify-center">🎮</span>
              <span className="text-sm text-[#00E5FF] font-bold">Custom/Legacy</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
