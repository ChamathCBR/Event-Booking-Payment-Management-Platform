import React, { useMemo, useEffect, useState } from "react";
import { useStore, calculateAddonsPrice } from "../store";
import { calculateEventEndTime, buildExtendedTimeline } from "../lib/scheduling";
import { getPublicBooking } from "../lib/publicApi";
import { Booking } from "../types";
import { Button } from "./ui/Button";
import { BackgroundGradient } from "./ui/background-gradient";
import { SparklesCore } from "./ui/sparkles";
import { NoiseBackground } from "./ui/noise-background";
const MagicRings = React.lazy(() => import('./ui/MagicRings'));
import {
  Clock,
  Calendar,
  Users,
  Activity,
  Gift,
  CalendarCheck,
  Briefcase,
  PartyPopper,
  Gamepad2,
  DollarSign,
  AlertTriangle,
  Mail,
  Send,
  FileText,
  Printer,
  TrendingUp,
  Zap,
  Utensils,
  Trophy,
  X,
  Camera,
  Loader2,
  Download,
} from "lucide-react";
import html2pdf from "html2pdf.js";
import { PrintableProposal } from "./proposal/PrintableProposal";
import { GoKartIcon, VRHeadsetIcon } from "./ui/CustomIcons";
import { generateInvoiceHtml, sendInvoiceEmail } from "../services/invoice";
import { motion, AnimatePresence } from "framer-motion";
import Carousel from "@/components/ui/carousel";
import { cn, getExperienceDescription } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { MobileClientProposalView } from "./MobileClientProposalView";
import { CarouselDemo } from "./RoomCarousel";
import { EventFlow } from "./EventFlow";
import { LampContainer } from "./ui/lamp";
import { BackgroundBeams } from "./ui/background-beams";
import { useDevice } from "@/lib/useDevice";

export const ClientProposalLandingView: React.FC = () => {
  const currentBooking = useStore(state => state.currentBooking);
  const bookings = useStore(state => state.bookings);
  const selectedBookingId = useStore(state => state.selectedBookingId);
  const isMobile = useMediaQuery("(max-width: 1024px)");
  const deviceInfo = useDevice();

  const [termsAccepted, setTermsAccepted] = React.useState(false);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [isRoomPopupOpen, setIsRoomPopupOpen] = React.useState(false);
  const [showInvoiceMenu, setShowInvoiceMenu] = React.useState(false);
  const [isEmailing, setIsEmailing] = React.useState(false);
  const [directFetchDone, setDirectFetchDone] = useState(false);

  // If currentBooking is null but we have a bookingId, try to resolve it
  useEffect(() => {
    if (currentBooking) return; // Already have it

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
        console.error('[ClientProposal] Public fetch failed:', err);
      } finally {
        if (!cancelled) setDirectFetchDone(true);
      }
    })();

    return () => { cancelled = true; };
  }, [currentBooking, selectedBookingId]);

  // Lock body scroll when room popup is open (prevents iOS scroll-through)
  useEffect(() => {
    if (isRoomPopupOpen) {
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = ''; };
    }
  }, [isRoomPopupOpen]);

  const calculatedEndTime = useMemo(() => {
    if (!currentBooking) return null;
    const addons = currentBooking.proposalData?.addons || currentBooking.addons;
    const timeStr = currentBooking.time;
    
    if (currentBooking.timeline && currentBooking.timeline.length > 0) {
      return calculateEventEndTime(
        currentBooking.timeline,
        timeStr,
        addons,
        currentBooking.experience,
        currentBooking.groupSize
      );
    }
    
    // Fallback: Estimate end time based on group size
    if (!timeStr) return null;
    const [h, m] = timeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return null;

    let sessions = 1;
    if (currentBooking.experience === 'Chaos Karts') {
      sessions = Math.ceil(currentBooking.groupSize / 11);
    } else if (currentBooking.experience === 'Pac-Man Live') {
      sessions = Math.ceil(currentBooking.groupSize / 16);
    } else if (currentBooking.experience === 'Both') {
      sessions = Math.ceil(currentBooking.groupSize / 11);
    }

    const sessionDuration = currentBooking.experience === 'Pac-Man Live' ? 30 : 20;
    let extraTime = 0;
    if (addons?.extraRace) extraTime += 20 * addons.extraRace;

    // 20 min meet & greet + sessions + 45 min food/buffer + addons
    const totalMinutes = 20 + (sessions * sessionDuration) + 45 + extraTime;
    
    const d = new Date();
    d.setHours(h, m, 0, 0);
    d.setMinutes(d.getMinutes() + totalMinutes);
    return d.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
  }, [currentBooking]);

  if (!currentBooking) {
    // Still fetching from Supabase — show loading
    if (!directFetchDone) {
      return (
        <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-10 h-10 text-cyan-400 animate-spin" />
            <p className="text-gray-400 text-sm">Loading your proposal...</p>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full text-center">
          <AlertTriangle className="mx-auto text-yellow-500 mb-4" size={48} />
          <h2 className="text-2xl font-bold text-white mb-2">
            Proposal Not Found
          </h2>
          <p className="text-gray-400 text-sm">
            The link you clicked may be invalid or expired. Please contact our
            events team.
          </p>
        </div>
      </div>
    );
  }

  if (currentBooking.status === 'declined' || currentBooking.status === 'cancelled') {
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full text-center">
          <X className="mx-auto text-red-500 mb-4" size={48} />
          <h2 className="text-2xl font-bold text-white mb-2">
            Proposal No Longer Available
          </h2>
          <p className="text-gray-400 text-sm">
            This booking has been {currentBooking.status}. If you believe this is
            an error or would like to make a new booking, please contact our
            events team.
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

  if (isMobile) {
    return <MobileClientProposalView />;
  }

  const defaultAddons = {
    extraRace: 0,
    goodieBags: 0,
    photographer: 0,
    pizzaPlatter: 0,
    nachosPlatter: 0,
    wingsPlatter: 0,
    themedDecoration: 0,
  };

  const proposalData = currentBooking.proposalData || {
    addons: currentBooking.addons || defaultAddons,
    finalPrice: Number(currentBooking.totalPrice) || 0,
    checkoutUrl: "",
  };

  const { checkoutUrl } = proposalData;

  const totalDiscounts = (currentBooking.transactions || [])
    .filter((tx: any) => tx.type === 'discount')
    .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0);

  const safeTotalPrice = Number(currentBooking.totalPrice) || 0;
  const addonsPrice = calculateAddonsPrice(currentBooking, proposalData.addons || currentBooking.addons || defaultAddons);
  const calculatedFinalPrice = Math.max(0, safeTotalPrice + addonsPrice - totalDiscounts);
  const finalPrice = Number(currentBooking.proposalData?.finalPrice) || calculatedFinalPrice || 0;

  const renderGanttChart = () => {
    if (!currentBooking.timeline || currentBooking.timeline.length === 0) {
      return (
        <div className="bg-gray-900/40 border border-dashed border-gray-800 rounded-xl p-8 text-center">
          <Clock className="text-gray-600 mx-auto mb-3" size={32} />
          <p className="text-gray-500 text-sm">Timeline not generated yet.</p>
        </div>
      );
    }

    const currentAddons = proposalData.addons || currentBooking.addons || defaultAddons;
    const extendedTimeline = buildExtendedTimeline(
      currentBooking.timeline || [],
      currentAddons,
      currentBooking.experience,
      currentBooking.groupSize
    );

    return <EventFlow timeline={extendedTimeline} time={currentBooking.time} booking={currentBooking} />;
  };

  const renderInclusions = () => {
    const inclusionItem = (
      icon: any,
      title: string,
      desc: string,
      onClick?: () => void,
    ) => {
      const matchTitle = title.includes("Pac-Man") ? "Pac-Man Live Experience" : title;
      const isExcluded = currentBooking.proposalData?.excludedInclusions?.includes(matchTitle) || currentBooking.proposalData?.excludedInclusions?.includes(title);
      if (isExcluded) return null;

      const isImagePath = typeof icon === "string" && icon.startsWith("/");
      const IconComponent = typeof icon === "string" ? null : icon;
      const isClickable = !!onClick;

      return (
        <li
          className={cn(
            "flex gap-5 p-4 md:p-5 rounded-xl transition-all duration-300",
            isClickable
              ? "cursor-pointer hover:bg-white/5 border border-transparent hover:border-white/10"
              : "",
          )}
          onClick={onClick}
        >
          <div className="relative w-[110px] h-[110px] flex items-center justify-center shrink-0">
            {isImagePath ? (
              <img
                src={icon}
                alt=""
                className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
              />
            ) : IconComponent ? (
              <IconComponent
                size={62}
                className="text-neon-blue filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
              />
            ) : (
              <span className="text-[48px] leading-none">{icon}</span>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <strong className="text-white block text-[23px] md:text-[26.5px] font-bold">
                {title}
              </strong>
            </div>
            <p className="text-gray-400 text-[17.5px] md:text-[20px] mt-1.5 md:mt-2 leading-relaxed">
              {desc}
            </p>
          </div>
        </li>
      );
    };

    if (
      currentBooking.eventType === "Corporate" &&
      currentBooking.experience === "Chaos Karts"
    ) {
      return (
        <ul className="grid grid-cols-1 gap-6">
          {inclusionItem(
            "/assets/icon_chaos_karts_v1.png",
            "Karting Sessions",
            "Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.",
            () =>
              window.open("https://www.instagram.com/chaoskartsuae", "_blank"),
          )}
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games.",
            () => window.open("https://hypertag.ae/", "_blank"),
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage Package",
                "Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Relax and recharge in our exclusive corporate room, equipped with all amenities for a productive environment.",
              )}
            </>
          )}
        </ul>
      );
    }

    if (
      currentBooking.eventType === "Corporate" &&
      currentBooking.experience === "Pac-Man Live"
    ) {
      return (
        <ul className="grid grid-cols-1 gap-6">
          {inclusionItem(
            "/assets/pacman_iso_glossy_transparent_nobase.png",
            "Pac-Man Live Experience",
            "Step into gaming history where the iconic arcade classic bursts into reality in this ground breaking immersive adventure.",
          )}
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games.",
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage Package",
                "Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Relax and recharge in our exclusive corporate room, equipped with all amenities for a productive environment.",
              )}
            </>
          )}
        </ul>
      );
    }

    if (
      currentBooking.eventType === "Corporate" &&
      currentBooking.experience === "Hyper Tag"
    ) {
      return (
        <ul className="grid grid-cols-1 gap-6">
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games.",
            () => window.open("https://hypertag.ae/", "_blank"),
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage Package",
                "Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Relax and recharge in our exclusive corporate room, equipped with all amenities for a productive environment.",
              )}
            </>
          )}
        </ul>
      );
    }
    if (
      currentBooking.eventType === "Corporate" &&
      currentBooking.experience === "Both"
    ) {
      return (
        <ul className="grid grid-cols-1 gap-6">
          {inclusionItem(
            "/assets/icon_chaos_karts_v1.png",
            "Karting Sessions",
            "Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.",
            () =>
              window.open("https://www.instagram.com/chaoskartsuae", "_blank"),
          )}
          {inclusionItem(
            "/assets/pacman_iso_glossy_transparent_nobase.png",
            "Pac-Man Live Experience",
            "Step into gaming history where the iconic arcade classic bursts into reality in this ground breaking immersive adventure.",
          )}
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games.",
            () => window.open("https://hypertag.ae/", "_blank"),
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage Package",
                "Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Relax and recharge in our exclusive corporate room, equipped with all amenities for a productive environment.",
              )}
            </>
          )}
        </ul>
      );
    }

    // Default (Birthday / Standard)
    const isPacMan = currentBooking.experience === "Pac-Man Live";
    const isChaosKarts = currentBooking.experience === "Chaos Karts";
    const isHyperTag = currentBooking.experience === "Hyper Tag";

    const mainTitle = isPacMan
      ? "Pac-Man Live Experience"
      : getExperienceDescription(
          currentBooking.experience,
          currentBooking.groupSize,
        );

    const mainDesc = isPacMan
      ? "Step into gaming history where the iconic arcade classic bursts into reality in this ground breaking immersive adventure."
      : "An immersive 20 minute racing experience that combines go-karting and video gaming using state-of-the-art projection technology.";

    const mainIcon = isPacMan
      ? "/assets/pacman_iso_glossy_transparent_nobase.png"
      : isChaosKarts
        ? "/assets/icon_chaos_karts_v1.png"
        : GoKartIcon;
    const mainClick = isPacMan
      ? undefined
      : () => window.open("https://www.instagram.com/chaoskartsuae", "_blank");

    return (
      <ul className="grid grid-cols-1 gap-6">
        {!isHyperTag && inclusionItem(mainIcon, mainTitle, mainDesc, mainClick)}
        {inclusionItem(
          "/assets/hyper_tag_icon.png",
          "Hyper Tag",
          "A fast-paced virtual reality world where teamwork, quick reflexes, and laughter lead the way.",
          () => window.open("https://hypertag.ae/", "_blank"),
        )}
        {!(currentBooking.eventType === "School" && currentBooking.corporatePackage === "Games Only") && inclusionItem(
          currentBooking.eventType === "Birthday" ? "/assets/food_package_transparent_v4.png" : "/assets/fb.png",
          "Food Package",
          "2 Slices of Pizza, 2 Chicken Tenders OR 4 Mozzarella Sticks, Fries, Organic Juice & Water per person.",
        )}
        {!(currentBooking.eventType === "School" && currentBooking.corporatePackage === "Games Only") && inclusionItem(
          currentBooking.eventType === "Birthday" ? "/assets/private_room_transparent.png" : "/assets/cr.png",
          "Private Room (40 minutes)",
          "Includes a Balloon Arch, Decorations, Plates, Cutlery & A Cake Stand.",
          () => setIsRoomPopupOpen(true),
        )}
      </ul>
    );
  };

  const renderAddons = () => {
    const activeAddons: any = proposalData.addons || {
      extraRace: 0,
      goodieBags: 0,
      photographer: 0,
      pizzaPlatter: 0,
      nachosPlatter: 0,
      wingsPlatter: 0,
      themedDecoration: 0,
      hyperTagSession: 0,
    };

    const addonsList = [];

    const isPacManAddon = currentBooking.experience === "Pac-Man Live";
    const isChaosKartsAddon = currentBooking.experience === "Chaos Karts";
    const sessionIcon = isPacManAddon
      ? "/assets/pacman_iso_glossy_transparent_nobase.png"
      : isChaosKartsAddon
        ? "/assets/icon_chaos_karts_v1.png"
        : GoKartIcon;

    if (activeAddons.extraRace > 0) {
      addonsList.push({
        icon: sessionIcon,
        title: "Extra Group Race",
        desc: `${activeAddons.extraRace} x Additional Race`,
      });
    }
    if (activeAddons.hyperTagSession > 0) {
      addonsList.push({
        icon: "/assets/hyper_tag_icon.png",
        title: "Extra Group Hyper Tag Session",
        desc: `${activeAddons.hyperTagSession} x Additional Session`,
      });
    }
    if (activeAddons.goodieBags > 0) {
      addonsList.push({
        icon: Gift,
        title: "Goodie Bags",
        desc: `${activeAddons.goodieBags} x Premium Goodie Bags`,
      });
    }
    if (activeAddons.themedDecoration) {
      addonsList.push({
        icon: PartyPopper,
        title: "Themed Decoration",
        desc: "Custom themed decorations for the private room",
      });
    }
    if (activeAddons.photographer > 0) {
      addonsList.push({
        icon: Camera,
        title: "Photographer",
        desc: "Professional photography for your event",
      });
    }
    
    // Platters
    if (activeAddons.pizzaPlatter > 0) {
      addonsList.push({
        icon: "/assets/food_package_transparent_v4.png",
        title: "Pizza Platter",
        desc: `${activeAddons.pizzaPlatter} x Large Pizza Platter`,
      });
    }
    if (activeAddons.nachosPlatter > 0) {
      addonsList.push({
        icon: "/assets/food_package_transparent_v4.png",
        title: "Nachos Platter",
        desc: `${activeAddons.nachosPlatter} x Large Nachos Platter`,
      });
    }
    if (activeAddons.wingsPlatter > 0) {
      addonsList.push({
        icon: "/assets/food_package_transparent_v4.png",
        title: "Wings Platter",
        desc: `${activeAddons.wingsPlatter} x Large Wings Platter`,
      });
    }

    if (addonsList.length === 0) return null;

    return (
      <NoiseBackground
        gradientColors={["#000033", "#0044ff", "#00d4ff"]}
        containerClassName="relative rounded-[22px] p-[2px] overflow-hidden group mb-8"
      >
        <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] w-full">
          <div className="relative z-10 p-4 sm:p-6 bg-[#11131A] ring-1 ring-inset ring-white/10 flex justify-between items-center">
            <h2 className="text-xl font-display font-bold text-white uppercase flex items-center gap-2">
              <Zap size={20} className="text-[#00E5FF] shrink-0" />{" "}
              UPGRADES & ADD-ONS
            </h2>
          </div>
          <BackgroundBeams className="opacity-100 mix-blend-screen mix-blend-plus-lighter" />
          <div className="relative z-10 flex flex-col p-5 md:p-6">
            <ul className="grid grid-cols-1 gap-6">
              {addonsList.map((addon, idx) => {
                const isImagePath = typeof addon.icon === "string" && addon.icon.startsWith("/");
                const IconComponent = typeof addon.icon === "string" ? null : addon.icon;
                return (
                  <li key={idx} className="flex gap-5 p-4 md:p-5 rounded-xl transition-all duration-300">
                    <div className="relative w-[110px] h-[110px] flex items-center justify-center shrink-0">
                      {isImagePath ? (
                        <img
                          src={addon.icon as string}
                          alt=""
                          className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        />
                      ) : IconComponent ? (
                        <IconComponent
                          size={62}
                          className="text-neon-blue filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center border border-white/10">
                          <Zap size={32} className="text-neon-blue" />
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2.5">
                        <strong className="text-white block text-[23px] md:text-[26.5px] font-bold">
                          {addon.title}
                        </strong>
                      </div>
                      <p className="text-gray-400 text-[17.5px] md:text-[20px] mt-1.5 md:mt-2 leading-relaxed">
                        {addon.desc}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </NoiseBackground>
    );
  };

  return (
    <div className={`w-full bg-black flex flex-col items-center justify-start p-4 md:p-8 relative overflow-hidden`}>
      {/* Background aesthetics — skip Three.js MagicRings on mobile devices (prevents crashes and freezes) */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        {!(deviceInfo.isMobile || deviceInfo.isTouchDevice) ? (
          <React.Suspense fallback={null}>
            <MagicRings
              colors={["#00f3ff", "#3BAAFF", "#9B5BFF", "#E03FBB", "#FF5533"]}
              speed={0.8}
              ringCount={deviceInfo.isWindows ? 3 : 5}
              opacity={deviceInfo.isWindows ? 0.2 : 0.4}
            />
          </React.Suspense>
        ) : (
          <div className="w-full h-full" style={{
            background: 'radial-gradient(ellipse at 50% 50%, rgba(0,243,255,0.08) 0%, rgba(59,170,255,0.05) 25%, rgba(155,91,255,0.03) 50%, transparent 70%)',
          }} />
        )}
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,243,255,0.03),transparent_60%)] pointer-events-none"></div>

      <div className="relative z-10 w-full flex flex-col items-center">
        {/* Room Popup — rendered outside the scaled container for correct positioning */}
        <AnimatePresence>
          {isRoomPopupOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsRoomPopupOpen(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="fixed inset-0 m-auto w-full max-w-2xl h-[80vh] max-h-[700px] bg-[#0B0C10] border border-gray-800 rounded-2xl z-[101] shadow-2xl flex flex-col"
              >
                <div className="flex items-center justify-between p-6 border-b border-gray-800">
                  <div>
                    <h3 className="text-2xl font-bold font-display text-white">
                      Private Room
                    </h3>
                    <p className="text-gray-400 text-sm">
                      40 Minutes of exclusive party space
                    </p>
                  </div>
                  <button
                    onClick={() => setIsRoomPopupOpen(false)}
                    className="p-2 rounded-full hover:bg-white/5 text-gray-400 transition"
                  >
                    <X size={24} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar p-6">
                  <div className="w-full">
                    <CarouselDemo />
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        <div
          className="w-full max-w-5xl bg-[#0B0C10]/80 backdrop-blur-lg border border-gray-800/50 shadow-2xl shadow-neon-blue/10 rounded-[22px] relative z-10 overflow-hidden p-0"
          style={{ transform: "scale(0.9)", transformOrigin: "top center", marginBottom: "-10%" }}
        >
          {/* Header Title Area */}
          <LampContainer className="w-full bg-transparent pb-0 md:pb-0 flex items-center justify-center min-h-[200px]">
            <div className="relative z-20 w-full max-w-2xl mx-auto flex flex-col items-center">
              <motion.h1
                initial={{ opacity: 0.5, y: 100 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{
                  delay: 0.3,
                  duration: 0.8,
                  ease: "easeInOut",
                }}
                className="text-4xl sm:text-5xl md:text-6xl font-display font-bold text-white mb-2 uppercase tracking-wider title-glow relative z-20 whitespace-normal sm:whitespace-nowrap"
              >
                Booking Proposal
              </motion.h1>

              {/* Sparkles line */}
              <motion.div
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                transition={{ delay: 0.8, duration: 1 }}
                className="w-full max-w-4xl h-12 relative mt-1"
              >
                <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-cyan-400 to-transparent h-[2px] w-full blur-sm" />
                <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-fuchsia-500 to-transparent h-px w-full" />

                <SparklesCore
                  id="sparkles-client-proposal"
                  background="transparent"
                  minSize={0.5}
                  maxSize={1.5}
                  particleDensity={deviceInfo.isWindows ? 150 : 400}
                  className="w-full h-full absolute inset-0"
                  particleColor="#00E5FF"
                />

                {/* Fade out edges */}
                <div className="absolute inset-0 w-full h-full bg-transparent [mask-image:radial-gradient(250px_40px_at_top,transparent_20%,white)]" />
              </motion.div>
            </div>
          </LampContainer>

          <div className="p-4 md:p-6 pb-8 md:pb-16 bg-[#0B0C10]">
            {/* Booking Details - Horizontal Row */}
            <NoiseBackground
              gradientColors={["#000033", "#0044ff", "#00d4ff"]}
              containerClassName="relative rounded-[22px] p-[2px] overflow-hidden group mb-6"
            >
              <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] w-full">
                <div className="relative z-10 p-4 sm:p-6 bg-[#11131A] ring-1 ring-inset ring-white/10 flex justify-between items-center">
                  <h2 className="text-xl font-display font-bold text-white uppercase flex items-center gap-2">
                    <CalendarCheck
                      size={20}
                      className="text-[#00E5FF] shrink-0"
                    />{" "}
                    BOOKING DETAILS
                  </h2>
                </div>
                <BackgroundBeams className="opacity-100 mix-blend-screen mix-blend-plus-lighter" />
                <div className="relative z-10 p-4 md:p-6 lg:p-8">
                  <div className="flex flex-nowrap items-center gap-4 sm:gap-6 lg:gap-4 xl:gap-8 justify-between w-full">
                    {/* Experience Logo */}
                    <div className="flex items-center shrink-0">
                      {currentBooking.experience === "Chaos Karts" ? (
                        <img
                          src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png"
                          alt="Chaos Karts"
                          className="h-[39px] md:h-[50px] lg:h-[43px] xl:h-[50px] w-auto object-contain"
                        />
                      ) : currentBooking.experience === "Pac-Man Live" ? (
                        <img
                          src="/assets/pacman-logo-front.png"
                          alt="Pac-Man Live"
                          className="h-[50px] md:h-[63px] lg:h-[48px] xl:h-[63px] w-auto object-contain"
                        />
                      ) : currentBooking.experience === "Hyper Tag" ? (
                        <img
                          src="/assets/hypert.png"
                          alt="Hyper Tag"
                          className="h-[79px] md:h-[99px] lg:h-[75px] xl:h-[99px] w-auto object-contain"
                        />
                      ) : (
                        <p className="text-neon-pink font-display font-bold text-[22.5px] tracking-wide">
                          {currentBooking.experience === "Both"
                            ? "Chaos Karts + Pac-Man Live"
                            : currentBooking.experience}
                        </p>
                      )}
                    </div>

                    {/* Event Date */}
                    <div className="flex items-center gap-4 shrink-0">
                      <img
                        src="/assets/icon_date_white.png"
                        className="w-[50px] h-[50px] lg:w-[60px] lg:h-[60px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Date"
                      />
                      <div>
                        <p className="text-gray-400 text-[12px] lg:text-[13px] uppercase tracking-wider font-semibold mb-0.5">
                          Date
                        </p>
                        <div className="text-white font-bold text-[17px] lg:text-[20px] tracking-tight leading-tight">
                          {currentBooking.date ? (
                            <>
                              <div className="truncate">
                                {new Date(currentBooking.date).toLocaleDateString(
                                  "en-US",
                                  { weekday: "long" }
                                )}
                              </div>
                              <div className="truncate">
                                {new Date(currentBooking.date).toLocaleDateString(
                                  "en-US",
                                  { month: "long", day: "numeric" }
                                )}
                              </div>
                            </>
                          ) : (
                            <div className="truncate">Date TBD</div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Start Time */}
                    <div className="flex items-center gap-4 shrink-0">
                      <img
                        src="/assets/icon_time_white.png"
                        className="w-[50px] h-[50px] lg:w-[60px] lg:h-[60px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Time"
                      />
                      <div>
                        <p className="text-gray-400 text-[12px] lg:text-[13px] uppercase tracking-wider font-semibold mb-0.5">
                          Time
                        </p>
                        <p className="text-white font-bold text-[17px] lg:text-[20px] tracking-tight">
                          {currentBooking.time || "Time TBD"}
                          {calculatedEndTime ? ` - ${calculatedEndTime}` : ""}
                        </p>
                      </div>
                    </div>

                    {/* Group Size */}
                    <div className="flex items-center gap-4 shrink-0">
                      <img
                        src="/assets/icon_group_white.png"
                        className="w-[50px] h-[50px] lg:w-[60px] lg:h-[60px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Group"
                      />
                      <div>
                        <p className="text-gray-400 text-[12px] lg:text-[13px] uppercase tracking-wider font-semibold mb-0.5">
                          Group Size
                        </p>
                        <p className="text-white font-bold text-[17px] lg:text-[20px] tracking-tight">
                          {currentBooking.groupSize} Pax
                        </p>
                      </div>
                    </div>

                    {/* Primary Contact */}
                    <div className="flex items-center gap-4 shrink min-w-0 lg:pr-2">
                      <img
                        src="/assets/icon_contact_white.png"
                        className="w-[50px] h-[50px] lg:w-[60px] lg:h-[60px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Contact"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-gray-400 text-[12px] lg:text-[13px] uppercase tracking-wider font-semibold mb-0.5 whitespace-nowrap">
                          Contact
                        </p>
                        <p className="text-white font-bold text-[17px] lg:text-[20px] mb-0.5 tracking-tight break-words">
                          {currentBooking.customer.name || "Name TBD"}
                        </p>
                        <span className="text-gray-400 text-[11px] lg:text-[12px] font-medium tracking-tight block break-all">
                          {currentBooking.customer.email ||
                            "Email Not Provided"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Celebrant Section - If Birthday */}
                  {currentBooking.eventType === "Birthday" && (
                    <>
                      <div className="h-px w-full bg-gray-800/30 mt-4 mb-4" />
                      <div className="flex items-baseline justify-center gap-3 text-center">
                        <p className="text-[28px] sm:text-[36px] md:text-[42px] font-display font-black tracking-widest uppercase bg-[linear-gradient(to_right,#3BAAFF,#9B5BFF,#E03FBB,#FF5533)] text-transparent bg-clip-text drop-shadow-sm break-words [overflow-wrap:anywhere]">
                          {currentBooking.celebrantName || "Celebrant"} turning{" "}
                          {currentBooking.celebrantAge || "?"}
                        </p>
                      </div>
                    </>
                  )}

                  {/* Corporate Section - If Corporate */}
                  {currentBooking.eventType === "Corporate" && currentBooking.companyName && (
                    <>
                      <div className="h-px w-full bg-gray-800/30 mt-4 mb-4" />
                      <div className="flex flex-col items-center justify-center gap-1 text-center">
                        <p className="text-[28px] sm:text-[36px] md:text-[42px] font-display font-black tracking-widest uppercase bg-[linear-gradient(to_right,#BF953F,#FCF6BA,#B38728,#FBF5B7)] text-transparent bg-clip-text drop-shadow-sm break-words [overflow-wrap:anywhere]">
                          {currentBooking.companyName}
                        </p>
                        {currentBooking.companyAddress && (
                          <p className="text-gray-400 text-sm">{currentBooking.companyAddress}</p>
                        )}
                        {currentBooking.trnNumber && (
                          <p className="text-gray-400 text-xs mt-1">TRN: {currentBooking.trnNumber}</p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </NoiseBackground>

            {/* Experience & Package Inclusions - Horizontal Row */}
            <NoiseBackground
              gradientColors={["#000033", "#0044ff", "#00d4ff"]}
              containerClassName="relative rounded-[22px] p-[2px] overflow-hidden group mb-8"
            >
              <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] w-full">
                <div className="relative z-10 p-4 sm:p-6 bg-[#11131A] ring-1 ring-inset ring-white/10 flex justify-between items-center">
                  <h2 className="text-xl font-display font-bold text-white uppercase flex items-center gap-2">
                    <Gift size={20} className="text-[#FF00FF] shrink-0" />{" "}
                    PACKAGE INCLUSIONS
                  </h2>
                </div>
                <BackgroundBeams className="opacity-100 mix-blend-screen mix-blend-plus-lighter" />
                <div className="relative z-10 flex flex-col p-5 md:p-6">
                  {/* Package Inclusions */}
                  <div>{renderInclusions()}</div>
                </div>
              </div>
            </NoiseBackground>

            {renderAddons()}

            <NoiseBackground
              gradientColors={["#000033", "#0044ff", "#00d4ff"]}
              containerClassName="relative rounded-[22px] p-[2px] overflow-hidden group mb-8"
            >
              <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] w-full">
                <EventFlow
                  timeline={[...(currentBooking.timeline || [])]}
                  time={currentBooking.time}
                  booking={currentBooking}
                  minimal
                  disableBeams={false}
                />
              </div>
            </NoiseBackground>

            <div className="border-t border-dashed border-gray-700 pt-6 mb-8 px-2">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-3 md:gap-0">
                <div>
                  <p className="text-white font-display font-bold text-3xl md:text-4xl uppercase tracking-wider">
                    Total Cost
                  </p>
                </div>
                <div className="text-left md:text-right">
                  <p className="text-3xl md:text-4xl font-display font-bold text-white">
                    AED {finalPrice.toLocaleString()}
                  </p>
                  <p className="text-[#00E5FF] text-xs font-mono mt-1">
                    30% Deposit: AED{" "}
                    {(Math.ceil((finalPrice * 0.3) / 5) * 5).toLocaleString()}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center border-t border-gray-800/50 pt-6 mt-6 space-y-5">
              {/* Booking & Payment Terms */}
              <div className="w-full md:w-auto max-w-2xl">
                <p className="text-gray-400 text-[12.5px] uppercase font-bold tracking-[0.2em] mb-4 text-center">
                  Booking & Payment Terms
                </p>
                <div className="bg-[#0B0C10] border border-gray-800/50 rounded-xl p-5 space-y-4 mb-5">
                  <div className="flex gap-3 items-start">
                    <span className="text-[#00E5FF] text-[17.5px] mt-0.5 shrink-0">
                      •
                    </span>
                    <p className="text-gray-300 text-[17.5px] leading-relaxed">
                      Cancellations, changes to the package or reschedule
                      requests have to be communicated{" "}
                      <strong className="text-white">72 hours prior</strong>.
                    </p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-[#00E5FF] text-[17.5px] mt-0.5 shrink-0">
                      •
                    </span>
                    <p className="text-gray-300 text-[17.5px] leading-relaxed">
                      Outside food is not permitted in the venue. Only a{" "}
                      <strong className="text-white">cake is permitted</strong>{" "}
                      for birthdays and other celebrations.
                    </p>
                  </div>
                  {currentBooking.eventType !== "Corporate" && (
                    <>
                      <div className="flex gap-3 items-start">
                        <span className="text-[#00E5FF] text-[17.5px] mt-0.5 shrink-0">
                          •
                        </span>
                        <p className="text-gray-300 text-[17.5px] leading-relaxed">
                          Price of the birthday packages are set and{" "}
                          <strong className="text-white">cannot be changed</strong>{" "}
                          if fewer participants attend the event on the day.
                        </p>
                      </div>
                      <div className="flex gap-3 items-start">
                        <span className="text-[#00E5FF] text-[17.5px] mt-0.5 shrink-0">
                          •
                        </span>
                        <p className="text-gray-300 text-[17.5px] leading-relaxed">
                          Minimum height for racers is{" "}
                          <strong className="text-white">125cm</strong>.
                        </p>
                      </div>
                    </>
                  )}
                </div>
                <label className="flex items-center justify-center space-x-3 cursor-pointer group">
                  <div className="relative flex items-center justify-center">
                    <input
                      type="checkbox"
                      className="peer appearance-none w-5 h-5 border-2 border-gray-500 rounded-sm bg-transparent checked:bg-[#00E5FF] checked:border-[#00E5FF] transition-all cursor-pointer"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                    />
                    <svg
                      className="absolute w-3.5 h-3.5 text-black pointer-events-none opacity-0 peer-checked:opacity-100"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={3}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  </div>
                  <span className="text-gray-300 group-hover:text-white transition-colors text-[17.5px]">
                    I agree to the booking & payment terms above
                  </span>
                </label>
              </div>

              {/* Invoice Button — Corporate proposals only */}
              {currentBooking.eventType === 'Corporate' && (
                <div className="relative mb-4 flex justify-center">
                  <Button
                    variant="outline"
                    className="w-full md:w-auto py-3 md:py-4 px-6 md:px-12 text-base md:text-lg font-bold gap-2 border-gray-700 bg-gray-900 hover:bg-gray-800 text-white"
                    onClick={() => setShowInvoiceMenu(!showInvoiceMenu)}
                  >
                    <FileText size={18} /> Invoice
                  </Button>

                  {showInvoiceMenu && (
                    <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-52 bg-[#11131A] border border-gray-800 shadow-2xl rounded-xl overflow-hidden z-50">
                      <button
                        onClick={() => {
                          setShowInvoiceMenu(false);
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
                        className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-gray-800 flex items-center gap-3 border-b border-gray-800 transition-colors"
                      >
                        <Printer size={16} /> Print Invoice
                      </button>
                      <button
                        onClick={async () => {
                          setShowInvoiceMenu(false);
                          setIsEmailing(true);
                          const success = await sendInvoiceEmail(currentBooking);
                          setIsEmailing(false);
                          if (success) {
                            alert('Invoice emailed successfully!');
                          } else {
                            alert('Failed to email invoice. Please try again.');
                          }
                        }}
                        className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-gray-800 flex items-center gap-3 transition-colors disabled:opacity-50"
                        disabled={isEmailing}
                      >
                        <Mail size={16} /> {isEmailing ? 'Sending...' : 'Email Invoice'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <Button
                disabled={isProcessing || !termsAccepted}
                onClick={async () => {
                  try {
                    setIsProcessing(true);
                    // Create a fresh Stripe checkout session with the current total (including add-ons)
                    const response = await fetch(
                      "/api/create-checkout-session",
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          booking: currentBooking,
                          finalPrice: finalPrice,
                        }),
                      },
                    );

                    if (!response.ok) {
                      const errData = await response.json();
                      throw new Error(
                        errData.error || "Failed to create payment session",
                      );
                    }

                    const { url } = await response.json();
                    window.location.href = url;
                  } catch (err: any) {
                    console.error("Payment error:", err);
                    alert("Error: " + err.message);
                  } finally {
                    setIsProcessing(false);
                  }
                }}
                className="w-full md:w-auto py-3 md:py-4 px-6 md:px-12 text-base md:text-lg font-bold text-white shadow-[0_0_20px_rgba(250,204,21,0.4)] transition-all transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed border-none bg-transparent"
                style={{
                  backgroundImage: "url('/assets/payment.png')",
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              >
                {isProcessing
                  ? "Preparing Payment..."
                  : `Confirm & Pay Deposit (AED ${(Math.ceil((finalPrice * 0.3) / 5) * 5).toLocaleString()})`}
              </Button>

              <Button
                variant="outline"
                onClick={async (e) => {
                  const btn = e.currentTarget;
                  const originalText = btn.innerHTML;
                  btn.disabled = true;
                  btn.innerHTML = '<span class="animate-pulse">Generating PDF...</span>';

                  try {
                    const element = document.getElementById("client-printable-proposal");
                    if (!element) throw new Error("Proposal content not found");

                    const opt = {
                      margin:       10,
                      filename:     `Proposal-${currentBooking.id.toUpperCase()}.pdf`,
                      image:        { type: 'jpeg', quality: 0.98 },
                      html2canvas:  { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 1024, width: 800 },
                      jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
                    };

                    await html2pdf().from(element).set(opt as any).save();
                  } catch (err) {
                    console.error("Error generating PDF:", err);
                    alert("Failed to generate PDF.");
                  } finally {
                    btn.innerHTML = originalText;
                    btn.disabled = false;
                  }
                }}
                className="w-full md:w-auto py-3 md:py-4 px-6 md:px-12 text-base md:text-lg font-bold text-white border border-gray-700 bg-[#11131A] hover:bg-gray-800 transition-colors mt-4 md:mt-0 flex items-center justify-center gap-2"
              >
                <Download size={20} />
                Download PDF
              </Button>
            </div>

            <div className="absolute left-[-9999px] top-[-9999px] overflow-hidden pointer-events-none">
              <div id="client-printable-proposal">
                <PrintableProposal
                  currentBooking={currentBooking}
                  addons={proposalData.addons || defaultAddons}
                  finalPrice={finalPrice}
                />
              </div>
            </div>

            <div className="w-full h-11 relative mt-8 flex justify-center">
              <div className="w-full max-w-3xl h-full relative">
                <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-cyan-400 to-transparent h-[2px] w-full blur-sm" />
                <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-fuchsia-500 to-transparent h-px w-full" />

                <SparklesCore
                  id="sparkles-bottom"
                  background="transparent"
                  minSize={0.5}
                  maxSize={1.5}
                  particleDensity={deviceInfo.isWindows ? 150 : 400}
                  className="w-full h-full absolute inset-0"
                  particleColor="#00E5FF"
                />

                {/* Fade out edges */}
                <div className="absolute inset-0 w-full h-full bg-[#0B0C10] [mask-image:radial-gradient(250px_40px_at_top,transparent_20%,white)]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
