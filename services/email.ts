import { Booking } from '../types';
import { escapeHtml, getExperienceDescription } from '../lib/utils';
import { isCorporateEvent, isSchoolEvent } from '../store/shared';



// Helper function to simulate an inbox view in a new window
const openSimulatedInbox = (to: string, subject: string, htmlContent: string) => {
  const width = 900;
  const height = 800;
  const left = (window.screen.width - width) / 2;
  const top = (window.screen.height - height) / 2;

  const popup = window.open(
    '',
    'SimulatedInbox',
    `width=${width},height=${height},top=${top},left=${left},resizable=yes,scrollbars=yes`
  );

  if (popup) {
    popup.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Simulated Inbox - ${escapeHtml(subject)}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 0; background: #f0f2f5; height: 100vh; display: flex; flex-direction: column; }
            .header { background: #fff; padding: 15px 20px; border-bottom: 1px solid #e5e7eb; display: flex; align-items: center; justify-content: space-between; }
            .header-title { font-weight: 600; color: #1f2937; }
            .demo-badge { background: #dbeafe; color: #1e40af; font-size: 12px; padding: 4px 8px; rounded-full; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; }
            .email-meta { padding: 20px; background: #fff; border-bottom: 1px solid #f0f0f0; }
            .meta-row { display: flex; margin-bottom: 8px; font-size: 14px; }
            .meta-label { width: 80px; color: #6b7280; }
            .meta-value { color: #111827; font-weight: 500; }
            .email-body { padding: 40px; overflow-y: auto; flex: 1; display: flex; justify-content: center; background-color: #0a0a12; }
            .paper { background: #151520; box-shadow: 0 4px 20px rgba(0,0,0,0.5); max-width: 700px; width: 100%; border-radius: 16px; overflow: hidden; border: 1px solid #333; }
          </style>
        </head>
        <body>
          <div class="header">
            <span class="header-title">Inbox (1 New Message)</span>
            <span class="demo-badge">Demo Mode</span>
          </div>
          <div class="email-meta">
            <div class="meta-row">
              <span class="meta-label">From:</span>
              <span class="meta-value">Events Team &lt;events@activegames.ae&gt;</span>
            </div>
             <div class="meta-row">
              <span class="meta-label">To:</span>
              <span class="meta-value">${escapeHtml(to)}</span>
            </div>
            <div class="meta-row">
              <span class="meta-label">Subject:</span>
              <span class="meta-value">${escapeHtml(subject)}</span>
            </div>
          </div>
          <div class="email-body">
             <div class="paper">
               ${htmlContent}
             </div>
          </div>
        </body>
      </html>
    `);
    popup.document.close();
  }
};

const generateInclusionsHtml = (booking: Booking): string => {
  // Styles for the list items to match the Inquiry Details view (Dark Theme)
  const itemStyle = "display: flex; gap: 16px; margin-bottom: 20px; border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 16px;";
  const iconBoxStyle = "min-width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; font-size: 24px;";
  const contentStyle = "flex: 1;";
  const titleStyle = "color: #ffffff; font-weight: bold; font-size: 15px; margin-bottom: 4px; display: block; font-family: 'Segoe UI', sans-serif;";
  const descStyle = "color: #9ca3af; font-size: 13px; margin: 0; line-height: 1.5; font-family: 'Segoe UI', sans-serif;";

  const createItem = (title: string, desc: string, icon: string, link?: string) => `
    <div style="${itemStyle}">
      <div style="${iconBoxStyle}">${icon}</div>
      <div style="${contentStyle}">
        <span style="${titleStyle}">
          ${link ? `<a href="${link}" target="_blank" style="color: #ffffff; text-decoration: none; border-bottom: 1px dashed rgba(255,255,255,0.3);">${title}</a>` : title}
        </span>
        <p style="${descStyle}">${desc}</p>
      </div>
    </div>
  `;

  // Logic mirroring ProposalView.tsx
  if ((isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.corporatePackage === 'Full' && booking.experience === 'Chaos Karts') {
    return [
      createItem('Karting Sessions', 'Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.', '🏎️', 'https://www.instagram.com/chaoskartsuae'),
      createItem('Hyper Tag', 'Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork.', '🥽', 'https://hypertag.ae/'),
      createItem('Food & Beverage Package', 'Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water.', '🍽️'),
      createItem('Corporate Room', 'Relax and recharge in our exclusive corporate room, equipped with amenities to ensure a comfortable and productive environment.', '💼')
    ].join('');
  }

  if ((isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.corporatePackage === 'Games Only' && booking.experience === 'Chaos Karts') {
    return [
      createItem('Karting Sessions', 'Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.', '🏎️', 'https://www.instagram.com/chaoskartsuae'),
      createItem('Hyper Tag', 'Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork.', '🥽', 'https://hypertag.ae/')
    ].join('');
  }

  if ((isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.corporatePackage === 'Full' && booking.experience === 'Pac-Man Live') {
    return [
      createItem('Pac-Man the Live Experience', 'Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality.', '🕹️'),
      createItem('Hyper Tag', 'Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork.', '🥽', 'https://hypertag.ae/'),
      createItem('Food & Beverage Package', 'Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water.', '🍽️'),
      createItem('Corporate Room', 'Relax and recharge in our exclusive corporate room, equipped with amenities to ensure a comfortable and productive environment.', '💼')
    ].join('');
  }

  if ((isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.corporatePackage === 'Games Only' && booking.experience === 'Pac-Man Live') {
    return [
      createItem('Pac-Man the Live Experience', 'Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality.', '🕹️'),
      createItem('Hyper Tag', 'Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork.', '🥽', 'https://hypertag.ae/')
    ].join('');
  }

  if ((isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.corporatePackage === 'Games Only' && booking.experience === 'Hyper Tag') {
    return [
      createItem('Hyper Tag', 'Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork.', '🥽', 'https://hypertag.ae/')
    ].join('');
  }

  // Default (Birthday / Standard)
  const sessionTitle = getExperienceDescription(booking.experience, booking.groupSize);
  const sessionDesc = booking.experience === 'Pac-Man Live' 
    ? 'Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality.' 
    : 'An immersive 20 minute racing experience that combines go-karting and video gaming using state-of-the-art projection technology.';
  const sessionIcon = booking.experience === 'Pac-Man Live' ? '🕹️' : '🏎️';

  return [
    createItem(sessionTitle, sessionDesc, sessionIcon, booking.experience === 'Chaos Karts' ? 'https://www.instagram.com/chaoskartsuae' : undefined),
    createItem('Hyper Tag', 'A fast-paced virtual reality world where teamwork, quick reflexes, and laughter lead the way.', '🥽', 'https://hypertag.ae/'),
    createItem('Food Package', '2 Slices of Margherita Pizza, 2 Chicken Tenders OR 4 Mozzarella Sticks, Fries, Organic Juice & Water per person.', '🍽️'),
    createItem('Private Room (40 minutes)', 'Includes a Balloon Arch, Decorations, Plates, Cutlery & A Cake Stand', '🎉')
  ].join('');
};

export const sendConfirmationEmail = async (booking: Booking): Promise<string> => {
  const safeName = escapeHtml(booking.customer.name);
  const safeExperience = escapeHtml(booking.experience);

  const baseUrl = (typeof window !== 'undefined' && window.location.origin)
    ? window.location.origin
    : 'https://activegamesevents.com';

  const dashboardUrl = `${baseUrl}/?view=client-dashboard&bookingId=${booking.id}`;

  const isPacman = booking.experience === 'Pac-Man Live';
  
  // Dynamic theme variables
  const themeColor = isPacman ? '#FACC15' : '#00F3FF';
  const themeColorRgb = isPacman ? '250, 204, 21' : '0, 243, 255';
  const bannerImage = 'banner.jpg';
  const isChaosKarts = booking.experience?.includes('Chaos Karts');

  const textGradientClass = isChaosKarts ? 'text-gradient-chaos' : isPacman ? 'text-gradient-pacman' : '';

  // Construct the full email body
  const emailContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Booking Confirmed - ${safeExperience}</title>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet" type="text/css">
      <style>
        body, p, a, span, div, td {
          font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
        }
        h1, h2, h3, h4, h5, h6 {
          font-family: 'SF Pro Display', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
        }
        @supports (-webkit-background-clip: text) {
          .text-gradient-chaos {
            background-image: linear-gradient(to right, #af3dc0, #595bd6, #68deeb) !important;
            -webkit-background-clip: text !important;
            -webkit-text-fill-color: transparent !important;
          }
          .text-gradient-pacman {
            background-image: linear-gradient(to right, #FFFF00, #FFA800, #FF0000) !important;
            -webkit-background-clip: text !important;
            -webkit-text-fill-color: transparent !important;
          }
        }
      </style>
    </head>
    <body style="margin: 0; padding: 0; background-color: #000000; font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;">
      <div style="max-width: 650px; margin: 40px auto; background-color: #12141D; overflow: hidden;">

        <!-- Banner -->
        <div style="background-color: #000;">
          <img src="${baseUrl}/assets/${bannerImage}" alt="Active Games Banner" style="width: 100%; height: auto; display: block;" />
        </div>

        <!-- Content Split Layout -->
        <div style="padding: 40px 30px;">
          <h1 style="text-align: center; color: #ffffff; margin-top: 0; font-size: 26px; font-weight: 900; text-transform: uppercase; letter-spacing: 2px;">Your Event is Set!</h1>
          <p style="text-align: center; color: #fff; margin-bottom: 25px; font-size: 15px; line-height: 1.6; font-weight: bold;">Hi <strong style="color: #fff;">${safeName}</strong>, get ready for an unforgettable <strong class="${textGradientClass}" style="color: ${themeColor};">${safeExperience}</strong> experience.</p>
          
          <!-- Centered Next Steps card with button inside -->
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td align="center">
                <table width="80%" cellpadding="0" cellspacing="0" border="0" style="background-color: #1a1d27; border: 1px solid #2d3748; border-radius: 8px;">
                  <tr>
                    <td width="100%" style="padding: 25px; vertical-align: top; background-image: url('${baseUrl}/assets/ns2.png'); background-size: cover; background-position: center; background-repeat: no-repeat; border-radius: 8px;">
                       <h2 style="color: #ffffff; margin-top: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 15px;">Next Steps</h2>
                       <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size: 13px; color: #fff; font-weight: bold; line-height: 1.8;">
                         <tr>
                           <td width="20" style="color: #ffffff;">✓</td>
                           <td>Invite your guests</td>
                         </tr>
                         <tr>
                           <td width="20" style="color: #ffffff;">✓</td>
                           <td>Sign required waivers</td>
                         </tr>
                         <tr>
                           <td width="20" style="color: #ffffff;">✓</td>
                           <td>Check pending balance</td>
                         </tr>
                         <tr>
                           <td width="20" style="color: #ffffff;">✓</td>
                           <td>Review food & add-ons</td>
                         </tr>
                       </table>
                       <div style="text-align: center; margin-top: 20px;">
                         <a href="${dashboardUrl}" style="display: inline-block; padding: 14px 24px; background-image: url('${baseUrl}/assets/sign.png'); background-size: 100% 100%; background-position: center; background-repeat: no-repeat; background-color: transparent; color: #fff; text-decoration: none; font-weight: bold; border-radius: 4px; text-transform: uppercase; letter-spacing: 1px; font-size: 13px; box-shadow: 0 4px 15px rgba(${themeColorRgb}, 0.3); border: none;">Dashboard</a>
                       </div>
                       <div style="text-align: center; margin-top: 25px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.1);">
                         <p style="color: #9ca3af; font-size: 12px; margin-bottom: 15px;">Corporate IT blocking the button? Scan to view on your phone or copy the link below:</p>
                         <img src="https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(dashboardUrl)}&color=000000&bgcolor=ffffff&qzone=1" alt="QR Code" style="width: 100px; height: 100px; border: 4px solid #fff; border-radius: 8px; margin-bottom: 10px;" />
                         <p style="color: #6b7280; font-size: 11px; word-break: break-all; user-select: all;">${dashboardUrl}</p>
                       </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          
          <p style="color: #fff; font-size: 12px; margin-top: 30px; text-align: center;">Active Games • Dubai, UAE</p>
        </div>
      </div>
    </body>
    </html>
  `;

  return emailContent;
};

export const createAdminAddonNotificationHtml = (
  booking: Booking,
  selections: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; },
  notes: string
): string => {
  const safeName = escapeHtml(booking.customer.name);
  const safeExperience = escapeHtml(booking.experience);
  const safeNotes = escapeHtml(notes);

  const baseUrl = (typeof window !== 'undefined' && window.location.origin)
    ? window.location.origin 
    : 'https://activegamesevents.com';
  
  const totalItems = (selections.extraRace || 0) + (selections.goodieBags || 0) + (selections.photographer || 0) + (selections.hyperTagSession || 0);

  const emailContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet" type="text/css">
      <style>
        body, p, a, div, td, center, strong, li { font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important; }
        body { margin: 0; padding: 0; background-color: #f3f4f6; color: #1f2937; }
        .container { max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.05); }
        .header { background-color: #1e3a8a; padding: 20px; text-align: center; color: white; }
        .body-content { padding: 30px; }
        .details-box { background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 20px; margin-top: 20px; }
        .detail-row { margin-bottom: 10px; }
        .detail-label { font-weight: bold; color: #4b5563; }
        .items-list { margin-top: 10px; padding-left: 20px; }
      </style>
    </head>
    <body>
      <table width="100%" border="0" cellspacing="0" cellpadding="0"><tr><td align="center">
      <table width="600" border="0" cellspacing="0" cellpadding="0" class="container">
        <tr>
          <td class="header">
            <h2 style="margin:0;">New Add-on Request</h2>
          </td>
        </tr>
        <tr>
          <td class="body-content">
            <p><strong>${safeName}</strong> has just submitted a request for add-ons.</p>
            
            <div class="details-box">
              <div class="detail-row"><span class="detail-label">Booking ID:</span> ${booking.id}</div>
              <div class="detail-row"><span class="detail-label">Event Date:</span> ${booking.date} at ${booking.time}</div>
              <div class="detail-row"><span class="detail-label">Experience:</span> ${safeExperience}</div>
              
              <div class="detail-row" style="margin-top: 20px;"><span class="detail-label">Requested Items:</span></div>
              <ul class="items-list">
                ${selections.extraRace > 0 ? `<li>Extra Group Race: ${selections.extraRace}</li>` : ''}
                ${(selections.hyperTagSession || 0) > 0 ? `<li>Extra Group Hyper Tag Session: ${selections.hyperTagSession}</li>` : ''}
                ${selections.goodieBags > 0 ? `<li>Goodie Bags: ${selections.goodieBags}</li>` : ''}
                ${selections.photographer > 0 ? `<li>Photographer: ${selections.photographer} hr(s)</li>` : ''}
                ${totalItems === 0 ? '<li>No specific items selected (possible removal request)</li>' : ''}
              </ul>

              ${notes ? `
                <div class="detail-row" style="margin-top: 20px;">
                  <span class="detail-label">Customer Notes:</span><br/>
                  <p style="background: #f3f4f6; padding: 10px; border-radius: 4px; margin-top: 8px;">${safeNotes}</p>
                </div>
              ` : ''}
            </div>

            <p style="margin-top: 30px; font-size: 14px; color: #6b7280;">Please log into the Admin Dashboard to review and approve/reject this request.</p>
          </td>
        </tr>
      </table>
      </td></tr></table>
    </body>
    </html>
  `;

  return emailContent;
};

export const sendProposalEmail = async (
  booking: Booking,
  addons: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; } = { extraRace: 0, goodieBags: 0, photographer: 0 },
  finalPrice: number = booking.totalPrice,
  checkoutUrl: string = ''
): Promise<string> => {
  const safeName = escapeHtml(booking.customer.name);
  const safeExperience = escapeHtml(booking.experience);

  const baseUrl = (typeof window !== 'undefined' && window.location.origin) 
    ? window.location.origin 
    : 'https://activegamesevents.com';
  const proposalUrl = `${baseUrl}/?view=proposal&bookingId=${booking.id}`;

  const isPacman = booking.experience === 'Pac-Man Live';
  
  // Dynamic theme variables
  const themeColor = isPacman ? '#FACC15' : '#00F3FF';
  const themeColorRgb = isPacman ? '250, 204, 21' : '0, 243, 255';
  const bannerImage = 'banner.jpg';
  const isChaosKarts = booking.experience?.includes('Chaos Karts');

  const textGradientClass = isChaosKarts ? 'text-gradient-chaos' : isPacman ? 'text-gradient-pacman' : '';

  const emailContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Booking Proposal - ${safeExperience}</title>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet" type="text/css">
      <style>
        body, p, a, span, div, td {
          font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
        }
        h1, h2, h3, h4, h5, h6 {
          font-family: 'SF Pro Display', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
        }
        @supports (-webkit-background-clip: text) {
          .text-gradient-chaos {
            background-image: linear-gradient(to right, #af3dc0, #595bd6, #68deeb) !important;
            -webkit-background-clip: text !important;
            -webkit-text-fill-color: transparent !important;
          }
          .text-gradient-pacman {
            background-image: linear-gradient(to right, #FFFF00, #FFA800, #FF0000) !important;
            -webkit-background-clip: text !important;
            -webkit-text-fill-color: transparent !important;
          }
        }
      </style>
    </head>
    <body style="margin: 0; padding: 0; background-color: #000000; font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;">
      <div style="max-width: 650px; margin: 40px auto; background-color: #12141D; overflow: hidden;">

        <!-- Banner -->
        <div style="background-color: #000;">
          <img src="${baseUrl}/assets/${bannerImage}" alt="Active Games Banner" style="width: 100%; height: auto; display: block;" />
        </div>

        <!-- Content Split Layout -->
        <div style="padding: 40px 30px;">
          <h1 style="text-align: center; color: #ffffff; margin-top: 0; font-size: 26px; font-weight: 900; text-transform: uppercase; letter-spacing: 2px;">Your Proposal is Ready!</h1>
          <p style="text-align: center; color: #fff; margin-bottom: 25px; font-size: 15px; line-height: 1.6; font-weight: bold;">Hi <strong style="color: #fff;">${safeName}</strong>, we're excited to host your upcoming event! We've put together a customized proposal for your <strong class="${textGradientClass}" style="color: ${themeColor};">${safeExperience}</strong> experience. Please review the full proposal details on your secure client portal.</p>
          
          <!-- Centered Next Steps card with button inside -->
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td align="center">
                <table width="80%" cellpadding="0" cellspacing="0" border="0" style="background-color: #1a1d27; border: 1px solid #2d3748; border-radius: 8px;">
                  <tr>
                    <td width="100%" style="padding: 25px; vertical-align: top; background-image: url('${baseUrl}/assets/ns2.png'); background-size: cover; background-position: center; background-repeat: no-repeat; border-radius: 8px;">
                       <h2 style="color: #ffffff; margin-top: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 15px;">Next Steps</h2>
                       <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size: 13px; color: #fff; font-weight: bold; line-height: 1.8;">
                         <tr>
                           <td width="20" style="color: #ffffff;">✓</td>
                           <td>Review proposal details</td>
                         </tr>
                         <tr>
                           <td width="20" style="color: #ffffff;">✓</td>
                           <td>Customize your event</td>
                         </tr>
                         <tr>
                           <td width="20" style="color: #ffffff;">✓</td>
                           <td>Secure your date</td>
                         </tr>
                       </table>
                       <div style="text-align: center; margin-top: 20px;">
                         <a href="${proposalUrl}" style="display: inline-block; padding: 14px 24px; background-image: url('${baseUrl}/assets/sign.png'); background-size: 100% 100%; background-position: center; background-repeat: no-repeat; background-color: transparent; color: #fff; text-decoration: none; font-weight: bold; border-radius: 4px; text-transform: uppercase; letter-spacing: 1px; font-size: 13px; box-shadow: 0 4px 15px rgba(${themeColorRgb}, 0.3); border: none;">View Proposal</a>
                       </div>
                       <div style="text-align: center; margin-top: 25px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.1);">
                         <p style="color: #9ca3af; font-size: 12px; margin-bottom: 15px;">Corporate IT blocking the button? Scan to view on your phone or copy the link below:</p>
                         <img src="https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(proposalUrl)}&color=000000&bgcolor=ffffff&qzone=1" alt="QR Code" style="width: 100px; height: 100px; border: 4px solid #fff; border-radius: 8px; margin-bottom: 10px;" />
                         <p style="color: #6b7280; font-size: 11px; word-break: break-all; user-select: all;">${proposalUrl}</p>
                       </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          
          <p style="color: #fff; font-size: 12px; margin-top: 30px; text-align: center;">Active Games • Dubai, UAE</p>
        </div>
      </div>
    </body>
    </html>
  `;

  return emailContent;
};

export const sendCancellationEmail = async (booking: Booking): Promise<string> => {
  const safeName = escapeHtml(booking.customer.name);
  const safeExperience = escapeHtml(booking.experience);

  const baseUrl = (typeof window !== 'undefined' && window.location.origin)
    ? window.location.origin
    : 'https://activegamesevents.com';
    
  const emailContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet" type="text/css">
      <style>
        body, p, a, div, td, center, strong { font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important; }
        body { margin: 0; padding: 0; background-color: #000000; }
        .container { max-width: 800px; margin: 40px auto; background-color: #0B0C10; border: 1px solid #1f2937; border-radius: 16px; overflow: hidden; }
        .body-content { padding: 40px; text-align: center; }
        .body-content p { color: #e5e7eb; font-size: 16px; line-height: 1.6; margin-bottom: 20px; }
        .footer { background-color: #08080b; padding: 30px; text-align: center; border-top: 1px solid #1f2937; }
        .footer p { color: #6b7280; font-size: 12px; margin: 0; line-height: 1.6; }
      </style>
    </head>
    <body style="margin: 0; padding: 0; background-color: #000000; background-image: url('${baseUrl}/assets/swirl-bg.jpg'); background-size: cover; background-position: center;">
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="padding: 20px 0;"><tr><td align="center">
      <table width="800" border="0" cellspacing="0" cellpadding="0" class="container" style="background-color: #0B0C10; box-shadow: 0 10px 40px rgba(0,0,0,0.8);">
        <tr>
          <td style="padding: 30px 0 10px 0; text-align: center; background-color: #000000;">
            <img src="${baseUrl}/assets/isometric_logo_no_bg.png" alt="Active Games Logo" style="width: 230px; height: auto; display: block; margin: 0 auto;" />
          </td>
        </tr>
        <tr>
          <td class="body-content">
            <h1 style="color: #ff3366; margin-bottom: 20px; text-transform: uppercase; font-family: 'SF Pro Display', 'Inter', sans-serif;">Booking Canceled</h1>
            <p>Hi <strong>${safeName}</strong>,</p>
            <p>We are writing to confirm that your booking for the <strong>${safeExperience}</strong> experience has been successfully canceled.</p>
            <p>If you believe this was an error or if you wish to reschedule, please get in touch with our team.</p>
          </td>
        </tr>
        <tr>
          <td class="footer">
            <p>
              If you have any questions, please reply directly to this email.
            </p>
          </td>
        </tr>
      </table>
      </td></tr></table>
    </body>
    </html>
  `;

  return emailContent;
};