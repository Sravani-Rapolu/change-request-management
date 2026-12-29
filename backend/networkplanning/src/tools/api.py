from fastapi import APIRouter, HTTPException
from typing import Optional

from ..utils.data_service import (
    get_blocking_cards,
    get_blocking_summary,
    get_trend_data,
    get_blocking_trunks,
    get_disconnect_trunks,
    get_disconnect_summary,
    get_ai_insight,
    get_disconnect_ai_insight,
)
router = APIRouter(prefix='/networkplanning', tags=['Network Planning'])

@router.get('/')
def root():
    return {
        'name': 'Trunk Dashboard API',
        'version': '3.1',
        'mode': 'BLOCKING_WITH_TRENDS',
        'status': 'online',
        'data_sources': ['Query/blocking.sql', 'Query/blocking-zdata.sql', 'Query/disconnect.sql', 'Query/disconnect-zdata.sql'],
        'endpoints': [
            'GET /networkplanning/planners - List all planners',
            'GET /networkplanning/blocking/summary?planner=NAME - Blocking KPI summary',
            'GET /networkplanning/blocking/cards?planner=NAME - Blocking trunk groups',
            'GET /networkplanning/blocking/trunks?planner=NAME - Unique trunk groups with metrics',
            'GET /networkplanning/blocking/disconnect?planner=NAME - Disconnect opportunities',
            'GET /networkplanning/trend?tgclli=TGCLLI&mode=blocking|disconnect - 6-month trend data for trunk group',
        ]
    }

@router.get('/planners')
def list_planners():
    try:
        cards = get_blocking_cards()
        planners = sorted(set(row['planner'] for row in cards if row['planner']))
        return planners
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get('/blocking/summary')
def get_blocking_summary_endpoint(planner: Optional[str] = None):
    try:
        return get_blocking_summary(planner)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get('/blocking/cards')
def get_blocking_cards_endpoint(planner: Optional[str] = None):
    try:
        return get_blocking_cards(planner)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get('/blocking/trunks')
def get_blocking_trunks_endpoint(planner: Optional[str] = None):
    """Get all unique trunk groups (by ZCLLI) from last 2 weeks with latest metrics"""
    try:
        return get_blocking_trunks(planner)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get('/trend')
def get_trend_endpoint(tgclli: str, mode: str = 'blocking', zclli: Optional[str] = None):
    """Get 6-month trend data for a trunk group.

    Args:
        tgclli: Trunk group CLLI identifier (used for blocking mode)
        mode: 'blocking' for utilization trends, 'disconnect' for disconnect savings trends
        zclli: ZCLLI identifier (required for disconnect mode, since DiscoReport rolls
            multiple trunk groups into a literal "Multiple" TGCLLI value)
    """
    try:
        return get_trend_data(tgclli, mode=mode, zclli=zclli)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get('/blocking/disconnect')
def get_disconnect_trunks_endpoint(planner: Optional[str] = None):
    """Get all disconnect opportunities from last 4 weeks with savings potential"""
    try:
        return get_disconnect_trunks(planner)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get('/disconnect/summary')
def get_disconnect_summary_endpoint(planner: Optional[str] = None):
    """Get disconnect KPI summary with total savings and counts by label"""
    try:
        return get_disconnect_summary(planner)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get('/ai/insight')
def get_ai_insight_endpoint(zclli: str, mode: str = 'blocking'):
    """Get AI-generated insight for a trunk group with recommendations
    
    Args:
        zclli: Trunk group CLLI identifier
        mode: 'blocking' (default) or 'disconnect' - selects which dataset/trend
            the recommendation is computed from
    """
    try:
        insight = get_disconnect_ai_insight(zclli) if mode == 'disconnect' else get_ai_insight(zclli)
        if not insight:
            raise HTTPException(status_code=404, detail=f'No data found for trunk {zclli}')
        return insight
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
