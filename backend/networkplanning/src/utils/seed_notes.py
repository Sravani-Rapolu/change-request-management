"""
One-time script to import historical notes from Excel.
Reads CTLFGDBlockingReport20260604.xlsx and imports notes to planner_note table.
"""

from openpyxl import load_workbook
from datetime import datetime, date
from .db import get_our_session
from .models import PlannerNote


def seed_notes():
    """
    Import notes from Excel file.
    Run this once to import historical notes.
    """
    excel_path = "data/CTLFGDBlockingReport20260604.xlsx"
    
    try:
        wb = load_workbook(excel_path, data_only=True)
        sheet = wb['Sheet1']
    except FileNotFoundError:
        print(f"Excel file not found: {excel_path}")
        print("Skipping note import. This is optional.")
        return
    except Exception as e:
        print(f"Error loading Excel: {e}")
        print("Skipping note import. This is optional.")
        return
    
    session = get_our_session()
    imported_count = 0
    
    # Skip header row
    for row_idx, row in enumerate(sheet.iter_rows(min_row=2, values_only=True), start=2):
        try:
            zclli = row[4]      # column E
            planner = row[0]    # column A
            note_text = row[22] # column W
            note_date = row[23] # column X
            
            # Skip if no ZCLLI or no note text
            if not zclli or not note_text:
                continue
            
            note_text_str = str(note_text).strip()
            if not note_text_str:
                continue
            
            # Create note
            new_note = PlannerNote(
                zclli=str(zclli),
                planner=str(planner) if planner else 'Unknown',
                note_text=note_text_str,
                note_type='MONITOR',  # default for imported notes
                source='imported',
                created_at=note_date if isinstance(note_date, datetime) else datetime(2026, 5, 20),
                snapshot_date=date(2026, 6, 4)  # the Excel snapshot date
            )
            
            session.add(new_note)
            imported_count += 1
            
        except Exception as e:
            print(f"Error importing row {row_idx}: {e}")
            continue
    
    session.commit()
    session.close()
    
    print(f"✓ Imported {imported_count} notes from Excel.")


if __name__ == "__main__":
    seed_notes()
