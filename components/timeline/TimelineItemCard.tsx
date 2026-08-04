import React from 'react';
import ReactDOM from 'react-dom';
import { motion, PanInfo } from "framer-motion";
import {
    Clock,
    ChevronUp,
    ChevronDown as ChevronDownIcon,
    CheckCircle,
    Trash2,
    ChevronDown,
    Split,
    Gamepad2,
    Hourglass,
    DoorOpen,
    MapPin,
    Users,
    AlertCircle,
    Link as LinkIcon
} from 'lucide-react';
import { TimelineItem } from '../../types';

export interface SortableTimelineItemProps {
    item: TimelineItem;
    index: number;
    isFirst: boolean;
    isLast: boolean;
    startTime: string;
    cumulativeMinutes: number;
    lastItemStartMinutes: number;
    isChecking: boolean;
    isConflicting: boolean;
    resourceInfo: any;
    effectiveIsConcurrent?: boolean;
    groupSize: number;
    onRemove: (id: string) => void;
    onUpdate: (id: string, updates: any) => void;
    onMoveUp: (index: number) => void;
    onMoveDown: (index: number) => void;
    addMinutes: (timeStr: string, minutes: number) => string;
    eventType?: string;
    onShiftTime?: (minutesDiff: number) => void;
}

export const TimelineItemCardComponent: React.FC<SortableTimelineItemProps> = ({
    item,
    index,
    isFirst,
    isLast,
    startTime,
    cumulativeMinutes,
    lastItemStartMinutes,
    isChecking,
    isConflicting,
    resourceInfo,
    effectiveIsConcurrent,
    groupSize,
    onRemove,
    onUpdate,
    onMoveUp,
    onMoveDown,
    addMinutes,
    eventType,
    onShiftTime
}) => {

    let itemStartTimeStr: string | undefined, itemEndTimeStr: string | undefined;

    const isBuffer = item.type === 'other' || item.title.toLowerCase().includes('reset') || item.title.toLowerCase().includes('buffer');
    const itemIsConcurrent = effectiveIsConcurrent !== undefined ? effectiveIsConcurrent : item.isConcurrent;

    const maxKartsPlayers = 11; // Base logical max for finding how many squads exist
    const squadCount = Math.max(1, Math.ceil((groupSize || 1) / maxKartsPlayers));
    const squadOptions = Array.from({length: Math.max(squadCount, 6)}, (_, i) => i + 1);

    // Parse all currently selected squad IDs (supports "Squad 1", "Squad 1 & 3", "Squads 2 & 4")
    let currentSquadIds: number[] = [];
    const squadMatch = item.title.match(/Squad[s]?\s+([\d\s&]+)/i);
    if (squadMatch) {
       const nums = squadMatch[1].match(/\d+/g);
       if (nums && nums.length > 0) currentSquadIds = nums.map(n => parseInt(n, 10));
    }
    // Legacy single-squad compat
    const currentSquadId = currentSquadIds.length > 0 ? String(currentSquadIds[0]) : '';

    const [squadDropdownOpen, setSquadDropdownOpen] = React.useState(false);
    const squadDropdownRef = React.useRef<HTMLDivElement>(null);
    const squadButtonRef = React.useRef<HTMLButtonElement>(null);
    const [squadDropdownPos, setSquadDropdownPos] = React.useState<{ top: number; left: number }>({ top: 0, left: 0 });

    // Close dropdown on outside click
    React.useEffect(() => {
        const handler = (e: MouseEvent) => {
            const target = e.target as Node;
            if (
                squadDropdownRef.current && !squadDropdownRef.current.contains(target) &&
                squadButtonRef.current && !squadButtonRef.current.contains(target)
            ) {
                setSquadDropdownOpen(false);
            }
        };
        if (squadDropdownOpen) {
            document.addEventListener('mousedown', handler);
        }
        return () => document.removeEventListener('mousedown', handler);
    }, [squadDropdownOpen]);

    // Calculate dropdown position when opened
    React.useEffect(() => {
        if (squadDropdownOpen && squadButtonRef.current) {
            const rect = squadButtonRef.current.getBoundingClientRect();
            setSquadDropdownPos({
                top: rect.bottom + 4,
                left: rect.left,
            });
        }
    }, [squadDropdownOpen]);

    const formatSquadLabel = (ids: number[]): string => {
        if (ids.length === 0) return '';
        if (ids.length === 1) return `Squad ${ids[0]}`;
        const sorted = [...ids].sort((a, b) => a - b);
        return `Squads ${sorted.join(' & ')}`;
    };

    const handleSquadToggle = (squadNum: number) => {
        let newIds: number[];
        if (currentSquadIds.includes(squadNum)) {
            // Remove — but don't allow removing the last one
            newIds = currentSquadIds.filter(id => id !== squadNum);
            if (newIds.length === 0) return;
        } else {
            // Add — but cap at 2
            if (currentSquadIds.length >= 2) {
                // Replace the oldest selection with the new one
                newIds = [currentSquadIds[currentSquadIds.length - 1], squadNum];
            } else {
                newIds = [...currentSquadIds, squadNum];
            }
        }

        const sorted = [...newIds].sort((a, b) => a - b);
        const squadText = sorted.length === 1 ? `Squad ${sorted[0]}` : `Squads ${sorted.join(' & ')}`;

        let newTitle = item.title;
        let newDesc = item.description || '';

        const hasSquadTitle = /Squad[s]?\s+[\d\s&]+/i.test(newTitle);
        if (hasSquadTitle) {
            newTitle = newTitle.replace(/Squad[s]?\s+[\d\s&]+/i, squadText);
        } else {
            newTitle = `${squadText}: ${newTitle}`;
        }

        const hasSquadDesc = /Squad[s]?\s+[\d\s&]+/i.test(newDesc);
        if (hasSquadDesc) {
             newDesc = newDesc.replace(/Squad[s]?\s+[\d\s&]+/i, squadText);
        } else if (newDesc.toLowerCase().includes('added manually')) {
             newDesc = `${squadText} ${newDesc}`;
        }

        onUpdate(item.id, { title: newTitle, description: newDesc });
    };

    // Legacy handler for backward compat if needed elsewhere
    const handleSquadChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const val = e.target.value;
        if (!val) return;
        const newSquadId = parseInt(val, 10);
        handleSquadToggle(newSquadId);
    };

    const timeOptions = React.useMemo(() => {
        const options = [];
        for (let h = 9; h <= 23; h++) {
            for (let m = 0; m < 60; m += 5) {
                const hh = h.toString().padStart(2, '0');
                const mm = m.toString().padStart(2, '0');
                options.push(`${hh}:${mm}`);
            }
        }
        return options;
    }, []);

    const handleTimeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newTimeStr = e.target.value;
        if (!newTimeStr || !itemStartTimeStr) return;
        
        const [oldH, oldM] = itemStartTimeStr.split(':').map(Number);
        const [newH, newM] = newTimeStr.split(':').map(Number);
        const diffMinutes = (newH * 60 + newM) - (oldH * 60 + oldM);
        
        if (onShiftTime) {
            onShiftTime(diffMinutes);
        }
    };



    if (itemIsConcurrent) {
        itemStartTimeStr = addMinutes(startTime, lastItemStartMinutes);
        itemEndTimeStr = addMinutes(startTime, lastItemStartMinutes + item.durationMinutes);
    } else {
        itemStartTimeStr = addMinutes(startTime, cumulativeMinutes);
        itemEndTimeStr = addMinutes(startTime, cumulativeMinutes + item.durationMinutes);
    }

    // Swipe to delete handler
    const handleDragEnd = (event: any, info: PanInfo) => {
        if (item.type === 'arrival') return; // Cannot delete arrival
        if (Math.abs(info.offset.x) > 100) {
            // If dragged far enough, remove
            onRemove(item.id);
        }
    };

    // Determine if this item allows Arena Selection (Titan vs VR)
    const isArenaItem = (item.title.toLowerCase().includes('hyper tag') ||
        (item.resourceId && item.resourceId.startsWith('arena'))) &&
        !item.title.toLowerCase().includes('pac-man') &&
        item.type !== 'other';

    // Determine if this item is a Meeting / Private Room
    const isMeetingRoom = (item.title === 'Food, Cake & Celebration' || item.title === 'Food & Celebrations' || item.title === 'Party Room Celebration') && eventType === 'Corporate';

    // Duration options
    let durationOptions = [5, 10, 15, 20, 30, 40, 45, 50, 60, 90, 120];
    if (isMeetingRoom) {
        durationOptions = [30, 45, 60, 90, 120, 150, 180];
    }
    
    // Custom duration state
    const [isCustomDuration, setIsCustomDuration] = React.useState(false);
    const [customDurationValue, setCustomDurationValue] = React.useState('');

    const currentDuration = item.durationMinutes;
    const finalDurationOptions = durationOptions.includes(currentDuration)
        ? durationOptions
        : [...durationOptions, currentDuration].sort((a, b) => a - b);

    // Extract Pax
    const paxMatch = item.description?.match(/\((\d+)\s+pax\)/i);
    const hasPax = !!paxMatch;
    let currentPax = hasPax ? parseInt(paxMatch![1], 10) : null;

    const isManual = item.description?.toLowerCase().includes('added manually') || item.id?.startsWith('manual-');

    const handlePaxChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newPax = parseInt(e.target.value, 10);
        if (!isNaN(newPax) && item.description !== undefined) {
            let newDescription = item.description;
            if (/\(\d+\s+pax\)/i.test(newDescription)) {
                newDescription = newDescription.replace(/\(\d+\s+pax\)/i, `(${newPax} pax)`);
            } else {
                newDescription = `${newDescription} (${newPax} pax)`;
            }
            onUpdate(item.id, { description: newDescription });
        }
    };

    // Pax Options based on activity
    let minPax = 1;
    let maxPax = 60;
    let defaultPax = 10;
    const titleLower = item.title.toLowerCase();
    
    if (titleLower.includes('karts')) {
        minPax = 3;
        maxPax = 11;
        defaultPax = 11;
    } else if (titleLower.includes('tag') || titleLower.includes('hyper')) {
        minPax = 3;
        maxPax = 20;
        defaultPax = 20;
    } else if (titleLower.includes('pac-man') || titleLower.includes('pacman')) {
        minPax = 5;
        maxPax = 16;
        defaultPax = 16;
    }

    if (item.resourceId === 'arena-2') {
        maxPax = 10;
        if (defaultPax > 10) defaultPax = 10;
    }

    if (isManual && !hasPax) {
        currentPax = defaultPax;
    }

    const paxOptions = Array.from({ length: maxPax - minPax + 1 }, (_, i) => i + minPax);
    const finalPaxOptions = currentPax !== null && !paxOptions.includes(currentPax)
        ? [...paxOptions, currentPax].sort((a, b) => a - b)
        : paxOptions;

    const showPaxSelector = (hasPax || isManual) && !item.id?.startsWith('extra-');

    return (
        <div
            className="relative mb-4 transition-all duration-200"
        >

            {/* Background Layer for Swipe Indication */}
            {item.type !== 'arrival' && (
                <div className="absolute inset-0 bg-red-500/10 rounded-xl border border-red-500/20 flex items-center justify-end px-6 z-0">
                    <div className="flex items-center gap-2 text-red-500 font-bold uppercase text-xs tracking-wider">
                        Remove <Trash2 size={18} />
                    </div>
                </div>
            )}

            {/* Foreground Card */}
            <motion.div
                drag={!isChecking && item.type !== 'arrival' ? "x" : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.7}
                onDragEnd={handleDragEnd}
                whileDrag={!isChecking && item.type !== 'arrival' ? { scale: 1.02, cursor: 'grabbing' } : undefined}
                className={`
                    relative z-10 group rounded-xl border transition-colors duration-200 ease-in-out cursor-default
                    ${itemIsConcurrent ? 'ml-8 border-l-4 border-l-purple-500/50 bg-gray-900' : 'bg-gray-900'} 
                    ${isChecking ? 'opacity-70 cursor-wait' : ''}
                    ${isConflicting
                        ? 'bg-red-900/10 border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.2)]'
                        : isBuffer
                            ? 'border-gray-800 bg-gray-900/30'
                            : 'border-gray-700 hover:border-neon-blue hover:shadow-[0_0_25px_rgba(0,243,255,0.1)]'
                    }
                    ${isBuffer ? 'p-3' : 'p-4'}
                `}
            >
                {/* Visual Conflict Warning on Card */}
                {isConflicting && resourceInfo && (
                    <div className="absolute -top-3 right-4 bg-red-600 text-white text-[10px] font-bold px-2 py-1 rounded-full flex items-center gap-1 shadow-md z-10 animate-pulse">
                        <AlertCircle size={12} />
                        OVERBOOKED! MAX: {resourceInfo.capacity}
                    </div>
                )}

                {/* Concurrent Indicator */}
                {itemIsConcurrent && (
                    <div className="absolute -left-6 top-1/2 -translate-y-1/2 text-purple-500">
                        <Split size={20} className="rotate-90" />
                    </div>
                )}

                <div className="flex items-start gap-4">
                    {/* Move Up/Down Buttons */}
                    <div className="flex flex-col items-center mt-0.5 gap-0.5">
                        <button
                            type="button"
                            disabled={isFirst || isChecking}
                            onClick={(e) => { e.stopPropagation(); onMoveUp(index); }}
                            onPointerDown={(e) => e.stopPropagation()}
                            className={`p-0.5 rounded transition-colors cursor-pointer ${
                                isFirst || isChecking
                                    ? 'text-gray-700 cursor-not-allowed'
                                    : isConflicting
                                        ? 'text-red-500 hover:text-red-300 hover:bg-red-500/10'
                                        : 'text-gray-500 hover:text-neon-blue hover:bg-white/5'
                            }`}
                            title="Move up"
                        >
                            <ChevronUp size={16} />
                        </button>
                        <button
                            type="button"
                            disabled={isLast || isChecking}
                            onClick={(e) => { e.stopPropagation(); onMoveDown(index); }}
                            onPointerDown={(e) => e.stopPropagation()}
                            className={`p-0.5 rounded transition-colors cursor-pointer ${
                                isLast || isChecking
                                    ? 'text-gray-700 cursor-not-allowed'
                                    : isConflicting
                                        ? 'text-red-500 hover:text-red-300 hover:bg-red-500/10'
                                        : 'text-gray-500 hover:text-neon-blue hover:bg-white/5'
                            }`}
                            title="Move down"
                        >
                            <ChevronDownIcon size={16} />
                        </button>
                    </div>

                    <div className="flex-1 select-none">
                        <div className="flex justify-between items-start mb-1">
                            <h3 className={`text-lg font-bold ${isConflicting ? 'text-red-200' : isBuffer ? 'text-gray-500 font-mono uppercase tracking-wider text-sm flex items-center gap-2' : 'text-white'}`}>
                                {isBuffer && <Hourglass size={14} />}
                                {item.title === 'Hyper Tag Gaming' ? 'Hyper Tag VR' : 
                                 (item.title === 'Food, Cake & Celebration' || item.title === 'Food & Celebrations' || item.title === 'Party Room Celebration') ? 
                                    ((eventType === 'Corporate' ? 'Meeting / Private Room' : 'Food & Celebrations') + (item.resourceId === 'titanic-room' ? ' (Titanic Arena)' : item.resourceId === 'vr-room' ? ' (VR Room 2)' : '')) : 
                                 item.title === 'Registration & Briefing' ? 'Registration' :
                                 item.title}
                            </h3>
                            <div className="flex items-center gap-2">
                                {/* Duration Dropdown */}
                                <div className="relative group/time flex items-center justify-center">
                                    {isCustomDuration ? (
                                        <input
                                            type="number"
                                            min={1}
                                            autoFocus
                                            value={customDurationValue}
                                            onChange={(e) => setCustomDurationValue(e.target.value)}
                                            onBlur={() => {
                                                const val = parseInt(customDurationValue);
                                                if (!isNaN(val) && val > 0) {
                                                    onUpdate(item.id, { durationMinutes: val });
                                                }
                                                setIsCustomDuration(false);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    const val = parseInt(customDurationValue);
                                                    if (!isNaN(val) && val > 0) {
                                                        onUpdate(item.id, { durationMinutes: val });
                                                    }
                                                    setIsCustomDuration(false);
                                                } else if (e.key === 'Escape') {
                                                    setIsCustomDuration(false);
                                                }
                                            }}
                                            className={`w-16 appearance-none text-sm font-bold pl-2 pr-1 py-1 rounded outline-none transition-all border ${isConflicting
                                                ? 'bg-red-950 text-red-300 border-red-800 focus:border-red-600'
                                                : isBuffer
                                                    ? 'bg-gray-900 text-gray-500 border-gray-800'
                                                    : 'bg-black/30 text-gray-300 border-gray-600 focus:text-white focus:bg-gray-800 focus:border-neon-blue'
                                                }`}
                                        />
                                    ) : (
                                        <>
                                            <select
                                                value={item.durationMinutes}
                                                onChange={(e) => {
                                                    if (e.target.value === 'custom') {
                                                        setCustomDurationValue(item.durationMinutes.toString());
                                                        setIsCustomDuration(true);
                                                    } else {
                                                        const val = parseInt(e.target.value);
                                                        if (!isNaN(val)) {
                                                            onUpdate(item.id, { durationMinutes: val });
                                                        }
                                                    }
                                                }}
                                                onClick={(e) => e.stopPropagation()}
                                                onMouseDown={(e) => e.stopPropagation()}
                                                onPointerDown={(e) => e.stopPropagation()}
                                                className={`appearance-none text-sm font-bold pl-3 pr-7 py-1 rounded cursor-pointer outline-none transition-all border ${isConflicting
                                                    ? 'bg-red-950 text-red-300 border-red-800 hover:border-red-600'
                                                    : isBuffer
                                                        ? 'bg-gray-900 text-gray-500 border-gray-800 text-xs'
                                                        : 'bg-black/30 text-gray-300 border-transparent hover:border-gray-600 hover:text-white hover:bg-gray-800'
                                                    }`}
                                            >
                                                {finalDurationOptions.map(min => (
                                                    <option key={min} value={min} className="bg-gray-900 text-gray-300">{min} min</option>
                                                ))}
                                                <option value="custom" className="bg-gray-900 text-neon-blue font-bold">Custom...</option>
                                            </select>
                                            <ChevronDown
                                                size={12}
                                                className={`absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${isConflicting ? 'text-red-400' : 'text-gray-500 group-hover/time:text-white'
                                                    }`}
                                            />
                                        </>
                                    )}
                                </div>

                                {item.type !== 'arrival' && index > 0 && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onUpdate(item.id, { isConcurrent: !item.isConcurrent });
                                    }}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onTouchStart={(e) => e.stopPropagation()}
                                    className={`p-1 rounded hover:bg-white/5 transition-colors relative z-20 cursor-pointer ${item.isConcurrent ? 'text-neon-blue' : 'text-gray-500 hover:text-white'}`}
                                    title={item.isConcurrent ? "Run sequentially" : "Run concurrently with previous item"}
                                >
                                    <LinkIcon size={16} />
                                </button>
                                )}
                                {item.type !== 'arrival' && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onRemove(item.id);
                                    }}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onTouchStart={(e) => e.stopPropagation()}
                                    className="text-gray-500 hover:text-red-400 p-1 rounded hover:bg-white/5 transition-colors relative z-20 cursor-pointer"
                                    title="Remove Item"
                                >
                                    <Trash2 size={16} />
                                </button>
                                )}
                            </div>
                        </div>

                        {/* Resource Capacity Badge */}
                        {resourceInfo && item.type !== 'food' && !isArenaItem && (
                            <div className={`inline-flex items-center gap-1.5 px-2 py-0.5 mb-2 rounded text-[10px] font-bold border tracking-wide uppercase ${isConflicting
                                ? 'border-red-500/50 text-red-300 bg-red-500/10'
                                : isBuffer
                                    ? 'border-gray-700 text-gray-500 bg-gray-900'
                                    : 'border-neon-blue/30 text-neon-blue bg-neon-blue/5'
                                }`}>
                                <MapPin size={10} />
                                <span>{resourceInfo.name}</span>
                                {!isBuffer && (
                                    <>
                                        <span className="opacity-50">|</span>
                                        <span className="flex items-center gap-1"><Users size={10} /> {resourceInfo.capacity}</span>
                                    </>
                                )}
                            </div>
                        )}

                        {item.description && !isBuffer && (
                            <div className={`text-sm font-medium mb-3 flex items-center flex-wrap gap-2 ${isConflicting ? 'text-red-300/70' : 'text-gray-300'}`}>
                                {showPaxSelector ? (
                                    <>
                                        <span>{item.description.replace(/\\(\\d+\\s+pax\\)/i, '').trim()}</span>
                                        <div className="relative group/pax inline-flex">
                                            <select
                                                value={currentPax || ''}
                                                onChange={handlePaxChange}
                                                onClick={(e) => e.stopPropagation()}
                                                onMouseDown={(e) => e.stopPropagation()}
                                                onPointerDown={(e) => e.stopPropagation()}
                                                className="appearance-none bg-transparent hover:bg-white/5 cursor-pointer outline-none font-bold text-neon-blue pl-2 pr-5 py-0.5 rounded transition-colors"
                                            >
                                                {finalPaxOptions.map(p => (
                                                    <option key={p} value={p} className="bg-gray-900 text-gray-300">{p} pax</option>
                                                ))}
                                            </select>
                                            <ChevronDown size={10} className="absolute right-1 top-1/2 -translate-y-1/2 text-neon-blue pointer-events-none group-hover/pax:text-white transition-colors" />
                                        </div>
                                        
                                        <div className="relative inline-flex ml-2">
                                            <button
                                                ref={squadButtonRef}
                                                type="button"
                                                onClick={(e) => { e.stopPropagation(); setSquadDropdownOpen(!squadDropdownOpen); }}
                                                onMouseDown={(e) => e.stopPropagation()}
                                                onPointerDown={(e) => e.stopPropagation()}
                                                className="flex items-center gap-1.5 bg-transparent hover:bg-white/5 cursor-pointer outline-none font-bold text-purple-400 pl-2 pr-2 py-0.5 rounded transition-colors"
                                            >
                                                {currentSquadIds.length > 0 ? (
                                                    <span className="flex items-center gap-1">
                                                        {currentSquadIds.sort((a, b) => a - b).map(id => (
                                                            <span key={id} className="inline-flex items-center bg-purple-500/20 border border-purple-500/40 text-purple-300 text-xs font-bold px-1.5 py-0 rounded">
                                                                {id}
                                                            </span>
                                                        ))}
                                                    </span>
                                                ) : (
                                                    <span className="text-gray-500 text-xs">Squad</span>
                                                )}
                                                <ChevronDown size={10} className={`text-purple-400 transition-transform ${squadDropdownOpen ? 'rotate-180' : ''}`} />
                                            </button>
                                            {squadDropdownOpen && ReactDOM.createPortal(
                                                <div
                                                    ref={squadDropdownRef}
                                                    className="fixed bg-gray-900 border border-gray-700 rounded-lg shadow-xl py-1 min-w-[140px] animate-in fade-in slide-in-from-top-1 duration-150"
                                                    style={{ top: squadDropdownPos.top, left: squadDropdownPos.left, zIndex: 9999 }}
                                                    onClick={(e) => e.stopPropagation()}
                                                    onMouseDown={(e) => e.stopPropagation()}
                                                >
                                                    <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-gray-500 font-bold border-b border-gray-800">
                                                        Select up to 2
                                                    </div>
                                                    {squadOptions.map(sq => {
                                                        const isSelected = currentSquadIds.includes(sq);
                                                        return (
                                                            <button
                                                                key={sq}
                                                                type="button"
                                                                onClick={(e) => { e.stopPropagation(); handleSquadToggle(sq); }}
                                                                onMouseDown={(e) => e.stopPropagation()}
                                                                onPointerDown={(e) => e.stopPropagation()}
                                                                className={`w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 transition-colors cursor-pointer ${
                                                                    isSelected
                                                                        ? 'bg-purple-500/15 text-purple-300 font-bold'
                                                                        : 'text-gray-400 hover:bg-white/5 hover:text-white'
                                                                }`}
                                                            >
                                                                <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${
                                                                    isSelected ? 'bg-purple-500 border-purple-500' : 'border-gray-600'
                                                                }`}>
                                                                    {isSelected && (
                                                                        <svg width="8" height="8" viewBox="0 0 10 10" fill="none"><path d="M2 5L4 7L8 3" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                                                                    )}
                                                                </div>
                                                                Squad {sq}
                                                            </button>
                                                        );
                                                    })}
                                                </div>,
                                                document.body
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    item.id?.startsWith('extra-') ? item.description.replace(/\\(\\d+\\s+pax\\)/i, '').trim() : 
                                    (item.description === 'Private room celebration' && eventType === 'Corporate') ? 'Corporate meeting or private room' : item.description
                                )}
                            </div>
                        )}

                        {/* Arena Selector (Hyper Tag Only) */}
                        {isArenaItem && (
                            <div className="mb-3 flex items-center gap-3">
                                <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${isConflicting ? 'text-red-400' : 'text-neon-blue'}`}>
                                    <Gamepad2 size={14} /> Arena Assignment
                                    {resourceInfo && (
                                        <span className={`ml-1 text-[10px] border px-1.5 py-0.5 rounded-full flex items-center gap-1 font-medium normal-case ${isConflicting ? 'border-red-500 text-red-300' : 'border-neon-blue/50 text-neon-blue/80'}`}>
                                            <Users size={10} /> {resourceInfo.capacity}
                                        </span>
                                    )}
                                </div>
                                <select
                                    value={item.resourceId || 'arena-1'}
                                    onChange={(e) => {
                                        onUpdate(item.id, { resourceId: e.target.value });
                                    }}
                                    className={`text-sm rounded px-2 py-1 outline-none cursor-pointer border ${isConflicting
                                        ? 'bg-red-950 border-red-500 text-red-200 focus:border-red-400'
                                        : 'bg-gray-900 border-gray-700 text-white focus:border-neon-blue'
                                        }`}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                >
                                    <option value="arena-1">Titanic Arena (20 Pax)</option>
                                    <option value="arena-2">VR Arena (10 Pax)</option>
                                </select>
                            </div>
                        )}

                        {/* Party Room Selector with Capacity */}
                        {item.type === 'food' && (
                            <div className="mb-3 flex items-center gap-3">
                                <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${isConflicting ? 'text-red-400' : 'text-neon-pink'}`}>
                                    <DoorOpen size={14} /> Room Assignment
                                    {resourceInfo && (
                                        <span className={`ml-1 text-[10px] border px-1.5 py-0.5 rounded-full flex items-center gap-1 font-medium normal-case ${isConflicting ? 'border-red-500 text-red-300' : 'border-neon-pink/50 text-neon-pink/80'}`}>
                                            <Users size={10} /> {resourceInfo.capacity}
                                        </span>
                                    )}
                                </div>
                                <select
                                    value={item.resourceId || ''}
                                    onChange={(e) => {
                                        onUpdate(item.id, { resourceId: e.target.value });
                                    }}
                                    className={`text-sm rounded px-2 py-1 outline-none cursor-pointer border ${isConflicting
                                        ? 'bg-red-950 border-red-500 text-red-200 focus:border-red-400'
                                        : 'bg-gray-900 border-gray-700 text-white focus:border-neon-blue'
                                        }`}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                >
                                    <option value="" disabled>Select Room</option>
                                    <option value="party-room-1">Party Room 1</option>
                                    <option value="party-room-2">Party Room 2</option>
                                    <option value="party-room-full">Full Room</option>
                                    <option value="titanic-room">Titanic Arena</option>
                                    <option value="vr-room">VR Room 2</option>
                                </select>
                            </div>
                        )}

                        <div className={`flex items-center gap-4 text-xs font-mono ${isConflicting ? 'text-red-400' : isBuffer ? 'text-gray-600' : 'text-neon-blue'}`}>
                            <div className="flex items-center gap-1.5">
                                <Clock size={12} />
                                <span>{item.durationMinutes} mins</span>
                            </div>
                            <div className={`flex items-center gap-1.5 ${isConflicting ? 'text-red-200' : isBuffer ? 'text-gray-500' : 'text-white'}`}>
                                <div className={`w-1.5 h-1.5 rounded-full ${isConflicting ? 'bg-red-500' : isBuffer ? 'bg-gray-600' : 'bg-neon-blue'}`} />
                                <div className="relative group/starttime inline-flex items-center">
                                    <select
                                        value={itemStartTimeStr}
                                        onChange={handleTimeChange}
                                        onClick={(e) => e.stopPropagation()}
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onPointerDown={(e) => e.stopPropagation()}
                                        className={`appearance-none bg-transparent hover:bg-white/5 cursor-pointer outline-none transition-colors pl-1 pr-3 py-0.5 rounded ${isConflicting ? 'text-red-200' : isBuffer ? 'text-gray-500' : 'text-white'}`}
                                    >
                                        {!timeOptions.includes(itemStartTimeStr || '') && itemStartTimeStr && (
                                            <option value={itemStartTimeStr} className="bg-gray-900 text-gray-300">{itemStartTimeStr}</option>
                                        )}
                                        {timeOptions.map(t => (
                                            <option key={t} value={t} className="bg-gray-900 text-gray-300">{t}</option>
                                        ))}
                                    </select>
                                    <ChevronDown size={10} className={`absolute right-1 pointer-events-none transition-colors opacity-0 group-hover/starttime:opacity-100 ${isConflicting ? 'text-red-200' : isBuffer ? 'text-gray-500' : 'text-white'}`} />
                                </div>
                            </div>
                            <div className={`flex items-center gap-1.5 ${isConflicting ? 'text-red-200' : isBuffer ? 'text-gray-500' : 'text-white'}`}>
                                <CheckCircle size={12} className={isConflicting ? 'text-red-500' : isBuffer ? 'text-gray-600' : 'text-gray-500'} />
                                <span>{itemEndTimeStr}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Duration Bar Visual */}
                {!isBuffer && (
                    <div className="mt-3 w-full h-1.5 bg-gray-900 rounded-full overflow-hidden">
                        <div className={`h-full w-full ${isConflicting ? 'bg-red-600' : 'bg-gradient-to-r from-neon-blue/40 to-neon-purple/40'}`} />
                    </div>
                )}
            </motion.div>

            {/* Connector Line visual */}
            {!itemIsConcurrent && (
                <div className={`absolute left-[45px] -bottom-6 w-0.5 h-6 z-0 flex justify-center items-center ${isConflicting ? 'bg-red-800' : 'bg-gray-800'}`}>
                </div>
            )}
        </div>
    );
};

export const TimelineItemCard = React.memo(TimelineItemCardComponent, (prevProps, nextProps) => {
    if (
        prevProps.item !== nextProps.item ||
        prevProps.index !== nextProps.index ||
        prevProps.isFirst !== nextProps.isFirst ||
        prevProps.isLast !== nextProps.isLast ||
        prevProps.startTime !== nextProps.startTime ||
        prevProps.cumulativeMinutes !== nextProps.cumulativeMinutes ||
        prevProps.lastItemStartMinutes !== nextProps.lastItemStartMinutes ||
        prevProps.isChecking !== nextProps.isChecking ||
        prevProps.isConflicting !== nextProps.isConflicting ||
        prevProps.groupSize !== nextProps.groupSize ||
        prevProps.effectiveIsConcurrent !== nextProps.effectiveIsConcurrent ||
        JSON.stringify(prevProps.resourceInfo) !== JSON.stringify(nextProps.resourceInfo)
    ) {
        return false; // re-render
    }

    return true; // skip re-render
});
