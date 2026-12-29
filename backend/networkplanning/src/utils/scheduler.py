"""
Alert Scheduler - Triggers daily alerts at specified time
Uses APScheduler to run alerts at ALERT_TIME defined in .env
"""

import os
import logging
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from pytz import timezone as pytz_timezone
from .notification_service import NotificationService

logger = logging.getLogger(__name__)

scheduler = None


def start_alert_scheduler():
    """Start the background scheduler for daily alerts"""
    global scheduler
    
    try:
        if scheduler and scheduler.running:
            logger.info("Scheduler already running")
            return scheduler
        
        scheduler = BackgroundScheduler()
        
        # Get alert time from .env
        alert_time = os.getenv("ALERT_TIME", "17:00")
        alert_tz = os.getenv("ALERT_TIMEZONE", "Asia/Kolkata")
        
        # Parse time (HH:MM format)
        hour, minute = map(int, alert_time.split(":"))
        
        # Create trigger for daily alert
        trigger = CronTrigger(
            hour=hour,
            minute=minute,
            timezone=alert_tz
        )
        
        # Add job
        scheduler.add_job(
            func=_send_daily_alerts,
            trigger=trigger,
            id="daily_alerts",
            name="Daily Alert Sender",
            replace_existing=True,
            misfire_grace_time=60
        )
        
        # Start scheduler
        scheduler.start()
        
        logger.info(f"✅ Alert scheduler started - Daily alerts at {alert_time} {alert_tz}")
        return scheduler
    
    except Exception as e:
        logger.error(f"Failed to start scheduler: {e}", exc_info=True)
        raise


def stop_alert_scheduler():
    """Stop the alert scheduler"""
    global scheduler
    try:
        if scheduler and scheduler.running:
            scheduler.shutdown()
            logger.info("Alert scheduler stopped")
    except Exception as e:
        logger.error(f"Error stopping scheduler: {e}")


def _send_daily_alerts():
    """Job function - sends daily alerts"""
    try:
        logger.info("🔔 Daily alert job triggered")
        service = NotificationService()
        result = service.send_daily_alerts()
        logger.info(f"Daily alerts completed: {result}")
    except Exception as e:
        logger.error(f"Error in daily alerts job: {e}", exc_info=True)


def get_scheduler_status():
    """Get current scheduler status"""
    global scheduler
    try:
        if scheduler is None:
            return {"status": "not_started", "running": False}
        
        return {
            "status": "running" if scheduler.running else "stopped",
            "running": scheduler.running,
            "jobs": [
                {
                    "id": job.id,
                    "name": job.name,
                    "next_run_time": str(job.next_run_time) if job.next_run_time else None
                }
                for job in scheduler.get_jobs()
            ]
        }
    except Exception as e:
        logger.error(f"Error getting scheduler status: {e}")
        return {"status": "error", "error": str(e)}
