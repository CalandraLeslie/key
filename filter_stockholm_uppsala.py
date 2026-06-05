input_file = 'job-search-results-unfiltered.txt'
output_file = 'job-search-results-stockholm-uppsala-keywords.txt'

partial_output_file = 'job-search-results-stockholm-uppsala-partial.txt'

allowed_counties = ['Stockholms län', 'Uppsala län']
# List of job title keywords (lowercase, fuzzy match)
job_keywords = [
    # Original job title keywords
    'säkerhetsskyddsspecialist', 'säkerhetsskyddssamordnare', 'säkerhetsskyddshandläggare',
    'säkerhetskonsult', 'säkerhetsrådgivare', 'säkerhetskoordinator', 'säkerhetsansvarig',
    'säkerhetsstrateg', 'bevakningsansvarig', 'larmansvarig', 'skyddschef', 'övervakningsansvarig',
    'säkerhetssystemspecialist', 'beredskapssamordnare', 'beredskapsstrateg', 'beredskapshandläggare',
    'krisberedskapssamordnare', 'krishanteringssamordnare', 'registrator', 'säkerhetshandläggare administrativ',
    'säkerhetsanalytiker', 'riskanalytiker', 'säkerhetsutredare', 'konsult krisberedskap och civilt försvar',
    'projektsamordnare', 'security coordinator', 'security specialist', 'physical security specialist',
    'security consultant', 'crisis management coordinator', 'security advisor', 'protective security officer',
    'facility security officer', 'fso',
    # New legislation/defense/organization keywords
    'säkerhetsskyddslagen', 'säkerhetsprövning', 'skyddsklassificering', 'säkerhetsskyddsavtal',
    'totalförsvar', 'civilt försvar', 'säkerhetsskyddsanalys',
    'myndighet', 'försvaret', 'statlig', 'försvarsmakten', 'msb', 'polisen'
]

# Exclusion keywords: job titles to ignore even if they match positive keywords
exclusion_keywords = [
    'hr', 'partner', 'ekonom', 'lärare', 'receptionist', 'administratör', 'personalchef',
    'fso'
]
def fuzzy_title_match(line):
    # Only match against the actual job title line (first line of block, without [APPLIED]/[NEW] prefix)
    if not line:
        return False
    line = line.lower()
    for keyword in job_keywords:
        if keyword in line:
            for excl in exclusion_keywords:
                if excl in line:
                    return False
            return True
    return False
def partial_match_block(block):
    block_text = ''.join(block).lower()
    # Partial match: any keyword from either list anywhere in block
    for keyword in job_keywords:
        if keyword in block_text:
            for excl in exclusion_keywords:
                if excl in block_text:
                    return False
            return True
    return False
def extract_url(block):
    for line in block:
        if line.strip().startswith('http'):
            return line.strip()
    return None

matched_blocks = []
other_blocks = []
partial_blocks = []

with open(input_file, encoding='utf-8') as fin:
    buffer = []
    found_county = False
    for line in fin:
        if line.strip() == '':
            continue
        if line.startswith('---') or line.startswith('RAW JOB SEARCH') or line.startswith('total candidates'):
            continue
        if line.startswith('[NEW]') or line.startswith('[APPLIED]'):
            if buffer:
                # Check if block is in allowed counties
                block_text = ''.join(buffer)
                county_found = any(county.lower() in block_text.lower() for county in allowed_counties)
                if county_found:
                    # Fuzzy title match on first line
                    if fuzzy_title_match(buffer[0]):
                        matched_blocks.append(list(buffer))
                    else:
                        other_blocks.append(list(buffer))
                buffer = []
            buffer = [line]
        else:
            if buffer:
                buffer.append(line)
    # Last block
    if buffer:
        block_text = ''.join(buffer)
        county_found = any(county.lower() in block_text.lower() for county in allowed_counties)
        if county_found:
            if fuzzy_title_match(buffer[0]):
                matched_blocks.append(list(buffer))
            else:
                other_blocks.append(list(buffer))

# Find partial matches in other_blocks (not in matched_blocks)
for block in other_blocks:
    if partial_match_block(block):
        partial_blocks.append(block)

with open(output_file, 'w', encoding='utf-8') as fout:
    fout.write('=== [MATCHED: Title+Law/Org Keyword] ===\n')
    for block in matched_blocks:
        fout.write(''.join(block) + '\n')

with open(partial_output_file, 'w', encoding='utf-8') as fout:
    fout.write('=== [PARTIAL MATCH: Keyword Anywhere in Block] ===\n')
    for block in partial_blocks:
        fout.write(''.join(block) + '\n')


# --- Enhanced filter: Stockholm/Uppsala län AND fuzzy job title match ---

import re
from collections import OrderedDict

input_file = 'job-search-results-unfiltered.txt'
output_file = 'job-search-results-stockholm-uppsala-keywords.txt'

allowed_counties = ['Stockholms län', 'Uppsala län']
# List of job title keywords (lowercase, fuzzy match)
job_keywords = [
    # Original job title keywords
    'säkerhetsskyddsspecialist', 'säkerhetsskyddssamordnare', 'säkerhetsskyddshandläggare',
    'säkerhetskonsult', 'säkerhetsrådgivare', 'säkerhetskoordinator', 'säkerhetsansvarig',
    'säkerhetsstrateg', 'bevakningsansvarig', 'larmansvarig', 'skyddschef', 'övervakningsansvarig',
    'säkerhetssystemspecialist', 'beredskapssamordnare', 'beredskapsstrateg', 'beredskapshandläggare',
    'krisberedskapssamordnare', 'krishanteringssamordnare', 'registrator', 'säkerhetshandläggare administrativ',
    'säkerhetsanalytiker', 'riskanalytiker', 'säkerhetsutredare', 'konsult krisberedskap och civilt försvar',
    'projektsamordnare', 'security coordinator', 'security specialist', 'physical security specialist',
    'security consultant', 'crisis management coordinator', 'security advisor', 'protective security officer',
    'facility security officer', 'fso',
    # New legislation/defense/organization keywords
    'säkerhetsskyddslagen', 'säkerhetsprövning', 'skyddsklassificering', 'säkerhetsskyddsavtal',
    'totalförsvar', 'civilt försvar', 'säkerhetsskyddsanalys',
    'myndighet', 'försvaret', 'statlig', 'försvarsmakten', 'msb', 'polisen'
]

