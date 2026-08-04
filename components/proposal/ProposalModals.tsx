import React from "react";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "../ui/Button";

interface ProposalModalsProps {
  currentBooking: any;
  isDeclineModalOpen: boolean;
  setIsDeclineModalOpen: (open: boolean) => void;
  declineReason: string;
  setDeclineReason: (reason: string) => void;
  declineFeedback: string;
  setDeclineFeedback: (feedback: string) => void;
  handleSubmitDecline: () => void;
}

export const ProposalModals: React.FC<ProposalModalsProps> = ({
  currentBooking,
  isDeclineModalOpen,
  setIsDeclineModalOpen,
  declineReason,
  setDeclineReason,
  declineFeedback,
  setDeclineFeedback,
  handleSubmitDecline,
}) => {
  if (!isDeclineModalOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="bg-[#11131A] border border-red-500/30 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden relative animate-in fade-in zoom-in-95 duration-300">
        <div className="p-6">
          <div className="flex justify-between items-start mb-4">
            <h3 className="text-xl font-display font-bold text-white flex items-center gap-2">
              <AlertTriangle className="text-red-500" size={24} />
              {currentBooking.status === "declined"
                ? "Edit Decline Reason"
                : "Decline Booking"}
            </h3>
            <button
              onClick={() => setIsDeclineModalOpen(false)}
              className="text-gray-400 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          <p className="text-gray-400 text-sm mb-6">
            {currentBooking.status === "declined"
              ? "Update the reason for declining this booking."
              : "Please select a reason for declining this booking. This helps us improve our services."}
          </p>

          <div className="space-y-3 mb-6">
            {[
              "Too Expensive",
              "Date Or Time Not Available",
              "Found A Better Option",
              "Client Cancellation",
              "No Response",
              "Height Restriction",
              "Not Enough Attendees",
            ].map((reason) => (
              <label
                key={reason}
                className={`flex items-center p-3 rounded-lg border cursor-pointer transition-all ${
                  declineReason === reason
                    ? "border-red-500 bg-red-500/5 text-white"
                    : "border-gray-800 bg-transparent text-gray-400 hover:border-gray-700"
                }`}
              >
                <input
                  type="radio"
                  name="declineReason"
                  value={reason}
                  checked={declineReason === reason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  className="hidden"
                />
                <div
                  className={`w-4 h-4 rounded-full border mr-3 flex items-center justify-center transition-colors ${declineReason === reason ? "border-red-500" : "border-gray-600"}`}
                >
                  {declineReason === reason && (
                    <div className="w-2 h-2 rounded-full bg-red-500" />
                  )}
                </div>
                <span className="text-sm font-medium">{reason}</span>
              </label>
            ))}
          </div>

          <div className="mb-6">
            <label className="text-xs uppercase text-gray-500 font-bold tracking-wider mb-2 block">
              ADDITIONAL FEEDBACK
            </label>
            <textarea
              value={declineFeedback}
              onChange={(e) => setDeclineFeedback(e.target.value)}
              placeholder="Any extra details..."
              className="w-full bg-[#0D0F14] border border-gray-800/50 rounded-lg p-3 text-white text-sm focus:border-red-500/50 outline-none h-24 resize-none transition-colors"
            />
          </div>

          <div className="flex gap-4">
            <Button
              variant="ghost"
              fullWidth
              onClick={() => setIsDeclineModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              fullWidth
              onClick={handleSubmitDecline}
              disabled={!declineReason}
              className={`${!declineReason ? "opacity-50 cursor-not-allowed" : "bg-red-600 hover:bg-red-700 text-white border-0"}`}
            >
              {currentBooking.status === "declined"
                ? "Update"
                : "Confirm Decline"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
