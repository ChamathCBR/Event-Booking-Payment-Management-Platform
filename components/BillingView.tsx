import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../store';
import { authFetch } from '../lib/authFetch';
import { supabase } from '../lib/supabase';
import { Button } from './ui/Button';
import { NoiseBackground } from './ui/noise-background';
import { PaymentMethod, PaymentTransaction } from '../types';
import {
    ArrowLeft,
    Calculator,
    CreditCard,
    Calendar,
    Save,
    CheckCircle,
    Banknote,
    Receipt,
    Link,
    Landmark,
    LucideIcon,
    PlusCircle,
    MinusCircle,
    Tag,
    History,
    FileText,
    Mail,
    Printer,
    Send,
    Loader2,
    Trash2,
    Download
} from 'lucide-react';
import { generateInvoiceHtml, sendInvoiceEmail, downloadInvoicePdf } from '../services/invoice';
import { calculateAddonsPrice } from '../store/shared';

// Module-level guard: track Stripe refund IDs already processed in this page load
const _processedRefundIds = new Set<string>();

export const BillingView: React.FC = () => {
    const { currentBooking, addTransaction, removeTransaction, addActivityLog, setView, goBack } = useStore();
    
    const [txType, setTxType] = useState<'payment' | 'refund' | 'discount' | 'tip'>('payment');
    const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
    const [amount, setAmount] = useState<number | ''>('');
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
    const [note, setNote] = useState('');
    const [pin, setPin] = useState('');
    const [txDate, setTxDate] = useState(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    const [saved, setSaved] = useState(false);
    const [showInvoiceMenu, setShowInvoiceMenu] = useState(false);
    const [isEmailing, setIsEmailing] = useState(false);
    const [isSendingLink, setIsSendingLink] = useState(false);
    const [unsettledAlert, setUnsettledAlert] = useState<{ remaining: number; paid: number } | null>(null);

    const activeAddons = currentBooking?.proposalData?.addons || currentBooking?.addons;
    const computedAddonsPrice = (currentBooking && activeAddons) ? calculateAddonsPrice(currentBooking, activeAddons) : 0;
    const basePrice = (Number(currentBooking?.totalPrice) || 0) + computedAddonsPrice;
    
    // Calculate totals
    const { totalDiscounts, totalPayments, totalRefunds } = useMemo(() => {
        let d = 0, p = 0, r = 0;
        if (currentBooking?.transactions) {
            currentBooking.transactions.forEach(tx => {
                if (tx.type === 'discount') d += (Number(tx.amount) || 0);
                if (tx.type === 'payment') p += (Number(tx.amount) || 0);
                if (tx.type === 'refund') r += (Number(tx.amount) || 0);
            });
        }
        return { totalDiscounts: d, totalPayments: p, totalRefunds: r };
    }, [currentBooking?.transactions]);

    // Also factor in legacy deposit if transactions array doesn't encompass it
    const legacyDeposit = currentBooking?.deposit || 0;
    
    // If there are financial transactions (non-tip), we rely on them for effective payments. If not, we fall back to legacy deposit.
    const financialTransactions = currentBooking?.transactions?.filter(tx => tx.type !== 'tip') || [];
    const hasFinancialTransactions = financialTransactions.length > 0;
    const effectivePayments = hasFinancialTransactions ? totalPayments : legacyDeposit;

    const displayTransactions = currentBooking?.transactions || [];
    const hasDisplayTransactions = displayTransactions.length > 0;

    const netPayments = effectivePayments - totalRefunds;
    const adjustedTotal = Math.max(0, basePrice - totalDiscounts);
    const remaining = Math.max(0, adjustedTotal - netPayments);

    useEffect(() => {
        if (!currentBooking) return;
        if (txType === 'refund') {
            const usedPaymentMethods = currentBooking.transactions
                ? Array.from(new Set(currentBooking.transactions.filter(t => t.type === 'payment' && t.method).map(t => t.method)))
                : [];
            const legacyDeposit = currentBooking.deposit || 0;
            if (usedPaymentMethods.length === 0 && legacyDeposit > 0 && currentBooking.paymentMethod) {
                usedPaymentMethods.push(currentBooking.paymentMethod);
            }
            if (usedPaymentMethods.length > 0) {
                if (!paymentMethod || !usedPaymentMethods.some(m => m === paymentMethod)) {
                    setPaymentMethod(usedPaymentMethods[0] as PaymentMethod);
                }
            } else {
                setPaymentMethod(null);
            }
        }
    }, [txType, currentBooking, paymentMethod]);

    if (!currentBooking) return null;

    const handleAddTransaction = async () => {
        let finalAmount = Number(amount);
        if (!finalAmount || finalAmount <= 0) return;
        if ((txType === 'payment' || txType === 'refund' || txType === 'tip') && !paymentMethod) return;

        if (txType === 'discount' && pin !== '3400') {
            alert('Incorrect PIN. Discount not authorized.');
            return;
        }

        let txNote = note;
        if (txType === 'discount' && discountMode === 'percent') {
            finalAmount = basePrice * (finalAmount / 100);
            if (!txNote) {
                txNote = `${amount}% Discount`;
            } else {
                txNote = `${amount}% Discount - ${txNote}`;
            }
        }

        if (txType === 'payment' && finalAmount > remaining) {
            alert(`Cannot process payment: Amount (AED ${finalAmount.toLocaleString()}) exceeds the remaining balance (AED ${remaining.toLocaleString()}).`);
            return;
        }

        // Payment Link: create Stripe checkout and email link to client
        if (txType === 'payment' && paymentMethod === 'Payment Link') {
            setIsSendingLink(true);
            try {
                // 1. Create Stripe checkout session
                const stripeRes = await fetch('/api/create-checkout-session', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        booking: currentBooking,
                        finalPrice: currentBooking.proposalData?.finalPrice || currentBooking.totalPrice || 0,
                        paymentType: 'balance',
                        amountToPay: finalAmount
                    })
                });

                if (!stripeRes.ok) {
                    const errData = await stripeRes.json();
                    alert('Failed to create payment link: ' + (errData.details || errData.error || 'Unknown error'));
                    setIsSendingLink(false);
                    return;
                }

                const { url: checkoutUrl } = await stripeRes.json();

                // 2. Email the payment link to the client
                const emailHtml = `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                        <div style="text-align: center; margin-bottom: 30px;">
                            <img src="https://activegamesevents.com/assets/isometric_logo_no_bg.png" alt="Active Games" style="width: 180px; height: auto;" />
                        </div>
                        <h2 style="color: #333; margin-bottom: 10px;">Payment Request</h2>
                        <p style="color: #555; line-height: 1.6;">Hi ${currentBooking.customer.name},</p>
                        <p style="color: #555; line-height: 1.6;">A payment of <strong>AED ${finalAmount.toLocaleString()}</strong> has been requested for your booking on <strong>${currentBooking.date}</strong> at <strong>${currentBooking.time}</strong>.</p>
                        ${txNote ? `<p style="color: #555; line-height: 1.6;"><em>Note: ${txNote}</em></p>` : ''}
                        <div style="text-align: center; margin: 30px 0;">
                            <a href="${checkoutUrl}" style="display: inline-block; background-color: #22c55e; color: white; padding: 14px 40px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">Pay AED ${finalAmount.toLocaleString()}</a>
                        </div>
                        <p style="color: #888; font-size: 13px; text-align: center;">This is a secure payment link powered by Stripe.</p>
                        <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
                        <p style="color: #999; font-size: 12px; text-align: center;">Active Games Kids Amusement Arcade Co. L.L.C.<br/>Dubai, UAE</p>
                    </div>
                `;

                const emailRes = await authFetch('/api/send-proposal', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        to: currentBooking.customer.email,
                        subject: `Payment Request — AED ${finalAmount.toLocaleString()} | Active Games`,
                        htmlContent: emailHtml
                    })
                });

                if (!emailRes.ok) {
                    // Link was created but email failed — show the link directly
                    alert(`Email failed, but payment link created. Copy this link:\n\n${checkoutUrl}`);
                } else {
                    addActivityLog(currentBooking.id, 'Payment Link Sent', `AED ${finalAmount.toLocaleString()} payment link emailed to ${currentBooking.customer.email}${txNote ? ` — ${txNote}` : ''}`);
                    setSaved(true);
                    setTimeout(() => {
                        setSaved(false);
                        setAmount('');
                        setNote('');
                        setPaymentMethod(null);
                        setPin('');
                    }, 1500);
                }
            } catch (error) {
                console.error('Error sending payment link:', error);
                alert('Error creating payment link. Check your connection and try again.');
            }
            setIsSendingLink(false);
            return;
        }

        if (txType === 'refund' && paymentMethod === 'Payment Link') {
            // Find a Stripe payment to refund against
            let stripeTx = currentBooking.transactions?.find(t => t.type === 'payment' && t.method === 'Payment Link' && t.stripePaymentIntentId);
            
            // If no transaction has a stripePaymentIntentId, try to resolve one from a stripeSessionId
            if (!stripeTx?.stripePaymentIntentId) {
                const sessionTx = currentBooking.transactions?.find(t => t.type === 'payment' && t.method === 'Payment Link' && (t as any).stripeSessionId);
                if (sessionTx && (sessionTx as any).stripeSessionId) {
                    setIsSendingLink(true);
                    try {
                        const verifyRes = await fetch(`/api/verify-stripe-session?session_id=${(sessionTx as any).stripeSessionId}`);
                        if (verifyRes.ok) {
                            const verifyData = await verifyRes.json();
                            if (verifyData.paymentIntentId) {
                                // Patch the transaction in the store so future refunds don't need to re-fetch
                                const updatedTx = { ...sessionTx, stripePaymentIntentId: verifyData.paymentIntentId };
                                const updatedTransactions = currentBooking.transactions?.map(t => t.id === sessionTx.id ? updatedTx : t) || [];
                                const patchedBooking = { ...currentBooking, transactions: updatedTransactions };
                                useStore.setState((state) => ({
                                    bookings: state.bookings.map(b => b.id === currentBooking.id ? { ...b, transactions: updatedTransactions } : b),
                                    currentBooking: state.currentBooking?.id === currentBooking.id ? patchedBooking : state.currentBooking,
                                }));
                                stripeTx = updatedTx;
                            }
                        }
                    } catch (lookupErr) {
                        console.error('[Refund] Failed to resolve session ID to payment intent:', lookupErr);
                    }
                    if (!stripeTx?.stripePaymentIntentId) {
                        setIsSendingLink(false);
                    }
                }
            }
            
            if (stripeTx && stripeTx.stripePaymentIntentId) {
                setIsSendingLink(true);
                try {
                    const { data: { session } } = await supabase.auth.getSession();
                    const token = session?.access_token;
                    if (!token) {
                        alert('Your session has expired. Please sign in again to issue a refund.');
                        setIsSendingLink(false);
                        return;
                    }
                    const res = await fetch('/api/refund-payment', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`,
                        },
                        body: JSON.stringify({ paymentIntentId: stripeTx.stripePaymentIntentId, amount: finalAmount })
                    });
                    
                    if (!res.ok) {
                        const errData = await res.json();
                        alert('Stripe Refund Failed: ' + (errData.details || errData.error || 'Unknown error'));
                        setIsSendingLink(false);
                        return;
                    }

                    const refundData = await res.json();

                    // Guard: skip duplicate refund recording
                    if (refundData.refundId && _processedRefundIds.has(refundData.refundId)) {
                        setIsSendingLink(false);
                        return;
                    }
                    if (refundData.refundId) _processedRefundIds.add(refundData.refundId);

                    addTransaction(currentBooking.id, {
                        type: 'refund',
                        amount: finalAmount,
                        method: 'Payment Link',
                        note: txNote || 'Stripe Refund',
                        stripePaymentIntentId: refundData.refundId || '',
                        ...(refundData.cardLast4 && { cardLast4: refundData.cardLast4 }),
                        ...(refundData.cardExpMonth && { cardExpMonth: refundData.cardExpMonth }),
                        ...(refundData.cardExpYear && { cardExpYear: refundData.cardExpYear }),
                        ...(refundData.cardBrand && { cardBrand: refundData.cardBrand }),
                    });

                    addActivityLog(currentBooking.id, 'Refund Processed', `AED ${finalAmount.toLocaleString()} via Payment Link${txNote ? ` — ${txNote}` : ' — Stripe Refund'}`);

                    setSaved(true);
                    setTimeout(() => {
                        setSaved(false);
                        setAmount('');
                        setNote('');
                        setPaymentMethod(null);
                        setPin('');
                    }, 1500);
                } catch (error) {
                    console.error('Error issuing Stripe refund:', error);
                    alert('Error connecting to Stripe API.');
                }
                setIsSendingLink(false);
                return;
            } else {
                alert('No Stripe payment ID found to refund against. Please process refund manually on Stripe dashboard.');
                return;
            }
        }

        addTransaction(currentBooking.id, {
            type: txType,
            amount: finalAmount,
            method: (txType === 'payment' || txType === 'refund' || txType === 'tip') ? paymentMethod || undefined : undefined,
            note: txNote,
            date: txDate
        });

        let actionStr = '';
        if (txType === 'payment') actionStr = 'Payment Recorded';
        else if (txType === 'refund') actionStr = 'Refund Processed';
        else if (txType === 'discount') actionStr = 'Discount Applied';
        else if (txType === 'tip') actionStr = 'Tip Added';

        const methodStr = (txType === 'payment' || txType === 'refund' || txType === 'tip') && paymentMethod ? ` via ${paymentMethod}` : '';
        const detailsStr = `AED ${finalAmount.toLocaleString()}${methodStr}${txNote ? ` — ${txNote}` : ''}`;
        
        addActivityLog(currentBooking.id, actionStr, detailsStr);

        // After saving, check if this is a post-initial-deposit payment that doesn't settle the bill
        if (txType === 'payment') {
            const existingPayments = currentBooking.transactions?.filter(t => t.type === 'payment') || [];
            const isAfterInitialDeposit = existingPayments.length > 0 || (currentBooking.deposit && currentBooking.deposit > 0);
            const newRemaining = Math.max(0, remaining - finalAmount);
            if (isAfterInitialDeposit && newRemaining > 0) {
                setUnsettledAlert({ remaining: newRemaining, paid: finalAmount });
            }
        }

        setSaved(true);
        setTimeout(() => {
            setSaved(false);
            setAmount('');
            setNote('');
            setPaymentMethod(null);
            setPin('');
        }, 1500);
    };

    const paymentOptions: { id: PaymentMethod, label: string, icon: LucideIcon }[] = [
        { id: 'Payment Link', label: 'Payment Link', icon: Link },
        { id: 'Card', label: 'Card', icon: CreditCard },
        { id: 'Cash', label: 'Cash', icon: Banknote },
        { id: 'Bank Transfer', label: 'Bank Transfer', icon: Landmark },
    ];

    return (
        <>
        <div className="min-h-screen bg-neon-dark flex items-center justify-center p-4">
            <div className="max-w-4xl w-full animate-in fade-in zoom-in duration-300">

                <div className="mb-6 flex items-center justify-between">
                    <Button variant="ghost" onClick={() => goBack()} className="text-sm">
                        <ArrowLeft size={16} /> Back to Booking
                    </Button>
                    <h1 className="text-2xl font-display font-bold text-white">Billing & Payments</h1>
                    
                    <div className="w-[150px] relative flex justify-end">
                        <Button 
                            variant="outline" 
                            className="text-sm gap-2 border-gray-700 bg-gray-900 hover:bg-gray-800"
                            onClick={() => setShowInvoiceMenu(!showInvoiceMenu)}
                        >
                            <FileText size={16} /> Invoice
                        </Button>

                        {showInvoiceMenu && (
                            <div className="absolute top-12 right-0 w-48 bg-neon-card border border-gray-800 shadow-2xl rounded-xl overflow-hidden z-50">
                                <button
                                    onClick={() => {
                                        setShowInvoiceMenu(false);
                                        // Open the print window FIRST to preserve user gesture context
                                        // (calling state updates before window.open causes popup blockers to intervene)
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
                                        addActivityLog(currentBooking.id, 'Invoice Printed');
                                    }}
                                    className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-gray-800 flex items-center gap-3 border-b border-gray-800 transition-colors"
                                >
                                    <Printer size={16} /> Print Invoice
                                </button>
                                <button
                                    onClick={() => {
                                        setShowInvoiceMenu(false);
                                        downloadInvoicePdf(currentBooking);
                                        addActivityLog(currentBooking.id, 'Invoice PDF Downloaded');
                                    }}
                                    className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:bg-gray-800 flex items-center gap-3 border-b border-gray-800 transition-colors"
                                >
                                    <Download size={16} /> Download PDF
                                </button>
                                <button
                                    onClick={async () => {
                                        setShowInvoiceMenu(false);
                                        setIsEmailing(true);
                                        try {
                                            const success = await sendInvoiceEmail(currentBooking);
                                            setIsEmailing(false);
                                            if (success) {
                                                addActivityLog(currentBooking.id, 'Invoice Emailed', `Invoice emailed to ${currentBooking.customer.email}`);
                                                alert('Invoice emailed successfully!');
                                            } else {
                                                alert('Failed to email invoice. Please try again.');
                                            }
                                        } catch (err) {
                                            console.error('Error emailing invoice:', err);
                                            setIsEmailing(false);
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
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
                    {/* Left Column: Summary & History */}
                    <div className="bg-neon-card border border-gray-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
                        <div className="bg-gradient-to-r from-gray-900 to-gray-800 p-6 border-b border-gray-700">
                            <h2 className="text-xl font-bold text-white mb-1 flex items-center gap-2">
                                <Receipt size={20} className="text-neon-blue" /> Account Summary
                            </h2>
                            <p className="text-gray-400 text-xs">Booking #{currentBooking.id.toUpperCase()}</p>
                        </div>
                        
                        <div className="p-6 space-y-4 flex-1">
                            {/* Package Details */}
                            <div className="flex justify-between items-start text-sm">
                                <div>
                                    <span className="text-white font-medium block">{currentBooking.experience} - {currentBooking.eventType}</span>
                                    <span className="text-xs text-gray-500">{currentBooking.groupSize} Guests</span>
                                </div>
                                <span className="text-white font-mono pt-1">AED {(Number(currentBooking.totalPrice) || 0).toLocaleString()}</span>
                            </div>
                            
                            {/* Addons */}
                            {(() => {
                                const activeAddons = currentBooking.proposalData?.addons || currentBooking.addons;
                                if (!activeAddons) return null;
                                const isPacMan = currentBooking.experience === 'Pac-Man Live';
                                const extraSessionPrice = isPacMan ? 1440 : (currentBooking.addons?.extraRacePrice || 180);
                                
                                const hasAnyAddon = activeAddons.extraRace > 0 || activeAddons.goodieBags > 0 || activeAddons.photographer > 0 || (activeAddons.pizzaPlatter || 0) > 0 || (activeAddons.nachosPlatter || 0) > 0 || (activeAddons.wingsPlatter || 0) > 0 || activeAddons.themedDecoration || (activeAddons.hyperTagSession || 0) > 0 || (activeAddons.extraMeal || 0) > 0 || (activeAddons.vrAndFood || 0) > 0;

                                if (!hasAnyAddon) return null;

                                return (
                                    <div className="space-y-3 pt-3 mt-3 border-t border-gray-800/50">
                                        {activeAddons.extraRace > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Extra Session ({activeAddons.extraRace})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.extraRace) || 0) * extraSessionPrice).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {(activeAddons.hyperTagSession || 0) > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Extra Group Hyper Tag Session ({activeAddons.hyperTagSession})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.hyperTagSession) || 0) * 99).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {activeAddons.goodieBags > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Goodie Bags ({activeAddons.goodieBags})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.goodieBags) || 0) * 50).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {activeAddons.photographer > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Photographer</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.photographer) || 0) * 800).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {(activeAddons.pizzaPlatter || 0) > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Pizza Platter ({activeAddons.pizzaPlatter})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.pizzaPlatter) || 0) * 250).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {(activeAddons.nachosPlatter || 0) > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Nachos Platter ({activeAddons.nachosPlatter})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.nachosPlatter) || 0) * 250).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {(activeAddons.wingsPlatter || 0) > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Crispy Platter ({activeAddons.wingsPlatter})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.wingsPlatter) || 0) * 250).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {Boolean(activeAddons.themedDecoration) && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Themed Decoration{typeof activeAddons.themedDecoration === 'string' ? ` (${activeAddons.themedDecoration})` : ''}</span>
                                                <span className="text-gray-300 font-mono">AED 500</span>
                                            </div>
                                        )}
                                        {(activeAddons.extraMeal || 0) > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">Extra Meal ({activeAddons.extraMeal})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.extraMeal) || 0) * 60).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {(activeAddons.vrAndFood || 0) > 0 && (
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-gray-400">VR & Food ({activeAddons.vrAndFood})</span>
                                                <span className="text-gray-300 font-mono">AED {((Number(activeAddons.vrAndFood) || 0) * 160).toLocaleString()}</span>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}

                            <div className="border-t border-gray-800 my-4"></div>

                            <div className="flex justify-between items-center text-base font-bold">
                                <span className="text-white">Total Booking Value</span>
                                <span className="text-white font-mono">AED {basePrice.toLocaleString()}</span>
                            </div>
                            {totalDiscounts > 0 && (
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-gray-400 flex items-center gap-1"><Tag size={12}/> Discounts</span>
                                    <span className="text-neon-pink font-mono">- AED {totalDiscounts.toLocaleString()}</span>
                                </div>
                            )}

                            <div className="flex justify-between items-center text-sm pt-4 border-t border-gray-800">
                                <span className="text-gray-400">Total Paid</span>
                                <span className="text-green-400 font-mono">AED {effectivePayments.toLocaleString()}</span>
                            </div>
                            {totalRefunds > 0 && (
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-gray-400 flex items-center gap-1"><MinusCircle size={12}/> Refunds</span>
                                    <span className="text-red-400 font-mono">- AED {totalRefunds.toLocaleString()}</span>
                                </div>
                            )}
                            
                            <div className="bg-gradient-to-r from-gray-900 to-gray-900 border border-gray-800 p-4 rounded-xl flex items-center justify-between mt-6 relative overflow-hidden">
                                <div className="absolute left-0 top-0 h-full w-1 bg-neon-blue"></div>
                                <div className="flex items-center gap-3 relative z-10">
                                    <div className="p-2 bg-neon-blue/10 rounded-lg text-neon-blue">
                                        <Calculator size={20} />
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-400 font-medium uppercase tracking-wide">Remaining Balance</p>
                                    </div>
                                </div>
                                <div className="text-xl font-bold text-neon-blue font-mono relative z-10">
                                    AED {remaining.toLocaleString()}
                                </div>
                            </div>
                        </div>

                        {/* Transaction History */}
                        <div className="bg-gray-900/50 p-6 border-t border-gray-800">
                            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2 uppercase tracking-wider">
                                <History size={14} className="text-gray-500" /> Transaction History
                            </h3>
                            {hasDisplayTransactions || legacyDeposit > 0 ? (
                                <div className="space-y-3 max-h-[200px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-gray-800">
                                    {!hasFinancialTransactions && legacyDeposit > 0 && (
                                        <div className="flex justify-between items-center p-3 bg-gray-950 rounded-lg border border-gray-800/50">
                                            <div>
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-green-500/10 text-green-400">Payment</span>
                                                    <span className="text-[10px] text-gray-500">{currentBooking.paymentDate || 'Legacy'}</span>
                                                </div>
                                                <p className="text-xs text-gray-300 font-medium">{currentBooking.paymentMethod || 'Unknown Method'}</p>
                                            </div>
                                            <div className="font-mono text-sm font-bold text-white">
                                                + AED {legacyDeposit.toLocaleString()}
                                            </div>
                                        </div>
                                    )}
                                    {displayTransactions.map(tx => (
                                        <div key={tx.id} className="flex justify-between items-center p-3 bg-gray-950 rounded-lg border border-gray-800/50">
                                            <div>
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                                        tx.type === 'payment' ? 'bg-green-500/10 text-green-400' :
                                                        tx.type === 'refund' ? 'bg-red-500/10 text-red-400' :
                                                        tx.type === 'tip' ? 'bg-amber-500/10 text-amber-400' :
                                                        'bg-neon-pink/10 text-neon-pink'
                                                    }`}>
                                                        {tx.type}
                                                    </span>
                                                    <span className="text-[10px] text-gray-500">{tx.date}</span>
                                                </div>
                                                <p className="text-xs text-gray-400 flex items-center gap-1">
                                                    {tx.method && <span className="font-medium text-gray-300">{tx.method}</span>}
                                                    {tx.note && <span className="opacity-75">- {tx.note}</span>}
                                                </p>
                                                {tx.cardLast4 && (
                                                    <p className="text-[10px] text-gray-500 mt-0.5 flex items-center gap-1.5 font-mono">
                                                        <span className="uppercase font-sans font-semibold text-gray-400">{tx.cardBrand || 'Card'}</span>
                                                        <span>•••• {tx.cardLast4}</span>
                                                        {tx.cardExpMonth && tx.cardExpYear && (
                                                            <span className="text-gray-600">Exp: {String(tx.cardExpMonth).padStart(2, '0')}/{String(tx.cardExpYear).slice(-2)}</span>
                                                        )}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <div className="font-mono text-sm font-bold text-white">
                                                    {tx.type === 'refund' || tx.type === 'discount' ? '-' : '+'} AED {(Number(tx.amount) || 0).toLocaleString()}
                                                </div>
                                                <button
                                                    onClick={() => {
                                                        if (window.confirm(`Delete this ${tx.type} of AED ${(Number(tx.amount) || 0).toLocaleString()}?`)) {
                                                            removeTransaction(currentBooking!.id, tx.id);
                                                            
                                                            let actionStr = '';
                                                            if (tx.type === 'payment') actionStr = 'Payment Removed';
                                                            else if (tx.type === 'refund') actionStr = 'Refund Removed';
                                                            else if (tx.type === 'discount') actionStr = 'Discount Removed';
                                                            else if (tx.type === 'tip') actionStr = 'Tip Removed';
                                                            
                                                            const methodStr = tx.method ? ` via ${tx.method}` : '';
                                                            addActivityLog(currentBooking.id, actionStr, `AED ${(Number(tx.amount) || 0).toLocaleString()}${methodStr}`);
                                                        }
                                                    }}
                                                    className="p-1.5 rounded-lg text-gray-600 hover:text-red-400 hover:bg-red-500/10 transition-all duration-200"
                                                    title={`Delete ${tx.type}`}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs text-gray-500 italic text-center py-4">No transactions recorded yet.</p>
                            )}
                        </div>
                    </div>

                    {/* Right Column: Add Transaction Form */}
                    <div className="bg-neon-card border border-gray-800 rounded-2xl overflow-hidden shadow-2xl h-fit">
                        <div className="bg-gradient-to-r from-gray-900 to-gray-800 p-6 border-b border-gray-700">
                            <h2 className="text-xl font-bold text-white flex items-center gap-2">
                                <PlusCircle size={20} className="text-neon-pink" /> New Transaction
                            </h2>
                        </div>
                        
                        <div className="p-6 space-y-6">
                            {/* Type Selector */}
                            <div className="flex p-1 bg-gray-900 rounded-lg">
                                {['payment', 'refund', 'discount', 'tip'].map((type) => (
                                    <button
                                        key={type}
                                        onClick={() => {
                                            setTxType(type as any);
                                            setDiscountMode('amount');
                                            setAmount('');
                                            setNote('');
                                            setPin('');
                                        }}
                                        className={`flex-1 py-2 text-xs font-bold uppercase tracking-wider rounded-md transition-all ${
                                            txType === type 
                                            ? 'bg-gray-800 text-white shadow-sm' 
                                            : 'text-gray-500 hover:text-gray-300'
                                        }`}
                                    >
                                        {type}
                                    </button>
                                ))}
                            </div>

                            {/* Amount Input */}
                            <div className="space-y-2">
                                <div className="flex justify-between items-center">
                                    <label className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
                                        {txType === 'discount' && discountMode === 'percent' ? 'Discount Percentage (%)' : 'Amount (AED)'}
                                    </label>
                                    {txType === 'discount' && (
                                        <div className="flex items-center gap-1 bg-gray-900 rounded-lg p-1">
                                            <button
                                                onClick={() => {
                                                    setDiscountMode('amount');
                                                    setAmount('');
                                                }}
                                                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${discountMode === 'amount' ? 'bg-gray-800 text-white shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
                                            >
                                                AED
                                            </button>
                                            <button
                                                onClick={() => {
                                                    setDiscountMode('percent');
                                                    setAmount('');
                                                }}
                                                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${discountMode === 'percent' ? 'bg-gray-800 text-white shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
                                            >
                                                %
                                            </button>
                                        </div>
                                    )}
                                </div>
                                <div className="relative group">
                                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:text-white transition-colors">
                                        {txType === 'discount' && discountMode === 'percent' ? '%' : 'AED'}
                                    </div>
                                    <input
                                        type="number"
                                        min="1"
                                        value={amount}
                                        onChange={(e) => setAmount(Number(e.target.value) || '')}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 pl-14 text-white font-mono focus:border-gray-500 outline-none transition-all"
                                        placeholder="0.00"
                                    />
                                    {txType === 'discount' && discountMode === 'percent' && amount && (
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-neon-pink font-mono">
                                            - AED {(basePrice * (Number(amount) / 100)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* PIN Input for Discount */}
                            {txType === 'discount' && (
                                <div className="space-y-2">
                                    <label className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
                                        Authorization PIN
                                    </label>
                                    <input
                                        type="password"
                                        value={pin}
                                        onChange={(e) => setPin(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-white text-sm focus:border-gray-500 outline-none transition-all"
                                        placeholder="Enter PIN"
                                    />
                                </div>
                            )}

                            {/* Method Selector (Only for Payment/Refund/Tip) */}
                            {(txType === 'payment' || txType === 'refund' || txType === 'tip') && (
                                <div className="space-y-2">
                                    <label className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
                                        Method
                                    </label>
                                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                                        {paymentOptions.map((opt) => {
                                            const Icon = opt.icon;
                                            const isSelected = paymentMethod === opt.id;
                                            
                                            let isDisabled = false;
                                            if (txType === 'refund') {
                                                const usedPaymentMethods = currentBooking.transactions
                                                    ? Array.from(new Set(currentBooking.transactions.filter(t => t.type === 'payment' && t.method).map(t => t.method)))
                                                    : [];
                                                const legacyDeposit = currentBooking.deposit || 0;
                                                if (usedPaymentMethods.length === 0 && legacyDeposit > 0 && currentBooking.paymentMethod) {
                                                    usedPaymentMethods.push(currentBooking.paymentMethod);
                                                }
                                                if (!usedPaymentMethods.some(m => m === opt.id)) {
                                                    isDisabled = true;
                                                }
                                            }

                                            return (
                                                <button
                                                    key={opt.id}
                                                    onClick={() => setPaymentMethod(opt.id)}
                                                    disabled={isDisabled}
                                                    className={`p-2 rounded-lg border flex flex-col items-center justify-center gap-1 transition-all duration-200 ${
                                                        isDisabled 
                                                         ? 'bg-gray-900 border-gray-800 text-gray-700 opacity-50 cursor-not-allowed'
                                                         : isSelected
                                                         ? 'bg-white/10 border-white/20 text-white'
                                                         : 'bg-gray-900 border-gray-800 text-gray-500 hover:bg-gray-800 hover:text-gray-300'
                                                    }`}
                                                >
                                                    <Icon size={16} className={isSelected ? 'text-white' : (isDisabled ? 'text-gray-700' : 'text-gray-600')} />
                                                    <span className="text-[10px] font-medium text-center">{opt.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Notes Input */}
                            <div className="space-y-2">
                                <label className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
                                    Notes (Optional)
                                </label>
                                <input
                                    type="text"
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-white text-sm focus:border-gray-500 outline-none transition-all"
                                    placeholder="e.g. Deposit for event, Partial refund"
                                />
                            </div>

                            {/* Payment Date */}
                            <div className="space-y-2">
                                <label className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
                                    <Calendar size={14} /> Payment Date
                                </label>
                                <input
                                    type="date"
                                    value={txDate}
                                    onChange={(e) => setTxDate(e.target.value)}
                                    className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 text-white text-sm focus:border-gray-500 outline-none transition-all"
                                />
                            </div>

                            <NoiseBackground
                                containerClassName="w-full p-[1px] rounded-xl mt-4"
                                gradientColors={
                                    txType === 'payment' ? ["#22c55e", "#4ade80", "#16a34a"] :
                                    txType === 'refund' ? ["#ef4444", "#f87171", "#dc2626"] :
                                    txType === 'tip' ? ["#f59e0b", "#fbbf24", "#d97706"] :
                                    ["#ec4899", "#f472b6", "#db2777"]
                                }
                            >
                                <button
                                    className={`w-full cursor-pointer rounded-xl px-6 py-3 transition-all duration-200 active:scale-95 flex items-center justify-center gap-2 text-sm font-bold border border-transparent
                                      ${saved ? 'bg-green-500 text-white' : (isSendingLink ? 'bg-gray-900 text-gray-400' : (!amount || ((txType === 'payment' || txType === 'refund' || txType === 'tip') && !paymentMethod) || (txType === 'payment' && Number(amount) > remaining) || (txType === 'discount' && pin !== '3400') ? 'bg-gray-900 text-gray-500 cursor-not-allowed' : 'bg-gray-950 text-white hover:bg-black/50'))}
                                    `}
                                    onClick={handleAddTransaction}
                                    disabled={saved || isSendingLink || !amount || ((txType === 'payment' || txType === 'refund' || txType === 'tip') && !paymentMethod) || (txType === 'payment' && Number(amount) > remaining) || (txType === 'discount' && pin !== '3400')}
                                >
                                    {saved ? (
                                        <>
                                            <CheckCircle size={18} /> {txType === 'refund' && paymentMethod === 'Payment Link' ? 'Refund Processed!' : txType === 'payment' && paymentMethod === 'Payment Link' ? 'Link Sent!' : 'Recorded!'}
                                        </>
                                    ) : isSendingLink ? (
                                        <>
                                            <Loader2 size={18} className="animate-spin" /> {txType === 'refund' ? 'Processing Refund...' : 'Sending Payment Link...'}
                                        </>
                                    ) : txType === 'refund' && paymentMethod === 'Payment Link' ? (
                                        <>
                                            <Send size={18} /> Process Stripe Refund
                                        </>
                                    ) : txType === 'payment' && paymentMethod === 'Payment Link' ? (
                                        <>
                                            <Send size={18} /> Send Payment Link
                                        </>
                                    ) : (
                                        <>
                                            <Save size={18} /> Record {txType.charAt(0).toUpperCase() + txType.slice(1)}
                                        </>
                                    )}
                                </button>
                            </NoiseBackground>

                        </div>
                    </div>
                </div>

            </div>
        </div>

        {/* Unsettled Bill Alert Modal */}
        {unsettledAlert && (
            <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" style={{ backdropFilter: 'blur(8px)', backgroundColor: 'rgba(0,0,0,0.75)' }}>
                <div
                    className="relative max-w-md w-full rounded-2xl border border-amber-500/40 shadow-2xl overflow-hidden"
                    style={{
                        background: 'linear-gradient(135deg, #1a1200 0%, #1c1400 40%, #111111 100%)',
                        boxShadow: '0 0 60px rgba(245,158,11,0.15), 0 25px 50px rgba(0,0,0,0.6)'
                    }}
                >
                    {/* Amber glow top bar */}
                    <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, transparent, #f59e0b, #fbbf24, #f59e0b, transparent)' }} />

                    <div className="p-8 text-center">
                        {/* Warning icon */}
                        <div className="mx-auto mb-5 w-16 h-16 rounded-full flex items-center justify-center" style={{ background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.4)' }}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                                <line x1="12" y1="9" x2="12" y2="13"/>
                                <line x1="12" y1="17" x2="12.01" y2="17"/>
                            </svg>
                        </div>

                        <h2 className="text-xl font-bold text-white mb-2">Bill Not Settled</h2>
                        <p className="text-gray-400 text-sm mb-6 leading-relaxed">
                            A payment of <span className="text-white font-semibold">AED {unsettledAlert.paid.toLocaleString()}</span> was recorded, but there is still an outstanding balance on this booking.
                        </p>

                        {/* Remaining balance callout */}
                        <div className="rounded-xl p-4 mb-6" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)' }}>
                            <p className="text-xs uppercase tracking-widest text-amber-400/70 mb-1">Remaining Balance</p>
                            <p className="text-3xl font-mono font-bold" style={{ color: '#f59e0b' }}>
                                AED {unsettledAlert.remaining.toLocaleString()}
                            </p>
                        </div>

                        <p className="text-gray-500 text-xs mb-6">
                            Please ensure the client is informed of the remaining amount due before the event.
                        </p>

                        <button
                            onClick={() => setUnsettledAlert(null)}
                            className="w-full py-3 px-6 rounded-xl font-semibold text-sm transition-all duration-200"
                            style={{
                                background: 'linear-gradient(135deg, #d97706, #f59e0b)',
                                color: '#000',
                                boxShadow: '0 4px 20px rgba(245,158,11,0.3)'
                            }}
                            onMouseEnter={e => (e.currentTarget.style.opacity = '0.9')}
                            onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
                        >
                            I Acknowledge — Bill Not Settled
                        </button>
                    </div>
                </div>
            </div>
        )}
        </>
    );
};
