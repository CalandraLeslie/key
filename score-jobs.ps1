# Extract CV text from Template.pdf via Node.js
$scriptDir = 'c:\Users\calan\OneDrive\Dokument\Skrivbord\Search'
$cvTmpFile = [System.IO.Path]::GetTempFileName() + '.txt'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
& node "$scriptDir\extract-pdf.js" "Template.pdf" | Set-Content $cvTmpFile -Encoding UTF8
$cvText = (Get-Content $cvTmpFile -Raw -Encoding UTF8)
Remove-Item $cvTmpFile -ErrorAction SilentlyContinue
if (-not $cvText) { Write-Error "Failed to extract CV text from Template.pdf"; exit 1 }
$cvText = $cvText.ToLowerInvariant()
Write-Host "CV text extracted: $($cvText.Length) chars`n"

# Job titles list
$jobs = @(
    "2Secure — Underkonsulter inom säkerhetsskydd",
    "4C Strategies — Seniorkonsult krishantering och civilt försvar",
    "4C Strategies — Specialist säkerhetsskydd",
    "AFRY — Teamledare inom säkerhetsskydd",
    "Agiremus — Säkerhetssamordnare verksamhets- och säkerhetsskydd",
    "Agiremus — Säkerhetsspecialister",
    "Apoteket AB — Beredskapsansvarig",
    "Avaron AB — Säkerhetsspecialist inom säkerhetsskydd",
    "AWEXIA/Peab — Kontinuitetsspecialist",
    "Bemannia — Beredskaps- och säkerhetschef",
    "Bravura/Saint-Gobain — Security Officer",
    "Centio Consulting Group — Säkerhetssamordnare verksamhetsskydd och säkerhetsskydd",
    "Centio Consulting Group — Säkerhetsskyddschef (intern, deltid)",
    "Centio Consulting Group — Säkerhetsspecialist inom säkerhetsskydd och verksamhetsskydd",
    "Centio — Säkerhetsskyddssamordnare",
    "Combitech — Konsult krisberedskap och civilt försvar",
    "Combitech — Säkerhetskonsult inriktning fysiskt skydd",
    "Cramo — QSE Developer/KMA-samordnare"
)

# Scoring buckets
$buckets = [ordered]@{
    'direct-match' = @('säkerhet', 'security', 'skydd', 'fysisk', 'säkerhetsskydd', 'beredskap', 'krishantering')
    'role-match' = @('samordnare', 'specialist', 'chef', 'handläggare', 'konsult', 'officer', 'ledare', 'koordinator')
    'sector' = @('totalförsvar', 'nato', 'försvar', 'civilt', 'kris', 'risk', 'kontinuitet', 'sårbarhet')
}

$results = @()
# Stopwords to exclude from title word scoring
$stopwords = @('till','inom','och','för','med','vid','som','från','till','samt','eller','inte','efter','under','över','alla','utan')

foreach ($job in $jobs) {
    $jobLower = $job.ToLowerInvariant()
    $hits = @()

    # 1) Bucket score: security-relevant terms found in title (0-22 pts)
    $bucketHits = 0
    foreach ($bucket in $buckets.GetEnumerator()) {
        foreach ($term in $bucket.Value) {
            if ($jobLower.Contains($term)) {
                $bucketHits++
                $hits += $term
            }
        }
    }

    # 2) CV word score: meaningful title words that appear in CV text
    $titleWords = ($jobLower -split '[\s\u2014\-/,()]+') |
        Where-Object { $_.Length -ge 4 -and $_ -notin $stopwords -and $_ -match '[a-zåäö]' }
    $totalTitleWords = $titleWords.Count
    $cvMatches = $titleWords | Where-Object { $cvText.Contains($_) }
    $cvMatchCount = ($cvMatches | Measure-Object).Count

    # CV coverage: what % of the job's meaningful words appear in the CV
    $cvPct = if ($totalTitleWords -gt 0) { [math]::Round($cvMatchCount / $totalTitleWords * 100) } else { 0 }

    # Bucket bonus: each bucket hit adds 5pts to the CV score (capped at 100)
    $score = [math]::Min(100, $cvPct + ($bucketHits * 5))

    if ($cvMatchCount -gt 0) { $hits += ($cvMatches | ForEach-Object { "CV:$_" }) }

    # Keep 70%+ matches
    if ($score -ge 70) {
        $results += [pscustomobject]@{
            Job     = $job
            Score   = $score
            CVPct   = $cvPct
            BktHits = $bucketHits
            Matches = ($hits -join ', ')
        }
    }
}

# Output results
$results | Sort-Object -Property Score -Descending | Format-Table Score, CVPct, BktHits, Job, Matches -AutoSize | Out-String -Width 220
"Total matches >= 70%: $($results.Count)"
$results | Sort-Object Score -Descending | ForEach-Object { "[$($_.Score)%] $($_.Job)" }
