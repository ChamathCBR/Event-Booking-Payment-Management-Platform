
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStore } from '../store';
import { Button } from './ui/Button';
import { checkSchedulingConflicts, resolveSchedulingConflicts } from '../services/gemini';
import { Booking, TimelineItem } from '../types';

import {
    ArrowLeft,
    Clock,
    CheckCircle,
    Lightbulb,
    ArrowDown,
    Loader2,
    CalendarCheck,
    Bot,
    AlertTriangle,
    ShieldCheck,
    DoorOpen,
    AlertCircle,
    Users,
    MapPin,
    Save,
    CreditCard,
    Wand2,
    XCircle,
    X,
    Plus,
    Trash2,
    ChevronDown,
    Split,
    Minus,
    Gamepad2,
    Hourglass,
    RefreshCw
} from 'lucide-react';
import { SparklesCore } from './ui/sparkles';
import { Meteors } from './ui/meteors';

import { TimelineItemCard, SortableTimelineItemProps } from './timeline/TimelineItemCard';
import { TimelineHeader } from './timeline/TimelineHeader';

// Helper to normalize timelines for legacy bookings lacking explicit timeline blocks
const getNormalizedTimeline = (b: any): TimelineItem[] => {
    let bTimeline = b.timeline && b.timeline.length > 0 ? b.timeline : [
        {
            id: `fallback-${b.id}`,
            title: `${b.experience || 'Experience'} Session`,
            durationMinutes: 120, // Approx block
            type: 'activity',
            resourceId: b.experience === 'Chaos Karts' || b.experience === 'Pac-Man Live' ? 'track' : 'arena-1'
        } as TimelineItem
    ];

    // Sanitize any generic or vr-arena ids to current valid IDs
    if (b.experience?.toLowerCase().includes('hyper tag') || b.timeline?.some((i: any) => i.title.toLowerCase().includes('hyper tag'))) {
        bTimeline = bTimeline.map((t: any) => {
            if (t.resourceId === 'vr-arena') return { ...t, resourceId: 'arena-2' };
            if (t.resourceId === 'arena') return { ...t, resourceId: 'arena-1' };
            return t;
        });
    }
    return bTimeline;
};

export const TimelineView: React.FC = () => {
    const { currentBooking, bookings, updateTimelineOrder, updateTimelineItem, addTimelineItem, removeTimelineItem, setView, confirmBooking, declineBooking, resetBooking, updateBookingTime, generateTimeline, goBack } = useStore();

    // AI Check States
    const [isChecking, setIsChecking] = useState(true); // Start checking immediately
    const [isResolving, setIsResolving] = useState(false);
    const previousConflicts = useRef<Set<string>>(new Set());
    const isManualMove = useRef(false);
    const [conflictResult, setConflictResult] = useState<{ hasConflict: boolean; message: string } | null>(null);

    // Cancellation Modal State
    const [isDeclineModalOpen, setIsDeclineModalOpen] = useState(false);
    const [declineReason, setDeclineReason] = useState<string>('');
    const [declineFeedback, setDeclineFeedback] = useState<string>('');




    // Helper to get display info for resources (Defined here to be used in Memo and Render)
    const getResourceInfo = (item: TimelineItem) => {
        let resourceId = item.resourceId;
        if (!resourceId) {
            // Do not default 'food' to 'party-room-1' so it forces explicit selection
            if (item.title.toLowerCase().includes('karts')) resourceId = 'track';
            else if (item.title.toLowerCase().includes('pac-man')) resourceId = 'track'; // Default Pac-Man to Track
            else if (item.title.toLowerCase().includes('hyper tag')) resourceId = 'arena-1';
        }

        // Force Pac-Man to Track if somehow set otherwise
        if (item.title.toLowerCase().includes('pac-man')) {
            resourceId = 'track';
        }

        switch (resourceId) {
            case 'party-room-1': return { name: 'Party Room 1', capacity: '24 Guests' };
            case 'party-room-2': return { name: 'Party Room 2', capacity: '24 Guests' };
            case 'party-room-full': return { name: 'Full Room', capacity: '48 Guests' };
            case 'titanic-room': return { name: 'Titanic Arena', capacity: '20 Players' };
            case 'vr-room': return { name: 'VR Room 2', capacity: '10 Players' };
            case 'track':
                if (item.title.toLowerCase().includes('pac-man')) {
                    return { name: 'Gaming Arena', capacity: '16 Players' };
                }
                return { name: 'Gaming Arena', capacity: '11 Karts' };
            case 'arena': return { name: 'Titanic Arena', capacity: '20 Players' }; // Renamed to Titanic
            case 'arena-1': return { name: 'Titanic Arena', capacity: '20 Players' };
            case 'vr-arena': return { name: 'VR Arena', capacity: '10 Players' };
            case 'arena-2': return { name: 'VR Arena', capacity: '10 Players' };
            default: return null;
        }
    };

    // --- Client-Side Conflict Detection for Visuals ---
    const conflictingItems = useMemo(() => {
        if (!currentBooking) return new Set<string>();

        const conflicts = new Set<string>();
        const relevantBookings = bookings.filter(b =>
            b.date === currentBooking.date &&
            b.id !== currentBooking.id &&
            (b.status === 'confirmed' || b.status === 'proposal sent')
        );

        const getMinutes = (timeStr: string) => {
            const [h, m] = timeStr.split(':').map(Number);
            return h * 60 + m;
        };

        const getResourceFromItem = (item: TimelineItem): string | null => {
            const info = getResourceInfo(item);
            if (info?.name === 'Party Room 1') return 'party-room-1';
            if (info?.name === 'Party Room 2') return 'party-room-2';
            if (info?.name === 'Full Room') return 'party-room-full';
            if (info?.name === 'Titanic Room') return 'arena-1'; // Titanic Room uses Titanic Arena resource
            if (info?.name === 'VR Room') return 'arena-2'; // VR Room uses VR Arena resource
            if (info?.name === 'Gaming Arena') return 'track'; // Map back to ID
            // Handle explicit arena IDs
            if (info?.name === 'Titanic Arena') return 'arena-1';
            if (info?.name === 'VR Arena') return 'arena-2';

            return item.resourceId || null;
        };

        // Define Max Capacity per Resource
        const getResourceCapacity = (resource: string) => {
            if (resource === 'arena-1') return 20;
            if (resource === 'arena-2') return 10;
            if (resource === 'track') return 11;
            return 1; // Default to 1 (Exclusive booking for Party Rooms, etc.)
        };

        const getItemPax = (item: any, defaultPax: number, allItems: any[]) => {
            const descMatch = item.description?.match(/(\d+)\s+pax/i);
            if (descMatch) return parseInt(descMatch[1], 10);
            const titleMatch = item.title?.match(/(\d+)\s+pax/i);
            if (titleMatch) return parseInt(titleMatch[1], 10);

            const resource = item.resource || getResourceFromItem(item);

            // Estimate pax by dividing group size by the number of times this resource is used
            if (resource && allItems) {
                 const resourceUses = allItems.filter(i => (i.resource || getResourceFromItem(i)) === resource && i.type === 'activity').length;
                 if (resourceUses > 1) {
                     return Math.ceil(defaultPax / resourceUses);
                 }
            }

            return defaultPax || 1;
        };

        let currentStart = getMinutes(currentBooking.time);
        let lastItemStart = currentStart;

        const currentWithTimes = currentBooking.timeline.map((item, index) => {
            const isBuffer = item.type === 'other' || item.title.toLowerCase().includes('reset') || item.title.toLowerCase().includes('buffer');
            
            let itemIsConcurrent = item.isConcurrent;
            if (index === 0) {
                itemIsConcurrent = false;
            } else {
                const prevItem = currentBooking.timeline[index - 1];
                if (prevItem.type !== 'activity') {
                    itemIsConcurrent = false;
                }
            }

            let start, end;
            if (itemIsConcurrent) {
                start = lastItemStart;
                end = start + item.durationMinutes;
            } else {
                start = currentStart;
                end = start + item.durationMinutes;
                lastItemStart = start;
                currentStart = end;
            }

            return { ...item, start, end, resource: getResourceFromItem(item), isBuffer };
        });

        // Helper to check if two resources intersect
        const resourcesIntersect = (resA: string, resB: string) => {
            if (resA === resB) return true;
            if (resA === 'party-room-full' && (resB === 'party-room-1' || resB === 'party-room-2')) return true;
            if (resB === 'party-room-full' && (resA === 'party-room-1' || resA === 'party-room-2')) return true;
            return false;
        };

        // Iterate through PROPOSED items to check if they fit
        currentWithTimes.forEach(cItem => {
            if (!cItem.resource || cItem.isBuffer) return;

            let maxCapacity = getResourceCapacity(cItem.resource);
            if (cItem.resource === 'track' && cItem.title?.toLowerCase().includes('pac-man')) {
                maxCapacity = 16;
            }
            const isPaxBased = maxCapacity > 1;

            const overlappingItems: { start: number, end: number, pax: number }[] = [];

            // Always add current item
            overlappingItems.push({
                start: cItem.start,
                end: cItem.end,
                pax: isPaxBased ? getItemPax(cItem, currentBooking.groupSize || 1, currentWithTimes) : 1
            });

            // Add other items from current booking that overlap with cItem
            currentWithTimes.forEach(otherCItem => {
                if (otherCItem.id === cItem.id) return; // already added
                if (!otherCItem.resource || otherCItem.isBuffer) return;
                if (resourcesIntersect(cItem.resource!, otherCItem.resource!)) {
                    if (cItem.start < otherCItem.end && cItem.end > otherCItem.start) {
                        overlappingItems.push({
                            start: Math.max(cItem.start, otherCItem.start),
                            end: Math.min(cItem.end, otherCItem.end),
                            pax: isPaxBased ? getItemPax(otherCItem, currentBooking.groupSize || 1, currentWithTimes) : 1
                        });
                    }
                }
            });

            // Check against each relevant existing booking
            for (const b of relevantBookings) {
                let bStart = getMinutes(b.time);
                let bLastItemStart = bStart;

                const normalizedTimeline = getNormalizedTimeline(b);

                // Check all items in this booking for overlap on the same resource
                for (let bIndex = 0; bIndex < normalizedTimeline.length; bIndex++) {
                    const bItem = normalizedTimeline[bIndex];
                    const isBuffer = bItem.type === 'other' || bItem.title.toLowerCase().includes('reset') || bItem.title.toLowerCase().includes('buffer');
                    
                    let bItemIsConcurrent = bItem.isConcurrent;
                    if (bIndex === 0) {
                        bItemIsConcurrent = false;
                    } else {
                        const prevBItem = normalizedTimeline[bIndex - 1];
                        if (prevBItem.type !== 'activity') {
                            bItemIsConcurrent = false;
                        }
                    }

                    let start, end;
                    if (bItemIsConcurrent) {
                        start = bLastItemStart;
                    } else {
                        start = bStart;
                        bLastItemStart = start;
                    }
                    end = start + bItem.durationMinutes;
                    if (!bItemIsConcurrent) bStart = end; // Increment for next item

                    const resource = getResourceFromItem(bItem);

                    if (!isBuffer && resource && cItem.resource && resourcesIntersect(resource, cItem.resource)) {
                        // Check if time intervals overlap
                        if (cItem.start < end && cItem.end > start) {
                            overlappingItems.push({
                                start: Math.max(cItem.start, start),
                                end: Math.min(cItem.end, end),
                                pax: isPaxBased ? getItemPax(bItem, b.groupSize || 1, normalizedTimeline) : 1
                            });
                        }
                    }
                }
            }

            // Calculate max overlap at any point in time during cItem
            const timePoints = new Set<number>();
            overlappingItems.forEach(item => {
                timePoints.add(item.start);
                timePoints.add(item.end);
            });
            
            const sortedPoints = Array.from(timePoints).sort((a, b) => a - b);
            
            let maxOverlap = 0;
            if (sortedPoints.length <= 1) {
                maxOverlap = overlappingItems.reduce((sum, item) => sum + item.pax, 0);
            } else {
                for (let i = 0; i < sortedPoints.length - 1; i++) {
                    const midPoint = (sortedPoints[i] + sortedPoints[i+1]) / 2;
                    let currentOverlap = 0;
                    overlappingItems.forEach(item => {
                        if (item.start <= midPoint && item.end >= midPoint) {
                            currentOverlap += item.pax;
                        }
                    });
                    if (currentOverlap > maxOverlap) {
                        maxOverlap = currentOverlap;
                    }
                }
            }

            if (maxOverlap > maxCapacity) {
                conflicts.add(cItem.id);
            }
        });

        return conflicts;
    }, [currentBooking, bookings]);

    // Generate specific client-side message
    const clientConflictMessage = useMemo(() => {
        if (!currentBooking || conflictingItems.size === 0) return "";

        const conflictNames = new Set<string>();

        currentBooking.timeline.forEach(item => {
            if (conflictingItems.has(item.id)) {
                const info = getResourceInfo(item);
                if (info) conflictNames.add(info.name);
            }
        });

        const names = Array.from(conflictNames);
        if (names.length === 0) return "Scheduling conflict detected.";

        // Smart suggestions for Room Swaps
        const hasRoom1 = names.includes('Party Room 1');
        const hasRoom2 = names.includes('Party Room 2');
        const hasFullRoom = names.includes('Full Room');
        const hasGamingArena = names.includes('Gaming Arena'); // Track
        const hasArena1 = names.some(n => n.includes('Titanic Arena'));
        const hasVRArena = names.some(n => n.includes('VR Arena'));
        const hasLegacyArena = names.includes('Titanic Arena');

        if (hasFullRoom) {
            return "Conflict: Full Room is booked or one of the Party Rooms is already occupied at this time. Please adjust the schedule or assignment.";
        }
        if (hasRoom1 && !hasRoom2) {
            return "Conflict: Party Room 1 is booked. Try switching to Party Room 2 using the dropdown.";
        }
        if (hasRoom2 && !hasRoom1) {
            return "Conflict: Party Room 2 is booked. Try switching to Party Room 1 using the dropdown.";
        }
        if (hasArena1 && !hasVRArena) {
            return "Conflict: Titanic Arena is booked. Try switching to VR Arena using the dropdown.";
        }
        if (hasVRArena && !hasArena1) {
            return "Conflict: VR Arena is booked. Try switching to Titanic Arena using the dropdown.";
        }
        if (hasLegacyArena) {
            return "Conflict: Hyper Tag Arenas are fully booked at this time. Please adjust the schedule.";
        }
        if (hasGamingArena) {
            return "Conflict: Gaming Arena (Track) is booked at this time. Please adjust the schedule.";
        }

        return `Double booking detected for: ${names.join(", ")}. Please adjust the schedule or room assignment.`;
    }, [conflictingItems, currentBooking?.timeline]);

    // Popup alert strictly for manual moves causing Arena clashes
    useEffect(() => {
        if (isManualMove.current && currentBooking) {
            // Find newly added conflicts
            const newConflicts = new Set([...conflictingItems].filter(x => !previousConflicts.current.has(x)));
            if (newConflicts.size > 0) {
                const names = new Set<string>();
                currentBooking.timeline.forEach(item => {
                    if (newConflicts.has(item.id)) {
                        const info = getResourceInfo(item);
                        if (info) names.add(info.name);
                    }
                });
                
                const hasArena = Array.from(names).some(n => 
                    n.includes('Arena') || n.includes('Hyper Tag') || n.includes('Track')
                );
                
                if (hasArena) {
                    // Find actual clashing bookings
                    const relevantBookings = bookings.filter(b => 
                        b.date === currentBooking.date && 
                        b.id !== currentBooking.id && 
                        (b.status === 'confirmed' || b.status === 'proposal sent')
                    );

                    const clashingBookings = new Set<string>();
                    
                    const getMinutes = (timeStr: string) => {
                        const [h, m] = (timeStr || "12:00").split(':').map(Number);
                        return (isNaN(h) ? 12 : h) * 60 + (isNaN(m) ? 0 : m);
                    };

                    let currStart = getMinutes(currentBooking.time);
                    let lastItemStart = currStart;
                    const cItemsWithTimes = currentBooking.timeline.map((item, index) => {
                        let isConc = item.isConcurrent;
                        if (index === 0) {
                            isConc = false;
                        } else {
                            if (currentBooking.timeline[index - 1].type !== 'activity') {
                                isConc = false;
                            }
                        }
                        
                        let start = isConc ? lastItemStart : currStart;
                        let end = start + item.durationMinutes;
                        if (!isConc) { lastItemStart = start; currStart = Math.max(currStart, end); } else { currStart = Math.max(currStart, end); }
                        return { ...item, start, end };
                    });

                    cItemsWithTimes.forEach(cItem => {
                        if (!newConflicts.has(cItem.id) || cItem.type === 'other' || cItem.title.toLowerCase().includes('buffer') || cItem.title.toLowerCase().includes('reset')) return;
                        
                        const cInfo = getResourceInfo(cItem as any);
                        if (!cInfo) return;

                        relevantBookings.forEach(b => {
                            let bStart = getMinutes(b.time);
                            let bLastStart = bStart;
                            const normalizedTimeline = getNormalizedTimeline(b);
                            normalizedTimeline.forEach((bItem, bIndex) => {
                                let isConc = bItem.isConcurrent;
                                if (bIndex === 0) {
                                    isConc = false;
                                } else {
                                    if (normalizedTimeline[bIndex - 1].type !== 'activity') {
                                        isConc = false;
                                    }
                                }

                                let start = isConc ? bLastStart : bStart;
                                let end = start + bItem.durationMinutes;
                                if (!isConc) { bLastStart = start; bStart = Math.max(bStart, end); } else { bStart = Math.max(bStart, end); }
                                
                                const isBuffer = bItem.type === 'other' || bItem.title.toLowerCase().includes('reset') || bItem.title.toLowerCase().includes('buffer');
                                if (isBuffer) return;

                                const bInfo = getResourceInfo(bItem as any);
                                // Simple mapping for overlap detection to show user helpful alert
                                if (bInfo?.name === cInfo.name) {
                                    if (cItem.start < end && cItem.end > start) {
                                        const statusLabel = b.status === 'proposal sent' ? 'TENTATIVE HOLD' : 'CONFIRMED';
                                        clashingBookings.add(`${b.customer.name} (ID: #${b.id.slice(0, 6).toUpperCase()}) [${statusLabel}]`);
                                    }
                                }
                            });
                        });
                    });

                    const clashStr = Array.from(clashingBookings).join(", ");
                    const extraMsg = clashStr ? `\n\nClashing with:\n${clashStr}` : "";

                    // Small timeout allows React to render the red borders first before the alert blocks the main thread
                    setTimeout(() => {
                        window.alert(`WARNING: Arena Capacity Clash!\n\nYou have manually moved a session into a time slot where the Arena/Track is already booked. The clashing session has been highlighted with a red border.${extraMsg}`);
                    }, 50);
                }
            }
            // Reset manual move flag until they click a button again
            isManualMove.current = false;
        }
        previousConflicts.current = conflictingItems;
    }, [conflictingItems, currentBooking, bookings]);

    // Auto-run AI Check on mount or when currentBooking changes
    useEffect(() => {
        let isMounted = true;

        const runCheck = async () => {
            if (!currentBooking) return;

            setIsChecking(true);
            setConflictResult(null);

            try {
                // Removed artificial delay to improve speed
                const result = await checkSchedulingConflicts(currentBooking, bookings);
                if (isMounted) {
                    setConflictResult(result);
                }
            } catch (e) {
                console.error("Auto-check failed", e);
            } finally {
                if (isMounted) setIsChecking(false);
            }
        };

        runCheck();

        return () => { isMounted = false; };
    }, [currentBooking?.id, currentBooking?.date, currentBooking?.time, bookings.length, currentBooking?.timeline.length]);

    const handleMoveUp = React.useCallback((index: number) => {
        const { currentBooking, updateTimelineOrder } = useStore.getState();
        if (!currentBooking || index <= 0) return;
        isManualMove.current = true;
        let newTimeline = [...currentBooking.timeline];
        
        let blockStart = index;
        let blockEnd = index;
        const currentItem = newTimeline[index];
        const isCurrentBuffer = currentItem.type === 'other' || currentItem.title.toLowerCase().includes('reset') || currentItem.title.toLowerCase().includes('buffer');
        
        // Define block: [Arena (Activity), Buffer]
        if (currentItem.type === 'activity') {
            const nextItem = newTimeline[index + 1];
            if (nextItem && (nextItem.type === 'other' || nextItem.title.toLowerCase().includes('reset') || nextItem.title.toLowerCase().includes('buffer'))) {
                blockEnd = index + 1;
            }
        } else if (isCurrentBuffer) {
            const prevItem = newTimeline[index - 1];
            if (prevItem && prevItem.type === 'activity') {
                blockStart = index - 1;
            }
        }
        
        if (blockStart <= 0) return; // Cannot move up
        
        // Find block above to swap with
        let targetBlockStart = blockStart - 1;
        const itemAbove = newTimeline[targetBlockStart];
        if (!itemAbove || itemAbove.type === 'arrival') return;

        const isItemAboveBuffer = itemAbove.type === 'other' || itemAbove.title.toLowerCase().includes('reset') || itemAbove.title.toLowerCase().includes('buffer');
        
        if (isItemAboveBuffer && targetBlockStart > 0) {
            const prevItemAbove = newTimeline[targetBlockStart - 1];
            if (prevItemAbove && prevItemAbove.type === 'activity') {
                targetBlockStart = targetBlockStart - 1;
            }
        }
        
        const blockToMove = newTimeline.slice(blockStart, blockEnd + 1);
        const blockToSwap = newTimeline.slice(targetBlockStart, blockStart);
        
        newTimeline.splice(targetBlockStart, blockToSwap.length + blockToMove.length, ...blockToMove, ...blockToSwap);
        updateTimelineOrder(currentBooking.id, newTimeline);
    }, []);

    const handleMoveDown = React.useCallback((index: number) => {
        const { currentBooking, updateTimelineOrder } = useStore.getState();
        if (!currentBooking || index >= currentBooking.timeline.length - 1) return;
        isManualMove.current = true;
        let newTimeline = [...currentBooking.timeline];
        
        let blockStart = index;
        let blockEnd = index;
        const currentItem = newTimeline[index];
        if (currentItem.type === 'arrival') return; // Cannot move arrival down
        const isCurrentBuffer = currentItem.type === 'other' || currentItem.title.toLowerCase().includes('reset') || currentItem.title.toLowerCase().includes('buffer');
        
        if (currentItem.type === 'activity') {
            const nextItem = newTimeline[index + 1];
            if (nextItem && (nextItem.type === 'other' || nextItem.title.toLowerCase().includes('reset') || nextItem.title.toLowerCase().includes('buffer'))) {
                blockEnd = index + 1;
            }
        } else if (isCurrentBuffer && index > 0) {
            const prevItem = newTimeline[index - 1];
            if (prevItem && prevItem.type === 'activity') {
                blockStart = index - 1;
            }
        }
        
        if (blockEnd >= newTimeline.length - 1) return; // Cannot move down
        
        // Find block below to swap with
        let targetBlockEnd = blockEnd + 1;
        const itemBelow = newTimeline[targetBlockEnd];
        
        if (itemBelow.type === 'activity') {
            const nextItemBelow = newTimeline[targetBlockEnd + 1];
            if (nextItemBelow && (nextItemBelow.type === 'other' || nextItemBelow.title.toLowerCase().includes('reset') || nextItemBelow.title.toLowerCase().includes('buffer'))) {
                targetBlockEnd = targetBlockEnd + 1;
            }
        }
        
        const blockToMove = newTimeline.slice(blockStart, blockEnd + 1);
        const blockToSwap = newTimeline.slice(blockEnd + 1, targetBlockEnd + 1);
        
        newTimeline.splice(blockStart, blockToMove.length + blockToSwap.length, ...blockToSwap, ...blockToMove);
        updateTimelineOrder(currentBooking.id, newTimeline);
    }, []);

    const handleManualCheck = async () => {
        if (!currentBooking) return;
        setIsChecking(true);
        setConflictResult(null);
        try {
            const result = await checkSchedulingConflicts(currentBooking, bookings);
            setConflictResult(result);
        } catch (e) {
            console.error(e);
        } finally {
            setIsChecking(false);
        }
    };

    const handleAutoResolve = async () => {
        const state = useStore.getState();
        const currentBooking = state.currentBooking;
        const updateTimelineOrder = state.updateTimelineOrder;
        if (!currentBooking) return;
        setIsResolving(true);
        try {
            const fixedTimeline = await resolveSchedulingConflicts(currentBooking, bookings);
            if (fixedTimeline && Array.isArray(fixedTimeline) && fixedTimeline.length > 0) {
                updateTimelineOrder(currentBooking.id, fixedTimeline);
                // Wait a moment for state to update then trigger re-check
                setTimeout(() => {
                    handleManualCheck();
                }, 200);
            } else {
                console.warn("Auto-resolve: No fixed timeline returned or failed.");
                alert("AI could not automatically resolve all conflicts based on existing rules. Please try manual adjustments.");
            }
        } catch (error) {
            console.error("Auto-resolve error:", error);
            alert("Auto-resolution service is currently unavailable. Please adjust manually.");
        } finally {
            setIsResolving(false);
        }
    };

    const handleAddActivity = (type: 'karts' | 'ht' | 'food' | 'buffer') => {
        const { currentBooking, addTimelineItem } = useStore.getState();
        if (!currentBooking) return;

        let nextSquadNumber = 1;
        if (type === 'karts' || type === 'ht') {
            const MAX_PLAYERS = type === 'karts' ? 11 : 16;
            const squadCount = Math.max(1, Math.ceil((currentBooking.groupSize || 1) / MAX_PLAYERS));
            
            const squadActivityCount: Record<number, number> = {};
            for (let i = 1; i <= Math.max(squadCount, 6); i++) squadActivityCount[i] = 0;

            const activityRegex = type === 'karts' ? /karts/i : /hyper|tag/i;

            currentBooking.timeline.forEach(t => {
                if (!t.title.match(activityRegex)) return;
                const match = t.title.match(/Squad[s]?\s+([\d\s&]+)/i);
                if (match) {
                    const nums = match[1].match(/\d+/g);
                    if (nums) {
                        nums.forEach(n => {
                            const sq = parseInt(n, 10);
                            if (squadActivityCount[sq] !== undefined) {
                                squadActivityCount[sq]++;
                            } else {
                                // Add if we encountered a squad larger than our prefilled count
                                squadActivityCount[sq] = 1;
                            }
                        });
                    }
                }
            });

            let minCount = Infinity;
            for (let i = 1; i <= squadCount; i++) {
                if (squadActivityCount[i] < minCount) {
                    minCount = squadActivityCount[i];
                    nextSquadNumber = i;
                }
            }
        }

        const isActivity = type === 'karts' || type === 'ht';
        const titleText = type === 'karts' ? `Squad ${nextSquadNumber}: Chaos Karts` : 
                          type === 'ht' ? `Squad ${nextSquadNumber}: Hyper Tag VR` : 
                          type === 'buffer' ? 'Reset / Buffer' : 
                          currentBooking.eventType === 'Corporate' ? 'Meeting / Private Room' : 'Party Room Celebration';
        
        const descText = type === 'food' ? (currentBooking.eventType === 'Corporate' ? 'Corporate meeting or private room' : 'Private room celebration') : 
                         type === 'buffer' ? 'Sanitization & Reset' : 
                         `Squad ${nextSquadNumber} Added manually`;

        const newItem: TimelineItem = {
            id: type === 'buffer' ? `buffer-${Date.now()}` : `manual-${Date.now()}`,
            title: titleText,
            durationMinutes: type === 'karts' ? 20 : type === 'ht' ? 40 : type === 'buffer' ? 5 : 40,
            type: type === 'food' ? 'food' : type === 'buffer' ? 'other' : 'activity',
            resourceId: type === 'karts' ? 'track' : type === 'ht' ? 'arena-2' : type === 'buffer' ? 'track' : '',
            description: descText
        };

        addTimelineItem(currentBooking.id, newItem);
    };

    const handleRemoveActivity = React.useCallback((itemId: string) => {
        const { currentBooking, removeTimelineItem } = useStore.getState();
        if (!currentBooking) return;
        // Immediate removal (no confirmation) for smoother slide-to-delete UX and toolbar action
        removeTimelineItem(currentBooking.id, itemId);
        // We do NOT close the menu here, allowing multiple deletions from dropdown
    }, []);

    if (!currentBooking) return null;

    const handleProceedToBilling = () => {
        if (conflictResult?.hasConflict || conflictingItems.size > 0) {
            if (!confirm("There are scheduling conflicts. Proceed anyway?")) {
                return;
            }
        }
        setView('billing');
    };

    const handleDeclineSubmit = () => {
        if (!currentBooking) return;
        declineBooking(currentBooking.id, declineReason, declineFeedback);
        setIsDeclineModalOpen(false);
        resetBooking();
        goBack(); // Go back to previous view
    };

    const startTime = currentBooking.time;

    const addMinutes = (timeStr: string | undefined, minutes: number): string => {
        if (!timeStr || timeStr === '') {
            timeStr = '12:00';
        }
        try {
            const parts = timeStr.split(':');
            if (parts.length < 2) return '12:00';
            const [h, m] = parts.map(Number);
            if (isNaN(h) || isNaN(m)) return '12:00';
            const date = new Date();
            date.setHours(h, m, 0, 0);
            date.setMinutes(date.getMinutes() + minutes);
            return date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
        } catch (e) {
            return '12:00';
        }
    };

    let cumulativeMinutes = 0;
    let lastItemStartMinutes = 0;

    const hasClientSideConflicts = conflictingItems.size > 0;

    return (
        <div className="min-h-screen bg-neon-dark flex justify-center py-12 px-4">
            {/* Cancellation Modal */}
            {isDeclineModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-neon-card border border-red-500/30 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden relative">
                        <div className="p-6">
                            <div className="flex justify-between items-start mb-4">
                                <h3 className="text-xl font-display font-bold text-white flex items-center gap-2">
                                    <AlertTriangle className="text-red-500" size={24} />
                                    Cancel Booking
                                </h3>
                                <button
                                    onClick={() => setIsDeclineModalOpen(false)}
                                    className="text-gray-400 hover:text-white"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            <p className="text-gray-400 text-sm mb-6">
                                Are you sure you want to cancel this confirmed booking? This action cannot be undone.
                            </p>

                            <div className="space-y-3 mb-6">
                                {['Client Cancellation', 'No response', 'Other'].map((reason) => (
                                    <label key={reason} className={`flex items-center p-3 rounded-lg border cursor-pointer transition-all ${declineReason === reason
                                        ? 'border-red-500 bg-red-500/10 text-white'
                                        : 'border-gray-700 bg-gray-900/50 text-gray-400 hover:bg-gray-800'
                                        }`}>
                                        <input
                                            type="radio"
                                            name="declineReason"
                                            value={reason}
                                            checked={declineReason === reason}
                                            onChange={(e) => setDeclineReason(e.target.value)}
                                            className="hidden"
                                        />
                                        <div className={`w-4 h-4 rounded-full border mr-3 flex items-center justify-center ${declineReason === reason ? 'border-red-500' : 'border-gray-500'}`}>
                                            {declineReason === reason && <div className="w-2 h-2 rounded-full bg-red-500" />}
                                        </div>
                                        <span className="text-sm font-medium">{reason}</span>
                                    </label>
                                ))}
                            </div>

                            <div className="mb-6">
                                <label className="text-xs uppercase text-gray-500 font-bold tracking-wider mb-2 block">Notes</label>
                                <textarea
                                    value={declineFeedback}
                                    onChange={(e) => setDeclineFeedback(e.target.value)}
                                    placeholder="Additional notes..."
                                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white text-sm focus:border-red-500 outline-none h-24 resize-none"
                                />
                            </div>

                            <div className="flex gap-3">
                                <Button variant="ghost" fullWidth onClick={() => setIsDeclineModalOpen(false)}>Back</Button>
                                <Button
                                    fullWidth
                                    onClick={handleDeclineSubmit}
                                    disabled={!declineReason}
                                    className={`${!declineReason ? 'opacity-50 cursor-not-allowed' : 'bg-red-600 hover:bg-red-700 text-white'}`}
                                >
                                    Cancel Booking
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="max-w-4xl w-full animate-in fade-in zoom-in duration-300">

                <TimelineHeader
                    currentBooking={currentBooking}
                    isChecking={isChecking}
                    isResolving={isResolving}
                    setView={setView as any}
                    onBack={goBack}
                    generateTimeline={generateTimeline}
                    handleAddActivity={handleAddActivity}
                    handleRemoveActivity={handleRemoveActivity}
                    handleManualCheck={handleManualCheck}
                />

                <div className="bg-neon-card border border-gray-800 rounded-2xl overflow-hidden shadow-2xl relative">
                    {/* Conflict Result Banner */}
                    {(conflictResult || hasClientSideConflicts) && (
                        <div className={`p-4 border-b relative z-10 ${(conflictResult?.hasConflict || hasClientSideConflicts)
                            ? 'bg-red-500/10 border-red-500/30'
                            : 'bg-green-500/10 border-green-500/30'
                            }`}>
                            <div className="flex items-start gap-3">
                                {(conflictResult?.hasConflict || hasClientSideConflicts) ? (
                                    <AlertTriangle className="text-red-500 shrink-0 mt-0.5" size={18} />
                                ) : (
                                    <ShieldCheck className="text-green-500 shrink-0 mt-0.5" size={18} />
                                )}
                                <div>
                                    <h4 className={`font-bold text-sm ${(conflictResult?.hasConflict || hasClientSideConflicts) ? 'text-red-400' : 'text-green-400'}`}>
                                        {(conflictResult?.hasConflict || hasClientSideConflicts) ? 'Scheduling Conflict Detected' : 'Schedule Verified'}
                                    </h4>
                                    <p className="text-xs text-gray-300 mt-1">
                                        {hasClientSideConflicts
                                            ? clientConflictMessage
                                            : conflictResult?.message}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Loading Banner if initial check */}
                    {isChecking && !conflictResult && (
                        <div className="p-4 border-b bg-gray-800/50 border-gray-700 flex items-center justify-center gap-2 text-sm text-gray-400 relative z-10">
                            <Loader2 size={16} className="animate-spin" /> Verifying venue capacity...
                        </div>
                    )}

                    {/* Timeline Area */}
                    <div className="overflow-x-auto custom-scrollbar relative z-10">
                        <div className="p-6 space-y-4 bg-gray-900/50 min-h-[500px] min-w-[800px]">
                            {currentBooking.timeline.map((item, index) => {
                                // Pre-calculate items in parent scope to pass correct values
                                const isConflicting = conflictingItems.has(item.id);
                                const resourceInfo = getResourceInfo(item);

                            // We need to pass the cumulative times correctly to the child
                            // The loop here is just to render, but the SortableTimelineItem needs context of time
                            // However, we can't easily recalculate inside map without external variables
                            // So we rely on the `cumulativeMinutes` and `lastItemStartMinutes` updated in this loop
                            // It can only be concurrent if it's not the first item, and the previous item was an activity.
                            let effectiveIsConcurrent = item.isConcurrent;
                            if (index === 0) {
                                effectiveIsConcurrent = false;
                            } else {
                                const prevItem = currentBooking.timeline[index - 1];
                                if (prevItem.type !== 'activity') {
                                    effectiveIsConcurrent = false;
                                }
                            }

                            const props = {
                                item,
                                index,
                                isFirst: index === 0 || (index === 1 && currentBooking.timeline[0].type === 'arrival'),
                                isLast: index === currentBooking.timeline.length - 1,
                                startTime,
                                cumulativeMinutes,
                                lastItemStartMinutes,
                                isChecking,
                                isConflicting,
                                resourceInfo,
                                effectiveIsConcurrent,
                                groupSize: currentBooking.groupSize || 1,
                                onRemove: handleRemoveActivity,
                                onUpdate: updateTimelineItem.bind(null, currentBooking.id),
                                onMoveUp: handleMoveUp,
                                onMoveDown: handleMoveDown,
                                addMinutes,
                                eventType: currentBooking.eventType,
                                onShiftTime: (minutesDiff: number) => {
                                    const newTimeStr = addMinutes(currentBooking.time, minutesDiff);
                                    updateBookingTime(currentBooking.id, newTimeStr);
                                }
                            };

                            // Update local loop variables for next iteration
                            const isBuffer = item.type === 'other' || item.title.toLowerCase().includes('reset') || item.title.toLowerCase().includes('buffer');
                            
                            if (effectiveIsConcurrent) {
                                cumulativeMinutes = Math.max(cumulativeMinutes, lastItemStartMinutes + item.durationMinutes);
                            } else {
                                lastItemStartMinutes = cumulativeMinutes;
                                cumulativeMinutes += item.durationMinutes;
                            }

                            return (
                                <TimelineItemCard key={item.id} {...props} />
                            );
                        })}
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="p-6 border-t border-gray-800 bg-gray-900 flex justify-between items-center relative z-10">
                        <div className="text-sm text-gray-400">
                            Total Duration: <span className="text-white font-bold">{cumulativeMinutes} mins</span>
                        </div>
                        <div className="flex items-center gap-4">
                            <Button
                                variant="ghost"
                                onClick={() => goBack()}
                                className="text-gray-400 hover:text-white"
                            >
                                <ArrowLeft size={18} className="mr-2" /> Back
                            </Button>
                            <Button
                                variant="ghost"
                                onClick={() => setIsDeclineModalOpen(true)}
                                className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                            >
                                <XCircle size={18} className="mr-2" /> Cancel Booking
                            </Button>
                            <Button
                                onClick={handleProceedToBilling}
                                disabled={isChecking}
                                className={`shadow-[0_0_20px_rgba(0,243,255,0.4)] transition-all ${isChecking ? 'opacity-80' : ''}`}
                            >
                                <CreditCard size={18} className="mr-2" /> Proceed to Billing
                            </Button>
                        </div>
                    </div>

                    {/* Meteor Background */}
                    <Meteors number={20} />
                </div>
            </div>
        </div>
    );
};
