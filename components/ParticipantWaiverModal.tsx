import React, { useRef, useState, useEffect } from 'react';
import { SignaturePad, SignaturePadHandle } from './ui/SignaturePad';
import { X, CheckCircle, AlertCircle, Maximize2, Minimize2, Loader2 } from 'lucide-react';
import { useStore } from '../store';
import { Waiver } from '../types';
import { Button } from './ui/Button';
import { uploadWaiverSignature } from '../lib/waiverSignature';

interface ParticipantWaiverModalProps {
  isOpen: boolean;
  onClose: () => void;
}

import { WaiverText } from './WaiverText';
import { isBirthdayEvent, isCorporateEvent as checkIsCorporateEvent, isSchoolEvent as checkIsSchoolEvent } from '../store/shared';
export const ParticipantWaiverModal: React.FC<ParticipantWaiverModalProps> = ({ isOpen, onClose }) => {
  const { currentBooking, addWaiver } = useStore();
  const sigCanvas = useRef<SignaturePadHandle>(null);
  
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [age, setAge] = useState<number | ''>('');
  const [heightConfirmed, setHeightConfirmed] = useState(false);
  const [guardianFirstName, setGuardianFirstName] = useState('');
  const [guardianLastName, setGuardianLastName] = useState('');
  const [guardianPhoneNumber, setGuardianPhoneNumber] = useState('');
  const [error, setError] = useState('');
  const [isWaiverExpanded, setIsWaiverExpanded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);



  if (!isOpen || !currentBooking) return null;

  const isCorporateEvent = checkIsCorporateEvent(currentBooking) || checkIsSchoolEvent(currentBooking);
  const isBdayEvent = isBirthdayEvent(currentBooking);
  const isChaosKarts = currentBooking.experience === 'Chaos Karts' || currentBooking.experience === 'Both';
  
  const isUnder18 = age !== '' && Number(age) < 18;
  const isUnder11 = age !== '' && Number(age) < 11;
  const requiresHeightConfirmation = isBdayEvent && isChaosKarts && isUnder11;
  const requiresGuardianDetails = isBdayEvent && isUnder18;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // handleSubmit is now async (the signature upload), so a double-click could
    // otherwise create two waivers.
    if (isSubmitting) return;

    if (!firstName.trim() || !lastName.trim() || (isBdayEvent && age === '')) {
      setError('Please fill in all required fields.');
      return;
    }

    if (requiresHeightConfirmation && !heightConfirmed) {
      setError('Please confirm the minimum height requirement.');
      return;
    }

    if (requiresGuardianDetails && (!guardianFirstName.trim() || !guardianLastName.trim() || !guardianPhoneNumber.trim())) {
      setError('Parent/Guardian details including phone number are required for participants under 18.');
      return;
    }

    if (!sigCanvas.current || sigCanvas.current.isEmpty()) {
      setError('Please provide a signature.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signatureDataUrl = sigCanvas.current.getTrimmedCanvas().toDataURL('image/png');
      const waiverId = `wv-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // Upload to Storage; on any failure fall back to embedding the data URL.
      const signaturePath = await uploadWaiverSignature(currentBooking.id, waiverId, signatureDataUrl);

      const newWaiver: Waiver = {
        id: waiverId,
        bookingId: currentBooking.id,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        age: isBdayEvent ? Number(age) : '',
        heightConfirmed: requiresHeightConfirmation ? heightConfirmed : true,
        guardianFirstName: requiresGuardianDetails ? guardianFirstName.trim() : undefined,
        guardianLastName: requiresGuardianDetails ? guardianLastName.trim() : undefined,
        guardianPhoneNumber: requiresGuardianDetails ? guardianPhoneNumber.trim() : undefined,
        ...(signaturePath ? { signaturePath } : { signatureDataUrl }),
        signedAt: new Date().toISOString(),
        status: 'Signed'
      };

      addWaiver(currentBooking.id, newWaiver);

      // Reset form
      setFirstName('');
      setLastName('');
      setAge('');
      setHeightConfirmed(false);
      setGuardianFirstName('');
      setGuardianLastName('');
      setGuardianPhoneNumber('');
      // Optional chaining: there is now an `await` between the null check above
      // and this line, so the ref can legitimately have been cleared by then.
      sigCanvas.current?.clear();

      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const clearSignature = () => {
    sigCanvas.current?.clear();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto w-full">
      <div className="bg-[#0B0C10] border border-neon-blue/30 w-full max-w-4xl rounded-2xl shadow-2xl relative my-auto">
        
        {/* Header */}
        <div className="sticky top-0 z-20 bg-[#0B0C10]/95 backdrop-blur-md p-6 border-b border-gray-800 flex justify-between items-center rounded-t-2xl">
          <div>
            <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
              Participant Waiver
            </h2>

          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white p-2 rounded-full hover:bg-gray-800 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[75dvh] custom-scrollbar">
          <form id="waiver-form" onSubmit={handleSubmit} className="space-y-8">
            
            {error && (
              <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-4 rounded-xl flex items-start gap-3">
                <AlertCircle size={20} className="shrink-0 mt-0.5" />
                <p className="text-sm">{error}</p>
              </div>
            )}

            {/* Participant Details */}
            <div className="space-y-4">
              <h3 className="text-lg font-bold text-neon-blue border-b border-gray-800 pb-2">Participant Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-400 mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none transition-colors"
                    placeholder="Enter first name"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-400 mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none transition-colors"
                    placeholder="Enter last name"
                  />
                </div>
                {!isCorporateEvent && (
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-gray-400 mb-1">Age *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      max="100"
                      value={age}
                      onChange={(e) => setAge(e.target.value ? Number(e.target.value) : '')}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none transition-colors"
                      placeholder="Enter age"
                    />
                  </div>
                )}
              </div>

              {requiresHeightConfirmation && (
                <div className="mt-4 p-4 bg-gray-900/50 border border-gray-700 rounded-xl">
                <label className="flex items-center gap-3 cursor-pointer group">
                  <div className="relative flex items-center justify-center">
                    <input
                      type="checkbox"
                      checked={heightConfirmed}
                      onChange={(e) => setHeightConfirmed(e.target.checked)}
                      className="peer sr-only"
                    />
                    <div className="w-7 h-7 rounded border-2 border-gray-600 peer-checked:border-neon-blue peer-checked:bg-neon-blue/20 transition-all"></div>
                    <CheckCircle
                      className="absolute pointer-events-none text-neon-blue opacity-0 peer-checked:opacity-100 transition-opacity drop-shadow-[0_0_8px_rgba(0,243,255,0.8)]"
                      size={20}
                    />
                  </div>
                  <span className="text-sm font-medium text-gray-200 group-hover:text-white transition-colors">
                    I confirm that the participant is a minimum of 125cm in height. *
                  </span>
                </label>
                </div>
              )}
            </div>

            {/* Parent/Guardian Details */}
            {requiresGuardianDetails && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold text-neon-blue border-b border-gray-800 pb-2 flex items-center gap-2">
                  Parent/Guardian Details
                  <span className="text-xs text-neon-pink font-normal px-2 py-0.5 border border-neon-pink/30 bg-neon-pink/10 rounded-full">Required for Under 18</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-400 mb-1">First Name *</label>
                  <input
                    type="text"
                    value={guardianFirstName}
                    onChange={(e) => setGuardianFirstName(e.target.value)}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none transition-colors"
                    placeholder="Parent first name"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-400 mb-1">Last Name *</label>
                  <input
                    type="text"
                    value={guardianLastName}
                    onChange={(e) => setGuardianLastName(e.target.value)}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none transition-colors"
                    placeholder="Parent last name"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider text-gray-400 mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    value={guardianPhoneNumber}
                    onChange={(e) => setGuardianPhoneNumber(e.target.value)}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none transition-colors"
                    placeholder="Phone number"
                  />
                </div>
              </div>
            </div>
            )}

            {/* Legal Waiver Texts */}
            <div className="space-y-4">
              <div className="flex justify-between items-end border-b border-gray-800 pb-2">
                <h3 className="text-lg font-bold text-neon-blue">Terms & Conditions</h3>
                <button 
                  type="button" 
                  onClick={() => setIsWaiverExpanded(true)}
                  className="text-xs flex items-center gap-1.5 text-neon-blue hover:text-white transition-colors border border-neon-blue/30 bg-neon-blue/10 hover:bg-neon-blue/20 px-3 py-1.5 rounded-md"
                >
                  <Maximize2 size={14} /> Fullscreen
                </button>
              </div>
              
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 h-80 overflow-y-auto text-sm text-gray-300 space-y-6 custom-scrollbar leading-relaxed">
                <WaiverText />
              </div>
            </div>

            {/* Signature Area */}
            <div className="space-y-4">
              <div className="flex justify-between items-end border-b border-gray-800 pb-2">
                <h3 className="text-lg font-bold text-neon-blue">Digital Signature</h3>
                <button 
                  type="button" 
                  onClick={clearSignature}
                  className="text-xs text-gray-400 hover:text-white transition-colors"
                >
                  Clear Signature
                </button>
              </div>
              
              <div className="bg-white rounded-xl border border-gray-300 overflow-hidden w-full h-48 cursor-crosshair">
                  <SignaturePad
                    ref={sigCanvas}
                    penColor="black"
                    canvasProps={{
                      className: "cursor-crosshair",
                      style: { touchAction: 'none' }
                    }}
                  />
              </div>
              <p className="text-xs text-gray-500 text-center uppercase tracking-wider">
                Please sign inside the box above using your mouse or finger
              </p>
            </div>

          </form>
        </div>

        {/* Footer Actions */}
        <div className="p-6 border-t border-gray-800 bg-gray-900/50 rounded-b-2xl flex justify-end gap-3 z-20">
          <Button variant="ghost" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="waiver-form" disabled={isSubmitting} className="bg-neon-blue hover:bg-neon-blue/80 text-black font-bold border-none shadow-[0_0_15px_rgba(0,243,255,0.4)] disabled:opacity-60 disabled:cursor-not-allowed">
            {isSubmitting && <Loader2 className="animate-spin" size={18} />}
            {isSubmitting ? 'Signing…' : 'Confirm & Sign Waiver'}
          </Button>
        </div>

        {/* Fullscreen Overlay for Liability Waiver */}
        {isWaiverExpanded && (
          <div className="fixed inset-0 z-[200] flex flex-col bg-[#0B0C10] animate-in zoom-in-95 duration-200">
            <div className="sticky top-0 z-20 bg-[#0B0C10]/95 backdrop-blur-md p-4 border-b border-gray-800 flex justify-between items-center shadow-lg">
              <h2 className="text-xl font-display font-bold text-white flex items-center gap-2">
                Participant Waiver & Release of Liability
              </h2>
              <button
                type="button"
                onClick={() => setIsWaiverExpanded(false)}
                className="text-gray-400 hover:text-white px-4 py-2 rounded-lg hover:bg-gray-800 transition-colors flex items-center gap-2 text-sm font-medium border border-gray-700"
              >
                <Minimize2 size={16} /> Close Fullscreen
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 custom-scrollbar">
              <div className="max-w-4xl mx-auto bg-gray-900/50 border border-gray-800 rounded-2xl p-6 sm:p-10 text-sm sm:text-base text-gray-300 space-y-8 leading-relaxed shadow-2xl">
                <WaiverText />
              </div>
            </div>
            <div className="p-4 border-t border-gray-800 bg-[#0B0C10] flex justify-end shadow-[0_-4px_20px_rgba(0,0,0,0.5)]">
               <button
                  type="button"
                  onClick={() => setIsWaiverExpanded(false)}
                  className="bg-neon-blue hover:bg-neon-blue/80 text-black font-bold border-none shadow-[0_0_15px_rgba(0,243,255,0.4)] px-6 py-2.5 rounded-lg transition-all"
                >
                  Confirm Reading
                </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
