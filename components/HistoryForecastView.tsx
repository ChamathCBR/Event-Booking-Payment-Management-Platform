
import React, { useMemo, useState } from 'react';
import { useStore } from '../store';
import { ArrowLeft, TrendingUp, ArrowLeftRight, ChevronDown, Users, DollarSign, Cake, Banknote, Briefcase, Gamepad2, Calendar, FileSpreadsheet, Coins, X } from 'lucide-react';
import { ExperienceType } from '../types';
import { WavyBackground } from './ui/wavy-background';
import { DottedGlowBackground } from './ui/dotted-glow-background';
import { getBookingEffectiveRevenue, isBirthdayEvent, isCorporateEvent, isSchoolEvent, getNormalizedEventType, calculateAddonsPrice } from '../store/shared';

export const HistoryForecastView: React.FC = () => {
    const { bookings, setView, goBack } = useStore();

    // View Date State - Default to current month
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), 1);
    });

    // View Mode State: 'monthly' or 'yearly'
    const [viewMode, setViewMode] = useState<'monthly' | 'yearly'>('monthly');

    // Table period filter
    type TablePeriod = 'selected_period' | 'between';
    const [tablePeriod, setTablePeriod] = useState<TablePeriod>('selected_period');
    const [betweenStart, setBetweenStart] = useState(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    });
    const [betweenEnd, setBetweenEnd] = useState(() => {
        const now = new Date();
        const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        return `${lastDay.getFullYear()}-${String(lastDay.getMonth() + 1).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;
    });

    // Today's date string for history/forecast split (always today)
    const todayStr = useMemo(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }, []);

    // Force current month on mount to ensure it always opens correctly
    React.useEffect(() => {
        const now = new Date();
        setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
        setViewMode('monthly');
    }, []);



    const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];

    // Generate years from 2024 to Current Year + 2
    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: (currentYear + 2) - 2024 + 1 }, (_, i) => 2024 + i);

    const handleMonthChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const value = e.target.value;
        if (value === 'total') {
            setViewMode('yearly');
        } else {
            setViewMode('monthly');
            const newDate = new Date(viewDate);
            newDate.setMonth(parseInt(value, 10));
            setViewDate(newDate);
        }
    };

    const handleYearChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newDate = new Date(viewDate);
        newDate.setFullYear(parseInt(e.target.value, 10));
        setViewDate(newDate);
    };

    // Compute the date range for the selected table period
    const tableRange = useMemo(() => {
        const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        switch (tablePeriod) {
            case 'selected_period': {
                if (viewMode === 'yearly') {
                    const first = new Date(viewDate.getFullYear(), 0, 1);
                    const last = new Date(viewDate.getFullYear(), 11, 31);
                    return { start: fmt(first), end: fmt(last) };
                } else {
                    const first = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
                    const last = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0);
                    return { start: fmt(first), end: fmt(last) };
                }
            }
            case 'between':
                return { start: betweenStart, end: betweenEnd };
        }
    }, [tablePeriod, betweenStart, betweenEnd, viewDate, viewMode]);

    const filteredBookingsForTable = useMemo(() => {
        const matched = bookings.filter(b => {
            if (b.status !== 'confirmed') return false;
            return b.date >= tableRange.start && b.date <= tableRange.end;
        });
        // Deduplicate: when two records share the same date+customer+eventType+groupSize,
        // keep only the "real" one (prefer non-historical, then the one with more data).
        const seen = new Map<string, typeof matched[0]>();
        for (const b of matched) {
            const key = `${b.date}|${(b.customer?.name || '').toLowerCase().trim()}|${b.eventType}|${b.groupSize}`;
            const existing = seen.get(key);
            if (!existing) {
                seen.set(key, b);
            } else {
                // Keep the record that is NOT historical; if tied, keep the one with more transactions/activity
                const existingScore = (!existing.isHistorical ? 10 : 0) + (existing.transactions?.length || 0) + (existing.activityLog?.length || 0);
                const newScore = (!b.isHistorical ? 10 : 0) + (b.transactions?.length || 0) + (b.activityLog?.length || 0);
                if (newScore > existingScore) {
                    seen.set(key, b);
                }
            }
        }
        return Array.from(seen.values()).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }, [bookings, tableRange]);

    // Tips Modal State
    const [showTipsModal, setShowTipsModal] = useState(false);

    const tipsData = useMemo(() => {
        const tipsList: { bookingName: string; amount: number; date: string }[] = [];
        let totalTips = 0;

        filteredBookingsForTable.forEach(b => {
            const tipTransactions = (b.transactions || []).filter(t => t.type === 'tip');
            tipTransactions.forEach(tx => {
                const amount = Number(tx.amount) || 0;
                if (amount > 0) {
                    totalTips += amount;
                    const name = isBirthdayEvent(b)
                        ? (b.celebrantName || b.customer?.name || 'Unknown')
                        : (b.companyName || b.customer?.name || 'Unknown');
                    
                    tipsList.push({
                        bookingName: name,
                        amount: amount,
                        date: tx.date || b.date
                    });
                }
            });
        });

        tipsList.sort((a, b) => b.amount - a.amount);
        
        return { tipsList, totalTips };
    }, [filteredBookingsForTable]);


    const monthlyStats = useMemo(() => {
        let totalRevenue = 0;
        const revenueByType: Record<string, number> = {};

        filteredBookingsForTable.forEach(b => {
            // Calculate revenue from confirmed bookings only
            if (b.status === 'confirmed') {
                const effectiveRevenue = getBookingEffectiveRevenue(b);
                totalRevenue += effectiveRevenue;
                const normType = getNormalizedEventType(b);
                revenueByType[normType] = (revenueByType[normType] || 0) + effectiveRevenue;
            }
        });

        return { totalRevenue, revenueByType };
    }, [filteredBookingsForTable]);

    const birthdayStats = useMemo(() => {
        let totalRevenue = 0;
        let totalPax = 0;
        let totalAge = 0;
        let ageCount = 0;
        let bookingCount = 0;
        let maleCount = 0;
        let femaleCount = 0;
        let bothCount = 0;
        const experienceSplit: Record<ExperienceType, number> = { 'Chaos Karts': 0, 'Pac-Man Live': 0, 'Hyper Tag': 0, 'Both': 0, 'Venue Bookout': 0 };

        filteredBookingsForTable.forEach(b => {
            if (b.status === 'confirmed' && isBirthdayEvent(b)) {
                bookingCount++;
                totalRevenue += getBookingEffectiveRevenue(b);
                totalPax += (Number(b.groupSize) || 0);

                const parsedAge = Number(b.celebrantAge);
                if (parsedAge > 0) {
                    totalAge += parsedAge;
                    ageCount++;
                }

                if (b.celebrantGender === 'Male') maleCount++;
                else if (b.celebrantGender === 'Female') femaleCount++;
                else if (b.celebrantGender === 'Both') bothCount++;

                if (b.experience) {
                    experienceSplit[b.experience] = (experienceSplit[b.experience] || 0) + 1;
                }
            }
        });

        const avgTotalPerPerson = totalPax > 0 ? totalRevenue / totalPax : 0;
        const avgAge = ageCount > 0 ? totalAge / ageCount : 0;
        const avgPax = bookingCount > 0 ? totalPax / bookingCount : 0;

        return { avgTotalPerPerson, avgAge, avgPax, maleCount, femaleCount, bothCount, experienceSplit };
    }, [filteredBookingsForTable]);

    const corporateStats = useMemo(() => {
        let totalRevenue = 0;
        let totalPax = 0;
        let bookingCount = 0;
        const experienceSplit: Record<ExperienceType, number> = { 'Chaos Karts': 0, 'Pac-Man Live': 0, 'Hyper Tag': 0, 'Both': 0, 'Venue Bookout': 0 };
        const companyStats: Record<string, { count: number; totalRevenue: number; totalPax: number }> = {};

        filteredBookingsForTable.forEach(b => {
            if (b.status === 'confirmed' && (isCorporateEvent(b) || isSchoolEvent(b))) {
                bookingCount++;
                totalRevenue += getBookingEffectiveRevenue(b);
                totalPax += (Number(b.groupSize) || 0);

                if (b.companyName) {
                    if (!companyStats[b.companyName]) {
                        companyStats[b.companyName] = { count: 0, totalRevenue: 0, totalPax: 0 };
                    }
                    companyStats[b.companyName].count += 1;
                    companyStats[b.companyName].totalRevenue += getBookingEffectiveRevenue(b);
                    companyStats[b.companyName].totalPax += (Number(b.groupSize) || 0);
                }

                if (b.experience) {
                    experienceSplit[b.experience] = (experienceSplit[b.experience] || 0) + 1;
                }
            }
        });

        // Get top 3 companies with multiple bookings
        const topCompanies = Object.entries(companyStats)
            .filter(([_, stats]) => stats.count > 1)
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 3)
            .map(([company, stats]) => ({
                company,
                count: stats.count,
                totalRevenue: stats.totalRevenue,
                avgPerPerson: stats.totalPax > 0 ? stats.totalRevenue / stats.totalPax : 0
            }));

        const avgTotalPerPerson = totalPax > 0 ? totalRevenue / totalPax : 0;
        const avgPax = bookingCount > 0 ? totalPax / bookingCount : 0;

        return { avgTotalPerPerson, avgPax, totalRevenue, experienceSplit, topCompanies };
    }, [filteredBookingsForTable]);



    const showExperienceSplit = useMemo(() => {
        const y = viewDate.getFullYear();
        if (viewMode === 'yearly') {
            return y >= 2025;
        }
        const m = viewDate.getMonth();
        // Show if date is April 2025 (Year 2025, Month 3) or later
        return y > 2025 || (y === 2025 && m >= 3);
    }, [viewDate, viewMode]);

    const formatCurrency = (val: number) => new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 }).format(val);

    // ── Spreadsheet Export ────────────────────────────────────────────────────
    const exportToCSV = () => {
        // Determine max number of payment transactions across all bookings
        let maxPayments = 0;
        filteredBookingsForTable.forEach(b => {
            const payments = (b.transactions || []).filter(t => t.type === 'payment');
            if (payments.length > maxPayments) maxPayments = payments.length;
        });
        // Always show at least 2 payment columns (Deposit + Final Payment)
        if (maxPayments < 2) maxPayments = 2;

        // Build header row
        const paymentHeaders: string[] = [];
        for (let i = 1; i <= maxPayments; i++) {
            const label = i === 1 ? 'Deposit' : i === 2 ? 'Final Payment' : `Payment ${i}`;
            paymentHeaders.push(
                `${label} Date`,
                `${label} Amount (AED)`,
                `${label} Method`,
                `${label} Note`
            );
        }

        const headers = [
            'Section',
            'Name',
            'Date',
            'Event Type',
            'Age',
            'Gender',
            'Pax',
            'Experience',
            ...paymentHeaders,
            'Total Discounts (AED)',
            'Event Total (AED)',
            'Total Paid (AED)',
            'Pending Amount (AED)',
        ];

        const escapeCSV = (value: string | number | null | undefined): string => {
            const str = String(value ?? '');
            if (str.includes(',') || str.includes('"') || str.includes('\n')) {
                return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
        };

        const historyBookings = filteredBookingsForTable.filter(b => b.date < todayStr);
        const forecastBookings = filteredBookingsForTable.filter(b => b.date >= todayStr);

        const buildRow = (b: typeof filteredBookingsForTable[0], section: string): string => {
            const name = isBirthdayEvent(b)
                ? (b.celebrantName || b.customer.name)
                : (b.companyName || b.customer.name);

            const activeAddons = b.proposalData?.addons || b.addons;
            const addonsPrice = activeAddons ? calculateAddonsPrice(b, activeAddons) : 0;
            const basePrice = (Number(b.totalPrice) || 0) + addonsPrice;

            let totalDiscounts = 0;
            let totalPaid = 0;
            const paymentTransactions = (b.transactions || []).filter(t => t.type === 'payment');
            const legacyDeposit = b.deposit || 0;

            if (b.transactions && b.transactions.length > 0) {
                b.transactions.forEach(tx => {
                    if (tx.type === 'discount') totalDiscounts += (Number(tx.amount) || 0);
                    if (tx.type === 'payment') totalPaid += (Number(tx.amount) || 0);
                    if (tx.type === 'refund') totalPaid -= (Number(tx.amount) || 0);
                });
            } else {
                // Legacy: use deposit field
                totalPaid = legacyDeposit;
            }

            const eventTotal = Math.max(0, basePrice - totalDiscounts);
            const pending = Math.max(0, eventTotal - totalPaid);

            // Build payment columns — use transactions if available, else legacy deposit in slot 1
            const paymentCols: string[] = [];
            for (let i = 0; i < maxPayments; i++) {
                if (paymentTransactions.length > 0) {
                    const tx = paymentTransactions[i];
                    paymentCols.push(
                        escapeCSV(tx?.date ?? ''),
                        escapeCSV(tx?.amount ?? ''),
                        escapeCSV(tx?.method ?? ''),
                        escapeCSV(tx?.note ?? '')
                    );
                } else {
                    // Legacy deposit in first slot only
                    if (i === 0 && legacyDeposit > 0) {
                        paymentCols.push(
                            escapeCSV(b.paymentDate ?? ''),
                            escapeCSV(legacyDeposit),
                            escapeCSV(b.paymentMethod ?? ''),
                            escapeCSV('Deposit')
                        );
                    } else {
                        paymentCols.push('', '', '', '');
                    }
                }
            }

            const cells = [
                escapeCSV(section),
                escapeCSV(name),
                escapeCSV(b.date),
                escapeCSV(getNormalizedEventType(b)),
                escapeCSV(b.celebrantAge ?? ''),
                escapeCSV(b.celebrantGender ?? ''),
                escapeCSV(b.groupSize),
                escapeCSV(b.experience ?? ''),
                ...paymentCols,
                escapeCSV(totalDiscounts),
                escapeCSV(eventTotal),
                escapeCSV(Math.max(0, totalPaid)),
                escapeCSV(pending),
            ];

            return cells.join(',');
        };

        const rows: string[] = [headers.map(escapeCSV).join(',')];

        historyBookings.forEach(b => rows.push(buildRow(b, 'History')));
        forecastBookings.forEach(b => rows.push(buildRow(b, 'Forecast')));

        // UTF-8 BOM + CSV for Excel compatibility
        const csvContent = '\uFEFF' + rows.join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const periodLabel = viewMode === 'yearly'
            ? `${viewDate.getFullYear()}`
            : `${months[viewDate.getMonth()]}_${viewDate.getFullYear()}`;
        link.href = url;
        link.download = `bookings_${periodLabel}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    return (
        <div className="min-h-screen bg-neon-dark">
            <WavyBackground
                className="max-w-7xl mx-auto p-6 space-y-8 animate-in fade-in duration-300"
                containerClassName="min-h-screen pb-0 justify-start pt-20"
                backgroundFill="#0a0a12"
            >
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => goBack()}
                            className="p-2 hover:bg-white/10 rounded-full transition-colors text-gray-400 hover:text-white"
                        >
                            <ArrowLeft size={24} />
                        </button>
                        <div>
                            <h1 className="text-3xl font-display font-bold text-white flex items-center gap-3">
                                <TrendingUp className="text-neon-pink" size={32} />
                                History & Forecast
                            </h1>
                            <p className="text-gray-400 text-sm">Financial performance and upcoming trends</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        {/* Date Picker */}
                        <div className="flex items-center gap-3 bg-gray-900 border border-gray-700 rounded-lg p-1.5 shadow-lg">
                            <div className="relative group">
                                <select
                                    value={viewMode === 'yearly' ? 'total' : viewDate.getMonth()}
                                    onChange={handleMonthChange}
                                    className={`appearance-none bg-transparent text-sm font-medium py-1.5 pl-3 pr-8 outline-none cursor-pointer hover:text-neon-blue transition-colors ${viewMode === 'yearly' ? 'text-neon-blue font-bold' : 'text-white'}`}
                                >
                                    <option value="total" className="bg-gray-900 text-neon-blue font-bold">Total (Yearly)</option>
                                    {months.map((m, i) => <option key={m} value={i} className="bg-gray-900 text-white">{m}</option>)}
                                </select>
                                <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none group-hover:text-neon-blue transition-colors" />
                            </div>
                            <div className="w-px h-5 bg-gray-700"></div>
                            <div className="relative group">
                                <select
                                    value={viewDate.getFullYear()}
                                    onChange={handleYearChange}
                                    className="appearance-none bg-transparent text-white text-sm font-medium py-1.5 pl-3 pr-8 outline-none cursor-pointer hover:text-neon-blue transition-colors"
                                >
                                    {years.map(y => <option key={y} value={y} className="bg-gray-900">{y}</option>)}
                                </select>
                                <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none group-hover:text-neon-blue transition-colors" />
                            </div>
                        </div>
                        
                        {/* Export Spreadsheet Button */}
                        <button
                            onClick={exportToCSV}
                            className="flex items-center gap-2 bg-emerald-900/40 border border-emerald-700/60 hover:bg-emerald-800/60 text-emerald-300 hover:text-emerald-100 px-4 py-2 rounded-lg transition-all shadow-lg group h-[42px]"
                            title="Export to spreadsheet (.csv)"
                        >
                            <FileSpreadsheet size={18} className="text-emerald-400 group-hover:text-emerald-200 transition-colors" />
                            <span className="text-sm font-medium hidden sm:inline">Export</span>
                        </button>

                        {/* Tips Button */}
                        <button
                            onClick={() => setShowTipsModal(true)}
                            className="flex items-center gap-2 bg-yellow-900/40 border border-yellow-700/60 hover:bg-yellow-800/60 text-yellow-300 hover:text-yellow-100 px-4 py-2 rounded-lg transition-all shadow-lg group h-[42px]"
                            title="View tips for this period"
                        >
                            <Coins size={18} className="text-yellow-400 group-hover:text-yellow-200 transition-colors" />
                            <span className="text-sm font-medium hidden sm:inline">Tips</span>
                        </button>

                        {/* Analytics Button */}
                        <button
                            onClick={() => setView('analytics')}
                            className="flex items-center gap-2 bg-gray-900 border border-gray-700 hover:bg-gray-800 text-white px-4 py-2 rounded-lg transition-colors shadow-lg group h-[42px]"
                        >
                            <TrendingUp size={18} className="text-neon-blue group-hover:text-blue-300" />
                            <span className="text-sm font-medium hidden sm:inline">Analytics</span>
                        </button>

                    </div>
                </div>

                {/* Combined Dashboard Grid - Updated to 3 Columns */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">

                    {/* 1. Breakdown Card */}
                    <div className="bg-neon-card/90 border border-gray-800 p-6 rounded-xl relative overflow-hidden group backdrop-blur-sm shadow-xl flex flex-col justify-between min-h-[180px]">
                        <DottedGlowBackground glowColor="#facc15" gap={10} radius={1.6} />
                        <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                            <DollarSign size={80} className="text-yellow-400" />
                        </div>

                        <div className="relative z-10">
                            <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-4 flex items-center gap-2">
                                <DollarSign size={14} className="text-yellow-400" /> Breakdown by Event Type
                            </p>

                            <div className="space-y-3">
                                <div className="flex justify-between items-end mb-2 pb-2 border-b border-gray-800/50">
                                    <span className="text-xs text-gray-400 font-medium">Total Events Revenue</span>
                                    <span className="text-white font-mono font-bold text-base">
                                        {formatCurrency(monthlyStats.totalRevenue)}
                                    </span>
                                </div>

                                {Object.keys(monthlyStats.revenueByType).length === 0 ? (
                                    <p className="text-gray-600 text-xs italic">No data available</p>
                                ) : (
                                    Object.keys(monthlyStats.revenueByType)
                                        .sort((a, b) => (monthlyStats.revenueByType[b] || 0) - (monthlyStats.revenueByType[a] || 0))
                                        .slice(0, 3)
                                        .map(key => {
                                            const val = monthlyStats.revenueByType[key];
                                            const percentage = monthlyStats.totalRevenue > 0 ? (val / monthlyStats.totalRevenue) * 100 : 0;
                                            return (
                                                <div key={key}>
                                                    <div className="flex justify-between text-xs mb-1">
                                                        <span className="text-gray-300">{key}</span>
                                                        <span className="text-gray-400 font-mono">
                                                            AED {val.toLocaleString()}
                                                        </span>
                                                    </div>
                                                    <div className="w-full h-1 bg-gray-800 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full rounded-full bg-yellow-400"
                                                            style={{ width: `${percentage}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })
                                )}
                            </div>

                            {/* Percentage Split Section */}
                            {Object.keys(monthlyStats.revenueByType).length > 0 && (
                                <div className="mt-5 pt-4 border-t border-gray-800 flex justify-between items-center px-1">
                                    {Object.keys(monthlyStats.revenueByType)
                                        .sort((a, b) => (monthlyStats.revenueByType[b] || 0) - (monthlyStats.revenueByType[a] || 0))
                                        .slice(0, 3)
                                        .map(key => {
                                            const val = monthlyStats.revenueByType[key];
                                            const percentage = monthlyStats.totalRevenue > 0 ? (val / monthlyStats.totalRevenue) * 100 : 0;
                                            return (
                                                <div key={key} className="flex flex-col items-center group/pct cursor-default text-center">
                                                    <span className="text-[10px] text-white font-bold uppercase tracking-wider group-hover/pct:text-gray-200 transition-colors">{key}</span>
                                                    <span className="text-sm font-mono font-bold text-white group-hover/pct:text-gray-100 transition-colors drop-shadow-[0_0_8px_rgba(255,255,255,0.3)]">{percentage.toFixed(1)}%</span>
                                                </div>
                                            );
                                        })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 2. Birthday Performance Card */}
                    <div className="bg-neon-card/90 border border-gray-800 p-6 rounded-xl relative overflow-hidden group backdrop-blur-sm shadow-xl flex flex-col justify-between min-h-[180px]">
                        <DottedGlowBackground glowColor="#a855f7" gap={10} radius={1.6} />
                        <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                            <Cake size={80} className="text-purple-400" />
                        </div>

                        <div className="relative z-10">
                            <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-4 flex items-center gap-2">
                                <Cake size={14} className="text-purple-400" /> Birthday Performance
                            </p>

                            <div className="space-y-4">
                                {/* Avg Revenue */}
                                <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-400 border border-purple-500/20">
                                            <Banknote size={14} />
                                        </div>
                                        <div>
                                            <p className="text-xs text-gray-300 font-medium">Avg. Rev / Person</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-mono font-bold text-white text-sm">{formatCurrency(birthdayStats.avgTotalPerPerson)}</p>
                                    </div>
                                </div>

                                {/* Avg Age */}
                                <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-pink-500/10 flex items-center justify-center text-pink-400 border border-pink-500/20">
                                            <Cake size={14} />
                                        </div>
                                        <div>
                                            <p className="text-xs text-gray-300 font-medium">Avg. Celebrant Age</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-mono font-bold text-white text-sm">{birthdayStats.avgAge.toFixed(1)} <span className="text-[10px] text-gray-500 font-sans">Yrs</span></p>
                                    </div>
                                </div>

                                {/* Avg Group */}
                                <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-400 border border-blue-500/20">
                                            <Users size={14} />
                                        </div>
                                        <div>
                                            <p className="text-xs text-gray-300 font-medium">Avg. Group Size</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-mono font-bold text-white text-sm">{birthdayStats.avgPax.toFixed(1)} <span className="text-[10px] text-gray-500 font-sans">Pax</span></p>
                                    </div>
                                </div>

                                {/* Gender Split */}
                                <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-400 border border-indigo-500/20">
                                            <Users size={14} />
                                        </div>
                                        <div>
                                            <p className="text-xs text-gray-300 font-medium">Gender Split</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-mono font-bold text-white text-sm">
                                            <span className="text-blue-400">{birthdayStats.maleCount} M</span>
                                            <span className="text-gray-600 mx-1">/</span>
                                            <span className="text-pink-400">{birthdayStats.femaleCount} F</span>
                                            <span className="text-gray-600 mx-1">/</span>
                                            <span className="text-purple-400">{birthdayStats.bothCount} B</span>
                                        </p>
                                    </div>
                                </div>

                                {/* Experience Split - Only show from April 2025 onwards */}
                                {showExperienceSplit && (
                                    <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                        <div className="flex items-center gap-2">
                                            <div className="w-7 h-7 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-400 border border-orange-500/20">
                                                <Gamepad2 size={14} />
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-300 font-medium">Experience Split</p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-mono font-bold text-white text-xs flex gap-1.5 justify-end">
                                                {Object.values(birthdayStats.experienceSplit).reduce((a: number, b: number) => a + b, 0) === 0 ? (
                                                    <span className="text-gray-500">-</span>
                                                ) : (
                                                    <>
                                                        {birthdayStats.experienceSplit['Chaos Karts'] > 0 && <span className="text-neon-blue">{birthdayStats.experienceSplit['Chaos Karts']} CK</span>}
                                                        {birthdayStats.experienceSplit['Chaos Karts'] > 0 && (birthdayStats.experienceSplit['Pac-Man Live'] > 0 || birthdayStats.experienceSplit['Hyper Tag'] > 0 || birthdayStats.experienceSplit['Both'] > 0) && <span className="text-gray-700">/</span>}
                                                        {birthdayStats.experienceSplit['Pac-Man Live'] > 0 && <span className="text-neon-pink">{birthdayStats.experienceSplit['Pac-Man Live']} PM</span>}
                                                        {birthdayStats.experienceSplit['Pac-Man Live'] > 0 && (birthdayStats.experienceSplit['Hyper Tag'] > 0 || birthdayStats.experienceSplit['Both'] > 0) && <span className="text-gray-700">/</span>}
                                                        {birthdayStats.experienceSplit['Hyper Tag'] > 0 && <span className="text-yellow-400">{birthdayStats.experienceSplit['Hyper Tag']} HT</span>}
                                                        {birthdayStats.experienceSplit['Hyper Tag'] > 0 && birthdayStats.experienceSplit['Both'] > 0 && <span className="text-gray-700">/</span>}
                                                        {birthdayStats.experienceSplit['Both'] > 0 && <span className="text-purple-400">{birthdayStats.experienceSplit['Both']} Both</span>}
                                                    </>
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* 3. Corporate Performance Card */}
                    <div className="bg-neon-card/90 border border-gray-800 p-6 rounded-xl relative overflow-hidden group backdrop-blur-sm shadow-xl flex flex-col justify-between min-h-[180px]">
                        <DottedGlowBackground glowColor="#3b82f6" gap={10} radius={1.6} />
                        <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                            <Briefcase size={80} className="text-blue-400" />
                        </div>

                        <div className="relative z-10">
                            <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-4 flex items-center gap-2">
                                <Briefcase size={14} className="text-blue-400" /> Corporate Performance
                            </p>

                            <div className="space-y-4">


                                {/* Avg Revenue */}
                                <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-400 border border-blue-500/20">
                                            <Banknote size={14} />
                                        </div>
                                        <div>
                                            <p className="text-xs text-gray-300 font-medium">Avg. Rev / Person</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-mono font-bold text-white text-sm">{formatCurrency(corporateStats.avgTotalPerPerson)}</p>
                                    </div>
                                </div>

                                {/* Avg Group */}
                                <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-cyan-500/10 flex items-center justify-center text-cyan-400 border border-cyan-500/20">
                                            <Users size={14} />
                                        </div>
                                        <div>
                                            <p className="text-xs text-gray-300 font-medium">Avg. Group Size</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="font-mono font-bold text-white text-sm">{corporateStats.avgPax.toFixed(1)} <span className="text-[10px] text-gray-500 font-sans">Pax</span></p>
                                    </div>
                                </div>

                                {/* Experience Split - Only show from April 2025 onwards */}
                                {showExperienceSplit && (
                                    <div className="flex justify-between items-center group/item hover:bg-white/5 p-1.5 -mx-1.5 rounded transition-colors">
                                        <div className="flex items-center gap-2">
                                            <div className="w-7 h-7 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-400 border border-orange-500/20">
                                                <Gamepad2 size={14} />
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-300 font-medium">Experience Split</p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-mono font-bold text-white text-xs flex gap-1.5 justify-end">
                                                {Object.values(corporateStats.experienceSplit).reduce((a: number, b: number) => a + b, 0) === 0 ? (
                                                    <span className="text-gray-500">-</span>
                                                ) : (
                                                    <>
                                                        {corporateStats.experienceSplit['Chaos Karts'] > 0 && <span className="text-neon-blue">{corporateStats.experienceSplit['Chaos Karts']} CK</span>}
                                                        {corporateStats.experienceSplit['Chaos Karts'] > 0 && (corporateStats.experienceSplit['Pac-Man Live'] > 0 || corporateStats.experienceSplit['Hyper Tag'] > 0 || corporateStats.experienceSplit['Both'] > 0) && <span className="text-gray-700">/</span>}
                                                        {corporateStats.experienceSplit['Pac-Man Live'] > 0 && <span className="text-neon-pink">{corporateStats.experienceSplit['Pac-Man Live']} PM</span>}
                                                        {corporateStats.experienceSplit['Pac-Man Live'] > 0 && (corporateStats.experienceSplit['Hyper Tag'] > 0 || corporateStats.experienceSplit['Both'] > 0) && <span className="text-gray-700">/</span>}
                                                        {corporateStats.experienceSplit['Hyper Tag'] > 0 && <span className="text-yellow-400">{corporateStats.experienceSplit['Hyper Tag']} HT</span>}
                                                        {corporateStats.experienceSplit['Hyper Tag'] > 0 && corporateStats.experienceSplit['Both'] > 0 && <span className="text-gray-700">/</span>}
                                                        {corporateStats.experienceSplit['Both'] > 0 && <span className="text-purple-400">{corporateStats.experienceSplit['Both']} Both</span>}
                                                    </>
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* Top 3 Corporate Clients (Yearly Only) */}
                                {viewMode === 'yearly' && corporateStats.topCompanies.length > 0 && (
                                    <div className="mt-4 pt-4 border-t border-gray-800">
                                        <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-3 flex items-center justify-between">
                                            <span>Top Clients</span>
                                        </p>
                                        <div className="space-y-3">
                                            {corporateStats.topCompanies.map((tc, idx) => (
                                                <div key={tc.company} className="flex flex-col group/client">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-5 h-5 rounded flex items-center justify-center bg-gray-800 text-gray-400 text-[10px] font-bold border border-gray-700">
                                                                #{idx + 1}
                                                            </div>
                                                            <p className="text-sm text-gray-200 font-bold group-hover/client:text-white transition-colors truncate max-w-[150px]" title={tc.company}>
                                                                {tc.company}
                                                            </p>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                                                            <span className="text-sm font-mono font-bold text-blue-400">{tc.count}</span>
                                                            <span className="text-[9px] text-blue-400/80 uppercase tracking-wider">Events</span>
                                                        </div>
                                                    </div>
                                                    <div className="flex justify-between items-center pl-7 text-xs">
                                                        <div className="flex items-center gap-1.5 text-gray-500">
                                                            <span className="text-gray-400">Avg Spend:</span>
                                                            <span className="font-mono text-gray-300">{formatCurrency(tc.avgPerPerson)}</span>
                                                            <span className="text-[9px] uppercase">/ Pax</span>
                                                        </div>
                                                        <div className="font-mono text-white text-xs font-bold">
                                                            {formatCurrency(tc.totalRevenue)}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Detailed Data Table Section - Split into History & Forecast */}
                {(() => {
                    const historyBookings = filteredBookingsForTable.filter(b => b.date < todayStr);
                    const forecastBookings = filteredBookingsForTable.filter(b => b.date >= todayStr);

                    const historyTotal = historyBookings.reduce((sum, b) => sum + getBookingEffectiveRevenue(b), 0);
                    const historyPax = historyBookings.reduce((sum, b) => sum + (Number(b.groupSize) || 0), 0);
                    const forecastTotal = forecastBookings.reduce((sum, b) => sum + getBookingEffectiveRevenue(b), 0);
                    const forecastPax = forecastBookings.reduce((sum, b) => sum + (Number(b.groupSize) || 0), 0);
                    const grandTotal = historyTotal + forecastTotal;
                    const grandPax = historyPax + forecastPax;
                    const hasBothSections = historyBookings.length > 0 && forecastBookings.length > 0;

                    const renderRow = (b: typeof filteredBookingsForTable[0]) => (
                        <tr key={b.id} className="hover:bg-white/5 transition-colors group">
                            <td className="p-4 text-white font-medium group-hover:text-neon-blue transition-colors">
                                {isBirthdayEvent(b) ? (b.celebrantName || b.customer.name) : (b.companyName || b.customer.name)}
                            </td>
                            <td className="p-4 font-mono text-xs">{b.date}</td>
                            <td className="p-4">
                                <span className={`px-2 py-1 rounded text-[10px] uppercase font-bold border ${isBirthdayEvent(b) ? 'border-purple-500/30 text-purple-400 bg-purple-500/10' :
                                    (isCorporateEvent(b) || isSchoolEvent(b)) ? 'border-blue-500/30 text-blue-400 bg-blue-500/10' :
                                        'border-pink-500/30 text-pink-400 bg-pink-500/10'
                                    }`}>
                                    {getNormalizedEventType(b)}
                                </span>
                            </td>
                            <td className="p-4">{b.celebrantAge || '-'}</td>
                            <td className="p-4">{b.celebrantGender || '-'}</td>
                            <td className="p-4">{b.groupSize}</td>
                            <td className="p-4">
                                {b.experience === 'Chaos Karts' && (
                                    <img src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png" alt="Chaos Karts" className="h-9 object-contain" />
                                )}
                                {b.experience === 'Pac-Man Live' && (
                                    <img src="/assets/pacman-logo-front.png" alt="Pac-Man Live" className="h-9 object-contain" />
                                )}
                                {b.experience !== 'Chaos Karts' && b.experience !== 'Pac-Man Live' && (
                                    <span className="text-xs text-white">{b.experience}</span>
                                )}
                            </td>
                            <td className="p-4 text-right font-mono text-white">
                                {formatCurrency(getBookingEffectiveRevenue(b))}
                            </td>
                        </tr>
                    );

                    const renderSubtotalRow = (label: string, count: number, pax: number, total: number, colorClass: string) => (
                        <tr className="bg-gray-800/60 border-t-2 border-b-2 border-gray-700">
                            <td className={`p-4 font-display font-bold text-xs uppercase tracking-wider ${colorClass}`}>{label}</td>
                            <td className="p-4"></td>
                            <td className="p-4">
                                <span className="text-xs text-gray-400 font-mono">{count} events</span>
                            </td>
                            <td className="p-4"></td>
                            <td className="p-4"></td>
                            <td className={`p-4 font-mono font-bold text-sm ${colorClass}`}>{pax}</td>
                            <td className="p-4"></td>
                            <td className={`p-4 text-right font-mono font-bold text-sm ${colorClass}`}>{formatCurrency(total)}</td>
                        </tr>
                    );

                    return (
                        <div className="bg-neon-card border border-gray-800 rounded-2xl overflow-hidden shadow-xl backdrop-blur-sm">
                            <div className="px-6 py-4 border-b border-gray-800 bg-gray-900/50 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                                    <Users size={16} className="text-neon-blue" />
                                    {viewMode === 'yearly'
                                        ? `Bookings for ${viewDate.getFullYear()} (Total)`
                                        : `Bookings for ${months[viewDate.getMonth()]} ${viewDate.getFullYear()}`
                                    }
                                </h3>
                                <div className="flex items-center gap-4 flex-wrap">
                                    <div className="flex items-center gap-2 bg-gray-800/50 px-2 py-1.5 rounded-lg border border-gray-700/50">
                                        <Calendar size={14} className="text-gray-400" />
                                        <div className="relative">
                                            <select
                                                value={tablePeriod}
                                                onChange={(e) => setTablePeriod(e.target.value as TablePeriod)}
                                                className="appearance-none bg-gray-900 border border-gray-700 rounded px-2 py-1 pr-6 text-white text-xs outline-none focus:border-neon-blue transition-all cursor-pointer"
                                            >
                                            <option value="selected_period">
                                                {viewMode === 'yearly'
                                                    ? `${viewDate.getFullYear()} (Yearly)`
                                                    : `${months[viewDate.getMonth()]} ${viewDate.getFullYear()}`
                                                }
                                            </option>
                                                <option value="between">Between Dates</option>
                                            </select>
                                            <ChevronDown size={12} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
                                        </div>
                                    </div>
                                    {tablePeriod === 'between' && (
                                        <div className="flex items-center gap-2 bg-gray-800/50 px-2 py-1.5 rounded-lg border border-gray-700/50">
                                            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">From</span>
                                            <input 
                                                type="date" 
                                                value={betweenStart}
                                                onChange={(e) => setBetweenStart(e.target.value)}
                                                className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-white text-xs outline-none focus:border-neon-blue transition-all w-[120px]"
                                            />
                                            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">To</span>
                                            <input 
                                                type="date" 
                                                value={betweenEnd}
                                                onChange={(e) => setBetweenEnd(e.target.value)}
                                                className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-white text-xs outline-none focus:border-neon-blue transition-all w-[120px]"
                                            />
                                        </div>
                                    )}
                                    <span className="text-xs text-gray-500 font-mono">
                                        {filteredBookingsForTable.length} Records
                                    </span>
                                </div>
                            </div>
                            <div className="overflow-x-auto max-h-[600px] custom-scrollbar">
                                <table className="w-full text-left text-sm text-gray-400">
                                    <thead className="bg-gray-900 text-gray-500 font-medium sticky top-0 z-10 shadow-sm">
                                        <tr>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider">Name</th>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider">Date</th>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider">Event Type</th>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider">Age</th>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider">Gender</th>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider">Pax</th>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider">Experience</th>
                                            <th className="p-4 font-display text-xs uppercase tracking-wider text-right">Total</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-800/50 bg-gray-900/20">
                                        {filteredBookingsForTable.length > 0 ? (
                                            <>
                                                {/* History Section Header */}
                                                {hasBothSections && historyBookings.length > 0 && (
                                                    <tr className="bg-purple-500/5 border-b border-purple-500/20">
                                                        <td colSpan={8} className="px-4 py-2.5">
                                                            <span className="text-purple-400 font-display font-bold text-xs uppercase tracking-widest">History</span>
                                                        </td>
                                                    </tr>
                                                )}
                                                {historyBookings.map(renderRow)}
                                                {hasBothSections && historyBookings.length > 0 && renderSubtotalRow('Subtotal', historyBookings.length, historyPax, historyTotal, 'text-purple-400')}

                                                {/* Forecast Section Header */}
                                                {hasBothSections && forecastBookings.length > 0 && (
                                                    <tr className="bg-green-500/5 border-b border-green-500/20">
                                                        <td colSpan={8} className="px-4 py-2.5">
                                                            <span className="text-green-400 font-display font-bold text-xs uppercase tracking-widest">Forecast</span>
                                                        </td>
                                                    </tr>
                                                )}
                                                {forecastBookings.map(renderRow)}
                                                {hasBothSections && forecastBookings.length > 0 && renderSubtotalRow('Subtotal', forecastBookings.length, forecastPax, forecastTotal, 'text-green-400')}

                                                {/* Total Row */}
                                                <tr className="bg-neon-blue/5 border-t-2 border-neon-blue/30">
                                                    <td className="p-4 font-display font-bold text-xs uppercase tracking-wider text-white">Total</td>
                                                    <td className="p-4"></td>
                                                    <td className="p-4">
                                                        <span className="text-xs text-white font-mono">{filteredBookingsForTable.length} events</span>
                                                    </td>
                                                    <td className="p-4"></td>
                                                    <td className="p-4"></td>
                                                    <td className="p-4 font-mono font-bold text-sm text-white">{grandPax}</td>
                                                    <td className="p-4"></td>
                                                    <td className="p-4 text-right font-mono font-bold text-sm text-white">{formatCurrency(grandTotal)}</td>
                                                </tr>
                                            </>
                                        ) : (
                                            <tr>
                                                <td colSpan={8} className="p-8 text-center text-gray-600 italic">
                                                    No booking records found for this period.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    );
                })()}


            </WavyBackground >

            {/* Tips Modal */}
            {showTipsModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[80vh]">
                        <div className="p-4 border-b border-gray-800 flex justify-between items-center bg-gray-900/50">
                            <h2 className="text-lg font-bold text-white flex items-center gap-2">
                                <Coins className="text-yellow-400" size={20} />
                                Tips for {viewMode === 'yearly' ? viewDate.getFullYear() : `${months[viewDate.getMonth()]} ${viewDate.getFullYear()}`}
                            </h2>
                            <button
                                onClick={() => setShowTipsModal(false)}
                                className="text-gray-400 hover:text-white transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        
                        <div className="p-4 overflow-y-auto flex-1">
                            <div className="flex justify-between items-center mb-4 p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                                <span className="text-gray-300 font-medium">Total Tips</span>
                                <span className="text-2xl font-mono font-bold text-yellow-400">{formatCurrency(tipsData.totalTips)}</span>
                            </div>

                            {tipsData.tipsList.length === 0 ? (
                                <p className="text-center text-gray-500 py-8 italic">No tips recorded for this period.</p>
                            ) : (
                                <div className="space-y-2">
                                    {tipsData.tipsList.map((tip, idx) => (
                                        <div key={idx} className="flex justify-between items-center p-3 bg-white/5 border border-white/5 rounded-lg hover:bg-white/10 transition-colors">
                                            <div>
                                                <p className="text-sm font-medium text-white">{tip.bookingName}</p>
                                                <p className="text-xs text-gray-500">{tip.date}</p>
                                            </div>
                                            <span className="font-mono font-bold text-yellow-400">
                                                {formatCurrency(tip.amount)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

        </div >
    );
};
