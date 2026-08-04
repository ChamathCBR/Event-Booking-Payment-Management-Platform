import React, { useState, useEffect, useMemo } from 'react';
import { useStore, calculateAddonsPrice } from '../store';
import { buildExtendedTimeline, calculateEventEndTime } from '../lib/scheduling';
import { createAdminAddonNotificationHtml } from '../services/email';
import { getPublicBooking, PublicApiError } from '../lib/publicApi';
import { Booking } from '../types';
import { 
  Calendar, 
  MapPin, 
  Users, 
  Clock, 
  CreditCard, 
  CheckCircle, 
  Mail, 
  Copy,
  FileText,
  Gift,
  ExternalLink,
  Activity,
  Eye,
  X,
  Printer,
  Loader2
} from 'lucide-react';

import { generateInvoiceHtml, sendInvoiceEmail } from '../services/invoice';

import { Button } from './ui/Button';
const MagicRings = React.lazy(() => import('./ui/MagicRings'));

import { getExperienceDescription, formatAge } from '../lib/utils';
import { EventFlow } from './EventFlow';
import { ThemeDropdown } from './ThemeDropdown';
import { useDevice } from '../lib/useDevice';


const DashboardIcon = ({ src }: { src: string }) => (
  <div className="relative w-20 h-20 -ml-2 flex items-center justify-center shrink-0">
    <img
      src={src}
      loading="lazy"
      className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)] transition-transform duration-500 hover:-translate-y-1.5 hover:scale-105"
      alt="Dashboard Icon"
    />
  </div>
);

export const ClientDashboardView: React.FC = () => {
  const currentBooking = useStore(state => state.currentBooking);
  const requestBookingAddons = useStore(state => state.requestBookingAddons);
  const selectedBookingId = useStore(state => state.selectedBookingId);
  const deviceInfo = useDevice();
  const [copied, setCopied] = useState(false);
  const [isPayingBalance, setIsPayingBalance] = useState(false);
  const [isEmailingInvoice, setIsEmailingInvoice] = useState(false);
  const [openPlatterPopup, setOpenPlatterPopup] = useState<string | null>(null);
  const [directFetchDone, setDirectFetchDone] = useState(false);

  // If currentBooking is null but we have a bookingId, try to resolve it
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
        console.error('[ClientDashboard] Public fetch failed:', err);
      } finally {
        if (!cancelled) setDirectFetchDone(true);
      }
    })();

    return () => { cancelled = true; };
  }, [currentBooking, selectedBookingId]);

  const platterInclusions: Record<string, string[]> = {
    pizzaPlatter: [
      '1 Margherita Pizza',
      '1 Pepperoni Pizza',
      '1 Chicken BBQ Pizza',
      '10 Chicken Wings',
      '2x French Fries Portion',
    ],
    nachosPlatter: [
      '3x Nachos Portions',
      '10 Chicken Wings',
      '10 Mozzarella Sticks',
      '10 Chicken Strips',
      '2x French Fries Portion',
    ],
    wingsPlatter: [
      '15 Chicken Strips',
      '20 Mozzarella Sticks',
      '10 Chicken Wings',
      '5x Popcorn Cups',
    ],
  };

  const defaultAddons = { extraRace: 0, goodieBags: 0, photographer: 0, pizzaPlatter: 0, nachosPlatter: 0, wingsPlatter: 0, themedDecoration: '', hyperTagSession: 0 };
  const confirmedAddons = currentBooking?.addons || currentBooking?.proposalData?.addons || defaultAddons;
  
  const [stagedAddons, setStagedAddons] = useState(currentBooking?.pendingAddons || confirmedAddons);
  const [addonsError, setAddonsError] = useState<string | null>(null);

  useEffect(() => {
    if (currentBooking) {
      const next = currentBooking.pendingAddons || currentBooking.addons || currentBooking.proposalData?.addons || defaultAddons;
      setStagedAddons(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
    }
  }, [currentBooking?.pendingAddons, currentBooking?.addons, currentBooking?.proposalData?.addons]);

  const isDirty = useMemo(() => {
    const base = currentBooking?.pendingAddons || confirmedAddons || {};
    const allKeys = new Set([...Object.keys(stagedAddons), ...Object.keys(base)]);
    for (const key of allKeys) {
      const stagedVal = stagedAddons[key as keyof typeof stagedAddons] || 0;
      const baseVal = base[key as keyof typeof base] || 0;
      if (stagedVal !== baseVal) return true;
    }
    return false;
  }, [stagedAddons, currentBooking?.pendingAddons, confirmedAddons]);

  const calculatedEndTime = useMemo(() => {
    return calculateEventEndTime(
      currentBooking?.timeline,
      currentBooking?.time,
      confirmedAddons,
      currentBooking?.experience,
      currentBooking?.groupSize
    );
  }, [currentBooking?.timeline, currentBooking?.time, currentBooking?.experience, confirmedAddons, currentBooking?.groupSize]);

  const handlePayBalance = async () => {
    try {
      setIsPayingBalance(true);
      const res = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          booking: currentBooking, 
          finalPrice, 
          paymentType: 'balance', 
          amountToPay: remainingPayment 
        }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert('Failed to generate payment link: ' + (data.error || 'Unknown error'));
      }
    } catch (e: any) {
      alert('Error: ' + e.message);
    } finally {
      setIsPayingBalance(false);
    }
  };

  if (!currentBooking) {
    if (!directFetchDone) {
      return (
        <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-10 h-10 text-cyan-400 animate-spin" />
            <p className="text-gray-400 text-sm">Loading your dashboard...</p>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full text-center">
          <h2 className="text-2xl font-bold text-white mb-2">Booking Not Found</h2>
          <p className="text-gray-400 text-sm">The link you clicked may be invalid or expired. Please contact our events team.</p>
        </div>
      </div>
    );
  }

  if (currentBooking.status === 'declined' || currentBooking.status === 'cancelled') {
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full text-center">
          <X className="mx-auto text-red-500 mb-4" size={48} />
          <h2 className="text-2xl font-bold text-white mb-2">Booking No Longer Available</h2>
          <p className="text-gray-400 text-sm">
            This booking has been {currentBooking.status}. If you believe this is an error or would like to make a new booking, please contact our events team.
          </p>
          <a
            href="mailto:events@activegames.ae"
            className="inline-block mt-6 px-6 py-3 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors text-sm"
          >
            <Mail className="inline mr-2" size={16} />
            Contact Events Team
          </a>
        </div>
      </div>
    );
  }

  const baseUrl = (typeof window !== 'undefined' && window.location.origin) 
    ? window.location.origin 
    : 'https://activegamesevents.com';
    
  const waiverUrl = `${baseUrl}/?view=waiver&bookingId=${currentBooking.id}`;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 }).format(amount);
  };

  const handleCopyWaiverLink = () => {
    navigator.clipboard.writeText(waiverUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Derived values for billing
  const basePrice = Number(currentBooking?.totalPrice) || 0;
  const isPacMan = currentBooking?.experience === 'Pac-Man Live';
  const extraSessionPrice = isPacMan ? 1440 : (currentBooking?.addons?.extraRacePrice || 180);
  
  const addonsTotal = currentBooking ? calculateAddonsPrice(currentBooking, confirmedAddons) : 0;
  const totalDiscounts = (currentBooking?.transactions || [])
    .filter((tx: any) => tx.type === 'discount')
    .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0);
  const finalPrice = Math.max(0, basePrice + addonsTotal - totalDiscounts);
  
  const depositPaid = currentBooking?.deposit || 0;
  const isFullyPaid = depositPaid >= finalPrice && finalPrice > 0;
  const remainingPayment = Math.max(0, finalPrice - depositPaid);

  const handleUpdateAddon = (key: keyof typeof stagedAddons, delta: number) => {
    const currentVal = stagedAddons[key];
    const numericVal = typeof currentVal === 'number' ? currentVal : 0;
    const newVal = Math.max(0, numericVal + delta);
    setStagedAddons({ ...stagedAddons, [key]: newVal });
  };

  const handleSetAddon = (key: keyof typeof stagedAddons, value: string | number) => {
    setStagedAddons({ ...stagedAddons, [key]: value });
  };

  const handleRequestAddons = async () => {
    if (currentBooking) {
      try {
        const htmlContent = createAdminAddonNotificationHtml(currentBooking, stagedAddons, '');
        const apiUrl = import.meta.env.VITE_API_URL || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
        await fetch(`${apiUrl}/api/notify-admin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subject: `New Add-on Request for ${currentBooking.customer.name}`,
            htmlContent
          })
        });
      } catch (err) {
        console.error('Failed to send admin notification:', err);
      }
      // Must await — on a public route this goes to /api/request-addons and
      // rejects if the write failed. Without this the UI shows "Pending
      // Confirmation" for a request that was never recorded.
      try {
        setAddonsError(null);
        await requestBookingAddons(currentBooking.id, stagedAddons);
      } catch (err) {
        console.error('[ClientDashboard] Add-on request failed:', err);
        setAddonsError(err instanceof PublicApiError
          ? err.message
          : 'Could not send your add-on request. Please try again.');
      }
    }
  };

  const hasPendingAddons = !!currentBooking?.pendingAddons;

  const displayAddons = stagedAddons; // For Gantt chart downstream use

  const renderGanttChart = () => {
    if (!currentBooking.timeline || currentBooking.timeline.length === 0) {
      return (
        <div className="mt-8">
          <div className="w-full rounded-[22px]">
            <div className="relative z-10 bg-[#11131A] rounded-[20px] overflow-hidden w-full h-full p-6 text-center">
              <div className="absolute inset-0 bg-gradient-to-br from-cyan-900/5 via-transparent to-purple-900/5 pointer-events-none" />
              <div className="relative z-10">
                <Clock className="text-gray-600 mx-auto mb-3" size={32} />
                <p className="text-gray-500 text-sm">Timeline not generated yet.</p>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const extendedTimeline = buildExtendedTimeline(currentBooking.timeline, confirmedAddons, currentBooking.experience, currentBooking.groupSize);

    return <EventFlow timeline={extendedTimeline} time={currentBooking.time} booking={currentBooking} minimal />;
  };

  return (
    <div 
      className="min-h-[100dvh] relative w-full bg-[#0a0a12] overflow-x-clip"
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom) + 3rem)"
      }}
    >
      
      {/* Background aesthetics — skip Three.js MagicRings on mobile devices (prevents crashes and freezes) */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        {!(deviceInfo.isMobile || deviceInfo.isTouchDevice) ? (
          <React.Suspense fallback={null}>
            <MagicRings colors={['#00f3ff', '#3BAAFF', '#9B5BFF', '#E03FBB', '#FF5533']} speed={0.8} ringCount={3} opacity={0.3} />
          </React.Suspense>
        ) : (
          <div className="w-full h-full" style={{
            background: 'radial-gradient(ellipse at 50% 50%, rgba(0,243,255,0.08) 0%, rgba(59,170,255,0.05) 25%, rgba(155,91,255,0.03) 50%, transparent 70%)',
          }} />
        )}
      </div>
      <div className={`absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,243,255,0.03),transparent_60%)] pointer-events-none ${deviceInfo.isMobile ? 'transform-gpu' : ''}`}></div>

      <div className="container relative z-10 mx-auto px-4 py-4 md:py-8 max-w-5xl">
        <div className="flex flex-col items-center mb-6 md:mb-10 text-center">
          <div className="mx-auto mb-6 flex justify-center">
            <img
              src="/assets/isometric_logo_no_bg.png"
              alt="Active Games Logo"
              width={140}
              height={175}
              className="object-contain scale-[1.45]"
            />
          </div>
          <h1 className="text-[32px] sm:text-[40px] md:text-[48px] font-display font-black tracking-widest uppercase mb-2 bg-[linear-gradient(to_right,#3BAAFF,#9B5BFF,#E03FBB,#FF5533)] text-transparent bg-clip-text drop-shadow-sm break-words [overflow-wrap:anywhere]">
            {currentBooking.eventType.includes('Birthday') && currentBooking.celebrantName
              ? `${currentBooking.celebrantName.split(' ')[0]}'s ${currentBooking.celebrantAge ? formatAge(currentBooking.celebrantAge) + ' ' : ''}Birthday Dashboard`
              : currentBooking.eventType === 'Corporate' && currentBooking.companyName
                ? `${currentBooking.companyName} Dashboard`
                : `${currentBooking.customer.name.split(' ')[0]}'s Event Dashboard`}
          </h1>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          
          {/* Main Details Column */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Event Overview Card */}
            <div className="w-full rounded-[22px]">
              <div className="relative z-10 bg-transparent border border-white/10 rounded-[20px] overflow-hidden w-full h-full flex flex-col shadow-2xl">
              <div className={`relative z-10 p-4 sm:p-6 bg-white/10 ${deviceInfo.isAndroid ? 'bg-black/80' : (deviceInfo.isMobile || deviceInfo.isWindows) ? 'backdrop-blur-md' : 'backdrop-blur-md'} ring-1 ring-inset ring-white/20 shadow-2xl flex justify-between items-center will-change-transform`}>
                <div>
                   <h2 className="text-xl font-display font-bold text-white mb-1">Event Overview</h2>
                </div>
                <div className="hidden sm:block">
                </div>
              </div>
              
              <div className="relative overflow-hidden bg-[#11131A] flex-1">
                <div className="absolute inset-0 bg-gradient-to-br from-cyan-900/5 via-transparent to-purple-900/5 pointer-events-none" />
                <div className="relative z-10 p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
                  <>
                    <div className="flex items-center gap-4">
                      <div className="relative">
                        <DashboardIcon src="/assets/icon_date_white.png" />
                      </div>
                      <div>
                        <p className="text-gray-400 text-xs uppercase tracking-wider font-semibold mb-1">Date</p>
                        <p className="text-white font-medium">{new Date(currentBooking.date).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <DashboardIcon src="/assets/icon_time_white.png" />
                      <div>
                        <p className="text-gray-400 text-xs uppercase tracking-wider font-semibold mb-1">Time</p>
                        <p className="text-white font-medium">{currentBooking.time}{calculatedEndTime ? ` - ${calculatedEndTime}` : ''}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <DashboardIcon src="/assets/icon_group_white.png" />
                      <div>
                        <p className="text-gray-400 text-xs uppercase tracking-wider font-semibold mb-1">Group Size</p>
                        <p className="text-white font-medium">{currentBooking.groupSize} Pax</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <DashboardIcon src={currentBooking.experience?.includes('Chaos Karts') ? "/assets/icon_chaos_karts_v1.png" : currentBooking.experience?.includes('Pac-Man') ? "/assets/pacman_iso_glossy_transparent_nobase.png" : currentBooking.experience?.includes('Hyper Tag') ? "/assets/hyper_tag_icon.png" : "/assets/icon_controller_white.png"} />
                      <div>
                        <p className="text-gray-400 text-xs uppercase tracking-wider font-semibold mb-1">Experience</p>
                        <p className={`font-medium ${
                          currentBooking.experience?.includes('Chaos Karts')
                            ? 'text-transparent bg-clip-text bg-gradient-to-r from-[#af3dc0] via-[#595bd6] to-[#68deeb]'
                            : currentBooking.experience?.includes('Pac-Man')
                            ? 'text-transparent bg-clip-text bg-[linear-gradient(to_right,#FFFF00,#FFA800,#FF0000)]'
                            : 'text-white'
                        }`}>
                          {currentBooking.eventType?.toLowerCase() === 'birthday' || currentBooking.eventType === 'Corporate'
                            ? currentBooking.experience
                            : `${currentBooking.eventType} - ${currentBooking.experience}`}
                        </p>
                      </div>
                    </div>
                  </>
                </div>
              </div>
            </div>
            </div>

            {/* Action Required: Waivers & Invites */}
            <div className="w-full rounded-[22px]">
              <div className="relative z-10 w-full rounded-[20px] overflow-hidden bg-transparent border border-white/10 shadow-2xl">
              <div className={`p-4 sm:p-6 relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 bg-white/10 ${deviceInfo.isAndroid ? 'bg-black/80' : (deviceInfo.isMobile || deviceInfo.isWindows) ? 'backdrop-blur-md' : 'backdrop-blur-md'} ring-1 ring-inset ring-white/20 shadow-2xl will-change-transform`}>
                <div>
                   <h2 className={`text-xl font-display font-bold mb-2 flex items-center gap-2 ${currentBooking.waivers && currentBooking.waivers.length >= currentBooking.groupSize ? 'text-green-400' : 'text-white'}`}>
                      Digital Waivers & E-Invites
                   </h2>
                   <p className="text-gray-300 text-sm mb-4">
                     Please share the E-Invite link with all participants so they can sign the waiver before arrival.
                   </p>
                   
                   <div className="flex items-center gap-3">
                     <span className="text-sm text-gray-400">Completed:</span>
                     <span className={`text-sm font-bold px-2 py-0.5 rounded ${currentBooking.waivers && currentBooking.waivers.length >= currentBooking.groupSize ? 'bg-green-500/20 text-green-400' : 'bg-gray-800 text-white'}`}>
                       {currentBooking.waivers?.length || 0} / {currentBooking.groupSize}
                     </span>
                   </div>
                </div>
                
                <div className="w-full md:w-auto">
                   <div className="flex flex-col gap-3">
                     <button 
                        onClick={handleCopyWaiverLink}
                        className="group relative w-full md:w-64 overflow-hidden text-gray-900 font-bold py-3 rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-300 shadow-[0_0_20px_rgba(178,162,183,0.2)] hover:shadow-[0_0_30px_rgba(178,162,183,0.4)] border border-white/20"
                     >
                        {/* CSS Pastel Holographic Background */}
                        <div 
                           className="absolute inset-0 w-full h-full transition-transform duration-500 group-hover:scale-110" 
                           style={{ 
                              background: 'radial-gradient(circle at 30% 0%, #a1c4fd 0%, transparent 65%), radial-gradient(circle at 100% 100%, #fbc2eb 0%, transparent 65%), radial-gradient(circle at 0% 100%, #e0c3fc 0%, transparent 60%), radial-gradient(circle at 100% 0%, #a1ffd5 0%, transparent 60%), #ffffff',
                              filter: 'saturate(1.3)',
                           }} 
                        />
                        
                        {/* Noise Texture */}
                        <div 
                           className="absolute inset-0 opacity-[0.25] mix-blend-overlay pointer-events-none"
                           style={{
                              backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                           }}
                        />
                        
                        {/* Content */}
                        <div className="relative z-10 flex items-center justify-center gap-2 w-full text-gray-900 tracking-wide font-extrabold">
                           {copied ? <CheckCircle size={18} /> : <Copy size={18} />}
                           <span>
                              {copied ? 'Link Copied!' : 'Copy Invite & Waiver Link'}
                           </span>
                        </div>
                     </button>
                     
                     <a 
                        href={waiverUrl} 
                        target="_blank" 
                        rel="noreferrer"
                        className="group relative w-full md:w-64 overflow-hidden flex items-center justify-center gap-2 text-gray-800 font-bold py-3 rounded-full hover:scale-[1.02] active:scale-[0.98] transition-all duration-300 shadow-[0_0_20px_rgba(255,228,225,0.2)] hover:shadow-[0_0_30px_rgba(255,228,225,0.4)] border border-white/20"
                     >
                        <div 
                           className="absolute inset-0 w-full h-full transition-transform duration-500 group-hover:scale-110" 
                           style={{ 
                              background: 'linear-gradient(135deg, #e5b2ca 0%, #b2cede 50%, #fbe7d5 100%)',
                           }} 
                        />
                        
                        {/* Noise Texture */}
                        <div 
                           className="absolute inset-0 opacity-[0.35] mix-blend-overlay pointer-events-none"
                           style={{
                              backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                           }}
                        />

                        <div className="relative z-10 flex items-center justify-center gap-2 w-full drop-shadow-sm text-gray-800 tracking-wide">
                           <ExternalLink size={16} /> Open Invite View
                        </div>
                     </a>
                   </div>
                </div>
              </div>

              {/* Signed Waivers List for the Client */}
              {currentBooking.waivers && currentBooking.waivers.length > 0 && (
                <div className="border-t border-gray-800/50 bg-black/20 p-4 sm:p-6 relative z-10">
                  <h3 className="text-white font-medium mb-4 text-sm uppercase tracking-wider">
                    Signed Participants ({currentBooking.waivers.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {currentBooking.waivers.map((waiver, idx) => (
                      <div key={waiver.id || idx} className="bg-gray-900/50 rounded-lg p-3 flex items-center gap-3">
                        <div className="min-w-0">
                          <p className="text-gray-200 text-sm font-medium truncate">{waiver.firstName} {waiver.lastName}</p>
                          <p className="text-xs text-green-400 mt-0.5 flex items-center gap-1">
                             <CheckCircle size={10} /> Signed
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            </div>

            

          </div>

          {/* Right Column: Payment */}
          <div className="space-y-6">
            
            <div className="w-full rounded-[22px]">
              <div className="relative z-10 bg-transparent border border-white/10 rounded-[20px] overflow-hidden w-full h-full flex flex-col text-left shadow-2xl">
              <div className={`p-4 sm:p-6 bg-white/10 ${deviceInfo.isAndroid ? 'bg-black/80' : (deviceInfo.isMobile || deviceInfo.isWindows) ? 'backdrop-blur-md' : 'backdrop-blur-md'} ring-1 ring-inset ring-white/20 shadow-2xl flex items-center gap-3 z-10`}>
                 <img src="/assets/icon_payment.png" alt="Payment" loading="lazy" className="w-[50px] h-[50px] object-contain -ml-1 drop-shadow-xl" />
                 <h2 className="text-xl font-display font-bold text-white">Payment Status</h2>
              </div>
              <div className="relative overflow-hidden p-4 sm:p-6 bg-[#11131A] flex-1">
                <div className="absolute inset-0 bg-gradient-to-br from-cyan-900/5 via-transparent to-purple-900/5 pointer-events-none" />
                
                <div className="relative z-10 space-y-4 mb-6">
                  <div className="flex justify-between items-center text-sm border-b border-gray-800/50 pb-2">
                    <span className="text-gray-400">Base Package Value:</span>
                    <span className="text-gray-300 font-medium">{formatCurrency(basePrice)}</span>
                  </div>
                  {addonsTotal > 0 && (
                    <div className="flex flex-col border-b border-gray-800/50 pb-2">
                      <div className="flex justify-between items-center text-sm mb-2">
                        <span className="text-gray-400">Add-ons Total:</span>
                        <span className="text-[#00E5FF] font-medium">+{formatCurrency(addonsTotal)}</span>
                      </div>
                      <div className="pl-4 space-y-1">
                        {displayAddons.extraRace > 0 && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Extra Session ({displayAddons.extraRace})</span>
                            <span>{formatCurrency(displayAddons.extraRace * (currentBooking?.experience === 'Pac-Man Live' ? 1440 : (currentBooking?.addons?.extraRacePrice || 180)))}</span>
                          </div>
                        )}
                        {(displayAddons.hyperTagSession || 0) > 0 && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Extra Group Hyper Tag Session ({displayAddons.hyperTagSession})</span>
                            <span>{formatCurrency(displayAddons.hyperTagSession! * 99)}</span>
                          </div>
                        )}
                        {displayAddons.goodieBags > 0 && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Goodie Bags ({displayAddons.goodieBags})</span>
                            <span>{formatCurrency(displayAddons.goodieBags * 50)}</span>
                          </div>
                        )}
                        {displayAddons.photographer > 0 && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Photographer</span>
                            <span>{formatCurrency(displayAddons.photographer * 800)}</span>
                          </div>
                        )}
                        {(displayAddons.pizzaPlatter || 0) > 0 && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Pizza Platter ({displayAddons.pizzaPlatter})</span>
                            <span>{formatCurrency(displayAddons.pizzaPlatter! * 250)}</span>
                          </div>
                        )}
                        {(displayAddons.nachosPlatter || 0) > 0 && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Nachos Platter ({displayAddons.nachosPlatter})</span>
                            <span>{formatCurrency(displayAddons.nachosPlatter! * 250)}</span>
                          </div>
                        )}
                        {(displayAddons.wingsPlatter || 0) > 0 && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Crispy Platter ({displayAddons.wingsPlatter})</span>
                            <span>{formatCurrency(displayAddons.wingsPlatter! * 250)}</span>
                          </div>
                        )}
                        {Boolean(displayAddons.themedDecoration) && (
                          <div className="flex justify-between items-center text-xs text-gray-500">
                            <span>Themed Decoration{typeof displayAddons.themedDecoration === 'string' ? ` (${displayAddons.themedDecoration})` : ''}</span>
                            <span>AED 500</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {totalDiscounts > 0 && (
                    <div className="flex justify-between items-center text-sm border-b border-gray-800/50 pb-2 mb-2">
                      <span className="text-gray-400">Discount:</span>
                      <span className="text-[#FF5533] font-medium">-{formatCurrency(totalDiscounts)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-sm pt-2">
                    <span className="text-gray-300">Total Booking Value:</span>
                    <span className="text-white font-bold">{formatCurrency(finalPrice)}</span>
                  </div>
                  
                  <div className="flex justify-between items-center text-sm border-b border-gray-800 mt-4 pb-4">
                    <span className="text-gray-400">Amount Paid:</span>
                    <span className="text-green-400 font-bold">{formatCurrency(depositPaid)}</span>
                  </div>
                  
                  <div className="flex justify-between items-center mt-2">
                    <span className="text-white font-medium">Pending Balance:</span>
                    <span className={`font-bold text-lg ${isFullyPaid ? 'text-green-400' : 'text-white'}`}>
                      {formatCurrency(remainingPayment)}
                    </span>
                  </div>
                </div>

                {isFullyPaid && (
                  <div className="relative z-10 bg-green-500/10 border border-green-500/20 rounded-xl p-4 flex items-center justify-center gap-2 text-green-400 text-sm font-bold">
                    <CheckCircle size={16} /> Fully Paid
                  </div>
                )}
                
                {!isFullyPaid && remainingPayment > 0 && (
                  <div className="relative z-10 bg-gray-800/80 rounded-xl p-4 text-center flex flex-col items-center gap-3">
                    <p className="text-xs text-gray-400">The remaining balance is due on the day of the event.</p>
                    <button 
                      onClick={handlePayBalance} 
                      disabled={isPayingBalance}
                      className="group relative w-full overflow-hidden text-white font-bold py-3 px-6 rounded-xl hover:scale-[1.02] active:scale-[0.98] transition-all duration-300 shadow-[0_0_20px_rgba(208,84,131,0.2)] hover:shadow-[0_0_30px_rgba(208,84,131,0.4)] border border-white/10"
                    >
                      {/* Gradient Background */}
                      <div 
                        className="absolute inset-0 w-full h-full transition-transform duration-500 group-hover:scale-110" 
                        style={{ 
                          background: 'linear-gradient(90deg, #0b919d 0%, #66498a 35%, #d25483 65%, #e99f69 85%, #e1c762 100%)' 
                        }} 
                      />
                      
                      {/* Noise Texture */}
                      <div 
                        className="absolute inset-0 opacity-[0.45] mix-blend-overlay pointer-events-none"
                        style={{
                            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                        }}
                      />
                      
                      {/* Content */}
                      <div className="relative z-10 flex items-center justify-center gap-2 w-full drop-shadow-md">
                        <CreditCard size={18} className="text-white/90" />
                        <span className="tracking-wide">
                          {isPayingBalance ? 'Processing...' : `Pay Remaining ${formatCurrency(remainingPayment)}`}
                        </span>
                      </div>
                    </button>
                  </div>
                )}
                
                {/* Print/Email Invoice Section */}
                <div className="relative z-10 flex gap-3 mt-4 pt-4 border-t border-gray-800/50">
                   <button
                     onClick={() => {
                        const html = generateInvoiceHtml(currentBooking);
                        const printWindow = window.open('', '_blank');
                        if (printWindow) {
                            printWindow.document.write(html);
                            printWindow.document.close();
                            printWindow.focus();
                            setTimeout(() => {
                                printWindow.print();
                            }, 250);
                        }
                     }}
                     className="flex-1 bg-white/5 hover:bg-white/10 active:scale-95 transition-all text-white text-sm font-medium py-3 rounded-xl border border-white/10 flex items-center justify-center gap-2"
                   >
                     <Printer size={16} /> Print Invoice
                   </button>
                   <button
                     onClick={async () => {
                        setIsEmailingInvoice(true);
                        const success = await sendInvoiceEmail(currentBooking);
                        setIsEmailingInvoice(false);
                        if (success) {
                            alert('Invoice emailed successfully to ' + (currentBooking.customer?.email || 'customer'));
                        } else {
                            alert('Failed to email invoice. Please try again.');
                        }
                     }}
                     disabled={isEmailingInvoice}
                     className="flex-1 bg-white/5 hover:bg-white/10 active:scale-95 transition-all text-white text-sm font-medium py-3 rounded-xl border border-white/10 flex items-center justify-center gap-2 disabled:opacity-50 disabled:active:scale-100"
                   >
                     {isEmailingInvoice ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                     {isEmailingInvoice ? 'Sending...' : 'Email Invoice'}
                   </button>
                </div>

              </div>
              

            </div>
            </div>
            


          </div>
          
        </div>

        
        {/* Inclusions & Add-ons */}
            <div className="w-full rounded-[22px] relative z-20 mt-6">
              <div className={`relative z-10 bg-black/40 ${deviceInfo.isAndroid || deviceInfo.isWindows ? 'bg-black/80' : deviceInfo.isMobile ? 'backdrop-blur-sm' : 'backdrop-blur-md'} border border-white/10 rounded-[20px] overflow-hidden w-full h-full text-left flex flex-col shadow-2xl`}>
                <div className="absolute inset-0 bg-gradient-to-br from-cyan-900/5 via-transparent to-purple-900/5 pointer-events-none" />
              <div className={`p-4 sm:p-6 bg-white/10 ${deviceInfo.isAndroid ? 'bg-black/80' : (deviceInfo.isMobile || deviceInfo.isWindows) ? 'backdrop-blur-md' : 'backdrop-blur-md'} ring-1 ring-inset ring-white/20 shadow-2xl z-10 relative rounded-t-[20px]`}>
                <h2 className="text-xl font-display font-bold text-white">Package Inclusions</h2>
              </div>
              <div className="p-4 sm:p-6 space-y-4 relative z-10 bg-transparent flex-1">

                 {hasPendingAddons && (
                   <div className="bg-red-500/10 border border-red-500/30 p-4 rounded-xl flex items-start gap-3 mb-4 shadow-[0_0_15px_rgba(239,68,68,0.15)] backdrop-blur-sm">
                     <Clock className="text-red-400 shrink-0 mt-0.5" size={20} />
                     <div>
                       <h3 className="text-red-400 font-bold mb-1 text-sm uppercase tracking-wider">Add-on Request Pending</h3>
                       <p className="text-gray-300 text-sm leading-relaxed">Your requested add-on selections have been submitted to our team for review. You will be notified once they are confirmed and added to your bill.</p>
                     </div>
                   </div>
                 )}
                 
                 <div className="border border-white/10 bg-black/40 p-4 sm:p-6 rounded-xl relative z-10 shadow-lg backdrop-blur-md">
                    
                    {currentBooking.eventType === 'Corporate' ? (
                       <ul className="space-y-6 list-none p-0 m-0">
                         {(() => {
                            const inclusionItem = (
                              icon: string,
                              title: string,
                              desc: string,
                              onClick?: () => void,
                            ) => {
                              const matchTitle = title.includes("Pac-Man") ? "Pac-Man Live Experience" : title;
                              const isExcluded = currentBooking.proposalData?.excludedInclusions?.includes(matchTitle) || currentBooking.proposalData?.excludedInclusions?.includes(title);
                              if (isExcluded) return null;

                              const isClickable = !!onClick;
                              return (
                                <li
                                  className={`flex items-start gap-4 ${isClickable ? "cursor-pointer group" : ""}`}
                                  onClick={onClick}
                                >
                                  <div className="w-[60px] h-[60px] shrink-0 flex items-center justify-center transition-all">
                                    <img
                                      src={icon}
                                      alt={title}
                                      className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                                    />
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2.5">
                                      <strong className="text-white block text-[17px] font-bold">
                                        {title}
                                      </strong>
                                    </div>
                                    <p className="text-gray-400 text-[13px] mt-1 leading-relaxed">
                                      {desc}
                                    </p>
                                  </div>
                                </li>
                              );
                            };

                            return (
                              <>
                                {currentBooking.experience === 'Chaos Karts' ? (
                                  inclusionItem(
                                    "/assets/icon_chaos_karts_v1.png",
                                    "Karting Sessions",
                                    "Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.",
                                    () => window.open("https://www.instagram.com/chaoskartsuae", "_blank")
                                  )
                                ) : currentBooking.experience === 'Pac-Man Live' ? (
                                  inclusionItem(
                                    "/assets/pacman_iso_glossy_transparent_nobase.png",
                                    "Pac-Man Sessions",
                                    "Step into the game and experience the thrill of real-life Pac-Man, navigating the maze, dodging ghosts, and collecting dots in a fully immersive environment.",
                                    () => window.open("https://www.instagram.com/pacmanliveae", "_blank")
                                  )
                                ) : currentBooking.experience === 'Hyper Tag' ? (
                                  null
                                ) : (
                                  <>
                                    {inclusionItem(
                                      "/assets/icon_chaos_karts_v1.png",
                                      "Karting Sessions",
                                      "Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.",
                                      () => window.open("https://www.instagram.com/chaoskartsuae", "_blank")
                                    )}
                                    {inclusionItem(
                                      "/assets/pacman_iso_glossy_transparent_nobase.png",
                                      "Pac-Man Sessions",
                                      "Step into the game and experience the thrill of real-life Pac-Man, navigating the maze, dodging ghosts, and collecting dots in a fully immersive environment.",
                                      () => window.open("https://www.instagram.com/pacmanliveae", "_blank")
                                    )}
                                  </>
                                )}
                                {inclusionItem(
                                  "/assets/hyper_tag_icon.png",
                                  "Hyper Tag",
                                  "Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games.",
                                  () => window.open("https://hypertag.ae/", "_blank")
                                )}
                                {currentBooking.corporatePackage === 'Full' && (
                                  <>
                                    {inclusionItem(
                                      "/assets/fb.png",
                                      "Food & Beverage Package",
                                      "Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water."
                                    )}
                                    {inclusionItem(
                                      "/assets/cr.png",
                                      "Corporate Room",
                                      "Relax and recharge in our exclusive corporate room, equipped with all amenities for a productive environment."
                                    )}
                                  </>
                                )}
                              </>
                            );
                         })()}
                       </ul>
                    ) : currentBooking.eventType === 'Venue Book Out' ? (
                       <p className="text-gray-400 text-sm">
                         Exclusive Venue Hire ({currentBooking.bookedHours} Hours) - {currentBooking.experience}
                       </p>
                    ) : (
                       <ul className="text-gray-300 text-sm space-y-3 list-none">
                          {(() => {
                            const isExcluded = (title: string) => currentBooking.proposalData?.excludedInclusions?.includes(title);
                            const mainExclusionKey = currentBooking.experience === 'Pac-Man Live' ? 'Pac-Man Live Experience' : 'Karting Sessions';
                            return (
                              <>
                                {(!isExcluded(mainExclusionKey)) && (
                                  <li className="flex items-center gap-3">
                                    <img src={currentBooking.experience === 'Pac-Man Live' ? '/assets/pacman_iso_glossy_transparent_nobase.png' : currentBooking.experience === 'Hyper Tag' ? '/assets/hyper_tag_icon.png' : '/assets/icon_chaos_karts_v1.png'} alt="" loading="lazy" className="w-7 h-7 object-contain shrink-0" />
                                    <span>{getExperienceDescription(currentBooking.experience, currentBooking.groupSize)}</span>
                                  </li>
                                )}
                                {currentBooking.experience !== 'Hyper Tag' && !isExcluded('Hyper Tag') && (
                                  <li className="flex items-center gap-3">
                                    <img src="/assets/hyper_tag_icon.png" alt="" loading="lazy" className="w-7 h-7 object-contain shrink-0" />
                                    <span>Hyper Tag</span>
                                  </li>
                                )}
                                {!(currentBooking.eventType === "School" && currentBooking.corporatePackage === "Games Only") && !isExcluded(currentBooking.eventType === "Birthday" ? "Food Package" : "Food & Beverage Package") && (
                                  <li className="flex items-center gap-3">
                                    <img src={currentBooking.eventType === "Birthday" ? "/assets/food_package_transparent_v4.png" : "/assets/fb.png"} alt="" loading="lazy" className="w-7 h-7 object-contain shrink-0" />
                                    <span>Food Package (Pizza, 2 Chicken Tenders OR 4 Mozzarella Sticks, Fries, Juice, Water)</span>
                                  </li>
                                )}
                                {!(currentBooking.eventType === "School" && currentBooking.corporatePackage === "Games Only") && !isExcluded(currentBooking.eventType === "Birthday" ? "Private Room (40 minutes)" : "Corporate Room") && (
                                  <li className="flex items-center gap-3">
                                    <img src={currentBooking.eventType === "Birthday" ? "/assets/private_room_transparent.png" : "/assets/cr.png"} alt="" loading="lazy" className="w-7 h-7 object-contain shrink-0" />
                                    <span>Private Room (40 minutes)</span>
                                  </li>
                                )}
                              </>
                            );
                          })()}
                       </ul>
                    )}
                 </div>

                  {/* Confirmed Add-Ons Summary */}
                  {(() => {
                    const items: { label: string; detail: string; icon: string }[] = [];
                    if (confirmedAddons.extraRace > 0) items.push({ label: isPacMan ? 'Extra Pac-Man Group Session' : 'Extra Group Race', detail: `×${confirmedAddons.extraRace}`, icon: isPacMan ? '/assets/pacman_iso_glossy_transparent_nobase.png' : '/assets/icon_chaos_karts_v1.png' });
                    if (confirmedAddons.goodieBags > 0) items.push({ label: 'Goodie Bags', detail: `×${confirmedAddons.goodieBags}`, icon: '/assets/party.png' });
                    if (confirmedAddons.photographer > 0) items.push({ label: 'Photographer', detail: `${confirmedAddons.photographer} hr${confirmedAddons.photographer > 1 ? 's' : ''}`, icon: '/assets/con.png' });
                    if ((confirmedAddons.pizzaPlatter || 0) > 0) items.push({ label: 'Pizza Platter', detail: `×${confirmedAddons.pizzaPlatter}`, icon: '/assets/food_package_transparent_v4.png' });
                    if ((confirmedAddons.nachosPlatter || 0) > 0) items.push({ label: 'Nachos Platter', detail: `×${confirmedAddons.nachosPlatter}`, icon: '/assets/food_package_transparent_v4.png' });
                    if ((confirmedAddons.wingsPlatter || 0) > 0) items.push({ label: 'Crispy Platter', detail: `×${confirmedAddons.wingsPlatter}`, icon: '/assets/food_package_transparent_v4.png' });
                    if (confirmedAddons.themedDecoration) items.push({ label: 'Themed Decoration', detail: typeof confirmedAddons.themedDecoration === 'string' ? confirmedAddons.themedDecoration : 'Yes', icon: '/assets/party.png' });
                    if ((confirmedAddons.hyperTagSession || 0) > 0) items.push({ label: 'Extra Group Hyper Tag Session', detail: `×${confirmedAddons.hyperTagSession}`, icon: '/assets/hyper_tag_icon.png' });

                    if (items.length === 0) return null;

                    return (
                      <div className="border border-[#00E5FF]/15 bg-[#00E5FF]/[0.03] p-4 sm:p-6 rounded-xl relative z-10 shadow-lg backdrop-blur-md mt-4">
                        <h3 className="text-[#00E5FF] font-medium mb-3 text-sm uppercase tracking-wider flex items-center gap-2">
                          <CheckCircle size={14} />
                          Confirmed Add-Ons
                        </h3>
                        <ul className="text-gray-300 text-sm space-y-1.5 list-none">
                          {items.map((item, i) => (
                            <li key={i} className="flex items-center gap-2">
                              <img src={item.icon} alt="" loading="lazy" className="w-7 h-7 object-contain shrink-0" />
                              <span className="flex-1">{item.label}</span>
                              <span className="text-[#00E5FF] font-mono text-xs">{item.detail}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })()}

                 <div className={`bg-gray-900/40 ${deviceInfo.isAndroid || deviceInfo.isWindows ? 'bg-black/80' : deviceInfo.isMobile ? 'backdrop-blur-sm' : 'backdrop-blur-md'} rounded-2xl shadow-2xl flex flex-col mt-6 relative z-50`}>
                    <div 
                      className={`p-4 sm:p-6 ${deviceInfo.isAndroid ? 'bg-black/80' : (deviceInfo.isMobile || deviceInfo.isWindows) ? 'backdrop-blur-md' : 'backdrop-blur-md'} ring-1 ring-inset ring-white/20 shadow-2xl z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden bg-white/10`}
                    >
                      <div className="relative z-10">
                        <h3 className="text-white font-display font-bold text-lg mb-1 flex items-center gap-2">
                           Add-Ons
                           {hasPendingAddons && <span className="bg-red-500/20 text-red-400 text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider">Pending Confirmation</span>}
                        </h3>
                        <p className="text-gray-400 text-xs mt-1">Adjusting add-ons will require staff confirmation before applying to your bill.</p>
                      </div>
                      {isDirty && (
                        <div className="relative z-10">
                          <Button 
                            onClick={handleRequestAddons}
                            className="bg-gradient-to-r from-neon-blue to-purple-500 text-white font-bold py-1.5 px-4 rounded-lg hover:shadow-[0_0_15px_rgba(0,243,255,0.4)] transition-all text-sm shrink-0"
                          >
                            {Object.keys(stagedAddons).some(key => (stagedAddons[key as keyof typeof stagedAddons] || 0) < ((currentBooking?.pendingAddons || confirmedAddons)[key as keyof typeof stagedAddons] || 0)) 
                              ? 'Update Add-Ons' 
                              : 'Request Add-Ons'}
                          </Button>
                        </div>
                      )}
                    </div>
                    {addonsError && (
                      <p className="relative z-10 px-4 sm:px-6 pb-3 text-sm text-red-400">{addonsError}</p>
                    )}
                    <div className="relative overflow-visible bg-[#11131A] rounded-b-2xl flex-1">
                      <div className="absolute inset-0 bg-gradient-to-br from-cyan-900/5 via-transparent to-purple-900/5 pointer-events-none" />
                      <div className="relative p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 z-10">
                      
                      {/* Extra Race / Pac-Man */}
                      {currentBooking.experience !== 'Hyper Tag' && (
                        <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                          <div>
                            <p className="text-white font-bold text-sm mb-1">
                              {isPacMan ? 'Extra Pac-Man Group Session' : 'Extra Group Race'} 
                              <span className="text-gray-500 font-normal text-xs">{isPacMan ? ' (8 pax)' : ' (10 pax)'}</span>
                            </p>
                            <p className="text-[#00E5FF] text-xs font-mono mb-4">AED {extraSessionPrice.toLocaleString()}</p>
                          </div>
                          <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                            <button onClick={() => handleUpdateAddon('extraRace', -1)} className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg">-</button>
                            <span className="w-12 text-white font-bold text-sm text-center">{displayAddons.extraRace}</span>
                            <button onClick={() => handleUpdateAddon('extraRace', 1)} className="w-11 h-11 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg">+</button>
                          </div>
                        </div>
                      )}

                      {/* Hyper Tag Session */}
                      <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                        <div>
                          <p className="text-white font-bold text-sm mb-1">
                            Extra Group Hyper Tag Session <span className="text-gray-500 font-normal text-xs">(20m)</span>
                          </p>
                          <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 99 <span className="text-gray-500 font-normal text-xs">/each</span></p>
                        </div>
                        <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                          <button onClick={() => handleUpdateAddon('hyperTagSession', -1)} className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg">-</button>
                          <span className="w-12 text-white font-bold text-sm text-center">{displayAddons.hyperTagSession || 0}</span>
                          <button onClick={() => handleUpdateAddon('hyperTagSession', 1)} className="w-11 h-11 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg">+</button>
                        </div>
                      </div>

                      {/* Goodie Bags */}
                      {currentBooking.eventType !== 'Corporate' && (
                      <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                        <div>
                          <p className="text-white font-bold text-sm mb-1">Goodie Bags</p>
                          <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 50 <span className="text-gray-500 font-normal">/each</span></p>
                        </div>
                        <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                          <button onClick={() => handleUpdateAddon('goodieBags', -1)} className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg">-</button>
                          <span className="w-12 text-white font-bold text-sm text-center">{displayAddons.goodieBags}</span>
                          <button onClick={() => handleUpdateAddon('goodieBags', 1)} className="w-11 h-11 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg">+</button>
                        </div>
                      </div>
                      )}

                      {/* Photographer */}
                      <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                        <div>
                          <p className="text-white font-bold text-sm mb-1">Photographer</p>
                          <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 800 <span className="text-gray-500 font-normal">/hour</span></p>
                        </div>
                        <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                          <button onClick={() => handleUpdateAddon('photographer', -1)} className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg">-</button>
                          <span className="w-12 text-white font-bold text-sm text-center">{displayAddons.photographer}</span>
                          <button onClick={() => handleUpdateAddon('photographer', 1)} className="w-11 h-11 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg">+</button>
                        </div>
                      </div>

                      {/* Pizza Platter */}
                      <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <p className="text-white font-bold text-sm">Pizza Platter</p>
                            <button
                              onClick={() => setOpenPlatterPopup(openPlatterPopup === 'pizzaPlatter' ? null : 'pizzaPlatter')}
                              className="text-[12px] text-[#00E5FF] hover:text-white flex items-center gap-1 transition-colors font-medium uppercase tracking-wider min-h-[44px] min-w-[44px] justify-center"
                            >
                              <Eye size={14} /> See More
                            </button>
                          </div>
                          <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 250 <span className="text-gray-500 font-normal">/each</span></p>
                        </div>
                        {openPlatterPopup === 'pizzaPlatter' && (
                          <div className="absolute inset-x-0 top-0 z-50 bg-[#11131A] backdrop-blur-sm rounded-xl border border-[#00E5FF]/30 p-4 flex flex-col shadow-2xl">
                            <div className="flex justify-between items-center mb-3">
                              <p className="text-white font-bold text-sm">Pizza Platter Inclusions</p>
                              <button onClick={() => setOpenPlatterPopup(null)} className="text-gray-400 hover:text-white transition-colors"><X size={16} /></button>
                            </div>
                            <ul className="space-y-1.5">
                              {platterInclusions.pizzaPlatter.map((item, i) => (
                                <li key={i} className="text-gray-300 text-xs flex items-center gap-2">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]/60 shrink-0" />
                                  {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                          <button onClick={() => handleUpdateAddon('pizzaPlatter', -1)} className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg">-</button>
                          <span className="w-12 text-white font-bold text-sm text-center">{displayAddons.pizzaPlatter || 0}</span>
                          <button onClick={() => handleUpdateAddon('pizzaPlatter', 1)} className="w-11 h-11 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg">+</button>
                        </div>
                      </div>

                      {/* Nachos Platter */}
                      <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <p className="text-white font-bold text-sm">Nachos Platter</p>
                            <button
                              onClick={() => setOpenPlatterPopup(openPlatterPopup === 'nachosPlatter' ? null : 'nachosPlatter')}
                              className="text-[12px] text-[#00E5FF] hover:text-white flex items-center gap-1 transition-colors font-medium uppercase tracking-wider min-h-[44px] min-w-[44px] justify-center"
                            >
                              <Eye size={14} /> See More
                            </button>
                          </div>
                          <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 250 <span className="text-gray-500 font-normal">/each</span></p>
                        </div>
                        {openPlatterPopup === 'nachosPlatter' && (
                          <div className="absolute inset-x-0 top-0 z-50 bg-[#11131A] backdrop-blur-sm rounded-xl border border-[#00E5FF]/30 p-4 flex flex-col shadow-2xl">
                            <div className="flex justify-between items-center mb-3">
                              <p className="text-white font-bold text-sm">Nachos Platter Inclusions</p>
                              <button onClick={() => setOpenPlatterPopup(null)} className="text-gray-400 hover:text-white transition-colors"><X size={16} /></button>
                            </div>
                            <ul className="space-y-1.5">
                              {platterInclusions.nachosPlatter.map((item, i) => (
                                <li key={i} className="text-gray-300 text-xs flex items-center gap-2">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]/60 shrink-0" />
                                  {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                          <button onClick={() => handleUpdateAddon('nachosPlatter', -1)} className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg">-</button>
                          <span className="w-12 text-white font-bold text-sm text-center">{displayAddons.nachosPlatter || 0}</span>
                          <button onClick={() => handleUpdateAddon('nachosPlatter', 1)} className="w-11 h-11 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg">+</button>
                        </div>
                      </div>

                      {/* Crispy Platter */}
                      <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <p className="text-white font-bold text-sm">Crispy Platter</p>
                            <button
                              onClick={() => setOpenPlatterPopup(openPlatterPopup === 'wingsPlatter' ? null : 'wingsPlatter')}
                              className="text-[12px] text-[#00E5FF] hover:text-white flex items-center gap-1 transition-colors font-medium uppercase tracking-wider min-h-[44px] min-w-[44px] justify-center"
                            >
                              <Eye size={14} /> See More
                            </button>
                          </div>
                          <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 250 <span className="text-gray-500 font-normal">/each</span></p>
                        </div>
                        {openPlatterPopup === 'wingsPlatter' && (
                          <div className="absolute inset-x-0 top-0 z-50 bg-[#11131A] backdrop-blur-sm rounded-xl border border-[#00E5FF]/30 p-4 flex flex-col shadow-2xl">
                            <div className="flex justify-between items-center mb-3">
                              <p className="text-white font-bold text-sm">Crispy Platter Inclusions</p>
                              <button onClick={() => setOpenPlatterPopup(null)} className="text-gray-400 hover:text-white transition-colors"><X size={16} /></button>
                            </div>
                            <ul className="space-y-1.5">
                              {platterInclusions.wingsPlatter.map((item, i) => (
                                <li key={i} className="text-gray-300 text-xs flex items-center gap-2">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]/60 shrink-0" />
                                  {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                          <button onClick={() => handleUpdateAddon('wingsPlatter', -1)} className="w-11 h-11 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg">-</button>
                          <span className="w-12 text-white font-bold text-sm text-center">{displayAddons.wingsPlatter || 0}</span>
                          <button onClick={() => handleUpdateAddon('wingsPlatter', 1)} className="w-11 h-11 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg">+</button>
                        </div>
                      </div>

                      {/* Themed Decoration */}
                      {currentBooking.eventType !== 'Corporate' && (
                      <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                        <div>
                          <p className="text-white font-bold text-sm mb-1">Themed Decoration</p>
                          <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 500</p>
                        </div>
                        <ThemeDropdown 
                          value={displayAddons.themedDecoration} 
                          onChange={(val) => handleSetAddon('themedDecoration', val)} 
                        />
                      </div>
                      )}
                      </div>
                    </div>
                 </div>
              </div>
            </div>
            </div>

        {/* Default and Mobile Timelines */}
        {renderGanttChart()}
      </div>
    </div>
  );
};
