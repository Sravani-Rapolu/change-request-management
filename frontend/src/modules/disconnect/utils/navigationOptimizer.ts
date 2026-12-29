/**
 * Navigation optimization utilities to improve perceived performance
 * and reduce blocking operations during route transitions.
 */
import { AppModuleId, getModuleNavigation } from "@shared/navigation/moduleNavigation";

export class NavigationOptimizer {
  private static prefetchedRoutes = new Set<string>();
  
  /**
   * Prefetch a route to improve navigation speed
   */
  static async prefetchRoute(href: string) {
    if (typeof window === 'undefined' || this.prefetchedRoutes.has(href)) return;
    
    try {
      // Create a prefetch link element
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = href;
      document.head.appendChild(link);
      
      this.prefetchedRoutes.add(href);
      
      // Clean up after 30 seconds
      setTimeout(() => {
        document.head.removeChild(link);
        this.prefetchedRoutes.delete(href);
      }, 30000);
    } catch (error) {
      console.warn('Failed to prefetch route:', href, error);
    }
  }

  /**
   * Preload critical routes for a given module
   */
  static preloadModuleRoutes(moduleId: AppModuleId, includeAdminRoutes = false) {
    const criticalRoutes = getModuleNavigation(moduleId)
      .filter((item) => includeAdminRoutes || !item.adminOnly)
      .map((item) => item.route);
    
    criticalRoutes.forEach((route) => this.prefetchRoute(route));
  }

  /**
   * Backward-compatible helper for disconnect module preloading
   */
  static preloadDashboardRoutes() {
    this.preloadModuleRoutes("disconnect");
  }

  /**
   * Optimize storage operations by batching them
   */
  static async batchStorageOperations(operations: Array<() => void>) {
    return new Promise<void>(resolve => {
      requestAnimationFrame(() => {
        operations.forEach(op => op());
        resolve();
      });
    });
  }

  /**
   * Smooth navigation with loading state
   */
  static async smoothNavigate(router: any, path: string, options = {}) {
    try {
      // Start loading state
      document.body.style.cursor = 'wait';
      
      // Use router.push with replace to avoid history stack issues
      await router.push(path, options);
      
    } catch (error) {
      console.error('Navigation failed:', error);
    } finally {
      // Reset cursor
      setTimeout(() => {
        document.body.style.cursor = 'default';
      }, 100);
    }
  }

  /**
   * Debounced navigation to prevent rapid clicks
   */
  static createDebouncedNavigator(router: any, delay = 300) {
    let timeoutId: NodeJS.Timeout;
    
    return (path: string) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        this.smoothNavigate(router, path);
      }, delay);
    };
  }
}

// Export utility for measuring navigation performance
export const navigationMetrics = {
  measureNavigationTime: (routeName: string) => {
    const startTime = performance.now();
    
    return {
      end: () => {
        const endTime = performance.now();
        const duration = endTime - startTime;
        console.log(`Navigation to ${routeName}: ${duration.toFixed(2)}ms`);
        return duration;
      }
    };
  }
};