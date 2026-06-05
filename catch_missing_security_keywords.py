# Merge all Stockholm/Uppsala jobs with any missed security keyword matches (no duplicates)
input_file = 'job-search-results-unfiltered.txt'
region_file = 'job-search-results-unfiltered-stockholm-uppsala.txt'
keywords_file = 'job-search-keywords-all-comprehensive.txt'
output_file = 'job-search-results-stockholm-uppsala-keywords-catch.txt'

# Load keywords (skip lines that are not keywords)
keywords = []
with open(keywords_file, encoding='utf-8') as kf:
    for line in kf:
        line = line.strip()
        if not line or line.startswith('node'):
            continue
        keywords.append(line.lower())

allowed_counties = ['Stockholms län', 'Uppsala län']

def block_id(block):
    # Use the URL as a unique identifier if present
    for line in block:
        if line.strip().startswith('http'):
            return line.strip()
    return ''.join(block).strip()

def matches_keywords(block):
    title = block[0].lower() if block else ''
    for kw in keywords:
        if kw in title:
            return True
    return False

def is_in_allowed_county(block):
    block_text = ''.join(block).lower()
    return any(county.lower() in block_text for county in allowed_counties)

# Collect all region jobs (as blocks)
region_blocks = []
with open(region_file, encoding='utf-8') as fin:
    buffer = []
    for line in fin:
        if line.strip() == '':
            continue
        if line.startswith('[NEW]') or line.startswith('[APPLIED]'):
            if buffer:
                region_blocks.append(list(buffer))
                buffer = []
            buffer = [line]
        else:
            if buffer:
                buffer.append(line)
    if buffer:
        region_blocks.append(list(buffer))

region_ids = set(block_id(b) for b in region_blocks)

# Scan unfiltered for missed keyword matches
extra_blocks = []
with open(input_file, encoding='utf-8') as fin:
    buffer = []
    for line in fin:
        if line.strip() == '':
            continue
        if line.startswith('[NEW]') or line.startswith('[APPLIED]'):
            if buffer:
                if is_in_allowed_county(buffer) and matches_keywords(buffer):
                    if block_id(buffer) not in region_ids:
                        extra_blocks.append(list(buffer))
                buffer = []
            buffer = [line]
        else:
            if buffer:
                buffer.append(line)
    if buffer:
        if is_in_allowed_county(buffer) and matches_keywords(buffer):
            if block_id(buffer) not in region_ids:
                extra_blocks.append(list(buffer))

# Write combined output
with open(output_file, 'w', encoding='utf-8') as fout:
    for block in region_blocks:
        fout.write(''.join(block) + '\n')
    for block in extra_blocks:
        fout.write(''.join(block) + '\n')
print('Done. Combined file written to', output_file)
