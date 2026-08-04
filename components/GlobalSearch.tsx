import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useStore } from '../store';
import { isBirthdayEvent, isCorporateEvent, isSchoolEvent } from '../store/shared';
import { Search, Calendar, User, Phone, Mail } from 'lucide-react';

export const GlobalSearch: React.FC = () => {
  const { bookings, selectBooking, setView, setModalOpen } = useStore();
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const results = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return bookings.filter(b => {
      if (!b) return false;
      
      if (b.customer?.email?.toLowerCase().includes('example.com')) {
        return false;
      }

      const bookingName = (isCorporateEvent(b) || isSchoolEvent(b)) ? b.companyName : (isBirthdayEvent(b) ? b.celebrantName : b.customer?.name);
      
      const toSafeString = (val: any) => (val ? String(val).toLowerCase() : '');

      const nameMatch = toSafeString(bookingName).includes(q);
      const primaryNameMatch = toSafeString(b.customer?.name).includes(q);
      const emailMatch = toSafeString(b.customer?.email).includes(q);
      const phoneMatch = toSafeString(b.customer?.telephone).includes(q);

      return nameMatch || primaryNameMatch || emailMatch || phoneMatch;
    }).slice(0, 8); // Limit to top 8 results to stay visible
  }, [query, bookings]);

  const handleSelect = (id: string) => {
    selectBooking(id);
    setModalOpen(true);
    setIsOpen(false);
    setQuery('');
  };

  const getBookingDisplayName = (b: any) => {
    let name = b.customer?.name || 'Unknown Customer';
    if ((isCorporateEvent(b) || isSchoolEvent(b)) && b.companyName) {
      name = b.companyName;
    } else if (isBirthdayEvent(b) && b.celebrantName) {
      name = b.celebrantName;
    }
    return name;
  };

  return (
    <div className="relative w-full max-w-[min(16rem,calc(100vw-11rem))] sm:w-64 sm:max-w-none md:w-80" ref={wrapperRef}>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Search size={16} className="text-gray-400" />
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder="Search bookings..."
          className="w-full bg-gray-900/50 border border-gray-800 text-white text-sm rounded-lg pl-10 pr-4 py-1.5 focus:outline-none focus:border-neon-blue focus:ring-1 focus:ring-neon-blue transition-colors"
        />
        {query && (
          <button 
            onClick={() => { setQuery(''); setIsOpen(false); }}
            className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-500 hover:text-white"
          >
            &times;
          </button>
        )}
      </div>

      {isOpen && query.trim().length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-gray-900/95 backdrop-blur-xl border border-gray-800 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] z-50 overflow-hidden">
          <div className="max-h-96 overflow-y-auto w-full">
            {results.length === 0 ? (
              <div className="p-4 text-center text-sm text-gray-400">
                No bookings found for "{query}"
              </div>
            ) : (
              <ul>
                {results.map((b) => (
                  <li 
                    key={b.id}
                    onClick={() => handleSelect(b.id)}
                    className="border-b border-gray-800/50 last:border-0 hover:bg-white/5 cursor-pointer transition-colors p-3"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-white text-sm truncate pr-2">
                        {getBookingDisplayName(b)}
                      </span>
                      <span className={`text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded border ${
                        (isCorporateEvent(b) || isSchoolEvent(b)) ? 'border-blue-500/30 text-blue-400 bg-blue-500/10' :
                        isBirthdayEvent(b) ? 'border-purple-500/30 text-purple-400 bg-purple-500/10' :
                        'border-pink-500/30 text-pink-400 bg-pink-500/10'
                      }`}>
                        {b.eventType}
                      </span>
                    </div>
                    
                    <div className="flex flex-col gap-1 mt-2">
                      <div className="flex items-center gap-2 text-gray-400 text-xs">
                        <User size={12} className="text-gray-500" />
                        <span className="truncate">{b.customer?.name || 'Unknown'}</span>
                      </div>
                      
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                         <div className="flex items-center gap-1.5 text-gray-400 text-xs">
                           <Phone size={12} className="text-gray-500" />
                           {b.customer?.telephone || 'No phone'}
                         </div>
                         <div className="flex items-center gap-1.5 text-gray-400 text-xs">
                           <Mail size={12} className="text-gray-500" />
                           <span className="truncate max-w-[120px]">{b.customer?.email || 'No email'}</span>
                         </div>
                      </div>
                      
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                         <div className="flex items-center gap-1.5 text-gray-400 text-xs mt-1">
                           <Calendar size={12} className="text-neon-blue" />
                           <span className="text-gray-300">{b.date}</span>
                         </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
