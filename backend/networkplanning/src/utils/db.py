"""
Database connection module.
Manages connections to:
1. Rob's SQL Server (SWATStrategicPlanning) - READ ONLY
2. Our SQLite database (trunk_dashboard.db) - READ/WRITE
"""

from threading import Lock

import pyodbc
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from . import config


_db_user = None
_db_password = None
_db_credentials_lock = Lock()


def _get_keyvault_client():
    return config.keyvault_client


def _get_db_credentials():
    global _db_user, _db_password

    if _db_user is None or _db_password is None:
        with _db_credentials_lock:
            if _db_user is None or _db_password is None:
                client = _get_keyvault_client()
                user = client.get_secret(config.DB_USER_SECRET_NAME).value
                password = client.get_secret(config.DB_PASSWORD_SECRET_NAME).value

                if not user or not password:
                    raise RuntimeError("Database credentials could not be retrieved from Key Vault.")

                _db_user, _db_password = user, password

    if not _db_user or not _db_password:
        raise RuntimeError("Database credentials could not be retrieved from Key Vault.")

    return _db_user, _db_password


def get_rob_connection():
    """
    Get pyodbc connection to Rob's SQL Server database.
    READ ONLY - NEVER insert/update/delete.
    Uses port 7114 with the DLHEO service account.
    """
    user, password = _get_db_credentials()
    connection_string = (
        "DRIVER={ODBC Driver 18 for SQL Server};"
        f"SERVER={config.DB_SERVER};"
        f"DATABASE={config.DB_NAME};"
        f"UID={user};"
        f"PWD={password};"
        "Encrypt=yes;"
        "TrustServerCertificate=yes;"
        "Connection Timeout=5;"
    )

    try:
        connection = pyodbc.connect(connection_string, autocommit=True, timeout=5)
        connection.timeout = 30  # query timeout so a slow query fails fast instead of hanging into a 503
        return connection
    except Exception as error:
        raise error


def get_our_db():
    """
    Get SQLAlchemy engine for our local SQLite database.
    This is where we store our 4 tables:
    - planner_note
    - recommendation_cache
    - alert_log
    - trend_snapshot
    """
    engine = create_engine(f"sqlite:///{config.OUR_DB_PATH}")
    return engine


def get_our_session():
    """Get SQLAlchemy session for our database."""
    engine = get_our_db()
    Session = sessionmaker(bind=engine)
    return Session()


def test_connections():
    """Test both database connections."""
    print("Testing database connections...")
    
    # Test Rob's SQL Server
    try:
        conn = get_rob_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT TOP 1 ZCLLI FROM dbo.CTLTGDaily WHERE Network='CTL FGD'")
        row = cursor.fetchone()
        conn.close()
        print(f"✓ Rob's SQL Server OK - sample ZCLLI: {row[0]}")
    except Exception as e:
        print(f"✗ Rob's SQL Server FAILED: {e}")
        return False
    
    # Test our SQLite database
    try:
        engine = get_our_db()
        with engine.connect() as conn:
            result = conn.execute("SELECT 1")
            result.fetchone()
        print("✓ Our SQLite database OK")
    except Exception as e:
        print(f"✗ Our SQLite database FAILED: {e}")
        return False
    
    print("\nBoth connections OK!")
    return True


if __name__ == "__main__":
    test_connections()
