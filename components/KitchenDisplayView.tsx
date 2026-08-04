import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { BackgroundGradientAnimation } from './ui/background-gradient-animation';
import { useStore } from '../store';
import { Button } from './ui/Button';
import { ArrowLeft, Calendar, Clock, Utensils, Users, Info, Pizza, MapPin } from 'lucide-react';
import { isBirthdayEvent, isCorporateEvent, isSchoolEvent } from '../store/shared';
import { Booking, DashboardFilter } from '../types';
import { DashboardDateFilter } from './DashboardDateFilter';

interface KitchenDisplayViewProps {
  initialDate?: string;
  onBack?: () => void;
  className?: string;
}

const getLocalDateStr = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const KitchenDisplayView: React.FC<KitchenDisplayViewProps> = ({ initialDate, onBack, className = '' }) => {
  const { bookings, setView, goBack } = useStore();
  const [dateFilter, setDateFilter] = useState<DashboardFilter>(() => {
    if (initialDate) {
      return { 
        type: 'on', 
        startDate: initialDate, 
        label: new Date(initialDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) 
      };
    }
    return { type: 'today', label: 'Today' };
  });

  useEffect(() => {
    if (initialDate) {
      setDateFilter({ 
        type: 'on', 
        startDate: initialDate, 
        label: new Date(initialDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) 
      });
    }
  }, [initialDate]);

  const getBookingDisplayName = (b: Booking) => {
    switch (b.eventType) {
      case 'Birthday': return b.celebrantName || b.customer.name;
      case 'Corporate': return b.companyName || b.customer.name;
      case 'Venue Book Out': return b.venueBookingName || b.customer.name;
      case 'School': return b.companyName || b.customer.name;
      default: return b.customer.name;
    }
  };

  const getFoodPackage = (booking: Booking) => {
    const addons = booking.addons || booking.proposalData?.addons;
    const items = [];

    if (isBirthdayEvent(booking)) {
        items.push('Kids Meal (2 Slices Pizza, 2 Chicken Tenders, Fries, Juice)');
    } else if (isCorporateEvent(booking) || isSchoolEvent(booking)) {
       if (booking.corporatePackage === 'Full') {
           items.push('Full Package (Pizzas, Nachos, Chicken Tenders, Mozzarella Sticks, Coffee/Tea/Water)');
       }
    }

    if (addons) {
      if (addons.pizzaPlatter) items.push(`${addons.pizzaPlatter}x Pizza Platter`);
      if (addons.nachosPlatter) items.push(`${addons.nachosPlatter}x Nachos Platter`);
      if (addons.wingsPlatter) items.push(`${addons.wingsPlatter}x Wings Platter`);
      if (addons.extraMeal) items.push(`${addons.extraMeal}x Extra Meal`);
      if (addons.vrAndFood) items.push(`${addons.vrAndFood}x VR & Food`);
    }

    return items.length > 0 ? items : null;
  };

  const getEventRoom = (booking: Booking) => {
    if (!booking.timeline) return null;
    const foodItem = booking.timeline.find(t => t.type === 'food');
    if (foodItem && foodItem.resourceId) {
      return foodItem.resourceId.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    }
    return null;
  };

  const getEventRoomTime = (booking: Booking) => {
    if (!booking.timeline || !booking.time) return null;

    const [hours, minutes] = booking.time.split(':').map(Number);
    let currentMinutes = hours * 60 + minutes;
    let lastStartMinutes = currentMinutes;
    
    let foodStartTime = null;
    let foodEndTime = null;

    for (let i = 0; i < booking.timeline.length; i++) {
      const tItem = booking.timeline[i];
      
      let itemIsConcurrent = tItem.isConcurrent;
      if (i === 0) {
        itemIsConcurrent = false;
      } else {
        if (booking.timeline[i - 1].type !== 'activity') {
          itemIsConcurrent = false;
        }
      }

      let startMin, endMin;

      if (itemIsConcurrent) {
        startMin = lastStartMinutes;
        endMin = startMin + tItem.durationMinutes;
      } else {
        startMin = currentMinutes;
        lastStartMinutes = startMin;
        endMin = startMin + tItem.durationMinutes;
      }

      if (tItem.type === 'food') {
        foodStartTime = startMin;
        foodEndTime = endMin;
        break; 
      }

      if (!itemIsConcurrent) {
        currentMinutes = endMin;
      }
    }

    if (foodStartTime !== null && foodEndTime !== null) {
      const formatTime = (totalMins: number) => {
        const h = Math.floor(totalMins / 60) % 24;
        const m = totalMins % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
      };
      return `${formatTime(foodStartTime)} - ${formatTime(foodEndTime)}`;
    }

    return null;
  };

  const isDateMatched = useCallback((targetDateStr: string | undefined): boolean => {
      if (!targetDateStr) return false;
      if (dateFilter.type === 'all') return true;

      const now = new Date();
      const todayStr = getLocalDateStr(now);
      
      let normalised: string;
      if (targetDateStr.includes('T') || targetDateStr.includes('Z') || (targetDateStr.length > 10 && targetDateStr.includes(':'))) {
          const d = new Date(targetDateStr);
          normalised = isNaN(d.getTime()) ? targetDateStr.substring(0, 10) : getLocalDateStr(d);
      } else {
          normalised = targetDateStr.length > 10 ? targetDateStr.substring(0, 10) : targetDateStr;
      }

      switch (dateFilter.type) {
          case 'today':
              return normalised === todayStr;
          case 'tomorrow': {
              const tmr = new Date(now);
              tmr.setDate(tmr.getDate() + 1);
              return normalised === getLocalDateStr(tmr);
          }
          case 'yesterday': {
              const yst = new Date(now);
              yst.setDate(yst.getDate() - 1);
              return normalised === getLocalDateStr(yst);
          }
          case 'on':
              return normalised === dateFilter.startDate;
          case 'between': {
              if (!dateFilter.startDate || !dateFilter.endDate) return true;
              return normalised >= (dateFilter.startDate ?? '') && normalised <= (dateFilter.endDate ?? '');
          }
          case 'next_days': {
              if (!dateFilter.days) return true;
              const future = new Date(now);
              future.setDate(future.getDate() + dateFilter.days);
              const futureStr = getLocalDateStr(future);
              return normalised >= todayStr && normalised <= futureStr;
          }
          case 'last_days': {
              if (!dateFilter.days) return true;
              const past = new Date(now);
              past.setDate(past.getDate() - dateFilter.days);
              const pastStr = getLocalDateStr(past);
              return normalised <= todayStr && normalised >= pastStr;
          }
          default: return true;
      }
  }, [dateFilter]);

  const kitchenBookings = useMemo(() => {
    const relevantBookings = bookings.filter(b => {
      if (!isDateMatched(b.date)) return false;
      if (b.status !== 'confirmed' && b.status !== 'proposal sent') return false;

      const foodPackage = getFoodPackage(b);
      const isCorpOrSchool = isCorporateEvent(b) || isSchoolEvent(b);
      
      // Do not display Corporate/School events without food
      if (isCorpOrSchool && !foodPackage) {
        return false;
      }

      return true;
    });

    // Sort by time
    return relevantBookings.sort((a, b) => {
      const timeA = a.time || '00:00';
      const timeB = b.time || '00:00';
      return timeA.localeCompare(timeB);
    });
  }, [bookings, isDateMatched]);

  return (
    <div className={`min-h-screen bg-[#e8ecf1] flex flex-col h-screen overflow-hidden relative ${className}`}>
      {/* Liquid Glass Background */}
      <BackgroundGradientAnimation containerClassName="absolute inset-0 z-0 pointer-events-none" />

      {/* Header */}
      <div className="border-b border-white/60 bg-white/40 p-4 flex justify-between items-center z-20 relative shadow-[0_4px_30px_rgba(0,0,0,0.03),inset_0_1px_0_rgba(255,255,255,0.8)]">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={onBack || (() => goBack())} className="text-slate-700 hover:bg-white/50 hover:shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition-all rounded-xl">
            <ArrowLeft size={20} /> Back
          </Button>
          <div className="flex items-center gap-3">
             <div className="p-2 bg-gradient-to-br from-white/80 to-white/40 rounded-xl border border-white/80 shadow-[0_4px_15px_rgba(0,0,0,0.05)]">
               <Utensils className="text-slate-700" size={20} />
             </div>
             <h1 className="text-2xl font-display font-bold text-slate-800 drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]">
               Kitchen Display System
             </h1>
          </div>
        </div>

        <DashboardDateFilter filter={dateFilter} onChange={setDateFilter} />
      </div>

      {/* Table Container */}
      <div className="flex-1 overflow-auto p-6 z-10 relative">
        {kitchenBookings.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-400">
            <Utensils size={64} className="mb-6 opacity-30 drop-shadow-[0_2px_10px_rgba(0,0,0,0.1)]" />
            <p className="text-2xl font-display font-medium tracking-wide text-slate-500">No events scheduled</p>
          </div>
        ) : (
          <div className="flex flex-col gap-6 w-full">
            <div className="grid grid-cols-[1.2fr_1.5fr_1.5fr_1.5fr] gap-6 px-8 text-white font-bold uppercase tracking-wider text-xs drop-shadow-md">
              <div>Time & Room</div>
              <div>Event Details</div>
              <div>Food Package</div>
              <div>Notes</div>
            </div>
            
            <div className="flex flex-col gap-8">
              {kitchenBookings.map((booking, index) => {
                const foodPackage = getFoodPackage(booking);
                const hasNotes = booking.specialNotes || booking.corporateNotes;
                const isTentative = booking.status === 'proposal sent';
                const eventRoom = getEventRoom(booking);
                const eventRoomTime = getEventRoomTime(booking);

                const getRowTheme = (idx: number) => {
                  const themes = [
                    // Orange/Pink
                    { 
                      cardBg: 'bg-gradient-to-br from-orange-500/60 via-rose-400/50 to-pink-500/30', 
                      border: 'border-white/30 border-t-white/90 border-l-white/90', 
                      text: 'text-orange-950', 
                      shadow: 'shadow-[0_12px_40px_rgba(249,115,22,0.2),inset_0_8px_16px_rgba(255,255,255,1),inset_0_-4px_12px_rgba(0,0,0,0.1)]' 
                    },
                    // Blue/Cyan
                    { 
                      cardBg: 'bg-gradient-to-br from-blue-500/60 via-cyan-400/50 to-blue-600/30', 
                      border: 'border-white/30 border-t-white/90 border-l-white/90', 
                      text: 'text-blue-950', 
                      shadow: 'shadow-[0_12px_40px_rgba(59,130,246,0.2),inset_0_8px_16px_rgba(255,255,255,1),inset_0_-4px_12px_rgba(0,0,0,0.1)]' 
                    },
                    // White/Silver
                    { 
                      cardBg: 'bg-gradient-to-br from-white/80 via-slate-200/60 to-slate-300/40', 
                      border: 'border-white/40 border-t-white/100 border-l-white/100', 
                      text: 'text-slate-800', 
                      shadow: 'shadow-[0_12px_40px_rgba(148,163,184,0.2),inset_0_8px_16px_rgba(255,255,255,1),inset_0_-4px_12px_rgba(0,0,0,0.1)]' 
                    },
                    // Purple/Blue
                    { 
                      cardBg: 'bg-gradient-to-br from-purple-500/60 via-indigo-400/50 to-blue-500/30', 
                      border: 'border-white/30 border-t-white/90 border-l-white/90', 
                      text: 'text-purple-950', 
                      shadow: 'shadow-[0_12px_40px_rgba(168,85,247,0.2),inset_0_8px_16px_rgba(255,255,255,1),inset_0_-4px_12px_rgba(0,0,0,0.1)]' 
                    },
                    // Amber/Orange
                    { 
                      cardBg: 'bg-gradient-to-br from-amber-500/60 via-yellow-400/50 to-orange-500/30', 
                      border: 'border-white/30 border-t-white/90 border-l-white/90', 
                      text: 'text-amber-950', 
                      shadow: 'shadow-[0_12px_40px_rgba(245,158,11,0.2),inset_0_8px_16px_rgba(255,255,255,1),inset_0_-4px_12px_rgba(0,0,0,0.1)]' 
                    },
                    // Teal/Cyan
                    { 
                      cardBg: 'bg-gradient-to-br from-teal-500/60 via-emerald-400/50 to-cyan-500/30', 
                      border: 'border-white/30 border-t-white/90 border-l-white/90', 
                      text: 'text-teal-950', 
                      shadow: 'shadow-[0_12px_40px_rgba(20,184,166,0.2),inset_0_8px_16px_rgba(255,255,255,1),inset_0_-4px_12px_rgba(0,0,0,0.1)]' 
                    },
                  ];
                  return themes[idx % themes.length];
                };

                const theme = getRowTheme(index);

                return (
                  <div 
                    key={booking.id} 
                    className={`relative grid grid-cols-[1.2fr_1.5fr_1.5fr_1.5fr] gap-6 p-8 rounded-[2.5rem] border-2 ${theme.border} ${theme.cardBg} ${theme.shadow} overflow-hidden transition-all duration-300 hover:scale-[1.01] hover:shadow-[0_20px_60px_rgba(0,0,0,0.25),inset_0_8px_16px_rgba(255,255,255,1),inset_0_-4px_12px_rgba(0,0,0,0.1)] ${isTentative ? 'ring-4 ring-amber-400' : ''}`}
                  >
                     {/* Glossy specular highlight matching the image */}
                     <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.8)_0%,rgba(255,255,255,0.1)_30%,rgba(255,255,255,0)_50%)] pointer-events-none" />
                     
                     {/* Bottom reflection to make it 3D */}
                     <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(255,255,255,0.3)_0%,rgba(255,255,255,0)_20%)] pointer-events-none" />

                     {/* Content columns - using relative z-10 so they sit on top of glossy highlight */}
                     <div className="relative z-10 flex flex-col gap-5">
                        <div className="flex flex-col gap-1.5">
                          <span className="text-slate-600 text-[10px] uppercase tracking-widest font-black pl-1">
                            Event Start Time
                          </span>
                          <span className="flex items-center gap-2 text-slate-800 font-mono font-black bg-white/40 w-max px-5 py-2.5 rounded-2xl border border-white/70 shadow-[0_4px_12px_rgba(0,0,0,0.05),inset_0_1px_2px_rgba(255,255,255,1)] text-lg">
                             <Clock size={18} className={theme.text} /> {booking.time}
                          </span>
                        </div>
                        
                        <div className="pl-1">
                           <span className={`text-slate-600 text-[11px] uppercase tracking-widest font-black flex items-center gap-1.5 mb-1`}>
                             <MapPin size={14} className={theme.text} /> Room
                           </span>
                           <span className={`font-black text-lg drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)] ${theme.text}`}>{eventRoom || 'Not Assigned'}</span>
                           {eventRoomTime && (
                             <div className="mt-2">
                               <span className="block text-slate-600 text-[10px] uppercase tracking-widest font-black mb-0.5">
                                 Expected in Room
                               </span>
                               <span className="block text-slate-700 text-sm font-bold tracking-wide">{eventRoomTime}</span>
                             </div>
                           )}
                        </div>
                     </div>
                     
                     <div className="relative z-10 flex flex-col gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className={`font-display font-black text-3xl tracking-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)] ${theme.text}`} title={getBookingDisplayName(booking)}>
                            {getBookingDisplayName(booking)}
                          </h3>
                          {isTentative && (
                            <span className="bg-amber-100 text-amber-700 border border-amber-200 text-xs font-bold uppercase px-3 py-1 rounded-xl shadow-sm">
                              Tentative
                            </span>
                          )}
                        </div>
                        
                        <div className="flex items-center gap-3 mt-2">
                          <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-black bg-white/40 text-slate-800 border border-white/70 shadow-[0_4px_12px_rgba(0,0,0,0.05),inset_0_1px_2px_rgba(255,255,255,1)] uppercase tracking-wider">
                            {booking.eventType}
                          </span>
                          
                          <div className={`inline-flex items-center gap-2 bg-white/30 px-4 py-2 rounded-2xl border border-white/60 shadow-sm`}>
                             <Users size={16} className={theme.text} />
                             <span className={`font-black text-sm ${theme.text}`}>{booking.groupSize} Pax</span>
                          </div>
                        </div>
                     </div>
                     
                     <div className="relative z-10 flex flex-col">
                        <span className={`font-black text-[11px] flex items-center gap-2 mb-3 uppercase tracking-widest ${theme.text}`}>
                          <Pizza size={16} /> Package
                        </span>
                        {foodPackage ? (
                          <ul className="space-y-2.5">
                            {foodPackage.map((item, idx) => (
                              <li key={idx} className="text-slate-800 text-sm font-bold flex items-start gap-3 leading-relaxed drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]">
                                <span className={`${theme.text} font-black mt-0.5`}>•</span> <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="h-full flex items-center pt-2">
                            <p className="text-slate-500 text-sm italic font-bold">No food package</p>
                          </div>
                        )}
                     </div>
                     
                     <div className="relative z-10 flex flex-col">
                        {hasNotes ? (
                          <>
                            <span className={`font-black text-[11px] flex items-center gap-2 mb-3 uppercase tracking-widest ${theme.text}`}>
                              <Info size={16} /> Request Notes
                            </span>
                            <p className="text-black text-[17px] whitespace-pre-wrap leading-relaxed font-bold drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]">
                              {booking.specialNotes || booking.corporateNotes}
                            </p>
                          </>
                        ) : (
                          <div className="h-full flex items-center justify-center opacity-60">
                            <span className="text-black text-sm italic font-bold">No special notes</span>
                          </div>
                        )}
                     </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
