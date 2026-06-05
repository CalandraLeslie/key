# Extract jobs in Stockholm and Uppsala that did NOT match your keywords from the raw file
# Usage: python extract_nonmatching_stockholm_uppsala.py

input_file = 'job-search-results-all-raw.txt'
keywords_file = 'job-search-keywords-all-comprehensive.txt'
output_file = 'job-search-results-missing-keywords-stockholm-uppsala.txt'

with open(keywords_file, encoding='utf-8') as kf:
    keywords = [line.strip() for line in kf if line.strip() and not line.startswith('node')]

with open(input_file, encoding='utf-8') as infile:
    lines = infile.readlines()

results = []
current_entry = []
entry_text = ''

for line in lines:
    if line.startswith('[NEW]'):
        if current_entry:
            # Check region and keyword match
            in_region = ('Stockholms län' in entry_text or 'Uppsala län' in entry_text)
            matches_keyword = any(kw.lower() in entry_text.lower() for kw in keywords)
            if in_region and not matches_keyword:
                results.extend(current_entry)
        current_entry = [line]
        entry_text = line
    else:
        current_entry.append(line)
        entry_text += line

# Check last entry
if current_entry:
    in_region = ('Stockholms län' in entry_text or 'Uppsala län' in entry_text)
    matches_keyword = any(kw.lower() in entry_text.lower() for kw in keywords)
    if in_region and not matches_keyword:
        results.extend(current_entry)

with open(output_file, 'w', encoding='utf-8') as outfile:
    outfile.writelines(results)

print(f"Done! Jobs in Stockholm and Uppsala that did NOT match keywords written to {output_file}")
