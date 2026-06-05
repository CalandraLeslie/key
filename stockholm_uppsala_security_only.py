# Only security jobs from Stockholms/Uppsala län
import re
input_file = 'job-search-results-unfiltered.txt'
keywords_file = 'job-search-keywords-all-comprehensive.txt'
output_file = 'job-search-results-stockholm-uppsala-security-only.txt'

# Load keywords
keywords = []
with open(keywords_file, encoding='utf-8') as kf:
    for line in kf:
        line = line.strip()
        if not line or line.startswith('node'):
            continue
        keywords.append(line.lower())

allowed_counties = ['Stockholms län', 'Uppsala län']
county_pattern = re.compile(r'(Stockholms län|Uppsala län)', re.IGNORECASE)
def is_county_line(line):
    return bool(county_pattern.search(line))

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

# Only keep blocks in allowed counties and matching keywords
output_blocks = []
for block in blocks:
    if is_in_allowed_county(block) and matches_keywords(block):
        output_blocks.append(block)

with open(output_file, 'w', encoding='utf-8') as fout:
    for block in output_blocks:
        fout.write(''.join(block) + '\n')
print('Done. Security-only file written to', output_file)
