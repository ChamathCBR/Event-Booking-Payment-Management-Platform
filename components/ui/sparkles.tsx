import React, { useEffect, useRef } from 'react';

interface SparklesCoreProps {
  id?: string;
  className?: string;
  background?: string;
  minSize?: number;
  maxSize?: number;
  particleDensity?: number;
  particleColor?: string;
  speed?: number;
}

export const SparklesCore: React.FC<SparklesCoreProps> = (props) => {
  const {
    id,
    className,
    background,
    minSize,
    maxSize,
    speed,
    particleColor,
    particleDensity,
  } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let particles: any[] = [];
    
    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
      }
      initParticles();
    };

    const initParticles = () => {
        particles = [];
        // Safe density calculation: roughly density per 10k pixels squared, capped at 150 particles
        const area = canvas.width * canvas.height;
        const count = Math.min(Math.floor((area / 10000) * ((particleDensity || 50) / 10)), 150); 
        
        for (let i = 0; i < count; i++) {
            particles.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                size: Math.random() * ((maxSize || 1) - (minSize || 0.5)) + (minSize || 0.5),
                speedX: (Math.random() - 0.5) * (speed || 1),
                speedY: (Math.random() - 0.5) * (speed || 1),
                opacity: Math.random(),
            });
        }
    };

    const draw = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        if (background && background !== 'transparent') {
            ctx.fillStyle = background;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        particles.forEach(p => {
            p.y += p.speedY;
            p.x += p.speedX;

            // Wrap around
            if (p.x < 0) p.x = canvas.width;
            if (p.x > canvas.width) p.x = 0;
            if (p.y < 0) p.y = canvas.height;
            if (p.y > canvas.height) p.y = 0;

            // Twinkle
            p.opacity += (Math.random() - 0.5) * 0.05;
            if (p.opacity < 0) p.opacity = 0;
            if (p.opacity > 1) p.opacity = 1;

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fillStyle = particleColor || '#ffffff';
            ctx.globalAlpha = p.opacity;
            ctx.fill();
        });

        animationFrameId = requestAnimationFrame(draw);
    };

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    draw();

    return () => {
        window.removeEventListener('resize', resizeCanvas);
        cancelAnimationFrame(animationFrameId);
    };
  }, [maxSize, minSize, particleColor, particleDensity, speed, background]);

  return (
    <canvas
      ref={canvasRef}
      id={id}
      className={className}
    />
  );
};