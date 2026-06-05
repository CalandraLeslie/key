# Copy all jobs from the raw file to a new file (job-search-results-all.txt)
# Usage: python copy_all_jobs.py

input_file = 'job-search-results-all-raw.txt'
output_file = 'job-search-results-all.txt'

with open(input_file, encoding='utf-8') as infile:
    data = infile.read()

with open(output_file, 'w', encoding='utf-8') as outfile:
    outfile.write(data)

print(f"All jobs copied from {input_file} to {output_file}")
