import React from "react";
import { cn, getExperienceDescription } from "../../lib/utils";
import { Booking } from "../../types";
import { GoKartIcon } from "../ui/CustomIcons";
import { X, Plus, RefreshCw } from "lucide-react";

interface InclusionItemProps {
  title: string;
  iconSrc: string;
  alt: string;
  href?: string;
  isBold?: boolean;
  groupClass?: string;
  isExcluded?: boolean;
  onToggle?: () => void;
  displayTitle?: string;
}

const InclusionItem: React.FC<InclusionItemProps> = ({
  title, iconSrc, alt, href, isBold = true, groupClass, isExcluded, onToggle, displayTitle
}) => {
  if (isExcluded) return null;

  return (
    <li
      className={cn(
        "flex gap-5 items-center p-2 rounded-xl transition-all relative",
        href ? "cursor-pointer hover:bg-white/5 " + (groupClass || "") : ""
      )}
      onClick={(e) => {
        if (href) {
          window.open(href, "_blank");
        }
      }}
    >
      <div className="mt-1 text-neon-pink h-fit flex items-center justify-center w-[56px] min-w-[56px] min-h-[56px] shrink-0">
        {iconSrc && <img src={iconSrc} alt={alt} className="w-14 h-14 object-contain" />}
      </div>
      <div className="flex items-center flex-1 justify-between">
        <div className="flex items-center gap-2">
          <strong className={cn("text-white block text-2xl transition-colors", isBold ? "font-bold" : "", href && groupClass ? `group-hover/${groupClass.split('/')[1]}:text-neon-pink` : "")}>
            {displayTitle || title}
          </strong>
          {href && (
            <span className={cn("text-[8px] uppercase tracking-tighter text-neon-pink font-bold px-1 py-0.5 rounded bg-neon-pink/10 border border-neon-pink/20 opacity-0 transition-opacity", groupClass ? `group-hover/${groupClass.split('/')[1]}:opacity-100` : "")}>
              Instagram
            </span>
          )}
        </div>
        {onToggle && (
          <button 
            onClick={(e) => { e.stopPropagation(); onToggle(); }}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
          >
            <X size={16} />
          </button>
        )}
      </div>
    </li>
  );
};

interface ProposalInclusionsProps {
  currentBooking: Booking;
  onToggleInclusion?: (title: string) => void;
}

export const ProposalInclusions: React.FC<ProposalInclusionsProps> = React.memo(({ currentBooking, onToggleInclusion }) => {
  const isExcluded = (title: string) => currentBooking.proposalData?.excludedInclusions?.includes(title) ?? false;
  const excludedItems = currentBooking.proposalData?.excludedInclusions || [];
  
  const renderKarting = () => (
    <InclusionItem
      title="Karting Sessions"
      iconSrc="/assets/icon_chaos_karts_v1.png"
      alt="Chaos Karts"
      href="https://www.instagram.com/chaoskartsuae"
      groupClass="group/link"
      isExcluded={isExcluded("Karting Sessions")}
      onToggle={onToggleInclusion ? () => onToggleInclusion("Karting Sessions") : undefined}
    />
  );

  const renderPacMan = () => (
    <InclusionItem
      title="Pac-Man Live Experience"
      iconSrc="/assets/pacman_iso_glossy_transparent_nobase.png"
      alt="Pac-Man"
      isExcluded={isExcluded("Pac-Man Live Experience")}
      onToggle={onToggleInclusion ? () => onToggleInclusion("Pac-Man Live Experience") : undefined}
    />
  );

  const renderHyperTag = () => (
    <InclusionItem
      title="Hyper Tag"
      iconSrc="/assets/hyper_tag_icon.png"
      alt="Hyper Tag"
      href="https://hypertag.ae/"
      groupClass="group/hl-link"
      isExcluded={isExcluded("Hyper Tag")}
      onToggle={onToggleInclusion ? () => onToggleInclusion("Hyper Tag") : undefined}
    />
  );

  const renderFoodPackage = (isBirthday = false) => (
    <InclusionItem
      title="Food & Beverage Package"
      displayTitle={isBirthday ? "Food Package" : "Food & Beverage Package"}
      iconSrc={isBirthday ? "/assets/food_package_transparent_v4.png" : "/assets/fb.png"}
      alt="Food Package"
      isExcluded={isExcluded("Food & Beverage Package") || isExcluded("Food Package")}
      onToggle={onToggleInclusion ? () => onToggleInclusion(isBirthday ? "Food Package" : "Food & Beverage Package") : undefined}
    />
  );

  const renderCorporateRoom = (isBirthday = false) => (
    <InclusionItem
      title="Corporate Room"
      displayTitle={isBirthday ? "Private Room (40 minutes)" : "Corporate Room"}
      iconSrc={isBirthday ? "/assets/private_room_transparent.png" : "/assets/cr.png"}
      alt="Private Room"
      isExcluded={isExcluded("Corporate Room") || isExcluded("Private Room (40 minutes)")}
      onToggle={onToggleInclusion ? () => onToggleInclusion(isBirthday ? "Private Room (40 minutes)" : "Corporate Room") : undefined}
    />
  );

  const isCorporateOrSchool = ['Corporate', 'School'].includes(currentBooking.eventType);
  const isSchool = currentBooking.eventType === 'School';

  let content = null;

  if (isCorporateOrSchool && currentBooking.corporatePackage === "Full") {
    content = (
      <ul className="space-y-6">
        {['Chaos Karts', 'Both'].includes(currentBooking.experience) && renderKarting()}
        {['Pac-Man Live', 'Both'].includes(currentBooking.experience) && renderPacMan()}
        {renderHyperTag()}
        {renderFoodPackage(false)}
        {!isSchool && renderCorporateRoom(false)}
      </ul>
    );
  } else if (isCorporateOrSchool && currentBooking.corporatePackage === "Games Only") {
    content = (
      <ul className="space-y-6">
        {['Chaos Karts', 'Both'].includes(currentBooking.experience) && renderKarting()}
        {['Pac-Man Live', 'Both'].includes(currentBooking.experience) && renderPacMan()}
        {renderHyperTag()}
      </ul>
    );
  } else {
    // Default Inclusions (Birthday / Standard)
    const isPacMan = currentBooking.experience === "Pac-Man Live";
    const isHyperTagExp = currentBooking.experience === "Hyper Tag";
    const mainTitle = isPacMan
      ? "Pac-Man Live Experience"
      : getExperienceDescription(
          currentBooking.experience,
          currentBooking.groupSize,
        );

    content = (
      <ul className="space-y-6">
        {!isHyperTagExp && (
          <InclusionItem
            title={isPacMan ? "Pac-Man Live Experience" : "Karting Sessions"} // Using base names for logic, displayTitle for UI
            displayTitle={mainTitle as string}
            iconSrc={isPacMan ? "/assets/pacman_iso_glossy_transparent_nobase.png" : "/assets/icon_chaos_karts_v1.png"}
            alt={isPacMan ? "Pac-Man" : "Chaos Karts"}
            href={!isPacMan ? "https://www.instagram.com/chaoskartsuae" : undefined}
            groupClass={!isPacMan ? "group/link" : undefined}
            isExcluded={isExcluded(isPacMan ? "Pac-Man Live Experience" : "Karting Sessions")}
            onToggle={onToggleInclusion ? () => onToggleInclusion(isPacMan ? "Pac-Man Live Experience" : "Karting Sessions") : undefined}
          />
        )}
        {renderHyperTag()}
        {renderFoodPackage(currentBooking.eventType === "Birthday")}
        {renderCorporateRoom(currentBooking.eventType === "Birthday")}
      </ul>
    );
  }

  return (
    <div className="w-full">
      {content}
      {excludedItems.length > 0 && onToggleInclusion && (
        <div className="mt-6 border-t border-white/10 pt-4">
          <p className="text-gray-500 text-[10px] font-bold uppercase tracking-wider mb-3">Excluded Items</p>
          <div className="flex gap-2 flex-wrap">
            {excludedItems.map(item => (
              <button 
                key={item} 
                onClick={() => onToggleInclusion(item)}
                className="flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <Plus size={12} /> Restore {item}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
