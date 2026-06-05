# Strict filter: Only jobs from Stockholms/Uppsala län with strict keyword match
input_file = 'job-search-results-unfiltered.txt'
output_file = 'job-search-results-stockholm-uppsala-keywords-strict.txt'
keywords_file = 'job-search-keywords-all-comprehensive.txt'

# Load keywords (skip lines that are not keywords)
keywords = []
with open(keywords_file, encoding='utf-8') as kf:
    for line in kf:
        line = line.strip()
        if not line or line.startswith('node'):
            continue
        keywords.append(line.lower())

allowed_counties = ['Stockholms län', 'Uppsala län']

def title_matches(title):
    import re
    title = title.lower()
    for kw in keywords:
        # Use word boundaries for exact match
        if re.search(r'\\b' + re.escape(kw) + r'\\b', title):
            return True
    return False

with open(input_file, encoding='utf-8') as fin, open(output_file, 'w', encoding='utf-8') as fout:
    buffer = []
    for line in fin:
        if line.strip() == '':
            continue
        if line.startswith('---') or line.startswith('RAW JOB SEARCH') or line.startswith('total candidates'):
            continue
        if line.startswith('[NEW]') or line.startswith('[APPLIED]'):
            if buffer:
                block_text = ''.join(buffer)
                county_found = any(county.lower() in block_text.lower() for county in allowed_counties)
                if county_found and title_matches(buffer[0]):
                    fout.write(''.join(buffer) + '\n')
                buffer = []
            buffer = [line]
        else:
            if buffer:
                buffer.append(line)
    # Last block
    if buffer:
        block_text = ''.join(buffer)
        county_found = any(county.lower() in block_text.lower() for county in allowed_counties)
        if county_found and title_matches(buffer[0]):
            fout.write(''.join(buffer) + '\n')
print('Done. Strict filtered jobs written to', output_file)
