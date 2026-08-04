import { Booking, TimelineItem } from '../types';

/**
 * Addon shape used across the app for building extended timelines.
 */
type AddonInput = {
  extraRace?: number;
  photographer?: number;
  [key: string]: any;
};

/**
 * Builds an extended timeline that includes addon items (extra races, photographer)
 * merged into the base timeline in the correct positions.
 */
export function buildExtendedTimeline(
  baseTimeline: TimelineItem[],
  addons: AddonInput | undefined | null,
  experience?: string,
  groupSize: number = 1
): TimelineItem[] {
  if (!baseTimeline || baseTimeline.length === 0) return [];
  
  const extendedTimeline = [...baseTimeline];
  const safeAddons = addons || {};

  // Photographer spans concurrently at the start
  if ((safeAddons.photographer || 0) > 0) {
    extendedTimeline.unshift({
      id: 'photographer-addon',
      title: 'Photographer',
      description: `${safeAddons.photographer} Hour(s) coverage`,
      durationMinutes: safeAddons.photographer! * 60,
      resourceId: 'arrival',
      isConcurrent: true,
      type: 'activity'
    } as any);
  }

  // Extra Karting Races / Pac-Man Games added sequentially before food
  // Remove existing extra race blocks if any so we can dynamically rebuild them
  const existingExtraRaces = extendedTimeline.filter(item => item.id.startsWith('addon-extrarace-') || item.id.startsWith('extra-race-'));
  for (const existing of existingExtraRaces) {
    const idx = extendedTimeline.findIndex(t => t.id === existing.id);
    if (idx !== -1) extendedTimeline.splice(idx, 1);
  }

  if ((safeAddons.extraRace || 0) > 0) {
    const extraRacePax = safeAddons.extraRace!;
    const isPacMan = experience === 'Pac-Man Live';
    const CAPACITY = isPacMan ? 16 : 11;
    const titleBase = isPacMan ? 'Extra Pac-Man Group Session' : 'Extra Group Race';
    
    const sessionsNeeded = Math.ceil(extraRacePax / CAPACITY);

    const squads: { id: number; size: number }[] = [];
    let remaining = extraRacePax;
    for (let i = 0; i < sessionsNeeded; i++) {
      const size = Math.ceil(remaining / (sessionsNeeded - i));
      remaining -= size;
      squads.push({ id: i + 1, size });
    }

    const extraRaces: TimelineItem[] = [];
    const duration = isPacMan ? 30 : 20;

    for (let i = 0; i < sessionsNeeded; i++) {
      const squad = squads[i];
      const round = i + 1;
      
      const desc = sessionsNeeded > 1 
        ? `Squad ${squad.id} on Track (${squad.size} pax)`
        : `Additional session (${squad.size} pax)`;
        
      const itemTitle = sessionsNeeded > 1 ? `Squad ${squad.id}: ${titleBase}` : titleBase;

      extraRaces.push({
        id: `extra-race-${round}-${squad.id}`,
        title: itemTitle,
        description: desc,
        durationMinutes: duration,
        resourceId: 'track',
        isConcurrent: false,
        type: 'activity'
      } as any);
    }

    const foodIndex = extendedTimeline.findIndex(item => item.type === 'food');
    const insertionIndex = foodIndex !== -1 ? foodIndex : extendedTimeline.length;
    extendedTimeline.splice(insertionIndex, 0, ...extraRaces);
  }

  // Extra Hyper Tag Sessions
  // Remove existing hyper tag blocks if any so we can dynamically rebuild them
  const existingHyperTags = extendedTimeline.filter(item => item.id.startsWith('addon-hypertag-') || item.id.startsWith('extra-hyper-tag-'));
  for (const existing of existingHyperTags) {
    const idx = extendedTimeline.findIndex(t => t.id === existing.id);
    if (idx !== -1) extendedTimeline.splice(idx, 1);
  }

  if ((safeAddons.hyperTagSession || 0) > 0) {
    const hyperTagPax = safeAddons.hyperTagSession!;
    const CAPACITY = 26; // Hyper Tag capacity
    const sessionsNeeded = Math.ceil(hyperTagPax / CAPACITY);
    const extraHTs: TimelineItem[] = [];
    
    const squads: { id: number; size: number }[] = [];
    let remaining = hyperTagPax;
    for (let i = 0; i < sessionsNeeded; i++) {
      const size = Math.ceil(remaining / (sessionsNeeded - i));
      remaining -= size;
      squads.push({ id: i + 1, size });
    }

    for (let i = 0; i < sessionsNeeded; i++) {
      const squad = squads[i];
      const desc = sessionsNeeded > 1 
        ? `Squad ${squad.id} in VR Arena (${squad.size} pax)`
        : `Additional Hyper Tag arena session (${squad.size} pax, 20 min)`;
        
      extraHTs.push({
        id: `addon-hypertag-${i}`,
        title: sessionsNeeded > 1 ? `Extra Group Hyper Tag Session ${i + 1}` : 'Extra Group Hyper Tag Session',
        description: desc,
        durationMinutes: 20,
        resourceId: 'VR Arena',
        isConcurrent: false,
        type: 'activity'
      } as any);
    }

    const baseHyperTagIdx = extendedTimeline.findIndex(item => item.title === 'Hyper Tag VR');
    if (baseHyperTagIdx !== -1) {
      let insertIdx = baseHyperTagIdx + 1;
      while (insertIdx < extendedTimeline.length && 
             (extendedTimeline[insertIdx].type === 'other' || 
              extendedTimeline[insertIdx].title?.toLowerCase().includes('buffer') ||
              extendedTimeline[insertIdx].title?.toLowerCase().includes('reset'))) {
        insertIdx++;
      }
      extendedTimeline.splice(insertIdx, 0, ...extraHTs);
    } else {
      const foodIndex = extendedTimeline.findIndex(item => item.type === 'food');
      const insertionIndex = foodIndex !== -1 ? foodIndex : extendedTimeline.length;
      extendedTimeline.splice(insertionIndex, 0, ...extraHTs);
    }
  }

  return extendedTimeline;
}

/**
 * Calculates the total duration in minutes from a timeline, accounting for concurrent items.
 */
export function calculateTimelineDuration(timeline: TimelineItem[]): number {
  if (!timeline || timeline.length === 0) return 0;
  
  let currentTime = 0;
  let lastStartTime = 0;
  
  timeline.forEach((item, index) => {
    let isConc = item.isConcurrent;
    if (index === 0) {
      isConc = false;
    } else {
      if (timeline[index - 1].type !== 'activity') {
        isConc = false;
      }
    }

    let startTime = currentTime;
    if (isConc) {
      startTime = lastStartTime;
    } else {
      lastStartTime = currentTime;
    }
    if (!isConc) {
      currentTime += item.durationMinutes;
    } else {
      currentTime = Math.max(currentTime, startTime + item.durationMinutes);
    }
  });
  
  return currentTime;
}

/**
 * Calculates the event end time string (HH:MM in 24h format) from a base timeline,
 * addons, start time, and experience type.
 * 
 * This is the single source of truth for end time display across the entire app.
 */
export function calculateEventEndTime(
  baseTimeline: TimelineItem[] | undefined,
  startTime: string | undefined,
  addons?: AddonInput | null,
  experience?: string,
  groupSize: number = 1
): string {
  if (!baseTimeline || baseTimeline.length === 0) return '';
  
  const extendedTimeline = buildExtendedTimeline(baseTimeline, addons, experience, groupSize);
  const totalMinutes = calculateTimelineDuration(extendedTimeline);
  
  const timeStr = startTime || '10:00';
  const parts = timeStr.split(':');
  if (parts.length < 2) return '';
  
  const date = new Date();
  date.setHours(Number(parts[0]), Number(parts[1]), 0, 0);
  date.setMinutes(date.getMinutes() + totalMinutes);
  
  return date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
}

/**
 * Returns an array of occupied blocks (start and end times in minutes from midnight)
 * for the 'track' resource on a specific date, excluding the current booking.
 */
export function getOccupiedTrackSlots(bookings: Booking[], date: string, excludeBookingId: string): { start: number; end: number }[] {
  const occupiedSlots: { start: number; end: number }[] = [];
  
  const relevantBookings = bookings.filter(b => 
    b.date === date && 
    b.id !== excludeBookingId && 
    (b.status === 'confirmed' || b.status === 'proposal sent')
  );

  const getMinutes = (timeStr: string) => {
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
  };

  relevantBookings.forEach(b => {
    let currentStart = getMinutes(b.time);

    if (!b.timeline || b.timeline.length === 0) {
      // Estimate track usage for confirmed bookings without explicitly generated timelines
      let estStart = currentStart + 20; // 20 min meet & greet
      const MAX_KARTS = 11;
      const MAX_PACMAN = 16;
      let sessions = 0;
      let sessionDuration = 20;
      
      if (b.experience === 'Chaos Karts') {
        sessions = Math.ceil(b.groupSize / MAX_KARTS);
        sessionDuration = 20;
      } else if (b.experience === 'Pac-Man Live') {
        sessions = Math.ceil(b.groupSize / MAX_PACMAN);
        sessionDuration = 30;
      } else if (b.experience === 'Both') {
        sessions = Math.ceil(b.groupSize / MAX_KARTS);
        sessionDuration = 20;
      }

      for (let i = 0; i < sessions; i++) {
        occupiedSlots.push({ start: estStart, end: estStart + sessionDuration });
        estStart += sessionDuration + 5; // adding 5min buffer
      }
      return; 
    }

    let lastItemStart = currentStart;
    b.timeline.forEach(item => {
      let start, end;
      if (item.isConcurrent) {
        start = lastItemStart;
        end = start + item.durationMinutes;
      } else {
        start = currentStart;
        end = start + item.durationMinutes;
        lastItemStart = start;
        currentStart = end;
      }

      const isTrack = item.resourceId === 'track' || 
                      item.title.toLowerCase().includes('karts') || 
                      item.title.toLowerCase().includes('pac-man') ||
                      item.title.toLowerCase().includes('race');
                      
      if (isTrack) {
        occupiedSlots.push({ start, end });
      }
    });
  });

  return occupiedSlots;
}

/**
 * Finds the nearest available slot of `durationMinutes` starting from `defaultStartMinutes`.
 * Returns the delay required in minutes.
 */
export function findOptimalExtraRaceSlot(
  defaultStartMinutes: number, 
  durationMinutes: number, 
  occupiedSlots: { start: number; end: number }[]
): { start: number; delayMinutes: number } {
  let proposedStart = defaultStartMinutes;
  const MAX_DELAY = 180; // Try up to 3 hours later
  
  // Sort slots by start time to make stepping smarter
  const sortedSlots = [...occupiedSlots].sort((a, b) => a.start - b.start);

  while (proposedStart < defaultStartMinutes + MAX_DELAY) {
    const proposedEnd = proposedStart + durationMinutes;
    
    const conflictingSlot = sortedSlots.find(slot => 
      proposedStart < slot.end && proposedEnd > slot.start
    );
    
    if (!conflictingSlot) {
      return { 
        start: proposedStart, 
        delayMinutes: proposedStart - defaultStartMinutes 
      };
    }
    
    // Jump to the end of the conflicting slot
    proposedStart = conflictingSlot.end;
  }

  // Fallback to default if no slot found after max delay (meaning it overlaps, but we proceed best-effort)
  return { start: defaultStartMinutes, delayMinutes: 0 };
}
