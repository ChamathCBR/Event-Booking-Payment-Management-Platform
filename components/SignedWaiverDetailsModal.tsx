import React from 'react';
import { createPortal } from 'react-dom';
import { Waiver } from '../types';
import { Button } from './ui/Button';
import { X, User, Calendar, Ruler, Phone, FileSignature, CheckCircle, Printer } from 'lucide-react';
import { motion, AnimatePresence } from "framer-motion";
import { WaiverText } from './WaiverText';
import { resolveSignatureSrc } from '../lib/waiverSignature';

interface SignedWaiverDetailsModalProps {
  isOpen: boolean;
  waiver: Waiver | null;
  onClose: () => void;
}

export const SignedWaiverDetailsModal: React.FC<SignedWaiverDetailsModalProps> = ({ isOpen, waiver, onClose }) => {
  if (!isOpen || !waiver) return null;

  const signedDate = new Date(waiver.signedAt);
  const timeString = signedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateString = signedDate.toLocaleDateString();

  const signatureSrc = resolveSignatureSrc(waiver);

  /**
   * Wait for the signature image to be decodable before printing.  Signatures
   * used to be inline data URLs (always instantly available); they are now
   * remote Storage URLs, so `window.print()` can otherwise fire against an
   * unpainted image and print a blank signature box.
   *
   * Bounded by a timeout and a swallowed rejection: a signature that genuinely
   * fails to load must not leave staff with a dead Print button — printing the
   * rest of the waiver with a gap is the better outcome.
   */
  const handlePrint = async () => {
    const images = Array.from(
      document.querySelectorAll<HTMLImageElement>('.print-wrapper img'),
    );
    const settled = images.map((img) =>
      img.complete ? Promise.resolve() : img.decode().catch(() => undefined),
    );
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 3000));
    await Promise.race([Promise.all(settled), timeout]);
    window.print();
  };

  const printableDocument = (
    <div className="print-wrapper hidden print:block bg-white text-black w-full min-h-screen">
      <style>
        {`
          @media print {
            @page {
              margin: 20mm;
              size: auto;
            }
            :root {
              color-scheme: light !important;
            }
            html, body {
              background: white !important;
              background-color: white !important;
              color: black !important;
              margin: 0;
              padding: 0;
            }
            #root {
              display: none !important;
            }
            .print-wrapper {
              display: block !important;
              position: static !important;
            }
          }
        `}
      </style>
      <div className="max-w-4xl mx-auto space-y-4 font-sans">
        
        <div className="text-center pb-4 border-b-2 border-black flex flex-col items-center">
          <img src="/assets/isometric_logo_no_bg.png" alt="Active Games Logo" className="h-16 w-auto object-contain mb-4 rounded-sm scale-[1.15]" />
          <h1 className="text-2xl font-bold mb-1 uppercase tracking-tight text-black">Participant Waiver & Release of Liability</h1>
          <p className="text-xs text-gray-800">Active Games Kids Amusement Arcade Co. LLC</p>
        </div>

        <div className="text-xs print:text-[11px] leading-snug whitespace-pre-wrap text-black break-words">
          <WaiverText />
        </div>

        {/* Keep Details and Signature on the same page */}
        <div className="break-inside-avoid">
          {/* Details Section */}
          <div className="grid grid-cols-2 gap-6 border-t-2 border-black pt-6 text-black print:text-xs">
            
            <div className="space-y-3">
              <h2 className="text-sm font-bold border-b border-gray-300 pb-1 uppercase tracking-wider text-black">Participant Details</h2>
              <div className="space-y-1.5">
                <div className="grid grid-cols-3">
                  <span className="font-semibold text-gray-800">Name:</span>
                  <span className="col-span-2 font-medium">{waiver.firstName} {waiver.lastName}</span>
                </div>
                <div className="grid grid-cols-3">
                  <span className="font-semibold text-gray-800">Age:</span>
                  <span className="col-span-2 font-medium">{waiver.age}</span>
                </div>
                <div className="grid grid-cols-3">
                  <span className="font-semibold text-gray-800">Height ≥ 125cm:</span>
                  <span className="col-span-2 font-medium">{waiver.heightConfirmed ? 'Yes' : 'No'}</span>
                </div>
              </div>
            </div>

            {(waiver.guardianFirstName || waiver.guardianLastName || waiver.guardianPhoneNumber) && (
              <div className="space-y-3">
                <h2 className="text-sm font-bold border-b border-gray-300 pb-1 uppercase tracking-wider text-black">Guardian Details</h2>
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3">
                    <span className="font-semibold text-gray-800">Name:</span>
                    <span className="col-span-2 font-medium">{waiver.guardianFirstName} {waiver.guardianLastName}</span>
                  </div>
                  <div className="grid grid-cols-3">
                    <span className="font-semibold text-gray-800">Phone:</span>
                    <span className="col-span-2 font-medium">{waiver.guardianPhoneNumber}</span>
                  </div>
                </div>
              </div>
            )}
            
          </div>

          {/* Signature block */}
          <div className="border-t-2 border-black pt-6 mt-6 text-black print:text-xs">
            <h2 className="text-sm font-bold pb-3 uppercase tracking-wider text-black">Signature & Confirmation</h2>

            <div className="flex gap-6 items-end">
              <div className="max-w-[250px] border border-gray-400 p-2 min-h-[80px] flex items-center justify-center flex-1 bg-white">
                {signatureSrc ? (
                  <img src={signatureSrc} alt="Signature" className="max-h-[70px] object-contain mix-blend-multiply" />
                ) : (
                  <span className="text-gray-500 italic">No Signature</span>
                )}
              </div>
              <div className="space-y-1.5 max-w-[200px] flex-1">
                <div className="border-b border-gray-400 pb-1">
                  <span className="font-semibold text-gray-800 block text-[10px] uppercase">Date Signed</span>
                  <span className="font-medium text-black">{dateString}</span>
                </div>
                <div className="border-b border-gray-400 pb-1">
                  <span className="font-semibold text-gray-800 block text-[10px] uppercase">Time Signed</span>
                  <span className="font-medium text-black">{timeString}</span>
                </div>
                <div className="border-b border-gray-400 pb-1">
                  <span className="font-semibold text-gray-800 block text-[10px] uppercase">Status</span>
                  <span className="font-medium text-black">{waiver.status}</span>
                </div>
              </div>
            </div>
            <p className="mt-3 text-[10px] text-gray-600">I acknowledge that by signing this digital document, I agree to be bound by the terms set forth in the Participant Waiver & Release of Liability.</p>
          </div>
        </div>

      </div>
    </div>
  );

  return (
    <>
      <AnimatePresence>
        {/* On-Screen Modal - Hidden when printing */}
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm print:hidden">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="bg-neon-card border border-gray-800 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden relative"
          >
            {/* Header */}
            <div className="flex justify-between items-center p-6 border-b border-gray-800/50 bg-gray-900/50">
              <div>
                <h2 className="text-xl font-display font-bold text-white flex items-center gap-2">
                  <FileSignature className="text-neon-pink" /> 
                  Waiver Details
                </h2>
                <div className="flex items-center gap-2 mt-1">
                   <p className="text-gray-400 text-sm">
                     Signed on {dateString} at {timeString}
                   </p>
                   <span className="flex items-center gap-1 text-green-400 bg-green-400/10 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider">
                      <CheckCircle size={12} /> {waiver.status}
                   </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={handlePrint}
                  className="p-2 hover:bg-white/10 rounded-full transition-colors text-gray-400 hover:text-white"
                  title="Print Waiver"
                >
                  <Printer size={20} />
                </button>
                <button 
                  onClick={onClose}
                  className="p-2 hover:bg-white/10 rounded-full transition-colors text-gray-400 hover:text-white"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
              
              {/* Participant Info */}
              <div className="space-y-4">
                <h3 className="text-neon-blue font-display text-sm uppercase tracking-wider flex items-center gap-2">
                  <User size={16} /> Participant Information
                </h3>
                
                <div className="bg-gray-900/50 border border-gray-800 rounded-xl p-4 grid grid-cols-2 gap-4">
                   <div>
                      <label className="text-xs text-gray-500 uppercase tracking-wider block mb-1">First Name</label>
                      <p className="text-white font-medium">{waiver.firstName}</p>
                   </div>
                   <div>
                      <label className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Last Name</label>
                      <p className="text-white font-medium">{waiver.lastName}</p>
                   </div>
                   <div>
                      <label className="text-xs text-gray-500 uppercase tracking-wider block mb-1 flex items-center gap-1">
                        <Calendar size={12} /> Age
                      </label>
                      <p className="text-white font-medium">{waiver.age}</p>
                   </div>
                   <div>
                      <label className="text-xs text-gray-500 uppercase tracking-wider block mb-1 flex items-center gap-1">
                        <Ruler size={12} /> Height Confirmed
                      </label>
                      <p className="text-white font-medium">{waiver.heightConfirmed ? 'Yes (≥ 125cm)' : 'No'}</p>
                   </div>
                </div>
              </div>

              {/* Guardian Info */}
              {(waiver.guardianFirstName || waiver.guardianLastName || waiver.guardianPhoneNumber) && (
                <div className="space-y-4">
                  <h3 className="text-neon-purple font-display text-sm uppercase tracking-wider flex items-center gap-2">
                    <User size={16} /> Guardian Information
                  </h3>
                  
                  <div className="bg-gray-900/50 border border-gray-800 rounded-xl p-4 grid grid-cols-2 gap-4">
                     <div>
                        <label className="text-xs text-gray-500 uppercase tracking-wider block mb-1">First Name</label>
                        <p className="text-white font-medium">{waiver.guardianFirstName || '-'}</p>
                     </div>
                     <div>
                        <label className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Last Name</label>
                        <p className="text-white font-medium">{waiver.guardianLastName || '-'}</p>
                     </div>
                     <div className="col-span-2">
                        <label className="text-xs text-gray-500 uppercase tracking-wider block mb-1 flex items-center gap-1">
                          <Phone size={12} /> Phone Number
                        </label>
                        <p className="text-white font-medium">{waiver.guardianPhoneNumber || '-'}</p>
                     </div>
                  </div>
                </div>
              )}

              {/* Signature */}
              <div className="space-y-4">
                <h3 className="text-neon-pink font-display text-sm uppercase tracking-wider flex items-center gap-2">
                  <FileSignature size={16} /> Signature
                </h3>
                
                <div className="bg-white rounded-xl p-4 flex flex-col justify-center items-center border border-gray-200 min-h-[150px]">
                  {signatureSrc ? (
                    <img src={signatureSrc} alt="Participant Signature" className="max-h-[120px] object-contain" />
                  ) : (
                    <p className="text-gray-400 italic">No signature provided</p>
                  )}
                </div>
              </div>

            </div>

            <div className="p-4 border-t border-gray-800/50 bg-gray-900/50 flex justify-end">
               <Button variant="secondary" onClick={onClose}>
                 Close
               </Button>
            </div>
          </motion.div>
        </div>
      </AnimatePresence>

      {/* Render the printable document via portal into the document body to bypass all layout containers */}
      {createPortal(printableDocument, document.body)}
    </>
  );
};

