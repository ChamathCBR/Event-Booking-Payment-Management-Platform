import React, { useState } from 'react';
import { useStore } from '../store';
import { Button } from './ui/Button';
import { ArrowLeft, Users, CheckCircle, FileSignature, Plus, Trash2, RotateCcw } from 'lucide-react';
import { ParticipantWaiverModal } from './ParticipantWaiverModal';
import { SignedWaiverDetailsModal } from './SignedWaiverDetailsModal';
const MagicRings = React.lazy(() => import('./ui/MagicRings'));
import { Waiver } from '../types';
import { useDevice } from '../lib/useDevice';

export const WaiversView: React.FC = () => {
    const { currentBooking, setView, toggleWaiverDeleted, toggleWaiverAttendance, goBack } = useStore();
    const deviceInfo = useDevice();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedWaiver, setSelectedWaiver] = useState<Waiver | null>(null);
    const [showDeleted, setShowDeleted] = useState(false);

    if (!currentBooking) return null;

    const signedWaivers = currentBooking.waivers || [];
    const activeWaivers = signedWaivers.filter(w => !w.isDeleted);
    const deletedWaivers = signedWaivers.filter(w => w.isDeleted);
    
    // Automatically switch back to active view if we are on deleted view and delete the last one
    if (showDeleted && deletedWaivers.length === 0 && activeWaivers.length > 0) {
        setShowDeleted(false);
    }

    const displayWaivers = showDeleted ? deletedWaivers : activeWaivers;

    return (
        <div className="min-h-screen bg-neon-dark flex justify-center py-12 p-4 relative overflow-hidden">
            <div className="absolute inset-0 z-0 opacity-50">
                {!(deviceInfo.isMobile || deviceInfo.isTouchDevice) && (
                    <React.Suspense fallback={null}>
                        <MagicRings
                            color="#fc42ff"
                            colorTwo="#42fcff"
                            speed={1}
                            ringCount={6}
                            opacity={0.5}
                        />
                    </React.Suspense>
                )}
            </div>
            <div className="max-w-4xl w-full animate-in fade-in zoom-in duration-300 relative z-10">
                <div className="mb-6 flex items-center justify-between">
                    <Button variant="ghost" onClick={() => goBack()} className="text-sm">
                        <ArrowLeft size={16} /> Back to Booking
                    </Button>
                    <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
                        <FileSignature className="text-neon-pink" /> Waivers
                    </h1>
                    <div className="w-[150px]"></div> {/* Spacer */}
                </div>

                <div className="bg-neon-card border border-gray-800 rounded-2xl overflow-hidden shadow-2xl">
                    <div className="bg-gradient-to-r from-gray-900 to-gray-800 p-6 border-b border-gray-700 flex justify-between items-center">
                        <div>
                            <h2 className="text-xl font-bold text-white mb-1 flex items-center gap-2">
                                <Users size={20} className="text-neon-blue" /> {showDeleted ? 'Deleted Participants' : 'Signed Participants'}
                            </h2>
                            <p className="text-gray-400 text-xs">Booking #{currentBooking.id.toUpperCase()}</p>
                        </div>
                        <div className="flex items-center gap-4">
                            <div className="bg-gray-950 px-4 py-2 rounded-lg border border-gray-800 flex items-center gap-2">
                                <span className="text-gray-400 text-sm">Total Signed:</span>
                                <span className="text-white font-bold">{activeWaivers.length} / {currentBooking.groupSize}</span>
                            </div>
                            {deletedWaivers.length > 0 && (
                                <Button 
                                    variant="ghost" 
                                    className={`text-xs h-[38px] ${showDeleted ? 'text-white bg-gray-800 hover:bg-gray-700' : 'text-gray-400 hover:text-white'}`} 
                                    onClick={() => setShowDeleted(!showDeleted)}
                                >
                                    {showDeleted ? 'Hide Deleted' : `Show Deleted (${deletedWaivers.length})`}
                                </Button>
                            )}
                            <Button variant="outline" className="text-xs h-[38px] border-neon-blue/50 bg-neon-blue/10 hover:bg-neon-blue/20 text-neon-blue" onClick={() => setIsModalOpen(true)}>
                                <Plus size={16} className="mr-2" /> Add Participant
                            </Button>
                        </div>
                    </div>
                    
                    <div className="p-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
                        {displayWaivers.length > 0 ? (
                            <div className="space-y-3 pr-2">
                                {displayWaivers.map(waiver => (
                                    <div 
                                        key={waiver.id} 
                                        onClick={() => setSelectedWaiver(waiver)}
                                        className={`flex justify-between items-center p-4 rounded-xl border transition-all cursor-pointer group ${waiver.isDeleted ? 'bg-gray-900/30 border-gray-800/50 hover:bg-gray-800/50 opacity-70' : 'bg-gray-900/50 border-gray-800 hover:border-gray-600 hover:bg-gray-800/80'}`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="h-10 w-10 rounded-full bg-gray-800 flex items-center justify-center text-gray-400 font-bold uppercase shrink-0">
                                                {waiver.firstName.charAt(0)}{waiver.lastName.charAt(0)}
                                            </div>
                                            <div className="truncate">
                                                <h3 className="text-white font-medium truncate">{waiver.firstName} {waiver.lastName}</h3>
                                                <p className="text-xs text-gray-500 truncate">{waiver.isDeleted ? 'Deleted on' : 'Signed on'} {new Date(waiver.signedAt).toLocaleDateString()} {new Date(waiver.signedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            {!waiver.isDeleted && (
                                                <label 
                                                    className="flex items-center gap-2 cursor-pointer"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={!!waiver.attended}
                                                        onChange={(e) => {
                                                            toggleWaiverAttendance(currentBooking.id, waiver.id, e.target.checked);
                                                        }}
                                                        className="w-5 h-5 rounded border-gray-600 text-neon-blue focus:ring-neon-blue bg-gray-900 cursor-pointer"
                                                    />
                                                    <span className="text-gray-300 text-sm hidden sm:inline">Attended</span>
                                                </label>
                                            )}
                                            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider ${waiver.isDeleted ? 'text-gray-400 bg-gray-800' : 'text-green-400 bg-green-400/10'}`}>
                                                {waiver.isDeleted ? 'Deleted' : <><CheckCircle size={14} /> {waiver.status}</>}
                                            </div>
                                            <Button 
                                                variant="ghost" 
                                                className={`h-8 w-8 p-0 rounded-full ${waiver.isDeleted ? 'text-green-400 hover:text-green-300 hover:bg-green-400/20' : 'text-red-400 hover:text-red-300 hover:bg-red-400/20'}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleWaiverDeleted(currentBooking.id, waiver.id, !waiver.isDeleted);
                                                }}
                                                title={waiver.isDeleted ? "Restore Waiver" : "Delete Waiver"}
                                            >
                                                {waiver.isDeleted ? <RotateCcw size={16} /> : <Trash2 size={16} />}
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="text-center py-12">
                                <FileSignature size={48} className="mx-auto text-gray-700 mb-4" />
                                <h3 className="text-lg font-medium text-white mb-2">{showDeleted ? 'No Deleted Waivers' : 'No Waivers Signed Yet'}</h3>
                                <p className="text-gray-400 text-sm max-w-md mx-auto">
                                    {showDeleted ? 'There are no deleted participants in the archive.' : 'Participants haven\'t signed their digital waivers for this booking yet. Share the waiver link with the organizer.'}
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <ParticipantWaiverModal 
                isOpen={isModalOpen} 
                onClose={() => setIsModalOpen(false)} 
            />

            <SignedWaiverDetailsModal 
                isOpen={!!selectedWaiver} 
                waiver={selectedWaiver} 
                onClose={() => setSelectedWaiver(null)} 
            />
        </div>
    );
};
