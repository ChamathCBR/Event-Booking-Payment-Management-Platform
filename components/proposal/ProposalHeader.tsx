import React from "react";
import { CheckCircle, AlertCircle, Send, XCircle, Home, Edit, Split } from "lucide-react";
import { SparklesCore } from "../ui/sparkles";
import { Button } from "../ui/Button";

interface ProposalHeaderProps {
  currentBooking: any;
  resetBooking: () => void;
  setView: (view: string) => void;
  setModalOpen: (open: boolean) => void;
  generateTimeline: (id: string) => void;
}

export const ProposalHeader: React.FC<ProposalHeaderProps> = ({
  currentBooking,
  resetBooking,
  setView,
  setModalOpen,
  generateTimeline,
}) => {
  return (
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
          {currentBooking.status === "confirmed" && <CheckCircle size={16} />}
          {currentBooking.status === "declined" && <XCircle size={16} />}
          {currentBooking.status === "cancelled" && <XCircle size={16} />}
          {currentBooking.status === "proposal sent" && <Send size={16} />}
          {currentBooking.status === "inquiry" && <AlertCircle size={16} />}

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
          {currentBooking.timeline && currentBooking.timeline.length > 0 && (
            <Button
              variant="outline"
              onClick={() => setView("timeline")}
              className="text-sm px-4 py-2 h-auto text-yellow-400 border-yellow-400 hover:bg-yellow-400/10 font-bold rounded-md bg-transparent backdrop-blur-sm shadow-sm shadow-yellow-400/10"
            >
              <Split size={16} className="mr-2 rotate-90" /> Edit Timeline
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
