import React, { useState, useMemo } from "react";
import { authFetch } from "../lib/authFetch";
import { useStore, calculateAddonsPrice } from "../store";
import {
  buildExtendedTimeline,
  calculateEventEndTime,
} from "../lib/scheduling";
import { generateTimelineItems } from "../lib/timelineHelper";

import { Button } from "./ui/Button";
import { NoiseBackground } from "./ui/noise-background";
import { EventFlow } from "./EventFlow";

import { SparklesCore } from "./ui/sparkles";
import {
  sendProposalEmail,
  sendConfirmationEmail,
  sendCancellationEmail,
} from "../services/email";
import {
  CheckCircle,
  Clock,
  Calendar,
  Users,
  ArrowLeft,
  Utensils,
  PartyPopper,
  Gamepad2,
  Activity,
  Trophy,
  Gift,
  CalendarCheck,
  Edit,
  Briefcase,
  XCircle,
  AlertCircle,
  AlertTriangle,
  Home,
  X,
  Send,
  Split,
  PlusCircle,
  RefreshCw,
  Eye,
  Lock,
  Download,
} from "lucide-react";
import html2pdf from "html2pdf.js";
import { GoKartIcon, VRHeadsetIcon } from "./ui/CustomIcons";
import { motion } from "framer-motion";
import { getExperienceDescription, safeText } from "../lib/utils";
import { ThemeDropdown } from "./ThemeDropdown";
import { ProposalHeader } from "./proposal/ProposalHeader";
import { ProposalInclusions } from "./proposal/ProposalInclusions";
import { ProposalAddons } from "./proposal/ProposalAddons";
import { ProposalActions } from "./proposal/ProposalActions";
import { ProposalModals } from "./proposal/ProposalModals";
import { PrintableProposal } from "./proposal/PrintableProposal";

export const ProposalView: React.FC = () => {
  const currentBooking = useStore(state => state.currentBooking);
  const resetBooking = useStore(state => state.resetBooking);
  const goBack = useStore(state => state.goBack);
  const generateTimeline = useStore(state => state.generateTimeline);
  const setModalOpen = useStore(state => state.setModalOpen);
  const confirmBooking = useStore(state => state.confirmBooking);
  const declineBooking = useStore(state => state.declineBooking);
  const cancelBooking = useStore(state => state.cancelBooking);
  const updateExcludedInclusions = useStore(state => state.updateExcludedInclusions);
  const reinstateBooking = useStore(state => state.reinstateBooking);
  const markProposalSent = useStore(state => state.markProposalSent);
  const setView = useStore(state => state.setView);
  const saveProposalData = useStore(state => state.saveProposalData);
  const confirmBookingAddons = useStore(state => state.confirmBookingAddons);
  const rejectBookingAddons = useStore(state => state.rejectBookingAddons);
  const syncBookingAddons = useStore(state => state.syncBookingAddons);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isDeclineModalOpen, setIsDeclineModalOpen] = useState(false);
  const [declineType, setDeclineType] = useState<"decline" | "cancel">(
    "decline",
  );
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [declineReason, setDeclineReason] = useState<string>("");
  const [declineFeedback, setDeclineFeedback] = useState<string>("");
  const [openPlatterPopup, setOpenPlatterPopup] = useState<string | null>(null);

  const platterInclusions: Record<string, string[]> = {
    pizzaPlatter: [
      "1 Margherita Pizza",
      "1 Pepperoni Pizza",
      "1 Chicken BBQ Pizza",
      "10 Chicken Wings",
      "2x French Fries Portion",
    ],
    nachosPlatter: [
      "3x Nachos Portions",
      "10 Chicken Wings",
      "10 Mozzarella Sticks",
      "10 Chicken Strips",
      "2x French Fries Portion",
    ],
    wingsPlatter: [
      "15 Chicken Strips",
      "20 Mozzarella Sticks",
      "10 Chicken Wings",
      "5x Popcorn Cups",
    ],
  };

  const [addons, setAddons] = useState(() => {
    const saved =
      currentBooking?.proposalData?.addons || currentBooking?.addons;
    return saved
      ? { ...saved }
      : {
          extraRace: 0,
          goodieBags: 0,
          photographer: 0,
          pizzaPlatter: 0,
          nachosPlatter: 0,
          wingsPlatter: 0,
          themedDecoration: "",
          hyperTagSession: 0,
          extraMeal: 0,
          vrAndFood: 0,
        };
  });

  const updateAddon = (key: keyof typeof addons, delta: number) => {
    setAddons((prev) => {
      const currentVal = prev?.[key];
      const numericVal = typeof currentVal === "number" ? currentVal : 0;
      return { ...prev, [key]: Math.max(0, numericVal + delta) };
    });
  };

  const setAddonDirectly = (
    key: keyof typeof addons,
    value: string | number,
  ) => {
    if (typeof value === "string" && key !== "themedDecoration") {
      const num = parseInt(value, 10);
      setAddons((prev) => ({
        ...prev,
        [key]: isNaN(num) ? 0 : Math.max(0, num),
      }));
    } else {
      setAddons((prev) => ({ ...prev, [key]: value }));
    }
  };

  React.useEffect(() => {
    if (!currentBooking) return;
    const timer = setTimeout(() => {
      syncBookingAddons(currentBooking.id, addons);
    }, 300);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addons]);

  const calculatedEndTime = useMemo(() => {
    return calculateEventEndTime(
      currentBooking?.timeline,
      currentBooking?.time,
      addons,
      currentBooking?.experience,
      currentBooking?.groupSize
    );
  }, [currentBooking?.timeline, currentBooking?.time, currentBooking?.experience, currentBooking?.groupSize, addons]);

  if (!currentBooking) return null;

  const calculateTotalPrice = () => {
    const basePrice = Number(currentBooking.totalPrice) || 0;
    const addonsPrice = calculateAddonsPrice(currentBooking, addons);
    const totalDiscounts = (currentBooking.transactions || [])
      .filter((tx: any) => tx.type === 'discount')
      .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0);
    return Math.max(0, basePrice + addonsPrice - totalDiscounts);
  };
  const finalPrice = calculateTotalPrice();

  const handleConfirm = async () => {
    confirmBooking(currentBooking.id);
    generateTimeline(currentBooking.id); // Generate timeline immediately upon confirmation
    // Confirmation email is sent automatically by the store's confirmBooking action
    setView("timeline"); // Navigate to timeline
  };

  const handleSubmitDecline = () => {
    if (!declineReason) return;
    if (declineType === "cancel") {
      cancelBooking(currentBooking.id, declineReason, declineFeedback);
      sendCancellationEmail(currentBooking)
        .then((cancellationHtml) => {
          authFetch("/api/send-proposal", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              to: currentBooking.customer.email,
              subject: "Booking Cancelled - Active Games",
              htmlContent: cancellationHtml,
            }),
          }).catch(console.error);
        })
        .catch(console.error);
    } else {
      declineBooking(currentBooking.id, declineReason, declineFeedback);
    }
    setIsDeclineModalOpen(false);

    // Only go back to dashboard if it was a new decline action (from inquiry).
    // If editing an existing declined booking, stay on page to see updates.
    if (currentBooking.status === "inquiry") {
      resetBooking();
      goBack();
    }
  };

  const openDeclineModal = () => {
    setDeclineReason(currentBooking.declineReason || "");
    setDeclineFeedback(currentBooking.declineFeedback || "");
    setIsDeclineModalOpen(true);
  };

  const renderGanttChart = () => {
    if (!currentBooking.timeline || currentBooking.timeline.length === 0) {
      return (
        <div className="bg-gray-900/40 border border-dashed border-gray-800 rounded-xl p-8 text-center">
          <Clock className="text-gray-600 mx-auto mb-3" size={32} />
          <p className="text-gray-500 text-sm">Timeline not generated yet.</p>
          <Button
            variant="outline"
            className="mt-4 h-8 px-4 text-xs"
            onClick={() => generateTimeline(currentBooking.id)}
          >
            Generate Event Flow
          </Button>
        </div>
      );
    }

    // Combine base timeline with addons using shared utility
    const extendedTimeline = buildExtendedTimeline(
      currentBooking.timeline,
      addons,
      currentBooking.experience,
      currentBooking.groupSize
    );

    return (
      <EventFlow
        timeline={extendedTimeline}
        time={currentBooking.time}
        minimal
        onEditTimeline={() => setView("timeline")}
        booking={currentBooking}
      />
    );
  };


  const MainContent = (
    <div className="w-full flex-1 relative bg-neon-dark bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-gray-900 via-[#0a0a12] to-[#0a0a12]">
      <div className="w-full absolute inset-0 h-full pointer-events-none">
        <SparklesCore
          id="tsparticlesproposalbg"
          background="transparent"
          minSize={0.6}
          maxSize={1.4}
          particleDensity={300}
          className="w-full h-full"
          particleColor="#FFFFFF"
        />
      </div>
      <div className="w-full h-full flex flex-col items-center justify-start p-4 md:p-10 min-h-max relative z-10">
        <ProposalModals
          currentBooking={currentBooking}
          isDeclineModalOpen={isDeclineModalOpen}
          setIsDeclineModalOpen={setIsDeclineModalOpen}
          declineReason={declineReason}
          setDeclineReason={setDeclineReason}
          declineFeedback={declineFeedback}
          setDeclineFeedback={setDeclineFeedback}
          handleSubmitDecline={handleSubmitDecline}
        />

        <div className="absolute left-[-9999px] top-[-9999px] overflow-hidden pointer-events-none">
          <PrintableProposal
            currentBooking={currentBooking}
            addons={addons}
            finalPrice={finalPrice}
          />
        </div>

        <div
          id="proposal-content"
          className="max-w-[1165px] w-full mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500 py-12 relative z-10"
          style={{ zoom: 0.75 }}
        >
          {/* Main Ticket / Proposal */}
          <div className="space-y-6">
            <NoiseBackground
              containerClassName="w-full p-[2px] rounded-[24px]"
              gradientColors={["#00f3ff", "#ff00ff", "#bc13fe"]}
              className="rounded-[22px] max-w-full w-full bg-[#0B0C10] overflow-hidden shadow-2xl relative p-0 m-0 border-0"
            >
              <div className="py-2 px-8 w-full flex-row items-start justify-between bg-transparent dark:bg-transparent min-h-0 h-auto border-b border-gray-800/50">
                <div className="flex justify-between items-start mb-6 mt-4 w-full relative z-10">
                  <div className="relative w-fit flex flex-col items-center">
                    <h1 className="text-white text-[38px] font-display font-bold tracking-wide leading-none uppercase mb-2 relative z-20 whitespace-nowrap">
                      {currentBooking.status === "confirmed"
                        ? "Booking Details"
                        : currentBooking.status === "declined"
                          ? "Booking Declined"
                          : currentBooking.status === "cancelled"
                            ? "Booking Canceled"
                            : "Your Proposal is Ready!"}
                    </h1>

                    {/* Sparkles line */}
                    <div className="w-[120%] max-w-lg h-12 relative left-1/2 -translate-x-1/2">
                      <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-cyan-400 to-transparent h-[2px] w-full blur-sm" />
                      <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-fuchsia-500 to-transparent h-px w-full" />

                      <SparklesCore
                        id="sparkles-dashboard-proposal"
                        background="transparent"
                        minSize={0.4}
                        maxSize={1.2}
                        particleDensity={300}
                        className="w-full h-full absolute inset-0"
                        particleColor="#00E5FF"
                      />

                      {/* Fade out edges */}
                      <div className="absolute inset-0 w-full h-full bg-[#1A1C23]/0 [mask-image:radial-gradient(150px_30px_at_top,transparent_20%,white)]" />
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-3">
                    <div
                      className={`px-4 py-1.5 rounded-full text-sm font-bold flex items-center gap-2 border ${
                        currentBooking.status === "confirmed"
                          ? "bg-green-500/10 text-green-400 border-green-500/20"
                          : currentBooking.status === "declined"
                            ? "bg-red-500/10 text-red-400 border-red-500/20"
                            : currentBooking.status === "cancelled"
                              ? "bg-gray-500/10 text-gray-400 border-gray-500/20"
                              : currentBooking.status === "proposal sent"
                                ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                                : "bg-[#1A1810] text-[#FFD700] border-[#FFD700]/20"
                      }`}
                    >
                      {currentBooking.status === "confirmed" && (
                        <CheckCircle size={16} />
                      )}
                      {currentBooking.status === "declined" && (
                        <XCircle size={16} />
                      )}
                      {currentBooking.status === "cancelled" && (
                        <XCircle size={16} />
                      )}
                      {currentBooking.status === "proposal sent" && (
                        <Send size={16} />
                      )}
                      {currentBooking.status === "inquiry" && (
                        <AlertCircle size={16} />
                      )}

                      {currentBooking.status === "confirmed"
                        ? "CONFIRMED"
                        : currentBooking.status === "declined"
                          ? "DECLINED"
                          : currentBooking.status === "cancelled"
                            ? "CANCELED"
                            : currentBooking.status === "proposal sent"
                              ? "PROPOSAL SENT"
                              : "INQUIRY"}
                    </div>
                    <div className="flex items-center gap-3">
                      <Button
                        variant="outline"
                        onClick={() => {
                          resetBooking();
                          setView("dashboard");
                        }}
                        className="text-sm px-4 py-2 h-auto text-gray-400 border-gray-700 hover:text-white hover:bg-gray-800 font-bold rounded-md bg-gray-900/50 backdrop-blur-sm shadow-sm"
                      >
                        <Home size={16} className="mr-2" /> Dashboard
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setModalOpen(true)}
                        className="text-sm px-4 py-2 h-auto text-white border-white hover:bg-white/10 font-bold rounded-md bg-transparent backdrop-blur-sm shadow-sm shadow-white/10"
                      >
                        <Edit size={16} className="mr-2" /> Edit Details
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Grid Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 px-6">
                {/* Client Information */}
                <div className="bg-[#11131A] rounded-[22px] p-5 h-full w-full break-inside-avoid">
                  <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest mb-4">
                    BOOKING DETAILS
                  </p>

                  <div className="space-y-4">
                    {/* Booking ID and Event Date & Time */}
                    <div>
                      <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest flex items-center gap-2 mb-2">
                        <Calendar size={12} className="text-[#00E5FF]" />{" "}
                        BOOKING ID
                      </p>
                      <p className="text-[#00E5FF] font-mono text-xl tracking-widest drop-shadow-md pb-4 pt-1">
                        #{currentBooking.id.toUpperCase()}
                      </p>

                      <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest flex items-center gap-2 mb-2">
                        <Calendar size={12} className="text-[#00E5FF]" /> EVENT
                        DATE
                      </p>
                      <p className="text-white font-bold text-lg">
                        {new Date(currentBooking.date).toLocaleDateString(
                          "en-US",
                          {
                            weekday: "long",
                            month: "long",
                            day: "numeric",
                            year: "numeric",
                          },
                        )}
                      </p>

                      <div className="mt-4">
                        <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest flex items-center gap-2 mb-2">
                          <Clock size={12} className="text-[#FF00FF]" /> START
                          TIME
                        </p>
                        <p className="text-white font-bold text-lg">
                          {currentBooking.time}
                          {calculatedEndTime ? ` - ${calculatedEndTime}` : ""}
                        </p>
                        <div className="bg-[#FF00FF]/5 border border-[#FF00FF]/20 px-3 py-1.5 rounded-lg flex items-center w-fit mt-3">
                          <p className="text-[#FF00FF] text-[10px] font-bold tracking-widest uppercase">
                            Arrival Recommended 15m Prior
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Divider */}
                    <div className="h-px w-full bg-gray-800/50" />

                    {/* Primary Contact */}
                    <div>
                      <p className="text-gray-500 text-[13px] font-bold tracking-widest mb-2">
                        PRIMARY CONTACT
                      </p>
                      <p className="text-white font-bold text-xl mb-3">
                        {currentBooking.customer.name}
                      </p>
                      <div className="flex flex-col gap-2">
                        <p className="text-gray-400 text-sm flex items-center gap-2">
                          <Send size={14} className="text-gray-600" />{" "}
                          {currentBooking.customer.email}
                        </p>
                        <p className="text-gray-400 text-sm flex items-center gap-2">
                          <Activity size={14} className="text-gray-600" />{" "}
                          {currentBooking.customer.telephone}
                        </p>
                      </div>
                    </div>

                    {/* Divider */}
                    <div className="h-px w-full bg-gray-800/50" />

                    {/* Context Specific Details */}
                    {currentBooking.eventType === "Corporate" &&
                      currentBooking.companyName && (
                        <div>
                          <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest flex items-center gap-2 mb-2">
                            <Briefcase size={12} className="text-gray-600" />{" "}
                            COMPANY
                          </p>
                          <p className="text-neon-pink font-bold text-lg mb-1">
                            {currentBooking.companyName}
                          </p>
                          {currentBooking.companyAddress && (
                            <p className="text-gray-400 text-sm mb-1">
                              {currentBooking.companyAddress}
                            </p>
                          )}
                          {currentBooking.trnNumber && (
                            <p className="text-gray-400 text-sm">
                              TRN: {currentBooking.trnNumber}
                            </p>
                          )}
                        </div>
                      )}

                    {currentBooking.eventType === "Birthday" &&
                      currentBooking.celebrantName && (
                        <div>
                          <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest flex items-center gap-2 mb-2">
                            <PartyPopper size={12} className="text-gray-600" />{" "}
                            CELEBRANT
                          </p>
                          <p className="text-neon-pink font-bold text-lg mb-2">
                            {currentBooking.celebrantName}
                          </p>
                          <div className="flex gap-4">
                            {currentBooking.celebrantAge && (
                              <p className="text-gray-400 text-sm">
                                Turning {currentBooking.celebrantAge}
                              </p>
                            )}
                            {currentBooking.celebrantGender && (
                              <p className="text-gray-400 text-sm">
                                {currentBooking.celebrantGender}
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                    {currentBooking.eventType === "Venue Book Out" &&
                      currentBooking.venueBookingName && (
                        <div>
                          <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest flex items-center gap-2 mb-2">
                            <CalendarCheck
                              size={12}
                              className="text-gray-600"
                            />{" "}
                            VENUE BOOKING
                          </p>
                          <p className="text-neon-pink font-bold text-lg mb-2">
                            {currentBooking.venueBookingName}
                          </p>
                          <p className="text-gray-400 text-sm">
                            {currentBooking.venueBookingType} Event
                          </p>
                        </div>
                      )}
                  </div>
                </div>

                {/* Selected Experience */}
                <div className="bg-[#11131A] rounded-[22px] p-5 h-full flex flex-col w-full break-inside-avoid">
                  <div className="flex-1">
                    <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest mb-2">
                      PACKAGE DETAILS
                    </p>
                    <div className="mb-1">
                      {currentBooking.experience === "Chaos Karts" ? (
                        <img
                          src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png"
                          alt="Chaos Karts"
                          className="h-[69px] w-auto object-contain"
                        />
                      ) : currentBooking.experience === "Pac-Man Live" ? (
                        <img
                          src="/assets/pacman-logo-front.png"
                          alt="Pac-Man Live"
                          className="h-[108px] w-auto object-contain"
                        />
                      ) : currentBooking.experience === "Hyper Tag" ? (
                        <img
                          src="/assets/hypert.png"
                          alt="Hyper Tag"
                          className="h-[169px] w-auto object-contain"
                        />
                      ) : (
                        <p className="text-neon-pink font-display font-bold text-3xl leading-none tracking-wide">
                          {currentBooking.experience === "Both"
                            ? "Chaos Karts +\nPac-Man Live"
                            : currentBooking.experience}
                        </p>
                      )}
                    </div>
                    <p className="text-gray-400 text-sm flex items-center gap-2 mb-2">
                      <Users size={16} className="text-gray-400" />{" "}
                      {currentBooking.groupSize} Players
                    </p>

                    <div className="bg-transparent border-t border-gray-800/50 pt-4 mt-6">
                      <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest mb-3 flex items-center gap-2">
                        <Gift size={12} className="text-gray-600" /> Package
                        Inclusions
                      </p>
                      <ProposalInclusions 
                        currentBooking={currentBooking} 
                        onToggleInclusion={(title) => {
                          const current = currentBooking.proposalData?.excludedInclusions || [];
                          const updated = current.includes(title)
                            ? current.filter(t => t !== title)
                            : [...current, title];
                          updateExcludedInclusions(currentBooking.id, updated);
                          generateTimeline(currentBooking.id, true);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <ProposalAddons
                currentBooking={currentBooking}
                addons={addons}
                updateAddon={updateAddon}
                setAddonDirectly={setAddonDirectly}
                setAddons={setAddons}
                confirmBookingAddons={confirmBookingAddons}
                rejectBookingAddons={rejectBookingAddons}
              />

              {/* Requests & Notes Section */}
              {(currentBooking.specialNotes || (currentBooking.eventType === 'Corporate' && currentBooking.corporateNotes)) && (
                <div className="px-6 mb-8 break-inside-avoid">
                  <div className="bg-[#11131A] rounded-[22px] p-6 w-full shadow-2xl relative overflow-hidden">
                    <div className="mb-4">
                      <p className="text-gray-500 text-[13px] uppercase font-bold tracking-widest flex items-center gap-2">
                        <AlertCircle size={14} className="text-[#00E5FF]" /> REQUESTS & NOTES
                      </p>
                    </div>
                    <div className="text-gray-300 text-sm whitespace-pre-wrap leading-relaxed space-y-4">
                      {currentBooking.specialNotes && (
                        <div>{safeText(currentBooking.specialNotes)}</div>
                      )}
                      {currentBooking.eventType === 'Corporate' && currentBooking.corporateNotes && (
                        <div>
                          <p className="text-gray-500 text-xs uppercase font-bold mb-1">Corporate Notes:</p>
                          <div>{safeText(currentBooking.corporateNotes)}</div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Event Flow Section (Gantt Chart) */}
              <div className="px-6 mb-8 mt-4 break-inside-avoid">{renderGanttChart()}</div>

              {/* Decline Info Section */}
              {currentBooking.status === "declined" && (
                <div className="mx-6 bg-red-900/20 p-6 rounded-xl border border-red-500/30 mb-8 animate-in fade-in zoom-in-95 duration-300">
                  <h3 className="text-red-400 font-display font-bold text-sm uppercase tracking-wider mb-2 flex items-center gap-2">
                    <AlertTriangle size={16} /> Booking Declined
                  </h3>
                  <p className="text-gray-300 text-sm mb-1">
                    <span className="text-gray-500">Reason:</span>{" "}
                    {safeText(currentBooking.declineReason)}
                  </p>
                  {currentBooking.declineFeedback && (
                    <p className="text-gray-300 text-sm">
                      <span className="text-gray-500">Feedback:</span>{" "}
                      {safeText(currentBooking.declineFeedback)}
                    </p>
                  )}
                </div>
              )}

              {/* Total - Hide for Inquiry based on mockup */}
              {currentBooking.status !== "inquiry" && (
                <div className="px-6 break-inside-avoid">
                  <div className="border-t border-dashed border-gray-700 pt-6 flex justify-between items-end mb-8">
                    <div>
                      <p className="text-white font-display font-bold text-4xl uppercase tracking-wider">
                        Total Cost
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-4xl font-display font-bold text-white">
                        AED {finalPrice}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div id="proposal-actions" className="bg-[#0B0C10] p-6 flex flex-wrap gap-4 justify-between items-center border-t border-gray-800/50">
                <Button
                  variant="ghost"
                  onClick={goBack}
                  className="text-sm border border-gray-800 hover:bg-gray-800/50"
                >
                  <ArrowLeft size={16} className="mr-2" /> Back
                </Button>

                <div className="flex flex-wrap gap-4">
                  <NoiseBackground
                    containerClassName="w-fit p-[2px] rounded-full"
                    gradientColors={["#a855f7", "#ec4899", "#8b5cf6"]}
                  >
                    <button
                      className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-pink-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                      onClick={async (e) => {
                        const btn = e.currentTarget;
                        const originalText = btn.innerHTML;
                        btn.disabled = true;
                        btn.innerHTML = '<span class="animate-pulse">Generating PDF...</span>';

                        try {
                          const element = document.getElementById("printable-proposal-container");
                          const actionsBlock = document.getElementById("proposal-actions");
                          
                          if (!element) throw new Error("Proposal content not found");

                          // Hide actions temporarily
                          if (actionsBlock) actionsBlock.style.display = 'none';

                          const opt = {
                            margin:       10,
                            filename:     `Proposal-${currentBooking.id.toUpperCase()}.pdf`,
                            image:        { type: 'jpeg' as const, quality: 0.98 },
                            html2canvas:  { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 800, width: 800 },
                            jsPDF:        { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const },
                            pagebreak:    { mode: ['avoid-all', 'css', 'legacy'] }
                          };

                          await html2pdf().from(element).set(opt).save();
                          
                          if (actionsBlock) actionsBlock.style.display = 'flex';
                        } catch (err) {
                          console.error("Error generating PDF:", err);
                          alert("Failed to generate PDF.");
                          const actionsBlock = document.getElementById("proposal-actions");
                          if (actionsBlock) actionsBlock.style.display = 'flex';
                        } finally {
                          btn.innerHTML = originalText;
                          btn.disabled = false;
                        }
                      }}
                    >
                      <Download size={16} /> Download PDF
                    </button>
                  </NoiseBackground>

                  {(!currentBooking.timeline ||
                  currentBooking.timeline.length === 0) && (
                    <NoiseBackground
                      containerClassName="w-fit p-[2px] rounded-full"
                      gradientColors={["#facc15", "#eab308", "#ca8a04"]}
                    >
                      <button
                        className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-yellow-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                        onClick={() => {
                          generateTimeline(currentBooking.id);
                          setView("timeline");
                        }}
                      >
                        <PlusCircle size={16} /> Add Timeline
                      </button>
                    </NoiseBackground>
                  )}

                  {currentBooking.timeline && currentBooking.timeline.length > 0 &&
                    currentBooking.status !== "confirmed" &&
                    currentBooking.status !== "cancelled" &&
                    currentBooking.status !== "declined" && (
                      <NoiseBackground
                        containerClassName="w-fit p-[2px] rounded-full"
                        gradientColors={["#f97316", "#fb923c", "#ea580c"]}
                      >
                        <button
                          className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-orange-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                          onClick={async (e) => {
                            const btn = e.currentTarget;
                            const originalText = btn.innerHTML;

                            // Validate date/time before calling API
                            if (!currentBooking.date || !currentBooking.time) {
                              alert("⚠️ This booking is missing a date or time. Please click 'Edit Details' to set the event date and start time before blocking slots.");
                              return;
                            }

                            btn.disabled = true;
                            btn.innerHTML = '<span class="animate-pulse">Blocking Slots...</span>';

                            try {
                              const res = await authFetch("/api/block-slots", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  bookingDate: currentBooking.date,
                                  bookingTime: currentBooking.time,
                                  game: currentBooking.experience,
                                  timeline: currentBooking.timeline,
                                }),
                              });

                              if (res.status === 409) {
                                const data = await res.json().catch(() => ({}));
                                alert(`⚠️ ${data.message || "Session not available — already blocked from a prior booking"}`);
                                return;
                              }

                              if (!res.ok) {
                                const errorData = await res.json().catch(() => ({}));
                                throw new Error(errorData.details || errorData.error || `Failed to block slots (HTTP ${res.status})`);
                              }

                              const data = await res.json();
                              alert(`✅ ${data.message || "Slots blocked successfully!"} (${data.blockedCount || 0} blocked)`);
                            } catch (err: any) {
                              console.error("Error blocking slots:", err);
                              alert("❌ Failed to block slots: " + err.message);
                            } finally {
                              btn.innerHTML = originalText;
                              btn.disabled = false;
                            }
                          }}
                        >
                          <Lock size={16} /> Block Slots
                        </button>
                      </NoiseBackground>
                    )}

                  {currentBooking.status !== "confirmed" &&
                    currentBooking.status !== "cancelled" &&
                    currentBooking.status !== "declined" && (
                      <NoiseBackground
                        containerClassName="w-fit p-[2px] rounded-full"
                        gradientColors={["#00f3ff", "#3b82f6", "#8b5cf6"]}
                      >
                        <button
                          className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-neon-blue shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                          disabled={
                            !currentBooking.timeline ||
                            currentBooking.timeline.length === 0
                          }
                          title={
                            !currentBooking.timeline ||
                            currentBooking.timeline.length === 0
                              ? "Event flow visualisation must be generated first"
                              : "Send Proposal"
                          }
                          onClick={async (e) => {
                            const btn = e.currentTarget;
                            const originalText = btn.innerHTML;
                            btn.disabled = true;

                            try {
                              // 1. Fetch Stripe Checkout Session URL
                              btn.innerHTML =
                                '<span class="animate-pulse">Preparing Session...</span>';
                              const stripeRes = await fetch(
                                "/api/create-checkout-session",
                                {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    booking: currentBooking,
                                    finalPrice,
                                  }),
                                },
                              );

                              if (!stripeRes.ok) {
                                const errData = await stripeRes.json();
                                throw new Error(
                                  errData.error ||
                                    "Failed to create Stripe session",
                                );
                              }

                              const { url: checkoutUrl } =
                                await stripeRes.json();
                              // 2. Save the proposal data to standard state
                              saveProposalData(currentBooking.id, {
                                addons,
                                finalPrice,
                                checkoutUrl,
                              });

                              // 3. Generate Email HTML
                              btn.innerHTML =
                                '<span class="animate-pulse">Generating Email...</span>';
                              const html = await sendProposalEmail(
                                currentBooking,
                                addons,
                                finalPrice,
                                checkoutUrl,
                              );

                              // 4. Send Email Directly
                              btn.innerHTML =
                                '<span class="animate-pulse">Sending to Client...</span>';
                              const emailRes = await authFetch(
                                "/api/send-proposal",
                                {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    to: currentBooking.customer.email,
                                    subject: `Your Booking Proposal: ${currentBooking.experience === "Both" ? "Full Arena" : currentBooking.experience}`,
                                    htmlContent: html,
                                    bookingDate: currentBooking.date,
                                    bookingTime: currentBooking.time,
                                    game: currentBooking.experience,
                                    timeline: (!currentBooking.timeline || currentBooking.timeline.length === 0)
                                      ? generateTimelineItems(currentBooking, useStore.getState().bookings)
                                      : currentBooking.timeline,
                                  }),
                                },
                              );

                              if (!emailRes.ok) {
                                const errorData = await emailRes.json();
                                throw new Error(
                                  errorData.error || "Failed to send email",
                                );
                              }

                              markProposalSent(currentBooking.id);
                              alert(
                                "Proposal sent successfully to " +
                                  currentBooking.customer.email,
                              );
                            } catch (err: any) {
                              console.error("Error in proposal flow:", err);
                              alert("Failed to send proposal: " + err.message);
                            } finally {
                              btn.innerHTML = originalText;
                              btn.disabled = false;
                            }
                          }}
                        >
                          <Send size={16} /> Send Proposal
                        </button>
                      </NoiseBackground>
                    )}

                  {currentBooking.status !== "confirmed" &&
                    currentBooking.status !== "cancelled" && (
                      <NoiseBackground
                        containerClassName="w-fit p-[2px] rounded-full"
                        gradientColors={["#22c55e", "#4ade80", "#16a34a"]}
                      >
                        <button
                          className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-green-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                          onClick={handleConfirm}
                        >
                          <CheckCircle size={16} /> Confirm Booking
                        </button>
                      </NoiseBackground>
                    )}

                  {currentBooking.status === "confirmed" && (
                    <NoiseBackground
                      containerClassName="w-fit p-[2px] rounded-full"
                      gradientColors={["#a855f7", "#d946ef", "#9333ea"]}
                    >
                      <button
                        className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-purple-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                        onClick={() => setView("billing")}
                      >
                        <Activity size={16} /> Manage Billing
                      </button>
                    </NoiseBackground>
                  )}

                  {currentBooking.status === "confirmed" && currentBooking.customer?.email && (
                    <NoiseBackground
                      containerClassName="w-fit p-[2px] rounded-full"
                      gradientColors={["#06b6d4", "#22d3ee", "#0891b2"]}
                    >
                      <button
                        className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-cyan-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                        onClick={async (e) => {
                          const btn = e.currentTarget;
                          const originalText = btn.innerHTML;
                          btn.disabled = true;
                          btn.innerHTML = '<span class="animate-pulse">Sending Email...</span>';

                          try {
                            const html = await sendConfirmationEmail(currentBooking);
                            const res = await authFetch('/api/send-proposal', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                to: currentBooking.customer.email,
                                subject: 'Booking Confirmed',
                                htmlContent: html,
                              }),
                            });

                            if (!res.ok) throw new Error(`Email API returned ${res.status}`);
                            alert('✅ Confirmation email resent to ' + currentBooking.customer.email);
                          } catch (err: any) {
                            console.error('Resend email error:', err);
                            alert('❌ Failed to resend email: ' + err.message);
                          } finally {
                            btn.innerHTML = originalText;
                            btn.disabled = false;
                          }
                        }}
                      >
                        <Send size={16} /> Resend Confirmation Email
                      </button>
                    </NoiseBackground>
                  )}

                  {currentBooking.status !== "cancelled" &&
                    currentBooking.status !== "declined" && (
                      <>
                        <NoiseBackground
                          containerClassName="w-fit p-[2px] rounded-full"
                          gradientColors={["#ef4444", "#f97316", "#b91c1c"]}
                        >
                          <button
                            className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-red-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                            onClick={() => {
                              setDeclineType("decline");
                              setIsDeclineModalOpen(true);
                            }}
                          >
                            <AlertCircle size={16} /> Decline
                          </button>
                        </NoiseBackground>

                        <NoiseBackground
                          containerClassName="w-fit p-[2px] rounded-full"
                          gradientColors={["#4b5563", "#6b7280", "#374151"]}
                        >
                          <button
                            className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-gray-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Are you sure you want to cancel this booking?",
                                )
                              ) {
                                cancelBooking(
                                  currentBooking.id,
                                  "Entry Cancelled",
                                  "",
                                );
                              }
                            }}
                          >
                            <XCircle size={16} /> Cancel Booking
                          </button>
                        </NoiseBackground>
                      </>
                    )}

                  {currentBooking.status === "declined" && (
                    <NoiseBackground
                      containerClassName="w-fit p-[2px] rounded-full"
                      gradientColors={["#ef4444", "#f97316", "#b91c1c"]}
                    >
                      <button
                        className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-red-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                        onClick={() => {
                          setDeclineType("decline");
                          setIsDeclineModalOpen(true);
                        }}
                      >
                        <Edit size={14} /> Edit Decline Reason
                      </button>
                    </NoiseBackground>
                  )}

                  {(currentBooking.status === "declined" ||
                    currentBooking.status === "cancelled") && (
                    <NoiseBackground
                      containerClassName="w-fit p-[2px] rounded-full"
                      gradientColors={["#10b981", "#3b82f6", "#047857"]}
                    >
                      <button
                        className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-emerald-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                        onClick={() => {
                          if (
                            window.confirm(
                              "Are you sure you want to reinstate this booking? It will be moved back to inquiries.",
                            )
                          ) {
                            reinstateBooking(currentBooking.id);
                          }
                        }}
                      >
                        <RefreshCw size={14} /> Reinstate Booking
                      </button>
                    </NoiseBackground>
                  )}
                </div>
              </div>
            </NoiseBackground>
          </div>
        </div>
      </div>
    </div>
  );

  return MainContent;
};
