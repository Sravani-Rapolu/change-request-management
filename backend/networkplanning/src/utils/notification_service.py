"""
Alert Notification Service
Sends daily alerts to planners via email (SMTP) or Teams webhook.
Fetches live trunk group data from SQL Server and routes per-planner with details.
"""

import os
import smtplib
import logging
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from datetime import datetime, date
import requests
from collections import defaultdict

from .data_service import get_master_data

logger = logging.getLogger(__name__)


class NotificationService:
    """Handle notifications via Teams or SMTP based on ENV switch"""
    
    def __init__(self):
        self.notification_type = int(os.getenv("NOTIFICATION_TYPE", "2"))
        self.smtp_host = os.getenv("SMTP_HOST")
        self.smtp_port = int(os.getenv("SMTP_PORT", "25"))
        self.smtp_user = os.getenv("SMTP_USER", "")
        self.smtp_password = os.getenv("SMTP_PASSWORD", "")
        self.smtp_secure = os.getenv("SMTP_SECURE", "false").lower() == "true"
        self.email_from = os.getenv("SMTP_FROM", "noreply@lumen.com")
        self.teams_webhook = os.getenv("TEAMS_WEBHOOK_URL", "")
        self.manager_name = os.getenv("MANAGER_NAME", "Manager")
        self.manager_email = os.getenv("MANAGER_EMAIL", "")
        
        logger.info(f"NotificationService initialized - Type: {self.notification_type} (1=Teams, 2=Email)")
    
    def send_daily_alerts(self):
        """
        Main entry point: Fetch trunk group data from SQL Server,
        identify blocking/disconnect alerts per planner,
        and send emails/Teams messages
        """
        try:
            logger.info("🔔 Starting daily alert process...")
            
            # Fetch live data from SQL Server
            logger.info("📊 Fetching trunk group data from SQL Server...")
            all_trunks = get_master_data()
            logger.info(f"✓ Retrieved {len(all_trunks)} trunk groups")
            
            if not all_trunks:
                logger.warning("⚠️ No trunk groups found in database")
                return {"status": "no_data", "message": "No trunk groups found"}
            
            # Categorize alerts per planner
            planner_blocking = defaultdict(list)
            planner_disconnect = defaultdict(list)
            
            for trunk in all_trunks:
                planner = trunk.get('planner') or 'Unassigned'
                
                # Check for blocking (high utilization)
                max_util = float(trunk.get('max_util', 0))
                threshold = float(trunk.get('threshold', 0.85))
                
                if max_util >= threshold:
                    planner_blocking[planner].append(trunk)
                    logger.debug(f"  BLOCKING: {trunk['zclli']} ({planner}) - {max_util:.1%} util")
                
                # Check for disconnect opportunities
                pending_disco = float(trunk.get('pending_disco', 0))
                if pending_disco > 0:
                    planner_disconnect[planner].append(trunk)
                    logger.debug(f"  DISCONNECT: {trunk['zclli']} ({planner}) - {pending_disco} pending")
            
            # Parse planner roster from ENV
            planners_roster = self._parse_planners()
            
            # Send per-planner emails
            sent_count = 0
            for planner_name, email in planners_roster:
                blocking_alerts = planner_blocking.get(planner_name, [])
                disconnect_alerts = planner_disconnect.get(planner_name, [])
                
                if blocking_alerts or disconnect_alerts:
                    logger.info(f"📧 Sending alert email to {planner_name} ({email})")
                    logger.info(f"   - Blocking: {len(blocking_alerts)}, Disconnect: {len(disconnect_alerts)}")
                    
                    if self.notification_type == 2:  # Email
                        self._send_planner_email(planner_name, email, blocking_alerts, disconnect_alerts)
                    elif self.notification_type == 1:  # Teams
                        self._send_planner_teams(planner_name, blocking_alerts, disconnect_alerts)
                    
                    sent_count += 1
            
            # Send manager executive summary
            if self.manager_email:
                logger.info(f"📧 Sending executive summary to {self.manager_name}")
                total_blocking = sum(len(alerts) for alerts in planner_blocking.values())
                total_disconnect = sum(len(alerts) for alerts in planner_disconnect.values())
                
                logger.info(f"   - Total Blocking: {total_blocking}, Total Disconnect: {total_disconnect}")
                
                if self.notification_type == 2:  # Email
                    self._send_manager_email(planner_blocking, planner_disconnect, planners_roster)
                elif self.notification_type == 1:  # Teams
                    self._send_manager_teams(planner_blocking, planner_disconnect)
            
            logger.info(f"✅ Daily alerts completed - Sent to {sent_count} planners + manager")
            
            return {
                "status": "sent",
                "total_blocking": sum(len(alerts) for alerts in planner_blocking.values()),
                "total_disconnect": sum(len(alerts) for alerts in planner_disconnect.values()),
                "planners_notified": sent_count,
                "manager_notified": bool(self.manager_email),
                "timestamp": datetime.now().isoformat()
            }
        
        except Exception as e:
            logger.error(f"❌ Error in send_daily_alerts: {e}", exc_info=True)
            raise
    
    def _send_planner_email(self, planner_name, email, blocking_alerts, disconnect_alerts):
        """Send detailed email to a planner with their blocking/disconnect trunk groups"""
        try:
            subject = f"🚨 Trunk Group Alerts - {date.today().isoformat()}"
            
            html_content = f"""
            <html>
            <head>
                <style>
                    body {{ font-family: Segoe UI, Arial; color: #333; }}
                    .header {{ background: #0078d4; color: white; padding: 20px; text-align: center; }}
                    .section {{ margin: 20px; padding: 15px; border-left: 4px solid #0078d4; }}
                    .blocking {{ border-left-color: #d32f2f; }}
                    .disconnect {{ border-left-color: #f57c00; }}
                    table {{ width: 100%; border-collapse: collapse; margin: 10px 0; }}
                    th {{ background: #f5f5f5; padding: 10px; text-align: left; border-bottom: 2px solid #ddd; }}
                    td {{ padding: 8px; border-bottom: 1px solid #eee; }}
                    tr:hover {{ background: #f9f9f9; }}
                    .high-util {{ color: #d32f2f; font-weight: bold; }}
                    .footer {{ text-align: center; font-size: 12px; color: #999; margin-top: 30px; }}
                </style>
            </head>
            <body>
                <div class="header">
                    <h2>Daily Trunk Group Alerts</h2>
                    <p>For: {planner_name} | Date: {date.today().isoformat()}</p>
                </div>
            """
            
            # Blocking section
            if blocking_alerts:
                html_content += f"""
                <div class="section blocking">
                    <h3>🚨 BLOCKING - High Utilization Trunk Groups ({len(blocking_alerts)})</h3>
                    <p>These trunk groups are at or above capacity threshold:</p>
                    <table>
                        <tr>
                            <th>ZCLLI</th>
                            <th>OC Name</th>
                            <th>Max Utilization</th>
                            <th>Threshold</th>
                            <th>Active Circuits</th>
                            <th>Pending Augment</th>
                        </tr>
                """
                
                for trunk in sorted(blocking_alerts, key=lambda x: x['max_util'], reverse=True):
                    util_class = 'high-util' if trunk['max_util'] >= 0.90 else ''
                    html_content += f"""
                        <tr>
                            <td><strong>{trunk['zclli']}</strong></td>
                            <td>{trunk['oc_name']}</td>
                            <td class="{util_class}">{trunk['max_util']:.1%}</td>
                            <td>{trunk['threshold']:.1%}</td>
                            <td>{int(trunk['active'])}</td>
                            <td>{int(trunk['pending_augment'])}</td>
                        </tr>
                    """
                
                html_content += """
                    </table>
                </div>
                """
            
            # Disconnect section
            if disconnect_alerts:
                html_content += f"""
                <div class="section disconnect">
                    <h3>💡 DISCONNECT - Opportunity to Remove Circuits ({len(disconnect_alerts)})</h3>
                    <p>These trunk groups have pending disconnect opportunities:</p>
                    <table>
                        <tr>
                            <th>ZCLLI</th>
                            <th>OC Name</th>
                            <th>Pending Disconnect</th>
                            <th>Max Utilization</th>
                            <th>Active Circuits</th>
                        </tr>
                """
                
                for trunk in sorted(disconnect_alerts, key=lambda x: x['pending_disco'], reverse=True):
                    html_content += f"""
                        <tr>
                            <td><strong>{trunk['zclli']}</strong></td>
                            <td>{trunk['oc_name']}</td>
                            <td>{int(trunk['pending_disco'])}</td>
                            <td>{trunk['max_util']:.1%}</td>
                            <td>{int(trunk['active'])}</td>
                        </tr>
                    """
                
                html_content += """
                    </table>
                </div>
                """
            
            html_content += f"""
                <div class="footer">
                    <p>This is an automated alert from EOPS Network Planning Dashboard</p>
                    <p>Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S IST')}</p>
                </div>
            </body>
            </html>
            """
            
            self._send_email(email, subject, html_content)
            logger.info(f"✓ Email sent to {planner_name} ({email})")
        
        except Exception as e:
            logger.error(f"Error sending planner email to {email}: {e}", exc_info=True)
    
    def _send_manager_email(self, planner_blocking, planner_disconnect, planners_roster):
        """Send executive summary email to manager with planner-wise statistics"""
        try:
            subject = f"📊 Executive Summary - Daily Trunk Group Alerts - {date.today().isoformat()}"
            
            # Build planner-wise summary
            planner_stats = {}
            for planner_name, email in planners_roster:
                blocking_count = len(planner_blocking.get(planner_name, []))
                disconnect_count = len(planner_disconnect.get(planner_name, []))
                planner_stats[planner_name] = {
                    'blocking': blocking_count,
                    'disconnect': disconnect_count,
                    'total': blocking_count + disconnect_count
                }
            
            total_blocking = sum(len(alerts) for alerts in planner_blocking.values())
            total_disconnect = sum(len(alerts) for alerts in planner_disconnect.values())
            
            html_content = f"""
            <html>
            <head>
                <style>
                    body {{ font-family: Segoe UI, Arial; color: #333; background: #f5f5f5; }}
                    .header {{ background: #0078d4; color: white; padding: 20px; text-align: center; border-radius: 5px; }}
                    .summary {{ background: white; margin: 20px; padding: 20px; border-radius: 5px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }}
                    .metric {{ display: inline-block; margin: 10px 20px; text-align: center; }}
                    .metric-value {{ font-size: 32px; font-weight: bold; color: #0078d4; }}
                    .metric-label {{ color: #666; margin-top: 5px; }}
                    table {{ width: 100%; border-collapse: collapse; margin: 20px 0; background: white; }}
                    th {{ background: #0078d4; color: white; padding: 12px; text-align: left; }}
                    td {{ padding: 10px; border-bottom: 1px solid #ddd; }}
                    tr:hover {{ background: #f5f5f5; }}
                    .high {{ color: #d32f2f; font-weight: bold; }}
                    .medium {{ color: #f57c00; }}
                    .footer {{ text-align: center; font-size: 12px; color: #999; margin-top: 30px; }}
                </style>
            </head>
            <body>
                <div class="header">
                    <h2>📊 Daily Trunk Group Alert Summary</h2>
                    <p>Executive Report | {date.today().isoformat()}</p>
                </div>
                
                <div class="summary">
                    <h3>Key Metrics</h3>
                    <div class="metric">
                        <div class="metric-value high">{total_blocking}</div>
                        <div class="metric-label">Blocking Trunk Groups</div>
                    </div>
                    <div class="metric">
                        <div class="metric-value medium">{total_disconnect}</div>
                        <div class="metric-label">Disconnect Opportunities</div>
                    </div>
                    <div class="metric">
                        <div class="metric-value">{total_blocking + total_disconnect}</div>
                        <div class="metric-label">Total Actions Needed</div>
                    </div>
                </div>
                
                <div class="summary">
                    <h3>Planner-wise Breakdown</h3>
                    <table>
                        <tr>
                            <th>Planner</th>
                            <th>Blocking (High Util)</th>
                            <th>Disconnect Opportunities</th>
                            <th>Total Actions</th>
                        </tr>
            """
            
            for planner_name, stats in sorted(planner_stats.items(), key=lambda x: x[1]['total'], reverse=True):
                if stats['total'] > 0:
                    blocking_class = 'high' if stats['blocking'] > 0 else ''
                    disconnect_class = 'medium' if stats['disconnect'] > 0 else ''
                    html_content += f"""
                        <tr>
                            <td><strong>{planner_name}</strong></td>
                            <td class="{blocking_class}">{stats['blocking']}</td>
                            <td class="{disconnect_class}">{stats['disconnect']}</td>
                            <td><strong>{stats['total']}</strong></td>
                        </tr>
                    """
            
            html_content += f"""
                    </table>
                </div>
                
                <div class="summary">
                    <h4>Next Steps</h4>
                    <ul>
                        <li>Review high-utilization trunk groups with assigned planners</li>
                        <li>Approve augmentation/disconnect opportunities</li>
                        <li>Prioritize blocking trunk groups for immediate action</li>
                    </ul>
                </div>
                
                <div class="footer">
                    <p>This is an automated report from EOPS Network Planning Dashboard</p>
                    <p>Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S IST')}</p>
                </div>
            </body>
            </html>
            """
            
            self._send_email(self.manager_email, subject, html_content)
            logger.info(f"✓ Executive summary sent to {self.manager_name} ({self.manager_email})")
        
        except Exception as e:
            logger.error(f"Error sending manager email: {e}", exc_info=True)
    
    def _send_email(self, recipient_email, subject, html_content):
        """Send email via SMTP"""
        try:
            msg = MIMEMultipart('alternative')
            msg['Subject'] = subject
            msg['From'] = self.email_from
            msg['To'] = recipient_email
            msg.attach(MIMEText(html_content, 'html'))
            
            # Connect and send
            with smtplib.SMTP(self.smtp_host, self.smtp_port, timeout=10) as server:
                if self.smtp_secure:
                    server.starttls()
                if self.smtp_user and self.smtp_password:
                    server.login(self.smtp_user, self.smtp_password)
                server.send_message(msg)
            
            logger.debug(f"✓ Email sent: {recipient_email} - {subject}")
        
        except Exception as e:
            logger.error(f"SMTP error sending to {recipient_email}: {e}", exc_info=True)
            raise
    
    def _send_planner_teams(self, planner_name, blocking_alerts, disconnect_alerts):
        """Send Teams notification to planner"""
        try:
            sections = []
            
            if blocking_alerts:
                blocking_text = "**Blocking Trunk Groups:**\n" + "\n".join([
                    f"• {t['zclli']} ({t['oc_name']}) - {t['max_util']:.1%} util"
                    for t in sorted(blocking_alerts, key=lambda x: x['max_util'], reverse=True)[:5]
                ])
                sections.append(blocking_text)
            
            if disconnect_alerts:
                disconnect_text = "**Disconnect Opportunities:**\n" + "\n".join([
                    f"• {t['zclli']} ({t['oc_name']}) - {int(t['pending_disco'])} pending"
                    for t in sorted(disconnect_alerts, key=lambda x: x['pending_disco'], reverse=True)[:5]
                ])
                sections.append(disconnect_text)
            
            payload = {
                "@type": "MessageCard",
                "@context": "https://schema.org/extensions",
                "summary": f"Trunk Group Alerts for {planner_name}",
                "themeColor": "0078d4",
                "sections": [{
                    "activityTitle": f"Daily Alerts for {planner_name}",
                    "text": "\n\n".join(sections)
                }]
            }
            
            response = requests.post(self.teams_webhook, json=payload, timeout=10)
            if response.status_code == 200:
                logger.debug(f"✓ Teams message sent to {planner_name}")
            else:
                logger.error(f"Teams API returned {response.status_code}")
        
        except Exception as e:
            logger.error(f"Error sending Teams message: {e}")
    
    def _send_manager_teams(self, planner_blocking, planner_disconnect):
        """Send Teams notification to manager with summary"""
        try:
            total_blocking = sum(len(alerts) for alerts in planner_blocking.values())
            total_disconnect = sum(len(alerts) for alerts in planner_disconnect.values())
            
            payload = {
                "@type": "MessageCard",
                "@context": "https://schema.org/extensions",
                "summary": "Daily Trunk Group Alert Summary",
                "themeColor": "0078d4",
                "sections": [{
                    "activityTitle": "Daily Trunk Group Alert Summary",
                    "facts": [
                        {"name": "Blocking Trunk Groups", "value": str(total_blocking)},
                        {"name": "Disconnect Opportunities", "value": str(total_disconnect)},
                        {"name": "Total Actions", "value": str(total_blocking + total_disconnect)},
                        {"name": "Planners Affected", "value": str(len(planner_blocking) + len(planner_disconnect))}
                    ]
                }]
            }
            
            response = requests.post(self.teams_webhook, json=payload, timeout=10)
            if response.status_code == 200:
                logger.debug(f"✓ Executive summary Teams message sent")
            else:
                logger.error(f"Teams API returned {response.status_code}")
        
        except Exception as e:
            logger.error(f"Error sending manager Teams message: {e}")
    
    def _parse_planners(self):
        """Parse planner roster from ENV into list of (name, email) tuples"""
        try:
            roster_str = os.getenv("PLANNERS_ROSTER", "")
            planners = []
            
            if not roster_str:
                logger.warning("⚠️ PLANNERS_ROSTER not set in .env")
                return planners
            
            # Format: "Name1|email1@company.com;Name2|email2@company.com"
            for entry in roster_str.split(';'):
                entry = entry.strip()
                if not entry:
                    continue
                
                # Split on first pipe only to handle emails with special chars
                pipe_idx = entry.find('|')
                if pipe_idx > 0:
                    name = entry[:pipe_idx].strip()
                    email = entry[pipe_idx+1:].strip()
                    
                    if name and email:  # Only add if both name and email exist
                        planners.append((name, email))
                        logger.debug(f"Parsed planner: {name} ({email})")
            
            logger.info(f"✓ Parsed {len(planners)} planners from PLANNERS_ROSTER")
            return planners
        
        except Exception as e:
            logger.error(f"Error parsing planners roster: {e}", exc_info=True)
            return []
