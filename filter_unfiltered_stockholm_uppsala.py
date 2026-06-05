# Filter unfiltered results for only Stockholm and Uppsala län (no keyword filtering)
input_file = 'job-search-results-unfiltered.txt'
output_file = 'job-search-results-unfiltered-stockholm-uppsala.txt'

allowed_counties = ['Stockholms län', 'Uppsala län']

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
                if county_found:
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
        if county_found:
            fout.write(''.join(buffer) + '\n')
print('Done. Filtered unfiltered jobs written to', output_file)
