import React, { useState } from "react";
import { authFetch } from "../../lib/authFetch";
import { ArrowLeft, CheckCircle, PlusCircle, Split, Send, Activity, AlertCircle, XCircle, Edit, RefreshCw, Lock, Copy, Mail } from "lucide-react";
import { Button } from "../ui/Button";
import { NoiseBackground } from "../ui/noise-background";
import { sendProposalEmail, sendConfirmationEmail } from "../../services/email";

interface ProposalActionsProps {
  currentBooking: any;
  finalPrice: number;
  addons: any;
  resetBooking: () => void;
  setView: (view: string) => void;
  generateTimeline: (id: string) => void;
  handleConfirm: () => void;
  setDeclineType: (type: "decline" | "cancel") => void;
  setIsDeclineModalOpen: (open: boolean) => void;
  cancelBooking: (id: string, reason: string, feedback: string) => void;
  reinstateBooking: (id: string) => void;
  saveProposalData: (id: string, data: any) => void;
  markProposalSent: (id: string) => void;
}

export const ProposalActions: React.FC<ProposalActionsProps> = ({
  currentBooking,
  finalPrice,
  addons,
  resetBooking,
  setView,
  generateTimeline,
  handleConfirm,
  setDeclineType,
  setIsDeclineModalOpen,
  cancelBooking,
  reinstateBooking,
  saveProposalData,
  markProposalSent,
}) => {
  return (
    <>
      {/* Total Cost */}
      {currentBooking.status !== "inquiry" && (
        <div className="px-6">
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
      <div className="bg-[#0B0C10] p-6 flex flex-wrap gap-4 justify-between items-center border-t border-gray-800/50">
        <Button
          variant="ghost"
          onClick={() => {
            // we'd need goBack here, but let's just use window.history.back or fallback to resetBooking depending on how it's used
            // actually since it's props based we should assume resetBooking acts as goBack since we changed it earlier, wait no
            resetBooking();
          }}
          className="text-sm border border-gray-800 hover:bg-gray-800/50"
        >
          <ArrowLeft size={16} className="mr-2" /> Back
        </Button>

        <div className="flex flex-wrap gap-4">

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
                      btn.innerHTML = '<span class="animate-pulse">Preparing Session...</span>';
                      console.log("Fetching Stripe checkout session...");
                      const stripeRes = await fetch("/api/create-checkout-session", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ booking: currentBooking, finalPrice }),
                      });

                      if (!stripeRes.ok) {
                        const errData = await stripeRes.json();
                        throw new Error(errData.error || "Failed to create Stripe session");
                      }

                      const { url: checkoutUrl } = await stripeRes.json();
                      console.log("Got Stripe URL:", checkoutUrl);

                      // 2. Save the proposal data to standard state
                      saveProposalData(currentBooking.id, {
                        addons,
                        finalPrice,
                        checkoutUrl,
                      });

                      // 3. Generate Email HTML
                      btn.innerHTML = '<span class="animate-pulse">Generating Email...</span>';
                      const html = await sendProposalEmail(currentBooking, addons, finalPrice, checkoutUrl);

                      // 4. Send Email Directly
                      btn.innerHTML = '<span class="animate-pulse">Sending to Client...</span>';
                      const emailRes = await authFetch("/api/send-proposal", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          to: currentBooking.customer.email,
                          subject: `Your Booking Proposal: ${currentBooking.experience === "Both" ? "Full Arena" : currentBooking.experience}`,
                          htmlContent: html,
                          // FeverUp bot data — allows server to auto-block the timeslot
                          bookingDate: currentBooking.date,
                          bookingTime: currentBooking.time,
                          game: currentBooking.experience,
                          timeline: currentBooking.timeline,
                        }),
                      });

                      if (!emailRes.ok) {
                        const errorData = await emailRes.json();
                        throw new Error(errorData.error || "Failed to send email");
                      }

                      markProposalSent(currentBooking.id);
                      alert("Proposal sent successfully to " + currentBooking.customer.email);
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
            currentBooking.status !== "cancelled" &&
            currentBooking.status !== "declined" && (
              <NoiseBackground
                containerClassName="w-fit p-[2px] rounded-full"
                gradientColors={["#3b82f6", "#60a5fa", "#2563eb"]}
              >
                <button
                  className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-blue-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                  onClick={async (e) => {
                    const btn = e.currentTarget;
                    const originalText = btn.innerHTML;
                    btn.innerHTML = '<span class="animate-pulse">Copying...</span>';
                    btn.disabled = true;

                    try {
                      const baseUrl = (typeof window !== "undefined" && window.location.origin) 
                        ? window.location.origin 
                        : "https://activegamesevents.com";
                      const proposalUrl = `${baseUrl}/?view=proposal&bookingId=${currentBooking.id}`;
                      
                      await navigator.clipboard.writeText(proposalUrl);
                      
                      btn.innerHTML = '<span>Copied!</span>';
                      setTimeout(() => {
                        btn.innerHTML = originalText;
                        btn.disabled = false;
                      }, 2000);
                    } catch (err) {
                      console.error("Failed to copy link:", err);
                      btn.innerHTML = originalText;
                      btn.disabled = false;
                      alert("Failed to copy link.");
                    }
                  }}
                >
                  <Copy size={16} /> Copy Link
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
                <Mail size={16} /> Resend Confirmation Email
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
                      if (window.confirm("Are you sure you want to cancel this booking?")) {
                        cancelBooking(currentBooking.id, "Entry Cancelled", "");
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

          {(currentBooking.status === "declined" || currentBooking.status === "cancelled") && (
            <NoiseBackground
              containerClassName="w-fit p-[2px] rounded-full"
              gradientColors={["#10b981", "#3b82f6", "#047857"]}
            >
              <button
                className="h-10 w-full cursor-pointer rounded-full bg-gray-950 px-6 py-2 text-emerald-400 shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-sm font-medium hover:bg-gray-900 border border-transparent"
                onClick={() => {
                  if (window.confirm("Are you sure you want to reinstate this booking? It will be moved back to inquiries.")) {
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
    </>
  );
};
