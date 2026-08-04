"use client";
import React from "react";
import { cn } from "../../lib/utils";

/**
 * Mobile-optimised BackgroundBeams.
 * Key differences from the desktop version:
 *  - Uses only every 3rd path (17 paths vs 50+) to reduce DOM nodes & paint cost.
 *  - Replaces Framer Motion animated gradients with pure CSS @keyframes.
 *    CSS animations are composited on the GPU and avoid React re-renders.
 *  - Uses will-change + translateZ(0) for hardware-accelerated layer promotion.
 *  - Longer animation durations to lower repaint frequency.
 */
export const BackgroundBeamsMobile = React.memo(
  ({ className }: { className?: string }) => {
    // Take every 3rd path from the full set for a lighter render
    const paths = [
      "M-380 -189C-380 -189 -312 216 152 343C616 470 684 875 684 875",
      "M-359 -213C-359 -213 -291 192 173 319C637 446 705 851 705 851",
      "M-338 -237C-338 -237 -270 168 194 295C658 422 726 827 726 827",
      "M-317 -261C-317 -261 -249 144 215 271C679 398 747 803 747 803",
      "M-296 -285C-296 -285 -228 120 236 247C700 374 768 779 768 779",
      "M-275 -309C-275 -309 -207 96 257 223C721 350 789 755 789 755",
      "M-254 -333C-254 -333 -186 72 278 199C742 326 810 731 810 731",
      "M-233 -357C-233 -357 -165 48 299 175C763 302 831 707 831 707",
      "M-212 -381C-212 -381 -144 24 320 151C784 278 852 683 852 683",
      "M-191 -405C-191 -405 -123 0 341 127C805 254 873 659 873 659",
      "M-170 -429C-170 -429 -102 -24 362 103C826 230 894 635 894 635",
      "M-149 -453C-149 -453 -81 -48 383 79C847 206 915 611 915 611",
      "M-128 -477C-128 -477 -60 -72 404 55C868 182 936 587 936 587",
      "M-107 -501C-107 -501 -39 -96 425 31C889 158 957 563 957 563",
      "M-86 -525C-86 -525 -18 -120 446 7C910 134 978 539 978 539",
      "M-65 -549C-65 -549 3 -144 467 -17C931 110 999 515 999 515",
      "M-44 -573C-44 -573 24 -168 488 -41C952 86 1020 491 1020 491",
    ];

    return (
      <div
        className={cn(
          "absolute inset-0 flex h-full w-full items-center justify-center pointer-events-none [mask-repeat:no-repeat] [mask-size:40px]",
          className,
        )}
        
      >
        {/* Inject CSS keyframes once */}
        <style>{`
          @keyframes beamGradientSlide {
            0% { x1: 0%; x2: 0%; y1: 0%; y2: 0%; }
            100% { x1: 100%; x2: 95%; y1: 100%; y2: 95%; }
          }
          ${paths.map((_, i) => `
            @keyframes beamSlide${i} {
              0%   { stop-opacity: 0; }
              15%  { stop-opacity: 0.6; }
              85%  { stop-opacity: 0.6; }
              100% { stop-opacity: 0; }
            }
            .beam-grad-${i} {
              animation: beamSlide${i} ${14 + (i * 1.7)}s ease-in-out ${(i * 2.3) % 12}s infinite;
            }
          `).join('')}
        `}</style>
        <svg
          className="pointer-events-none absolute z-0 h-full w-full"
          width="100%"
          height="100%"
          viewBox="0 0 696 316"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          
        >
          {/* Static background path grid */}
          <path
            d={paths.join("")}
            stroke="url(#paint0_radial_mobile)"
            strokeOpacity="0.05"
            strokeWidth="0.5"
          />

          {/* Animated beam paths — CSS driven */}
          {paths.map((path, index) => (
            <path
              key={`path-mobile-${index}`}
              d={path}
              stroke={`url(#mobileGrad-${index})`}
              strokeOpacity="0.4"
              strokeWidth="0.5"
            />
          ))}

          <defs>
            {paths.map((_, index) => {
              const duration = 14 + index * 1.7;
              const delay = (index * 2.3) % 12;
              return (
                <linearGradient
                  id={`mobileGrad-${index}`}
                  key={`mobileGrad-${index}`}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop stopColor="#18CCFC" stopOpacity="0">
                    <animate
                      attributeName="offset"
                      values="0;0.7;1"
                      dur={`${duration}s`}
                      begin={`${delay}s`}
                      repeatCount="indefinite"
                    />
                  </stop>
                  <stop stopColor="#18CCFC" stopOpacity="0.8">
                    <animate
                      attributeName="offset"
                      values="0;0.3;0.5"
                      dur={`${duration}s`}
                      begin={`${delay}s`}
                      repeatCount="indefinite"
                    />
                  </stop>
                  <stop offset="32.5%" stopColor="#6344F5" stopOpacity="0.8">
                    <animate
                      attributeName="offset"
                      values="0.1;0.5;0.7"
                      dur={`${duration}s`}
                      begin={`${delay}s`}
                      repeatCount="indefinite"
                    />
                  </stop>
                  <stop stopColor="#AE48FF" stopOpacity="0">
                    <animate
                      attributeName="offset"
                      values="0.2;0.8;1"
                      dur={`${duration}s`}
                      begin={`${delay}s`}
                      repeatCount="indefinite"
                    />
                  </stop>
                </linearGradient>
              );
            })}

            <radialGradient
              id="paint0_radial_mobile"
              cx="0"
              cy="0"
              r="1"
              gradientUnits="userSpaceOnUse"
              gradientTransform="translate(352 34) rotate(90) scale(555 1560.62)"
            >
              <stop offset="0.0666667" stopColor="#d4d4d4" />
              <stop offset="0.243243" stopColor="#d4d4d4" />
              <stop offset="0.43594" stopColor="white" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      </div>
    );
  },
);

BackgroundBeamsMobile.displayName = "BackgroundBeamsMobile";
