# Improved: Robustly parse and include all Stockholm/Uppsala jobs, even if block doesn't start with [NEW]/[APPLIED]
import re
input_file = 'job-search-results-unfiltered.txt'
keywords_file = 'job-search-keywords-all-comprehensive.txt'
output_file = 'job-search-results-stockholm-uppsala-keywords-catch-robust.txt'

# Load keywords
keywords = []
with open(keywords_file, encoding='utf-8') as kf:
    for line in kf:
        line = line.strip()
        if not line or line.startswith('node'):
            continue
        keywords.append(line.lower())

allowed_counties = ['Stockholms län', 'Uppsala län']

# Helper to check if a line contains a county
county_pattern = re.compile(r'(Stockholms län|Uppsala län)', re.IGNORECASE)
def is_county_line(line):
    return bool(county_pattern.search(line))

def block_id(block):
    for line in block:
        if line.strip().startswith('http'):
            return line.strip()
    return ''.join(block).strip()

def matches_keywords(block):
    block_text = ''.join(block).lower()
    return any(kw in block_text for kw in keywords)

def is_in_allowed_county(block):
    block_text = ''.join(block).lower()
    return any(county.lower() in block_text for county in allowed_counties)

# Parse blocks: start new block on any line with county
blocks = []
with open(input_file, encoding='utf-8') as fin:
    buffer = []
    for line in fin:
        if line.strip() == '':
            continue
        if is_county_line(line) and buffer:
            blocks.append(list(buffer))
            buffer = [line]
        else:
            buffer.append(line)
    if buffer:
        blocks.append(list(buffer))

# Deduplicate by job URL
seen_ids = set()
output_blocks = []
for block in blocks:
    if is_in_allowed_county(block):
        bid = block_id(block)
        if bid not in seen_ids:
            output_blocks.append(block)
            seen_ids.add(bid)
# Add any missed security keyword matches from allowed counties
for block in blocks:
    if is_in_allowed_county(block) and matches_keywords(block):
        bid = block_id(block)
        if bid not in seen_ids:
            output_blocks.append(block)
            seen_ids.add(bid)

with open(output_file, 'w', encoding='utf-8') as fout:
    for block in output_blocks:
        fout.write(''.join(block) + '\n')
print('Done. Robust catch-all file written to', output_file)
