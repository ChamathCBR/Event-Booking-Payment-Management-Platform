"use client";
import { cn } from "@/lib/utils";
import React from "react";
import { motion } from "framer-motion";

export const BackgroundGradient = ({
    children,
    className,
    containerClassName,
    animate = true,
}: {
    children?: React.ReactNode;
    className?: string;
    containerClassName?: string;
    animate?: boolean;
}) => {
    const variants = {
        initial: {
            backgroundPosition: "0 50%",
        },
        animate: {
            backgroundPosition: ["0, 50%", "100% 50%", "0 50%"],
        },
    };
    return (
        <div className={cn("relative p-[4px] group w-full", containerClassName)}>
            <motion.div
                variants={animate ? variants : undefined}
                initial={animate ? "initial" : undefined}
                animate={animate ? "animate" : undefined}
                transition={
                    animate
                        ? {
                            duration: 5,
                            repeat: Infinity,
                            repeatType: "reverse",
                        }
                        : undefined
                }
                style={{
                    backgroundSize: animate ? "400% 400%" : undefined,
                    backgroundImage: "radial-gradient(circle farthest-side at 0 100%, #00f3ff, transparent), radial-gradient(circle farthest-side at 100% 0, #3b82f6, transparent), radial-gradient(circle farthest-side at 100% 100%, #8b5cf6, transparent), radial-gradient(circle farthest-side at 0 0, #00f3ff, #141316)"
                }}
                className={cn(
                    "absolute inset-0 rounded-[22px] z-[1] opacity-60 group-hover:opacity-100 blur-xl transition duration-500 will-change-transform"
                )}
            />
            <motion.div
                variants={animate ? variants : undefined}
                initial={animate ? "initial" : undefined}
                animate={animate ? "animate" : undefined}
                transition={
                    animate
                        ? {
                            duration: 5,
                            repeat: Infinity,
                            repeatType: "reverse",
                        }
                        : undefined
                }
                style={{
                    backgroundSize: animate ? "400% 400%" : undefined,
                    backgroundImage: "radial-gradient(circle farthest-side at 0 100%, #00f3ff, transparent), radial-gradient(circle farthest-side at 100% 0, #3b82f6, transparent), radial-gradient(circle farthest-side at 100% 100%, #8b5cf6, transparent), radial-gradient(circle farthest-side at 0 0, #00f3ff, #141316)"
                }}
                className={cn(
                    "absolute inset-0 rounded-[22px] z-[1] will-change-transform"
                )}
            />

            <div className={cn("relative z-10 w-full", className)}>{children}</div>
        </div>
    );
};
