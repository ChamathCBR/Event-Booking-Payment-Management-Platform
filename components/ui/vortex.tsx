import React, { useEffect, useRef, useCallback } from "react";
import { motion } from "framer-motion";

// Adapted from https://github.com/crnacura/AmbientCanvasBackgrounds
// Aceternity UI Vortex Component

const TAU = 2 * Math.PI;

const rand = (n: number) => n * Math.random();
const randRange = (n: number) => n - rand(2 * n);
const fadeInOut = (t: number, m: number) => {
  const hm = 0.5 * m;
  return Math.abs(((t + hm) % m) - hm) / hm;
};
const lerp = (n1: number, n2: number, speed: number) =>
  (1 - speed) * n1 + speed * n2;

interface ParticleProps {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  ttl: number;
  speed: number;
  radius: number;
  hue: number;
}

interface VortexProps {
  children?: React.ReactNode;
  className?: string;
  containerClassName?: string;
  particleCount?: number;
  rangeY?: number;
  baseHue?: number;
  baseSpeed?: number;
  rangeSpeed?: number;
  baseRadius?: number;
  rangeRadius?: number;
  backgroundColor?: string;
}

export const Vortex: React.FC<VortexProps> = ({
  children,
  className,
  containerClassName,
  particleCount = 700,
  rangeY = 100,
  baseHue = 220,
  baseSpeed = 0.0,
  rangeSpeed = 1.5,
  baseRadius = 1,
  rangeRadius = 2,
  backgroundColor = "#000000",
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const particlesRef = useRef<ParticleProps[]>([]);
  const centerRef = useRef<[number, number]>([0, 0]);
  const tickRef = useRef(0);
  const animationFrameRef = useRef<number>(0);

  const createParticle = useCallback(
    (canvasWidth: number, canvasHeight: number): ParticleProps => {
      const x = rand(canvasWidth);
      const y = centerRef.current[1] + randRange(rangeY);
      const vx = 0;
      const vy = 0;
      const life = 0;
      const ttl = 150 + rand(200);
      const speed = baseSpeed + rand(rangeSpeed);
      const radius = baseRadius + rand(rangeRadius);
      const hue = baseHue + rand(100);
      return { x, y, vx, vy, life, ttl, speed, radius, hue };
    },
    [rangeY, baseSpeed, rangeSpeed, baseRadius, rangeRadius, baseHue]
  );

  const checkBounds = useCallback(
    (x: number, y: number, canvasWidth: number, canvasHeight: number) => {
      return x > canvasWidth || x < 0 || y > canvasHeight || y < 0;
    },
    []
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const { width, height } = container.getBoundingClientRect();
      canvas.width = width;
      canvas.height = height;
      centerRef.current = [0.5 * width, 0.5 * height];
    };

    const initParticles = () => {
      tickRef.current = 0;
      particlesRef.current = [];
      for (let i = 0; i < particleCount; i++) {
        particlesRef.current.push(
          createParticle(canvas.width, canvas.height)
        );
      }
    };

    const drawParticle = (
      p: ParticleProps,
      ctx: CanvasRenderingContext2D
    ) => {
      const fade = fadeInOut(p.life, p.ttl);
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineWidth = p.radius * fade;
      ctx.strokeStyle = `hsla(${p.hue},100%,60%,${fade})`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.vx, p.y + p.vy);
      ctx.stroke();
      ctx.closePath();
      ctx.restore();
    };

    const updateParticle = (i: number) => {
      const p = particlesRef.current[i];
      const n =
        Math.cos(p.x * 0.00125 + tickRef.current * 0.005) *
          Math.sin(p.y * 0.005 + tickRef.current * 0.005) *
          0.5 +
        0.5;

      p.vx = lerp(p.vx, Math.cos(n * TAU) * p.speed, 0.05);
      p.vy = lerp(p.vy, Math.sin(n * TAU) * p.speed, 0.05);
      p.x += p.vx;
      p.y += p.vy;
      p.life++;

      drawParticle(p, ctx);

      if (checkBounds(p.x, p.y, canvas.width, canvas.height) || p.life > p.ttl) {
        particlesRef.current[i] = createParticle(
          canvas.width,
          canvas.height
        );
      }
    };

    const draw = () => {
      tickRef.current++;

      if (backgroundColor === "transparent") {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      for (let i = 0; i < particlesRef.current.length; i++) {
        updateParticle(i);
      }

      animationFrameRef.current = window.requestAnimationFrame(draw);
    };

    resize();
    initParticles();
    draw();

    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("resize", resize);
      if (animationFrameRef.current) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [
    particleCount,
    backgroundColor,
    createParticle,
    checkBounds,
  ]);

  return (
    <div className={containerClassName} ref={containerRef}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="relative h-full w-full"
      >
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
        <div className={className} style={{ position: "relative", zIndex: 1 }}>
          {children}
        </div>
      </motion.div>
    </div>
  );
};
