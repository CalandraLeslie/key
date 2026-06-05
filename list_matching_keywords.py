# Script to list all keywords that matched jobs in Stockholm and Uppsala län from job-search-results-all.txt
# Usage: python list_matching_keywords.py

input_file = 'job-search-results-all.txt'
keywords_file = 'job-search-keywords-all-comprehensive.txt'

with open(keywords_file, encoding='utf-8') as kf:
    keywords = [line.strip() for line in kf if line.strip() and not line.startswith('node')]

with open(input_file, encoding='utf-8') as infile:
    lines = infile.readlines()

matched_keywords = set()
entry_text = ''

for line in lines:
    if line.startswith('[NEW]'):
        entry_text = line
    else:
        entry_text += line
    # Check for region
    if ('Stockholms län' in entry_text or 'Uppsala län' in entry_text):
        for kw in keywords:
            if kw.lower() in entry_text.lower():
                matched_keywords.add(kw)
        entry_text = ''

# Output the matched keywords
print('Keywords that matched jobs in Stockholm and Uppsala län:')
for kw in sorted(matched_keywords):
    print(kw)
