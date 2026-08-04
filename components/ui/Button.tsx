import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  fullWidth = false, 
  className = '', 
  ...props 
}) => {
  const baseStyles = "px-6 py-3 rounded-lg font-bold transition-all duration-200 flex items-center justify-center gap-2 font-display tracking-wide";
  
  const variants = {
    primary: "bg-neon-blue text-black hover:bg-white hover:shadow-[0_0_20px_rgba(0,243,255,0.6)]",
    secondary: "bg-neon-pink text-white hover:bg-pink-600 hover:shadow-[0_0_20px_rgba(255,0,255,0.6)]",
    outline: "border-2 border-neon-blue text-neon-blue hover:bg-neon-blue/10",
    ghost: "text-gray-400 hover:text-white"
  };

  const widthStyle = fullWidth ? "w-full" : "";

  return (
    <button 
      className={`${baseStyles} ${variants[variant]} ${widthStyle} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};