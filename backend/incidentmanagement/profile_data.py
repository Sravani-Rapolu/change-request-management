import pandas as pd
import numpy as np
import re
from collections import Counter

print("=== DATASET OVERVIEW ===")
df = pd.read_csv('data/Remedy_Closed_Resolved_current_year_cleaned.csv', sep='|', engine='python', on_bad_lines='skip')
print(f"Total rows: {len(df)}")
print(f"Total columns: {len(df.columns)}")
print(f"Memory usage: {df.memory_usage(deep=True).sum() / 1024**2:.2f} MB")

print("\n=== KEY TEXT COLUMNS QUALITY ===")
text_cols = ['Short_Description', 'Detailed_Description', 'Description', 'Service_Type', 'Work_Log_Type', 'Assigned_Group']
for col in text_cols:
    if col in df.columns:
        s = df[col].fillna('').astype(str)
        nonempty = (s.str.strip() != '').sum()
        nulls = df[col].isna().sum()
        empty_str = (s.str.strip() == '').sum()
        max_len = s.str.len().max()
        min_len = s.str.len().min()
        avg_len = s[s.str.strip() != ''].str.len().mean()
        print(f"\n{col}:")
        print(f"  Non-null: {nonempty}, Null: {nulls}, Empty string: {empty_str}")
        print(f"  Length range: {min_len} to {max_len}, avg (non-empty): {avg_len:.1f}")

print("\n=== DUPLICATE ANALYSIS ===")
dup_rows = df.duplicated().sum()
print(f"Exact duplicate rows: {dup_rows}")

if 'Description' in df.columns:
    dup_desc = df['Description'].duplicated().sum()
    print(f"Duplicate Description values: {dup_desc}")

print("\n=== MISSING VALUES (top 10 by count) ===")
missing = df.isnull().sum()
missing_pct = (df.isnull().sum() / len(df) * 100).round(2)
missing_info = pd.DataFrame({'Missing': missing, 'Percent': missing_pct})
print(missing_info[missing_info['Missing'] > 0].sort_values('Missing', ascending=False).head(10))

print("\n=== DATA QUALITY ISSUES ===")
# Check for problematic patterns in Description
if 'Description' in df.columns:
    desc = df['Description'].fillna('').astype(str)
    
    # URLs
    url_pattern = r'https?://|www\.'
    urls = desc[desc.str.contains(url_pattern, case=False, na=False)]
    print(f"Rows with URLs in Description: {len(urls)} ({len(urls)/len(df)*100:.2f}%)")
    
    # HTML tags
    html_pattern = r'<[^>]+>|&[a-z]+;'
    html = desc[desc.str.contains(html_pattern, case=False, na=False)]
    print(f"Rows with HTML/entities in Description: {len(html)} ({len(html)/len(df)*100:.2f}%)")
    
    # Very long texts (potential email chains)
    long_texts = desc[desc.str.len() > 10000]
    print(f"Rows with very long Description (>10k chars): {len(long_texts)} ({len(long_texts)/len(df)*100:.2f}%)")
    if len(long_texts) > 0:
        print(f"  Length distribution: min={long_texts.str.len().min()}, max={long_texts.str.len().max()}, avg={long_texts.str.len().mean():.0f}")
    
    # Special characters
    non_ascii = desc[desc.str.contains(r'[^\x00-\x7F]', regex=True, na=False)]
    print(f"Rows with non-ASCII characters: {len(non_ascii)} ({len(non_ascii)/len(df)*100:.2f}%)")
    
    # Control characters or unusual patterns
    control_chars = desc[desc.str.contains(r'[\x00-\x1f]', regex=True, na=False)]
    print(f"Rows with control characters: {len(control_chars)} ({len(control_chars)/len(df)*100:.2f}%)")

print("\n=== ENCODING TEST ===")
# Try to encode all text to UTF-8
if 'Description' in df.columns:
    encoding_issues = 0
    for idx, val in df['Description'].items():
        try:
            if pd.notna(val):
                str(val).encode('utf-8')
        except UnicodeEncodeError:
            encoding_issues += 1
    print(f"Rows with encoding issues: {encoding_issues}")

print("\n=== ASSIGNED_GROUP DISTRIBUTION ===")
if 'Assigned_Group' in df.columns:
    ag = df['Assigned_Group'].fillna('MISSING').astype(str)
    ag_counts = ag.value_counts()
    print(f"Unique groups: {len(ag_counts)}")
    print(f"Top 10 groups:")
    print(ag_counts.head(10))
    single_occurrence = (ag_counts == 1).sum()
    print(f"Groups with single occurrence: {single_occurrence}")

print("\n=== SUMMARY & RECOMMENDATIONS ===")
issues = []
if df.isnull().sum().sum() > len(df) * 0.1:
    issues.append("- High null count (>10%): Consider dropping or imputing")
if len(df[df.duplicated()]) > len(df) * 0.01:
    issues.append("- Duplicate rows (>1%): Consider removing")
if 'Description' in df.columns:
    desc_nulls = df['Description'].isna().sum() + (df['Description'].fillna('').astype(str).str.strip() == '').sum()
    if desc_nulls > len(df) * 0.1:
        issues.append("- Description field >10% empty: May impact embeddings")
    if (desc.str.contains(r'https?://', case=False, na=False)).sum() > len(df) * 0.1:
        issues.append("- URLs in Description (>10%): Clean URLs before embeddings")
    if (desc.str.len() > 10000).sum() > 0:
        issues.append("- Very long texts (>10k chars): Consider truncation for embeddings")

if not issues:
    print("✓ No major data quality issues detected. Data is ready for embeddings.")
else:
    print("⚠ Detected issues:")
    for issue in issues:
        print(issue)
