import React, { useRef, useState, useEffect } from 'react';
import {
    ArrowLeft,
    Lightbulb,
    RefreshCw,
    Plus,
    ChevronDown,
    Minus,
    Trash2,
    Loader2,
    Bot
} from 'lucide-react';
import { Button } from '../ui/Button';

interface TimelineHeaderProps {
    currentBooking: any;
    isChecking: boolean;
    isResolving: boolean;
    setView: (view: string) => void;
    onBack?: () => void;
    generateTimeline: (id: string, force: boolean) => void;
    handleAddActivity: (type: 'karts' | 'ht' | 'food' | 'buffer') => void;
    handleRemoveActivity: (itemId: string) => void;
    handleManualCheck: () => void;
}

export const TimelineHeader: React.FC<TimelineHeaderProps> = ({
    currentBooking,
    isChecking,
    isResolving,
    setView,
    onBack,
    generateTimeline,
    handleAddActivity,
    handleRemoveActivity,
    handleManualCheck
}) => {
    // Add Menu State
    const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
    const addMenuRef = useRef<HTMLDivElement>(null);

    // Remove Menu State
    const [isRemoveMenuOpen, setIsRemoveMenuOpen] = useState(false);
    const removeMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (addMenuRef.current && !addMenuRef.current.contains(event.target as Node)) {
                setIsAddMenuOpen(false);
            }
            if (removeMenuRef.current && !removeMenuRef.current.contains(event.target as Node)) {
                setIsRemoveMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    return (
        <>
            <div className="mb-6 flex items-center justify-between">
                <Button variant="ghost" onClick={onBack || (() => setView('proposal'))} className="text-sm">
                    <ArrowLeft size={16} /> Back to Booking
                </Button>
                <h1 className="text-2xl font-display font-bold text-white">Event Timeline</h1>
                <div className="w-[120px]"></div> {/* Spacer for alignment */}
            </div>

            {/* Header / ActionBar */}
            <div className="bg-blue-500/10 border-b border-blue-500/20 p-4 flex flex-col md:flex-row justify-between items-center gap-4 relative z-50">
                <div className="flex items-center gap-3 text-blue-300 text-sm">
                    <Lightbulb size={16} className="text-blue-400" />
                    <span>Drag and drop cards to rearrange. Assign Party Rooms below.</span>
                </div>
                <div className="flex gap-3">
                    {/* Regenerate Timeline Button */}
                    <Button
                        variant="ghost"
                        onClick={() => {
                            if (currentBooking) {
                                generateTimeline(currentBooking.id, true);
                            }
                        }}
                        className="text-xs py-1.5 h-auto bg-neon-blue/10 text-neon-blue border border-neon-blue/30 hover:bg-neon-blue/20 flex items-center gap-1"
                    >
                        <RefreshCw size={14} /> Regenerate
                    </Button>

                    {/* Add Activity Menu */}
                    <div className="relative" ref={addMenuRef}>
                        <Button
                            variant="ghost"
                            onClick={() => setIsAddMenuOpen(!isAddMenuOpen)}
                            className="text-xs py-1.5 h-auto bg-green-500/20 text-green-300 border border-green-500/50 hover:bg-green-500/30 flex items-center gap-1"
                        >
                            <Plus size={14} /> Add Session <ChevronDown size={12} />
                        </Button>

                        {isAddMenuOpen && (
                            <div className="absolute top-full right-0 mt-2 w-48 bg-gray-900 border border-gray-700 rounded-lg shadow-xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-200">
                                <button
                                    onClick={() => handleAddActivity('karts')}
                                    className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-neon-blue/10 hover:text-neon-blue flex items-center gap-2 transition-colors"
                                >
                                    <div className="w-2 h-2 rounded-full bg-neon-blue"></div> Chaos Karts
                                </button>
                                <button
                                    onClick={() => handleAddActivity('ht')}
                                    className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-neon-pink/10 hover:text-neon-pink flex items-center gap-2 transition-colors"
                                >
                                    <div className="w-2 h-2 rounded-full bg-neon-pink"></div> Hyper Tag
                                </button>
                                <button
                                    onClick={() => handleAddActivity('food')}
                                    className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-purple-500/10 hover:text-purple-400 flex items-center gap-2 transition-colors border-t border-gray-800"
                                >
                                    <div className="w-2 h-2 rounded-full bg-purple-400"></div> Party Room
                                </button>
                                <button
                                    onClick={() => handleAddActivity('buffer')}
                                    className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-yellow-500/10 hover:text-yellow-400 flex items-center gap-2 transition-colors border-t border-gray-800"
                                >
                                    <div className="w-2 h-2 rounded-full bg-yellow-400"></div> Buffer Session
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Remove Session Menu */}
                    <div className="relative" ref={removeMenuRef}>
                        <Button
                            variant="ghost"
                            onClick={() => setIsRemoveMenuOpen(!isRemoveMenuOpen)}
                            className="text-xs py-1.5 h-auto bg-red-500/20 text-red-300 border border-red-500/50 hover:bg-red-500/30 flex items-center gap-1"
                        >
                            <Minus size={14} /> Remove Session <ChevronDown size={12} />
                        </Button>

                        {isRemoveMenuOpen && (
                            <div className="absolute top-full right-0 mt-2 w-64 bg-gray-900 border border-gray-700 rounded-lg shadow-xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-200">
                                <div className="max-h-60 overflow-y-auto">
                                    {currentBooking?.timeline?.length > 0 ? (
                                        currentBooking.timeline.map((item: any) => (
                                            <button
                                                key={item.id}
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    handleRemoveActivity(item.id);
                                                }}
                                                className="w-full text-left px-4 py-3 text-xs text-gray-300 hover:bg-red-500/10 hover:text-red-400 flex items-center justify-between gap-2 transition-colors border-b border-gray-800 last:border-0"
                                            >
                                                <span className="truncate flex-1">{item.title}</span>
                                                <Trash2 size={12} />
                                            </button>
                                        ))
                                    ) : (
                                        <div className="px-4 py-3 text-xs text-gray-500 text-center">No sessions to remove</div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    <Button
                        variant="ghost"
                        onClick={handleManualCheck}
                        disabled={isChecking || isResolving}
                        className="text-xs py-1.5 h-auto bg-purple-500/20 text-purple-300 border border-purple-500/50 hover:bg-purple-500/30"
                    >
                        {isChecking ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />}
                        {isChecking ? 'Checking...' : 'Re-Analyze'}
                    </Button>
                </div>
            </div>
        </>
    );
};
