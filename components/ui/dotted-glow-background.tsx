import React, { useEffect, useRef } from "react";
import { cn } from "../../lib/utils";

interface DottedGlowBackgroundProps {
  className?: string;
  opacity?: number;
  gap?: number;
  radius?: number;
  glowColor?: string;
  speedScale?: number;
}

export const DottedGlowBackground: React.FC<DottedGlowBackgroundProps> = ({
  className,
  opacity = 1,
  gap = 20,
  radius = 1,
  glowColor = "#00f3ff",
  speedScale = 1,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = canvas.width = canvas.parentElement?.clientWidth || 300;
    let height = canvas.height = canvas.parentElement?.clientHeight || 300;
    
    let time = 0;
    let animationFrameId: number;

    const hexToRgb = (hex: string) => {
      // Basic hex to rgb string conversion
      let c = hex.substring(1);
      if (c.length === 3) c = c.split('').map(x => x + x).join('');
      const n = parseInt(c, 16);
      return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    };

    const glowColorRgb = hexToRgb(glowColor);
    const baseColorRgb = "80, 80, 80";

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      
      const cols = Math.ceil(width / gap);
      const rows = Math.ceil(height / gap);
      
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const x = i * gap + (gap / 2);
          const y = j * gap + (gap / 2);
          
          // Create a moving wave effect based on position and time
          const dist = Math.sqrt((x - width/2)**2 + (y - height/2)**2);
          const t = time * speedScale;
          const wave = Math.sin(dist * 0.015 - t) * 0.5 + 0.5; // Normalized 0 to 1
          
          // Determine if this dot is 'glowing'
          const isGlowing = wave > 0.8;
          
          const size = radius * (isGlowing ? 1.5 : 1);
          const dotOpacity = opacity * (isGlowing ? 0.8 : 0.2);
          
          ctx.beginPath();
          ctx.arc(x, y, size, 0, Math.PI * 2);
          
          if (isGlowing) {
             ctx.fillStyle = `rgba(${glowColorRgb}, ${dotOpacity})`;
             ctx.shadowBlur = 8;
             ctx.shadowColor = `rgba(${glowColorRgb}, 0.6)`;
          } else {
             ctx.fillStyle = `rgba(${baseColorRgb}, ${dotOpacity})`;
             ctx.shadowBlur = 0;
          }
          
          ctx.fill();
        }
      }
      
      time += 0.03;
      animationFrameId = requestAnimationFrame(draw);
    };

    const handleResize = () => {
      if (canvas.parentElement) {
        width = canvas.width = canvas.parentElement.clientWidth;
        height = canvas.height = canvas.parentElement.clientHeight;
      }
    };

    window.addEventListener('resize', handleResize);
    draw();

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, [gap, radius, opacity, speedScale, glowColor]);

  return <canvas ref={canvasRef} className={cn("absolute inset-0 z-0 pointer-events-none opacity-50", className)} />;
};