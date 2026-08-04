
import React, { useMemo, useState, useCallback } from 'react';
import { useStore } from '../store';
import { authFetch } from '../lib/authFetch';
import { getPublicBooking } from '../lib/publicApi';
import { MainLayout } from './MainLayout';
import { ProposalView } from './ProposalView';
import { TimelineView } from './TimelineView';
import { BookingsListView } from './BookingsListView';
import { BillingView } from './BillingView';
import { EventFlowView } from './EventFlowView';
import { HistoryForecastView } from './HistoryForecastView';
import { InclusionsView } from './InclusionsView';
import { ActivityLogView } from './ActivityLogView';
import { AnalyticsView } from './AnalyticsView';
import { KitchenDisplayView } from './KitchenDisplayView';
import { Button } from './ui/Button';
import { SparklesCore } from './ui/sparkles';
import { EvervaultCard } from './ui/evervault-card';
import { NoiseBackground } from './ui/noise-background';
import { Vortex } from './ui/vortex';

import { DashboardDateFilter } from './DashboardDateFilter';
import { EventTypeFilter } from './EventTypeFilter';
import { getNormalizedEventType } from '../store/shared';
import { GlobalSearch } from './GlobalSearch';
import {
  CalendarPlus,
  Inbox,
  CheckCircle,
  CheckCircle2,
  XCircle,
  DollarSign,
  TrendingUp,
  Calendar,
  Clock,
  ArrowRight,
  GanttChart,
  LucideIcon,
  Bell,
  ShieldCheck,
  Utensils,
  AlertTriangle,
  MessageSquare
} from 'lucide-react';
import { IconUsers, IconArrowLeft } from "@tabler/icons-react";
import { BookingFilter, DashboardFilter, Booking, PaymentTransaction } from '../types';
import { supabase } from '../lib/supabase';
import { signOutAndClear } from '../lib/sessionPolicy';
import { calculateEventEndTime } from '../lib/scheduling';
import { formatLeadDuration, getLeadOpsStatus } from '../lib/leadOps';

const Logo = () => (
  <div className="flex items-center gap-3">
    <img src="/assets/isometric_logo_no_bg.png" alt="Logo" className="h-8 md:h-10 w-auto object-contain scale-[1.15]" />
  </div>
);

interface StatCardProps {
  label: string;
  value: string;
  subtext?: string;
  icon: LucideIcon;
  color: string;
  onClick?: () => void;
  isActive?: boolean;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, subtext, icon: Icon, color, onClick, isActive }) => (
  <div
    onClick={onClick}
    onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    aria-label={onClick ? `${label}: ${value}` : undefined}
    className={`
      bg-neon-card border rounded-xl relative overflow-hidden group transition-all z-10 h-full
      ${onClick ? 'cursor-pointer hover:scale-[1.02] hover:-translate-y-1 focus:outline-none focus:ring-2 focus:ring-neon-blue focus:ring-offset-2 focus:ring-offset-gray-900' : ''}
      ${isActive
        ? 'border-neon-blue shadow-[0_0_15px_rgba(0,243,255,0.2)] bg-gray-800'
        : 'border-gray-800 hover:border-gray-700'
      }
    `}
  >
    <EvervaultCard className="h-full w-full">
      <div className="p-6 h-full relative z-20 flex flex-col justify-between">
        <div>
          <div className={`absolute top-4 right-4 p-2 rounded-lg bg-gray-900/80 backdrop-blur-sm ${color} z-30`}>
            <Icon size={20} />
          </div>
          <div className="relative z-20">
            <p className={`text-xs font-medium uppercase tracking-wider mb-2 ${isActive ? 'text-white' : 'text-gray-400'}`}>{label}</p>
            <h3 className="mb-1 break-words text-2xl font-display font-bold text-white [overflow-wrap:anywhere] sm:text-3xl">{value}</h3>
            {subtext && <p className="text-gray-500 text-xs">{subtext}</p>}
          </div>
        </div>
        <div className={`absolute -bottom-4 -right-4 opacity-5 group-hover:opacity-10 transition-opacity ${color} z-10`}>
          <Icon size={100} />
        </div>
      </div>
    </EvervaultCard>
  </div>
);

const DashboardView: React.FC = () => {
  const setModalOpen = useStore(state => state.setModalOpen);
  const bookings = useStore(state => state.bookings);
  const resetBooking = useStore(state => state.resetBooking);
  const selectBooking = useStore(state => state.selectBooking);
  const setView = useStore(state => state.setView);
  const setBookingFilter = useStore(state => state.setBookingFilter);
  const scheduleFilter = useStore(state => state.scheduleFilter);
  const setScheduleFilter = useStore(state => state.setScheduleFilter);
  const { user } = useAuth();

  // State for Dashboard Stats Filter
  // Default to 'Today' as requested
  const [dateFilter, setDateFilter] = useState<DashboardFilter>({ type: 'today', label: 'Today' });
  const [scheduleEventTypeFilter, setScheduleEventTypeFilter] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [dismissedPaymentTxIds, setDismissedPaymentTxIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('dismissed-payment-notifications');
      return saved ? new Set(JSON.parse(saved)) : new Set<string>();
    } catch { return new Set<string>(); }
  });

  const pendingAddonsBookings = React.useMemo(() => {
    return bookings.filter(b => !b.isHistorical && b.status !== 'cancelled' && b.pendingAddons && Object.keys(b.pendingAddons).length > 0);
  }, [bookings]);

  // Bookings with unseen payment-link transactions
  const paymentNotifications = React.useMemo(() => {
    const results: { booking: Booking; tx: PaymentTransaction }[] = [];
    bookings.forEach(b => {
      if (b.isHistorical || b.status === 'cancelled') return;
      (b.transactions || []).forEach(tx => {
        if (tx.type === 'payment' && tx.method === 'Payment Link' && !dismissedPaymentTxIds.has(tx.id)) {
          results.push({ booking: b, tx });
        }
      });
    });
    // Sort newest first
    results.sort((a, b) => new Date(b.tx.date).getTime() - new Date(a.tx.date).getTime());
    return results;
  }, [bookings, dismissedPaymentTxIds]);



  const dismissPaymentNotification = (txId: string) => {
    setDismissedPaymentTxIds(prev => {
      const next = new Set(prev);
      next.add(txId);
      localStorage.setItem('dismissed-payment-notifications', JSON.stringify([...next]));
      return next;
    });
  };

  const dismissAllPaymentNotifications = () => {
    setDismissedPaymentTxIds(prev => {
      const next = new Set(prev);
      paymentNotifications.forEach(n => next.add(n.tx.id));
      localStorage.setItem('dismissed-payment-notifications', JSON.stringify([...next]));
      return next;
    });
  };

  const totalNotificationCount = pendingAddonsBookings.length + paymentNotifications.length;

  // Helper for safe date string generation (Local Time)
  const getLocalDateStr = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Helper: check if a date string falls within the selected timeframe
  const isDateInFilter = (dateStr: string | undefined, filter: DashboardFilter) => {
    if (!dateStr) return false;
    if (filter.type === 'all') return true;

    // Normalize: convert full ISO timestamps to LOCAL date string (not UTC substring)
    // e.g. "2026-04-30T22:00:00.000Z" in UTC+4 should become "2026-05-01", not "2026-04-30"
    let normalised: string;
    if (dateStr.includes('T') || dateStr.includes('Z') || (dateStr.length > 10 && dateStr.includes(':'))) {
      const d = new Date(dateStr);
      normalised = isNaN(d.getTime()) ? dateStr.substring(0, 10) : getLocalDateStr(d);
    } else {
      normalised = dateStr.length > 10 ? dateStr.substring(0, 10) : dateStr;
    }

    const now = new Date();
    const todayStr = getLocalDateStr(now);

    switch (filter.type) {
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
        return normalised === filter.startDate;
      case 'between':
        if (!filter.startDate || !filter.endDate) return true;
        return normalised >= filter.startDate! && normalised <= filter.endDate!;
      case 'next_days': {
        if (!filter.days) return true;
        const future = new Date(now);
        future.setDate(future.getDate() + filter.days);
        return normalised >= todayStr && normalised <= getLocalDateStr(future);
      }
      case 'last_days': {
        if (!filter.days) return true;
        const past = new Date(now);
        past.setDate(past.getDate() - filter.days);
        return normalised <= todayStr && normalised >= getLocalDateStr(past);
      }
      default: return true;
    }
  };

  // Calculate all dashboard stats
  const stats = useMemo(() => {
    // Helper: get the effective inquiry/received date for a booking, with fallback chain.
    // inquiryReceivedDate is the canonical field, but many older/webhook bookings don't have
    // it set — fall back to createdAt, then the event date as a last resort.
    const getInquiryDate = (b: Booking) =>
      b.inquiryReceivedDate || b.createdAt || b.date;

    // INQUIRIES: count ALL bookings RECEIVED within the selected timeframe
    // Tracks total incoming inquiry volume regardless of current status (excludes cancelled and historical)
    const inquiries = bookings.filter(b =>
      !b.isHistorical &&
      b.status !== 'cancelled' &&
      isDateInFilter(getInquiryDate(b), dateFilter)
    ).length;



    // BOOKED: count bookings CONFIRMED within the selected timeframe
    // Uses confirmedDate (regardless of when the inquiry was received)
    const booked = bookings.filter(b =>
      !b.isHistorical &&
      b.status === 'confirmed' &&
      isDateInFilter(b.confirmedDate, dateFilter)
    ).length;

    // DECLINED: count bookings DECLINED within the selected timeframe
    // Uses declinedDate (regardless of when the inquiry was received)
    const declined = bookings.filter(b =>
      !b.isHistorical &&
      b.status === 'declined' &&
      isDateInFilter(b.declinedDate, dateFilter)
    ).length;

    // PAYMENTS RECEIVED: sum of individual transaction amounts where the
    // transaction date falls within the timeframe (regardless of event date)
    const paymentsReceived = bookings
      .filter(b => !b.isHistorical && b.status !== 'cancelled')
      .reduce((sum, b) => {
        const hasPaymentTxs = b.transactions && b.transactions.some(tx => tx.type === 'payment' || tx.type === 'refund');
        if (hasPaymentTxs) {
          let txTotal = 0;
          b.transactions?.forEach(tx => {
            // Normalize tx.date: some transactions store full ISO timestamps, others store
            // YYYY-MM-DD strings. isDateInFilter handles both via its internal normalization.
            const txDate = tx.date || '';
            if (isDateInFilter(txDate, dateFilter)) {
              if (tx.type === 'payment') txTotal += (Number(tx.amount) || 0);
              if (tx.type === 'refund') txTotal -= (Number(tx.amount) || 0);
            }
          });
          return sum + txTotal;
        }
        // Legacy bookings without payment transactions: fall back to deposit if payment date matches
        if ((Number(b.deposit) || 0) > 0 && b.paymentDate && isDateInFilter(b.paymentDate, dateFilter)) {
          return sum + (Number(b.deposit) || 0);
        }
        return sum;
      }, 0);

    // PIPELINE: pending payments for confirmed bookings with events in the selected timeframe
    // Shows remaining balance that is yet to be collected
    const filteredEventBookings = bookings.filter(b =>
      !b.isHistorical && b.status === 'confirmed' && isDateInFilter(b.date, dateFilter)
    );

    const pendingPayments = filteredEventBookings.reduce((sum, b) => {
      const basePrice = Number(b.proposalData?.finalPrice) || Number(b.totalPrice) || 0;
      if (b.transactions && b.transactions.length > 0) {
        let payments = 0, refunds = 0, discounts = 0;
        b.transactions.forEach(tx => {
          if (tx.type === 'payment') payments += (Number(tx.amount) || 0);
          if (tx.type === 'refund') refunds += (Number(tx.amount) || 0);
          if (tx.type === 'discount') discounts += (Number(tx.amount) || 0);
        });
        const adjustedTotal = Math.max(0, basePrice - discounts);
        const netPaid = payments - refunds;
        const remaining = Math.max(0, adjustedTotal - netPaid);
        return sum + remaining;
      }
      // Legacy: remaining = totalPrice - deposit
      const remaining = Math.max(0, basePrice - (Number(b.deposit) || 0));
      return sum + remaining;
    }, 0);

    return {
      inquiries,
      booked,
      declined,
      paymentsReceived,
      pendingPayments
    };
  }, [bookings, dateFilter]);

  // Schedule Data filtered by scheduleFilter (Global State)
  const scheduleData = useMemo(() => {
    if (scheduleFilter.type === 'all') {
      return bookings
        .filter(b => !b.isHistorical && b.status === 'confirmed')
        .sort((a, b) => {
          const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
          if (dateDiff !== 0) return dateDiff;
          return a.time.localeCompare(b.time);
        });
    }

    const now = new Date();
    const todayStr = getLocalDateStr(now);

    const filtered = bookings.filter(b => {
      if (b.isHistorical || b.status !== 'confirmed') return false;
      const dateStr = b.date;

      switch (scheduleFilter.type) {
        case 'today':
          return dateStr === todayStr;
        case 'tomorrow':
          const tmr = new Date(now);
          tmr.setDate(tmr.getDate() + 1);
          return dateStr === getLocalDateStr(tmr);
        case 'yesterday':
          const yst = new Date(now);
          yst.setDate(yst.getDate() - 1);
          return dateStr === getLocalDateStr(yst);
        case 'on':
          return dateStr === scheduleFilter.startDate;
        case 'between':
          if (!scheduleFilter.startDate || !scheduleFilter.endDate) return true;
          return dateStr >= scheduleFilter.startDate! && dateStr <= scheduleFilter.endDate!;
        case 'next_days':
          if (!scheduleFilter.days) return true;
          const future = new Date(now);
          future.setDate(future.getDate() + scheduleFilter.days);
          return dateStr >= todayStr && dateStr <= getLocalDateStr(future);
        case 'last_days':
          if (!scheduleFilter.days) return true;
          const past = new Date(now);
          past.setDate(past.getDate() - scheduleFilter.days);
          return dateStr <= todayStr && dateStr >= getLocalDateStr(past);
        default: return true;
      }
    });

    // Apply event type filter
    const afterEventType = scheduleEventTypeFilter
      ? filtered.filter(b => getNormalizedEventType(b) === scheduleEventTypeFilter)
      : filtered;

    return afterEventType.sort((a, b) => {
      if (a.date !== b.date) {
        return a.date.localeCompare(b.date);
      }
      return a.time.localeCompare(b.time);
    });
  }, [bookings, scheduleFilter, scheduleEventTypeFilter]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 }).format(amount);
  };

  const navigateToList = (filter: BookingFilter) => {
    setBookingFilter(filter);
    setView('bookings-list');
  };

  const isSingleDayView = ['today', 'tomorrow', 'yesterday', 'on'].includes(scheduleFilter.type);

  const getBookingDisplayName = (b: Booking) => {
    switch (b.eventType) {
      case 'Birthday': return b.celebrantName || b.customer.name;
      case 'Corporate': return b.companyName || b.customer.name;
      case 'Venue Book Out': return b.venueBookingName || b.customer.name;
      default: return b.customer.name;
    }
  };

  const getBookingPartyRoom = (b: Booking) => {
    if (!b?.timeline || !Array.isArray(b.timeline)) return <span className="text-gray-600 italic">-</span>;
    // Prioritize the actual 'food'/'party' block over 'buffer' blocks
    let roomItem = b.timeline.find(t => t.type === 'food' && t.resourceId?.startsWith('party-room'));
    if (!roomItem) {
      roomItem = b.timeline.find(t => t.resourceId?.startsWith('party-room'));
    }
    
    if (roomItem?.resourceId === 'party-room-1') return 'Room 1';
    if (roomItem?.resourceId === 'party-room-2') return 'Room 2';
    if (roomItem?.resourceId === 'party-room-full') return 'Full Room';
    
    return <span className="text-gray-600 italic">-</span>;
  };

  // Close dropdowns when clicking outside could be added, but for now we'll toggle them.
  const toggleSettings = () => {
    setShowSettings(!showSettings);
    setShowNotifications(false);
  };

  const toggleNotifications = () => {
    setShowNotifications(!showNotifications);
    setShowSettings(false);
  };

  return (
    <div className="min-h-screen relative w-full bg-neon-dark bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-gray-900 via-[#0a0a12] to-[#0a0a12] overflow-hidden print:overflow-visible print:bg-none print:min-h-0 print:bg-white">

      <div className="w-full absolute inset-0 h-full">
        <SparklesCore
          id="tsparticlesfullpage"
          background="transparent"
          minSize={0.6}
          maxSize={1.4}
          particleDensity={50}
          className="w-full h-full"
          particleColor="#FFFFFF"
        />
      </div>

      <nav className="border-b border-gray-800 bg-black/20 backdrop-blur-md sticky top-0 z-30">
        <div className="container mx-auto flex items-center justify-between gap-3 px-3 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-4">
            {/* Logo removed as requested */}
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3 md:gap-4">
            <GlobalSearch />
            
            <button
              onClick={() => setShowPinModal(true)}
              className="min-h-10 rounded-lg border border-gray-800 bg-gray-900/50 px-3 py-1.5 text-sm font-medium text-gray-300 transition-colors hover:border-gray-600 hover:text-white flex items-center gap-2"
            >
              <IconUsers size={16} /> <span className="hidden sm:inline">Manage Staff</span>
            </button>

            <div className="relative">
              <button
                onClick={toggleNotifications}
                aria-label="Notifications"
                className="w-10 h-10 rounded-full border border-gray-800 flex items-center justify-center bg-gray-900/50 hover:bg-gray-800 hover:border-gray-600 transition-colors focus:outline-none relative"
              >
                <Bell size={18} className="text-gray-300" />
                {totalNotificationCount > 0 && (
                  <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
                )}
              </button>
              
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-72 bg-gray-900/95 backdrop-blur-xl border border-gray-700/50 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] py-2 z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-800 mb-1 bg-gray-800/30 flex items-center justify-between">
                    <p className="text-sm font-bold text-white">Notifications</p>
                    {paymentNotifications.length > 0 && (
                      <button
                        onClick={dismissAllPaymentNotifications}
                        className="text-[11px] text-gray-500 hover:text-white transition-colors"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {totalNotificationCount === 0 ? (
                      <div className="px-4 py-4 text-sm text-gray-400 text-center">No new notifications</div>
                    ) : (
                      <>


                        {/* Payment Link Received Notifications */}
                        {paymentNotifications.map(({ booking, tx }) => (
                          <div
                            key={tx.id}
                            className="w-full text-left px-4 py-3 text-sm hover:bg-white/5 transition-colors border-b border-gray-800/50 last:border-0 flex items-start gap-3 group/notif"
                          >
                            <div className="mt-0.5 p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex-shrink-0">
                              <DollarSign size={14} className="text-emerald-400" />
                            </div>
                            <button
                              className="flex-1 text-left min-w-0"
                              onClick={() => {
                                selectBooking(booking.id);
                                setView('billing');
                                setShowNotifications(false);
                              }}
                            >
                              <p className="font-medium text-white truncate">{getBookingDisplayName(booking)}</p>
                              <p className="text-xs text-emerald-400 mt-0.5">Payment Received — AED {(Number(tx.amount) || 0).toLocaleString()}</p>
                              <p className="text-[10px] text-gray-500 mt-0.5">{tx.date}</p>
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); dismissPaymentNotification(tx.id); }}
                              className="opacity-0 group-hover/notif:opacity-100 transition-opacity text-gray-500 hover:text-gray-300 p-1 flex-shrink-0"
                              aria-label="Dismiss notification"
                              title="Dismiss"
                            >
                              <XCircle size={14} />
                            </button>
                          </div>
                        ))}

                        {/* Add-on Request Notifications */}
                        {pendingAddonsBookings.map(booking => (
                          <button
                            key={booking.id}
                            onClick={() => {
                              selectBooking(booking.id);
                              setView('proposal');
                              setShowNotifications(false);
                            }}
                            className="w-full text-left px-4 py-3 text-sm hover:bg-white/5 transition-colors border-b border-gray-800/50 last:border-0"
                          >
                            <p className="font-medium text-white truncate">{getBookingDisplayName(booking)}</p>
                            <p className="text-xs text-neon-blue mt-1">New Add-ons Requested</p>
                          </button>
                        ))}

                        {/* Dismiss All button for payment notifications */}
                        {paymentNotifications.length > 1 && (
                          <button
                            onClick={dismissAllPaymentNotifications}
                            className="w-full px-4 py-2 text-xs text-gray-500 hover:text-gray-300 hover:bg-white/5 transition-colors text-center"
                          >
                            Dismiss all payment notifications
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                onClick={toggleSettings}
                aria-label="Account settings"
                className="w-10 h-10 rounded-full border border-white/20 overflow-hidden flex items-center justify-center bg-black/40 hover:border-white/50 transition-colors focus:outline-none"
              >
                <img src="/assets/isometric_logo_no_bg.png" alt="Profile" className="w-full h-full object-cover scale-[1.6]" />
              </button>
              
              {showSettings && (
                <div className="absolute right-0 mt-2 w-48 bg-gray-900/90 backdrop-blur-xl border border-gray-700/50 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] py-2 z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-800 mb-1 bg-gray-800/30">
                    <p className="text-sm font-bold text-white">{user ? ((user as any)?.displayName || user?.user_metadata?.name || user?.user_metadata?.full_name || 'Admin').split(' ')[0] : 'Admin'} User</p>
                    <p className="text-xs text-gray-400">Manage Account</p>
                  </div>
                  <button
                    onClick={async () => {
                      // The feed requires CALENDAR_FEED_TOKEN, which only the server
                      // holds — ask for the signed URL rather than guessing one that
                      // 401s. Cache-buster keeps Google off a stale cached feed.
                      let feedUrl: string;
                      try {
                        const res = await authFetch('/api/calendar-feed-url');
                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                        const { url } = await res.json();
                        feedUrl = `${url}&t=${Date.now()}`;
                      } catch (err) {
                        console.error('[calendar] Could not get feed URL:', err);
                        alert('Could not generate the calendar link. Please check that CALENDAR_FEED_TOKEN is configured, then try again.');
                        return;
                      }
                      if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                        alert('Google Calendar requires a public URL to sync. Since you are running locally, it will download the .ics file instead. To sync automatically, please test this feature on the deployed production site.');
                        window.open(feedUrl, '_blank');
                      } else {
                        // Change to webcal:// which explicitly tells Google Calendar to subscribe
                        const webcalUrl = feedUrl.replace(/^https?:\/\//, 'webcal://');
                        const googleCalendarUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`;
                        window.open(googleCalendarUrl, '_blank');
                      }
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-gray-300 hover:bg-gray-800 hover:text-white transition-colors flex items-center gap-2"
                  >
                    <CalendarPlus size={16} /> Sync Calendar
                  </button>
                  <div className="h-px bg-gray-800 my-1 mx-2"></div>
                  <button
                    onClick={() => {
                      // Clears the persisted booking cache and reloads — staff
                      // machines are shared, so customer data must not outlive
                      // the session. See lib/sessionPolicy.ts.
                      void signOutAndClear('user');
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors flex items-center gap-2"
                  >
                    <IconArrowLeft size={16} /> Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      <div className="container relative z-20 mx-auto px-3 py-5 sm:px-6 sm:py-8">
        <div className="mb-6 flex flex-col gap-4 xl:mb-8 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-col gap-2 text-base text-gray-400 sm:flex-row sm:items-center sm:text-lg">
              <p className="break-words">Welcome back, {user ? ((user as any)?.displayName || user?.user_metadata?.name || user?.user_metadata?.full_name || 'Admin').split(' ')[0] : 'Admin'}. Stats for:</p>
              <DashboardDateFilter filter={dateFilter} onChange={setDateFilter} />
            </div>
          </div>
          <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 xl:w-auto">
            <button
              onClick={() => setView('history-forecast')}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-gray-700 bg-gray-900/80 px-5 font-display font-medium text-white shadow-lg backdrop-blur-sm transition-all hover:bg-gray-800 xl:w-auto"
            >
              <TrendingUp size={18} className="text-neon-pink" />
              History & Forecast
            </button>

            <NoiseBackground
              containerClassName="w-full xl:w-fit p-[2px] rounded-full group cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-transform"
              gradientColors={["#00f3ff", "#ff00ff", "#bc13fe"]}
            >
              <button
                onClick={() => { resetBooking(); setModalOpen(true); }}
                className="relative z-10 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-slate-950 px-5 py-1 font-display font-medium text-white shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1),0px_1px_0px_0px_rgba(0,0,0,0.5)] transition-all duration-100"
              >
                <CalendarPlus size={20} className="text-neon-blue" />
                Start New Inquiry
              </button>
            </NoiseBackground>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:mb-8 xl:grid-cols-5 xl:gap-4">
          <StatCard
            label="Inquiries"
            value={stats.inquiries.toString()}
            icon={Inbox}
            color="text-blue-400"
            onClick={() => navigateToList('inquiries')}
            isActive={stats.inquiries > 0}
          />
          <StatCard
            label="Booked"
            value={stats.booked.toString()}
            icon={CheckCircle}
            color="text-green-400"
            onClick={() => navigateToList('booked')}
          />
          <StatCard
            label="Declined"
            value={stats.declined.toString()}
            icon={XCircle}
            color="text-red-400"
            onClick={() => navigateToList('declined')}
          />
          <StatCard
            label="Payments Received"
            value={formatCurrency(stats.paymentsReceived)}
            icon={DollarSign}
            color="text-neon-blue"
            onClick={() => navigateToList('payments')}
            isActive={stats.paymentsReceived > 0}
          />
          <StatCard
            label="Pipeline"
            value={formatCurrency(stats.pendingPayments)}
            icon={TrendingUp}
            color="text-neon-pink"
            subtext="Pending Payments"
            onClick={() => navigateToList('pipeline')}
            isActive={stats.pendingPayments > 0}
          />
        </div>



        <div className="w-full">
          <div className="bg-neon-card border border-gray-800 rounded-xl flex flex-col h-full min-h-[500px] relative overflow-hidden transition-colors">

            <Vortex
              backgroundColor="transparent"
              rangeY={800}
              particleCount={500}
              baseHue={120}
              className="absolute inset-0 w-full h-full pointer-events-none"
              containerClassName="absolute inset-0 w-full h-full"
            />


            <div className="p-6 border-b border-gray-800 flex justify-between items-center bg-gray-900/80 backdrop-blur-sm rounded-t-xl relative z-10">
              <h3 className="font-display font-bold text-lg text-white flex items-center gap-2">
                <Calendar size={18} className="text-neon-blue" /> Schedule ({scheduleFilter.label})
              </h3>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  onClick={() => setView('event-flow')}
                  className="text-xs py-1.5 h-[38px] border-gray-700 bg-gray-900 hover:bg-gray-800 text-white"
                >
                  <GanttChart size={16} /> Event Flow
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setView('kitchen-display')}
                  className="text-xs py-1.5 h-[38px] border-gray-700 bg-gray-900 hover:bg-gray-800 text-white"
                >
                  <Utensils size={16} /> Kitchen Display
                </Button>
                <DashboardDateFilter filter={scheduleFilter} onChange={setScheduleFilter} />
              </div>
            </div>

            <div className="p-0 overflow-x-auto rounded-b-xl relative z-10">
              <table className="w-full text-left table-fixed">
                <thead className="bg-gray-900/60 text-gray-500 text-xs uppercase backdrop-blur-sm">
                  <tr>
                    <th className="px-6 py-3 font-medium w-[15%]">
                      {isSingleDayView ? 'Time' : 'Date & Time'}
                    </th>
                    <th className="px-6 py-3 font-medium w-[20%]">Name</th>
                    <th className="px-6 py-3 font-medium w-[20%]">Experience</th>
                    <th className="px-6 py-3 font-medium w-[15%]">
                      <EventTypeFilter value={scheduleEventTypeFilter} onChange={setScheduleEventTypeFilter} />
                    </th>
                    <th className="px-6 py-3 font-medium w-[15%]">Party Room</th>
                    <th className="px-6 py-3 font-medium text-right w-[15%]">Group Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800 text-sm">
                  {scheduleData.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-0 border-none">
                        <div className="h-[25rem] w-full rounded-b-xl bg-transparent relative flex flex-col items-center justify-center antialiased">
                          <div className="max-w-2xl mx-auto p-4 flex flex-col items-center relative z-10">
                            <div className="p-3 bg-gray-900/80 rounded-full mb-3 border border-gray-800 backdrop-blur-md shadow-lg">
                              <Clock size={32} className="text-gray-400" />
                            </div>
                            <h3 className="text-lg font-bold text-white mb-1">Quiet Day on the Track</h3>
                            <p className="text-gray-500 text-center text-sm">
                              No confirmed events scheduled for {scheduleFilter.label.toLowerCase()}.
                            </p>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    scheduleData.map(booking => {
                      const endTime = calculateEventEndTime(booking.timeline, booking.time, booking.addons || booking.proposalData?.addons, booking.experience, booking.groupSize);
                      return (
                        <tr key={booking.id} className="hover:bg-white/5 transition-colors cursor-pointer border-b border-gray-800/40" onClick={() => selectBooking(booking.id)}>
                          <td className="px-6 py-4 font-mono text-neon-blue truncate">
                            {!isSingleDayView && (
                              <div className="text-xs text-gray-400 mb-1 font-sans">{booking.date}</div>
                            )}
                            {booking.time}{endTime ? ` - ${endTime}` : ''}
                          </td>
                          <td className="px-6 py-4 font-medium text-white truncate">
                            {getBookingDisplayName(booking)}
                          </td>
                          <td className="px-6 py-4 truncate">
                            {booking.experience === 'Chaos Karts' ? (
                                <img src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png" alt="Chaos Karts" className="h-9 w-auto" />
                            ) : booking.experience === 'Pac-Man Live' ? (
                                <img src="/assets/pacman-logo-front.png" alt="Pac-Man Live" className="h-9 w-auto" />
                            ) : booking.experience === 'Hyper Tag' ? (
                                <img src="/assets/hypert.png" alt="Hyper Tag" className="h-9 scale-[1.6] origin-left object-contain" />
                            ) : (
                                <span className="inline-flex items-center gap-2 px-2 py-1 rounded-md border text-xs font-bold border-purple-500/30 bg-purple-500/5 text-purple-400">
                                    {booking.experience}
                                </span>
                            )}
                          </td>
                          <td className="px-6 py-4 truncate">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium border ${booking.eventType === 'Birthday' ? 'border-purple-500/30 bg-purple-500/10 text-purple-400' :
                              booking.eventType === 'Corporate' ? 'border-blue-500/30 bg-blue-500/10 text-blue-400' :
                                'border-pink-500/30 bg-pink-500/10 text-pink-400'
                              }`}>
                              {booking.eventType}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-gray-300 truncate">
                            {getBookingPartyRoom(booking)}
                          </td>
                          <td className="px-6 py-4 text-gray-400 text-right truncate">{booking.groupSize} Pax</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-neon-card border border-gray-800 rounded-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl">
            <div className="p-6 border-b border-gray-800">
              <h3 className="text-xl font-display font-bold text-white flex items-center gap-2">
                <IconUsers className="text-neon-blue" /> Enter Admin PIN
              </h3>
              <p className="text-sm text-gray-400 mt-1">Please enter your PIN to manage staff.</p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                // We'll hardcode 9855 for now
                if (pinInput === '9855') {
                  setShowPinModal(false);
                  setPinInput('');
                  setPinError(false);
                  setView('staff');
                } else {
                  setPinError(true);
                  setPinInput('');
                }
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">Your PIN</label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={pinInput}
                  onChange={e => setPinInput(e.target.value)}
                  className={`w-full bg-gray-900 border rounded-lg px-4 py-3 text-center text-2xl tracking-widest text-white placeholder-gray-500 outline-none transition-all ${
                    pinError ? 'border-red-500 focus:border-red-500' : 'border-gray-700 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue'
                  }`}
                  placeholder="****"
                />
                {pinError && <p className="text-xs text-red-500 mt-2 text-center">Incorrect PIN. Please try again.</p>}
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowPinModal(false);
                    setPinInput('');
                    setPinError(false);
                  }}
                  className="px-4 py-2 w-full text-sm font-medium text-gray-300 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-neon-blue hover:bg-[#00d0eb] w-full text-black px-6 py-2 rounded-lg font-bold text-sm transition-colors flex items-center justify-center"
                >
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
import { ClientPortalView } from './ClientPortalView';
import { ClientProposalLandingView } from './ClientProposalLandingView';
import { WaiversView } from './WaiversView';
import { ClientDashboardView } from './ClientDashboardView';
import { ClientWaiverView } from './ClientWaiverView';
import { useAuth } from '../hooks/useAuth';
import { useIdleLogout } from '../hooks/useIdleLogout';
import { LoginView } from './LoginView';
import { UserManagementView } from './UserManagementView';

// Module-level guard: track Stripe sessions already processed in this page load
const _processedStripeSessions = new Set<string>();

const App: React.FC = () => {
  const bookings = useStore(state => state.bookings);
  const currentView = useStore(state => state.currentView);
  const scheduleFilter = useStore(state => state.scheduleFilter);
  const selectBooking = useStore(state => state.selectBooking);
  const setView = useStore(state => state.setView);
  const resetBooking = useStore(state => state.resetBooking);
  const injectBooking = useStore(state => state.injectBooking);
  const setCurrentUser = useStore(state => state.setCurrentUser);
  const { user, loading, sessionExpired } = useAuth();

  const isPublicUrl = React.useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const bookingId = params.get('bookingId');
    const action = params.get('action');
    const viewQuery = params.get('view');
    const data = params.get('data');
    
    if (data) return true;
    if (bookingId) {
      if (action === 'stripe_success' || action === 'confirm' || action === 'decline') return true;
      if (viewQuery === 'proposal' || viewQuery === 'client-proposal' || viewQuery === 'waiver' || viewQuery === 'client-waiver' || viewQuery === 'client-dashboard' || viewQuery === 'dashboard') return true;
    }
    return false;
  }, []);

  React.useEffect(() => {
    if (user) {
      let name = 'Admin';
      const displayName = (user as any)?.displayName || user.user_metadata?.name || user.user_metadata?.full_name;
      if (displayName) {
        name = displayName.split(' ')[0];
      } else if (user.email) {
        const prefix = user.email.split('@')[0];
        name = prefix.charAt(0).toUpperCase() + prefix.slice(1);
      }
      setCurrentUser(name);
    } else {
      setCurrentUser(null);
    }
  }, [user, setCurrentUser]);

  // Start staff-wide Supabase sync only after auth and only for internal routes.
  React.useEffect(() => {
    if (loading || isPublicUrl || !user) return;

    const unsubscribe = useStore.getState().startSupabaseSync();
    return unsubscribe;
  }, [loading, isPublicUrl, user?.id]);

  // Expire unattended staff sessions. Only for signed-in internal routes —
  // public client pages have no session to end.
  useIdleLogout(!loading && !isPublicUrl && !!user);

  // Sync navigation state with browser history (back/forward buttons).
  React.useEffect(() => {
    const cleanup = useStore.getState().initHistorySync();
    return cleanup;
  }, []);

  const _paymentInProgressRef = React.useRef(false);
  React.useEffect(() => {
    // Check if client arrived via email link
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const bookingId = params.get('bookingId');
    const viewQuery = params.get('view');
    // The `?data=<base64>` path was removed: it decoded an UNSIGNED, unverified
    // booking straight into the store, so a hand-crafted link could inject a
    // fabricated booking (and, before the outbound sync was gated off public
    // routes, get it upserted). Its producer was already dead code — encodeData
    // was imported in two files but never called.

    if (bookingId && action === 'stripe_success') {
      const sessionId = params.get('session_id');

      // Payment fulfilment is SERVER-ONLY.
      //
      // This page used to confirm the booking, generate its timeline and record
      // the payment from the browser. Two problems with that: it needs anon
      // write access to `bookings`, which is exactly what this refactor removes;
      // and the no-session_id branch simply GUESSED the amount
      // (Math.ceil(finalPrice * 0.3 / 5) * 5) and wrote it as a real payment —
      // so hitting ?action=stripe_success&bookingId=X with no session marked any
      // booking confirmed and invented a deposit for it, free.
      //
      // Now: /api/verify-stripe-session is the only writer (it checks
      // payment_status === 'paid' with Stripe as the authority), the webhook is
      // the backstop, and this page only polls and re-reads.
      if (!sessionId) {
        window.history.replaceState({}, '', window.location.pathname);
        setPaymentStatus('delayed');
        setView('client-dashboard');
        return;
      }

      if (_processedStripeSessions.has(sessionId)) {
        window.history.replaceState({}, '', window.location.pathname);
        setView('client-dashboard');
        return;
      }
      _processedStripeSessions.add(sessionId);
      window.history.replaceState({}, '', window.location.pathname);
      _paymentInProgressRef.current = true;
      setPaymentStatus('processing');
      setView('client-dashboard');

      void (async () => {
        // Stripe's webhook and this verify call race; a few retries covers the
        // gap without the customer refreshing.
        let fulfilled = false;
        for (let attempt = 0; attempt < 4 && !fulfilled; attempt += 1) {
          if (attempt > 0) await new Promise(r => setTimeout(r, 3000));
          try {
            const res = await fetch(`/api/verify-stripe-session?session_id=${encodeURIComponent(sessionId)}`);
            if (res.ok) {
              const data = await res.json();
              if (data?.fulfilled) fulfilled = true;
            }
          } catch (err) {
            console.error('[Stripe] Verify attempt failed:', err);
          }
        }

        try {
          const fresh = await getPublicBooking(bookingId);
          useStore.getState().injectBooking(fresh);
          useStore.setState({ currentBooking: fresh, selectedBookingId: bookingId });
        } catch (err) {
          console.error('[Stripe] Could not refresh booking after payment:', err);
        }

        // 'delayed' is not an error: the payment succeeded at Stripe, the
        // webhook just has not landed yet. Never imply the payment failed.
        setPaymentStatus(fulfilled ? 'success' : 'delayed');
        setTimeout(() => {
          setPaymentStatus(null);
          _paymentInProgressRef.current = false;
        }, fulfilled ? 4000 : 8000);
      })();

      return;
    } else if (bookingId && (action === 'confirm' || action === 'decline')) {
      const targetBooking = bookings.find(b => b.id === bookingId);
      if (targetBooking) {
        selectBooking(bookingId);
        setView('client-portal');
      }
    } else if (bookingId && (viewQuery === 'proposal' || viewQuery === 'client-proposal')) {
      // Use setState directly instead of selectBooking() to avoid it forcing currentView to 'proposal'
      // which would break isPublicState detection. The child component handles Supabase fetch fallback.
      const found = bookings.find(b => b.id === bookingId);
      if (found) {
        useStore.setState({ currentBooking: found, selectedBookingId: bookingId });
      } else {
        useStore.setState({ selectedBookingId: bookingId });
      }
      setView('client-proposal' as any);
    } else if (bookingId && (viewQuery === 'waiver' || viewQuery === 'client-waiver')) {
      // Use setState directly — selectBooking() sets currentView:'proposal' which breaks isPublicState
      const found = bookings.find(b => b.id === bookingId);
      if (found) {
        useStore.setState({ currentBooking: found, selectedBookingId: bookingId });
      } else {
        useStore.setState({ selectedBookingId: bookingId });
      }
      setView('client-waiver' as any);
    } else if (bookingId && (viewQuery === 'client-dashboard' || viewQuery === 'dashboard')) {
      // Use setState directly — selectBooking() sets currentView:'proposal' which breaks isPublicState
      const found = bookings.find(b => b.id === bookingId);
      if (found) {
        useStore.setState({ currentBooking: found, selectedBookingId: bookingId });
      } else {
        useStore.setState({ selectedBookingId: bookingId });
      }
      setView('client-dashboard' as any);
    } else if (currentView === 'client-portal' || (currentView as any) === 'client-proposal' || (currentView as any) === 'client-waiver' || (currentView as any) === 'client-dashboard') {
      if (!bookingId && !_paymentInProgressRef.current) {
        resetBooking();
        setView('dashboard');
      }
    }
  }, [selectBooking, setView, resetBooking, injectBooking, bookings, currentView]);

  const getEventFlowDate = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const todayStr = `${year}-${month}-${day}`;

    if (!scheduleFilter) return todayStr;

    switch (scheduleFilter.type) {
      case 'today': return todayStr;
      case 'tomorrow':
        const tmr = new Date(now);
        tmr.setDate(tmr.getDate() + 1);
        const tYear = tmr.getFullYear();
        const tMonth = String(tmr.getMonth() + 1).padStart(2, '0');
        const tDay = String(tmr.getDate()).padStart(2, '0');
        return `${tYear}-${tMonth}-${tDay}`;
      case 'yesterday':
        const yst = new Date(now);
        yst.setDate(yst.getDate() - 1);
        const yYear = yst.getFullYear();
        const yMonth = String(yst.getMonth() + 1).padStart(2, '0');
        const yDay = String(yst.getDate()).padStart(2, '0');
        return `${yYear}-${yMonth}-${yDay}`;
      case 'on':
        return scheduleFilter.startDate || todayStr;
      case 'between':
        return scheduleFilter.startDate || todayStr;
      default:
        return todayStr;
    }
  };

  const renderView = () => {
    switch (currentView) {
      case 'dashboard': return <DashboardView />;
      case 'proposal': return <ProposalView />;
      case 'timeline': return <TimelineView />;
      case 'waivers': return <WaiversView />;
      case 'billing': return <BillingView />;
      case 'bookings-list': return <BookingsListView />;
      case 'event-flow': return <EventFlowView initialDate={getEventFlowDate()} />;
      case 'kitchen-display': return <KitchenDisplayView initialDate={getEventFlowDate()} />;
      case 'history-forecast': return <HistoryForecastView />;
      case 'inclusions': return <InclusionsView />;
      case 'client-portal': return <ClientPortalView />;
      case 'client-proposal': return <ClientProposalLandingView />;
      case 'client-waiver': return <ClientWaiverView />;
      case 'client-dashboard': return <ClientDashboardView />;
      case 'staff': return <UserManagementView />;
      case 'activity-log': return <ActivityLogView />;
      case 'analytics': return <AnalyticsView />;
      default: return null;
    }
  };

  const isPublicState = currentView === 'client-portal' || (currentView as any) === 'client-proposal' || (currentView as any) === 'client-waiver' || (currentView as any) === 'client-dashboard';
  const isConfirmedBookingView = ['proposal', 'timeline', 'waivers', 'billing', 'activity-log'].includes(currentView);

  const [urlTimeout, setUrlTimeout] = React.useState(false);
  const [paymentStatus, setPaymentStatus] = React.useState<'processing' | 'success' | 'delayed' | null>(null);
  React.useEffect(() => {
    if (isPublicUrl && !isPublicState) {
      const timer = setTimeout(() => setUrlTimeout(true), 5000);
      return () => clearTimeout(timer);
    }
  }, [isPublicUrl, isPublicState]);

  const isTransitioningToPublic = isPublicUrl && !isPublicState && !urlTimeout;

  // If calculating authentication state or waiting for public route to resolve, show a subtle loading spinner
  if (loading || isTransitioningToPublic) {
    const isPaymentReturn = isPublicUrl && new URLSearchParams(window.location.search).get('action') === 'stripe_success';
    return (
      <div className="min-h-screen bg-neon-dark bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-gray-900 via-[#0a0a12] to-[#0a0a12] flex flex-col items-center justify-center gap-4">
        {isPaymentReturn ? (
          <>
            <div className="relative">
              <div className="w-16 h-16 border-[3px] border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin"></div>
              <DollarSign className="absolute inset-0 m-auto w-6 h-6 text-cyan-400 animate-pulse" />
            </div>
            <div className="text-center mt-2">
              <p className="text-white text-lg font-semibold">Processing your payment...</p>
              <p className="text-gray-400 text-sm mt-1">Please don't close your browser</p>
            </div>
          </>
        ) : (
          <div className="w-8 h-8 border-2 border-neon-blue border-t-transparent rounded-full animate-spin"></div>
        )}
      </div>
    );
  }

  // If it's an internal view and there's no user, show login page.
  // On an expired (not deliberate) sign-out the local booking cache is kept
  // intact, so warn that signing back in is what will flush any unsynced edits.
  if (!isPublicState && !user) {
    return (
      <>
        {sessionExpired && (
          <div
            role="status"
            className="fixed top-0 inset-x-0 z-50 bg-amber-500/15 border-b border-amber-500/40 text-amber-200 px-4 py-3 text-sm text-center"
          >
            Your session expired for security. Any unsaved changes are still on
            this device — sign in again to save them.
          </div>
        )}
        <LoginView />
      </>
    );
  }

  return (
    <>
      {/* Payment status overlay */}
      {paymentStatus && (
        <div className="fixed inset-0 z-[9999] bg-[#0a0a12]/95 backdrop-blur-sm flex items-center justify-center" style={{ animation: paymentStatus === 'success' ? 'none' : undefined }}>
          <div className="flex flex-col items-center gap-5 animate-[fadeIn_0.3s_ease-out]">
            {paymentStatus === 'processing' ? (
              <>
                <div className="relative">
                  <div className="w-20 h-20 border-[3px] border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin"></div>
                  <DollarSign className="absolute inset-0 m-auto w-8 h-8 text-cyan-400 animate-pulse" />
                </div>
                <div className="text-center">
                  <p className="text-white text-xl font-semibold">Processing your payment...</p>
                  <p className="text-gray-400 text-sm mt-2">Please don't close your browser</p>
                </div>
              </>
            ) : paymentStatus === 'delayed' ? (
              <>
                {/* The payment DID succeed at Stripe — only our confirmation is
                    behind. Never word this as a failure. */}
                <div className="relative animate-[scaleIn_0.4s_ease-out]">
                  <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center">
                    <ShieldCheck className="w-10 h-10 text-emerald-400" />
                  </div>
                </div>
                <div className="text-center animate-[fadeIn_0.5s_ease-out_0.2s_both]">
                  <p className="text-white text-2xl font-bold">Payment received</p>
                  <p className="text-emerald-400 text-base mt-1 font-medium">Your confirmation is processing</p>
                  <p className="text-gray-400 text-sm mt-3">You'll receive an email shortly. If anything looks wrong, contact our events team.</p>
                </div>
              </>
            ) : (
              <>
                <div className="relative animate-[scaleIn_0.4s_ease-out]">
                  <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center">
                    <ShieldCheck className="w-10 h-10 text-emerald-400" />
                  </div>
                </div>
                <div className="text-center animate-[fadeIn_0.5s_ease-out_0.2s_both]">
                  <p className="text-white text-2xl font-bold">Thank you!</p>
                  <p className="text-emerald-400 text-base mt-1 font-medium">Your booking is confirmed</p>
                  <p className="text-gray-500 text-xs mt-3">Redirecting you shortly...</p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-neon-blue focus:text-black focus:rounded-lg focus:text-sm focus:font-bold"
      >
        Skip to content
      </a>
      <MainLayout isConfirmedBookingView={isConfirmedBookingView} isPublicState={isPublicState}>
        <div id="main-content">
          {renderView()}
        </div>
      </MainLayout>
    </>
  );
};

export default App;
