import React from 'react';
import { useStore } from '../store';
import { Button } from './ui/Button';
import { cn, getExperienceDescription } from '../lib/utils';
import { NoiseBackground } from './ui/noise-background';
import { SparklesCore } from './ui/sparkles';
import {
    ArrowLeft,
    Utensils,
    PartyPopper,
    Gamepad2,
    Activity,
    Trophy,
    Gift,
    Briefcase
} from 'lucide-react';

export const InclusionsView: React.FC = () => {
    const { currentBooking, setView, goBack } = useStore();

    if (!currentBooking) return null;

    const renderInclusions = () => {
        // Corporate or School - Full Package - Chaos Karts
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Full' && currentBooking.experience === 'Chaos Karts') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        iconSrc="/assets/icon_chaos_karts_v1.png"
                        title="Karting Sessions"
                        description="Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience."
                        onClick={() => window.open('https://www.instagram.com/chaoskartsuae', '_blank')}
                    />
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                    <InclusionCard
                        iconSrc="/assets/fb.png"
                        title="Food & Beverage Package"
                        description="Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water."
                    />
                    {currentBooking.eventType !== 'School' && (
                        <InclusionCard
                            iconSrc="/assets/cr.png"
                            title="Corporate Room"
                            description="Relax and recharge in our exclusive corporate room, equipped with amenities to ensure a comfortable and productive environment for meetings, discussions, or simply unwinding after an exciting day of activities."
                        />
                    )}
                </div>
            );
        }

        // Corporate or School - Games Only - Chaos Karts
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Games Only' && currentBooking.experience === 'Chaos Karts') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        iconSrc="/assets/icon_chaos_karts_v1.png"
                        title="Karting Sessions"
                        description="Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience."
                        onClick={() => window.open('https://www.instagram.com/chaoskartsuae', '_blank')}
                    />
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                </div>
            );
        }

        // Corporate or School - Full Package - Pac-Man Live
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Full' && currentBooking.experience === 'Pac-Man Live') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        iconSrc="/assets/pacman_iso_glossy_transparent_nobase.png"
                        title="Pac-Man the Live Experience"
                        description="Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality in this ground breaking immersive adventure."
                    />
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                    <InclusionCard
                        iconSrc="/assets/fb.png"
                        title="Food & Beverage Package"
                        description="Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water."
                    />
                    {currentBooking.eventType !== 'School' && (
                        <InclusionCard
                            iconSrc="/assets/cr.png"
                            title="Corporate Room"
                            description="Relax and recharge in our exclusive corporate room, equipped with amenities to ensure a comfortable and productive environment for meetings, discussions, or simply unwinding after an exciting day of activities."
                        />
                    )}
                </div>
            );
        }

        // Corporate or School - Games Only - Pac-Man Live
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Games Only' && currentBooking.experience === 'Pac-Man Live') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        iconSrc="/assets/pacman_iso_glossy_transparent_nobase.png"
                        title="Pac-Man the Live Experience"
                        description="Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality in this ground breaking immersive adventure."
                    />
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                </div>
            );
        }

        // Corporate or School - Full Package - Hyper Tag
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Full' && currentBooking.experience === 'Hyper Tag') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                    <InclusionCard
                        iconSrc="/assets/fb.png"
                        title="Food & Beverage Package"
                        description="Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water."
                    />
                    {currentBooking.eventType !== 'School' && (
                        <InclusionCard
                            iconSrc="/assets/cr.png"
                            title="Corporate Room"
                            description="Relax and recharge in our exclusive corporate room, equipped with amenities to ensure a comfortable and productive environment for meetings, discussions, or simply unwinding after an exciting day of activities."
                        />
                    )}
                </div>
            );
        }

        // Corporate or School - Games Only - Hyper Tag
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Games Only' && currentBooking.experience === 'Hyper Tag') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                </div>
            );
        }

        // Corporate or School - Full Package - Both
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Full' && currentBooking.experience === 'Both') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        iconSrc="/assets/icon_chaos_karts_v1.png"
                        title="Karting Sessions"
                        description="Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience."
                        onClick={() => window.open('https://www.instagram.com/chaoskartsuae', '_blank')}
                    />
                    <InclusionCard
                        iconSrc="/assets/pacman_iso_glossy_transparent_nobase.png"
                        title="Pac-Man the Live Experience"
                        description="Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality in this ground breaking immersive adventure."
                    />
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                    <InclusionCard
                        iconSrc="/assets/fb.png"
                        title="Food & Beverage Package"
                        description="Indulge in a delicious spread of pizzas, nachos, chicken tenders, mozzarella sticks, coffee, tea and water."
                    />
                    {currentBooking.eventType !== 'School' && (
                        <InclusionCard
                            iconSrc="/assets/cr.png"
                            title="Corporate Room"
                            description="Relax and recharge in our exclusive corporate room, equipped with amenities to ensure a comfortable and productive environment for meetings, discussions, or simply unwinding after an exciting day of activities."
                        />
                    )}
                </div>
            );
        }

        // Corporate or School - Games Only - Both
        if (['Corporate', 'School'].includes(currentBooking.eventType) && currentBooking.corporatePackage === 'Games Only' && currentBooking.experience === 'Both') {
            return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <InclusionCard
                        iconSrc="/assets/icon_chaos_karts_v1.png"
                        title="Karting Sessions"
                        description="Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience."
                        onClick={() => window.open('https://www.instagram.com/chaoskartsuae', '_blank')}
                    />
                    <InclusionCard
                        iconSrc="/assets/pacman_iso_glossy_transparent_nobase.png"
                        title="Pac-Man the Live Experience"
                        description="Step into gaming history with the PAC-MAN LIVE EXPERIENCE – where the iconic arcade classic bursts into reality in this ground breaking immersive adventure."
                    />
                    <InclusionCard
                        icon={Activity}
                        title="Hyper Tag"
                        description="Build unbreakable bonds through intense firefights, strategic bomb defusing battles, and zombie survival in three action-packed VR games forging ultimate teamwork."
                    />
                </div>
            );
        }

        // Default Inclusions (Birthday / Standard)
        const isPacMan = currentBooking.experience === 'Pac-Man Live';
        const mainTitle = isPacMan ? 'Pac-Man Live Experience' : getExperienceDescription(currentBooking.experience, currentBooking.groupSize);
        const mainDesc = isPacMan
          ? 'Step into gaming history where the iconic arcade classic bursts into reality in this ground breaking immersive adventure.'
          : 'Enjoy thrilling karting races on our state-of-the-art track, perfect for team bonding and friendly competition. Each session is a 20 minutes experience.';
        const mainClick = isPacMan ? undefined : () => window.open('https://www.instagram.com/chaoskartsuae', '_blank');

        const isHyperTag = currentBooking.experience === 'Hyper Tag';

        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {!isHyperTag && (
                    <InclusionCard
                        iconSrc={isPacMan ? '/assets/pacman_iso_glossy_transparent_nobase.png' : '/assets/icon_chaos_karts_v1.png'}
                        title={mainTitle}
                        description={mainDesc}
                        onClick={mainClick}
                    />
                )}
                <InclusionCard
                    icon={Activity}
                    title="Hyper Tag"
                    description="Step into a vibrant, fast-paced world where teamwork, quick reflexes, and laughter lead the way. Compete in lighthearted challenges and fun missions designed to bring out everyone’s playful side."
                    onClick={() => window.open('https://hypertag.ae/', '_blank')}
                />
                <InclusionCard
                    iconSrc={currentBooking.eventType === "Birthday" ? "/assets/food_package_transparent_v4.png" : "/assets/fb.png"}
                    title="Food Package"
                    description="2 Slices of Pizza, 2 Chicken tenders, Fries, Juice"
                />
                <InclusionCard
                    iconSrc={currentBooking.eventType === "Birthday" ? "/assets/private_room_transparent.png" : undefined}
                    icon={currentBooking.eventType === "Birthday" ? undefined : PartyPopper}
                    title="Private Room (40 minutes)"
                    description="Includes Balloon Arch & decorations in the private room"
                />
                <InclusionCard
                    icon={Trophy}
                    title="Entertainment Extras"
                    description="4 Arcade games, Air hockey Table, Ping Pong Table"
                />
            </div>
        );
    };

    return (
        <div className="min-h-screen bg-neon-dark relative overflow-hidden">
            {/* Background Sparkles */}
            <div className="absolute inset-0 z-0">
                <SparklesCore
                    id="inclusionsSparkles"
                    background="transparent"
                    minSize={0.6}
                    maxSize={1.4}
                    particleDensity={30}
                    className="w-full h-full"
                    particleColor="#FFFFFF"
                />
            </div>

            <div className="relative z-10 container mx-auto px-6 py-12 max-w-5xl">
                <div className="flex justify-between items-center mb-12">
                    <Button variant="ghost" onClick={() => goBack()} className="text-gray-400 hover:text-white flex items-center gap-2">
                        <ArrowLeft size={20} /> {currentBooking.status === 'confirmed' ? 'Back to Booking' : 'Back to Proposal'}
                    </Button>
                    <div className="text-right">
                        <h1 className="text-4xl font-display font-bold text-white mb-2">Package Inclusions</h1>
                        <p className="text-neon-blue font-mono text-sm tracking-widest">{currentBooking.experience} • {currentBooking.eventType}</p>
                    </div>
                </div>

                <div className="bg-neon-card/50 backdrop-blur-xl border border-gray-800 rounded-3xl p-8 shadow-2xl overflow-hidden relative group">
                    {/* Animated Gradient Border */}
                    <div className="absolute inset-0 bg-gradient-to-br from-neon-blue/10 via-transparent to-neon-pink/10 opacity-50 group-hover:opacity-100 transition-opacity duration-500" />

                    <div className="relative z-10">
                        <div className="flex items-center gap-3 mb-8 border-b border-gray-800 pb-6">
                            <div className="p-3 bg-yellow-400/10 rounded-2xl text-yellow-400 shadow-[0_0_15px_rgba(250,204,21,0.2)]">
                                <Gift size={28} />
                            </div>
                            <div>
                                <h2 className="text-2xl font-display font-bold text-white">Your Premium Experience</h2>
                                <p className="text-gray-400 text-sm">Everything included in your selected package</p>
                            </div>
                        </div>

                        {renderInclusions()}
                    </div>
                </div>

                <div className="mt-12 flex justify-center">
                    <NoiseBackground
                        containerClassName="p-[2px] rounded-full"
                        gradientColors={["#6366f1", "#a855f7", "#ec4899"]}
                    >
                        <button
                            onClick={() => goBack()}
                            className="h-12 cursor-pointer rounded-full bg-gray-950 px-12 py-2 text-white shadow-[inset_0px_1px_0px_0px_rgba(255,255,255,0.1)] transition-all duration-100 active:scale-95 flex items-center gap-2 text-lg font-bold hover:bg-gray-900 border border-transparent"
                        >
                            {currentBooking.status === 'confirmed' ? 'Return to Booking' : 'Return to Proposal'}
                        </button>
                    </NoiseBackground>
                </div>
            </div>
        </div>
    );
};

interface InclusionCardProps {
    icon?: any;
    iconSrc?: string;
    title: string;
    description: string;
    onClick?: () => void;
}

const InclusionCard: React.FC<InclusionCardProps> = ({ icon: Icon, iconSrc, title, description, onClick }) => {
    const { currentBooking } = useStore();
    const isExcluded = currentBooking?.proposalData?.excludedInclusions?.some(t => title.includes(t) || t.includes(title));
    if (isExcluded) return null;

    return (
        <div 
            className={cn(
                "bg-gray-900/50 p-6 rounded-2xl transition-all duration-300 hover:scale-[1.02] flex gap-5 group",
                onClick && "cursor-pointer"
            )}
            onClick={onClick}
        >
            <div className="relative w-14 h-14 flex items-center justify-center shrink-0 group-hover:scale-110 transition-all">
                {iconSrc ? (
                    <img src={iconSrc} alt="" className="w-full h-full object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]" />
                ) : Icon ? (
                    <Icon size={32} className="text-yellow-400 filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]" />
                ) : null}
            </div>
            <div>
                <div className="flex items-center gap-2 mb-2">
                    <h4 className="text-white font-bold text-[1.15rem] group-hover:text-yellow-400 transition-colors">{title}</h4>
                    {onClick && (
                        <span className="text-[10px] uppercase tracking-wider text-yellow-400 font-bold px-1.5 py-0.5 rounded bg-yellow-400/10 border border-yellow-400/20 opacity-50 group-hover:opacity-100 transition-opacity">
                            View
                        </span>
                    )}
                </div>
                <p className="text-gray-400 text-base leading-relaxed">{description}</p>
            </div>
        </div>
    );
};
