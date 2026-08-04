import { Booking } from '../types';
import { calculateAddonsPrice, isPublicRoute } from '../store/shared';
import { authFetch } from '../lib/authFetch';
import { escapeHtml, getExperienceDescription } from '../lib/utils';

interface InvoiceInclusion {
  title: string;
  description: string;
}

/**
 * Builds the "Package Inclusions" block for the invoice.
 *
 * Selection/exclusion logic mirrors getInclusions() in
 * components/proposal/PrintableProposal.tsx (so it honours
 * proposalData.excludedInclusions and handles experience === 'Both'),
 * while the title + description copy mirrors generateInclusionsHtml() in
 * services/email.ts (the emailed proposal). Returns '' when nothing to show.
 */
const generateInvoiceInclusionsHtml = (booking: Booking): string => {
  const excluded = booking.proposalData?.excludedInclusions ?? [];
  const isExcluded = (...keys: string[]) => keys.some((k) => excluded.includes(k));

  const eventType = booking.eventType;
  const experience = booking.experience;
  const isCorporateOrSchool = ['Corporate', 'School'].includes(eventType);
  const isSchool = eventType === 'School';
  const isBirthday = eventType === 'Birthday';

  // Description copy mirrors services/email.ts generateInclusionsHtml().
  const KARTING_CORP = 'Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.';
  const KARTING_DEFAULT = 'An immersive 20 minute racing experience that combines go-karting and video gaming using state-of-the-art projection technology.';
  const PACMAN = 'Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality.';
  const HYPERTAG_CORP = 'Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork.';
  const HYPERTAG_DEFAULT = 'A fast-paced virtual reality world where teamwork, quick reflexes, and laughter lead the way.';
  const FOOD_CORP = 'Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water.';
  const FOOD_BIRTHDAY = '2 Slices of Margherita Pizza, 2 Chicken Tenders OR 4 Mozzarella Sticks, Fries, Organic Juice & Water per person.';
  const CORPORATE_ROOM = 'Relax and recharge in our exclusive corporate room, equipped with amenities to ensure a comfortable and productive environment.';
  const PRIVATE_ROOM = 'Includes a Balloon Arch, Decorations, Plates, Cutlery & A Cake Stand';

  const items: InvoiceInclusion[] = [];

  if (isCorporateOrSchool && booking.corporatePackage === 'Full') {
    if (['Chaos Karts', 'Both'].includes(experience) && !isExcluded('Karting Sessions'))
      items.push({ title: 'Karting Sessions', description: KARTING_CORP });
    if (['Pac-Man Live', 'Both'].includes(experience) && !isExcluded('Pac-Man Live Experience'))
      items.push({ title: 'Pac-Man the Live Experience', description: PACMAN });
    if (!isExcluded('Hyper Tag'))
      items.push({ title: 'Hyper Tag', description: HYPERTAG_CORP });
    if (!isExcluded('Food & Beverage Package', 'Food Package'))
      items.push({ title: 'Food & Beverage Package', description: FOOD_CORP });
    if (!isSchool && !isExcluded('Corporate Room', 'Private Room (40 minutes)'))
      items.push({ title: 'Corporate Room', description: CORPORATE_ROOM });
  } else if (isCorporateOrSchool && booking.corporatePackage === 'Games Only') {
    if (['Chaos Karts', 'Both'].includes(experience) && !isExcluded('Karting Sessions'))
      items.push({ title: 'Karting Sessions', description: KARTING_CORP });
    if (['Pac-Man Live', 'Both'].includes(experience) && !isExcluded('Pac-Man Live Experience'))
      items.push({ title: 'Pac-Man the Live Experience', description: PACMAN });
    if (!isExcluded('Hyper Tag'))
      items.push({ title: 'Hyper Tag', description: HYPERTAG_CORP });
  } else {
    // Default (Birthday / Standard)
    const isPacMan = experience === 'Pac-Man Live';
    const isHyperTagExp = experience === 'Hyper Tag';
    if (!isHyperTagExp) {
      if (isPacMan && !isExcluded('Pac-Man Live Experience'))
        items.push({ title: getExperienceDescription(experience, booking.groupSize), description: PACMAN });
      if (!isPacMan && !isExcluded('Karting Sessions'))
        items.push({ title: getExperienceDescription(experience, booking.groupSize), description: KARTING_DEFAULT });
    }
    if (!isExcluded('Hyper Tag'))
      items.push({ title: 'Hyper Tag', description: HYPERTAG_DEFAULT });
    if (!isExcluded('Food Package', 'Food & Beverage Package'))
      items.push({ title: isBirthday ? 'Food Package' : 'Food & Beverage Package', description: isBirthday ? FOOD_BIRTHDAY : FOOD_CORP });
    if (!isExcluded('Private Room (40 minutes)', 'Corporate Room'))
      items.push({ title: isBirthday ? 'Private Room (40 minutes)' : 'Corporate Room', description: isBirthday ? PRIVATE_ROOM : CORPORATE_ROOM });
  }

  if (items.length === 0) return '';

  const rows = items.map((item) => `
              <div style="margin-bottom: 10px; page-break-inside: avoid;">
                <div style="font-size: 13px; font-weight: bold; color: #333;">${escapeHtml(item.title)}</div>
                <div style="font-size: 12px; color: #555; line-height: 1.4;">${escapeHtml(item.description)}</div>
              </div>`).join('');

  return `
          <div style="margin-top: 20px; border-top: 1px solid #eee; padding-top: 10px; page-break-inside: avoid;">
            <div style="font-size: 13px; font-weight: bold; margin-bottom: 8px; color: #444; letter-spacing: 0.05em; text-transform: uppercase;">Package Inclusions</div>
            ${rows}
          </div>`;
};

export const generateInvoiceHtml = (booking: Booking): string => {
  const safeName = escapeHtml(booking.customer?.name);
  const safeEmail = escapeHtml(booking.customer?.email);
  const safePhone = escapeHtml(booking.customer?.telephone);
  const safeCompany = booking.companyName ? escapeHtml(booking.companyName) : '';
  const safeExperience = escapeHtml(booking.experience);
  const safeEventType = escapeHtml(booking.eventType);
  const activeAddons = booking.proposalData?.addons || booking.addons;
  const computedAddonsPrice = activeAddons ? calculateAddonsPrice(booking, activeAddons) : 0;
  const basePrice = (Number(booking.totalPrice) || 0) + computedAddonsPrice;
  const baseUrl = (typeof window !== 'undefined' && window.location.origin) 
    ? window.location.origin 
    : 'https://activegamesevents.com';
  
  let totalDiscounts = 0;
  let totalPayments = 0;
  let totalRefunds = 0;
  
  if (booking.transactions) {
    booking.transactions.forEach((tx) => {
      if (tx.type === 'discount') totalDiscounts += (Number(tx.amount) || 0);
      if (tx.type === 'payment') totalPayments += (Number(tx.amount) || 0);
      if (tx.type === 'refund') totalRefunds += (Number(tx.amount) || 0);
    });
  }
  
  const visibleTransactions = booking.transactions?.filter(tx => tx.type !== 'tip') || [];
  const hasVisibleTransactions = visibleTransactions.length > 0;
  const effectivePayments = hasVisibleTransactions ? totalPayments : (Number(booking.deposit) || 0);
  const netPayments = effectivePayments - totalRefunds;
  const adjustedTotal = Math.max(0, basePrice - totalDiscounts);
  const remaining = Math.max(0, adjustedTotal - netPayments);
  const inclusionsHtml = generateInvoiceInclusionsHtml(booking);

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Tax Invoice - ${escapeHtml(booking.id?.toUpperCase())}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #333; line-height: 1.4; padding: 15px 20px; margin: 0; }
          .container { max-width: 800px; margin: 0 auto; }
          table { width: 100%; border-collapse: collapse; }
          th, td { padding: 8px; text-align: left; border-bottom: 1px solid #ddd; }
          th { background-color: #f8f9fa; font-weight: bold; color: #444; }
        </style>
      </head>
      <body>
        <div class="container">
          <div style="text-align: center; margin-bottom: 15px;">
            <img src="${baseUrl}/assets/isometric_logo_no_bg.png" alt="Active Games Logo" style="width: 160px; height: auto; display: inline-block;" />
          </div>
          <table style="width: 100%; margin-bottom: 10px; border-bottom: 2px solid #eee; padding-bottom: 10px; border-collapse: collapse;">
            <tr>
              <td style="vertical-align: bottom; border: none; padding: 0; width: 50%;">
                <div style="font-size: 24px; font-weight: bold; color: #111; margin-bottom: 10px;">TAX INVOICE</div>
                <div style="margin-bottom: 5px;"><strong>Booking Reference:</strong> #${escapeHtml(booking.id?.toUpperCase())}</div>
                <div><strong>Date:</strong> ${new Date().toLocaleDateString()}</div>
              </td>
              <td style="vertical-align: bottom; text-align: right; border: none; padding: 0; width: 50%;">
                <strong>ACTIVE GAMES KIDS AMUSEMENT ARCADE CO. L.L.C.</strong><br/>
                TRN: 104364597500003<br/>
                Dubai, UAE<br/>
                events@activegames.ae
              </td>
            </tr>
          </table>
          
          <table style="width: 100%; margin-bottom: 15px; border-collapse: collapse;">
            <tr>
              <td style="border: none; padding: 0;">
                <div style="margin-bottom: 8px;"><strong>Bill To:</strong></div>
                ${safeCompany ? `<div>${safeCompany}</div>` : ''}
                ${booking.companyAddress ? `<div>${escapeHtml(booking.companyAddress)}</div>` : ''}
                ${booking.trnNumber ? `<div><strong>TRN:</strong> ${escapeHtml(booking.trnNumber)}</div>` : ''}
                ${booking.corporateNotes ? `<div style="white-space: pre-wrap;">${escapeHtml(booking.corporateNotes)}</div>` : ''}
                <div>${safeName}</div>
                <div style="color: #0056b3; text-decoration: underline;">${safeEmail}</div>
                <div>${safePhone}</div>
              </td>
            </tr>
          </table>

          <table style="width: 100%; margin-bottom: 15px; border-collapse: collapse;">
            <thead>
              <tr>
                <th style="background-color: #f8f9fa; font-weight: bold; color: #444; border-bottom: 1px solid #ddd; padding: 12px; text-align: left;">Description</th>
                <th style="background-color: #f8f9fa; font-weight: bold; color: #444; border-bottom: 1px solid #ddd; padding: 12px; text-align: right;">Amount (AED)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top;">
                  <strong>${safeExperience} - ${safeEventType}</strong><br/>
                  <small style="color: #666;">${escapeHtml(String(booking.groupSize ?? ''))} Guests</small><br/>
                  <small style="color: #666;">Scheduled: ${escapeHtml(booking.date)} at ${escapeHtml(booking.time)}</small>
                </td>
                <td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;">${(Number(booking.totalPrice) || 0).toLocaleString()}</td>
              </tr>
              ${(() => {
                const addons = booking.proposalData?.addons || booking.addons;
                if (!addons) return '';
                const isPacMan = booking.experience === 'Pac-Man Live';
                const extraSessionPrice = isPacMan ? 1440 : (booking.addons?.extraRacePrice || 180);
                
                let addonsHtml = '';
                if (addons.extraRace > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Extra Session (${addons.extraRace})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.extraRace) || 0) * extraSessionPrice).toLocaleString()}</small></td></tr>`;
                }
                if ((addons.hyperTagSession || 0) > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Extra Group Hyper Tag Session (${addons.hyperTagSession})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.hyperTagSession) || 0) * 99).toLocaleString()}</small></td></tr>`;
                }
                if (addons.goodieBags > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Goodie Bags (${addons.goodieBags})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.goodieBags) || 0) * 50).toLocaleString()}</small></td></tr>`;
                }
                if (addons.photographer > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Photographer</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.photographer) || 0) * 800).toLocaleString()}</small></td></tr>`;
                }
                if ((addons.pizzaPlatter || 0) > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Pizza Platter (${addons.pizzaPlatter})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.pizzaPlatter) || 0) * 250).toLocaleString()}</small></td></tr>`;
                }
                if ((addons.nachosPlatter || 0) > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Nachos Platter (${addons.nachosPlatter})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.nachosPlatter) || 0) * 250).toLocaleString()}</small></td></tr>`;
                }
                if ((addons.wingsPlatter || 0) > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Crispy Platter (${addons.wingsPlatter})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.wingsPlatter) || 0) * 250).toLocaleString()}</small></td></tr>`;
                }
                if (addons.themedDecoration) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Themed Decoration${typeof addons.themedDecoration === 'string' ? " (" + escapeHtml(addons.themedDecoration) + ")" : ""}</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>500</small></td></tr>`;
                }
                if ((addons.extraMeal || 0) > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>Extra Meal (${addons.extraMeal})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.extraMeal) || 0) * 60).toLocaleString()}</small></td></tr>`;
                }
                if ((addons.vrAndFood || 0) > 0) {
                  addonsHtml += `<tr><td style="padding: 12px; border-bottom: 1px solid #eee; vertical-align: top; padding-left: 24px;"><small>VR & Food (${addons.vrAndFood})</small></td><td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; vertical-align: top;"><small>${((Number(addons.vrAndFood) || 0) * 160).toLocaleString()}</small></td></tr>`;
                }
                return addonsHtml;
              })()}
              ${totalDiscounts > 0 ? `
              <tr>
                <td style="padding: 12px; border-bottom: 1px solid #eee;">Applied Discounts</td>
                <td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; color: #d9534f;">-${totalDiscounts.toLocaleString()}</td>
              </tr>
              ` : ''}
              <tr>
                <td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; color: #555;">Subtotal (Excl. VAT)</td>
                <td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; color: #555;">${(adjustedTotal / 1.05).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
              <tr>
                <td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; color: #555;">VAT (5%)</td>
                <td style="padding: 12px; border-bottom: 1px solid #eee; text-align: right; color: #555;">${(adjustedTotal - (adjustedTotal / 1.05)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
              <tr>
                <td style="padding: 12px; border-bottom: 2px solid #ddd; text-align: right; font-weight: bold; color: #333;">Total Amount (AED)</td>
                <td style="padding: 12px; border-bottom: 2px solid #ddd; text-align: right; font-weight: bold; color: #333;">${adjustedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
            </tbody>
          </table>

          <table style="width: 350px; margin-left: auto; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 12px; border: none; text-align: left;">Payments Received:</td>
              <td style="padding: 8px 12px; border: none; text-align: right;">AED ${effectivePayments.toLocaleString()}</td>
            </tr>
            ${totalRefunds > 0 ? `
            <tr>
              <td style="padding: 8px 12px; border: none; text-align: left;">Refunds Issued:</td>
              <td style="padding: 8px 12px; border: none; text-align: right; color: #d9534f;">-AED ${totalRefunds.toLocaleString()}</td>
            </tr>
            ` : ''}
            <tr>
              <td colspan="2" style="border-top: 2px solid #333; padding: 0;"></td>
            </tr>
            <tr>
              <td style="padding: 12px 12px 8px 12px; border: none; text-align: left;"><strong>Balance Due:</strong></td>
              <td style="padding: 12px 12px 8px 12px; border: none; text-align: right;"><strong>AED ${remaining.toLocaleString()}</strong></td>
            </tr>
          </table>

          ${hasVisibleTransactions ? `
          <div style="margin-top: 20px;">
            <div style="font-weight: bold; margin-bottom: 10px; color: #444;">Transaction History</div>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <thead>
                <tr>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: left;">Date</th>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: left;">Type</th>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: left;">Method</th>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: left;">Card / Ref</th>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: right;">Amount (AED)</th>
                </tr>
              </thead>
              <tbody>
                ${visibleTransactions.map(tx => `
                  <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #eee;">${escapeHtml(tx.date) || ''}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #eee; text-transform: capitalize;">${escapeHtml(tx.type)}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #eee;">${escapeHtml(tx.method) || ''}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #eee; font-size: 12px; color: #555;">
                      ${tx.cardLast4 ? `
                        <span style="text-transform: uppercase; font-weight: 600;">${escapeHtml(tx.cardBrand) || 'Card'}</span>
                        &bull;&bull;&bull;&bull; ${escapeHtml(String(tx.cardLast4))}
                        ${tx.cardExpMonth && tx.cardExpYear ? `<br/><span style="color: #888;">Exp: ${String(tx.cardExpMonth).padStart(2, '0')}/${String(tx.cardExpYear).slice(-2)}</span>` : ''}
                        ${tx.stripePaymentIntentId ? `<br/><span style="color: #999; font-size: 11px;">Ref: ${escapeHtml(String(tx.stripePaymentIntentId).slice(0, 20))}...</span>` : ''}
                      ` : (tx.stripePaymentIntentId ? `<span style="color: #999; font-size: 11px;">Ref: ${escapeHtml(String(tx.stripePaymentIntentId).slice(0, 20))}...</span>` : '-')}
                    </td>
                    <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">${tx.type === 'refund' || tx.type === 'discount' ? '-' : ''}${(Number(tx.amount) || 0).toLocaleString()}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          ` : (booking.deposit && booking.deposit > 0 ? `
          <div style="margin-top: 20px;">
            <div style="font-weight: bold; margin-bottom: 10px; color: #444;">Transaction History</div>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <thead>
                <tr>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: left;">Date</th>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: left;">Type</th>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: left;">Method</th>
                  <th style="background-color: #f8f9fa; border-bottom: 1px solid #ddd; padding: 8px; text-align: right;">Amount (AED)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style="padding: 8px; border-bottom: 1px solid #eee;">${escapeHtml(booking.paymentDate) || ''}</td>
                  <td style="padding: 8px; border-bottom: 1px solid #eee;">Payment</td>
                  <td style="padding: 8px; border-bottom: 1px solid #eee;">${escapeHtml(booking.paymentMethod) || ''}</td>
                  <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">${(Number(booking.deposit) || 0).toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          </div>
          ` : '')}

          <div class="invoice-page-2" style="page-break-before: always;">
          <div style="margin-top: 20px; border-top: 1px solid #eee; padding-top: 10px; page-break-inside: avoid;">
            <div style="font-size: 13px; font-weight: bold; margin-bottom: 8px; color: #444; letter-spacing: 0.05em; text-transform: uppercase;">Booking & Payment Terms</div>
            <ul style="font-size: 12px; color: #555; padding-left: 20px; line-height: 1.4; margin: 0;">
              <li style="margin-bottom: 4px;">Cancellations, changes to the package or reschedule requests have to be communicated <strong>72 hours prior</strong>.</li>
              <li style="margin-bottom: 4px;">Outside food is not permitted in the venue. Only a <strong>cake is permitted</strong> for birthdays and other celebrations.</li>
              ${booking.eventType !== 'Corporate' ? `
              <li style="margin-bottom: 4px;">Price of the birthday packages are set and <strong>cannot be changed</strong> if fewer participants attend the event on the day.</li>
              <li style="margin-bottom: 4px;">Minimum height for racers is <strong>125cm</strong>.</li>
              ` : ''}
            </ul>
          </div>

          ${inclusionsHtml}
          </div>

        </div>
      </body>
    </html>
  `;
};

export const downloadInvoicePdf = async (booking: Booking): Promise<void> => {
  const htmlContent = generateInvoiceHtml(booking);
  try {
    const html2pdf = (await import('html2pdf.js')).default;
    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    container.style.top = '-9999px';
    container.innerHTML = htmlContent;
    document.body.appendChild(container);
    
    await html2pdf()
      .set({
        margin: [5, 5, 5, 5],
        filename: `Invoice-${booking.id.toUpperCase()}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from((container.querySelector('.container') as HTMLElement) || container)
      .save();
      
    document.body.removeChild(container);
  } catch (err) {
    console.error('Error downloading invoice:', err);
  }
};

export const sendInvoiceEmail = async (booking: Booking): Promise<boolean> => {
  const htmlContent = generateInvoiceHtml(booking);
  
  try {
    // Generate PDF from invoice HTML on the client side
    const html2pdf = (await import('html2pdf.js')).default;
    
    // Create a hidden container to render the invoice
    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    container.style.top = '-9999px';
    container.innerHTML = htmlContent;
    document.body.appendChild(container);
    
    // Generate PDF blob
    const pdfBlob: Blob = await html2pdf()
      .set({
        margin: [5, 5, 5, 5],
        filename: `Invoice-${booking.id.toUpperCase()}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from((container.querySelector('.container') as HTMLElement) || container)
      .outputPdf('blob');
    
    // Clean up the hidden container
    document.body.removeChild(container);
    
    // Convert PDF blob to base64
    const pdfBase64: string = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = (reader.result as string).split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(pdfBlob);
    });
    
    // Two endpoints on purpose. A customer has no session, so they use the
    // public one, which resolves the recipient from the booking row rather than
    // trusting `to` — that is what allows /api/send-proposal to require staff
    // auth. Staff keep the general endpoint (they may send to any address).
    const isCustomer = isPublicRoute();
    const emailBody = `
          <div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
            <p>Dear ${escapeHtml(booking.customer?.name) || 'Customer'},</p>
            <p>Please find your invoice for Booking <strong>#${booking.id?.toUpperCase()}</strong> attached to this email.</p>
            <p>If you have any questions, feel free to reach out to us at <a href="mailto:events@activegames.ae">events@activegames.ae</a>.</p>
            <br/>
            <p>Best regards,<br/>Active Games Events Team</p>
          </div>
        `;
    const pdfFilename = `Invoice-${booking.id.toUpperCase()}.pdf`;

    const response = isCustomer
      // No htmlContent: the public endpoint builds the body itself from the
      // booking row (buildInvoiceEmailHtml in server/public-booking.js). It is
      // unauthenticated and sends from the company mailbox, so relaying markup
      // from here would let anyone with a booking id phish that customer.
      // `emailBody` below is still used by the staff path, which is auth'd.
      ? await fetch('/api/public-invoice-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookingId: booking.id, pdfBase64, pdfFilename }),
        })
      : await authFetch('/api/send-proposal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: booking.customer?.email,
            subject: `Invoice for Booking #${booking.id?.toUpperCase()}`,
            htmlContent: emailBody,
            isInvoice: true,
            pdfBase64,
            pdfFilename,
          }),
        });
    
    const result = await response.json();
    return result.success;
  } catch (err) {
    console.error('Error sending invoice:', err);
    return false;
  }
};
