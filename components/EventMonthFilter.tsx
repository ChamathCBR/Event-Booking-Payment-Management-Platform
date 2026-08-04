import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, Check } from 'lucide-react';

interface Props {
  value: string | null;
  onChange: (value: string | null) => void;
}

export const EventMonthFilter: React.FC<Props> = ({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
  
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const months = useMemo(() => {
    const m = [];
    const now = new Date();
    const currentYear = now.getFullYear();

    for (let i = 0; i < 12; i++) {
        const d = new Date(currentYear, i, 1);
        m.push(d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
    }
    return m;
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current && containerRef.current.contains(target)) return;
      if (dropdownRef.current && dropdownRef.current.contains(target)) return;
      setIsOpen(false);
    };

    const handleScroll = (event: Event) => {
        if (!isOpen) return;
        // Scroll events fire on the capture phase for any descendant, so
        // scrolling the dropdown's own list would otherwise close it. Only
        // close when the scroll happens outside the dropdown (i.e. the page).
        const target = event.target as Node;
        if (dropdownRef.current && dropdownRef.current.contains(target)) return;
        setIsOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    
    return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        window.removeEventListener('scroll', handleScroll, true);
        window.removeEventListener('resize', handleScroll);
    };
  }, [isOpen]);

  useEffect(() => {
      if (isOpen && containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const width = 224; 
          let left = rect.right - width;
          
          if (left < 10) left = rect.left;
          
          setDropdownPosition({
              top: rect.bottom + 4,
              left: left
          });
      }
  }, [isOpen]);

  const handleOptionClick = (month: string | null) => {
      onChange(month);
      setIsOpen(false);
  };

  const dropdownContent = (
    <div 
        ref={dropdownRef}
        className="fixed w-56 bg-[#151520] border border-gray-700 rounded-lg shadow-2xl z-[9999] overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col"
        style={{ top: dropdownPosition.top, left: dropdownPosition.left }}
    >
        <div className="bg-gray-900/80 backdrop-blur-md px-2.5 py-1.5 border-b border-gray-800 flex justify-between items-center shrink-0">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                Event Month
            </span>
        </div>

        <div className="overflow-y-auto custom-scrollbar max-h-64 py-0.5">
            <button 
                onClick={() => handleOptionClick(null)} 
                className="w-full text-left px-3 py-2 text-[12px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors"
            >
                All Event Months {value === null && <Check size={14} className="text-neon-blue" />}
            </button>
            
            <div className="my-0.5 border-t border-gray-800"></div>

            {months.map(month => (
                <button 
                    key={month}
                    onClick={() => handleOptionClick(month)} 
                    className="w-full text-left px-3 py-2 text-[12px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors"
                >
                    {month} {value === month && <Check size={14} className="text-neon-blue" />}
                </button>
            ))}
        </div>
    </div>
  );

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-2 bg-gray-900 border ${isOpen ? 'border-neon-blue ring-1 ring-neon-blue/50' : 'border-gray-700'} text-white text-sm rounded-lg pl-3 pr-2 py-2 hover:border-gray-500 transition-all outline-none min-w-[160px] justify-between h-[38px] group`}
      >
        <div className="flex items-center gap-2 truncate">
          <Calendar size={14} className={isOpen ? "text-neon-blue" : "text-gray-400 group-hover:text-gray-300"} />
          <span className="truncate max-w-[140px] text-[13px]">{value || 'All Event Months'}</span>
        </div>
        <ChevronDown size={14} className={`text-gray-500 transition-transform duration-200 ${isOpen ? 'rotate-180 text-neon-blue' : ''}`} />
      </button>

      {isOpen && createPortal(dropdownContent, document.body)}
    </div>
  );
};
