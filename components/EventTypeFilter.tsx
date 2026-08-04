import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Filter, ChevronDown, Check } from 'lucide-react';
import { getNormalizedEventType } from '../store/shared';
import { Booking } from '../types';

const EVENT_TYPES = ['Birthday', 'Corporate', 'School', 'Venue Book Out'] as const;

interface Props {
  value: string | null;
  onChange: (value: string | null) => void;
}

export const EventTypeFilter: React.FC<Props> = ({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
  
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current && containerRef.current.contains(target)) return;
      if (dropdownRef.current && dropdownRef.current.contains(target)) return;
      setIsOpen(false);
    };

    const handleScroll = () => {
        if(isOpen) setIsOpen(false); 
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

  const handleOptionClick = (eventType: string | null) => {
      onChange(eventType);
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
                Event Type
            </span>
        </div>

        <div className="overflow-y-auto custom-scrollbar max-h-64 py-0.5">
            <button 
                onClick={() => handleOptionClick(null)} 
                className="w-full text-left px-3 py-2 text-[12px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors"
            >
                All Event Types {value === null && <Check size={14} className="text-neon-blue" />}
            </button>
            
            <div className="my-0.5 border-t border-gray-800"></div>

            {EVENT_TYPES.map(type => (
                <button 
                    key={type}
                    onClick={() => handleOptionClick(type)} 
                    className="w-full text-left px-3 py-2 text-[12px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors"
                >
                    <span className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${
                            type === 'Birthday' ? 'bg-purple-400' :
                            type === 'Corporate' ? 'bg-blue-400' :
                            type === 'School' ? 'bg-amber-400' :
                            'bg-emerald-400'
                        }`} />
                        {type}
                    </span>
                    {value === type && <Check size={14} className="text-neon-blue" />}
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
          <Filter size={14} className={isOpen ? "text-neon-blue" : "text-gray-400 group-hover:text-gray-300"} />
          <span className="truncate max-w-[140px] text-[13px]">{value || 'All Event Types'}</span>
        </div>
        <ChevronDown size={14} className={`text-gray-500 transition-transform duration-200 ${isOpen ? 'rotate-180 text-neon-blue' : ''}`} />
      </button>

      {isOpen && createPortal(dropdownContent, document.body)}
    </div>
  );
};
