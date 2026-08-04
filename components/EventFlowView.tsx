
import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../store';
import { Button } from './ui/Button';
import { ArrowLeft, Calendar, Clock } from 'lucide-react';
import { TimelineItem } from '../types';
import { isBirthdayEvent, isCorporateEvent, isSchoolEvent } from '../store/shared';
import { ShootingStars } from './ui/shooting-stars';
import { StarsBackground } from './ui/stars-background';

// Constants for grid calculation
const DEFAULT_START_HOUR = 9; // Default 9:00 AM (used if no bookings)
const END_HOUR = 23;   // 11:00 PM
const PIXELS_PER_HOUR = 144; // Height of one hour slot (20% larger)
const HEADER_HEIGHT = 40; // Height of the sticky column headers
const GRID_TOP_PADDING = 20; // Padding to ensure first time label isn't cut off

// Updated Resource Styling for better visibility
const BASE_RESOURCES = [
  { id: 'track', label: 'Gaming Arena', color: 'border-l-4 border-l-neon-blue bg-neon-blue/20 text-blue-100 shadow-[0_0_15px_rgba(0,243,255,0.1)] hover:bg-neon-blue/30' },
  { id: 'arena', label: 'Titanic Arena (20 pax)', color: 'border-l-4 border-l-neon-pink bg-neon-pink/20 text-pink-100 shadow-[0_0_15px_rgba(255,0,255,0.1)] hover:bg-neon-pink/30' },
  { id: 'vr-arena', label: 'VR Arena (10 pax)', color: 'border-l-4 border-l-green-500 bg-green-500/20 text-green-100 shadow-[0_0_15px_rgba(34,197,94,0.1)] hover:bg-green-500/30' },
  { id: 'party-room-1', label: 'Party Room 1', color: 'border-l-4 border-l-purple-500 bg-purple-500/20 text-purple-100 shadow-[0_0_15px_rgba(168,85,247,0.1)] hover:bg-purple-500/30' },
  { id: 'party-room-2', label: 'Party Room 2', color: 'border-l-4 border-l-yellow-500 bg-yellow-500/20 text-yellow-100 shadow-[0_0_15px_rgba(234,179,8,0.1)] hover:bg-yellow-500/30' },
];

interface EventFlowViewProps {
  initialDate?: string;
  onBack?: () => void;
  className?: string;
}

// Helper to extract specific pax count for a session
const getPaxCount = (title: string, description: string | undefined, totalGroupSize: number): number => {
  let pax = totalGroupSize;

  // Try to find specific squad size in description (e.g., "Squad 1 on Track (10 pax)")
  const descMatch = description?.match(/(\d+)\s*(pax|guests)/i);
  // Try to find specific squad size in original title
  const titleMatch = title.match(/(\d+)\s*(pax|guests)/i);

  if (descMatch) {
    pax = parseInt(descMatch[1]);
  } else if (titleMatch) {
    pax = parseInt(titleMatch[1]);
  }

  return pax;
};

export const EventFlowView: React.FC<EventFlowViewProps> = ({ initialDate, onBack, className = '' }) => {
  const { bookings, setView, selectBooking, goBack } = useStore();
  const [selectedDate, setSelectedDate] = useState<string>(initialDate || new Date().toISOString().split('T')[0]);

  // Update selected date if initialDate changes
  useEffect(() => {
    if (initialDate) {
      setSelectedDate(initialDate);
    }
  }, [initialDate]);

  const dynamicStartHour = useMemo(() => {
    const relevantBookings = bookings.filter(b => b.date === selectedDate && (b.status === 'confirmed' || b.status === 'proposal sent'));
    if (relevantBookings.length === 0) return DEFAULT_START_HOUR;

    let earliestMinute = 24 * 60;

    relevantBookings.forEach(booking => {
      const timeParts = (booking.time || '09:00').split(':');
      let currentMinutes = parseInt(timeParts[0] || '9') * 60 + parseInt(timeParts[1] || '0');
      if (!isNaN(currentMinutes)) {
        earliestMinute = Math.min(earliestMinute, currentMinutes);
      }
    });

    const earliestHour = Math.floor(earliestMinute / 60);
    return Math.max(0, earliestHour);
  }, [bookings, selectedDate]);

  // Generate grid lines configuration
  const { gridLines, totalHeight } = useMemo(() => {
    const lines = [];
    const totalMinutes = (END_HOUR - dynamicStartHour) * 60;

    for (let i = 0; i <= totalMinutes; i += 30) {
      const isHour = i % 60 === 0;
      const hourVal = dynamicStartHour + Math.floor(i / 60);
      const timeLabel = `${hourVal.toString().padStart(2, '0')}:00`;

      lines.push({
        offset: i,
        top: (i / 60) * PIXELS_PER_HOUR,
        isHour,
        timeLabel: isHour ? timeLabel : null
      });
    }

    return {
      gridLines: lines,
      totalHeight: (totalMinutes / 60) * PIXELS_PER_HOUR
    };
  }, [dynamicStartHour]);

  // Filter bookings and flatten into timeline items
  const { eventItems, RESOURCES } = useMemo(() => {
    const relevantBookings = bookings.filter(b => b.date === selectedDate && (b.status === 'confirmed' || b.status === 'proposal sent'));
    const items: Array<{
      bookingId: string;
      item: TimelineItem;
      columnId: string;
      top: number;
      height: number;
      startMin: number;
      endMin: number;
      startTime: string;
      activityName: string;
      bookingName: string;
      pax: number;
      colorClass: string;
      isBuffer: boolean;
      width: number;
      left: number;
      htAddonCount?: number;
      isTentative: boolean;
    }> = [];

    // Use base resources directly (single VR Arena column)
    const activeResources = BASE_RESOURCES;

    relevantBookings.forEach(booking => {
      const timeParts = (booking.time || '09:00').split(':');
      let currentMinutes = parseInt(timeParts[0] || '9') * 60 + parseInt(timeParts[1] || '0');
      if (isNaN(currentMinutes)) currentMinutes = 9 * 60; // Fallback to 9:00 AM
      let lastStartMinutes = currentMinutes; // Track previous item start for concurrency



      // Handle bookings with empty timeline (Fallback)
      let timelineToUse = (booking.timeline && booking.timeline.length > 0) ? booking.timeline : [
        {
          id: 'fallback-1',
          title: booking.experience,
          durationMinutes: 120, // Default 2 hours
          type: 'activity',
          resourceId: booking.experience === 'Chaos Karts' ? 'track' : 'arena'
        } as TimelineItem
      ];

      // Show all timeline items including addon blocks

      timelineToUse.forEach((tItem, index) => {
        const isBufferItem = tItem.type === 'other' || tItem.title.toLowerCase().includes('reset') || tItem.title.toLowerCase().includes('buffer');
        
        let itemIsConcurrent = tItem.isConcurrent;
        if (index === 0) {
          itemIsConcurrent = false;
        } else {
          if (timelineToUse[index - 1].type !== 'activity') {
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

        // Calculate minutes from start of day (dynamic)
        const dayStartMin = dynamicStartHour * 60;
        const offsetMin = startMin - dayStartMin;

        // Calculate Position
        const top = (offsetMin / 60) * PIXELS_PER_HOUR;
        const height = (tItem.durationMinutes / 60) * PIXELS_PER_HOUR;

        // Determine Resource Column
        let resourceId = tItem.resourceId;

        // --- RESOURCE MAPPING LOGIC ---
        const lowerTitle = tItem.title.toLowerCase();

        // 1. Force explicit logic for specific items
        if (lowerTitle.includes('pac-man') || lowerTitle.includes('pacman')) {
          resourceId = 'track';
        } else if (tItem.type === 'food' || lowerTitle.includes('food') || lowerTitle.includes('celebration') || lowerTitle.includes('drinks') || lowerTitle.includes('corporate room')) {
          // Keep titanic-room and vr-room assignments (large group overflow into arenas)
          resourceId = (resourceId === 'titanic-room' || resourceId === 'vr-room') 
            ? resourceId 
            : resourceId?.includes('party-room') ? resourceId : 'party-room-1';
        }

        // 2. Map specific arena IDs to visual columns
        if (resourceId === 'arena-1') resourceId = 'arena'; // Titanic Arena
        if (resourceId === 'arena-2') resourceId = 'vr-arena'; // VR Arena
        if (resourceId === 'titanic-room') resourceId = 'arena'; // Titanic Room → Titanic Arena column
        if (resourceId === 'vr-room') resourceId = 'vr-arena'; // VR Room → VR Arena column

        // 3. Fallback Inference if still missing
        if (!resourceId) {
          if (lowerTitle.includes('karts') || lowerTitle.includes('kartin')) resourceId = 'track';
          else if (lowerTitle.includes('tag') || lowerTitle.includes('arena')) resourceId = 'arena';
          else if (lowerTitle.includes('room')) resourceId = 'party-room-1';
        }

        // Determine target column IDs
        let targetColumnIds: string[] = [];
        if (resourceId === 'all') {
          targetColumnIds = activeResources.map(r => r.id);
        } else if (resourceId === 'party-room-full') {
          targetColumnIds = ['party-room-1', 'party-room-2'];
        } else if (resourceId) {
          targetColumnIds = [resourceId];
        }

        // Only add if it maps to one of our columns
        targetColumnIds.forEach(targetColId => {
          const matchingResource = activeResources.find(r => r.id === targetColId);

          if (matchingResource) {
          const h = Math.floor(startMin / 60);
          const m = startMin % 60;
          const timeStr = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;

          let bookingName = booking.customer.name;
          if (booking.eventType === 'Venue Book Out' && booking.venueBookingName) {
            bookingName = booking.venueBookingName;
          } else if (isBirthdayEvent(booking) && booking.celebrantName) {
            bookingName = booking.celebrantName;
          } else if ((isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.companyName) {
            bookingName = booking.companyName;
          }
          const pax = getPaxCount(tItem.title, tItem.description, booking.groupSize);

          const isBuffer = tItem.type === 'other' || tItem.title.includes('Reset') || tItem.title.includes('Buffer');

          const colorClass = isBuffer
            ? 'bg-[#1a1a24] border-l-4 border-gray-600 border-dashed text-gray-400 opacity-90'
            : (tItem.title.toLowerCase().includes('pac-man') || tItem.title.toLowerCase().includes('pacman'))
              ? 'bg-cover bg-center border border-white/20 text-white shadow-lg'
              : (tItem.title.toLowerCase().includes('chaos') || tItem.title.toLowerCase().includes('extra kartin'))
                ? 'bg-cover bg-center border border-white/20 text-white shadow-lg'
                : (tItem.title.toLowerCase().includes('hyper tag') || tItem.title.toLowerCase().includes('vr arena'))
                  ? 'bg-[url("/assets/t1.png")] bg-cover bg-center border border-white/20 text-white shadow-lg'
                  : tItem.type === 'food'
                    ? 'bg-[url("/assets/party.png")] bg-cover bg-center border border-white/20 text-white shadow-lg'
                    : matchingResource.color;

          // Determine Hyper Tag addon count for this block
          const isHyperTagBlock = tItem.title.toLowerCase().includes('hyper tag');
          const htAddonCount = isHyperTagBlock ? (booking.addons?.hyperTagSession || 0) : 0;
          
          const isTentative = booking.status === 'proposal sent';

          if (!isBuffer) {
            items.push({
              bookingId: booking.id,
              item: tItem,
              columnId: targetColId,
              top,
              height,
              startMin,
              endMin,
              startTime: timeStr,
              activityName: tItem.title,
              bookingName: bookingName,
              pax: pax,
              colorClass,
              isBuffer,
              width: 100,
              left: 0,
              htAddonCount,
              isTentative,
            });
          }
          }
        });

        const isBufferItemAfter = tItem.type === 'other' || tItem.title.toLowerCase().includes('reset') || tItem.title.toLowerCase().includes('buffer');
        
        if (!itemIsConcurrent) {
          currentMinutes = endMin;
        } else {
          currentMinutes = Math.max(currentMinutes, endMin);
        }
      });
    });

    // --- OVERLAP DETECTION ALGORITHM ---
    // Process each column separately
    activeResources.forEach(resource => {
      const colItems = items.filter(i => i.columnId === resource.id);
      if (colItems.length === 0) return;

      // Sort items by start time then end time
      colItems.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

      // Find groups of overlapping items
      let currentGroup: typeof colItems = [];
      let groupEnd = -1;

      const groups: Array<typeof colItems> = [];

      colItems.forEach(item => {
        if (item.startMin < groupEnd) {
          // Overlaps with current group
          currentGroup.push(item);
          groupEnd = Math.max(groupEnd, item.endMin);
        } else {
          // New group
          if (currentGroup.length > 0) groups.push(currentGroup);
          currentGroup = [item];
          groupEnd = item.endMin;
        }
      });
      if (currentGroup.length > 0) groups.push(currentGroup);

      // For each group, calculate optimal width and position
      groups.forEach(group => {
        if (group.length === 1) {
          group[0].width = 100;
          group[0].left = 0;
          return;
        }

        // Pack items into columns
        const columns: Array<number> = []; // holds the end limit of each column
        
        group.forEach(item => {
           let placed = false;
           for (let i = 0; i < columns.length; i++) {
              if (item.startMin >= columns[i]) {
                 columns[i] = item.endMin;
                 (item as any)._col = i;
                 placed = true;
                 break;
              }
           }
           if (!placed) {
              (item as any)._col = columns.length;
              columns.push(item.endMin);
           }
        });

        const width = 100 / columns.length;
        group.forEach((item) => {
          item.width = width;
          item.left = (item as any)._col * width;
        });
      });
    });

    return { eventItems: items, RESOURCES: activeResources };
  }, [bookings, selectedDate, dynamicStartHour]);

  // Total container height (Header + Grid + Bottom Buffer)
  const fullContentHeight = totalHeight + HEADER_HEIGHT + GRID_TOP_PADDING + 40;

  return (
    <div className={`min-h-screen bg-neon-dark flex flex-col h-screen overflow-hidden relative ${className}`}>

      {/* Background Effects */}
      <div className="absolute inset-0 z-0">
        <ShootingStars />
        <StarsBackground />
      </div>

      {/* Header */}
      <div className="border-b border-white/10 bg-transparent p-4 flex justify-between items-center z-20 relative shadow-[0_4px_30px_rgba(0,0,0,0.1)]">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={onBack || (() => goBack())}>
            <ArrowLeft size={20} /> Back
          </Button>
          <h1 className="text-2xl font-display font-bold text-white">Event Flow</h1>
        </div>

        <div className="flex items-center gap-2 bg-black/30 backdrop-blur-md p-1.5 rounded-lg border border-white/10">
          <Calendar size={18} className="text-neon-blue ml-2" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-transparent text-white text-sm outline-none px-2 py-1 font-medium"
          />
        </div>
      </div>

      {/* Grid Container */}
      <div className="flex-1 overflow-auto relative flex z-10 bg-transparent">

        <div className="flex min-w-full" style={{ height: fullContentHeight }}>
          {/* Time Axis Column */}
          <div className="sticky left-0 z-30 w-16 bg-neon-dark border-r border-white/10 flex-shrink-0 h-full relative overflow-hidden">
            {/* Embedded Star Effects to mask scrolling content */}
            <div className="absolute inset-0 z-0 pointer-events-none">
              <ShootingStars />
              <StarsBackground />
            </div>

            {/* Spacer for sticky header alignment */}
            <div className="h-[40px] sticky top-0 bg-neon-dark border-b border-white/10 z-40 relative">
              <div className="absolute inset-0 z-0 pointer-events-none">
                <ShootingStars />
                <StarsBackground />
              </div>
            </div>

            {/* Time Labels */}
            <div className="relative w-full z-10" style={{ marginTop: GRID_TOP_PADDING }}>
              {gridLines.map((line) => (
                <div
                  key={line.offset}
                  className="absolute w-full flex items-center justify-end pr-2 transform -translate-y-1/2"
                  style={{ top: line.top }}
                >
                  {line.isHour ? (
                    <span className="text-xs font-mono font-medium text-gray-400">
                      {line.timeLabel}
                    </span>
                  ) : (
                    <span className="text-[10px] text-gray-700 font-mono">
                      -
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Resources Grid */}
          <div className="flex flex-1 min-w-[1000px] relative h-full">

            {/* Horizontal Grid Lines Layer */}
            <div className="absolute inset-0 pointer-events-none z-0">
              {/* Offset for header plus padding */}
              <div style={{ marginTop: HEADER_HEIGHT + GRID_TOP_PADDING, position: 'relative' }}>
                {gridLines.map((line) => (
                  <div
                    key={line.offset}
                    className={`absolute w-full border-t ${line.isHour ? 'border-gray-800' : 'border-gray-800/30 border-dashed'}`}
                    style={{ top: line.top }}
                  />
                ))}
              </div>
            </div>

            {/* Columns */}
            {RESOURCES.map(resource => (
              <div key={resource.id} className="flex-1 border-r border-gray-800 relative min-w-[200px] h-full">
                {/* Column Header */}
                <div className="sticky top-0 z-20 bg-neon-dark border-b border-white/10 p-2 text-center h-[40px] flex items-center justify-center shadow-sm overflow-hidden">
                  <div className="absolute inset-0 z-0 pointer-events-none">
                    <ShootingStars />
                    <StarsBackground />
                  </div>
                  <span 
                    className="relative z-10 text-xs font-bold uppercase tracking-wider truncate px-2"
                    style={{
                      color: resource.id.includes('track') ? '#32D74B' : // Secondary (Green)
                             resource.id === 'arena' ? '#007AFF' :     // Primary (Blue)
                             resource.id === 'vr-arena' ? '#FFE66D' :  // Yellow
                             resource.id === 'party-room-1' ? '#BF5AF2' : // Purple
                             resource.id === 'party-room-2' ? '#FF8C42' : // Orange
                             '#007AFF'
                    }}
                  >
                    {resource.label}
                  </span>
                </div>

                {/* Events Layer */}
                <div className="relative w-full" style={{ marginTop: GRID_TOP_PADDING }}>
                  {eventItems
                    .filter(e => e.columnId === resource.id)
                    .map((e, idx) => {
                      const isFood = e.item.type === 'food' || e.activityName?.toLowerCase().includes('food') || e.activityName?.toLowerCase().includes('celebration');
                      return (
                      <div
                        key={`${e.bookingId}-${e.item.id}-${idx}`}
                        onClick={() => !onBack && selectBooking(e.bookingId)}
                        className={`absolute rounded cursor-pointer transition-all overflow-hidden group z-10 ${e.colorClass} hover:z-20 hover:scale-[1.02] shadow-sm ${e.isTentative ? 'opacity-85 border-2 border-dashed border-yellow-400' : 'border-t-0 border-b-0 border-r-0'}`}
                        style={{
                          top: e.top,
                          height: Math.max(e.height - 2, 20),
                          left: `${e.left}%`,
                          width: `${e.width - 1}%`,
                          ...((e.activityName?.toLowerCase().includes('pac-man') || e.activityName?.toLowerCase().includes('pacman')) ? { backgroundImage: 'url("/assets/pmbl.jpg")' } :
                             (e.activityName?.toLowerCase().includes('chaos') || e.activityName?.toLowerCase().includes('extra kartin')) ? { backgroundImage: 'url("/assets/track5.png")' } : {})
                        }}
                      >
                        <div className="p-1 px-2 h-full flex flex-col justify-start overflow-hidden relative">
                          <div className={`flex ${isFood ? 'justify-center items-center h-full w-full' : 'justify-between items-start'} gap-1`}>
                            <div className={`flex flex-col overflow-hidden ${isFood ? 'items-center text-center' : ''}`}>
                              <div className={`leading-tight drop-shadow-md truncate ${e.isBuffer ? 'font-bold text-gray-500 text-[10px] tracking-widest' : isFood ? 'font-extrabold text-[14px] md:text-[15px] text-white' : 'font-bold text-[11px] md:text-xs text-white'}`}>
                                {e.activityName}
                                {e.htAddonCount && e.htAddonCount > 0 ? (
                                  <span className="ml-1 inline-flex items-center justify-center bg-neon-pink text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full shadow-[0_0_10px_rgba(255,0,255,0.5)]">
                                    +{e.htAddonCount}
                                  </span>
                                ) : null}
                              </div>
                              {!e.isBuffer && (
                                <div className={`${isFood ? 'text-[12.5px] font-extrabold justify-center' : 'text-[10px] font-bold'} text-white/80 truncate flex items-center flex-wrap gap-1`}>
                                  <span>{e.bookingName} ({e.pax} pax)</span>
                                  {e.isTentative && (
                                    <span className="text-[8px] uppercase tracking-widest bg-yellow-500/20 text-yellow-400 border border-yellow-500/50 px-1 rounded">Tentative</span>
                                  )}
                                </div>
                              )}
                            </div>
                            {e.width > 25 && !e.isBuffer && (
                              <div className={`${isFood ? 'absolute top-2 right-2 text-[11px] font-black' : 'text-[9px] font-bold'} font-mono text-white/90 bg-black/40 px-1 rounded flex-shrink-0 z-10`}>
                                {e.startTime}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )})}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
