import React, { useMemo, useEffect } from "react";
import { useStore, calculateAddonsPrice } from "../store";
import { calculateEventEndTime, buildExtendedTimeline } from "../lib/scheduling";
import { useDevice } from "../lib/useDevice";
import { Button } from "./ui/Button";
import { BackgroundBeamsMobile } from "./ui/background-beams-mobile";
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
  AlertTriangle,
  Send,
  FileText,
  Printer,
  Mail,
  Zap,
  Utensils,
  X,
  Camera,
  Download,
} from "lucide-react";
import html2pdf from "html2pdf.js";
import { PrintableProposal } from "./proposal/PrintableProposal";
import { GoKartIcon, VRHeadsetIcon } from "./ui/CustomIcons";
import { generateInvoiceHtml, sendInvoiceEmail } from "../services/invoice";
import { motion, AnimatePresence } from "framer-motion";
import { cn, getExperienceDescription } from "@/lib/utils";
import { CarouselDemo } from "./RoomCarousel";
import { EventFlow } from "./EventFlow";
import { LampContainer } from "./ui/lamp";

export const MobileClientProposalView: React.FC = () => {
  const currentBooking = useStore(state => state.currentBooking);
  const bookings = useStore(state => state.bookings);
  const deviceInfo = useDevice();

  const [termsAccepted, setTermsAccepted] = React.useState(false);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [isRoomPopupOpen, setIsRoomPopupOpen] = React.useState(false);
  const [showInvoiceMenu, setShowInvoiceMenu] = React.useState(false);
  const [isEmailing, setIsEmailing] = React.useState(false);
  const [isTimelineReady, setIsTimelineReady] = React.useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsTimelineReady(true);
    }, 800);
    return () => clearTimeout(timer);
  }, []);

  // Lock body scroll when room popup is open (prevents iOS scroll-through)
  useEffect(() => {
    if (isRoomPopupOpen) {
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = ''; };
    }
  }, [isRoomPopupOpen]);

  const calculatedEndTime = useMemo(() => {
    const addons =
      currentBooking?.proposalData?.addons || currentBooking?.addons;
    return calculateEventEndTime(
      currentBooking?.timeline,
      currentBooking?.time,
      addons,
      currentBooking?.experience,
      currentBooking?.groupSize
    );
  }, [currentBooking]);

  if (!currentBooking) {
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
          <AlertTriangle className="mx-auto text-red-500 mb-4" size={48} />
          <h2 className="text-2xl font-bold text-white mb-2">
            Proposal No Longer Available
          </h2>
          <p className="text-gray-400 text-sm">
            This booking has been {currentBooking.status}. If you believe this is
            an error or would like to make a new booking, please contact our
            events team.
          </p>
        </div>
      </div>
    );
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

  const totalDiscounts = (currentBooking.transactions || [])
    .filter((tx: any) => tx.type === 'discount')
    .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0);

  const safeTotalPrice = Number(currentBooking.totalPrice) || 0;
  const addonsPrice = calculateAddonsPrice(currentBooking, proposalData.addons || currentBooking.addons || defaultAddons);
  const calculatedFinalPrice = Math.max(0, safeTotalPrice + addonsPrice - totalDiscounts);
  const finalPrice = Number(currentBooking.proposalData?.finalPrice) || calculatedFinalPrice || 0;

  const renderGanttChart = () => {
    if (!currentBooking.timeline || currentBooking.timeline.length === 0) {
      if (!isTimelineReady) {
        return (
          <div className="bg-gray-900/40 border border-dashed border-gray-800 rounded-xl p-6 text-center animate-pulse">
            <Clock className="text-gray-600 mx-auto mb-3" size={32} />
            <p className="text-gray-500 text-sm">Generating your timeline...</p>
          </div>
        );
      }
      return (
        <div className="bg-gray-900/40 border border-dashed border-gray-800 rounded-xl p-6 text-center">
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

    return (
      <EventFlow
        timeline={extendedTimeline}
        time={currentBooking.time}
        disableBeams
        booking={currentBooking}
      />
    );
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
            "flex gap-4 p-4 rounded-xl transition-all duration-300",
            isClickable
              ? "active:scale-95 cursor-pointer bg-white/5 border border-white/10"
              : "",
          )}
          onClick={onClick}
        >
          <div className="relative w-[75px] h-[75px] flex items-center justify-center shrink-0">
            {isImagePath ? (
              <img
                src={icon}
                alt=""
                className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
              />
            ) : IconComponent ? (
              <IconComponent
                size={44}
                className="text-neon-blue filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
              />
            ) : (
              <span className="text-[31px] leading-none">{icon}</span>
            )}
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2.5">
              <strong className="text-white block text-[17.5px] font-bold">
                {title}
              </strong>
              {isClickable && (
                <div className="text-[10px] uppercase tracking-wider text-neon-blue font-bold px-2 py-[3px] rounded bg-neon-blue/10 border border-neon-blue/20">
                  View
                </div>
              )}
            </div>
            <p className="text-gray-400 text-[15px] mt-1.5 leading-relaxed">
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
        <ul className="grid grid-cols-1 gap-3">
          {inclusionItem(
            "/assets/icon_chaos_karts_v1.png",
            "Karting Sessions",
            "Enjoy thrilling karting races on our state-of-the-art track (20 mins/session).",
            () =>
              window.open("https://www.instagram.com/chaoskartsuae", "_blank"),
          )}
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Action-packed VR games (firefights, bomb defusing, zombie survival).",
            () => window.open("https://hypertag.ae/", "_blank"),
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage",
                "Pizzas, nachos, chicken tenders, mozzarella sticks, drinks.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Exclusive corporate room for presentations and relaxing.",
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
        <ul className="grid grid-cols-1 gap-3">
          {inclusionItem(
            "/assets/pacman_iso_glossy_transparent_nobase.png",
            "Pac-Man Live",
            "The iconic arcade classic bursts into reality in this immersive adventure.",
          )}
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Action-packed VR games (firefights, bomb defusing, zombie survival).",
            () => window.open("https://hypertag.ae/", "_blank"),
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage",
                "Pizzas, nachos, chicken tenders, mozzarella sticks, drinks.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Exclusive corporate room for presentations and relaxing.",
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
        <ul className="grid grid-cols-1 gap-3">
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Action-packed VR games (firefights, bomb defusing, zombie survival).",
            () => window.open("https://hypertag.ae/", "_blank"),
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage",
                "Pizzas, nachos, chicken tenders, mozzarella sticks, drinks.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Exclusive corporate room for presentations and relaxing.",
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
        <ul className="grid grid-cols-1 gap-3">
          {inclusionItem(
            "/assets/icon_chaos_karts_v1.png",
            "Karting Sessions",
            "Enjoy thrilling karting races on our state-of-the-art track (20 mins/session).",
            () =>
              window.open("https://www.instagram.com/chaoskartsuae", "_blank"),
          )}
          {inclusionItem(
            "/assets/pacman_iso_glossy_transparent_nobase.png",
            "Pac-Man Live",
            "The iconic arcade classic bursts into reality in this immersive adventure.",
          )}
          {inclusionItem(
            "/assets/hyper_tag_icon.png",
            "Hyper Tag",
            "Action-packed VR games (firefights, bomb defusing, zombie survival).",
            () => window.open("https://hypertag.ae/", "_blank"),
          )}
          {currentBooking.corporatePackage === "Full" && (
            <>
              {inclusionItem(
                "/assets/fb.png",
                "Food & Beverage",
                "Pizzas, nachos, chicken tenders, mozzarella sticks, drinks.",
              )}
              {inclusionItem(
                "/assets/cr.png",
                "Corporate Room",
                "Exclusive corporate room for presentations and relaxing.",
              )}
            </>
          )}
        </ul>
      );
    }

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
      : "An immersive 20m racing experience combining karting & gaming.";

    const mainIcon = isPacMan
      ? "/assets/pacman_iso_glossy_transparent_nobase.png"
      : isChaosKarts
        ? "/assets/icon_chaos_karts_v1.png"
        : GoKartIcon;
    const mainClick = isPacMan
      ? undefined
      : () => window.open("https://www.instagram.com/chaoskartsuae", "_blank");

    return (
      <ul className="grid grid-cols-1 gap-3">
        {!isHyperTag && inclusionItem(mainIcon, mainTitle, mainDesc, mainClick)}
        {inclusionItem(
          "/assets/hyper_tag_icon.png",
          "Hyper Tag",
          "Fast-paced VR world with teamwork and quick reflexes.",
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
          "Balloon Arch, Decorations, Plates, Cutlery & Cake Stand.",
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
      <div
        style={{
          background:
            "linear-gradient(to bottom right, #000033, #0044ff, #00d4ff)",
        }}
        className="relative rounded-[22px] p-[2px] overflow-hidden group shadow-lg"
      >
        <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] p-5 w-full h-full">
          {!deviceInfo.isAndroid && <BackgroundBeamsMobile className="opacity-30" />}
          <div className="relative z-10 flex flex-col">
            <div className="bg-[#0B0C10] rounded-xl border border-gray-800/50 overflow-hidden">
              <div className="p-4 sm:p-6 bg-[#11131A] ring-1 ring-inset ring-white/10 flex justify-between items-center">
                <h2 className="text-xl font-display font-bold text-white uppercase flex items-center gap-2">
                  <Zap size={20} className="text-[#00E5FF] shrink-0" />{" "}
                  UPGRADES & ADD-ONS
                </h2>
              </div>
              <div className="p-4">
                <ul className="grid grid-cols-1 gap-3">
                  {addonsList.map((addon, idx) => {
                    const isImagePath = typeof addon.icon === "string" && addon.icon.startsWith("/");
                    const IconComponent = typeof addon.icon === "string" ? null : addon.icon;
                    return (
                      <li key={idx} className="flex gap-4 p-4 rounded-xl transition-all duration-300 bg-white/5 border border-white/10">
                        <div className="relative w-[75px] h-[75px] flex items-center justify-center shrink-0">
                          {isImagePath ? (
                            <img
                              src={addon.icon as string}
                              alt=""
                              className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                            />
                          ) : IconComponent ? (
                            <IconComponent
                              size={44}
                              className="text-neon-blue filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center border border-white/10">
                              <Zap size={24} className="text-neon-blue" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 flex flex-col justify-center">
                          <strong className="text-white block text-[17.5px] font-bold">
                            {addon.title}
                          </strong>
                          <p className="text-gray-400 text-[15px] mt-1.5 leading-relaxed">
                            {addon.desc}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="min-h-[100dvh] relative w-full bg-[#0B0C10] overflow-x-clip"
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom) + 3rem)",
      }}
    >
      {/* Background aesthetics — skip Three.js MagicRings on mobile devices (prevents crashes and freezes) */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        {!(deviceInfo.isMobile || deviceInfo.isTouchDevice) ? (
          <React.Suspense fallback={null}>
            <MagicRings
              colors={["#00f3ff", "#3BAAFF", "#9B5BFF", "#E03FBB", "#FF5533"]}
              speed={0.8}
              ringCount={5}
              opacity={0.4}
            />
          </React.Suspense>
        ) : (
          <div className="w-full h-full" style={{
            background: 'radial-gradient(ellipse at 50% 50%, rgba(0,243,255,0.08) 0%, rgba(59,170,255,0.05) 25%, rgba(155,91,255,0.03) 50%, transparent 70%)',
          }} />
        )}
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,243,255,0.03),transparent_60%)] pointer-events-none"></div>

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
              className="fixed inset-0 m-auto w-[92vw] max-w-lg h-[80vh] max-h-[600px] bg-[#0B0C10] rounded-2xl border border-gray-800 z-[101] shadow-[0_0_40px_rgba(0,0,0,0.6)] flex flex-col"
            >
              <div className="flex items-center justify-between p-5 border-b border-gray-800">
                <div>
                  <h3 className="text-xl font-bold font-display text-white">
                    Private Room
                  </h3>
                  <p className="text-gray-400 text-xs">
                    40 Minutes of exclusive party space
                  </p>
                </div>
                <button
                  onClick={() => setIsRoomPopupOpen(false)}
                  className="p-2 rounded-full bg-gray-900 text-gray-400"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto custom-scrollbar p-4">
                <CarouselDemo />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="relative z-10 w-full flex flex-col">
        {deviceInfo.isAndroid ? (
          <div className="w-full bg-transparent pt-8 pb-0 text-center z-50 min-h-[150px] flex items-center justify-center">
            <div className="relative z-20 w-full max-w-sm mx-auto flex flex-col items-center mt-4">
              <motion.h1
                initial={{ opacity: 0.5, y: 50 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.8, ease: "easeInOut" }}
                className="text-2xl font-display font-bold text-white mb-1 uppercase tracking-widest title-glow"
              >
                Your Proposal is Ready!
              </motion.h1>
              <motion.div
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                transition={{ delay: 0.8, duration: 1 }}
                className="w-full h-8 relative mt-1"
              >
                <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-cyan-400 to-transparent h-[1px] w-full" />
                <div 
                  className="w-full h-full absolute inset-0"
                  style={{
                    background: 'radial-gradient(ellipse 150px 20px at top center, rgba(0,229,255,0.15), transparent)',
                    maskImage: 'radial-gradient(150px 20px at top, transparent 20%, white)',
                    WebkitMaskImage: 'radial-gradient(150px 20px at top, transparent 20%, white)',
                  }}
                />
              </motion.div>
            </div>
          </div>
        ) : (
          <LampContainer className="w-full bg-transparent pt-4 pb-0 text-center z-50 min-h-[150px] flex items-center justify-center">
            <div className="relative z-20 w-full max-w-sm mx-auto flex flex-col items-center mt-4">
              <motion.h1
                initial={{ opacity: 0.5, y: 50 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.8, ease: "easeInOut" }}
                className="text-2xl font-display font-bold text-white mb-1 uppercase tracking-widest title-glow"
              >
                Your Proposal is Ready!
              </motion.h1>
              <motion.div
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                transition={{ delay: 0.8, duration: 1 }}
                className="w-full h-8 relative mt-1"
              >
                <div className="absolute inset-x-0 top-0 bg-gradient-to-r from-transparent via-cyan-400 to-transparent h-[1px] w-full" />
                <div 
                  className="w-full h-full absolute inset-0"
                  style={{
                    background: 'radial-gradient(ellipse 150px 20px at top center, rgba(0,229,255,0.15), transparent)',
                    maskImage: 'radial-gradient(150px 20px at top, transparent 20%, white)',
                    WebkitMaskImage: 'radial-gradient(150px 20px at top, transparent 20%, white)',
                  }}
                />
              </motion.div>
            </div>
          </LampContainer>
        )}

        <div className="px-4 py-6 flex flex-col gap-6">
          {/* Booking Details Container */}
          <div
            style={{
              background:
                "linear-gradient(to bottom right, #000033, #0044ff, #00d4ff)",
            }}
            className="relative rounded-[22px] p-[2px] overflow-hidden group shadow-lg"
          >
            <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] w-full h-full">
              <div className="relative z-10 p-4 sm:p-6 bg-[#11131A] ring-1 ring-inset ring-white/10 flex justify-between items-center">
                <h2 className="text-xl font-display font-bold text-white uppercase flex items-center gap-2">
                  <CalendarCheck
                    size={20}
                    className="text-[#00E5FF] shrink-0"
                  />{" "}
                  BOOKING DETAILS
                </h2>
              </div>
            {!deviceInfo.isAndroid && <BackgroundBeamsMobile className="opacity-30" />}
              <div className="relative z-10 p-5">
                <div className="space-y-6">
                  {/* Experience Logo */}
                  <div className="flex items-center justify-center w-full pb-6 border-b border-gray-800/50">
                    {currentBooking.experience === "Chaos Karts" ? (
                      <img
                        src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png"
                        alt="Chaos Karts"
                        className="h-[120px] w-auto object-contain"
                      />
                    ) : currentBooking.experience === "Pac-Man Live" ? (
                      <img
                        src="/assets/pacman-logo-front.png"
                        alt="Pac-Man Live"
                        className="h-[150px] w-auto object-contain"
                      />
                    ) : currentBooking.experience === "Hyper Tag" ? (
                      <img
                        src="/assets/hypert.png"
                        alt="Hyper Tag"
                        className="h-[235px] w-auto object-contain"
                      />
                    ) : (
                      <p className="text-neon-pink font-display font-bold text-[22px] tracking-wide text-center">
                        {currentBooking.experience === "Both"
                          ? "Chaos Karts + Pac-Man Live"
                          : currentBooking.experience}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-6">
                    {/* Event Date */}
                    <div className="flex items-center gap-5">
                      <img
                        src="/assets/icon_date_white.png"
                        className="w-[64px] h-[64px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Date"
                      />
                      <div>
                        <p className="text-gray-400 text-[13px] uppercase tracking-wider font-semibold mb-1">
                          Date
                        </p>
                        <p className="text-white font-bold text-[18px] tracking-tight">
                          {currentBooking.date
                            ? new Date(currentBooking.date).toLocaleDateString(
                                "en-US",
                                {
                                  weekday: "long",
                                  month: "long",
                                  day: "numeric",
                                  year: "numeric",
                                },
                              )
                            : "Date TBD"}
                        </p>
                      </div>
                    </div>

                    {/* Start Time */}
                    <div className="flex items-center gap-5">
                      <img
                        src="/assets/icon_time_white.png"
                        className="w-[64px] h-[64px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Time"
                      />
                      <div>
                        <p className="text-gray-400 text-[13px] uppercase tracking-wider font-semibold mb-1">
                          Time
                        </p>
                        <p className="text-white font-bold text-[18px] tracking-tight">
                          {currentBooking.time || "Time TBD"}
                          {calculatedEndTime ? ` - ${calculatedEndTime}` : ""}
                        </p>
                      </div>
                    </div>

                    {/* Group Size */}
                    <div className="flex items-center gap-5">
                      <img
                        src="/assets/icon_group_white.png"
                        className="w-[64px] h-[64px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Group"
                      />
                      <div>
                        <p className="text-gray-400 text-[13px] uppercase tracking-wider font-semibold mb-1">
                          Group Size
                        </p>
                        <p className="text-white font-bold text-[18px] tracking-tight">
                          {currentBooking.groupSize} Pax
                        </p>
                      </div>
                    </div>

                    {/* Primary Contact */}
                    <div className="flex items-center gap-5 overflow-hidden">
                      <img
                        src="/assets/icon_contact_white.png"
                        className="w-[64px] h-[64px] object-contain shrink-0 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                        alt="Contact"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-gray-400 text-[13px] uppercase tracking-wider font-semibold mb-1">
                          Contact
                        </p>
                        <p className="text-white font-bold text-[18px] mb-0.5 tracking-tight truncate">
                          {currentBooking.customer.name || "Name TBD"}
                        </p>
                        <span className="text-gray-400 text-[13px] font-medium tracking-tight block truncate">
                          {currentBooking.customer.email ||
                            "Email Not Provided"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Celebrant Section - If Birthday */}
                  {currentBooking.eventType === "Birthday" && (
                    <>
                      <div className="h-px w-full bg-gray-800/30 mt-6 mb-4" />
                      <div className="flex flex-col items-center justify-center gap-1 text-center">
                        <p className="text-[32px] sm:text-[40px] md:text-[48px] font-display font-black tracking-widest uppercase bg-[linear-gradient(to_right,#3BAAFF,#9B5BFF,#E03FBB,#FF5533)] text-transparent bg-clip-text drop-shadow-sm leading-tight break-words [overflow-wrap:anywhere]">
                          {currentBooking.celebrantName || "Celebrant"} turning{" "}
                          {currentBooking.celebrantAge || "?"}
                        </p>
                      </div>
                    </>
                  )}

                  {/* Corporate Section - If Corporate */}
                  {currentBooking.eventType === "Corporate" && currentBooking.companyName && (
                    <>
                      <div className="h-px w-full bg-gray-800/30 mt-6 mb-4" />
                      <div className="flex flex-col items-center justify-center gap-1 text-center">
                        <p className="text-[32px] sm:text-[40px] md:text-[48px] font-display font-black tracking-widest uppercase bg-[linear-gradient(to_right,#BF953F,#FCF6BA,#B38728,#FBF5B7)] text-transparent bg-clip-text drop-shadow-sm leading-tight break-words [overflow-wrap:anywhere]">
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
            </div>
          </div>
        </div>

        {/* Package Inclusions */}
        <div
          style={{
            background:
              "linear-gradient(to bottom right, #2a0845, #6441A5, #FF00FF)",
          }}
          className="relative rounded-[22px] p-[2px] overflow-hidden group shadow-lg"
        >
          <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] p-5 w-full h-full">
            {!deviceInfo.isAndroid && <BackgroundBeamsMobile className="opacity-30" />}
            <div className="relative z-10 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                {currentBooking.experience === "Chaos Karts" ? (
                  <img
                    src="/assets/chaos_karts_white_neon_text_v2_1774553562867.png"
                    alt="Chaos Karts"
                    className="h-[128px] w-auto object-contain"
                  />
                ) : currentBooking.experience === "Pac-Man Live" ? (
                  <img
                    src="/assets/pacman-logo-front.png"
                    alt="Pac-Man Live"
                    className="h-[128px] w-auto object-contain"
                  />
                ) : currentBooking.experience === "Hyper Tag" ? (
                  <img
                    src="/assets/hypert.png"
                    alt="Hyper Tag"
                    className="h-[200px] w-auto object-contain"
                  />
                ) : (
                  <p className="text-neon-pink font-display font-bold text-xl leading-none">
                    {currentBooking.experience === "Both"
                      ? "Chaos Karts +\nPac-Man Live"
                      : currentBooking.experience}
                  </p>
                )}
                <div className="bg-gray-900 px-3 py-1.5 rounded-full border border-gray-800/50 flex items-center gap-1.5">
                  <Users size={12} className="text-gray-400" />
                  <span className="text-gray-300 text-[10px] font-bold">
                    {currentBooking.groupSize} PAX
                  </span>
                </div>
              </div>

              <div className="bg-[#0B0C10] rounded-xl border border-gray-800/50 overflow-hidden">
                <div className="p-4 sm:p-6 bg-[#11131A] ring-1 ring-inset ring-white/10 flex justify-between items-center">
                  <h2 className="text-xl font-display font-bold text-white uppercase flex items-center gap-2">
                    <Gift size={20} className="text-[#FF00FF] shrink-0" />{" "}
                    PACKAGE INCLUSIONS
                  </h2>
                </div>
                <div className="p-4">{renderInclusions()}</div>
              </div>
            </div>
          </div>
        </div>

        {renderAddons()}

        {/* Event Timeline */}
        <div
          style={{
            background:
              "linear-gradient(to bottom right, #1a2a6c, #b21f1f, #fdbb2d)",
          }}
          className="relative rounded-[22px] p-[2px] overflow-hidden group shadow-lg"
        >
          <div className="relative z-10 overflow-hidden bg-[#11131A] rounded-[20px] p-4 w-full h-full">
            {!deviceInfo.isAndroid && <BackgroundBeamsMobile className="opacity-30" />}
            <div className="relative z-10">{renderGanttChart()}</div>
          </div>
        </div>

        {/* Summary and Checkout Sticky/Bottom Box */}
        <div
          style={{
            background:
              "linear-gradient(to bottom right, #000000, #FF00FF, #00E5FF)",
          }}
          className="relative rounded-[26px] p-[2px] overflow-hidden group shadow-[0_-5px_30px_rgba(0,0,0,0.5)] mt-4"
        >
          <div className="relative z-10 overflow-hidden bg-gradient-to-b from-[#11131A] to-[#0B0C10] rounded-[24px] p-6 w-full h-full">
            {!deviceInfo.isAndroid && <BackgroundBeamsMobile className="opacity-30" />}
            <div className="flex flex-col gap-1 mb-6">
              <p className="text-gray-400 text-[10px] tracking-[0.2em] uppercase font-bold">
                TOTAL ESTIMATE
              </p>
              <p className="text-3xl font-display font-bold text-white tracking-wide">
                AED {finalPrice.toLocaleString()}
              </p>
            </div>

            {/* Booking & Payment Terms */}
            <div className="w-full mb-5">
              <p className="text-gray-400 text-[12.5px] uppercase font-bold tracking-[0.2em] mb-3">
                Booking & Payment Terms
              </p>
              <div className="bg-[#0B0C10] border border-gray-800/50 rounded-xl p-4 space-y-3 mb-4">
                <div className="flex gap-2.5 items-start">
                  <span className="text-[#00E5FF] text-[15px] mt-0.5 shrink-0">
                    •
                  </span>
                  <p className="text-gray-300 text-[15px] leading-relaxed">
                    Cancellations, changes to the package or reschedule
                    requests have to be communicated{" "}
                    <strong className="text-white">72 hours prior</strong>.
                  </p>
                </div>
                <div className="flex gap-2.5 items-start">
                  <span className="text-[#00E5FF] text-[15px] mt-0.5 shrink-0">
                    •
                  </span>
                  <p className="text-gray-300 text-[15px] leading-relaxed">
                    Outside food is not permitted in the venue. Only a{" "}
                    <strong className="text-white">cake is permitted</strong>{" "}
                    for birthdays and other celebrations.
                  </p>
                </div>
                {currentBooking.eventType !== "Corporate" && (
                  <>
                    <div className="flex gap-2.5 items-start">
                      <span className="text-[#00E5FF] text-[15px] mt-0.5 shrink-0">
                        •
                      </span>
                      <p className="text-gray-300 text-[15px] leading-relaxed">
                        Price of the birthday packages are set and{" "}
                        <strong className="text-white">cannot be changed</strong>{" "}
                        if fewer participants attend the event on the day.
                      </p>
                    </div>
                    <div className="flex gap-2.5 items-start">
                      <span className="text-[#00E5FF] text-[15px] mt-0.5 shrink-0">
                        •
                      </span>
                      <p className="text-gray-300 text-[15px] leading-relaxed">
                        Minimum height for racers is{" "}
                        <strong className="text-white">125cm</strong>.
                      </p>
                    </div>
                  </>
                )}
              </div>
              <label className="flex items-start gap-3 cursor-pointer group bg-[#0B0C10] p-3 rounded-lg border border-gray-800/50">
                <div className="relative flex items-center justify-center shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    className="peer appearance-none w-4 h-4 border border-gray-500 rounded-sm bg-transparent checked:bg-[#00E5FF] checked:border-[#00E5FF] transition-all cursor-pointer"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                  />
                  <svg
                    className="absolute w-3 h-3 text-black pointer-events-none opacity-0 peer-checked:opacity-100"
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
                <span className="text-gray-300 text-[15px] leading-tight">
                  I agree to the booking & payment terms above
                </span>
              </label>
            </div>

            {/* Invoice Button — Corporate proposals only */}
            {currentBooking.eventType === 'Corporate' && (
              <div className="relative mb-4 flex justify-center">
                <Button
                  variant="outline"
                  className="w-full py-3 text-sm font-bold gap-2 border-gray-700 bg-gray-900 hover:bg-gray-800 text-white rounded-xl"
                  onClick={() => setShowInvoiceMenu(!showInvoiceMenu)}
                >
                  <FileText size={16} /> Invoice
                </Button>

                {showInvoiceMenu && (
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-48 bg-[#11131A] border border-gray-800 shadow-2xl rounded-xl overflow-hidden z-50">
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
              className="w-full py-4 text-sm font-bold text-black shadow-[0_0_20px_rgba(250,204,21,0.4)] transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed uppercase tracking-wider rounded-xl border-none bg-transparent"
              style={{
                backgroundImage: "url('/assets/payment.png')",
                backgroundSize: "cover",
                backgroundPosition: "center",
              }}
            >
              {isProcessing
                ? "PROCESSING..."
                : `PAY DEPOSIT (AED ${(Math.ceil((finalPrice * 0.3) / 5) * 5).toLocaleString()})`}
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
              className="w-full py-4 text-sm font-bold text-white border border-gray-700 bg-[#11131A] hover:bg-gray-800 transition-colors mt-4 flex items-center justify-center gap-2 rounded-xl"
            >
              <Download size={20} />
              DOWNLOAD PDF
            </Button>

            <div className="absolute left-[-9999px] top-[-9999px] overflow-hidden pointer-events-none">
              <div id="client-printable-proposal">
                <PrintableProposal
                  currentBooking={currentBooking}
                  addons={proposalData.addons || defaultAddons}
                  finalPrice={finalPrice}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
