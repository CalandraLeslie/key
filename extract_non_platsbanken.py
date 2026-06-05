# Extract jobs NOT from Platsbanken from the raw job file
# Usage: python extract_non_platsbanken.py

input_file = 'job-search-results-all-raw.txt'
output_file = 'job-search-results-non-platsbanken.txt'

with open(input_file, encoding='utf-8') as infile:
    lines = infile.readlines()

results = []
current_entry = []
platsbanken_found = False

for line in lines:
    if line.startswith('[NEW]'):
        if current_entry and not platsbanken_found:
            results.extend(current_entry)
        current_entry = [line]
        platsbanken_found = False
    else:
        current_entry.append(line)
        if 'Källa: Platsbanken' in line:
            platsbanken_found = True

# Add the last entry if needed
if current_entry and not platsbanken_found:
    results.extend(current_entry)

with open(output_file, 'w', encoding='utf-8') as outfile:
    outfile.writelines(results)

print(f"Done! Jobs NOT from Platsbanken written to {output_file}")
