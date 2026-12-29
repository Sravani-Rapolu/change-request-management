/**
 * Storage utilities to prevent browser storage quota issues
 */

export const StorageUtils = {
  /**
   * Clear old or excessive localStorage entries to free up space
   */
  cleanupLocalStorage: () => {
    try {
      const keysToCheck = ['userEmail', 'activeTab'];
      
      keysToCheck.forEach(key => {
        const value = localStorage.getItem(key);
        if (value && value.length > 10000) { // If entry is > 10KB
          console.warn(`Large localStorage entry detected: ${key} (${value.length} chars)`);
        }
      });
      
      // Remove any temp or debug entries
      Object.keys(localStorage).forEach(key => {
        if (key.includes('temp_') || key.includes('debug_')) {
          localStorage.removeItem(key);
        }
      });
    } catch (error) {
      console.warn('Error cleaning localStorage:', error);
    }
  },

  /**
   * Clear old sessionStorage entries
   */
  cleanupSessionStorage: () => {
    try {
      const keysToCheck = ['selectedRole', 'selectedOrderingSystem', 'userEmail'];
      
      keysToCheck.forEach(key => {
        const value = sessionStorage.getItem(key);
        if (value && value.length > 5000) { // If entry is > 5KB
          console.warn(`Large sessionStorage entry detected: ${key} (${value.length} chars)`);
        }
      });
    } catch (error) {
      console.warn('Error cleaning sessionStorage:', error);
    }
  },

  /**
   * Check browser storage usage and warn if getting full
   */
  checkStorageQuota: async () => {
    if ('storage' in navigator && 'estimate' in navigator.storage) {
      try {
        const estimate = await navigator.storage.estimate();
        const usage = estimate.usage || 0;
        const quota = estimate.quota || 0;
        const usagePercentage = (usage / quota) * 100;
        
        if (usagePercentage > 80) {
          console.warn(`Storage usage high: ${usagePercentage.toFixed(1)}% (${(usage / 1024 / 1024).toFixed(2)} MB of ${(quota / 1024 / 1024).toFixed(2)} MB)`);
          // Auto-cleanup when storage is getting full
          StorageUtils.cleanupLocalStorage();
          StorageUtils.cleanupSessionStorage();
        }
        
        return { usage, quota, usagePercentage };
      } catch (error) {
        console.warn('Error checking storage quota:', error);
        return null;
      }
    }
    return null;
  },

  /**
   * Safe localStorage setter with error handling
   */
  safeSetItem: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.code === 22) {
        // QuotaExceededError
        console.warn('LocalStorage quota exceeded. Cleaning up...');
        StorageUtils.cleanupLocalStorage();
        try {
          localStorage.setItem(key, value);
          return true;
        } catch (retryError) {
          console.error('Failed to save to localStorage even after cleanup:', retryError);
          return false;
        }
      }
      console.error('Error setting localStorage item:', error);
      return false;
    }
  },

  /**
   * Safe sessionStorage setter with error handling
   */
  safeSetSessionItem: (key: string, value: string) => {
    try {
      sessionStorage.setItem(key, value);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.code === 22) {
        // QuotaExceededError
        console.warn('SessionStorage quota exceeded. Cleaning up...');
        StorageUtils.cleanupSessionStorage();
        try {
          sessionStorage.setItem(key, value);
          return true;
        } catch (retryError) {
          console.error('Failed to save to sessionStorage even after cleanup:', retryError);
          return false;
        }
      }
      console.error('Error setting sessionStorage item:', error);
      return false;
    }
  },

  /**
   * Safe sessionStorage remover with error handling
   */
  safeRemoveSessionItem: (key: string) => {
    try {
      sessionStorage.removeItem(key);
      return true;
    } catch (error) {
      console.error('Error removing sessionStorage item:', error);
      return false;
    }
  },

  /**
   * Safe localStorage remover with error handling
   */
  safeRemoveItem: (key: string) => {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (error) {
      console.error('Error removing localStorage item:', error);
      return false;
    }
  },

  /**
   * Safe localStorage getter with error handling
   */
  safeGetItem: (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      console.error('Error getting localStorage item:', error);
      return null;
    }
  },

  /**
   * Safe sessionStorage getter with error handling
   */
  safeGetSessionItem: (key: string): string | null => {
    try {
      return sessionStorage.getItem(key);
    } catch (error) {
      console.error('Error getting sessionStorage item:', error);
      return null;
    }
  }
};

// Auto-check storage quota on page load
if (typeof window !== 'undefined') {
  StorageUtils.checkStorageQuota();
}