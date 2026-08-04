
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { Booking, DashboardFilter } from '../types';
import {
    PieChart,
    Activity,
    DollarSign,
    TrendingUp,
    Inbox,
    AlertTriangle,
    Globe,
    Search,
    Calendar,
    CheckCircle,
    Check,
    XCircle,
    Clock,
    ArrowLeft,
    ChevronRight,
    Home,
    Send, // Added Send icon
    Wallet,
    MessageSquare,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
    type LucideIcon
} from 'lucide-react';
import { DottedGlowBackground } from './ui/dotted-glow-background';
import { WavyBackground } from './ui/wavy-background';
import { Meteors } from './ui/meteors';
import { DashboardDateFilter } from './DashboardDateFilter';
import { EventMonthFilter } from './EventMonthFilter';
import { EventTypeFilter } from './EventTypeFilter';
import { isBirthdayEvent, isCorporateEvent, isSchoolEvent, getNormalizedEventType, calculateAddonsPrice } from '../store/shared';
import { formatEventDate, formatEventDateTime, formatReceivedDateTime, getReceivedTimestampMs } from '../lib/bookingDateDisplay';
import { formatLeadDuration, getLeadOpsStatus } from '../lib/leadOps';
import { safeText } from '../lib/utils';

// Reusable Progress Bar Component that avoids React inline styles for AST/linter compatibility
const ProgressBar: React.FC<{ percentage: number; color?: string; className?: string }> = ({ percentage, color, className }) => {
    const barRef = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        if (barRef.current) {
            barRef.current.style.width = `${percentage}%`;
            if (color) {
                barRef.current.style.backgroundColor = color;
            }
        }
    }, [percentage, color]);
    return <div ref={barRef} className={`h-full rounded-full ${className || ''}`} />;
};

const FILTER_BG_CLASSES: Record<string, string> = {
    inquiries: "bg-[url(/assets/in.png)] bg-cover bg-center",
    pipeline: "bg-[url(/assets/pen.png)] bg-cover bg-center",
    booked: "bg-[url(/assets/b.png)] bg-cover bg-center",
    declined: "bg-[url(/assets/d.png)] bg-cover bg-center",
    payments: "bg-[url(/assets/p.png)] bg-cover bg-center"
};

// Helper to calculate exact financials from transactions array
type BookingFinancials = { basePrice: number, adjustedTotal: number, effectivePayments: number, remaining: number };
const calculateFinancials = (b: Booking): BookingFinancials => {
    if (b.status === 'cancelled') {
        return { basePrice: 0, adjustedTotal: 0, effectivePayments: 0, remaining: 0 };
    }
    let d = 0, p = 0, r = 0;
    if (b.transactions) {
        b.transactions.forEach(tx => {
            if (tx.type === 'discount') d += (Number(tx.amount) || 0);
            if (tx.type === 'payment') p += (Number(tx.amount) || 0);
            if (tx.type === 'refund') r += (Number(tx.amount) || 0);
        });
    }
    const activeAddons = b.proposalData?.addons || b.addons;
    const computedAddonsPrice = activeAddons ? calculateAddonsPrice(b, activeAddons) : 0;
    const basePrice = (Number(b.totalPrice) || 0) + computedAddonsPrice;
    
    const legacyDeposit = b.deposit || 0;
    const nonTipTransactions = b.transactions?.filter(t => t.type !== 'tip') || [];
    const hasTransactions = nonTipTransactions.length > 0;
    const grossPayments = hasTransactions ? p : legacyDeposit;
    const adjustedTotal = Math.max(0, basePrice - d);
    const effectivePayments = Math.max(0, grossPayments - r);
    const remaining = b.remainingPayment !== undefined ? b.remainingPayment : Math.max(0, adjustedTotal - effectivePayments);
    
    return { basePrice, adjustedTotal, effectivePayments, remaining };
};

// Helper for safe date string generation (Local Time)
const getLocalDateStr = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getMonthYearFromDateStr = (dateStr: string | undefined): string | null => {
    if (!dateStr) return null;
    const parts = dateStr.substring(0, 10).split('-');
    if (parts.length === 3) {
        const dateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        if (!isNaN(dateObj.getTime())) {
            return dateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        }
    }

    const dateObj = new Date(dateStr);
    if (isNaN(dateObj.getTime())) return null;
    return dateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

const getCustomerDisplay = (booking: Booking) => {
    if (booking.eventType === 'Venue Book Out' && booking.venueBookingName) {
        return {
            title: booking.venueBookingName,
            subtitle: booking.customer.name,
            isCelebrant: false
        };
    } else if (isBirthdayEvent(booking)) {
        return {
            title: booking.celebrantName || booking.customer.name,
            subtitle: booking.customer.email,
            isCelebrant: true
        };
    } else if (isCorporateEvent(booking) || isSchoolEvent(booking)) {
        return {
            title: booking.companyName || booking.customer.name,
            subtitle: booking.customer.name,
            isCelebrant: false
        };
    }
    return {
        title: booking.customer.name,
        subtitle: booking.customer.email,
        isCelebrant: false
    };
};

const formatLeadDateTime = (date: Date | null) => {
    if (!date) return 'Unknown';
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ', ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const getEventTypeStyles = (booking: Booking) =>
    (isCorporateEvent(booking) || isSchoolEvent(booking)) ? 'border-blue-500/30 text-blue-400 bg-blue-500/10' :
        isBirthdayEvent(booking) ? 'border-purple-500/30 text-purple-400 bg-purple-500/10' :
            booking.eventType === 'Venue Book Out' ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10' : 'border-pink-500/30 text-pink-400 bg-pink-500/10';

const StatusBadge: React.FC<{ booking: Booking }> = ({ booking }) => {
    if (booking.status === 'confirmed') {
        return (
            <span className="flex items-center gap-1.5 text-green-400 text-xs font-bold bg-green-400/10 px-2 py-1 rounded-full w-fit">
                <CheckCircle size={14} /> Confirmed
            </span>
        );
    }
    if (booking.status === 'declined') {
        return (
            <span className="flex items-center gap-1.5 text-red-400 text-xs font-bold bg-red-400/10 px-2 py-1 rounded-full w-fit">
                <XCircle size={14} /> Declined
            </span>
        );
    }
    if (booking.status === 'cancelled') {
        return (
            <span className="flex items-center gap-1.5 text-gray-400 text-xs font-bold bg-gray-400/10 px-2 py-1 rounded-full w-fit">
                <XCircle size={14} /> Canceled
            </span>
        );
    }
    if (booking.status === 'proposal sent') {
        return (
            <span className="flex items-center gap-1.5 text-neon-blue text-xs font-bold bg-neon-blue/10 px-2 py-1 rounded-full w-fit border border-neon-blue/20">
                <Send size={14} /> Proposal Sent
            </span>
        );
    }
    return (
        <span className="flex items-center gap-1.5 text-yellow-400 text-xs font-bold bg-yellow-400/10 px-2 py-1 rounded-full w-fit">
            <Inbox size={14} /> Inquiry
        </span>
    );
};

const LeadOpsBadges: React.FC<{ booking: Booking }> = ({ booking }) => {
    const leadOps = getLeadOpsStatus(booking);

    if (!leadOps.isOpenLead && !leadOps.hasSafeFailure) return null;

    const slaLabel = leadOps.slaState === 'met'
        ? 'First response logged'
        : leadOps.slaState === 'overdue'
            ? `SLA overdue ${formatLeadDuration(leadOps.minutesPastSla || 0)}`
            : leadOps.slaState === 'due'
                ? `SLA due in ${formatLeadDuration(leadOps.minutesUntilSlaDue || 0)}`
                : null;

    const slaClass = leadOps.slaState === 'overdue'
        ? 'border-red-500/30 bg-red-500/10 text-red-300'
        : leadOps.slaState === 'due'
            ? 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300'
            : 'border-green-500/30 bg-green-500/10 text-green-300';

    return (
        <div className="mt-2 flex max-w-full flex-wrap gap-1.5 lg:max-w-[240px]">
            {slaLabel && (
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${slaClass}`}>
                    <Clock size={11} /> {slaLabel}
                </span>
            )}
            {leadOps.needsFollowUp && (
                <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-orange-300">
                    <Send size={11} /> Follow-up due
                </span>
            )}
            {leadOps.qualityState === 'needs_check' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-300">
                    <CheckCircle size={11} /> QC needed
                </span>
            )}
            {leadOps.hasSafeFailure && (
                <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-300">
                    <AlertTriangle size={11} /> Failure queued
                </span>
            )}
            {leadOps.conversationCount > 0 && (
                <span
                    title={`Conversation activity. First SLA: ${formatLeadDateTime(leadOps.firstResponseDueAt)}`}
                    className="inline-flex items-center gap-1 rounded-full border border-gray-700 bg-gray-800/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-300"
                >
                    <MessageSquare size={11} /> {leadOps.conversationCount}
                </span>
            )}
        </div>
    );
};

const BookingTableRow = React.memo(({ booking, bookingFilter, isDateMatched, onSelect }: {
    booking: Booking;
    bookingFilter: string;
    isDateMatched: (targetDateStr: string | undefined) => boolean;
    onSelect: (id: string) => void;
}) => {
    const { title, subtitle, isCelebrant } = getCustomerDisplay(booking);
    const isLeadQueueView = bookingFilter === 'inquiries';
    const eventTypeStyles = getEventTypeStyles(booking);
    const sourceLabel = typeof booking.source === 'string' ? booking.source.trim() : '';
    const notesPreview = booking.specialNotes?.trim();
    const showInquiryContext = isLeadQueueView || booking.status === 'inquiry' || Boolean(notesPreview);

    const handleSelect = React.useCallback(() => onSelect(booking.id), [onSelect, booking.id]);

    return (
        <tr
            onClick={handleSelect}
            className="hover:bg-white/5 transition-colors cursor-pointer group"
        >
            <td className="px-6 py-4 text-sm font-mono text-gray-500">#{booking.id}</td>
            <td className="px-6 py-4">
                <div>
                    <p className="text-white font-medium text-sm">{title}</p>
                    {subtitle && subtitle !== title && (
                        <p className="text-gray-500 text-xs">{subtitle}</p>
                    )}
                    {showInquiryContext && (sourceLabel || notesPreview) && (
                        <div className="mt-2 flex max-w-[320px] flex-wrap items-center gap-2">
                            {sourceLabel && (
                                <span className="inline-flex items-center gap-1 rounded border border-purple-500/25 bg-purple-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-purple-300">
                                    <Globe size={10} />
                                    {sourceLabel}
                                </span>
                            )}
                            {notesPreview && (
                                <span
                                    className="inline-flex min-w-0 max-w-[280px] items-center gap-1 rounded border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200"
                                    title={notesPreview}
                                >
                                    <MessageSquare size={10} className="shrink-0" />
                                    <span className="truncate">{notesPreview}</span>
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </td>
            <td className="px-6 py-4">
                <div className="flex flex-col gap-1">
                    {bookingFilter === 'payments' && (
                        <div className="flex items-center gap-2 text-neon-blue text-sm font-bold mb-1">
                            <Wallet size={14} />
                            {(() => {
                                if (booking.transactions && booking.transactions.length > 0) {
                                    const paymentTxs = booking.transactions.filter(t => t.type === 'payment' || t.type === 'refund');
                                    if (paymentTxs.length > 0) {
                                        const sorted = [...paymentTxs].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                                        return sorted[0].date.substring(0, 10);
                                    }
                                }
                                return booking.paymentDate || booking.inquiryReceivedDate || booking.date;
                            })()}
                        </div>
                    )}
                    {isLeadQueueView ? (
                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2 text-xs text-gray-400" title="Inquiry Received">
                                <Clock size={12} className="text-gray-500" />
                                <span>Received: {formatReceivedDateTime(booking.inquiryReceivedDate, booking.createdAt)}</span>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-gray-200 font-medium whitespace-nowrap" title="Event Date & Time">
                                <Calendar size={14} className="text-neon-blue" />
                                <span>Event: {formatEventDateTime(booking)}</span>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className={`flex items-center gap-2 text-sm ${bookingFilter === 'payments' ? 'text-white border-t border-gray-800/50 pt-1 mt-1 font-medium' : 'text-gray-300'}`}>
                                <Calendar size={14} className={bookingFilter === 'payments' ? 'text-white' : 'text-neon-blue'} />
                                {bookingFilter === 'payments' ? <span className="font-bold text-white text-[13.8px]">Event: {formatEventDate(booking.date)}</span> :
                                    bookingFilter === 'all' ? (booking.inquiryReceivedDate || booking.date) :
                                    bookingFilter === 'declined' ? (booking.declinedDate || booking.date) :
                                        booking.date}
                            </div>
                            <div className={`flex items-center gap-2 ${bookingFilter === 'payments' ? 'text-white font-bold text-[13.8px]' : 'text-gray-500 text-xs'}`}>
                                <Clock size={14} className={bookingFilter === 'payments' ? 'text-white' : ''} /> {bookingFilter === 'all' ? (booking.inquiryReceivedDate ? (booking.source || 'Inquiry Received') : booking.time) : booking.time}
                            </div>
                        </>
                    )}

                </div>
            </td>
            <td className="px-6 py-4">
                <div className="space-y-1">
                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide border ${eventTypeStyles}`}>
                        {booking.eventType}
                    </span>
                    <div className="flex items-center gap-2 mt-1">
                        {booking.experience === 'Chaos Karts' && (
                            <img src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png" alt="Chaos Karts" className="h-9 object-contain" />
                        )}
                        {booking.experience === 'Pac-Man Live' && (
                            <img src="/assets/pacman-logo-front.png" alt="Pac-Man Live" className="h-9 object-contain mr-2" />
                        )}
                        {booking.experience === 'Hyper Tag' && (
                            <img src="/assets/hypert.png" alt="Hyper Tag" className="h-9 scale-[1.6] origin-left object-contain mr-2" />
                        )}
                        {booking.experience !== 'Chaos Karts' && booking.experience !== 'Pac-Man Live' && booking.experience !== 'Hyper Tag' && (
                            <span className="text-gray-400 text-xs">{booking.experience}</span>
                        )}
                        <span className="text-gray-400 text-xs">({booking.groupSize} pax)</span>
                    </div>
                </div>
            </td>
            <td className="px-6 py-4">
                <div className="flex flex-col gap-1.5">
                    <StatusBadge booking={booking} />
                    {booking.status === 'declined' && booking.declineReason && (
                        <div className="text-xs text-red-400/80 mt-0.5 max-w-[200px] whitespace-normal break-words" title={booking.declineReason}>
                            Reason: {safeText(booking.declineReason)}
                        </div>
                    )}
                    {booking.status === 'declined' && booking.declineFeedback && (
                        <div className="text-xs text-orange-400/70 mt-0.5 max-w-[200px] whitespace-normal break-words">
                            Feedback: {safeText(booking.declineFeedback)}
                        </div>
                    )}
                </div>
            </td>
            {(() => {
                const fin = calculateFinancials(booking);
                return (
                    <>
                        {bookingFilter === 'pipeline' && (
                            <>
                                <td className="px-6 py-4 text-right">
                                    <span className="text-green-400 font-mono text-sm">
                                        AED {fin.effectivePayments.toLocaleString()}
                                    </span>
                                </td>
                                <td className="px-6 py-4 text-right">
                                    <span className="text-neon-pink font-mono text-sm">
                                        AED {fin.remaining.toLocaleString()}
                                    </span>
                                </td>
                            </>
                        )}
                        <td className="px-6 py-4 text-right">
                            {bookingFilter === 'pipeline' ? (
                                <p className="text-white font-mono font-bold">AED {fin.adjustedTotal.toLocaleString()}</p>
                            ) : bookingFilter === 'payments' ? (
                                <div className="flex flex-col items-end">
                                    <p className="text-green-400 font-mono font-bold">AED {(() => {
                                        let txTotal = 0;
                                        const hasPaymentTxs = booking.transactions && booking.transactions.some(tx => tx.type === 'payment' || tx.type === 'refund');
                                        if (hasPaymentTxs) {
                                        booking.transactions?.forEach(tx => {
                                                if ((tx.type === 'payment' || tx.type === 'refund') && isDateMatched(tx.date)) {
                                                    if (tx.type === 'payment') txTotal += (Number(tx.amount) || 0);
                                                    if (tx.type === 'refund') txTotal -= (Number(tx.amount) || 0);
                                                }
                                            });
                                        } else if (booking.paymentDate && isDateMatched(booking.paymentDate)) {
                                            txTotal = booking.deposit || 0;
                                        }
                                        return txTotal.toLocaleString();
                                    })()}</p>
                                    <p className="text-gray-500 text-[10px] uppercase font-bold mt-1">Pending: AED {fin.remaining.toLocaleString()}</p>
                                </div>
                            ) : (
                                <>
                                    <div className="flex flex-col items-end">
                                        {fin.adjustedTotal !== fin.basePrice && (
                                            <p className="text-gray-500 line-through text-[10px] font-mono mb-0.5">AED {fin.basePrice.toLocaleString()}</p>
                                        )}
                                        <p className="text-white font-mono font-medium">AED {fin.adjustedTotal.toLocaleString()}</p>
                                    </div>
                                    {fin.effectivePayments > 0 ? (
                                        fin.remaining === 0 ? (
                                            <p className="text-green-500 text-xs font-bold">Fully Paid</p>
                                        ) : (
                                            <p className="text-green-400 text-xs">Paid: {fin.effectivePayments.toLocaleString()}</p>
                                        )
                                    ) : (
                                        <p className="text-gray-600 text-xs">Unpaid</p>
                                    )}
                                </>
                            )}
                        </td>
                    </>
                );
            })()}
            <td className="px-6 py-4">
                <ChevronRight className="text-gray-600 group-hover:text-white transition-colors" size={20} />
            </td>
        </tr>
    );
});

const getPaymentAmountForFilter = (
    booking: Booking,
    bookingFilter: string,
    isDateMatched: (targetDateStr: string | undefined) => boolean
) => {
    const fin = calculateFinancials(booking);

    if (bookingFilter !== 'payments') {
        return fin.adjustedTotal;
    }

    let txTotal = 0;
    const hasPaymentTxs = booking.transactions && booking.transactions.some(tx => tx.type === 'payment' || tx.type === 'refund');
    if (hasPaymentTxs) {
        booking.transactions?.forEach(tx => {
            if ((tx.type === 'payment' || tx.type === 'refund') && isDateMatched(tx.date)) {
                if (tx.type === 'payment') txTotal += (Number(tx.amount) || 0);
                if (tx.type === 'refund') txTotal -= (Number(tx.amount) || 0);
            }
        });
    } else if (booking.paymentDate && isDateMatched(booking.paymentDate)) {
        txTotal = booking.deposit || 0;
    }

    return txTotal;
};

const BookingMobileCard = React.memo(({ booking, bookingFilter, isDateMatched, onSelect }: {
    booking: Booking;
    bookingFilter: string;
    isDateMatched: (targetDateStr: string | undefined) => boolean;
    onSelect: (id: string) => void;
}) => {
    const { title, subtitle } = getCustomerDisplay(booking);
    const fin = calculateFinancials(booking);
    const isLeadQueueView = bookingFilter === 'inquiries';
    const eventTypeStyles = getEventTypeStyles(booking);
    const amount = getPaymentAmountForFilter(booking, bookingFilter, isDateMatched);
    const sourceLabel = typeof booking.source === 'string' ? booking.source.trim() : '';
    const notesPreview = booking.specialNotes?.trim();
    const showInquiryContext = isLeadQueueView || booking.status === 'inquiry' || Boolean(notesPreview);
    const handleSelect = React.useCallback(() => onSelect(booking.id), [onSelect, booking.id]);

    return (
        <button
            type="button"
            onClick={handleSelect}
            className="group w-full rounded-xl border border-gray-800 bg-gray-900/70 p-4 text-left shadow-lg transition-colors active:bg-white/10 sm:p-5"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                        <StatusBadge booking={booking} />
                        <span className="rounded-full border border-gray-700 bg-gray-950/60 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wide text-gray-400">
                            #{booking.id}
                        </span>
                    </div>
                    <p className="break-words text-base font-semibold leading-tight text-white">{title}</p>
                    {subtitle && subtitle !== title && (
                        <p className="mt-1 break-all text-xs text-gray-500">{subtitle}</p>
                    )}
                    {showInquiryContext && (sourceLabel || notesPreview) && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            {sourceLabel && (
                                <span className="inline-flex items-center gap-1 rounded border border-purple-500/25 bg-purple-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-purple-300">
                                    <Globe size={10} />
                                    {sourceLabel}
                                </span>
                            )}
                            {notesPreview && (
                                <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                                    <MessageSquare size={10} className="shrink-0" />
                                    <span className="truncate">{notesPreview}</span>
                                </span>
                            )}
                        </div>
                    )}
                </div>
                <ChevronRight className="mt-1 shrink-0 text-gray-600 transition-colors group-active:text-white" size={20} />
            </div>

            {isLeadQueueView && <LeadOpsBadges booking={booking} />}

            <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-gray-800 bg-gray-950/40 p-3">
                    <p className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">
                        <Clock size={12} /> Received
                    </p>
                    <p className="text-gray-200">{formatReceivedDateTime(booking.inquiryReceivedDate, booking.createdAt)}</p>
                </div>
                <div className="rounded-lg border border-gray-800 bg-gray-950/40 p-3">
                    <p className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">
                        <Calendar size={12} /> Event
                    </p>
                    <p className="text-gray-200">{formatEventDateTime(booking)}</p>
                </div>
                <div className="rounded-lg border border-gray-800 bg-gray-950/40 p-3">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-gray-500">Event Type</p>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${eventTypeStyles}`}>
                            {booking.eventType}
                        </span>
                        <span className="text-xs font-medium text-gray-300">{booking.experience}</span>
                        <span className="text-xs text-gray-500">({booking.groupSize} pax)</span>
                    </div>
                </div>
                <div className="rounded-lg border border-gray-800 bg-gray-950/40 p-3">
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-gray-500">
                        {bookingFilter === 'payments' ? 'Received' : bookingFilter === 'pipeline' ? 'Total' : 'Amount'}
                    </p>
                    <p className="font-mono text-base font-bold text-white">AED {amount.toLocaleString()}</p>
                    {bookingFilter === 'pipeline' && (
                        <p className="mt-1 text-xs text-neon-pink">Pending AED {fin.remaining.toLocaleString()}</p>
                    )}
                    {bookingFilter === 'payments' && (
                        <p className="mt-1 text-xs text-gray-500">Pending AED {fin.remaining.toLocaleString()}</p>
                    )}
                    {bookingFilter !== 'payments' && bookingFilter !== 'pipeline' && fin.effectivePayments > 0 && (
                        <p className="mt-1 text-xs text-green-400">
                            {fin.remaining === 0 ? 'Fully paid' : `Paid AED ${fin.effectivePayments.toLocaleString()}`}
                        </p>
                    )}
                </div>
            </div>

            {booking.status === 'declined' && booking.declineReason && (
                <p className="mt-3 break-words text-xs text-red-400/80">Reason: {safeText(booking.declineReason)}</p>
            )}
            {booking.status === 'declined' && booking.declineFeedback && (
                <p className="mt-2 break-words text-xs text-orange-400/70">Feedback: {safeText(booking.declineFeedback)}</p>
            )}
        </button>
    );
});


type DateSortValue = 'received' | 'event_earliest' | 'event_latest';

const DATE_SORT_OPTIONS: { value: DateSortValue; label: string; icon: React.ReactNode }[] = [
    { value: 'received', label: 'Received Date', icon: <Clock size={12} className="text-gray-400" /> },
    { value: 'event_earliest', label: 'Event Earliest', icon: <ArrowUp size={12} className="text-green-400" /> },
    { value: 'event_latest', label: 'Event Latest', icon: <ArrowDown size={12} className="text-blue-400" /> },
];

const DateSortDropdown: React.FC<{ value: DateSortValue; onChange: (v: DateSortValue) => void }> = ({ value, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
    const containerRef = React.useRef<HTMLDivElement>(null);
    const dropdownRef = React.useRef<HTMLDivElement>(null);

    React.useLayoutEffect(() => {
        if (isOpen && dropdownRef.current) {
            dropdownRef.current.style.top = `${dropdownPosition.top}px`;
            dropdownRef.current.style.left = `${dropdownPosition.left}px`;
        }
    }, [isOpen, dropdownPosition]);

    React.useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (containerRef.current && containerRef.current.contains(target)) return;
            if (dropdownRef.current && dropdownRef.current.contains(target)) return;
            setIsOpen(false);
        };
        const handleScroll = () => { if (isOpen) setIsOpen(false); };

        document.addEventListener('mousedown', handleClickOutside);
        window.addEventListener('scroll', handleScroll, true);
        window.addEventListener('resize', handleScroll);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('scroll', handleScroll, true);
            window.removeEventListener('resize', handleScroll);
        };
    }, [isOpen]);

    React.useEffect(() => {
        if (isOpen && containerRef.current) {
            const rect = containerRef.current.getBoundingClientRect();
            const width = 200;
            let left = rect.right - width;
            if (left < 10) left = rect.left;
            setDropdownPosition({ top: rect.bottom + 4, left });
        }
    }, [isOpen]);

    const currentOption = DATE_SORT_OPTIONS.find(o => o.value === value) || DATE_SORT_OPTIONS[0];

    const dropdownContent = (
        <div
            ref={dropdownRef}
            className="fixed w-[200px] bg-[#151520] border border-gray-700 rounded-lg shadow-2xl z-[9999] overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col"
        >
            <div className="bg-gray-900/80 backdrop-blur-md px-2.5 py-1.5 border-b border-gray-800 shrink-0">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Sort By</span>
            </div>
            <div className="py-0.5">
                {DATE_SORT_OPTIONS.map(opt => (
                    <button
                        key={opt.value}
                        onClick={() => { onChange(opt.value); setIsOpen(false); }}
                        className="w-full text-left px-3 py-2 text-[12px] text-gray-300 hover:bg-white/5 hover:text-white flex items-center justify-between group transition-colors"
                    >
                        <span className="flex items-center gap-2">
                            {opt.icon}
                            {opt.label}
                        </span>
                        {value === opt.value && <Check size={14} className="text-neon-blue" />}
                    </button>
                ))}
            </div>
        </div>
    );

    return (
        <div className="relative" ref={containerRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className={`flex items-center gap-2 bg-gray-900 border ${isOpen ? 'border-neon-blue ring-1 ring-neon-blue/50' : 'border-gray-700'} text-white text-sm rounded-lg pl-3 pr-2 py-2 hover:border-gray-500 transition-all outline-none min-w-[160px] justify-between h-[38px] group`}
            >
                <div className="flex items-center gap-2 truncate">
                    {currentOption.icon}
                    <span className="truncate max-w-[120px] text-[13px]">{currentOption.label}</span>
                </div>
                <ArrowUpDown size={14} className={`text-gray-500 transition-colors ${isOpen ? 'text-neon-blue' : ''}`} />
            </button>
            {isOpen && createPortal(dropdownContent, document.body)}
        </div>
    );
};


export const BookingsListView: React.FC = () => {
    const { bookings, bookingFilter, setView, selectBooking, setBookingFilter, goBack } = useStore();
    const [searchTerm, setSearchTerm] = useState('');
    const [eventMonth, setEventMonth] = useState<string | null>(null);
    const [eventTypeFilter, setEventTypeFilter] = useState<string | null>(null);
    const [dateSortOrder, setDateSortOrder] = useState<'received' | 'event_earliest' | 'event_latest'>('received');

    // Helper to get Current Month filter (Default)
    const getCurrentMonthFilter = (): DashboardFilter => {
        const now = new Date();
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);

        const formatDate = (d: Date) => {
            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        };

        return {
            type: 'between',
            startDate: formatDate(firstDay),
            endDate: formatDate(lastDay),
            label: 'This Month'
        };
    };

    

    const getDefaultDateFilter = (): DashboardFilter => {
        if (bookingFilter === 'all' || bookingFilter === 'declined') {
            return getCurrentMonthFilter();
        }
        if (bookingFilter === 'inquiries') {
            return { type: 'all', label: 'All Time' };
        }

        return { type: 'today', label: 'Today' };
    };

    const [dateFilter, setDateFilter] = useState<DashboardFilter>(getDefaultDateFilter());

    const isDateMatched = useCallback((targetDateStr: string | undefined): boolean => {
        if (!targetDateStr) return false;
        if (dateFilter.type === 'all') return true;

        const now = new Date();
        const todayStr = getLocalDateStr(now);
        // Normalize: convert full ISO timestamps to LOCAL date string (not UTC substring)
        let normalised: string;
        if (targetDateStr.includes('T') || targetDateStr.includes('Z') || (targetDateStr.length > 10 && targetDateStr.includes(':'))) {
            const d = new Date(targetDateStr);
            normalised = isNaN(d.getTime()) ? targetDateStr.substring(0, 10) : getLocalDateStr(d);
        } else {
            normalised = targetDateStr.length > 10 ? targetDateStr.substring(0, 10) : targetDateStr;
        }

        switch (dateFilter.type) {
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
                return normalised === dateFilter.startDate;
            case 'between': {
                if (!dateFilter.startDate || !dateFilter.endDate) return true;
                return normalised >= (dateFilter.startDate ?? '') && normalised <= (dateFilter.endDate ?? '');
            }
            case 'next_days': {
                if (!dateFilter.days) return true;
                const future = new Date(now);
                future.setDate(future.getDate() + dateFilter.days);
                const futureStr = getLocalDateStr(future);
                return normalised >= todayStr && normalised <= futureStr;
            }
            case 'last_days': {
                if (!dateFilter.days) return true;
                const past = new Date(now);
                past.setDate(past.getDate() - dateFilter.days);
                const pastStr = getLocalDateStr(past);
                return normalised <= todayStr && normalised >= pastStr;
            }
            default: return true;
        }
    }, [dateFilter]);

    // Reset period when switching tabs: 'This Month' for all/declined tabs, 'All Time' for inquiries, 'Today' for others
    useEffect(() => {
        if (bookingFilter === 'all' || bookingFilter === 'declined') {
            setDateFilter(getCurrentMonthFilter());
        } else if (bookingFilter === 'inquiries') {
            setDateFilter({ type: 'all', label: 'All Time' });
        } else {
            setDateFilter({ type: 'today', label: 'Today' });
        }
    }, [bookingFilter]);

    // Filter Logic
    const filteredBookings = useMemo(() => {
        // Exclude historical bookings (cancelled logic handled separately so they don't affect analytics)
        let result = bookings.filter(b => !b.isHistorical);

        // Apply Status/Logic Filter
        if (bookingFilter === 'inquiries') {
            result = result.filter(b => b.status === 'inquiry' || b.status === 'proposal sent');

        } else if (bookingFilter === 'booked') {
            result = result.filter(b => b.status === 'confirmed');
        } else if (bookingFilter === 'declined') {
            result = result.filter(b => b.status === 'declined');
        } else if (bookingFilter === 'payments') {
            result = result.filter(b => calculateFinancials(b).effectivePayments > 0);
        } else if (bookingFilter === 'pipeline') {
            result = result.filter(b => {
                const fin = calculateFinancials(b);
                return b.status === 'confirmed' && fin.remaining > 0;
            });
        } else if (bookingFilter !== 'all') {
            result = result.filter(b => b.status !== 'cancelled');
        }

        // Apply Date Filter
        if (dateFilter.type !== 'all') {
            result = result.filter(b => {
                if (bookingFilter === 'payments') {
                    if (b.transactions && b.transactions.length > 0) {
                        const hasMatchingTx = b.transactions.some(tx => (tx.type === 'payment' || tx.type === 'refund') && isDateMatched(tx.date));
                        if (hasMatchingTx) return true;
                    }
                    return !!b.paymentDate && isDateMatched(b.paymentDate);
                }

                let targetDateStr: string | undefined = b.date;

                if (bookingFilter === 'inquiries' || bookingFilter === 'all') {
                    targetDateStr = b.inquiryReceivedDate || b.createdAt || b.date;
                } else if (bookingFilter === 'declined') {
                    targetDateStr = b.declinedDate;
                } else if (bookingFilter === 'booked') {
                    targetDateStr = b.confirmedDate;
                }

                return isDateMatched(targetDateStr);
            });
        }

        // Apply Event Month Filter
        if (eventMonth) {
            result = result.filter(b => {
                const monthYear = getMonthYearFromDateStr(b.date);
                return monthYear === eventMonth;
            });
        }

        // Apply Event Type Filter
        if (eventTypeFilter) {
            result = result.filter(b => {
                const normalized = getNormalizedEventType(b);
                return normalized === eventTypeFilter;
            });
        }

        // Apply Search
        if (searchTerm) {
            const lower = searchTerm.toLowerCase();
            result = result.filter(b =>
                b.customer.name.toLowerCase().includes(lower) ||
                b.customer.email.toLowerCase().includes(lower) ||
                b.id.toLowerCase().includes(lower) ||
                (b.companyName && b.companyName.toLowerCase().includes(lower)) ||
                (b.celebrantName && b.celebrantName.toLowerCase().includes(lower))
            );
        }

        // Sort Logic
        return result.slice().sort((a, b) => {
            if (dateSortOrder === 'event_earliest') {
                return new Date(a.date).getTime() - new Date(b.date).getTime();
            }
            if (dateSortOrder === 'event_latest') {
                return new Date(b.date).getTime() - new Date(a.date).getTime();
            }
            // Default: received date, newest received on top (earliest received at bottom)
            if (bookingFilter === 'all' || bookingFilter === 'inquiries') {
                return getReceivedTimestampMs(b) - getReceivedTimestampMs(a);
            }
            if (bookingFilter === 'declined') {
                const dateA = a.declinedDate || a.date;
                const dateB = b.declinedDate || b.date;
                return new Date(dateB).getTime() - new Date(dateA).getTime();
            }
            return new Date(b.date).getTime() - new Date(a.date).getTime();
        });
    }, [bookings, bookingFilter, searchTerm, dateFilter, eventMonth, eventTypeFilter, dateSortOrder]);

    // Analytics Logic
    const analytics = useMemo(() => {
        // Exclude cancelled bookings from ANY analytics calculation!
        const currentViewBookings = filteredBookings.filter(b => b.status !== 'cancelled');
        const viewTotal = currentViewBookings.length;

        // For conversion rate, we want to look at all bookings that match the DATE and SEARCH filters,
        // but ignore the STATUS tab (bookingFilter), because the conversion rate is about
        // confirmed vs total inquiries for that specific period/search.
        const conversionRelevantBookings = bookings.filter(b => {
            // 0. Exclude Cancelled and historical bookings from conversion rate
            if (b.status === 'cancelled' || b.isHistorical) return false;

            // 1. Apply Search (identical to main filter)
            if (searchTerm) {
                const lower = searchTerm.toLowerCase();
                const matchesSearch =
                    b.customer.name.toLowerCase().includes(lower) ||
                    b.customer.email.toLowerCase().includes(lower) ||
                    b.id.toLowerCase().includes(lower) ||
                    (b.companyName && b.companyName.toLowerCase().includes(lower)) ||
                    (b.celebrantName && b.celebrantName.toLowerCase().includes(lower));
                if (!matchesSearch) return false;
            }

            // 2. Apply Date Filter (identical to main filter)
            if (dateFilter.type !== 'all') {
                if (bookingFilter === 'payments') {
                    const hasPaymentTxs = b.transactions && b.transactions.some(tx => tx.type === 'payment' || tx.type === 'refund');
                    if (hasPaymentTxs) {
                        const hasMatchingTx = b.transactions?.some(tx => (tx.type === 'payment' || tx.type === 'refund') && isDateMatched(tx.date));
                        if (!hasMatchingTx) return false;
                    } else if (!b.paymentDate || !isDateMatched(b.paymentDate)) {
                        return false;
                    }
                } else {
                    let targetDateStr: string | undefined = b.date;

                    // Use the same date field logic as the main list
                    if (bookingFilter === 'inquiries' || bookingFilter === 'all') {
                        targetDateStr = b.inquiryReceivedDate || b.createdAt || b.date;
                    } else if (bookingFilter === 'declined') {
                        targetDateStr = b.declinedDate;
                    } else if (bookingFilter === 'booked') {
                        targetDateStr = b.confirmedDate;
                    }

                    if (!isDateMatched(targetDateStr)) return false;
                }
            }

            // 3. Apply Event Month Filter
            if (eventMonth) {
                const monthYear = getMonthYearFromDateStr(b.date);
                if (monthYear !== eventMonth) return false;
            }

            return true;
        });

        const dateTotal = conversionRelevantBookings.length;
        const dateConfirmed = conversionRelevantBookings.filter(b => b.status === 'confirmed').length;
        const dateDeclined = conversionRelevantBookings.filter(b => b.status === 'declined').length;
        const datePending = conversionRelevantBookings.filter(b => b.status === 'inquiry' || b.status === 'proposal sent').length;

        const conversionRate = dateTotal > 0
            ? Math.round((dateConfirmed / dateTotal) * 100)
            : 0;
        const declinedPercent = dateTotal > 0 ? Math.round((dateDeclined / dateTotal) * 100) : 0;
        const pendingPercent = dateTotal > 0 ? Math.round((datePending / dateTotal) * 100) : 0;

        const birthdayBookings = conversionRelevantBookings.filter(b => isBirthdayEvent(b));
        const birthdayTotal = birthdayBookings.length;
        const birthdayConfirmed = birthdayBookings.filter(b => b.status === 'confirmed').length;
        const birthdayConversionRate = birthdayTotal > 0 ? Math.round((birthdayConfirmed / birthdayTotal) * 100) : 0;

        const corporateBookings = conversionRelevantBookings.filter(b => isCorporateEvent(b) || isSchoolEvent(b));
        const corporateTotal = corporateBookings.length;
        const corporateConfirmed = corporateBookings.filter(b => b.status === 'confirmed').length;
        const corporateConversionRate = corporateTotal > 0 ? Math.round((corporateConfirmed / corporateTotal) * 100) : 0;

        let currentValue = 0;
        if (bookingFilter === 'payments') {
            currentValue = currentViewBookings.reduce((sum, b) => {
                let txTotal = 0;
                if (b.transactions && b.transactions.length > 0) {
                    b.transactions.forEach(tx => {
                        if ((tx.type === 'payment' || tx.type === 'refund') && isDateMatched(tx.date)) {
                            if (tx.type === 'payment') txTotal += (Number(tx.amount) || 0);
                            if (tx.type === 'refund') txTotal -= (Number(tx.amount) || 0);
                        }
                    });
                } else {
                    if (b.paymentDate && isDateMatched(b.paymentDate)) {
                        txTotal = b.deposit || 0;
                    }
                }
                return sum + txTotal;
            }, 0);
        } else if (bookingFilter === 'pipeline') {
            currentValue = currentViewBookings.reduce((sum, b) => sum + calculateFinancials(b).remaining, 0);
        } else {
            currentValue = currentViewBookings.reduce((sum, b) => sum + calculateFinancials(b).adjustedTotal, 0);
        }

        const revenueByType: Record<string, number> = {};
        const revenueByMonth: Record<string, number> = {};
        const eventTypeCount: Record<string, number> = {};
        currentViewBookings.forEach(b => {
            const fin = calculateFinancials(b);
            let val = 0;
            if (bookingFilter === 'payments') {
                let txTotal = 0;
                const hasPaymentTxs = b.transactions && b.transactions.some(tx => tx.type === 'payment' || tx.type === 'refund');
                if (hasPaymentTxs) {
                    b.transactions?.forEach(tx => {
                        if ((tx.type === 'payment' || tx.type === 'refund') && isDateMatched(tx.date)) {
                            if (tx.type === 'payment') txTotal += (Number(tx.amount) || 0);
                            if (tx.type === 'refund') txTotal -= (Number(tx.amount) || 0);
                        }
                    });
                } else {
                    if (b.paymentDate && isDateMatched(b.paymentDate)) {
                        txTotal = b.deposit || 0;
                    }
                }
                val = txTotal;
            } else if (bookingFilter === 'pipeline') {
                val = fin.remaining;
            } else {
                val = fin.adjustedTotal;
            }
            const normType = getNormalizedEventType(b);
            revenueByType[normType] = (revenueByType[normType] || 0) + val;
            eventTypeCount[normType] = (eventTypeCount[normType] || 0) + 1;

            if (b.date) {
                const monthYear = getMonthYearFromDateStr(b.date);
                if (monthYear) {
                    revenueByMonth[monthYear] = (revenueByMonth[monthYear] || 0) + val;
                }
            }
        });

        const validSources: string[] = ['Walk-in', 'Instagram', 'Facebook', 'Website Form', 'Email', 'Phone', 'WhatsApp', 'Google Search', 'Friends / Word of Mouth', 'Outbound Reach'];
        const sourceStats: Record<string, number> = {};
        currentViewBookings.forEach(b => {
            if (validSources.includes(b.source)) {
                sourceStats[b.source] = (sourceStats[b.source] || 0) + 1;
            }
        });

        const reasonsDistribution: Record<string, number> = {};
        if (bookingFilter === 'declined') {
            currentViewBookings.forEach(b => {
                const rawReason = b.declineReason || 'Unknown';
                // Normalize casing so e.g. "No response" and "No Response" are consolidated
                const reason = rawReason.trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
                reasonsDistribution[reason] = (reasonsDistribution[reason] || 0) + 1;
            });
        }

        const leadOpsStatuses = currentViewBookings.map(b => getLeadOpsStatus(b));
        const slaOverdueCount = leadOpsStatuses.filter(status => status.slaState === 'overdue').length;
        const followUpDueCount = leadOpsStatuses.filter(status => status.needsFollowUp).length;
        const safeFailureCount = leadOpsStatuses.filter(status => status.hasSafeFailure).length;

        return {
            conversionRate,
            birthdayConversionRate,
            corporateConversionRate,
            birthdayTotal,
            corporateTotal,
            currentValue,
            viewTotal,
            revenueByType,
            revenueByMonth,
            eventTypeCount,
            sourceStats,
            reasonsDistribution,
            currentCount: viewTotal,
            bookedCount: dateConfirmed,
            declinedCount: dateDeclined,
            declinedPercent,
            pendingCount: datePending,
            pendingPercent,
            dateTotal,
            slaOverdueCount,
            followUpDueCount,
            safeFailureCount
        };
    }, [bookings, filteredBookings, bookingFilter, searchTerm, dateFilter, eventMonth]);

    // Helper for rendering distribution cards
    const renderDistributionCard = (
        title: string,
        Icon: LucideIcon,
        data: Record<string, number>,
        iconColorClass: string,
        barColor: string,
        isCurrency: boolean = false,
        totalValue: number
    ) => {
        const sortedKeys = Object.keys(data).sort((a, b) => data[b] - data[a]);
        const displayData = data;

        return (
            <div className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-gray-800 bg-neon-card/90 p-4 shadow-xl backdrop-blur-sm sm:p-6">
                <DottedGlowBackground glowColor={barColor} gap={10} radius={1.6} />
                <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                    <Icon size={80} className={iconColorClass} />
                </div>

                <div className="relative z-10">
                    <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-4 flex items-center gap-2">
                        <Icon size={14} className={iconColorClass.split(' ')[0]} /> {title}
                    </p>

                    <div className="space-y-3">
                        {sortedKeys.map(key => {
                            const val = displayData[key];
                            const percentage = totalValue > 0 ? (val / totalValue) * 100 : 0;
                            return (
                                <div key={key}>
                                    <div className="flex justify-between text-xs mb-1">
                                        <span className="text-gray-300">{key}</span>
                                        <span className="text-white font-bold font-mono">
                                            {isCurrency ? `AED ${val.toLocaleString()}` : val}{!isCurrency && totalValue > 0 ? <span className="text-white font-bold ml-1">({Math.round(percentage)}%)</span> : null}
                                        </span>
                                    </div>
                                    <div className="w-full h-1 bg-gray-800 rounded-full overflow-hidden">
                                        <ProgressBar percentage={percentage} color={barColor} />
                                    </div>
                                </div>
                            );
                        })}
                        {sortedKeys.length === 0 && <p className="text-gray-600 text-xs italic">No data available</p>}
                        {sortedKeys.length > 0 && (
                            <div className="mt-4 pt-3 border-t border-gray-800 flex justify-between items-center text-sm">
                                <span className="text-gray-400 font-bold uppercase tracking-wider">Total</span>
                                <span className="text-white font-bold font-display">
                                    {isCurrency ? `AED ${totalValue.toLocaleString()}` : totalValue}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    const renderLeadMetricCard = (title: string, value: number, Icon: LucideIcon, colorClass: string, glowColor: string, subtext: string) => (
        <div className="relative overflow-hidden rounded-xl border border-gray-800 bg-neon-card/90 p-4 shadow-xl backdrop-blur-sm sm:p-6">
            <DottedGlowBackground glowColor={glowColor} gap={10} radius={1.6} />
            <div className="absolute right-0 top-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <Icon size={80} className={colorClass} />
            </div>
            <div className="relative z-10">
                <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-2">
                    <Icon size={14} className={colorClass} /> {title}
                </p>
                <h3 className="text-4xl font-display font-bold text-white">{value}</h3>
                <p className="text-xs text-gray-500 mt-2 font-medium">{subtext}</p>
            </div>
        </div>
    );

    const getFilterTitle = () => {
        switch (bookingFilter) {

            case 'inquiries': return 'Pending Inquiries';
            case 'booked': return 'Confirmed Bookings';
            case 'declined': return 'Declined';
            case 'payments': return 'Payments Received';
            case 'pipeline': return 'Pending Payments (Pipeline)';
            case 'all': return 'All Records';
            default: return 'Bookings';
        }
    };



    const gridColsClass = useMemo(() => {
        if (bookingFilter === 'all') return 'grid-cols-1 md:grid-cols-2';
        if (['booked', 'declined', 'payments', 'pipeline'].includes(bookingFilter)) return 'grid-cols-1 md:grid-cols-3';
        return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4';
    }, [bookingFilter]);

    const displayBookings = useMemo(() => {
        if (bookingFilter !== 'payments') return filteredBookings;
        
        const expanded: Booking[] = [];
        
        filteredBookings.forEach(b => {
            if (b.transactions && b.transactions.length > 0) {
                const paymentTxs = b.transactions.filter(tx => (tx.type === 'payment' || tx.type === 'refund') && isDateMatched(tx.date));
                
                if (paymentTxs.length > 0) {
                    paymentTxs.forEach((tx, idx) => {
                        expanded.push({
                            ...b,
                            transactions: [tx],
                            paymentDate: tx.date
                        });
                    });
                    return;
                }
            }
            
            if (b.paymentDate && isDateMatched(b.paymentDate)) {
                expanded.push(b);
            }
        });
        
        return expanded.sort((a, b) => {
            const dateA = (a.transactions && a.transactions.length > 0) ? a.transactions[0].date : (a.paymentDate || a.date);
            const dateB = (b.transactions && b.transactions.length > 0) ? b.transactions[0].date : (b.paymentDate || b.date);
            return new Date(dateB).getTime() - new Date(dateA).getTime();
        });
    }, [filteredBookings, bookingFilter, isDateMatched]);

    return (
        <div className="min-h-screen bg-neon-dark">
            <WavyBackground
                className="mx-auto w-full max-w-7xl space-y-4 px-3 py-4 animate-in fade-in duration-300 sm:px-4 md:space-y-6 md:p-6"
                containerClassName="min-h-screen pb-4 justify-start pt-4 sm:pt-8 md:pt-20"
                backgroundFill="#0a0a12"
            >
                <div className="mb-4 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
                        <button
                            onClick={() => setView('dashboard')}
                            className="min-h-11 min-w-11 shrink-0 rounded-full p-2 text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
                            title="Back to dashboard"
                            aria-label="Back to dashboard"
                        >
                            <ArrowLeft size={24} />
                        </button>
                        <div className="min-w-0">
                            <h1 className="break-words text-2xl font-display font-bold leading-tight text-white sm:text-3xl">{getFilterTitle()}</h1>
                            <p className="text-gray-400 text-sm">Manage and track your events</p>
                        </div>
                    </div>

                    <button
                        onClick={() => setView('dashboard')}
                        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-gray-700 bg-gray-800/80 px-4 py-2 text-white shadow-lg backdrop-blur-sm transition-colors hover:bg-gray-700 sm:w-auto"
                    >
                        <Home size={18} className="text-neon-blue transition-colors" />
                        <span className="font-medium text-sm">Home</span>
                    </button>
                </div>

                <div className={`grid ${gridColsClass} gap-4 animate-in slide-in-from-top-4 fade-in duration-500`}>
                    {bookingFilter === 'all' && (
                        <div className="bg-neon-card/90 border border-gray-800 p-6 rounded-xl relative overflow-hidden group backdrop-blur-sm shadow-xl">
                            <DottedGlowBackground glowColor="#4ade80" gap={10} radius={1.6} />
                            <div className="absolute right-0 top-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                                <PieChart size={80} className="text-green-400" />
                            </div>
                            <div className="relative z-10">
                                <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-2">
                                    <Activity size={14} className="text-green-400" /> Conversion Rate
                                </p>
                                <div className="flex items-end gap-3">
                                    <h3 className="text-4xl font-display font-bold text-white">
                                        {analytics.conversionRate}%
                                    </h3>
                                    <p className="text-xs text-gray-500 mb-1.5 font-medium">of {analytics.dateTotal} total</p>
                                </div>
                                <div className="w-full h-1.5 bg-gray-800 rounded-full mt-4 overflow-hidden">
                                    <ProgressBar percentage={analytics.conversionRate} className="bg-gradient-to-r from-green-400 to-green-600" />
                                </div>
                                {/* Event status breakdown */}
                                <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-gray-800">
                                    <div className="flex flex-col items-center">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <CheckCircle size={14} className="text-green-400" />
                                            <span className="text-[11.5px] text-white uppercase font-bold tracking-wider">Booked</span>
                                        </div>
                                        <span className="text-[23px] font-display font-bold text-green-400">{analytics.bookedCount}</span>
                                        <span className="text-[11.5px] text-white font-bold">{analytics.conversionRate}%</span>
                                    </div>
                                    <div className="flex flex-col items-center border-x border-gray-800">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <XCircle size={14} className="text-red-400" />
                                            <span className="text-[11.5px] text-white uppercase font-bold tracking-wider">Declined</span>
                                        </div>
                                        <span className="text-[23px] font-display font-bold text-red-400">{analytics.declinedCount}</span>
                                        <span className="text-[11.5px] text-white font-bold">{analytics.declinedPercent}%</span>
                                    </div>
                                    <div className="flex flex-col items-center">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <Clock size={14} className="text-yellow-400" />
                                            <span className="text-[11.5px] text-white uppercase font-bold tracking-wider">Pending</span>
                                        </div>
                                        <span className="text-[23px] font-display font-bold text-yellow-400">{analytics.pendingCount}</span>
                                        <span className="text-[11.5px] text-white font-bold">{analytics.pendingPercent}%</span>
                                    </div>
                                </div>

                                {/* Events by Event Type */}
                                <div className="mt-5 pt-4 border-t border-gray-800">
                                    <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-4 flex items-center gap-2">
                                        <Activity size={14} className="text-blue-400" /> Events by Event Type
                                    </p>
                                    <div className="space-y-3">
                                        {Object.keys(analytics.eventTypeCount).sort((a,b) => analytics.eventTypeCount[b] - analytics.eventTypeCount[a]).map(key => {
                                            const val = analytics.eventTypeCount[key];
                                            const percentage = analytics.currentCount > 0 ? (val / analytics.currentCount) * 100 : 0;
                                            return (
                                                <div key={key}>
                                                    <div className="flex justify-between text-xs mb-1">
                                                        <span className="text-gray-300">{key}</span>
                                                        <span className="text-white font-bold font-mono">
                                                            {val} <span className="text-white font-bold ml-1">({Math.round(percentage)}%)</span>
                                                        </span>
                                                    </div>
                                                    <div className="w-full h-1 bg-gray-800 rounded-full overflow-hidden">
                                                        <ProgressBar percentage={percentage} className="bg-blue-500" />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {Object.keys(analytics.eventTypeCount).length === 0 && <p className="text-gray-600 text-xs italic">No data available</p>}
                                    </div>
                                </div>

                                {/* Conversion by Event Type */}
                                <div className="mt-5 pt-4 border-t border-gray-800">
                                    <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-4 flex items-center gap-2">
                                        <Activity size={14} className="text-purple-400" /> Conversion By Event Type
                                    </p>
                                    <div className="space-y-3">
                                        <div>
                                            <div className="flex justify-between text-xs mb-1">
                                                <span className="text-gray-300">Birthday</span>
                                                <span className="text-white font-bold font-mono">
                                                    {analytics.birthdayConversionRate}% <span className="text-gray-500 font-normal ml-1">({analytics.birthdayTotal} total)</span>
                                                </span>
                                            </div>
                                            <div className="w-full h-1 bg-gray-800 rounded-full overflow-hidden">
                                                <ProgressBar percentage={analytics.birthdayConversionRate} className="bg-purple-500" />
                                            </div>
                                        </div>
                                        <div>
                                            <div className="flex justify-between text-xs mb-1">
                                                <span className="text-gray-300">Corporate</span>
                                                <span className="text-white font-bold font-mono">
                                                    {analytics.corporateConversionRate}% <span className="text-gray-500 font-normal ml-1">({analytics.corporateTotal} total)</span>
                                                </span>
                                            </div>
                                            <div className="w-full h-1 bg-gray-800 rounded-full overflow-hidden">
                                                <ProgressBar percentage={analytics.corporateConversionRate} className="bg-blue-500" />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {['booked', 'payments', 'pipeline'].includes(bookingFilter) && (
                        <div className="bg-neon-card/90 border border-gray-800 p-6 rounded-xl relative overflow-hidden group backdrop-blur-sm shadow-xl">
                            <DottedGlowBackground glowColor={bookingFilter === 'pipeline' ? "#ec4899" : "#00f3ff"} gap={10} radius={1.6} />
                            <div className="absolute right-0 top-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                                <DollarSign size={80} className={bookingFilter === 'pipeline' ? "text-neon-pink" : "text-neon-blue"} />
                            </div>
                            <div className="relative z-10">
                                <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-2">
                                    <TrendingUp size={14} className={bookingFilter === 'pipeline' ? "text-neon-pink" : "text-neon-blue"} />
                                    {bookingFilter === 'payments' ? 'Total Received' : bookingFilter === 'pipeline' ? 'Total Outstanding' : 'Revenue Generated'}
                                </p>
                                <h3 className="text-3xl font-display font-bold text-white truncate">
                                    AED {analytics.currentValue.toLocaleString()}
                                </h3>
                            </div>
                        </div>
                    )}

                    {bookingFilter === 'declined' && renderDistributionCard('Lost Revenue by Event Type', TrendingUp, analytics.revenueByType, 'text-red-400', '#f87171', true, analytics.currentValue)}

                    {bookingFilter === 'declined' && renderDistributionCard(
                        'Decline Reasons',
                        AlertTriangle,
                        analytics.reasonsDistribution,
                        'text-neon-pink',
                        '#ff00ff',
                        false,
                        analytics.currentCount
                    )}



                    {['booked', 'payments', 'pipeline'].includes(bookingFilter) &&
                        renderDistributionCard(
                            'Revenue by Event Type',
                            DollarSign,
                            analytics.revenueByType,
                            'text-yellow-400',
                            '#facc15',
                            true,
                            analytics.currentValue
                        )
                    }

                    {bookingFilter === 'pipeline' &&
                        renderDistributionCard(
                            'Earnings by Month',
                            Calendar,
                            analytics.revenueByMonth,
                            'text-indigo-400',
                            '#818cf8',
                            true,
                            analytics.currentValue
                        )
                    }

                    {bookingFilter === 'inquiries' && renderDistributionCard(
                        'Potential Earnings by Event Type',
                        DollarSign,
                        analytics.revenueByType,
                        'text-green-400',
                        '#4ade80',
                        true,
                        analytics.currentValue
                    )}

                    {bookingFilter === 'inquiries' && renderDistributionCard(
                        'Potential Earnings by Month',
                        Calendar,
                        analytics.revenueByMonth,
                        'text-indigo-400',
                        '#818cf8',
                        true,
                        analytics.currentValue
                    )}

                    {bookingFilter === 'inquiries' && renderDistributionCard(
                        'Events by Event Type',
                        Activity,
                        analytics.eventTypeCount,
                        'text-blue-400',
                        '#3b82f6',
                        false,
                        analytics.currentCount
                    )}

                    {bookingFilter === 'inquiries' && analytics.safeFailureCount > 0 && renderLeadMetricCard(
                        'Failure Queue',
                        analytics.safeFailureCount,
                        AlertTriangle,
                        'text-red-400',
                        '#f87171',
                        'Webhook or import failures that need review'
                    )}

                    {renderDistributionCard('Acquisition Source', Globe, analytics.sourceStats, 'text-purple-400', '#a855f7', false, analytics.currentCount)}
                </div>

                <div className="relative z-10 flex flex-col gap-4 rounded-xl border border-gray-800 bg-gray-900 p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="relative w-full lg:max-w-[192px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                        <input
                            type="text"
                            placeholder="Search by name, email, or ID..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="min-h-11 w-full rounded-lg border border-gray-700 bg-gray-800 py-2 pl-10 pr-4 text-white outline-none transition-colors focus:border-neon-blue"
                        />
                    </div>

                    <div className="flex w-full min-w-0 flex-col gap-3 lg:w-auto lg:flex-row lg:items-center">
                        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:w-auto">
                            <DashboardDateFilter filter={dateFilter} onChange={setDateFilter} />
                            <EventMonthFilter value={eventMonth} onChange={setEventMonth} />
                        </div>

                        <div className="-mx-1 -my-2 flex w-full gap-2 overflow-x-auto px-1 py-2 sm:gap-3 lg:w-auto">
                            {(['all', 'inquiries', 'booked', 'declined', 'payments', 'pipeline'] as const).map(f => {
                                const isActive = bookingFilter === f;
                                const bgClass = FILTER_BG_CLASSES[f] || 'bg-gray-800';

                                return (
                                    <button
                                        key={f}
                                        onClick={() => setBookingFilter(f)}
                                        className={`min-h-11 flex-shrink-0 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-bold text-white whitespace-nowrap transition-all sm:px-5 ${
                                            isActive
                                            ? 'ring-2 ring-neon-blue shadow-[0_0_15px_rgba(0,243,255,0.4)] scale-105 z-10 opacity-100'
                                            : 'opacity-70 hover:opacity-100 hover:scale-105'
                                        } ${bgClass}`}
                                    >
                                        <span className="drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)] tracking-wide">
                                            {f.charAt(0).toUpperCase() + f.slice(1)}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="relative z-10 overflow-hidden rounded-xl border border-gray-800 bg-neon-card shadow-xl">
                    <div className="relative z-20 space-y-3 p-3 sm:p-4 lg:hidden">
                        {displayBookings.length === 0 ? (
                            <div className="rounded-xl border border-gray-800 bg-gray-900/60 px-4 py-10 text-center text-sm text-gray-500">
                                'No bookings found matching your criteria.'
                            </div>
                        ) : (
                            displayBookings.map((booking, index) => (
                                <BookingMobileCard
                                    key={`${booking.id}-${index}`}
                                    booking={booking}
                                    bookingFilter={bookingFilter}
                                    isDateMatched={isDateMatched}
                                    onSelect={selectBooking}
                                />
                            ))
                        )}
                    </div>

                    <div className="relative z-20 hidden overflow-x-auto lg:block">
                        <table className="w-full min-w-[800px] text-left">
                            <thead className="bg-gray-900/80 border-b border-gray-800 text-xs uppercase text-gray-500 font-medium">
                                <tr>
                                    <th className="px-6 py-4">ID</th>
                                    <th className="px-6 py-4">Customer</th>
                                    <th className="px-6 py-4">
                                        <DateSortDropdown value={dateSortOrder} onChange={setDateSortOrder} />
                                    </th>
                                    <th className="px-6 py-4">
                                        <EventTypeFilter value={eventTypeFilter} onChange={setEventTypeFilter} />
                                    </th>
                                    <th className="px-6 py-4">
                                        {bookingFilter === 'declined' ? 'Reason' : 'Status'}
                                    </th>
                                    {bookingFilter === 'pipeline' && (
                                        <>
                                            <th className="px-6 py-4 text-right">Deposit</th>
                                            <th className="px-6 py-4 text-right">Pending</th>
                                        </>
                                    )}
                                    <th className="px-6 py-4 text-right">
                                        {bookingFilter === 'pipeline' ? 'Total' : 'Amount'}
                                    </th>
                                    <th className="px-6 py-4"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800 bg-gray-900/40">
                                {displayBookings.length === 0 ? (
                                    <tr>
                                        <td colSpan={bookingFilter === 'pipeline' ? 9 : 7} className="px-6 py-12 text-center text-gray-500">
                                            'No bookings found matching your criteria.'
                                        </td>
                                    </tr>
                                ) : (
                                    displayBookings.map((booking, index) => (
                                        <BookingTableRow
                                            key={`${booking.id}-${index}`}
                                            booking={booking}
                                            bookingFilter={bookingFilter}
                                            isDateMatched={isDateMatched}
                                            onSelect={selectBooking}
                                        />
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                    <Meteors number={20} />
                </div>
            </WavyBackground>
        </div>
    );
};
