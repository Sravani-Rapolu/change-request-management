"use client";

import { useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

export default function NavigationLoader() {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const pathname = usePathname();
  const progressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const handleStart = () => {
      // Use setTimeout to avoid React scheduling issues
      setTimeout(() => {
        setLoading(true);
        setProgress(0);
        
        // Simulate loading progress
        progressTimerRef.current = setInterval(() => {
          setProgress(prev => {
            if (prev >= 90) return prev;
            return prev + Math.random() * 30;
          });
        }, 100);
      }, 0);
    };

    const handleComplete = () => {
      setTimeout(() => {
        setProgress(100);
        if (progressTimerRef.current) {
          clearInterval(progressTimerRef.current);
          progressTimerRef.current = null;
        }
        
        // Hide loader after animation completes
        hideTimerRef.current = setTimeout(() => {
          setLoading(false);
          setProgress(0);
        }, 300);
      }, 0);
    };

    // Patch router push to show loading
    if (typeof window !== 'undefined') {
      const originalPush = window.history.pushState;
      const originalReplace = window.history.replaceState;
      
      window.history.pushState = function(...args) {
        handleStart();
        const result = originalPush.apply(this, args);
        setTimeout(handleComplete, 150);
        return result;
      };
      
      window.history.replaceState = function(...args) {
        handleStart();
        const result = originalReplace.apply(this, args);
        setTimeout(handleComplete, 150);
        return result;
      };

      return () => {
        window.history.pushState = originalPush;
        window.history.replaceState = originalReplace;
        if (progressTimerRef.current) {
          clearInterval(progressTimerRef.current);
        }
        if (hideTimerRef.current) {
          clearTimeout(hideTimerRef.current);
        }
      };
    }
  }, []);

  useEffect(() => {
    setLoading(false);
    setProgress(0);
  }, [pathname]);

  if (!loading) return null;

  return (
    <>
      {/* Progress bar */}
      <div className="fixed top-0 left-0 right-0 z-50 h-1 bg-blue-100">
        <div 
          className="h-full bg-blue-600 transition-all duration-300 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>
      
      {/* Loading overlay */}
      <div className="fixed inset-0 bg-white/60 backdrop-blur-sm z-40 flex items-center justify-center transition-all duration-200">
        <div className="flex flex-col items-center gap-4 p-8 bg-white/90 rounded-2xl shadow-lg border border-sky-200">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-slate-600">Loading...</p>
        </div>
      </div>
    </>
  );
}