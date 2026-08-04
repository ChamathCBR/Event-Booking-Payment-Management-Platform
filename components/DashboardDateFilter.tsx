import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, Check, ArrowRight, ArrowLeft } from 'lucide-react';
import { DashboardFilter, DateFilterType } from '../types';

interface Props {
  filter: DashboardFilter;
  onChange: (filter: DashboardFilter) => void;
  defaultAllLabel?: string;
}

type ViewMode = 'list' | 'custom_on' | 'custom_range';

export const DashboardDateFilter: React.FC<Props> = ({ filter, onChange, defaultAllLabel = 'All Time' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<ViewMode>('list');
  const [tempDate, setTempDate] = useState(new Date().toISOString().split('T')[0]);
  const [tempEndDate, setTempEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
  
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      // Check if click is inside the trigger button
      if (containerRef.current && containerRef.current.contains(target)) {
        return;
      }
      // Check if click is inside the dropdown (portal)
      if (dropdownRef.current && dropdownRef.current.contains(target)) {
        return;
      }
      setIsOpen(false);
      setTimeout(() => setView('list'), 200);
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
          // Position absolute relative to viewport (fixed)
          // Align right edge of dropdown (256px wide) with right edge of button
          const width = 224; 
          let left = rect.right - width;
          
          // Basic boundary check
          if (left < 10) left = rect.left; // If too far left, align left
          
          setDropdownPosition({
              top: rect.bottom + 4,
              left: left
          });
      }
  }, [isOpen]);

  const handleOptionClick = (type: DateFilterType, label: string) => {
    if (type === 'on') {
      setView('custom_on');
    } else if (type === 'between') {
      setView('custom_range');
    } else {
      onChange({ type, label });
      setIsOpen(false);
    }
  };

  const formatDate = (d: Date) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
  };

  const handleThisWeekClick = () => {
      const now = new Date();
      const currentDay = now.getDay(); // 0 (Sun) to 6 (Sat)
      
      // Calculate Monday (Start of Week)
      // If Sunday (0), subtract 6 days. Else subtract currentDay - 1.
      const diffToMonday = currentDay === 0 ? -6 : 1 - currentDay;
      
      const monday = new Date(now);
      monday.setDate(now.getDate() + diffToMonday);
      
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);

      onChange({
          type: 'between',
          startDate: formatDate(monday),
          endDate: formatDate(sunday),
          label: 'This Week'
      });
      setIsOpen(false);
  };

  const handleThisMonthClick = () => {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0); 
      
      onChange({
          type: 'between',
          startDate: formatDate(firstDay),
          endDate: formatDate(lastDay),
          label: 'This Month'
      });
      setIsOpen(false);
  };

  const handleLastMonthClick = () => {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth(), 0); 
      
      onChange({
          type: 'between',
          startDate: formatDate(firstDay),
          endDate: formatDate(lastDay),
          label: 'Last Month'
      });
      setIsOpen(false);
  };

  const handleNextMonthClick = () => {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 2, 0); 
      
      onChange({
          type: 'between',
          startDate: formatDate(firstDay),
          endDate: formatDate(lastDay),
          label: 'Next Month'
      });
      setIsOpen(false);
  };

  const applyCustomOn = () => {
    if (!tempDate) return;
    onChange({ type: 'on', startDate: tempDate, label: `On ${tempDate}` });
    setIsOpen(false);
    setView('list');
  };

  const applyCustomRange = () => {
    if (!tempDate || !tempEndDate) return;
    onChange({ type: 'between', startDate: tempDate, endDate: tempEndDate, label: `${tempDate} to ${tempEndDate}` });
    setIsOpen(false);
    setView('list');
  };

  const dropdownContent = (
    <div 
        ref={dropdownRef}
        className="fixed w-56 bg-[#151520] border border-gray-700 rounded-lg shadow-2xl z-[9999] overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col"
        style={{ 
            top: dropdownPosition.top, 
            left: dropdownPosition.left 
        }}
    >
        {/* Header/Title bar inside dropdown for clarity */}
        <div className="bg-gray-900/80 backdrop-blur-md px-2.5 py-1.5 border-b border-gray-800 flex justify-between items-center shrink-0">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                {view === 'list' ? 'Select Period' : 
                 view === 'custom_on' ? 'Pick Date' : 'Between Dates'}
            </span>
            {view !== 'list' && (
                <button onClick={() => setView('list')} className="text-gray-500 hover:text-white transition-colors">
                    <ArrowLeft size={12} />
                </button>
            )}
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto custom-scrollbar">
            {/* List View */}
            {view === 'list' && (
                <div className="py-0.5">
                    <div className="px-2.5 py-1 text-[9px] font-bold text-gray-600 uppercase tracking-wider">
                        Quick Select
                    </div>
                    <button onClick={() => handleOptionClick('all', defaultAllLabel)} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        All {filter.type === 'all' && <Check size={12} className="text-neon-blue" />}
                    </button>
                    <button onClick={() => handleOptionClick('today', 'Today')} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        Today {filter.type === 'today' && <Check size={12} className="text-neon-blue" />}
                    </button>
                    <button onClick={() => handleOptionClick('tomorrow', 'Tomorrow')} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        Tomorrow {filter.type === 'tomorrow' && <Check size={12} className="text-neon-blue" />}
                    </button>
                    <button onClick={() => handleOptionClick('yesterday', 'Yesterday')} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        Yesterday {filter.type === 'yesterday' && <Check size={12} className="text-neon-blue" />}
                    </button>
                    <button onClick={handleThisWeekClick} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        This Week {filter.label === 'This Week' && <Check size={12} className="text-neon-blue" />}
                    </button>
                    <button onClick={handleLastMonthClick} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        Last Month {filter.label === 'Last Month' && <Check size={12} className="text-neon-blue" />}
                    </button>
                    <button onClick={handleThisMonthClick} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        This Month {filter.label === 'This Month' && <Check size={12} className="text-neon-blue" />}
                    </button>
                    <button onClick={handleNextMonthClick} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        Next Month {filter.label === 'Next Month' && <Check size={12} className="text-neon-blue" />}
                    </button>

                    <div className="my-0.5 border-t border-gray-800"></div>
                    
                    <button onClick={() => handleOptionClick('on', 'Specific Date')} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        Specific Date <ArrowRight size={12} className="text-gray-600 group-hover:text-white" />
                    </button>
                    <button onClick={() => handleOptionClick('between', 'Between Dates')} className="w-full text-left px-3 py-1 text-[11px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors">
                        Between Dates <ArrowRight size={12} className="text-gray-600 group-hover:text-white" />
                    </button>
                </div>
            )}

            {/* Custom On Date */}
            {view === 'custom_on' && (
                <div className="p-4">
                    <input 
                        type="date" 
                        value={tempDate}
                        onChange={(e) => setTempDate(e.target.value)}
                        className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2.5 text-white text-sm outline-none focus:border-neon-blue mb-4 transition-all"
                    />
                    <button onClick={applyCustomOn} className="w-full bg-neon-blue text-black font-bold py-2 rounded-lg text-sm hover:bg-white transition-colors shadow-lg shadow-neon-blue/20">Apply Date</button>
                </div>
            )}

            {/* Custom Range (Between) */}
            {view === 'custom_range' && (
                 <div className="p-4 space-y-4">
                    <div className="space-y-1">
                        <label className="text-[10px] text-gray-500 uppercase tracking-wider font-bold">Start Date</label>
                        <input 
                            type="date" 
                            value={tempDate}
                            onChange={(e) => setTempDate(e.target.value)}
                            className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2.5 text-white text-sm outline-none focus:border-neon-blue transition-all"
                        />
                    </div>
                    <div className="space-y-1">
                        <label className="text-[10px] text-gray-500 uppercase tracking-wider font-bold">End Date</label>
                        <input 
                            type="date" 
                            value={tempEndDate}
                            onChange={(e) => setTempEndDate(e.target.value)}
                            className="w-full bg-gray-900 border border-gray-700 rounded-lg p-2.5 text-white text-sm outline-none focus:border-neon-blue transition-all"
                        />
                    </div>
                    <button onClick={applyCustomRange} className="w-full bg-neon-blue text-black font-bold py-2 rounded-lg text-sm hover:bg-white transition-colors shadow-lg shadow-neon-blue/20">
                        Apply Range
                    </button>
                </div>
            )}
        </div>
    </div>
  );

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-2 bg-gray-900 border ${isOpen ? 'border-neon-blue ring-1 ring-neon-blue/50' : 'border-gray-700'} text-white text-sm rounded-lg pl-3 pr-2 py-2 hover:border-gray-500 transition-all outline-none min-w-[140px] justify-between h-[38px] group`}
      >
        <div className="flex items-center gap-2 truncate">
          <Calendar size={14} className={isOpen ? "text-neon-blue" : "text-gray-400 group-hover:text-gray-300"} />
          <span className="truncate max-w-[120px]">{filter.label}</span>
        </div>
        <ChevronDown size={14} className={`text-gray-500 transition-transform duration-200 ${isOpen ? 'rotate-180 text-neon-blue' : ''}`} />
      </button>

      {isOpen && createPortal(dropdownContent, document.body)}
    </div>
  );
};
