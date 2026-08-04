import React from "react";
import { Booking } from "../../types";
import { calculateAddonsPrice } from "../../store";
import { buildExtendedTimeline, calculateEventEndTime } from "../../lib/scheduling";
import { getExperienceDescription, safeText } from "../../lib/utils";

interface PrintableProposalProps {
  currentBooking: Booking;
  addons: any;
  finalPrice: number;
}

export const PrintableProposal: React.FC<PrintableProposalProps> = ({
  currentBooking,
  addons,
  finalPrice,
}) => {
  const calculatedEndTime = calculateEventEndTime(
    currentBooking?.timeline,
    currentBooking?.time,
    addons,
    currentBooking?.experience,
    currentBooking?.groupSize
  );

  const extendedTimeline = buildExtendedTimeline(
    currentBooking.timeline || [],
    addons,
    currentBooking.experience,
    currentBooking.groupSize
  );

  const timelineWithTimes = extendedTimeline.map((item, index) => {
    let currentTime = 0;
    let lastStartTime = 0;
    
    // We need to calculate start times for the timeline.
    // For simplicity, we can do the same calculation as EventFlow.
    // However, since we just need to display it sequentially, let's recalculate it.
    // Actually, EventFlow does it in a loop. Let's do a quick loop here.
    return item; // We will handle timing in the render loop.
  });

  let currentTime = 0;
  let lastStartTime = 0;
  const processedTimeline = extendedTimeline.map((item) => {
    const itemIsConcurrent = item.isConcurrent;
    let startTime = currentTime;
    if (itemIsConcurrent) {
      startTime = lastStartTime;
    } else {
      lastStartTime = currentTime;
    }
    
    if (!itemIsConcurrent) {
      currentTime += item.durationMinutes;
    } else {
      currentTime = Math.max(currentTime, startTime + item.durationMinutes);
    }
    return { ...item, startTime };
  });

  const addMinutes = (timeStr: string | undefined, minutes: number): string => {
    const effectiveTime = timeStr || '10:00';
    const parts = effectiveTime.split(':');
    if (parts.length < 2) return `+${minutes}m`;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (isNaN(h) || isNaN(m)) return `+${minutes}m`;
    const date = new Date();
    date.setHours(h, m, 0, 0);
    date.setMinutes(date.getMinutes() + minutes);
    return date.toLocaleTimeString('en-US', { 
      hour12: false, 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  const mobileFilteredTimeline = processedTimeline.filter(item => {
    const title = (item.title || "").toLowerCase();
    return !title.includes("buffer") && !title.includes("reset");
  });

  const mobileGroupedTimeline = React.useMemo(() => {
    const groups: { startTime: number, durationMinutes: number, items: any[] }[] = [];
    mobileFilteredTimeline.forEach(item => {
      let group = groups.find(g => g.startTime === item.startTime);
      if (!group) {
        group = { startTime: item.startTime, durationMinutes: item.durationMinutes, items: [] };
        groups.push(group);
      }
      group.items.push(item);
      if (item.durationMinutes > group.durationMinutes) {
        group.durationMinutes = item.durationMinutes;
      }
    });
    return groups.sort((a, b) => a.startTime - b.startTime);
  }, [mobileFilteredTimeline]);

  // Determine Inclusions text
  const getInclusions = () => {
    const list: string[] = [];
    const isCorporateOrSchool = ['Corporate', 'School'].includes(currentBooking.eventType);
    const isSchool = currentBooking.eventType === 'School';

    const isExcluded = (title: string) => currentBooking.proposalData?.excludedInclusions?.includes(title) ?? false;

    if (isCorporateOrSchool && currentBooking.corporatePackage === "Full") {
      if (['Chaos Karts', 'Both'].includes(currentBooking.experience) && !isExcluded("Karting Sessions")) list.push("Chaos Karts Racing");
      if (['Pac-Man Live', 'Both'].includes(currentBooking.experience) && !isExcluded("Pac-Man Live Experience")) list.push("Pac-Man the Live Experience");
      if (!isExcluded("Hyper Tag")) list.push("Hyper Tag");
      if (!isExcluded("Food & Beverage Package") && !isExcluded("Food Package")) list.push("Food & Beverage Package");
      if (!isSchool && !isExcluded("Corporate Room") && !isExcluded("Private Room (40 minutes)")) list.push("Corporate Room");
    } else if (isCorporateOrSchool && currentBooking.corporatePackage === "Games Only") {
      if (['Chaos Karts', 'Both'].includes(currentBooking.experience) && !isExcluded("Karting Sessions")) list.push("Chaos Karts Racing");
      if (['Pac-Man Live', 'Both'].includes(currentBooking.experience) && !isExcluded("Pac-Man Live Experience")) list.push("Pac-Man the Live Experience");
      if (!isExcluded("Hyper Tag")) list.push("Hyper Tag");
    } else {
      // Default (Birthday / Standard)
      const isPacMan = currentBooking.experience === "Pac-Man Live";
      const isHyperTagExp = currentBooking.experience === "Hyper Tag";
      if (!isHyperTagExp) {
        if (isPacMan && !isExcluded("Pac-Man Live Experience")) list.push("Pac-Man the Live Experience");
        if (!isPacMan && !isExcluded("Karting Sessions")) list.push("Chaos Karts Racing");
      }
      if (!isExcluded("Hyper Tag")) list.push("Hyper Tag");
      
      const isBirthday = currentBooking.eventType === "Birthday";
      if (!isExcluded("Food Package") && !isExcluded("Food & Beverage Package")) list.push(isBirthday ? "Food Package" : "Food & Beverage Package");
      if (!isExcluded("Private Room (40 minutes)") && !isExcluded("Corporate Room")) list.push(isBirthday ? "Private Room (40 minutes)" : "Corporate Room");
    }

    return list;
  };

  const inclusions = getInclusions();

  return (
    <div id="printable-proposal-container" className="bg-white text-black p-10 font-sans mx-auto" style={{ width: '800px', minHeight: '1122px' }}>
      {/* Header */}
      <div className="flex justify-between items-center border-b-2 border-gray-200 pb-6 mb-8">
        <div>
          <h1 className="text-3xl font-bold uppercase tracking-widest text-gray-900">
            {currentBooking.status === "confirmed"
              ? "Booking Details"
              : currentBooking.status === "declined"
                ? "Booking Declined"
                : currentBooking.status === "cancelled"
                  ? "Booking Canceled"
                  : "Booking Proposal"}
          </h1>
          <p className="text-gray-500 mt-1">Generated on {new Date().toLocaleDateString()}</p>
        </div>
        <div className="text-right">
          <img src="/assets/ag_logo_black.png" alt="Active Games" className="h-12 object-contain ml-auto" onError={(e) => e.currentTarget.style.display = 'none'} />
        </div>
      </div>

      {/* Grid Content */}
      <div className="grid grid-cols-2 gap-10 mb-8">
        {/* Left Column */}
        <div>
          <div className="mb-6">
            <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-3 border-b border-gray-100 pb-1">Booking Info</h2>
            <div className="mb-2">
              <span className="text-gray-500 text-xs uppercase font-bold mr-2">Booking ID:</span>
              <span className="font-mono font-bold text-gray-900">#{currentBooking.id.toUpperCase()}</span>
            </div>
            <div className="mb-2">
              <span className="text-gray-500 text-xs uppercase font-bold mr-2">Event Date:</span>
              <span className="font-bold text-gray-900">{new Date(currentBooking.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span>
            </div>
            <div className="mb-2">
              <span className="text-gray-500 text-xs uppercase font-bold mr-2">Time:</span>
              <span className="font-bold text-gray-900">{currentBooking.time} {calculatedEndTime ? `- ${calculatedEndTime}` : ""}</span>
            </div>
          </div>

          <div className="mb-6">
            <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-3 border-b border-gray-100 pb-1">Client Contact</h2>
            <p className="font-bold text-lg text-gray-900">{currentBooking.customer.name}</p>
            <p className="text-gray-600">{currentBooking.customer.email}</p>
            <p className="text-gray-600">{currentBooking.customer.telephone}</p>
          </div>

          {currentBooking.eventType === "Corporate" && currentBooking.companyName && (
            <div className="mb-6">
              <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-3 border-b border-gray-100 pb-1">Company Details</h2>
              <p className="font-bold text-gray-900">{currentBooking.companyName}</p>
              {currentBooking.companyAddress && <p className="text-gray-600 text-sm">{currentBooking.companyAddress}</p>}
              {currentBooking.trnNumber && <p className="text-gray-600 text-sm">TRN: {currentBooking.trnNumber}</p>}
            </div>
          )}

          {currentBooking.eventType === "Birthday" && currentBooking.celebrantName && (
            <div className="mb-6">
              <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-3 border-b border-gray-100 pb-1">Celebrant Info</h2>
              <p className="font-bold text-gray-900">{currentBooking.celebrantName}</p>
              <p className="text-gray-600 text-sm">Turning {currentBooking.celebrantAge} • {currentBooking.celebrantGender}</p>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div>
          <div className="mb-6">
            <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-3 border-b border-gray-100 pb-1">Package Summary</h2>
            <p className="font-bold text-xl text-gray-900 mb-1">{currentBooking.experience === "Both" ? "Chaos Karts + Pac-Man Live" : currentBooking.experience}</p>
            <p className="text-gray-600 font-medium mb-4">{currentBooking.groupSize} Players</p>
            
            <h3 className="text-xs uppercase font-bold text-gray-500 tracking-wider mb-2">Inclusions:</h3>
            <ul className="list-disc pl-5 text-gray-800 space-y-1">
              {inclusions.map((inc, i) => (
                <li key={i} className="font-medium">{inc}</li>
              ))}
            </ul>
          </div>

          {/* Render selected addons if any */}
          {Object.entries(addons).some(([key, val]) => (typeof val === 'number' && val > 0) || (typeof val === 'string' && val.length > 0)) && (
            <div className="mb-6">
              <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-3 border-b border-gray-100 pb-1">Selected Add-ons</h2>
              <ul className="list-disc pl-5 text-gray-800 space-y-1">
                {addons.extraRace > 0 && <li>Extra Race Sessions: {addons.extraRace}</li>}
                {addons.goodieBags > 0 && <li>Goodie Bags: {addons.goodieBags}</li>}
                {addons.photographer > 0 && <li>Photographer (Hours): {addons.photographer}</li>}
                {addons.hyperTagSession > 0 && <li>Hyper Tag Sessions: {addons.hyperTagSession}</li>}
                {addons.pizzaPlatter > 0 && <li>Pizza Platters: {addons.pizzaPlatter}</li>}
                {addons.nachosPlatter > 0 && <li>Nachos Platters: {addons.nachosPlatter}</li>}
                {addons.wingsPlatter > 0 && <li>Wings Platters: {addons.wingsPlatter}</li>}
                {addons.extraMeal > 0 && <li>Extra Meals: {addons.extraMeal}</li>}
                {addons.vrAndFood > 0 && <li>VR + Food Packages: {addons.vrAndFood}</li>}
                {addons.themedDecoration && <li>Theme: {addons.themedDecoration}</li>}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Requests & Notes */}
      {(currentBooking.specialNotes || (currentBooking.eventType === 'Corporate' && currentBooking.corporateNotes)) && (
        <div className="mb-8 p-4 bg-gray-50 rounded-lg border border-gray-200">
          <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-2">Requests & Notes</h2>
          {currentBooking.specialNotes && (
            <p className="text-gray-800 whitespace-pre-wrap text-sm mb-2">{safeText(currentBooking.specialNotes)}</p>
          )}
          {currentBooking.eventType === 'Corporate' && currentBooking.corporateNotes && (
            <div>
              <p className="text-gray-500 text-xs font-bold uppercase mb-1">Corporate Notes:</p>
              <p className="text-gray-800 whitespace-pre-wrap text-sm">{safeText(currentBooking.corporateNotes)}</p>
            </div>
          )}
        </div>
      )}

      {/* Timeline */}
      {mobileGroupedTimeline.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm uppercase font-bold text-gray-500 tracking-wider mb-4 border-b border-gray-100 pb-1">Event Flow</h2>
          <div className="space-y-4">
            {mobileGroupedTimeline.map((group, index) => (
              <div key={index} className="flex gap-4">
                <div className="w-32 text-gray-500 font-bold text-sm shrink-0 pt-0.5">
                  {addMinutes(currentBooking.time, group.startTime)} - {addMinutes(currentBooking.time, group.startTime + group.durationMinutes)}
                </div>
                <div className="flex-1 pb-4 border-b border-gray-100 last:border-0">
                  {group.items.map((item, i) => (
                    <div key={i} className="mb-2 last:mb-0">
                      <p className="font-bold text-gray-900 uppercase">
                        {item.title === 'Hyper Tag Gaming' ? 'Hyper Tag VR' : item.title}
                      </p>
                      {item.description && (
                        <p className="text-gray-500 text-xs">{item.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Total Cost */}
      <div className="mt-10 pt-6 border-t-2 border-gray-200 flex justify-between items-center pagebreak-avoid">
        <h2 className="text-2xl font-bold uppercase tracking-wider text-gray-900">Total Cost</h2>
        <p className="text-3xl font-bold text-gray-900 whitespace-nowrap shrink-0 text-right min-w-max">AED {finalPrice.toLocaleString()}</p>
      </div>
      
      {/* Footer */}
      <div className="mt-12 text-center text-gray-400 text-xs pt-4 border-t border-gray-100">
        <p>Active Games LLC • Dubai, UAE</p>
        <p>Generated via Active Games Dashboard</p>
      </div>
    </div>
  );
};
