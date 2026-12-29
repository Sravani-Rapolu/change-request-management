import pandas as pd
import re

df = pd.read_csv('data/Remedy_Closed_Resolved_current_year_cleaned.csv', sep='|', engine='python', on_bad_lines='skip')

print("=== DETAILED_DESCRIPTION CONTENT ANALYSIS ===")
detailed = df['Detailed_Description'].fillna('').astype(str)

# Patterns to detect problematic content
patterns = {
    'Email chains': r'From:|To:|Sent:|Subject:',
    'HTML/XML tags': r'<[^>]+>',
    'HTML entities': r'&[a-z]+;',
    'URLs': r'https?://|www\.',
    'File paths': r'[A-Z]:\\|/[a-zA-Z]',
    'IP addresses': r'\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}',
    'Repeated whitespace': r'\n\n\n+|\s{4,}',
    'Automation markers': r'ClearedEvent|Automation Output|automatically closed|automation would|status.*Assigned|Incident closed',
}

print("\nProblematic content patterns:")
for pattern_name, pattern in patterns.items():
    matches = detailed[detailed.str.contains(pattern, case=False, regex=True, na=False)]
    pct = len(matches) / len(df) * 100
    print(f"  {pattern_name}: {len(matches)} rows ({pct:.2f}%)")

print("\n=== TEXT LENGTH DISTRIBUTION ===")
lengths = detailed.str.len()
print(f"Min: {lengths.min()}, Max: {lengths.max()}, Mean: {lengths.mean():.0f}, Median: {lengths.median():.0f}")
print("Percentiles:")
for p in [25, 50, 75, 90, 95, 99]:
    val = lengths.quantile(p / 100)
    print(f"  {p}th: {val:.0f}")

# Show distribution buckets
print("\nLength distribution buckets:")
buckets = [(0, 100), (100, 500), (500, 1000), (1000, 5000), (5000, 10000), (10000, float('inf'))]
for low, high in buckets:
    count = len(detailed[(detailed.str.len() >= low) & (detailed.str.len() < high)])
    pct = count / len(df) * 100
    label_high = f"{high:,}" if high != float('inf') else '∞'
    print(f"  {low:,} - {label_high} chars: {count} ({pct:.2f}%)")

print("\n=== SAMPLE CONTENT INSPECTION ===")
# Show a sample of good, problematic, and edge cases
print("\n1. GOOD EXAMPLE (Description + Detailed):")
good_mask = (detailed.str.len() > 100) & (detailed.str.len() < 2000) & \
            (~detailed.str.contains(r'From:|<[^>]+>|https?://', regex=True))
if good_mask.any():
    good_idx = detailed[good_mask].index[0]
    print(f"Description: {df.loc[good_idx, 'Description'][:100]}")
    print(f"Detailed (first 300 chars): {df.loc[good_idx, 'Detailed_Description'][:300]}")
else:
    print("No good examples found")

print("\n2. PROBLEMATIC EXAMPLE (Email chain):")
email_mask = detailed.str.contains(r'From:|To:|Sent:', regex=True)
if email_mask.any():
    email_idx = detailed[email_mask].index[0]
    print(f"Description: {df.loc[email_idx, 'Description'][:100]}")
    print(f"Detailed (first 300 chars): {df.loc[email_idx, 'Detailed_Description'][:300]}")
else:
    print("No email chain examples found")

print("\n3. LONG TEXT EXAMPLE:")
if len(detailed) > 0:
    long_idx = detailed.str.len().idxmax()
    print(f"Length: {len(detailed.iloc[long_idx])} chars")
    print(f"Description: {df.loc[long_idx, 'Description'][:100]}")
    print(f"Detailed (first 300 chars): {df.loc[long_idx, 'Detailed_Description'][:300]}")

print("\n4. AUTOMATION MARKER EXAMPLE:")
auto_mask = detailed.str.contains(r'ClearedEvent|Automation|automatically', regex=True)
if auto_mask.any():
    auto_idx = detailed[auto_mask].index[0]
    print(f"Description: {df.loc[auto_idx, 'Description'][:100]}")
    print(f"Detailed (first 300 chars): {df.loc[auto_idx, 'Detailed_Description'][:300]}")
else:
    print("No automation marker examples found")

print("\n=== QUALITY SCORE ===")
# Calculate a rough quality score
clean_rows = 0
for idx, row in df.iterrows():
    desc = str(row.get('Description', '')).strip()
    detailed_d = str(row.get('Detailed_Description', '')).strip()
    assigned = str(row.get('Assigned_Group', '')).strip()
    
    if (desc and len(desc) > 20 and  # Has meaningful description
        assigned and assigned != 'MISSING' and  # Has target label
        len(detailed_d) > 50 and len(detailed_d) < 5000 and  # Reasonable detail length
        not re.search(r'From:|To:|<[^>]+>', detailed_d)):  # No email chain or HTML
        clean_rows += 1

print(f"Rows suitable for training without cleaning: {clean_rows} ({clean_rows/len(df)*100:.1f}%)")
print(f"Rows needing cleaning: {len(df) - clean_rows} ({(len(df) - clean_rows)/len(df)*100:.1f}%)")
