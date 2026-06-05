#!/usr/bin/env python3
"""
Strictly filter job-search-results-unfiltered.txt to only include jobs from Stockholms län or Uppsala län.
Removes all other regions, keeps header and format. Outputs to job-search-results-unfiltered-strict.txt.
"""
import re

INFILE = 'job-search-results-unfiltered.txt'
OUTFILE = 'job-search-results-unfiltered-strict.txt'

# Acceptable region patterns (case-insensitive)
REGION_PATTERNS = [
    re.compile(r'\bStockholms? län\b', re.I),
    re.compile(r'\bUppsala län\b', re.I),
    re.compile(r'\bStockholm\b', re.I),
    re.compile(r'\bUppsala\b', re.I),
]

# Block start pattern
BLOCK_START = re.compile(r'^\[NEW\]')

with open(INFILE, encoding='utf-8') as fin, open(OUTFILE, 'w', encoding='utf-8') as fout:
    header = []
    block = []
    in_header = True
    for line in fin:
        if in_header:
            fout.write(line)
            if line.strip().startswith('['):
                in_header = False
                block.append(line)
            continue
        if BLOCK_START.match(line):
            # Process previous block
            if block:
                # Check if any line in block matches allowed region
                if any(any(pat.search(l) for pat in REGION_PATTERNS) for l in block):
                    for bline in block:
                        fout.write(bline)
            block = [line]
        else:
            block.append(line)
    # Last block
    if block:
        if any(any(pat.search(l) for pat in REGION_PATTERNS) for l in block):
            for bline in block:
                fout.write(bline)
print(f"Strict region filter complete. Output: {OUTFILE}")
