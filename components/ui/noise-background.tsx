import React from "react";
import { cn } from "../../lib/utils";

interface NoiseBackgroundProps {
  children: React.ReactNode;
  className?: string;
  containerClassName?: string;
  gradientColors?: string[];
}

export const NoiseBackground: React.FC<NoiseBackgroundProps> = ({
  children,
  className,
  containerClassName,
  gradientColors = ["#00f3ff", "#ff00ff", "#bc13fe"],
}) => {
  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden isolation-auto",
        containerClassName
      )}
    >
      {/* Moving Gradient Background */}
      <div
        className="absolute inset-[-50%] opacity-80 will-change-transform"
        style={{
          background: `conic-gradient(from 0deg at 50% 50%, ${gradientColors.join(
            ", "
          )}, ${gradientColors[0]})`,
          animation: "spin 5s linear infinite",
        }}
      />
      
      {/* Noise Texture */}
      <div 
        className="absolute inset-0 opacity-40 mix-blend-overlay pointer-events-none"
        style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
        }}
      />
      
      <div className={cn("relative z-10 w-full h-full", className)}>{children}</div>
      
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};