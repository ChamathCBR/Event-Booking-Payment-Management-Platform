import React, { useState, useEffect } from 'react';
import { useStore } from '../store';
import { BookingFormData, ExperienceType, InquirySource, Gender, EventType, CorporatePackage, PriceSelection, VenueBookingType } from '../types';
import { Button } from './ui/Button';

import { LampContainer } from './ui/lamp';
import { EventFlowView } from './EventFlowView';
import { X, Calendar, Users, Gamepad2, User, Phone, Mail, Globe, Cake, Smile, Save, PartyPopper, Briefcase, Tag, DollarSign, Clock, LayoutTemplate, Send, GanttChart, MessageSquare } from 'lucide-react';
import { motion } from "framer-motion";

const getLocalDateString = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const SOURCES: InquirySource[] = ['Walk-in', 'Instagram', 'Facebook', 'Website Form', 'Email', 'Phone', 'WhatsApp', 'Google Search', 'Friends / Word of Mouth', 'Outbound Reach'];
const EVENT_TYPES: EventType[] = ['Birthday', 'Corporate', 'Venue Book Out', 'School'];
const GENDERS: string[] = ['Male', 'Female', 'Both'];
const CORPORATE_PACKAGES: CorporatePackage[] = ['Full', 'Games Only'];
const VENUE_BOOKING_TYPES: VenueBookingType[] = ['Birthday', 'Corporate', 'School'];

const TIMES = [
  '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', 
  '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
  '16:00', '16:30', '17:00', '17:30', '18:00', '18:30',
  '19:00', '19:30', '20:00', '20:30', '21:00'
];

// Used for default values when switching experiences, but strict validation is relaxed
const GROUP_DEFAULTS = {
  'Chaos Karts': { min: 10 },
  'Pac-Man Live': { min: 8 },
  'Hyper Tag': { min: 8 },
  'Both': { min: 1 },
  'Venue Bookout': { min: 1 }
};

export const BookingModal: React.FC = () => {
  const { isModalOpen, setModalOpen, createBooking, currentBooking, updateBookingDetails, confirmBookingAddons, currentUser } = useStore();
  const [showSchedule, setShowSchedule] = useState(false);
  const [formData, setFormData] = useState<BookingFormData>({
    name: '',
    email: '',
    telephone: '',
    source: 'Website Form',
    inquiryReceivedDate: getLocalDateString(),
    celebrantName: '',
    celebrantAge: '',
    celebrantGender: '',
    companyName: '',
    companyAddress: '',
    trnNumber: '',
    corporateNotes: '',
    corporatePackage: 'Full',
    priceSelection: '350',
    customPrice: '',
    venueBookingName: '',
    venueBookingType: 'Corporate',
    bookedHours: '',
    pricePerHour: '',
    date: '',
    time: '12:00',
    eventType: 'Birthday',
    groupSize: 10,
    experience: 'Chaos Karts',
    specialNotes: '',
    hasCustomBirthdayPrice: false,
    addons: { extraRace: 0, goodieBags: 0, photographer: 0, pizzaPlatter: 0, nachosPlatter: 0, wingsPlatter: 0, themedDecoration: 0, extraMeal: 0, vrAndFood: 0 }
  });
  const [errors, setErrors] = useState<Partial<Record<keyof BookingFormData, string>>>({});

  // Effect to load data ONLY when the modal first opens.
  // IMPORTANT: We deliberately exclude `currentBooking` from the dependency array.
  // If we included it, the form would reset every time the real-time subscription
  // updates the booking in the store — reverting any edits the user is making.
  const prevOpenRef = React.useRef(false);
  useEffect(() => {
    if (isModalOpen && !prevOpenRef.current) {
      // Modal just opened — populate form from currentBooking
      setShowSchedule(false);
      
      const safeDate = (d?: string) => {
        if (!d) return '';
        if (d.includes('T')) return d.split('T')[0];
        if (d.includes('/')) {
          const parts = d.split('/');
          if (parts.length === 3 && parts[2].length === 4) {
             // Assume DD/MM/YYYY if year is at the end, as is standard in UAE
             return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
          }
        }
        // If it's MM/DD/YYYY HH:MM:SS (e.g. 4/30/2026 20:05:00)
        if (d.includes(' ') && d.includes('/')) {
           const [datePart] = d.split(' ');
           const parts = datePart.split('/');
           if (parts.length === 3 && parts[2].length === 4) {
             // It might be M/D/YYYY
             return `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
           }
        }
        return d; // Fallback
      };

      if (currentBooking) {
        setFormData({
            name: currentBooking.customer.name,
            email: currentBooking.customer.email,
            telephone: currentBooking.customer.telephone,
            source: currentBooking.source,
            inquiryReceivedDate: safeDate(currentBooking.inquiryReceivedDate || currentBooking.createdAt) || getLocalDateString(),
            celebrantName: currentBooking.celebrantName,
            celebrantAge: currentBooking.celebrantAge,
            celebrantGender: currentBooking.celebrantGender,
            companyName: currentBooking.companyName || '',
            companyAddress: currentBooking.companyAddress || '',
            trnNumber: currentBooking.trnNumber || '',
            corporateNotes: currentBooking.corporateNotes || '',
            corporatePackage: currentBooking.corporatePackage || 'Full',
            priceSelection: currentBooking.priceSelection || '350',
            customPrice: (currentBooking.priceSelection === 'Custom' || currentBooking.hasCustomBirthdayPrice) && currentBooking.pricePerPerson ? currentBooking.pricePerPerson : '',
            venueBookingName: currentBooking.venueBookingName || '',
            venueBookingType: currentBooking.venueBookingType || 'Corporate',
            bookedHours: currentBooking.bookedHours || '',
            pricePerHour: currentBooking.pricePerHour || '',
            date: safeDate(currentBooking.date),
            time: currentBooking.time || '12:00',
            eventType: currentBooking.eventType,
            groupSize: currentBooking.groupSize,
            experience: currentBooking.experience,
            specialNotes: currentBooking.specialNotes || '',
            hasCustomBirthdayPrice: currentBooking.hasCustomBirthdayPrice || false,
            addons: currentBooking.addons ? { ...currentBooking.addons } : { extraRace: 0, goodieBags: 0, photographer: 0, pizzaPlatter: 0, nachosPlatter: 0, wingsPlatter: 0, themedDecoration: 0, extraMeal: 0, vrAndFood: 0 }
        });
      } else {
        setFormData({
            name: '',
            email: '',
            telephone: '',
            source: 'Website Form',
            inquiryReceivedDate: getLocalDateString(),
            celebrantName: '',
            celebrantAge: '',
            celebrantGender: '',
            companyName: '',
            companyAddress: '',
            trnNumber: '',
            corporateNotes: '',
            corporatePackage: 'Full',
            priceSelection: '350',
            customPrice: '',
            venueBookingName: '',
            venueBookingType: 'Corporate',
            bookedHours: '',
            pricePerHour: '',
            date: '',
            time: '12:00',
            eventType: 'Birthday',
            groupSize: 10,
            experience: 'Chaos Karts',
            specialNotes: '',
            hasCustomBirthdayPrice: false,
            addons: { extraRace: 0, goodieBags: 0, photographer: 0, pizzaPlatter: 0, nachosPlatter: 0, wingsPlatter: 0, themedDecoration: 0, extraMeal: 0, vrAndFood: 0 }
        });
      }
      setErrors({});
    }
    prevOpenRef.current = isModalOpen;
  }, [isModalOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isModalOpen) return null;

  // Render Event Flow View Overlay
  if (showSchedule) {
      return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm animate-in fade-in duration-300">
              <div className="w-full h-full relative">
                  <EventFlowView 
                      initialDate={formData.date || new Date().toISOString().split('T')[0]} 
                      onBack={() => setShowSchedule(false)}
                      className="h-full w-full"
                  />
              </div>
          </div>
      );
  }

  const validate = () => {
    const newErrors: typeof errors = {};
    const hasContact = Boolean(formData.name.trim() || formData.email.trim() || formData.telephone.trim());
    if (!hasContact) newErrors.name = 'Add a name, email, or phone';
    if (formData.email.trim() && !formData.email.includes('@')) newErrors.email = 'Invalid email';
    
    // Only validate celebrant details if it's a Birthday
    if (formData.eventType === 'Birthday') {
      if (formData.hasCustomBirthdayPrice && !formData.customPrice) {
        newErrors.customPrice = 'Custom price is required';
      }
    }

    // Validate Corporate and School details
    if (formData.eventType === 'Corporate' || formData.eventType === 'School') {
      if (formData.priceSelection === 'Custom' && !formData.customPrice) {
        newErrors.customPrice = 'Custom price is required';
      }
    }

    // Validate Venue Book Out details
    if (formData.eventType === 'Venue Book Out') {
      if (formData.bookedHours && !formData.pricePerHour) newErrors.pricePerHour = 'Price per hour required';
      if (formData.pricePerHour && !formData.bookedHours) newErrors.bookedHours = 'Hours required';
    }
    
    // Group Size Validation
    // All event types (Birthday, Corporate, Venue Book Out) now allow flexible group sizes per person
    if (formData.groupSize < 1) {
         newErrors.groupSize = "Group size must be at least 1";
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      if (currentBooking) {
        updateBookingDetails(currentBooking.id, formData);
      } else {
        createBooking(formData);
      }
    }
  };

  const handleChange = (field: keyof BookingFormData, value: any) => {
    if (field === 'eventType') {
      const newType = value as EventType;
      // If switching away from Venue Book Out and experience is 'Both', reset to 'Chaos Karts'
      // because 'Both' is only valid for Venue Book Out
      let newExperience = formData.experience;
      if (newType !== 'Venue Book Out' && (formData.experience === 'Both' || formData.experience === 'Venue Bookout')) {
        newExperience = 'Chaos Karts';
      }
      
      let newPriceSelection = formData.priceSelection;
      if (newType === 'School' && (newPriceSelection === '350' || newPriceSelection === '250')) {
        newPriceSelection = formData.corporatePackage === 'Full' ? '140' : '120';
      } else if (newType === 'Corporate' && (newPriceSelection === '140' || newPriceSelection === '120')) {
        newPriceSelection = formData.corporatePackage === 'Full' ? '350' : '250';
      }
      
      setFormData(prev => ({ 
        ...prev, 
        [field]: value, 
        experience: newExperience,
        priceSelection: newPriceSelection
      }));
    } else if (field === 'experience') {
      const newExperience = value as ExperienceType;
      // Use defaults to set a reasonable starting point, but allow flexibility
      const defaults = GROUP_DEFAULTS[newExperience];
      
      setFormData(prev => {
        let newTime = prev.time;
        if (newExperience === 'Pac-Man Live' && newTime) {
          const [hours, minutes] = newTime.split(':').map(Number);
          if (minutes !== 0 && minutes !== 30) {
            const roundedMinutes = minutes >= 15 && minutes < 45 ? '30' : '00';
            const newHours = minutes >= 45 ? (hours + 1) % 24 : hours;
            newTime = `${String(newHours).padStart(2, '0')}:${roundedMinutes}`;
          }
        }
        
        return { 
          ...prev, 
          [field]: value,
          groupSize: defaults.min,
          time: newTime
        };
      });
      
      if (errors.groupSize) {
        setErrors(prev => {
          const { groupSize, ...rest } = prev;
          return rest;
        });
      }
    } else if (field === 'corporatePackage') {
      const newPackage = value as CorporatePackage;
      let newPriceSelection = formData.priceSelection;
      
      // Auto-select default price based on package
      if (newPackage === 'Full') {
        newPriceSelection = formData.eventType === 'School' ? '140' : '350';
      } else if (newPackage === 'Games Only') {
        newPriceSelection = formData.eventType === 'School' ? '120' : '250';
      }
      
      setFormData(prev => ({ 
        ...prev, 
        [field]: value,
        priceSelection: newPriceSelection,
        customPrice: newPriceSelection === 'Custom' ? prev.customPrice : ""
      }));
    } else if (field === 'priceSelection') {
      setFormData(prev => ({ ...prev, [field]: value }));
    } else if (field === 'time') {
      const newTime = value as string;
      if (formData.experience === 'Pac-Man Live' && newTime) {
        const [hours, minutes] = newTime.split(':').map(Number);
        if (minutes !== 0 && minutes !== 30) {
          const roundedMinutes = minutes >= 15 && minutes < 45 ? '30' : '00';
          const newHours = minutes >= 45 ? (hours + 1) % 24 : hours;
          const adjustedTime = `${String(newHours).padStart(2, '0')}:${roundedMinutes}`;
          setFormData(prev => ({ ...prev, [field]: adjustedTime }));
        } else {
          setFormData(prev => ({ ...prev, [field]: value }));
        }
      } else {
        setFormData(prev => ({ ...prev, [field]: value }));
      }
    } else {
      setFormData(prev => ({ ...prev, [field]: value }));
    }

    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };



  // All inputs are now flexible
  const isFlexibleGroupSize = true;
  const constraints = { min: 1, max: 999, step: 1 };

  const isEditing = !!currentBooking;

  const experiencesToShow: ExperienceType[] = formData.eventType === 'Venue Book Out'
    ? ['Chaos Karts', 'Pac-Man Live', 'Hyper Tag', 'Both', 'Venue Bookout']
    : formData.eventType === 'Corporate' || formData.eventType === 'School'
    ? ['Chaos Karts', 'Pac-Man Live', 'Hyper Tag', 'Both']
    : ['Chaos Karts', 'Pac-Man Live', 'Hyper Tag'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm will-change-transform">
      <div className="bg-neon-card border border-gray-800 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-300 relative">

        
        {/* Header with Lamp Effect */}
        <div className="relative z-10 overflow-hidden bg-slate-950">
          {/* Absolute positioned LampContainer acting as background */}
          <div className="absolute inset-0 w-full h-[300px] -top-[100px] pointer-events-none will-change-transform">
             <LampContainer className="w-full h-full bg-transparent" />
          </div>

          {/* Header Content */}
          <div className="relative z-20 flex justify-between items-center p-6 border-b border-gray-800/50 pt-8">
            <div>
              <motion.h2 
                initial={{ opacity: 0.5, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.5 }}
                className="text-3xl font-display font-bold text-transparent bg-clip-text bg-gradient-to-b from-white to-white/70"
              >
                {isEditing ? 'Edit Inquiry' : 'New Inquiry'}
              </motion.h2>
              <motion.p 
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.5 }}
                className="text-gray-400 text-sm mt-1"
              >
                {isEditing ? `Update details for inquiry #${currentBooking.id}` : 'Enter details for a new inquiry.'}
              </motion.p>
            </div>
            <button 
              onClick={() => setModalOpen(false)}
              className="p-2 hover:bg-white/10 rounded-full transition-colors text-gray-400 hover:text-white"
            >
              <X size={24} />
            </button>
          </div>
        </div>

        {/* Pending Add-ons Alert */}
        {isEditing && currentBooking?.pendingAddons && (
          <div className="relative z-10 mx-6 mt-6 bg-orange-500/10 border border-orange-500/50 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 backdrop-blur-md will-change-transform">
            <div>
              <h4 className="text-orange-400 font-bold flex items-center gap-2">
                <PartyPopper size={16} /> New Add-on Request
              </h4>
              <p className="text-gray-300 text-sm mt-1">
                Client has requested: 
                {currentBooking.pendingAddons.extraRace > 0 ? ` ${currentBooking.pendingAddons.extraRace}x Extra Group Race,` : ''}
                {currentBooking.pendingAddons.goodieBags > 0 ? ` ${currentBooking.pendingAddons.goodieBags}x Goodie Bags,` : ''}
                {currentBooking.pendingAddons.photographer > 0 ? ` ${currentBooking.pendingAddons.photographer}x Photographer` : ''}
              </p>
            </div>
            <Button
               type="button"
               onClick={() => confirmBookingAddons(currentBooking.id)}
               className="bg-orange-500 text-white font-bold shrink-0 hover:bg-orange-600 border-none px-4 py-2"
            >
               Confirm Add-Ons
            </Button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto max-h-[80dvh] relative z-10 bg-gray-900/50 backdrop-blur-sm will-change-transform custom-scrollbar">
          {/* Contact Details Section */}
          <div className="space-y-4">
            <h3 className="text-neon-blue font-display text-sm uppercase tracking-wider mb-2">Contact Details</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <User size={16} /> Name
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => handleChange('name', e.target.value)}
                  className={`w-full bg-gray-900/50 border ${errors.name ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                  placeholder="John Doe"
                />
                {errors.name && <span className="text-xs text-red-400">{errors.name}</span>}
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <Mail size={16} /> Email
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={e => handleChange('email', e.target.value)}
                  className={`w-full bg-gray-900/50 border ${errors.email ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                  placeholder="john@example.com"
                />
                 {errors.email && <span className="text-xs text-red-400">{errors.email}</span>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <Phone size={16} /> Telephone
                </label>
                <input
                  type="tel"
                  value={formData.telephone}
                  onChange={e => handleChange('telephone', e.target.value)}
                  className={`w-full bg-gray-900/50 border ${errors.telephone ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                  placeholder="+1 (555) 000-0000"
                />
                 {errors.telephone && <span className="text-xs text-red-400">{errors.telephone}</span>}
              </div>

              <div className="space-y-2">
                 <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <PartyPopper size={16} /> Event Type
                </label>
                <select
                  value={formData.eventType}
                  onChange={e => handleChange('eventType', e.target.value as EventType)}
                  className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none appearance-none"
                >
                  {EVENT_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <Globe size={16} /> Source
                </label>
                <select
                  value={formData.source}
                  onChange={e => handleChange('source', e.target.value as InquirySource)}
                  className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none appearance-none"
                >
                  {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <Calendar size={16} /> Inquiry Received
                </label>
                <input
                  type="date"
                  value={formData.inquiryReceivedDate}
                  onChange={e => handleChange('inquiryReceivedDate', e.target.value)}
                  className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                />
              </div>
            </div>
          </div>

          {/* Conditional Sections based on Event Type */}
          
          {/* Corporate Details Section */}
          {(formData.eventType === 'Corporate' || formData.eventType === 'School') && (
            <>
              <div className="h-px bg-gray-800" />
              <div className="space-y-4 animate-in slide-in-from-top-4 fade-in duration-300">
                <h3 className="text-neon-blue font-display text-sm uppercase tracking-wider mb-2">
                  {formData.eventType === 'School' ? 'School Details' : 'Corporate Details'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  
                  <div className="space-y-2 md:col-span-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <Briefcase size={16} /> {formData.eventType === 'School' ? 'School Name' : 'Company Name'}
                     </label>
                     <input
                       type="text"
                       value={formData.companyName}
                       onChange={e => handleChange('companyName', e.target.value)}
                       className={`w-full bg-gray-900/50 border ${errors.companyName ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                       placeholder={formData.eventType === 'School' ? "Springfield Elementary" : "Acme Corp"}
                     />
                     {errors.companyName && <span className="text-xs text-red-400">{errors.companyName}</span>}
                  </div>

                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                      <Briefcase size={16} /> {formData.eventType === 'School' ? 'School Address' : 'Company Address'}
                    </label>
                    <input
                      type="text"
                      value={formData.companyAddress || ''}
                      onChange={e => handleChange('companyAddress', e.target.value)}
                      className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                      placeholder={formData.eventType === 'School' ? "123 School Rd, Dubai, UAE" : "123 Business Rd, Dubai, UAE"}
                    />
                  </div>

                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                      <Briefcase size={16} /> TRN Number
                    </label>
                    <input
                      type="text"
                      value={formData.trnNumber || ''}
                      onChange={e => handleChange('trnNumber', e.target.value)}
                      className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                      placeholder="100000000000000"
                    />
                  </div>

                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                      <Briefcase size={16} /> {formData.eventType === 'School' ? 'School Notes' : 'Corporate Notes'}
                    </label>
                    <textarea
                      value={formData.corporateNotes || ''}
                      onChange={e => handleChange('corporateNotes', e.target.value)}
                      className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all min-h-[80px] resize-y custom-scrollbar"
                      placeholder="Additional details (max 100 words)..."
                    />
                  </div>

                  <div className="space-y-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <Tag size={16} /> Package
                     </label>
                     <select
                       value={formData.corporatePackage}
                       onChange={e => handleChange('corporatePackage', e.target.value as CorporatePackage)}
                       className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none appearance-none"
                     >
                       {CORPORATE_PACKAGES.map(pkg => <option key={pkg} value={pkg}>{pkg}</option>)}
                     </select>
                  </div>

                  <div className="space-y-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <DollarSign size={16} /> Price Per Person
                     </label>
                     <div className="flex gap-2">
                         <select
                           value={formData.priceSelection}
                           onChange={e => handleChange('priceSelection', e.target.value as PriceSelection)}
                           className={`flex-1 bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none appearance-none`}
                         >
                           {(formData.eventType === 'School' ? ['140', '120', 'Custom'] : ['350', '250', 'Custom']).map(opt => <option key={opt} value={opt}>{opt === 'Custom' ? 'Custom' : `AED ${opt}`}</option>)}
                         </select>
                         
                         {formData.priceSelection === 'Custom' && (
                           <input
                             type="number"
                             min="0"
                             value={formData.customPrice}
                             onChange={e => handleChange('customPrice', parseFloat(e.target.value) || '')}
                             className={`w-24 bg-gray-900/50 border ${errors.customPrice ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue outline-none`}
                             placeholder="0"
                           />
                         )}
                     </div>
                     {errors.customPrice && <span className="text-xs text-red-400 block">{errors.customPrice}</span>}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Venue Book Out Details Section */}
          {formData.eventType === 'Venue Book Out' && (
            <>
              <div className="h-px bg-gray-800" />
              <div className="space-y-4 animate-in slide-in-from-top-4 fade-in duration-300">
                <h3 className="text-neon-pink font-display text-sm uppercase tracking-wider mb-2">Venue Book Out Details</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  
                  <div className="space-y-2 md:col-span-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <LayoutTemplate size={16} /> Booking Name
                     </label>
                     <input
                       type="text"
                       value={formData.venueBookingName}
                       onChange={e => handleChange('venueBookingName', e.target.value)}
                       className={`w-full bg-gray-900/50 border ${errors.venueBookingName ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                       placeholder="Private Event Name"
                     />
                     {errors.venueBookingName && <span className="text-xs text-red-400">{errors.venueBookingName}</span>}
                  </div>

                  <div className="space-y-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <Tag size={16} /> Sub Type
                     </label>
                     <select
                       value={formData.venueBookingType}
                       onChange={e => handleChange('venueBookingType', e.target.value as VenueBookingType)}
                       className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none appearance-none"
                     >
                       {VENUE_BOOKING_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
                     </select>
                  </div>

                  <div className="space-y-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <Clock size={16} /> Booked Hours
                     </label>
                     <input
                       type="number"
                       min="1"
                       value={formData.bookedHours}
                       onChange={e => handleChange('bookedHours', parseFloat(e.target.value) || '')}
                       className={`w-full bg-gray-900/50 border ${errors.bookedHours ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue outline-none`}
                       placeholder="2"
                     />
                     {errors.bookedHours && <span className="text-xs text-red-400 block">{errors.bookedHours}</span>}
                  </div>

                  <div className="space-y-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <DollarSign size={16} /> Price Per Hour (AED)
                     </label>
                     <input
                       type="number"
                       min="0"
                       value={formData.pricePerHour}
                       onChange={e => handleChange('pricePerHour', parseFloat(e.target.value) || '')}
                       className={`w-full bg-gray-900/50 border ${errors.pricePerHour ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue outline-none`}
                       placeholder="1000"
                     />
                     {errors.pricePerHour && <span className="text-xs text-red-400 block">{errors.pricePerHour}</span>}
                  </div>

                </div>
              </div>
            </>
          )}

          {/* Celebrant Details Section */}
          {formData.eventType === 'Birthday' && (
            <>
              <div className="h-px bg-gray-800" />
              <div className="space-y-4 animate-in slide-in-from-top-4 fade-in duration-300">
                 <h3 className="text-neon-purple font-display text-sm uppercase tracking-wider mb-2">Celebrant Details</h3>
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                   <div className="space-y-2 md:col-span-1">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <Cake size={16} /> Celebrant Name
                     </label>
                     <input
                       type="text"
                       value={formData.celebrantName}
                       onChange={e => handleChange('celebrantName', e.target.value)}
                       className={`w-full bg-gray-900/50 border ${errors.celebrantName ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                       placeholder="Birthday Star"
                     />
                     {errors.celebrantName && <span className="text-xs text-red-400">{errors.celebrantName}</span>}
                   </div>

                   <div className="space-y-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <Smile size={16} /> Gender
                     </label>
                     <select
                       value={formData.celebrantGender}
                       onChange={e => handleChange('celebrantGender', e.target.value as Gender)}
                       className={`w-full bg-gray-900/50 border ${errors.celebrantGender ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue outline-none appearance-none`}
                     >
                       <option value="" disabled>Select</option>
                       {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
                     </select>
                     {errors.celebrantGender && <span className="text-xs text-red-400">{errors.celebrantGender}</span>}
                   </div>

                   <div className="space-y-2">
                     <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                       <Cake size={16} /> Age
                     </label>
                     <input
                       type="number"
                       min="1"
                       max="120"
                       value={formData.celebrantAge}
                       onChange={e => handleChange('celebrantAge', parseInt(e.target.value) || '')}
                       className={`w-full bg-gray-900/50 border ${errors.celebrantAge ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                       placeholder="Age"
                     />
                     {errors.celebrantAge && <span className="text-xs text-red-400">{errors.celebrantAge}</span>}
                   </div>
                 </div>

                 {/* Custom Birthday Price Tick Box */}
                 <div className="mt-4 space-y-4 border border-gray-800 rounded-lg p-4 bg-gray-900/30">
                   <div className="flex items-center gap-2">
                     <input
                       type="checkbox"
                       id="hasCustomBirthdayPrice"
                       checked={formData.hasCustomBirthdayPrice}
                       onChange={e => handleChange('hasCustomBirthdayPrice', e.target.checked)}
                       className="w-4 h-4 rounded border-gray-700 bg-gray-900/50 text-neon-blue focus:ring-neon-blue focus:ring-offset-gray-900"
                     />
                     <label htmlFor="hasCustomBirthdayPrice" className="text-sm font-medium text-gray-300 cursor-pointer select-none">
                       Enable Custom Per-Person Price
                     </label>
                   </div>
                   
                   {formData.hasCustomBirthdayPrice && (
                     <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-200 pl-6">
                       <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                         <DollarSign size={14} /> Price Per Person (AED)
                       </label>
                       <input
                         type="number"
                         min="0"
                         value={formData.customPrice}
                         onChange={e => handleChange('customPrice', parseFloat(e.target.value) || '')}
                         className={`w-32 bg-gray-900/50 border ${errors.customPrice ? 'border-red-500' : 'border-gray-700'} rounded-lg p-2 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                         placeholder="e.g. 150"
                       />
                       {errors.customPrice && <span className="text-xs text-red-400 block">{errors.customPrice}</span>}
                     </div>
                   )}
                 </div>
              </div>
            </>
          )}

          <div className="h-px bg-gray-800" />

          {/* Special Notes Section */}
          <div className="space-y-4 animate-in slide-in-from-top-4 fade-in duration-300">
             <h3 className="text-neon-blue font-display text-sm uppercase tracking-wider mb-2">Special Notes</h3>
             <div className="space-y-2">
                 <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                   <MessageSquare size={16} /> Requests & Notes
                 </label>
                 <textarea
                   value={formData.specialNotes || ''}
                   onChange={e => handleChange('specialNotes', e.target.value)}
                   className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all min-h-[100px] resize-y custom-scrollbar"
                   placeholder="Any special requests or additional information..."
                 />
             </div>
          </div>

          <div className="h-px bg-gray-800" />

          {/* Experience Details Section */}
          <div className="space-y-4">
             <h3 className="text-neon-pink font-display text-sm uppercase tracking-wider mb-2">Experience Details</h3>
             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <Gamepad2 size={16} /> Experience
                </label>
                <div className={`grid ${experiencesToShow.length > 2 ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                  {experiencesToShow.map(exp => (
                    <button
                      key={exp}
                      type="button"
                      onClick={() => handleChange('experience', exp)}
                      className={`p-3 rounded-lg border text-sm font-bold transition-all ${
                        formData.experience === exp 
                          ? 'border-neon-pink bg-neon-pink/10 text-white' 
                          : 'border-gray-700 bg-gray-900/30 text-gray-400 hover:bg-gray-800'
                      }`}
                    >
                      {exp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                   <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                     <Users size={16} /> Group Size
                   </label>
                   {!isFlexibleGroupSize && <span className="text-xs text-gray-500">Max: {constraints.max}</span>}
                </div>
                <input
                  type="number"
                  min={constraints.min}
                  max={constraints.max}
                  step={constraints.step}
                  value={formData.groupSize || ''}
                  onChange={e => handleChange('groupSize', parseInt(e.target.value) || 0)}
                  className={`w-full bg-gray-900/50 border ${errors.groupSize ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                />
                 {errors.groupSize && <span className="text-xs text-red-400">{errors.groupSize}</span>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <Calendar size={16} /> Date
                </label>
                <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={formData.date}
                      onChange={e => handleChange('date', e.target.value)}
                      className={`w-full bg-gray-900/50 border ${errors.date ? 'border-red-500' : 'border-gray-700'} rounded-lg p-3 text-white focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all`}
                      min={isEditing || currentUser === 'Chamath' ? undefined : new Date().toISOString().split('T')[0]}
                    />
                    <button
                        type="button"
                        onClick={() => setShowSchedule(true)}
                        className="p-3 bg-gray-800 border border-gray-700 rounded-lg text-neon-blue hover:bg-gray-700 transition-colors tooltip-trigger"
                        title="View Event Flow"
                    >
                        <GanttChart size={20} />
                    </button>
                </div>
                 {errors.date && <span className="text-xs text-red-400">{errors.date}</span>}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
                  <Clock size={16} /> Time
                </label>
                <input
                  type="time"
                  value={formData.time || '12:00'}
                  onChange={e => handleChange('time', e.target.value)}
                  step={formData.experience === 'Pac-Man Live' ? 1800 : undefined}
                  className="w-full bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-white focus:border-neon-blue outline-none"
                />
              </div>
            </div>
          </div>



          <div className="flex gap-4 pt-6 mt-6 border-t border-gray-800">
            <Button type="submit" fullWidth variant="primary" className="text-lg">
              {isEditing ? (
                 <>
                   <Save size={20} /> Update Inquiry
                 </>
              ) : (
                 <>
                   <Send size={20} /> Create Inquiry
                 </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
