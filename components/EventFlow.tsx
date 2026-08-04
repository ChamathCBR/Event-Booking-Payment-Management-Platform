import React from 'react';
import { Clock, Activity, Split } from 'lucide-react';
import { NoiseBackground } from './ui/noise-background';
import { BackgroundBeams } from './ui/background-beams';

interface EventFlowProps {
  timeline: any[];
  time: string;
  minimal?: boolean;
  disableBeams?: boolean;
  onEditTimeline?: () => void;
  booking?: any;
}

export const EventFlow: React.FC<EventFlowProps> = ({ timeline, time, minimal = false, disableBeams = false, onEditTimeline, booking }) => {

  let currentTime = 0;
  let lastStartTime = 0;
  
  const timelineWithTimes = timeline.map((item, index) => {
    const itemIsConcurrent = item.isConcurrent;

    let startTime = currentTime;
    if (itemIsConcurrent) {
      startTime = lastStartTime;
    } else {
      lastStartTime = currentTime;
    }
    
    if (!itemIsConcurrent) {
      currentTime += item.durationMinutes;
    } else {
      currentTime = Math.max(currentTime, startTime + item.durationMinutes);
    }
    return { ...item, startTime };
  });

  const addMinutes = (timeStr: string | undefined, minutes: number): string => {
    const effectiveTime = timeStr || '10:00';
    const parts = effectiveTime.split(':');
    if (parts.length < 2) return `+${minutes}m`;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (isNaN(h) || isNaN(m)) return `+${minutes}m`;
    const date = new Date();
    date.setHours(h, m, 0, 0);
    date.setMinutes(date.getMinutes() + minutes);
    return date.toLocaleTimeString('en-US', { 
      hour12: false, 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  const getItemColor = (item: any) => {
    if (item.type === 'arrival') return '#00E5FF';
    if (item.type === 'food' || item.resourceId?.includes('room')) return '#39FF14';
    if (item.resourceId === 'arena' || item.title?.includes('Hyper Tag')) return '#00E5FF';
    if (item.type === 'activity' || item.resourceId === 'track') return '#FF00FF';
    return '#6B7280';
  };

  const totalDuration = currentTime;
  const isHyperTagEvent = booking && (booking.experience === 'Hyper Tag') && (booking.eventType === 'Birthday' || booking.eventType === 'Corporate');


  // Check if timeline has both Titanic (arena-1) and VR Arena (arena-2) items
  // Also check for titanic-room and vr-room (large group party/meeting room overflows)
  // Exclude buffer/reset items — only real activities should trigger dual-arena layout
  const activityItems = timelineWithTimes.filter(item => {
    const t = (item.title || '').toLowerCase();
    return !t.includes('buffer') && !t.includes('reset') && item.type !== 'other';
  });
  const hasArena1Items = activityItems.some(item => item.resourceId === 'arena-1' || item.resourceId === 'arena' || item.resourceId === 'titanic-room');
  const hasArena2Items = activityItems.some(item => item.resourceId === 'arena-2' || item.resourceId === 'vr-arena' || item.resourceId === 'vr-room');
  const hasBothArenas = hasArena1Items && hasArena2Items;

  const baseResources = isHyperTagEvent ? ['Arrival', 'VR Arena', 'Private Room'] : ['Arrival', 'Immersive Arena', 'VR Arena', 'Private Room'];
  const resources = hasBothArenas && !isHyperTagEvent
    ? ['Arrival', 'Immersive Arena', 'VR Arena', 'VR Arena 2', 'Private Room']
    : hasBothArenas && isHyperTagEvent
      ? ['Arrival', 'VR Arena', 'VR Arena 2', 'Private Room']
      : baseResources;

  const resourceMap: Record<string, string> = {
    'track': 'Immersive Arena',
    'arena': 'VR Arena',
    'arena-1': 'VR Arena',
    'vr-arena': hasBothArenas ? 'VR Arena 2' : 'VR Arena',
    'VR Arena': 'VR Arena',
    'arena-2': hasBothArenas ? 'VR Arena 2' : 'VR Arena',
    'titanic-room': 'VR Arena',       // Titanic Room → VR Arena lane
    'vr-room': hasBothArenas ? 'VR Arena 2' : 'VR Arena', // VR Room → VR Arena 2 lane
    'party-room-1': 'Private Room',
    'party-room-2': 'Private Room',
    'party-room-full': 'Private Room'
  };

  const heading = (
    <div className="relative z-10 p-4 sm:p-6 bg-[#11131A] ring-1 ring-inset ring-white/10 flex justify-between items-center">
       <h2 className="text-xl font-display font-bold text-white uppercase flex items-center gap-2">
          <Activity size={20} className="text-[#FF00FF] shrink-0" /> EVENT FLOW
       </h2>
       {onEditTimeline && (
         <NoiseBackground
           containerClassName="w-fit p-[2px] rounded-full shrink-0"
           gradientColors={["#facc15", "#eab308", "#ca8a04"]}
         >
           <button
             className="h-8 cursor-pointer rounded-full bg-gray-950 px-4 py-1 text-yellow-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-xs font-medium hover:bg-gray-900 border border-transparent"
             onClick={onEditTimeline}
           >
             <Split size={14} className="rotate-90" /> Edit Timeline
           </button>
         </NoiseBackground>
       )}
    </div>
  );

  const desktopGanttContent = (
    <div className="relative overflow-hidden p-4 sm:p-6 overflow-x-auto custom-scrollbar bg-[#11131A] flex-1">
      {!disableBeams && <BackgroundBeams className="opacity-100 mix-blend-screen mix-blend-plus-lighter" />}
      <div className="relative z-10 w-full min-w-[600px] mx-auto">
        <div className="space-y-4">
          <div className="relative bg-gray-950/50 rounded-xl border border-gray-800/50 overflow-x-auto custom-scrollbar">
            <div className="min-w-[600px] p-4 pt-8 relative">
              <div className="absolute top-0 left-24 right-4 h-full pointer-events-none">
              {(() => {
                const steps = [];
                for (let i = 0; i <= totalDuration; i += 30) steps.push(i);
                return steps.map((mins) => (
                  <div 
                    key={mins} 
                    className="absolute top-0 h-full border-l border-gray-800/30 flex flex-col pt-2 items-start pl-1"
                    style={{ left: `${(mins / totalDuration) * 100}%` }}
                  >
                    <span className={`text-[10px] text-gray-600 font-mono ${mins === totalDuration ? 'transform -translate-x-[calc(100%+8px)]' : ''}`}>
                      {addMinutes(time, mins)}
                    </span>
                  </div>
                ));
              })()}
              </div>

              <div className="space-y-6 relative z-10 w-full">
                {resources.map((resource) => (
                  <div key={resource} className="flex items-center gap-4 h-[72px]">
                    <div className="w-16 text-right">
                      <span className="text-[11.5px] uppercase font-bold text-gray-500 tracking-tighter">{resource}</span>
                    </div>
                    <div className="flex-1 h-full relative bg-gray-900/30 rounded-md">
                      {timelineWithTimes
                        .filter(item => {
                        let effectiveResource = item.resourceId;
                        const t = (item.title || '').toLowerCase();
                        
                        // Force explicit mapping
                        if (item.type === 'food' || t.includes('food') || t.includes('celebration') || t.includes('drinks') || t.includes('corporate room')) {
                          // Keep titanic-room and vr-room assignments (large group overflow)
                          effectiveResource = (effectiveResource === 'titanic-room' || effectiveResource === 'vr-room') 
                            ? effectiveResource 
                            : effectiveResource?.includes('party-room') ? effectiveResource : 'party-room-1';
                        } else if (t.includes('pac-man') || t.includes('pacman')) {
                          effectiveResource = 'track';
                        }
                        
                        if (!effectiveResource) {
                          if (t.includes('karts') || t.includes('kartin')) effectiveResource = 'track';
                          else if (t.includes('tag') || t.includes('arena')) effectiveResource = 'arena';
                          else if (t.includes('room')) effectiveResource = 'party-room-1';
                        }
                        if (effectiveResource === 'all') return true;
                        return (resourceMap[effectiveResource || ''] || 'Arrival') === resource;
                        })
                        .filter(item => {
                          const title = (item.title || "").toLowerCase();
                          return !title.includes("buffer") && !title.includes("reset");
                        })
                        .map(item => (
                          <div
                            key={item.id}
                            className={`absolute top-1 bottom-1 rounded shadow-sm flex items-center justify-center px-2 transition-all group/item overflow-hidden ${
                              (item.title?.toLowerCase().includes('pac-man') || item.title?.toLowerCase().includes('pacman')) ? 'bg-cover bg-center border border-white/20' :
                              (item.title?.toLowerCase().includes('chaos') || item.title?.toLowerCase().includes('extra kartin') || item.title?.toLowerCase().includes('extra group race') || item.title?.toLowerCase().includes('extra race')) ? 'bg-cover bg-center border border-white/20 text-white shadow-lg' :
                              (item.title?.toLowerCase().includes('hyper tag') || item.title?.toLowerCase().includes('vr arena')) ? 'bg-[url("/assets/t1.png")] bg-cover bg-center border border-white/20' :
                              item.type === 'activity' ? 'bg-neon-pink/30 border border-neon-pink/40' :
                              item.type === 'food' ? 'bg-[url("/assets/party.png")] bg-cover bg-center border border-white/20' :
                              item.type === 'arrival' ? 'bg-[url("/assets/reg.png")] bg-cover bg-center border border-white/20' :
                              'bg-gray-500/20 border border-gray-500/30'
                            }`}
                            style={{
                              left: `${(item.startTime / totalDuration) * 100}%`,
                              width: `${(item.durationMinutes / totalDuration) * 100}%`,
                              ...( (item.title?.toLowerCase().includes('pac-man') || item.title?.toLowerCase().includes('pacman')) ? { backgroundImage: 'url("/assets/pmbl.jpg")' } : 
                                   (item.title?.toLowerCase().includes('chaos') || item.title?.toLowerCase().includes('extra kartin') || item.title?.toLowerCase().includes('extra group race') || item.title?.toLowerCase().includes('extra race')) ? { backgroundImage: 'url("/assets/track5.png")' } : {} )
                            }}
                            title={`${item.title} (${addMinutes(time, item.startTime)} - ${addMinutes(time, item.startTime + item.durationMinutes)})`}
                          >
                            <div className="flex flex-col items-center justify-center gap-0.5">
                              <span className="text-[10px] font-bold uppercase tracking-tighter drop-shadow-md text-center leading-tight text-white">
                                {item.title === 'Hyper Tag Gaming' ? 'Hyper Tag VR' : 
                                 (item.title === 'Food, Cake & Celebration' || item.title === 'Food & Celebrations' || item.title === 'Food & Drinks in the Private Room' || item.title === 'Meeting/Private Room' || item.title === 'Meeting / Private Room') ? 
                                    ((booking?.eventType === 'Corporate' ? 'Meeting / Private Room' : 'Food & Celebrations') + (item.resourceId === 'titanic-room' ? ' (Titanic Arena)' : item.resourceId === 'vr-room' ? ' (VR Room 2)' : '')) : 
                                 item.title === 'Registration & Briefing' ? 'Registration' :
                                 item.title}
                              </span>
                              {(() => {
                                const isAddon = item.id?.startsWith('extra-');
                                const isExtraHyperTag = item.id?.startsWith('extra-hyper-tag-');
                                if (isExtraHyperTag && booking?.groupSize) {
                                  return (
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-white/70 drop-shadow-md">
                                      {booking.groupSize} pax
                                    </span>
                                  );
                                }
                                if (isAddon) return null;
                                const paxMatch = item.description?.match(/(\d+)\s*pax/);
                                return paxMatch ? (
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/70 drop-shadow-md">
                                    {paxMatch[1]} pax
                                  </span>
                                ) : null;
                              })()}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const mobileFilteredTimeline = timelineWithTimes.filter(item => {
      const title = (item.title || "").toLowerCase();
      return !title.includes("buffer") && !title.includes("reset");
  });

  const mobileGroupedTimeline = React.useMemo(() => {
    const groups: { startTime: number, durationMinutes: number, items: any[] }[] = [];
    mobileFilteredTimeline.forEach(item => {
      let group = groups.find(g => g.startTime === item.startTime);
      if (!group) {
        group = { startTime: item.startTime, durationMinutes: item.durationMinutes, items: [] };
        groups.push(group);
      }
      group.items.push(item);
      if (item.durationMinutes > group.durationMinutes) {
        group.durationMinutes = item.durationMinutes;
      }
    });
    return groups.sort((a, b) => a.startTime - b.startTime);
  }, [mobileFilteredTimeline]);

  const mobileTimelineContent = (
    <div className="p-4 sm:p-6 relative overflow-hidden flex flex-col bg-[#11131A] flex-1">
      {!disableBeams && <BackgroundBeams className="opacity-100 mix-blend-screen mix-blend-plus-lighter" />}
      <div className="flex flex-col w-full relative z-10 pl-2">
        {mobileGroupedTimeline.map((group, index, filteredArray) => {
          const color = getItemColor(group.items[0]);
          const nextGroup = filteredArray[index + 1];
          const nextColor = nextGroup ? getItemColor(nextGroup.items[0]) : color;
          
          return (
            <div key={group.startTime} className="relative flex gap-5 min-h-[80px]">
              {/* Timeline vertical line + dot */}
              <div className="flex flex-col items-center relative w-3 shrink-0">
                <div 
                  className="w-3 h-3 rounded-full mt-1.5 z-10 shrink-0" 
                  style={{ 
                    backgroundColor: color,
                    boxShadow: `0 0 10px ${color}`
                  }} 
                />
                {index !== mobileGroupedTimeline.length - 1 && (
                  <div 
                    className="w-[2px] absolute top-4 bottom-[-1.5rem] z-0" 
                    style={{
                      background: `linear-gradient(to bottom, ${color}, ${nextColor})`
                    }} 
                  />
                )}
              </div>
              
              {/* Content */}
              <div className="pb-8 pt-0 flex-1">
                <div className="text-sm font-bold tracking-widest mb-1" style={{ color: color }}>
                  {addMinutes(time, group.startTime)} – {addMinutes(time, group.startTime + group.durationMinutes)}
                </div>
                
                <div className="flex flex-col gap-5 mt-2">
                  {group.items.map((item, i) => (
                    <div key={item.id || i} className="flex flex-col">
                      <div className="font-display font-bold text-lg uppercase tracking-wider leading-tight text-white flex items-center gap-2 flex-wrap">
                        <span>
                          {item.title === 'Hyper Tag Gaming' ? 'Hyper Tag VR' : 
                           (item.title === 'Food, Cake & Celebration' || item.title === 'Food & Celebrations' || item.title === 'Food & Drinks in the Private Room' || item.title === 'Meeting/Private Room' || item.title === 'Meeting / Private Room') ? 
                              ((booking?.eventType === 'Corporate' ? 'Meeting / Private Room' : 'Food & Celebrations') + (item.resourceId === 'titanic-room' ? ' (Titanic Arena)' : item.resourceId === 'vr-room' ? ' (VR Room 2)' : '')) : 
                           item.title === 'Registration & Briefing' ? 'Registration' :
                           item.title}
                        </span>
                        {(() => {
                           const isAddon = item.id?.startsWith('extra-');
                           const isExtraHyperTag = item.id?.startsWith('extra-hyper-tag-');
                           if (isExtraHyperTag && booking?.groupSize) {
                             return (
                               <span className="text-[10px] font-bold bg-white/10 border border-white/20 rounded-full px-2 py-0.5 text-white/80 tracking-widest whitespace-nowrap">
                                 {booking.groupSize} pax
                               </span>
                             );
                           }
                           if (isAddon) return null;
                           const paxMatch = item.description?.match(/(\d+)\s*pax/);
                           return paxMatch ? (
                             <span className="text-[10px] font-bold bg-white/10 border border-white/20 rounded-full px-2 py-0.5 text-white/80 tracking-widest whitespace-nowrap">
                               {paxMatch[1]} pax
                             </span>
                           ) : null;
                         })()}
                      </div>
                      <div className="text-[10px] uppercase font-bold tracking-widest mt-1 text-gray-400">
                        {item.id?.startsWith('extra-') 
                          ? item.description?.replace(/\(\d+\s*pax\)/i, '').trim()
                          : item.description}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  if (minimal) {
    return (
      <div className="flex flex-col w-full">
        {/* Desktop */}
        <div className="hidden md:block">
          {heading}
          {desktopGanttContent}
        </div>
        {/* Mobile */}
        <div className="md:hidden">
          {heading}
          {mobileTimelineContent}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full mt-6 sm:mt-8">
      {/* Desktop View (Horizontal Gantt Chart) */}
      <div className="hidden md:block">
        <div className="w-full rounded-[22px] will-change-transform">
          <NoiseBackground 
            gradientColors={['#000033', '#0044ff', '#00d4ff']}
            containerClassName="relative rounded-[22px] p-[2px] overflow-hidden group">
            <div className="relative z-10 bg-transparent rounded-[20px] overflow-hidden w-full h-full flex flex-col shadow-2xl">
              {heading}
              {desktopGanttContent}
            </div>
          </NoiseBackground>
        </div>
      </div>

      {/* Mobile View (Vertical Line + Dots) */}
      <div className="md:hidden">
        <div 
          className="w-full rounded-[22px] p-[2px] overflow-hidden group shadow-2xl relative"
          style={{ background: 'linear-gradient(to bottom right, #000033, #0044ff, #00d4ff)' }}
        >
          <div className="relative z-10 bg-transparent rounded-[20px] overflow-hidden w-full h-full flex flex-col">
            {heading}
            {mobileTimelineContent}
          </div>
        </div>
      </div>
    </div>
  );
};
