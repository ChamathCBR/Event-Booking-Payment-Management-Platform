import React, { useState } from "react";
import { AlertCircle, ArrowLeft, XCircle, CheckCircle, Eye, X } from "lucide-react";
import { Button } from "../ui/Button";
import { ThemeDropdown } from "../ThemeDropdown";
import { isCorporateEvent, isSchoolEvent } from "../../store/shared";

interface ProposalAddonsProps {
  currentBooking: any;
  addons: any;
  updateAddon: (key: any, delta: number) => void;
  setAddonDirectly: (key: any, value: string | number) => void;
  setAddons: (addons: any) => void;
  confirmBookingAddons: (id: string) => void;
  rejectBookingAddons: (id: string) => void;
}

export const ProposalAddons: React.FC<ProposalAddonsProps> = React.memo(({
  currentBooking,
  addons,
  updateAddon,
  setAddonDirectly,
  setAddons,
  confirmBookingAddons,
  rejectBookingAddons,
}) => {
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

  return (
    <>
      {/* Pending Add-ons Request */}
      {currentBooking.pendingAddons && (
        <div className="px-6 mb-8 break-inside-avoid">
          <div className="bg-yellow-900/20 border border-yellow-500/30 rounded-[22px] p-6 w-full animate-in fade-in zoom-in-95 duration-300">
            <h3 className="text-yellow-400 font-display font-bold text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
              <AlertCircle size={16} /> Pending Add-on Request
            </h3>
            <p className="text-gray-300 text-sm mb-6">
              The client has requested the following changes to their add-ons:
            </p>

            <div className="space-y-3 mb-6">
              {(["extraRace", "goodieBags", "photographer", "hyperTagSession", "extraMeal", "vrAndFood"] as const).map(
                (key) => {
                  const oldVal = currentBooking.addons?.[key] || 0;
                  const newVal = currentBooking.pendingAddons![key] || 0;
                  if (oldVal === newVal) return null;

                  if (key === "extraRace" && currentBooking?.experience === "Hyper Tag") return null;

                  let label = "";
                  if (key === "extraRace")
                    label =
                      currentBooking?.experience === "Pac-Man Live"
                        ? "Extra Pac-Man Group Session"
                        : "Extra Group Race";
                  if (key === "goodieBags") label = "Goodie Bags";
                  if (key === "photographer") label = "Photographer (Hours)";
                  if (key === "hyperTagSession") label = "Extra Group Hyper Tag Session";
                  if (key === "extraMeal") label = "Extra Meal";
                  if (key === "vrAndFood") label = "VR & Food";

                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between bg-black/20 rounded-lg p-3"
                    >
                      <span className="text-white font-medium">{label}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-gray-400 font-mono">{oldVal}</span>
                        <ArrowLeft
                          size={14}
                          className="text-yellow-500 rotate-180"
                        />
                        <span className="text-yellow-400 font-bold font-mono">
                          {newVal}
                        </span>
                      </div>
                    </div>
                  );
                },
              )}
            </div>

            <div className="flex gap-4">
              <Button
                variant="outline"
                onClick={() => {
                  rejectBookingAddons(currentBooking.id);
                  setAddons(
                    currentBooking.addons || {
                      extraRace: 0,
                      goodieBags: 0,
                      photographer: 0,
                      hyperTagSession: 0,
                      pizzaPlatter: 0,
                      nachosPlatter: 0,
                      wingsPlatter: 0,
                      themedDecoration: "",
                      extraMeal: 0,
                    },
                  );
                }}
                className="text-red-400 border-red-500/30 hover:bg-red-500/10"
              >
                <XCircle size={16} className="mr-2" /> Reject Changes
              </Button>
              <Button
                onClick={() => {
                  confirmBookingAddons(currentBooking.id);
                  setAddons(currentBooking.pendingAddons!);
                }}
                className="bg-green-600 hover:bg-green-700 text-white border-0"
              >
                <CheckCircle size={16} className="mr-2" /> Accept Changes
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add-ons Section */}
      <div className="px-6 mb-8 break-inside-avoid">
        <div className="bg-[#11131A] rounded-[22px] w-full relative z-40 shadow-2xl">
          <div
            className="p-4 sm:p-6 backdrop-blur-[24px] ring-1 ring-inset ring-white/20 z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden bg-cover bg-center rounded-t-[22px]"
            style={{ backgroundImage: "url('/assets/5.png')" }}
          >
            <div className="absolute inset-0 bg-[#11131A]/60 z-0 pointer-events-none" />
            <div className="relative z-10">
              <h3 className="text-white font-display font-bold text-lg flex items-center gap-2 m-0 p-0">
                Add-Ons
              </h3>
            </div>
          </div>
          <div className="relative bg-[#11131A] rounded-b-[22px]">
            <div className="relative p-6 grid grid-cols-1 md:grid-cols-3 gap-6 z-10">
              {/* Extra Race / Pac-Man */}
              {currentBooking?.experience !== "Hyper Tag" && (
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <p className="text-white font-bold text-sm mb-1">
                    {currentBooking?.experience === "Pac-Man Live"
                      ? "Extra Pac-Man Group Session"
                      : "Extra Group Race"}
                    <span className="text-gray-500 font-normal text-xs">
                      {currentBooking?.experience === "Pac-Man Live"
                        ? " (8 pax)"
                        : ""}
                    </span>
                  </p>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED {" "}
                    {currentBooking?.experience === "Pac-Man Live" ? (
                      "1,440"
                    ) : (
                      <select
                        value={addons.extraRacePrice || 180}
                        onChange={(e) => setAddonDirectly("extraRacePrice", parseInt(e.target.value))}
                        className="bg-transparent text-[#00E5FF] border-none outline-none appearance-none cursor-pointer p-0 pr-1 hover:text-white transition-colors"
                      >
                        <option value={180} className="bg-gray-900 text-white">180</option>
                        <option value={100} className="bg-gray-900 text-white">100</option>
                      </select>
                    )} <span className="text-gray-500 font-normal">/each</span>
                  </p>
                </div>
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("extraRace", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.extraRace || ""}
                    onChange={(e) => setAddonDirectly("extraRace", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("extraRace", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>
              )}

              {/* Hyper Tag Session */}
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <p className="text-white font-bold text-sm mb-1">
                    Extra Group Hyper Tag Session
                    <span className="text-gray-500 font-normal text-xs">
                      {" (20 Minutes)"}
                    </span>
                  </p>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 99 <span className="text-gray-500 font-normal">/each</span>
                  </p>
                </div>
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("hyperTagSession", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.hyperTagSession || ""}
                    onChange={(e) => setAddonDirectly("hyperTagSession", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("hyperTagSession", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Goodie Bags */}
              {!isCorporateEvent(currentBooking) && !isSchoolEvent(currentBooking) && (
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <p className="text-white font-bold text-sm mb-1">
                    Goodie Bags
                  </p>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 50 <span className="text-gray-500 font-normal">/each</span>
                  </p>
                </div>
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("goodieBags", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.goodieBags || ""}
                    onChange={(e) => setAddonDirectly("goodieBags", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("goodieBags", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>
              )}

              {/* Photographer */}
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <p className="text-white font-bold text-sm mb-1">Photographer</p>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 800 <span className="text-gray-500 font-normal">/hour</span>
                  </p>
                </div>
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("photographer", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.photographer || ""}
                    onChange={(e) => setAddonDirectly("photographer", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("photographer", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Pizza Platter */}
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-white font-bold text-sm">Pizza Platter</p>
                    <button
                      onClick={() =>
                        setOpenPlatterPopup(
                          openPlatterPopup === "pizzaPlatter"
                            ? null
                            : "pizzaPlatter",
                        )
                      }
                      className="text-[10px] text-[#00E5FF] hover:text-white flex items-center gap-1 transition-colors font-medium uppercase tracking-wider"
                    >
                      <Eye size={12} /> See More
                    </button>
                  </div>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 250 <span className="text-gray-500 font-normal">/each</span>
                  </p>
                </div>
                {openPlatterPopup === "pizzaPlatter" && (
                  <div className="absolute inset-x-0 top-0 z-50 bg-[#11131A] backdrop-blur-sm rounded-xl border border-[#00E5FF]/30 p-4 flex flex-col shadow-2xl">
                    <div className="flex justify-between items-center mb-3">
                      <p className="text-white font-bold text-sm">
                        Pizza Platter Inclusions
                      </p>
                      <button
                        onClick={() => setOpenPlatterPopup(null)}
                        className="text-gray-400 hover:text-white transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <ul className="space-y-1.5">
                      {platterInclusions.pizzaPlatter.map((item, i) => (
                        <li
                          key={i}
                          className="text-gray-300 text-xs flex items-center gap-2"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]/60 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("pizzaPlatter", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.pizzaPlatter || ""}
                    onChange={(e) => setAddonDirectly("pizzaPlatter", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("pizzaPlatter", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Nachos Platter */}
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-white font-bold text-sm">Nachos Platter</p>
                    <button
                      onClick={() =>
                        setOpenPlatterPopup(
                          openPlatterPopup === "nachosPlatter"
                            ? null
                            : "nachosPlatter",
                        )
                      }
                      className="text-[10px] text-[#00E5FF] hover:text-white flex items-center gap-1 transition-colors font-medium uppercase tracking-wider"
                    >
                      <Eye size={12} /> See More
                    </button>
                  </div>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 250 <span className="text-gray-500 font-normal">/each</span>
                  </p>
                </div>
                {openPlatterPopup === "nachosPlatter" && (
                  <div className="absolute inset-x-0 top-0 z-50 bg-[#11131A] backdrop-blur-sm rounded-xl border border-[#00E5FF]/30 p-4 flex flex-col shadow-2xl">
                    <div className="flex justify-between items-center mb-3">
                      <p className="text-white font-bold text-sm">
                        Nachos Platter Inclusions
                      </p>
                      <button
                        onClick={() => setOpenPlatterPopup(null)}
                        className="text-gray-400 hover:text-white transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <ul className="space-y-1.5">
                      {platterInclusions.nachosPlatter.map((item, i) => (
                        <li
                          key={i}
                          className="text-gray-300 text-xs flex items-center gap-2"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]/60 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("nachosPlatter", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.nachosPlatter || ""}
                    onChange={(e) => setAddonDirectly("nachosPlatter", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("nachosPlatter", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Crispy Platter */}
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-white font-bold text-sm">Crispy Platter</p>
                    <button
                      onClick={() =>
                        setOpenPlatterPopup(
                          openPlatterPopup === "wingsPlatter"
                            ? null
                            : "wingsPlatter",
                        )
                      }
                      className="text-[10px] text-[#00E5FF] hover:text-white flex items-center gap-1 transition-colors font-medium uppercase tracking-wider"
                    >
                      <Eye size={12} /> See More
                    </button>
                  </div>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 250 <span className="text-gray-500 font-normal">/each</span>
                  </p>
                </div>
                {openPlatterPopup === "wingsPlatter" && (
                  <div className="absolute inset-x-0 top-0 z-50 bg-[#11131A] backdrop-blur-sm rounded-xl border border-[#00E5FF]/30 p-4 flex flex-col shadow-2xl">
                    <div className="flex justify-between items-center mb-3">
                      <p className="text-white font-bold text-sm">
                        Crispy Platter Inclusions
                      </p>
                      <button
                        onClick={() => setOpenPlatterPopup(null)}
                        className="text-gray-400 hover:text-white transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <ul className="space-y-1.5">
                      {platterInclusions.wingsPlatter.map((item, i) => (
                        <li
                          key={i}
                          className="text-gray-300 text-xs flex items-center gap-2"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]/60 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("wingsPlatter", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.wingsPlatter || ""}
                    onChange={(e) => setAddonDirectly("wingsPlatter", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("wingsPlatter", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Extra Meal */}
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                <div>
                  <p className="text-white font-bold text-sm mb-1">
                    Extra Meal
                  </p>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 60 <span className="text-gray-500 font-normal">/each</span>
                  </p>
                </div>
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("extraMeal", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.extraMeal || ""}
                    onChange={(e) => setAddonDirectly("extraMeal", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("extraMeal", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* VR & Food */}
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between">
                <div>
                  <p className="text-white font-bold text-sm mb-1">
                    VR & Food
                    <span className="text-gray-500 font-normal text-xs">
                      {" (per person)"}
                    </span>
                  </p>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">
                    AED 160 <span className="text-gray-500 font-normal">/person</span>
                  </p>
                </div>
                <div className="flex items-center justify-between bg-[url('/assets/addon.png')] bg-cover bg-center rounded-lg p-1 border border-gray-800">
                  <button
                    onClick={() => updateAddon("vrAndFood", -1)}
                    className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-800 rounded-md transition-colors text-lg"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    value={addons.vrAndFood || ""}
                    onChange={(e) => setAddonDirectly("vrAndFood", e.target.value)}
                    className="w-12 bg-transparent text-white font-bold text-sm text-center outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    placeholder=""
                  />
                  <button
                    onClick={() => updateAddon("vrAndFood", 1)}
                    className="w-8 h-8 flex items-center justify-center text-[#00E5FF] hover:text-white hover:bg-[#00E5FF]/20 rounded-md transition-colors text-lg"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Themed Decoration */}
              {!isCorporateEvent(currentBooking) && !isSchoolEvent(currentBooking) && (
              <div className="relative z-10 bg-gray-950/40 rounded-xl p-4 border border-gray-800/80 flex flex-col justify-between overflow-visible">
                <div>
                  <p className="text-white font-bold text-sm mb-1">
                    Themed Decoration
                  </p>
                  <p className="text-[#00E5FF] text-xs font-mono mb-4">AED 500</p>
                </div>
                <ThemeDropdown
                  value={addons.themedDecoration}
                  onChange={(val) => setAddonDirectly("themedDecoration", val)}
                />
              </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
});
