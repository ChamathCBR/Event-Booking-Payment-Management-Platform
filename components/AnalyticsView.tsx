import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { getBookingEffectiveRevenue, calculateAddonsPrice, getNormalizedEventType } from '../store/shared';
import { Activity, Droplet, Zap, Thermometer, Wind, DollarSign, Calendar, Users, TrendingUp, TrendingDown, Minus, ChevronUp, ChevronDown, ArrowLeft, BarChart2, PieChart, Tag, CreditCard, Home } from 'lucide-react';
import { Booking } from '../types';
import { Vortex } from './ui/vortex';

export const AnalyticsView: React.FC = () => {
  const { bookings, setView, goBack } = useStore();

  const now = new Date();
  
  const [isComparing, setIsComparing] = useState(false);

  // Default Primary to Current Month
  const [period1Month, setPeriod1Month] = useState<number>(now.getMonth());
  const [period1Year, setPeriod1Year] = useState<number>(now.getFullYear());
  
  // Default Compare to Last Month
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [period2Month, setPeriod2Month] = useState<number>(lastMonth.getMonth());
  const [period2Year, setPeriod2Year] = useState<number>(lastMonth.getFullYear());

  const currentYear = now.getFullYear();
  const years = Array.from({ length: (currentYear + 2) - 2024 + 1 }, (_, i) => 2024 + i);

  // Stats calculation
  const calculateStats = (month: number, year: number) => {
    let totalRevenue = 0;
    let baseRevenue = 0;
    let addonsRevenue = 0;
    let discounts = 0;

    let eventCount = 0;
    let totalPax = 0;

    const revByEvent = { 'Birthday': 0, 'Corporate': 0 };
    const baseRevByEvent = { 'Birthday': 0, 'Corporate': 0 };
    const paxByEvent = { 'Birthday': 0, 'Corporate': 0 };
    const revByExp = { 'Chaos Karts': 0, 'Pac-Man Live': 0, 'Hyper Tag': 0, 'Both': 0 };
    const countByEvent = { 'Birthday': 0, 'Corporate': 0 };
    const countByExp = { 'Chaos Karts': 0, 'Pac-Man Live': 0, 'Hyper Tag': 0, 'Both': 0 };
    
    const addonsSummary: Record<string, { qty: number, rev: number }> = {
       'Extra Race': { qty: 0, rev: 0 },
       'Goodie Bags': { qty: 0, rev: 0 },
       'Photographer': { qty: 0, rev: 0 },
       'Pizza Platter': { qty: 0, rev: 0 },
       'Nachos Platter': { qty: 0, rev: 0 },
       'Wings Platter': { qty: 0, rev: 0 },
       'Themed Deco': { qty: 0, rev: 0 },
       'Hyper Tag': { qty: 0, rev: 0 },
       'Extra Meal': { qty: 0, rev: 0 },
       'VR & Food': { qty: 0, rev: 0 },
    };
    const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const countByDay: Record<string, number> = {
      'Monday': 0, 'Tuesday': 0, 'Wednesday': 0, 'Thursday': 0, 'Friday': 0, 'Saturday': 0, 'Sunday': 0
    };
    const countByTime: Record<string, number> = {};

    // For graphs, prepare weekly or daily points roughly. We'll use day of month buckets (1-31).
    const dailyRevenue = new Array(31).fill(0);
    const dailyEvents = new Array(31).fill(0);

    // Deduplicate: when two records share the same date+customer+eventType+groupSize,
    // keep only the "real" one (prefer non-historical, then the one with more data).
    const dedupSeen = new Map<string, Booking>();
    for (const b of bookings) {
      if (b.status !== 'confirmed') continue;
      const key = `${b.date}|${(b.customer?.name || '').toLowerCase().trim()}|${b.eventType}|${b.groupSize}`;
      const existing = dedupSeen.get(key);
      if (!existing) {
        dedupSeen.set(key, b);
      } else {
        const existingScore = (!existing.isHistorical ? 10 : 0) + (existing.transactions?.length || 0) + (existing.activityLog?.length || 0);
        const newScore = (!b.isHistorical ? 10 : 0) + (b.transactions?.length || 0) + (b.activityLog?.length || 0);
        if (newScore > existingScore) {
          dedupSeen.set(key, b);
        }
      }
    }
    const dedupedBookings = Array.from(dedupSeen.values());

    dedupedBookings.forEach((b: Booking) => {
      const d = new Date(b.date);
      if (d.getFullYear() === year && (month === -1 || d.getMonth() === month)) {
        eventCount++;
        totalPax += b.groupSize;

        const activeAddons = b.proposalData?.addons || b.addons;
        const addOnRev = activeAddons ? calculateAddonsPrice(b, activeAddons) : 0;
        let discountVal = 0;
        if (b.transactions) {
           b.transactions.forEach(tx => {
             if (tx.type === 'discount') discountVal += (Number(tx.amount) || 0);
           });
        }
        
        const baseRev = Math.max(0, (Number(b.totalPrice) || 0)); 
        const rev = getBookingEffectiveRevenue(b);
        
        totalRevenue += rev;
        baseRevenue += baseRev;
        addonsRevenue += addOnRev;
        discounts += discountVal;
        
        const normalizedType = getNormalizedEventType(b);
        if (normalizedType) {
           if (revByEvent[normalizedType as keyof typeof revByEvent] !== undefined) {
             revByEvent[normalizedType as keyof typeof revByEvent] += rev;
             baseRevByEvent[normalizedType as keyof typeof baseRevByEvent] += baseRev;
             paxByEvent[normalizedType as keyof typeof paxByEvent] += b.groupSize;
             countByEvent[normalizedType as keyof typeof countByEvent]++;
           }
        }
        if (b.experience) {
           if (revByExp[b.experience as keyof typeof revByExp] !== undefined) {
             revByExp[b.experience as keyof typeof revByExp] += rev;
             countByExp[b.experience as keyof typeof countByExp]++;
           }
        }
        
        if (activeAddons) {
            const isPacMan = b.experience === 'Pac-Man Live';
            const extraSessionPrice = isPacMan ? 1440 : 180;
            
            if (activeAddons.extraRace) { addonsSummary['Extra Race'].qty += activeAddons.extraRace; addonsSummary['Extra Race'].rev += activeAddons.extraRace * extraSessionPrice; }
            if (activeAddons.goodieBags) { addonsSummary['Goodie Bags'].qty += activeAddons.goodieBags; addonsSummary['Goodie Bags'].rev += activeAddons.goodieBags * 50; }
            if (activeAddons.photographer) { addonsSummary['Photographer'].qty += activeAddons.photographer; addonsSummary['Photographer'].rev += activeAddons.photographer * 800; }
            if (activeAddons.pizzaPlatter) { addonsSummary['Pizza Platter'].qty += activeAddons.pizzaPlatter; addonsSummary['Pizza Platter'].rev += activeAddons.pizzaPlatter * 250; }
            if (activeAddons.nachosPlatter) { addonsSummary['Nachos Platter'].qty += activeAddons.nachosPlatter; addonsSummary['Nachos Platter'].rev += activeAddons.nachosPlatter * 250; }
            if (activeAddons.wingsPlatter) { addonsSummary['Wings Platter'].qty += activeAddons.wingsPlatter; addonsSummary['Wings Platter'].rev += activeAddons.wingsPlatter * 250; }
            if (activeAddons.themedDecoration) { addonsSummary['Themed Deco'].qty += 1; addonsSummary['Themed Deco'].rev += 500; }
            if (activeAddons.hyperTagSession) { addonsSummary['Hyper Tag'].qty += activeAddons.hyperTagSession; addonsSummary['Hyper Tag'].rev += activeAddons.hyperTagSession * 99; }
            if (activeAddons.extraMeal) { addonsSummary['Extra Meal'].qty += activeAddons.extraMeal; addonsSummary['Extra Meal'].rev += activeAddons.extraMeal * 60; }
            if (activeAddons.vrAndFood) { addonsSummary['VR & Food'].qty += activeAddons.vrAndFood; addonsSummary['VR & Food'].rev += activeAddons.vrAndFood * 160; }
        }

        const dayName = daysOfWeek[d.getDay()];
        countByDay[dayName] = (countByDay[dayName] || 0) + 1;
        
        if (b.time) {
            countByTime[b.time] = (countByTime[b.time] || 0) + 1;
        }

        // Populate graph data
        const dayIdx = d.getDate() - 1; // 0-30
        if(dayIdx >= 0 && dayIdx < 31) {
            dailyRevenue[dayIdx] += rev;
            dailyEvents[dayIdx] += 1;
        }
      }
    });

    const avgRevPerPax = totalPax > 0 ? totalRevenue / totalPax : 0;
    const avgGroupSize = eventCount > 0 ? totalPax / eventCount : 0;
    const avgTicketPrice = totalPax > 0 ? baseRevenue / totalPax : 0;
    const avgAddonOrder = eventCount > 0 ? addonsRevenue / eventCount : 0;

    return { totalRevenue, baseRevenue, addonsRevenue, discounts, eventCount, totalPax, avgRevPerPax, avgGroupSize, avgTicketPrice, avgAddonOrder, dailyRevenue, dailyEvents, revByEvent, baseRevByEvent, paxByEvent, revByExp, countByEvent, countByExp, addonsSummary, countByDay, countByTime };
  };

  const p1 = useMemo(() => calculateStats(period1Month, period1Year), [bookings, period1Month, period1Year]);
  const p2 = useMemo(() => calculateStats(period2Month, period2Year), [bookings, period2Month, period2Year]);

  const calculateChange = (val1: number, val2: number) => {
    if (val1 === 0 && val2 === 0) return 0;
    if (val1 === 0) return 100;
    return ((val2 - val1) / val1) * 100;
  };

  const formatCurrency = (val: number) => new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 }).format(val);
  const formatNumber = (val: number) => new Intl.NumberFormat('en-AE').format(val);
  const formatPercent = (val: number) => new Intl.NumberFormat('en-AE', { style: 'percent', maximumFractionDigits: 2 }).format(val / 100);

  return (
    <div className="w-full h-full min-h-screen relative overflow-y-auto" style={{ backgroundColor: '#050a15', color: '#d1d5db' }}>
      <Vortex
         backgroundColor="transparent"
         rangeY={800}
         particleCount={500}
         baseHue={220}
         className="fixed inset-0 w-full h-full pointer-events-none"
         containerClassName="fixed inset-0 w-full h-full z-0 pointer-events-none"
      />
      <div className="relative z-10 w-full h-full p-4 md:p-8">
      <style>{`
        .neo-bg { background-color: #111827; }
        .neo-flat {
          background: #111827;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
          border-radius: 20px;
        }
        .neo-pressed {
          background: #111827;
          box-shadow: inset 5px 5px 10px 0 #0b0f19, inset -5px -5px 10px 0 #172135;
        }
        .neo-button {
          transition: all 0.2s ease;
        }
        .neo-button:active {
          box-shadow: inset 5px 5px 10px 0 #0b0f19, inset -5px -5px 10px 0 #172135;
        }
        .neo-accent-text {
          color: #60a5fa;
          text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);
        }
        .graph-line {
          filter: drop-shadow(0px 8px 6px rgba(96, 165, 250, 0.3));
        }
        .graph-line-2 {
          filter: drop-shadow(0px 8px 6px rgba(246, 173, 85, 0.3));
        }
        .data-row {
          border-bottom: 1px solid rgba(255,255,255,0.05);
        }
        .data-row:last-child {
          border-bottom: none;
        }
        @keyframes spin-slow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes spin-slower {
          from { transform: rotate(0deg); }
          to { transform: rotate(-360deg); }
        }
      `}</style>

      <div className="max-w-[1400px] mx-auto flex flex-col gap-6">
        
        {/* Header & Controls Area */}
        <div className="flex w-full mt-2">
            <div className="flex items-center gap-4 z-10 overflow-x-auto pb-2 custom-scrollbar w-full">
                <button 
                    onClick={() => setView('history-forecast')}
                    className="w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-full neo-button text-white hover:text-white transition-all border border-white/5 neo-flat"
                    title="Back to History & Forecast"
                >
                    <ArrowLeft size={18} />
                </button>
                <button 
                    onClick={() => setView('dashboard')}
                    className="w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-full neo-button text-white hover:text-white transition-all border border-white/5 neo-flat"
                    title="Go to Dashboard"
                >
                    <Home size={18} />
                </button>
                <div className="neo-flat p-2 px-4 flex items-center gap-4 border border-white/5 w-max rounded-full flex-shrink-0">
                    <span className="text-[10px] uppercase font-bold text-white tracking-widest hidden sm:inline">Primary</span>
                    <MonthSelector value={period1Month} onChange={setPeriod1Month} activeColor="#60a5fa" />
                    <select 
                        value={period1Year} 
                        onChange={e => setPeriod1Year(parseInt(e.target.value))}
                        className="neo-pressed bg-[#111827]"
                    >
                        {years.map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                </div>
                
                <button 
                    onClick={() => setIsComparing(!isComparing)}
                    className={`px-4 py-2 rounded-full font-bold text-xs transition-all neo-button border border-white/5 flex-shrink-0 ${isComparing ? 'neo-pressed text-orange-400' : 'neo-flat text-white hover:text-white'}`}
                >
                    {isComparing ? 'Comparing' : 'Compare'}
                </button>

                {isComparing && (
                    <div className="neo-flat p-2 px-4 flex items-center gap-4 border border-white/5 w-max rounded-full flex-shrink-0 animate-in fade-in slide-in-from-left-4 duration-300">
                    <span className="text-[10px] uppercase font-bold text-orange-500 tracking-widest hidden sm:inline">Compare</span>
                    <MonthSelector value={period2Month} onChange={setPeriod2Month} activeColor="#f6ad55" />
                    <select 
                        value={period2Year} 
                        onChange={e => setPeriod2Year(parseInt(e.target.value))}
                        className="neo-pressed bg-[#111827]"
                    >
                        {years.map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                    </div>
                )}
            </div>
        </div>

        {/* Top KPI Cards (Mimicking 4 primary blocks) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
           <MetricCard 
             title="Total Gross Revenue" 
             icon={<DollarSign size={18} className="text-blue-400" />}
             value={formatCurrency(p1.totalRevenue)}
             prevValue={formatCurrency(p2.totalRevenue)}
             change={calculateChange(p2.totalRevenue, p1.totalRevenue)}
             showComparison={isComparing}
           />
           <MetricCard 
             title="Total Participants" 
             icon={<Users size={18} className="text-green-400" />}
             value={formatNumber(p1.totalPax)}
             prevValue={formatNumber(p2.totalPax)}
             change={calculateChange(p2.totalPax, p1.totalPax)}
             showComparison={isComparing}
           />
           <MetricCard 
             title="Total Events" 
             icon={<Calendar size={18} className="text-orange-400" />}
             value={formatNumber(p1.eventCount)}
             prevValue={formatNumber(p2.eventCount)}
             change={calculateChange(p2.eventCount, p1.eventCount)}
             showComparison={isComparing}
           />
           <MetricCard 
             title="Avg Group Size" 
             icon={<Activity size={18} className="text-pink-400" />}
             value={formatNumber(p1.avgGroupSize)}
             prevValue={formatNumber(p2.avgGroupSize)}
             change={calculateChange(p2.avgGroupSize, p1.avgGroupSize)}
             showComparison={isComparing}
           />
        </div>

        {/* Detailed Breakdowns & Data Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left Column: Tables */}
            <div className="lg:col-span-8 flex flex-col gap-6">
                
                {/* Tables Container Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    
                    {/* Revenue Summary Table */}
                    <div className="neo-flat p-6 rounded-[24px] border border-white/5 flex flex-col">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-sm font-bold text-white uppercase tracking-widest drop-shadow-sm">Revenue Summary</h2>
                            <DollarSign size={16} className="text-white" />
                        </div>
                        <div className="flex-1 neo-pressed text-sm h-[320px] overflow-y-auto custom-scrollbar flex flex-col">
                            <div className="shrink-0">
                                <DataRow label="1. Total Events Revenue" value={formatCurrency(p1.baseRevenue)} isParent />
                                <DataRow label="a. Birthdays" value={formatCurrency(p1.revByEvent['Birthday'] || 0)} indent={1} />
                                <DataRow label="b. Corporate" value={formatCurrency(p1.revByEvent['Corporate'] || 0)} indent={1} />

                                <DataRow label="2. Add-ons Revenue" value={formatCurrency(p1.addonsRevenue)} isParent />
                                <DataRow label="3. Discounts" value={`-${formatCurrency(p1.discounts)}`} isParent valueColor="text-red-400" />
                                <div className="my-2 border-t border-white/10" />
                                <DataRow label="Total" value={formatCurrency(p1.totalRevenue)} isParent valueColor="text-blue-400" />
                            </div>

                            <div className="mt-8 pt-4 border-t border-white/5 shrink-0 flex items-center justify-center gap-4 overflow-x-auto custom-scrollbar pb-2">
                                <LiquidCapsule 
                                    label="Birthdays" 
                                    count={p1.revByEvent['Birthday'] || 0} 
                                    prevCount={p2.revByEvent['Birthday'] || 0}
                                    showComparison={isComparing}
                                    total={p1.baseRevenue || 0} 
                                    colorPair={['#00BA42', '#00BA42']} 
                                    icon={<Calendar size={16} className="text-white opacity-80" />} 
                                    formattedCount={formatCurrency(p1.revByEvent['Birthday'] || 0)}
                                    formatter={formatCurrency}
                                />
                                <LiquidCapsule 
                                    label="Corporate" 
                                    count={p1.revByEvent['Corporate'] || 0} 
                                    prevCount={p2.revByEvent['Corporate'] || 0}
                                    showComparison={isComparing}
                                    total={p1.baseRevenue || 0} 
                                    colorPair={['#2D27FF', '#2D27FF']} 
                                    icon={<Users size={16} className="text-white opacity-80" />} 
                                    formattedCount={formatCurrency(p1.revByEvent['Corporate'] || 0)}
                                    formatter={formatCurrency}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Events Summary Capsules */}
                    <div className="neo-flat p-6 rounded-[24px] border border-white/5 flex flex-col overflow-hidden">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-sm font-bold text-white uppercase tracking-widest drop-shadow-sm">Number of Events & Experiences</h2>
                            <Tag size={16} className="text-white" />
                        </div>
                        <div className="flex-1 flex flex-col gap-6 overflow-y-auto pb-4 custom-scrollbar items-center justify-center">
                            {/* Row 1: Events */}
                            <div className="flex gap-4 items-center justify-center w-full flex-wrap">
                                <LiquidCapsule label="Birthdays" count={p1.countByEvent['Birthday'] || 0} prevCount={p2.countByEvent['Birthday'] || 0} showComparison={isComparing} total={p1.eventCount} colorPair={['#00BA42', '#00BA42']} icon={<Calendar size={16} className="text-white opacity-80" />} />
                                <LiquidCapsule label="Corporate" count={p1.countByEvent['Corporate'] || 0} prevCount={p2.countByEvent['Corporate'] || 0} showComparison={isComparing} total={p1.eventCount} colorPair={['#2D27FF', '#2D27FF']} icon={<Users size={16} className="text-white opacity-80" />} />
                            </div>
                            
                            {/* Row 2: Main Exps */}
                            <div className="flex gap-4 items-center justify-center w-full flex-wrap">
                                <LiquidCapsule label="Chaos Karts" count={p1.countByExp?.['Chaos Karts'] || 0} prevCount={p2.countByExp?.['Chaos Karts'] || 0} showComparison={isComparing} total={p1.eventCount} colorPair={['#FF2CDF', '#0014FF']} icon={<Activity size={16} className="text-white opacity-80" />} />
                                <LiquidCapsule label="Pac-Man" count={p1.countByExp?.['Pac-Man Live'] || 0} prevCount={p2.countByExp?.['Pac-Man Live'] || 0} showComparison={isComparing} total={p1.eventCount} colorPair={['#FFE53B', '#00FFFF']} icon={<Activity size={16} className="text-white opacity-80" />} />
                            </div>
                            
                            {/* Row 3: Other Exps */}
                            <div className="flex gap-4 items-center justify-center w-full flex-wrap">
                                <LiquidCapsule label="Hyper Tag" count={p1.countByExp?.['Hyper Tag'] || 0} prevCount={p2.countByExp?.['Hyper Tag'] || 0} showComparison={isComparing} total={p1.eventCount} colorPair={['#00E1FD', '#FC007A']} icon={<Activity size={16} className="text-white opacity-80" />} />
                                <LiquidCapsule label="Both Exp" count={p1.countByExp?.['Both'] || 0} prevCount={p2.countByExp?.['Both'] || 0} showComparison={isComparing} total={p1.eventCount} colorPair={['#FF0A6C', '#2D27FF']} icon={<Activity size={16} className="text-white opacity-80" />} />
                            </div>
                        </div>
                    </div>

                </div>

            </div>

            {/* Right Column: Mini Stats and Radial */}
            <div className="lg:col-span-4 flex flex-col gap-6">
                
                <div className="grid grid-cols-2 gap-6">
                    <div className="neo-flat p-5 rounded-[24px] text-center flex flex-col items-center justify-center">
                        <span className="text-[10px] text-white font-bold uppercase tracking-widest leading-tight">Avg Price<br/>Per Pax</span>
                        <div className="mt-2 mb-1 w-full p-2.5 rounded-xl neo-pressed bg-[#111827] flex flex-col items-center justify-center">
                            <span className="text-2xl font-extrabold text-white drop-shadow-sm">{formatCurrency(p1.avgTicketPrice)}</span>
                            <InlineComparison show={isComparing} val1={p2.avgTicketPrice} val2={p1.avgTicketPrice} formatter={formatCurrency} />
                        </div>
                        <div className="flex gap-2 justify-center mt-2 text-[9px] w-full pt-1">
                            <div className="flex flex-col items-center flex-1 p-2 rounded-lg neo-pressed bg-[#111827]">
                                <span className="text-white uppercase font-bold tracking-wider opacity-70">Bday</span>
                                <span className="text-white font-bold mt-0.5 drop-shadow-sm">{formatCurrency(p1.paxByEvent['Birthday'] ? p1.baseRevByEvent['Birthday'] / p1.paxByEvent['Birthday'] : 0)}</span>
                                <InlineComparison show={isComparing} val1={p2.paxByEvent['Birthday'] ? p2.baseRevByEvent['Birthday'] / p2.paxByEvent['Birthday'] : 0} val2={p1.paxByEvent['Birthday'] ? p1.baseRevByEvent['Birthday'] / p1.paxByEvent['Birthday'] : 0} formatter={formatCurrency} />
                            </div>
                            <div className="flex flex-col items-center flex-1 p-2 rounded-lg neo-pressed bg-[#111827]">
                                <span className="text-white uppercase font-bold tracking-wider opacity-70">Corp</span>
                                <span className="text-white font-bold mt-0.5 drop-shadow-sm">{formatCurrency(p1.paxByEvent['Corporate'] ? p1.baseRevByEvent['Corporate'] / p1.paxByEvent['Corporate'] : 0)}</span>
                                <InlineComparison show={isComparing} val1={p2.paxByEvent['Corporate'] ? p2.baseRevByEvent['Corporate'] / p2.paxByEvent['Corporate'] : 0} val2={p1.paxByEvent['Corporate'] ? p1.baseRevByEvent['Corporate'] / p1.paxByEvent['Corporate'] : 0} formatter={formatCurrency} />
                            </div>
                        </div>
                    </div>
                    <div className="neo-flat p-5 rounded-[24px] text-center flex flex-col items-center justify-center">
                        <span className="text-[10px] text-white font-bold uppercase tracking-widest leading-tight">Average<br/>Group Size</span>
                        <div className="mt-2 mb-1 w-full p-2.5 rounded-xl neo-pressed bg-[#111827] flex flex-col items-center justify-center">
                            <span className="text-2xl font-extrabold text-white drop-shadow-sm">{Number(p1.avgGroupSize.toFixed(1))}</span>
                            <InlineComparison show={isComparing} val1={Number(p2.avgGroupSize.toFixed(1))} val2={Number(p1.avgGroupSize.toFixed(1))} formatter={(n: number) => Number(n.toFixed(1)).toString()} />
                        </div>
                        <div className="flex gap-2 justify-center mt-2 text-[9px] w-full pt-1">
                            <div className="flex flex-col items-center flex-1 p-2 rounded-lg neo-pressed bg-[#111827]">
                                <span className="text-white uppercase font-bold tracking-wider opacity-70">Bday</span>
                                <span className="text-white font-bold mt-0.5 drop-shadow-sm">{Number((p1.paxByEvent['Birthday'] ? p1.paxByEvent['Birthday'] / p1.countByEvent['Birthday'] : 0).toFixed(1))}</span>
                                <InlineComparison show={isComparing} val1={Number((p2.paxByEvent['Birthday'] ? p2.paxByEvent['Birthday'] / p2.countByEvent['Birthday'] : 0).toFixed(1))} val2={Number((p1.paxByEvent['Birthday'] ? p1.paxByEvent['Birthday'] / p1.countByEvent['Birthday'] : 0).toFixed(1))} formatter={(n: number) => Number(n.toFixed(1)).toString()} />
                            </div>
                            <div className="flex flex-col items-center flex-1 p-2 rounded-lg neo-pressed bg-[#111827]">
                                <span className="text-white uppercase font-bold tracking-wider opacity-70">Corp</span>
                                <span className="text-white font-bold mt-0.5 drop-shadow-sm">{Number((p1.paxByEvent['Corporate'] ? p1.paxByEvent['Corporate'] / p1.countByEvent['Corporate'] : 0).toFixed(1))}</span>
                                <InlineComparison show={isComparing} val1={Number((p2.paxByEvent['Corporate'] ? p2.paxByEvent['Corporate'] / p2.countByEvent['Corporate'] : 0).toFixed(1))} val2={Number((p1.paxByEvent['Corporate'] ? p1.paxByEvent['Corporate'] / p1.countByEvent['Corporate'] : 0).toFixed(1))} formatter={(n: number) => Number(n.toFixed(1)).toString()} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="neo-flat p-6 rounded-[24px] text-center">
                    <h2 className="text-sm font-bold text-white uppercase tracking-widest drop-shadow-sm mb-4">Total Revenue / Event</h2>
                    <div className="w-full max-w-[200px] mx-auto py-3 px-2 mb-4 rounded-2xl neo-pressed bg-[#111827] flex flex-col items-center justify-center">
                        <span className="text-3xl font-extrabold text-white drop-shadow-sm">{formatCurrency(p1.totalRevenue / (p1.eventCount || 1))}</span>
                        <InlineComparison show={isComparing} val1={p2.totalRevenue / (p2.eventCount || 1)} val2={p1.totalRevenue / (p1.eventCount || 1)} formatter={formatCurrency} />
                    </div>
                    <div className="flex gap-4 justify-center mt-2 pt-2">
                        <div className="flex flex-col items-center justify-center flex-1 p-3 rounded-xl neo-pressed bg-[#111827]">
                            <span className="text-white font-bold text-[10px] uppercase tracking-widest opacity-70">Birthdays</span>
                            <span className="text-white font-bold mt-1 text-lg drop-shadow-sm">{formatCurrency(p1.countByEvent['Birthday'] ? p1.revByEvent['Birthday'] / p1.countByEvent['Birthday'] : 0)}</span>
                            <InlineComparison show={isComparing} val1={p2.countByEvent['Birthday'] ? p2.revByEvent['Birthday'] / p2.countByEvent['Birthday'] : 0} val2={p1.countByEvent['Birthday'] ? p1.revByEvent['Birthday'] / p1.countByEvent['Birthday'] : 0} formatter={formatCurrency} />
                        </div>
                        <div className="flex flex-col items-center justify-center flex-1 p-3 rounded-xl neo-pressed bg-[#111827]">
                            <span className="text-white font-bold text-[10px] uppercase tracking-widest opacity-70">Corporate</span>
                            <span className="text-white font-bold mt-1 text-lg drop-shadow-sm">{formatCurrency(p1.countByEvent['Corporate'] ? p1.revByEvent['Corporate'] / p1.countByEvent['Corporate'] : 0)}</span>
                            <InlineComparison show={isComparing} val1={p2.countByEvent['Corporate'] ? p2.revByEvent['Corporate'] / p2.countByEvent['Corporate'] : 0} val2={p1.countByEvent['Corporate'] ? p1.revByEvent['Corporate'] / p1.countByEvent['Corporate'] : 0} formatter={formatCurrency} />
                        </div>
                    </div>
                </div>

            </div>
            
        </div>

        {/* New Insights Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
            <div className="neo-flat p-6 rounded-[24px] border border-white/5 flex flex-col h-[300px]">
                <h2 className="text-sm font-bold text-white uppercase tracking-widest drop-shadow-sm mb-4 border-b border-white/10 pb-3 flex justify-between">Add-ons Performance <Tag size={16} className="text-white" /></h2>
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 flex flex-col gap-2">
                    {Object.entries(p1.addonsSummary).filter(([_, data]) => data.qty > 0).sort((a,b) => b[1].rev - a[1].rev).map(([name, data]) => (
                        <div key={name} className="flex justify-between items-center text-sm mb-2 p-3 rounded-xl neo-pressed bg-[#111827]">
                            <span className="text-white">{name} <span className="text-[10px] neo-pressed rounded-full text-center px-1 w-[24px] inline-block">{data.qty}</span></span>
                            <span className="font-bold text-white drop-shadow-sm">{formatCurrency(data.rev)}</span>
                        </div>
                    ))}
                    {Object.values(p1.addonsSummary).every(d => d.qty === 0) && (
                        <div className="text-center text-white text-sm mt-10">No add-ons sold in this period.</div>
                    )}
                </div>
            </div>
            <div className="neo-flat p-6 rounded-[24px] border border-white/5 flex flex-col h-[300px]">
                <h2 className="text-sm font-bold text-white uppercase tracking-widest drop-shadow-sm mb-4 border-b border-white/10 pb-3 flex justify-between">Top Days <Calendar size={16} className="text-white" /></h2>
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 flex flex-col gap-2">
                    {Object.entries(p1.countByDay).filter(([_, count]) => count > 0).sort((a,b) => b[1] - a[1]).map(([day, count]) => (
                        <div key={day} className="flex justify-between items-center text-sm mb-2 p-3 rounded-xl neo-pressed bg-[#111827]">
                            <span className="text-white">{day}</span>
                            <span className="font-bold text-white drop-shadow-sm">{formatNumber(count)} events</span>
                        </div>
                    ))}
                    {Object.values(p1.countByDay).every(c => c === 0) && (
                        <div className="text-center text-white text-sm mt-10">No events in this period.</div>
                    )}
                </div>
            </div>
            <div className="neo-flat p-6 rounded-[24px] border border-white/5 flex flex-col h-[300px]">
                <h2 className="text-sm font-bold text-white uppercase tracking-widest drop-shadow-sm mb-4 border-b border-white/10 pb-3 flex justify-between">Top Times <Activity size={16} className="text-white" /></h2>
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 flex flex-col gap-2">
                    {Object.entries(p1.countByTime).filter(([_, count]) => count > 0).sort((a,b) => b[1] - a[1]).map(([time, count]) => (
                        <div key={time} className="flex justify-between items-center text-sm mb-2 p-3 rounded-xl neo-pressed bg-[#111827]">
                            <span className="text-white">{time}</span>
                            <span className="font-bold text-white drop-shadow-sm">{formatNumber(count)} events</span>
                        </div>
                    ))}
                    {Object.keys(p1.countByTime).length === 0 && (
                        <div className="text-center text-white text-sm mt-10">No times scheduled.</div>
                    )}
                </div>
            </div>
        </div>

      </div>
      </div>
    </div>
  );
};

// -- Mini Components --

const LiquidCapsule = ({ label, count, prevCount, showComparison, total, colorPair, icon, formattedCount, formatter }: any) => {
    const percent = total > 0 ? Math.round((count / total) * 100) : 0;
    const fillHeight = count > 0 ? Math.max(15, percent) : 0;

    return (
        <div className="flex flex-col items-center gap-2">
            <div className="relative w-24 h-48 shrink-0 rounded-[40px] bg-[#111827] flex flex-col justify-between items-center py-5 overflow-hidden border border-white/10">
                {/* Inset Shadow Overlay for Sunken Neumorphism effect */}
                <div className="absolute inset-0 rounded-[40px] pointer-events-none z-20" style={{ boxShadow: 'inset 5px 5px 10px 0 #0b0f19, inset -5px -5px 10px 0 #172135' }} />
                
                {/* Liquid Background */}
                <div 
                    className="absolute bottom-0 left-0 w-full transition-all duration-1000 ease-in-out z-0 overflow-hidden" 
                    style={{ height: `${fillHeight}%`, opacity: count > 0 ? 1 : 0 }}
                >
                    <div className="absolute top-0 left-0 w-full h-[300px]" style={{ background: `linear-gradient(to bottom, ${colorPair[0]}, ${colorPair[1]})` }} />
                    
                    {/* Waving elements at the surface */}
                    <div className="absolute top-[-105px] left-[-15px] w-[120px] h-[120px] rounded-[40%] bg-[#111827]" style={{ animation: "spin-slow 6s linear infinite" }} />
                    <div className="absolute top-[-110px] left-[-20px] w-[130px] h-[130px] rounded-[45%] bg-[#111827] opacity-60" style={{ animation: "spin-slower 4s linear infinite" }} />
                </div>

                <div className="z-10 flex flex-col items-center drop-shadow-[0_2px_2px_rgba(0,0,0,0.3)]">
                    <span className="text-xl font-extrabold text-white">{percent}%</span>
                </div>
                
                <div className="z-10 flex flex-col items-center text-center px-1 mt-auto drop-shadow-[0_2px_2px_rgba(0,0,0,0.3)] gap-1">
                    {icon}
                    <span className="text-[9px] font-bold text-white uppercase tracking-wider leading-tight">{label}</span>
                    <span className="text-[10px] font-mono text-white/80">{formattedCount ?? count}</span>
                </div>
            </div>
            {showComparison && prevCount !== undefined && (
                <InlineComparison show={showComparison} val1={prevCount} val2={count} formatter={formatter} />
            )}
        </div>
    );
};

const DataRow = ({ label, value, indent = 0, isParent = false, valueColor = 'text-white' }: any) => {
    return (
        <div className="data-row flex justify-between items-center mb-2 p-3 rounded-xl neo-pressed bg-[#111827]">
            <span className={`${isParent ? 'font-bold text-white' : 'text-white font-medium'} flex items-center gap-2`} style={{ paddingLeft: `${indent * 1.5}rem` }}>
                {label}
            </span>
            <span className={`font-mono font-bold text-xs drop-shadow-sm ${valueColor}`}>{value}</span>
        </div>
    )
}

const MonthSelector = ({ value, onChange, activeColor }: { value: number, onChange: (v: number) => void, activeColor: string }) => {
  const monthInitials = ['All','J','F','M','A','M','J','J','A','S','O','N','D'];
  return (
    <div className="flex items-center gap-0.5">
      {monthInitials.map((m, i) => {
        const val = i - 1; // All is -1
        const isActive = value === val;
        return (
          <button 
            key={i}
            onClick={() => onChange(val)}
            className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold transition-all ${isActive ? 'neo-flat border border-white/5' : 'text-white hover:text-white hover:bg-white/5'}`}
            style={{ color: isActive ? activeColor : undefined }}
          >
             {m}
          </button>
        )
      })}
    </div>
  )
};

const MetricCard = ({ title, icon, value, prevValue, change, showComparison }: any) => {
  const isPositive = change > 0;
  const isNegative = change < 0;
  
  let changeColor = 'text-white';
  if (isPositive) changeColor = 'text-green-400';
  if (isNegative) changeColor = 'text-red-400';

  const neoTextSunkenStyle = {
      color: '#ffffff',
      textShadow: '1px 1px 1px rgba(255, 255, 255, 0.15), -1px -1px 1px rgba(0, 0, 0, 0.8)'
  };
  
  const neoTextSunkenLargeStyle = {
      color: '#ffffff',
      textShadow: '1px 1px 2px rgba(255, 255, 255, 0.15), -1px -1px 2px rgba(0, 0, 0, 0.8)'
  };

  return (
    <div className="neo-flat p-5 rounded-[24px] flex flex-col relative overflow-hidden border border-white/5 transition-all">
       <div className={`absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center neo-pressed border border-white/20 opacity-80`}>
          {icon}
       </div>
       <h3 className="text-[10px] font-bold uppercase tracking-widest" style={neoTextSunkenStyle}>{title}</h3>
       <div className="mt-3 p-3 rounded-xl neo-pressed bg-[#111827] flex justify-center items-center gap-3 w-full">
          <span className="text-2xl font-extrabold drop-shadow-sm truncate" style={neoTextSunkenLargeStyle}>{value}</span>
       </div>
       
       <div className={`mt-3 flex items-center gap-2 overflow-hidden transition-all duration-300 ${showComparison ? 'opacity-100 h-6' : 'opacity-0 h-0'}`}>
          <div className={`flex items-center gap-1 text-[9px] font-bold px-2 py-1 rounded-full neo-pressed border border-white/20 ${changeColor}`}>
            {isPositive && <TrendingUp size={10} />}
            {isNegative && <TrendingDown size={10} />}
            {change === 0 && <Minus size={10} />}
            <span>{Math.abs(change || 0).toFixed(1)}%</span>
          </div>
          <span className="text-[10px] font-medium text-white line-clamp-1">vs {prevValue}</span>
       </div>
    </div>
  );
};

const InlineComparison = ({ show, val1, val2, formatter }: any) => {
  if (!show || val1 === undefined || val2 === undefined) return null;
  const calculateChange = (v1: number, v2: number) => {
    if (v1 === 0 && v2 === 0) return 0;
    if (v1 === 0) return 100;
    return ((v2 - v1) / v1) * 100;
  };

  const change = calculateChange(val1, val2);
  const isPositive = change > 0;
  const isNegative = change < 0;
  
  let changeColor = 'text-white';
  if (isPositive) changeColor = 'text-green-400';
  if (isNegative) changeColor = 'text-red-400';

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1.5 justify-center">
       <div className={`flex items-center gap-0.5 text-[8px] font-bold px-1.5 py-0.5 rounded-full neo-pressed border border-white/20 ${changeColor}`}>
         {isPositive && <TrendingUp size={8} />}
         {isNegative && <TrendingDown size={8} />}
         {change === 0 && <Minus size={8} />}
         <span>{Math.abs(change).toFixed(1)}%</span>
       </div>
       <span className="text-[8px] font-medium text-white/60 whitespace-nowrap">vs {formatter ? formatter(val1) : val1}</span>
    </div>
  );
};

const RadialProgress = ({ percent, label, color }: { percent: number, label: string, color: string }) => {
  const radius = 60;
  const circumference = 2 * Math.PI * radius;
  // Cap at 100% for display
  const displayPercent = Math.min(Math.max(percent, 0), 100);
  const offset = circumference - (displayPercent / 100) * circumference;
  
  return (
    <div className="relative flex items-center justify-center p-4 rounded-full neo-flat w-48 h-48 border border-white/5 mx-auto">
      <div className="absolute inset-2 rounded-full neo-pressed border border-white/20"></div>
      <svg className="absolute inset-0 w-full h-full transform -rotate-90" viewBox="0 0 150 150">
        <circle cx="75" cy="75" r={radius} fill="none" stroke="#111827" strokeWidth="12" style={{boxShadow: 'inset 2px 2px 5px rgba(0,0,0,0.5)'}} className="neo-pressed" />
        <circle 
          cx="75" cy="75" r={radius} fill="none" 
          stroke={color} strokeWidth="12" 
          strokeLinecap="round" 
          strokeDasharray={circumference} 
          strokeDashoffset={offset} 
          className="transition-all duration-1000" 
          style={{ filter: `drop-shadow(0px 0px 4px ${color})` }}
        />
      </svg>
      <div className="flex flex-col items-center justify-center z-10 w-24">
        <span className="text-2xl font-extrabold text-white min-w-max">{percent > 0 ? '+' : ''}{(percent || 0).toFixed(0)}%</span>
        <span className="text-[9px] text-white font-bold uppercase tracking-widest mt-1 text-center">{label}</span>
      </div>
    </div>
  );
};

