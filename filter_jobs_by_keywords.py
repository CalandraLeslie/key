# Filter jobs from the raw file by keywords in job-search-keywords-all-comprehensive.txt
# Usage: python filter_jobs_by_keywords.py

input_file = 'job-search-results-non-platsbanken.txt'
keywords_file = 'job-search-keywords-all-comprehensive.txt'
output_file = 'job-search-results-all.txt'

# Read keywords (skip first line if it's a command)
with open(keywords_file, encoding='utf-8') as kf:
    keywords = [line.strip() for line in kf if line.strip() and not line.startswith('node')]

with open(input_file, encoding='utf-8') as infile:
    lines = infile.readlines()

results = []
current_entry = []
entry_text = ''

for line in lines:
    if line.startswith('[NEW]'):
        if current_entry and any(kw.lower() in entry_text.lower() for kw in keywords):
            results.extend(current_entry)
        current_entry = [line]
        entry_text = line
    else:
        current_entry.append(line)
        entry_text += line

# Add the last entry if it matches
if current_entry and any(kw.lower() in entry_text.lower() for kw in keywords):
    results.extend(current_entry)

with open(output_file, 'w', encoding='utf-8') as outfile:
    outfile.writelines(results)

print(f"Filtered jobs written to {output_file}")
