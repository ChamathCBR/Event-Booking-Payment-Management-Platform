import React, { useState, useRef, useEffect } from 'react';
import { SignaturePad, SignaturePadHandle } from './ui/SignaturePad';
import { BackgroundBeams } from './ui/background-beams';
import { CheckCircle, AlertCircle, Calendar, Clock, MapPin, Maximize2, Minimize2, Loader2 } from 'lucide-react';

const IsometricIcon = ({ src, alt }: { src: string; alt: string }) => (
  <div className="relative w-[55px] h-[55px] md:w-[74px] md:h-[74px] flex items-center justify-center shrink-0">
    <img 
      src={src} 
      alt={alt}
      className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]" 
    />
  </div>
);
import { useStore } from '../store';
import { getPublicBooking, PublicApiError } from '../lib/publicApi';
import { uploadWaiverSignature } from '../lib/waiverSignature';
import { Booking, Waiver } from '../types';

import { WaiverText } from './WaiverText';
import { isBirthdayEvent, isCorporateEvent as checkIsCorporateEvent, isSchoolEvent as checkIsSchoolEvent } from '../store/shared';

export const ClientWaiverView: React.FC = () => {
  const { currentBooking, addWaiver } = useStore();
  const selectedBookingId = useStore(state => state.selectedBookingId);
  const sigCanvas = useRef<SignaturePadHandle>(null);
  
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [age, setAge] = useState<number | ''>('');
  const [heightConfirmed, setHeightConfirmed] = useState(false);
  const [guardianFirstName, setGuardianFirstName] = useState('');
  const [guardianLastName, setGuardianLastName] = useState('');
  const [guardianPhoneNumber, setGuardianPhoneNumber] = useState('');
  const [error, setError] = useState('');
  const [isWaiverExpanded, setIsWaiverExpanded] = useState(false);
  
  // State for success feedback
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // State for direct fetch loading (mirrors ClientDashboardView pattern)
  const [directFetchDone, setDirectFetchDone] = useState(false);

  // If currentBooking is null but we have a bookingId, try to resolve it from Supabase
  useEffect(() => {
    if (currentBooking) return;

    const params = new URLSearchParams(window.location.search);
    const bookingId = selectedBookingId || params.get('bookingId');


    if (!bookingId) {
      setDirectFetchDone(true);
      return;
    }

    // Second try: fetch through the public endpoint. Customer pages never query
    // Supabase directly — the anon key cannot read bookings once the lockdown
    // migration is applied. See lib/publicApi.ts.
    let cancelled = false;
    (async () => {
      try {
        const booking = await getPublicBooking(bookingId);
        if (!cancelled) {
          useStore.getState().injectBooking(booking);
          useStore.setState({ currentBooking: booking, selectedBookingId: bookingId });
        }
      } catch (err) {
        console.error('[ClientWaiver] Public fetch failed:', err);
      } finally {
        if (!cancelled) setDirectFetchDone(true);
      }
    })();

    return () => { cancelled = true; };
  }, [currentBooking, selectedBookingId]);

  // No longer need manual resize logic — signature_pad v5 handles pointer events natively

  if (!currentBooking) {
    if (!directFetchDone) {
      return (
        <div className="min-h-screen bg-[#0B0C10] flex items-center justify-center text-white">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-10 h-10 text-cyan-400 animate-spin" />
            <p className="text-gray-400 text-sm">Loading waiver...</p>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-[#0B0C10] flex items-center justify-center text-white">
        <div className="max-w-md w-full text-center px-4">
          <AlertCircle className="mx-auto text-yellow-500 mb-4" size={48} />
          <h2 className="text-2xl font-bold text-white mb-2">Booking Not Found</h2>
          <p className="text-gray-400 text-sm">The link you clicked may be invalid or expired. Please contact our events team.</p>
        </div>
      </div>
    );
  }

  const signedWaivers = currentBooking.waivers || [];

  const isCorporateEvent = checkIsCorporateEvent(currentBooking) || checkIsSchoolEvent(currentBooking);
  const isBday = isBirthdayEvent(currentBooking);
  const isChaosKarts = isBday && (currentBooking.experience === 'Chaos Karts' || currentBooking.experience === 'Both');
  const isPacMan = isBday && currentBooking.experience === 'Pac-Man Live';
  const isHyperTag = isBday && currentBooking.experience === 'Hyper Tag';
  const isThemed = isChaosKarts || isPacMan || isHyperTag;

  const isCorpChaosKarts = isCorporateEvent && (currentBooking.experience === 'Chaos Karts' || currentBooking.experience === 'Both');
  const isCorpPacMan = isCorporateEvent && currentBooking.experience === 'Pac-Man Live';
  const isCorpHyperTag = isCorporateEvent && currentBooking.experience === 'Hyper Tag';
  const hasThemedBackground = isThemed || isCorpChaosKarts || isCorpPacMan || isCorpHyperTag;

  const parsedAge = age === '' ? null : Number(age);
  const isUnder18 = parsedAge !== null && parsedAge < 18;
  const isUnder11 = parsedAge !== null && parsedAge < 11;

  const requiresHeightConfirmation = !isCorporateEvent && isChaosKarts && isUnder11;
  const requiresGuardianDetails = !isCorporateEvent && isUnder18;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // handleSubmit is now async (the signature upload), so a double-tap could
    // otherwise create two waivers.
    if (isSubmitting) return;

    if (!firstName.trim() || !lastName.trim() || (!isCorporateEvent && !age)) {
      setError('Please fill in all required fields.');
      return;
    }

    if (requiresHeightConfirmation && !heightConfirmed) {
      setError('Please confirm the minimum height requirement.');
      return;
    }

    if (requiresGuardianDetails && (!guardianFirstName.trim() || !guardianLastName.trim() || !guardianPhoneNumber.trim())) {
      setError('Parent/Guardian details (including phone number) are required for participants under 18.');
      return;
    }

    if (!sigCanvas.current || sigCanvas.current.isEmpty()) {
      setError('Please provide a signature.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signatureDataUrl = sigCanvas.current.getTrimmedCanvas().toDataURL('image/png');
      const waiverId = `wv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // Upload to Storage; on any failure fall back to embedding the data URL
      // so a customer on flaky venue wifi is never blocked from signing.
      const signaturePath = await uploadWaiverSignature(currentBooking.id, waiverId, signatureDataUrl);

      const newWaiver: Waiver = {
        id: waiverId,
        bookingId: currentBooking.id,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        age: isCorporateEvent ? '' : Number(age),
        heightConfirmed: requiresHeightConfirmation ? heightConfirmed : true,
        guardianFirstName: requiresGuardianDetails ? guardianFirstName.trim() : undefined,
        guardianLastName: requiresGuardianDetails ? guardianLastName.trim() : undefined,
        guardianPhoneNumber: requiresGuardianDetails ? guardianPhoneNumber.trim() : undefined,
        ...(signaturePath ? { signaturePath } : { signatureDataUrl }),
        signedAt: new Date().toISOString(),
        status: 'Signed'
      };

      // Must await: on a public route this goes to /api/submit-waiver and
      // rejects if the write failed. Showing the success screen regardless is
      // how a lost waiver would go unnoticed by both customer and staff.
      await addWaiver(currentBooking.id, newWaiver);
      setIsSuccess(true);
    } catch (err) {
      console.error('[ClientWaiver] Submit failed:', err);
      setError(err instanceof PublicApiError
        ? err.message
        : 'Could not save your waiver. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const clearSignature = () => {
    sigCanvas.current?.clear();
  };

  const handleSignAnother = () => {
    setFirstName('');
    setLastName('');
    setAge('');
    setHeightConfirmed(false);
    setGuardianFirstName('');
    setGuardianLastName('');
    setGuardianPhoneNumber('');
    setIsSuccess(false);
  };

  const getOrdinalAge = (age: number | '') => {
    if (age === '' || !age) return '';
    const num = typeof age === 'number' ? age : parseInt(age, 10);
    if (isNaN(num)) return '';
    const s = ["th", "st", "nd", "rd"];
    const v = num % 100;
    return num + (s[(v - 20) % 10] || s[v] || s[0]) + ' ';
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0C10] font-sans selection:bg-neon-blue selection:text-black relative overscroll-contain">
      {hasThemedBackground ? (
        <div className="fixed inset-0 z-0 bg-black pointer-events-none">
          {/* Desktop background is fixed and full screen */}
          <div 
            className="hidden md:block w-full h-full bg-cover bg-center bg-no-repeat"
            style={{ 
              backgroundImage: `url(/assets/${(isPacMan || isCorpPacMan) ? 'pminvite.png' : (isHyperTag || isCorpHyperTag) ? 'hti.jpg' : 'ckinvite.png'})`,
              filter: isPacMan ? 'contrast(1.15) saturate(1.1) brightness(1.02)' : 'none',
            }}
          />
          {isPacMan && <div className="hidden md:block absolute inset-0 bg-gradient-to-b from-black/20 via-[#0B0C10]/50 to-[#0B0C10]" />}
        </div>
      ) : (
        <BackgroundBeams className="opacity-20 fixed inset-0 z-0 pointer-events-none" />
      )}
      
      {/* Top Banner Area (Themed for Birthday and Corporate) */}
      {(isBday && currentBooking.celebrantName) || isCorporateEvent ? (
        <div className={`relative px-4 w-full z-10 flex flex-col items-center overflow-hidden ${hasThemedBackground ? 'pt-[7.5rem] sm:pt-[8.5rem] md:pt-[22rem] pb-6 md:pb-4' : 'pt-16 pb-8'}`}>
          
          {/* Mobile background image inside the banner */}
          {hasThemedBackground && (
            <div className="absolute inset-0 z-0 md:hidden pointer-events-none bg-cover bg-center bg-no-repeat"
                 style={{ 
                   backgroundImage: `url(/assets/${(isPacMan || isCorpPacMan) ? 'pminvite.png' : (isHyperTag || isCorpHyperTag) ? 'hti.jpg' : 'ckinvite.png'})`,
                   filter: isPacMan ? 'contrast(1.15) saturate(1.1) brightness(1.02)' : 'none',
                 }}>
               <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-[#0B0C10] to-transparent" />
            </div>
          )}

          {hasThemedBackground && (isChaosKarts || isCorpChaosKarts) && (
            <div className="absolute top-8 md:top-0 left-0 right-0 h-[4rem] sm:h-[5rem] md:h-[22rem] flex items-center justify-center pointer-events-none p-4 z-10">
              <img 
                src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png" 
                alt="Chaos Karts" 
                className="w-1/2 max-w-[130px] sm:max-w-[150px] md:max-w-[200px] lg:max-w-[250px] object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.4)]" 
              />
            </div>
          )}
          {hasThemedBackground && (isPacMan || isCorpPacMan) && (
            <div className="absolute top-8 md:top-0 left-0 right-0 h-[4rem] sm:h-[5rem] md:h-[22rem] flex items-center justify-center pointer-events-none p-4 z-10">
              <img 
                src="/assets/pm1.png" 
                alt="Pac-Man" 
                className="w-1/2 max-w-[100px] sm:max-w-[150px] md:max-w-[200px] lg:max-w-[250px] object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.4)]" 
              />
            </div>
          )}
          {hasThemedBackground && (isHyperTag || isCorpHyperTag) && (
            <div className="absolute top-8 md:top-0 left-0 right-0 h-[4rem] sm:h-[5rem] md:h-[22rem] flex items-center justify-center pointer-events-none p-4 z-10">
              <img 
                src="/assets/hypert.png" 
                alt="Hyper Tag" 
                className="w-1/2 max-w-[100px] sm:max-w-[150px] md:max-w-[200px] lg:max-w-[250px] object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.4)]" 
              />
            </div>
          )}
          {/* Background image container for non-themed events */}
          {!hasThemedBackground && (
            <div className="absolute inset-0 z-0 bg-black overflow-hidden">
              <div 
                className="w-full h-full bg-cover bg-center md:bg-cover md:bg-bottom bg-no-repeat opacity-60"
                style={{ backgroundImage: 'url(/assets/party_invite_bg_clean.png)' }}
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#0B0C10] via-transparent to-[#0B0C10]/20" />
            </div>
          )}
          <div className={`relative z-10 w-full mx-auto text-center ${hasThemedBackground ? 'max-w-5xl pb-4' : 'max-w-2xl border-b border-gray-800 pb-12'}`}>
            {!hasThemedBackground && isBday && (
              <h3 className="text-neon-pink text-lg font-bold uppercase tracking-[0.2em] mb-4">You're Invited!</h3>
            )}
            <h1 
              className={`font-display font-black uppercase tracking-widest leading-tight drop-shadow-2xl flex flex-wrap justify-center gap-x-2 transition-all duration-300 ${
                hasThemedBackground ? 'text-[22px] sm:text-3xl md:text-5xl mt-2 md:mt-8 lg:mt-12 mb-4 md:mb-8 lg:mb-12 z-10' : 'text-white text-4xl md:text-5xl mb-6'
              }`}
            >
              {hasThemedBackground ? (
                <span 
                  className="text-transparent bg-clip-text bg-[length:100%_100%] bg-center bg-no-repeat"
                  style={{ backgroundImage: 'url(/assets/wtexti.png)' }}
                >
                  {isCorporateEvent ? `${currentBooking.companyName || (checkIsSchoolEvent(currentBooking) ? 'Your School Event' : 'Your Corporate Event')}` : `Celebrate ${currentBooking.celebrantName}'s ${getOrdinalAge(currentBooking.celebrantAge)}Birthday!`}
                </span>
              ) : (
                <>
                  {isCorporateEvent ? (
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-600">{currentBooking.companyName || 'Your Corporate Event'}</span>
                  ) : (
                    <>Celebrate <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-600">{currentBooking.celebrantName}'s </span>{getOrdinalAge(currentBooking.celebrantAge)}Birthday!</>
                  )}
                </>
              )}
            </h1>
            

            <div className={`flex justify-center items-start text-gray-300 z-10 ${hasThemedBackground ? 'flex-row gap-3 sm:gap-6 md:gap-14 mt-3 md:mt-6' : 'flex-col md:flex-row gap-6 md:gap-12 mt-8'}`}>

               <div className="flex flex-col items-center">
                 <div className="mb-1 md:mb-2">
                   <IsometricIcon src="/assets/icon_date_white.png" alt="Date" />
                 </div>
                 <span className="font-bold text-[13px] sm:text-base md:text-[21px] text-center text-white drop-shadow-md">
                   {new Date(currentBooking.date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric'})}
                 </span>
               </div>
               
               <div className="flex flex-col items-center">
                 <div className="mb-1 md:mb-2">
                   <IsometricIcon src="/assets/icon_time_white.png" alt="Time" />
                 </div>
                 <span className="font-bold text-[13px] sm:text-base md:text-[21px] text-center text-white drop-shadow-md">
                   {(() => {
                     const startTime = currentBooking.time;
                     const timeline = currentBooking.timeline || [];
                     if (!startTime || timeline.length === 0) return startTime;
                     
                     const totalDuration = timeline.reduce((acc, item) => acc + (item.isConcurrent ? 0 : item.durationMinutes), 0);
                     const match = startTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
                     if (!match) return startTime;
                     
                     let hours = parseInt(match[1], 10);
                     const minutes = parseInt(match[2], 10);
                     const ampm = match[3];

                     if (ampm) {
                       if (ampm.toLowerCase() === 'pm' && hours < 12) hours += 12;
                       if (ampm.toLowerCase() === 'am' && hours === 12) hours = 0;
                     }
                     
                     const endTotalMinutes = hours * 60 + minutes + totalDuration;
                     const endHours = Math.floor(endTotalMinutes / 60) % 24;
                     const endMinutesStr = String(endTotalMinutes % 60).padStart(2, '0');
                     
                     let endStr = '';
                     if (ampm) {
                       const endAmPm = endHours >= 12 ? 'PM' : 'AM';
                       const displayHours = endHours % 12 || 12;
                       endStr = `${displayHours}:${endMinutesStr} ${endAmPm}`;
                     } else {
                       endStr = `${String(endHours).padStart(2, '0')}:${endMinutesStr}`;
                     }
                     
                     return `${startTime} - ${endStr}`;
                   })()}
                 </span>
                 <span className="font-bold text-[9px] md:text-sm uppercase tracking-widest mt-0.5 md:mt-1 text-center text-white drop-shadow-md">Arrival Prefered<br className="md:hidden" /> 10 Minutes prior</span>
               </div>

               <a 
                 href="https://www.google.com/maps/place/chaos+karts+uae/data=!4m2!3m1!1s0x3e5f6b0248ab7887:0xa63c24ed28262e0b?sa=X&ved=1t:242&ictx=111"
                 target="_blank"
                 rel="noopener noreferrer"
                 className="flex flex-col items-center group cursor-pointer"
               >
                 <div className="mb-1 md:mb-2 group-hover:scale-105 transition-transform">
                   <IsometricIcon src="/assets/icon_location_white.png" alt="Location" />
                 </div>
                 <span className="font-bold text-[13px] sm:text-base md:text-[21px] transition-colors text-center text-white drop-shadow-md group-hover:text-neon-blue">Active Games</span>
               </a>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative pt-16 pb-8 px-4 w-full z-10 flex flex-col items-center overflow-hidden">
             <div className="relative z-10 max-w-2xl w-full mx-auto text-center border-b border-gray-800 pb-10">
                <h1 className="text-4xl md:text-5xl font-display font-bold text-white mb-2 leading-tight drop-shadow-2xl">
                  Booking Details
                </h1>

                <div className="flex justify-center items-center flex-wrap gap-6 mt-6 text-gray-300">
                    <span className="font-medium flex items-center gap-2 px-3 py-1 bg-gray-900/50 border border-gray-800 rounded-full">
                       <Calendar size={18} className="text-neon-blue" />
                       {new Date(currentBooking.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                    <span className="font-medium flex items-center gap-2">
                       <Clock size={18} className="text-neon-blue" />
                       {currentBooking.time}
                    </span>
                 </div>
             </div>
        </div>
      )}

      {/* Main Form container */}
      <div className="relative z-10 max-w-4xl w-full mx-auto px-4 pb-20">
        
        {isSuccess ? (
          <div className="bg-[#1A1C23]/80 backdrop-blur-md border border-green-500/30 rounded-2xl p-8 sm:p-12 text-center shadow-2xl animate-in zoom-in-95 duration-500 will-change-transform">
            <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle size={40} className="text-green-400" />
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-white mb-4 font-display">Waiver Signed Successfully!</h2>
            <p className="text-gray-400 mb-10 max-w-md mx-auto">
              Thank you for completing the participant waiver. Your details have been submitted securely for the event.
            </p>
            {signedWaivers.length < currentBooking.groupSize ? (
              <button
                 onClick={handleSignAnother}
                 className="bg-transparent border border-neon-blue text-neon-blue hover:bg-neon-blue/10 px-8 py-3 rounded-lg font-bold uppercase tracking-wider transition-all"
              >
                Sign another waiver
              </button>
            ) : (
              <div className="bg-neon-blue/10 border border-neon-blue/50 rounded-xl p-4 mt-6 inline-block">
                <p className="text-neon-blue font-bold tracking-wider">All {currentBooking.groupSize} waivers have been signed.</p>
              </div>
            )}
          </div>
        ) : signedWaivers.length >= currentBooking.groupSize ? (
          <div className="bg-[#1A1C23]/80 backdrop-blur-md border border-gray-800/80 rounded-2xl p-8 sm:p-12 text-center shadow-2xl animate-in zoom-in-95 duration-500 will-change-transform">
            <div className="w-20 h-20 bg-neon-blue/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle size={40} className="text-neon-blue" />
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-white mb-4 font-display">All Waivers Signed</h2>
            <p className="text-gray-400 max-w-md mx-auto">
              The maximum number of participants for this booking ({currentBooking.groupSize}) have already signed their waivers. Thank you.
            </p>
          </div>
        ) : (
          <div className="relative overflow-hidden bg-[#1A1C23]/80 backdrop-blur-md border border-gray-800/80 rounded-2xl p-6 sm:p-10 shadow-2xl will-change-transform">
            <BackgroundBeams className="opacity-100 mix-blend-screen mix-blend-plus-lighter" />
            <form onSubmit={handleSubmit} className="relative z-10 space-y-10">
              
              <div className="border-b border-gray-800 pb-4">
                <h2 className="text-2xl font-bold text-white mb-2 font-display">Participant Details</h2>
                <p className="text-gray-400 text-sm">Please provide the details of the person participating in the event.</p>
              </div>

              {error && (
                <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-4 rounded-xl flex items-start gap-3">
                  <AlertCircle size={20} className="shrink-0 mt-0.5" />
                  <p className="text-sm">{error}</p>
                </div>
              )}

              {/* Participant Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-400 mb-2 font-bold">First Name *</label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full bg-[#0D0F14] border border-gray-700/80 rounded-xl p-4 text-white focus:border-neon-blue outline-none transition-colors shadow-inner"
                    placeholder="Enter first name"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-400 mb-2 font-bold">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full bg-[#0D0F14] border border-gray-700/80 rounded-xl p-4 text-white focus:border-neon-blue outline-none transition-colors shadow-inner"
                    placeholder="Enter last name"
                  />
                </div>
                {!isCorporateEvent && (
                  <div className="sm:col-span-2 md:col-span-1">
                    <label className="block text-xs uppercase tracking-wider text-gray-400 mb-2 font-bold">Age *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      max="100"
                      value={age}
                      onChange={(e) => setAge(e.target.value ? Number(e.target.value) : '')}
                      className="w-full bg-[#0D0F14] border border-gray-700/80 rounded-xl p-4 text-white focus:border-neon-blue outline-none transition-colors shadow-inner"
                      placeholder="Enter age"
                    />
                  </div>
                )}
              </div>

              {requiresHeightConfirmation && (
                <div className="mt-4 p-5 bg-[#0D0F14]/80 border border-gray-700/50 rounded-xl">
                  <label className="flex items-center gap-4 cursor-pointer group">
                    <div className="relative flex items-center justify-center shrink-0">
                      <input
                        type="checkbox"
                        checked={heightConfirmed}
                        onChange={(e) => setHeightConfirmed(e.target.checked)}
                        className="peer sr-only"
                      />
                      <div className="w-7 h-7 rounded border-2 border-gray-600 peer-checked:border-neon-blue peer-checked:bg-neon-blue/20 transition-all"></div>
                      <CheckCircle className="absolute pointer-events-none text-neon-blue w-5 h-5 opacity-0 peer-checked:opacity-100 transition-opacity drop-shadow-[0_0_8px_rgba(0,243,255,0.8)]" />
                    </div>
                    <span className="text-sm md:text-base font-medium text-gray-300 group-hover:text-white transition-colors">
                      I confirm that the participant is a minimum of 125cm in height. *
                    </span>
                  </label>
                </div>
              )}

              {/* Parent/Guardian Details (Conditional) */}
              <div className={`transition-all duration-300 overflow-hidden ${requiresGuardianDetails ? 'max-h-96 opacity-100 mt-10' : 'max-h-0 opacity-0 mt-0 pointer-events-none'}`}>
                 <h3 className="text-lg font-bold text-white border-b border-gray-800 pb-3 flex flex-wrap items-center gap-3 mb-6">
                  Parent/Guardian Details
                  <span className="text-xs text-neon-pink font-normal px-3 py-1 border border-neon-pink/30 bg-neon-pink/10 rounded-full shrink-0">Required for Under 18</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-gray-400 mb-2 font-bold">First Name *</label>
                    <input
                      type="text"
                      value={guardianFirstName}
                      onChange={(e) => setGuardianFirstName(e.target.value)}
                      className="w-full bg-[#0D0F14] border border-gray-700/80 rounded-xl p-4 text-white focus:border-neon-blue outline-none transition-colors shadow-inner"
                      placeholder="Guardian first name"
                    />
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-gray-400 mb-2 font-bold">Last Name *</label>
                    <input
                      type="text"
                      value={guardianLastName}
                      onChange={(e) => setGuardianLastName(e.target.value)}
                      className="w-full bg-[#0D0F14] border border-gray-700/80 rounded-xl p-4 text-white focus:border-neon-blue outline-none transition-colors shadow-inner"
                      placeholder="Guardian last name"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs uppercase tracking-wider text-gray-400 mb-2 font-bold">Phone Number *</label>
                    <input
                      type="tel"
                      value={guardianPhoneNumber}
                      onChange={(e) => setGuardianPhoneNumber(e.target.value)}
                      className="w-full bg-[#0D0F14] border border-gray-700/80 rounded-xl p-4 text-white focus:border-neon-blue outline-none transition-colors shadow-inner"
                      placeholder="Guardian phone number"
                    />
                  </div>
                </div>
              </div>

              {/* Legal Waiver Texts */}
              <div className="space-y-4 pt-6 mt-6 border-t border-gray-800">
                <div className="flex justify-between items-end border-b border-gray-800 pb-3">
                  <h3 className="text-xl font-bold text-white">Terms & Conditions</h3>
                  <button 
                    type="button" 
                    onClick={() => setIsWaiverExpanded(true)}
                    className="text-xs flex items-center gap-1.5 text-neon-blue hover:text-white transition-colors border border-neon-blue/30 bg-neon-blue/10 hover:bg-neon-blue/20 px-3 py-1.5 rounded-md"
                  >
                    <Maximize2 size={14} /> Fullscreen
                  </button>
                </div>
                
                <div className="bg-[#0D0F14] border border-gray-800 rounded-xl p-6 h-80 overflow-y-auto text-sm text-gray-300 space-y-6 custom-scrollbar leading-relaxed">
                  <WaiverText />
                </div>
              </div>

              {/* Signature Area */}
              <div className="space-y-4 pt-6">
                <div className="flex justify-between items-end border-b border-gray-800 pb-3">
                  <h3 className="text-xl font-bold text-white">Digital Signature</h3>
                  <button 
                    type="button" 
                    onClick={clearSignature}
                    className="text-sm font-medium text-gray-400 hover:text-white transition-colors bg-gray-800/50 hover:bg-gray-800 px-3 py-1 rounded"
                  >
                    Clear Signature
                  </button>
                </div>
                
                <div tabIndex={0} className="bg-white rounded-xl border-4 border-[#0D0F14] shadow-[0_0_0_1px_rgba(255,255,255,0.1)] overflow-hidden w-full h-56 md:h-64 cursor-crosshair focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-blue focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0C10]">
                    <SignaturePad
                      ref={sigCanvas}
                      penColor="black"
                      canvasProps={{
                        className: "cursor-crosshair",
                        style: { touchAction: 'none' }
                      }}
                    />
                </div>
                <p className="text-xs text-gray-500 text-center uppercase tracking-wider font-bold">
                  Please sign inside the box above using your mouse or finger
                </p>
              </div>

              <div className="pt-8 flex justify-center">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full md:w-auto md:min-w-[300px] text-white font-extrabold text-lg px-8 py-4 rounded-xl shadow-[0_0_25px_rgba(0,243,255,0.3)] hover:shadow-[0_0_35px_rgba(0,243,255,0.5)] transition-all hover:-translate-y-1 uppercase tracking-widest bg-cover bg-center border-2 border-cyan-400/30 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 flex items-center justify-center gap-3"
                  style={{ backgroundImage: 'url(/assets/sign.png)' }}
                >
                  {isSubmitting && <Loader2 className="animate-spin" size={20} />}
                  {isSubmitting ? 'Signing…' : 'Agree & Sign Waiver'}
                </button>
              </div>

            </form>
          </div>
        )}

      </div>

      {/* Signed Waivers List (Hidden for privacy) */}

      {/* Fullscreen Overlay for Liability Waiver */}
      {isWaiverExpanded && (
        <div className="fixed inset-0 z-[200] flex flex-col bg-[#0B0C10] animate-in zoom-in-95 duration-200">
          <div className="sticky top-0 z-20 bg-[#0B0C10]/95 backdrop-blur-md p-4 border-b border-gray-800 flex justify-between items-center shadow-lg">
            <h2 className="text-lg md:text-xl font-display font-bold text-white flex items-center gap-2">
              Participant Waiver Details
            </h2>
            <button
              type="button"
              onClick={() => setIsWaiverExpanded(false)}
              className="text-gray-400 hover:text-white px-3 md:px-4 py-2 rounded-lg hover:bg-gray-800 transition-colors flex items-center gap-2 text-sm font-medium border border-gray-700"
            >
              <Minimize2 size={16} /> <span className="hidden md:inline">Close Fullscreen</span><span className="md:hidden">Close</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 sm:p-8 custom-scrollbar">
            <div className="max-w-4xl mx-auto bg-gray-900/50 border border-gray-800 rounded-2xl p-6 sm:p-10 text-sm sm:text-base text-gray-300 space-y-8 leading-relaxed shadow-2xl">
              <WaiverText />
            </div>
          </div>
          <div className="p-4 border-t border-gray-800 bg-[#0B0C10] flex justify-end shadow-[0_-4px_20px_rgba(0,0,0,0.5)]">
              <button
                type="button"
                onClick={() => setIsWaiverExpanded(false)}
                className="bg-neon-blue hover:bg-neon-blue/80 text-black font-bold uppercase tracking-wider text-sm md:text-base border-none shadow-[0_0_15px_rgba(0,243,255,0.4)] px-6 py-3 md:py-2.5 rounded-lg transition-all w-full md:w-auto"
              >
                Done Reading
              </button>
          </div>
        </div>
      )}

    </div>
  );
};
