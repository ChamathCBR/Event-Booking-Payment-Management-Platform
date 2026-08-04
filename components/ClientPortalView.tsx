import React, { useState, useEffect } from 'react';
import { useStore } from '../store';
import { Button } from './ui/Button';
import { EvervaultCard } from './ui/evervault-card';
import { AlertTriangle, CheckCircle, Store, Send } from 'lucide-react';
import { sendConfirmationEmail } from '../services/email';
import { PublicApiError } from '../lib/publicApi';

const declineReasons = [
  'Too expensive',
  'Date or time not available',
  'Found a better option',
  'Client Cancellation',
  'No response',
  'Other'
];

export const ClientPortalView: React.FC = () => {
  const { currentBooking, confirmBooking, declineBooking } = useStore();
  const [action, setAction] = useState<'confirm' | 'decline' | 'stripe_success' | null>(null);
  
  // Form State
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [feedback, setFeedback] = useState<string>('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const actionParam = params.get('action');
    if (actionParam === 'confirm' || actionParam === 'decline' || actionParam === 'stripe_success') {
      setAction(actionParam as any);
    }
  }, []);

  if (!currentBooking) {
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full text-center">
          <AlertTriangle className="mx-auto text-yellow-500 mb-4" size={48} />
          <h2 className="text-2xl font-bold text-white mb-2">Booking Not Found</h2>
          <p className="text-gray-400 text-sm">The link you clicked may be invalid or expired. Please contact our events team.</p>
        </div>
      </div>
    );
  }

  // Both actions must await and only show the success screen if the write
  // actually landed. On a public route they go through /api/proposal-response,
  // which rejects invalid transitions — declining a paid booking, for example —
  // and those 409s carry a message meant for the customer to read.
  const handleDeclineSubmit = async () => {
    if (!selectedReason || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await declineBooking(currentBooking.id, selectedReason, feedback);
      setIsSubmitted(true);
    } catch (err) {
      console.error('[ClientPortal] Decline failed:', err);
      setSubmitError(err instanceof PublicApiError
        ? err.message
        : 'Could not record your response. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmSubmit = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      // Confirmation email is sent by the server on the public path.
      await confirmBooking(currentBooking.id);
      setIsSubmitted(true);
    } catch (err) {
      console.error('[ClientPortal] Confirm failed:', err);
      setSubmitError(err instanceof PublicApiError
        ? err.message
        : 'Could not confirm your booking. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isAlreadyConfirmed = currentBooking.status === 'confirmed' && action !== 'decline';
  const showSuccess = isSubmitted || action === 'stripe_success' || isAlreadyConfirmed;

  if (showSuccess) {
    const isConfirmed = action === 'confirm' || action === 'stripe_success' || isAlreadyConfirmed;
    return (
      <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-gray-900 border border-gray-800 rounded-xl p-8 text-center" style={{ backgroundImage: "url('/assets/con.png')", backgroundSize: 'cover', backgroundPosition: 'center' }}>
          <CheckCircle className="mx-auto text-neon-blue mb-4" size={48} />
          <h2 className="text-2xl font-bold text-white mb-2">
            {isConfirmed ? 'Booking Confirmed!' : 'Response Received'}
          </h2>
          <p className="text-gray-400 text-sm mb-6">
            {isConfirmed 
              ? (action === 'stripe_success' || (Number(currentBooking.deposit) || 0) > 0)
                  ? 'Thank you for your payment! Your booking with Active Games is now fully confirmed. We look forward to hosting your event.'
                  : 'Thank you for confirming your event with Active Games! Our team will be in touch shortly with payment details and next steps.' 
              : 'Thank you for letting us know. If you change your mind, feel free to reach out to our team.'}
          </p>
          <div className="pt-6 border-t border-gray-800">
             <p className="text-xs text-gray-500 font-medium">ACTIVE GAMES EVENTS TEAM</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-black flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background aesthetics */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,243,255,0.05),transparent_50%)]"></div>
      
      <div className="max-w-xl w-full relative z-10">
        <div className="bg-gray-900 border border-gray-800 rounded-2xl shadow-2xl overflow-hidden">
          
          {/* Header */}
          <div className="p-6 border-b border-gray-800 bg-gray-950 flex flex-col items-center">
             <Store className="text-neon-pink mb-2" size={32} />
             <h1 className="font-display font-bold text-xl text-white tracking-widest uppercase">Active Games</h1>
             <p className="text-gray-500 text-xs tracking-widest uppercase mt-1">Event Portal</p>
          </div>

          <div className="p-8">
            <div className="mb-8 text-center">
              <h2 className="text-2xl font-bold text-white mb-2">Booking #{currentBooking.id.substring(0, 6).toUpperCase()}</h2>
              <p className="text-gray-400">
                Hi {currentBooking.customer.name}, 
                {action === 'confirm' 
                  ? ` you are about to confirm the proposal for your ${currentBooking.experience} event.`
                  : action === 'decline' 
                    ? ` you are about to decline the proposal for your ${currentBooking.experience} event.`
                    : ` here are the details for your ${currentBooking.experience} event.`}
              </p>
            </div>

            {/* Decline Form */}
            {action === 'decline' && (
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-3">Please select a reason (Required)</label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {declineReasons.map((reason) => (
                      <label 
                        key={reason} 
                        className={`
                          flex items-center p-3 rounded-xl border cursor-pointer transition-all duration-200
                          ${selectedReason === reason 
                            ? 'border-red-500 bg-red-500/10' 
                            : 'border-gray-800 bg-gray-950 hover:border-gray-700 hover:bg-gray-800/50'}
                        `}
                      >
                        <div className={`w-4 h-4 rounded-full border mr-3 flex items-center justify-center transition-colors ${selectedReason === reason ? 'border-red-500' : 'border-gray-500'}`}>
                          {selectedReason === reason && <div className="w-2 h-2 rounded-full bg-red-500" />}
                        </div>
                        <span className={`text-sm ${selectedReason === reason ? 'text-red-400 font-medium' : 'text-gray-300'}`}>
                          {reason}
                        </span>
                        <input
                          type="radio"
                          name="reason"
                          value={reason}
                          checked={selectedReason === reason}
                          onChange={(e) => setSelectedReason(e.target.value)}
                          className="hidden"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Additional Comments (Optional)</label>
                  <textarea
                    className="w-full bg-gray-950 border border-gray-800 rounded-xl p-4 text-white text-sm focus:border-neon-blue focus:ring-1 focus:ring-neon-blue transition-all"
                    rows={3}
                    placeholder="If you found a better alternative, let us know who so we can improve!"
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                  />
                </div>

                <Button
                  onClick={handleDeclineSubmit}
                  disabled={!selectedReason || isSubmitting}
                  className="w-full py-4 text-base font-bold bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Send size={18} className="mr-2" />
                  {isSubmitting ? 'Sending…' : 'Submit Response'}
                </Button>
                {submitError && <p className="text-sm text-red-400 text-center">{submitError}</p>}
              </div>
            )}

            {/* Confirm Form */}
            {action === 'confirm' && (
              <div className="space-y-6 text-center">
                 <div className="bg-neon-blue/10 border border-neon-blue/30 rounded-xl p-6 mb-6">
                    <p className="text-neon-blue font-medium mb-2">Ready to secure your booking?</p>
                    <p className="text-gray-300 text-sm">By confirming, you agree to proceed with the proposed itinerary and pricing. Our team will contact you to collect the deposit.</p>
                 </div>
                 
                 <Button
                  onClick={handleConfirmSubmit}
                  disabled={isSubmitting}
                  className="w-full py-6 text-lg font-bold bg-neon-blue hover:bg-neon-blue/90 text-black shadow-[0_0_20px_rgba(0,243,255,0.4)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Confirming…' : 'Confirm Event Booking'}
                </Button>
                {submitError && <p className="text-sm text-red-400">{submitError}</p>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
