import { useState, useEffect } from 'react';

interface DeviceInfo {
  isMobile: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isTouchDevice: boolean;
  isWindows: boolean;
  isMac: boolean;
  isDesktop: boolean;
}

export const useDevice = (): DeviceInfo => {
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo>({
    isMobile: false,
    isIOS: false,
    isAndroid: false,
    isTouchDevice: false,
    isWindows: false,
    isMac: false,
    isDesktop: false,
  });

  useEffect(() => {
    const handleResize = () => {
      const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
      const platform = navigator.platform || '';
      
      const isMobileWidth = window.innerWidth <= 1024;
      const isIOS = /iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream;
      const isAndroid = /android/i.test(userAgent);
      const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      
      const isWindows = /Win32|Windows/.test(platform) || /Windows/i.test(userAgent);
      const isMac = /MacIntel|Macintosh|Mac/.test(platform) || /Mac OS X/i.test(userAgent);
      const isDesktop = !isMobileWidth && !isIOS && !isAndroid;

      setDeviceInfo({
        isMobile: isMobileWidth,
        isIOS,
        isAndroid,
        isTouchDevice,
        isWindows,
        isMac,
        isDesktop,
      });
    };

    // Initial check
    handleResize();

    // Re-check on resize for width changes
    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return deviceInfo;
};
