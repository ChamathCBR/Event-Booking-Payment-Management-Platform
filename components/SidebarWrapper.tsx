import React, { useState } from 'react';
import { Sidebar, SidebarBody, SidebarLink } from './ui/sidebar';
import { BackgroundBeamsWithCollision } from './ui/background-beams-with-collision';
import { motion } from "framer-motion";
import { useStore } from '../store';
import {
  IconArrowLeft,
  IconBrandTabler,
  IconUserBolt,
  IconUsers,
  IconCalendarPlus,
} from "@tabler/icons-react";
import { Activity } from "lucide-react";


export const SidebarWrapper = ({ children }: { children: React.ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { setView, setModalOpen } = useStore();

  const sidebarLinks = [
    {
      label: "Home",
      href: "#",
      icon: <IconBrandTabler className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      action: () => { setView('dashboard'); }
    },
    {
      label: "Edit Booking",
      href: "#",
      icon: <IconUserBolt className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      action: () => { setModalOpen(true); }
    },
    {
      label: "Waivers",
      href: "#",
      icon: <IconUserBolt className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      action: () => { setView('waivers'); }
    },
    {
      label: "Billing",
      href: "#",
      icon: <IconBrandTabler className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      action: () => { setView('billing'); }
    },
    {
      label: "Activity Log",
      href: "#",
      icon: <Activity className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />,
      action: () => { setView('activity-log'); }
    }
  ];

  const renderLogo = () => (
    <div
      className="relative z-20 flex items-center justify-start gap-3 py-2.5 px-2 text-sm font-normal text-black cursor-default w-full"
    >
      <div className="flex items-center justify-center w-[30px] h-[30px] shrink-0">
        <img src="/assets/isometric_logo_no_bg.png" alt="Logo" className="h-[30px] w-auto shrink-0 object-contain scale-[1.15]" />
      </div>
    </div>
  );

  const renderLogoIcon = () => (
    <div
      className="relative z-20 flex items-center justify-start py-2.5 px-2 text-sm font-normal text-black cursor-default w-full"
    >
      <div className="flex items-center justify-center w-[30px] h-[30px] shrink-0">
        <img src="/assets/isometric_logo_no_bg.png" alt="Logo" className="h-[30px] w-auto shrink-0 object-contain scale-[1.15]" />
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex w-full flex-1 flex-col overflow-hidden bg-white md:flex-row dark:bg-[#0B0C10] h-screen">
      <Sidebar open={sidebarOpen} setOpen={setSidebarOpen}>
        <SidebarBody className="p-0 bg-transparent dark:bg-transparent border-r-0">
          <BackgroundBeamsWithCollision className="h-full w-full flex-col items-start justify-start p-4 bg-gray-900 dark:bg-gray-900 border-r border-gray-800">
            <div className="flex flex-1 flex-col overflow-x-hidden overflow-y-auto w-full z-20 relative">
              {sidebarOpen ? renderLogo() : renderLogoIcon()}
              <div className="mt-8 flex flex-col gap-2 relative z-30">
                {sidebarLinks.map((link, idx) => (
                  <SidebarLink key={idx} link={{
                    ...link,
                    onClick: (e: any) => {
                      e.preventDefault();
                      if (link.action) link.action();
                    }
                  } as any} />
                ))}
              </div>
            </div>
          </BackgroundBeamsWithCollision>
        </SidebarBody>
      </Sidebar>
      <div className="flex flex-col flex-1 overflow-y-auto overflow-x-hidden h-full w-full bg-[#0B0C10]">
        {children}
      </div>
    </div>
  );
};
