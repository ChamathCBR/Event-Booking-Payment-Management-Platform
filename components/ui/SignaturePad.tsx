import React, { useRef, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';
import SignaturePadLib from 'signature_pad';

export interface SignaturePadHandle {
  clear: () => void;
  isEmpty: () => boolean;
  toDataURL: (type?: string) => string;
  getTrimmedCanvas: () => HTMLCanvasElement;
  getCanvas: () => HTMLCanvasElement;
}

interface SignaturePadProps {
  penColor?: string;
  canvasProps?: React.CanvasHTMLAttributes<HTMLCanvasElement> & {
    width?: number;
    height?: number;
  };
  clearOnResize?: boolean;
}

export const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(
  ({ penColor = 'black', canvasProps = {}, clearOnResize = false }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const sigPadRef = useRef<SignaturePadLib | null>(null);

    // Resize the canvas internal resolution to match its CSS display size.
    // This fixes both the cursor-offset and the blurry/thick stroke issues.
    const resizeCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      const rect = canvas.getBoundingClientRect();

      // Set internal resolution to match CSS size × devicePixelRatio
      canvas.width = rect.width * ratio;
      canvas.height = rect.height * ratio;

      // Scale the drawing context so signature_pad draws at CSS-pixel coords
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.scale(ratio, ratio);

      // After resizing, signature_pad needs to be told to clear its state
      // (the old drawn content is lost when canvas dimensions change)
      if (sigPadRef.current) {
        sigPadRef.current.clear();
      }
    }, []);

    useEffect(() => {
      if (!canvasRef.current) return;

      // Resize BEFORE initializing signature_pad so it gets correct dimensions
      resizeCanvas();

      const pad = new SignaturePadLib(canvasRef.current, {
        penColor,
        minWidth: 0.5,
        maxWidth: 2.5,
      });

      sigPadRef.current = pad;

      // Listen for resize to keep canvas in sync
      const handleResize = () => {
        resizeCanvas();
      };
      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
        pad.off();
        sigPadRef.current = null;
      };
    }, []); // Only initialize once

    // Update pen color if it changes
    useEffect(() => {
      if (sigPadRef.current) {
        sigPadRef.current.penColor = penColor;
      }
    }, [penColor]);

    const trimCanvas = useCallback((canvas: HTMLCanvasElement): HTMLCanvasElement => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return canvas;

      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { data, width, height } = pixels;
      let top = height, bottom = 0, left = width, right = 0;

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const alpha = data[(y * width + x) * 4 + 3];
          if (alpha > 0) {
            if (y < top) top = y;
            if (y > bottom) bottom = y;
            if (x < left) left = x;
            if (x > right) right = x;
          }
        }
      }

      if (top > bottom || left > right) return canvas; // empty

      const trimmedWidth = right - left + 1;
      const trimmedHeight = bottom - top + 1;
      const trimmed = ctx.getImageData(left, top, trimmedWidth, trimmedHeight);

      const copy = document.createElement('canvas');
      copy.width = trimmedWidth;
      copy.height = trimmedHeight;
      copy.getContext('2d')!.putImageData(trimmed, 0, 0);

      return copy;
    }, []);

    useImperativeHandle(ref, () => ({
      clear: () => {
        sigPadRef.current?.clear();
      },
      isEmpty: () => {
        return sigPadRef.current?.isEmpty() ?? true;
      },
      toDataURL: (type?: string) => {
        return sigPadRef.current?.toDataURL(type) ?? '';
      },
      getTrimmedCanvas: () => {
        const canvas = canvasRef.current!;
        const copy = document.createElement('canvas');
        copy.width = canvas.width;
        copy.height = canvas.height;
        copy.getContext('2d')!.drawImage(canvas, 0, 0);
        return trimCanvas(copy);
      },
      getCanvas: () => {
        return canvasRef.current!;
      },
    }), [trimCanvas]);

    // Spread canvasProps but remove width/height since we manage those internally
    const { width: _w, height: _h, style, ...restCanvasProps } = canvasProps;

    return (
      <canvas
        ref={canvasRef}
        {...restCanvasProps}
        style={{
          ...style,
          // Ensure the canvas fills its container via CSS only —
          // the internal pixel resolution is managed by resizeCanvas()
          width: '100%',
          height: '100%',
        }}
      />
    );
  }
);

SignaturePad.displayName = 'SignaturePad';
