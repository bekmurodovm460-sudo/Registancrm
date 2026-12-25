# Kuzatuv: ochilgan saytlar (brauzer tarixi), ishlatilgan dasturlar, yangi yuklangan fayllar.
# Klaviatura, parol, ekran surati va yozishmalar matni OLINMAYDI. Manzildagi ?... qismi tashlab yuboriladi.

# Windows 10/11 ichidagi SQLite (winsqlite3.dll) - qo'shimcha dastur kerak emas
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class MiniSql {
    const string L = "winsqlite3";
    [DllImport(L)] static extern int sqlite3_open_v2(byte[] f, out IntPtr db, int flags, IntPtr vfs);
    [DllImport(L)] static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int n, out IntPtr st, IntPtr tail);
    [DllImport(L)] static extern int sqlite3_step(IntPtr st);
    [DllImport(L)] static extern int sqlite3_column_count(IntPtr st);
    [DllImport(L)] static extern IntPtr sqlite3_column_text(IntPtr st, int i);
    [DllImport(L)] static extern int sqlite3_column_bytes(IntPtr st, int i);
    [DllImport(L)] static extern int sqlite3_finalize(IntPtr st);
    [DllImport(L)] static extern int sqlite3_close(IntPtr db);
    static byte[] U(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }
    public static List<string[]> Query(string file, string sql) {
        var rows = new List<string[]>(); IntPtr db, st;
        int rc = sqlite3_open_v2(U(file), out db, 2, IntPtr.Zero); // nusxa fayl: WAL uchun o'qish-yozish
        try {
            if (rc != 0) throw new Exception("sqlite open " + rc);
            rc = sqlite3_prepare_v2(db, U(sql), -1, out st, IntPtr.Zero);
            if (rc != 0) throw new Exception("sqlite prepare " + rc);
            while (sqlite3_step(st) == 100) {
                var row = new string[sqlite3_column_count(st)];
                for (int i = 0; i < row.Length; i++) {
                    IntPtr p = sqlite3_column_text(st, i);
                    var b = new byte[p == IntPtr.Zero ? 0 : sqlite3_column_bytes(st, i)];
                    if (b.Length > 0) Marshal.Copy(p, b, 0, b.Length);
                    row[i] = Encoding.UTF8.GetString(b);
                }
                rows.Add(row);
            }
            sqlite3_finalize(st);
        } finally { sqlite3_close(db); }
        return rows;
    }
}
'@

function New-Event($kind, $title, $detail, [DateTime]$at = [DateTime]::UtcNow) {
    $t = [string]$title; $d = [string]$detail
    @{ kind = $kind; title = $t.Substring(0, [Math]::Min(300, $t.Length)); detail = $d.Substring(0, [Math]::Min(500, $d.Length)); at = $at.ToString('o') }
}

function Get-HistoryFiles {
    $l = $env:LOCALAPPDATA; $r = $env:APPDATA
    $patterns = @(
        "$l\Google\Chrome\User Data\*\History", "$l\Microsoft\Edge\User Data\*\History",
        "$l\Yandex\YandexBrowser\User Data\*\History", "$l\BraveSoftware\Brave-Browser\User Data\*\History",
        "$r\Opera Software\*\History", "$r\Opera Software\*\*\History", "$r\Mozilla\Firefox\Profiles\*\places.sqlite")
    foreach ($p in $patterns) { Get-ChildItem -Path $p -File -ErrorAction SilentlyContinue | ForEach-Object FullName }
}

# $since: fayl -> oxirgi o'qilgan vaqt (brauzerning o'z birligida)
function Get-SiteEvents($since, $files) {
    foreach ($f in $files) {
        $ff = $f -like '*places.sqlite'
        $now = [DateTime]::UtcNow
        $epoch = if ($ff) { New-Object DateTime 1970, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc) } else { New-Object DateTime 1601, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc) }
        # Birinchi marta: eski tarix yuborilmaydi, faqat shu paytdan boshlab
        if (-not $since.ContainsKey($f)) { $since[$f] = [long](($now - $epoch).Ticks / 10); continue }
        $tmp = Join-Path ([IO.Path]::GetTempPath()) ('ra-' + [Guid]::NewGuid().ToString('N'))
        try {
            Copy-Item -LiteralPath $f $tmp
            if (Test-Path -LiteralPath "$f-wal") { Copy-Item -LiteralPath "$f-wal" "$tmp-wal" }
            $join = if ($ff) { 'moz_historyvisits v JOIN moz_places u ON u.id = v.place_id' } else { 'visits v JOIN urls u ON u.id = v.url' }
            $col = if ($ff) { 'v.visit_date' } else { 'v.visit_time' }
            $rows = [MiniSql]::Query($tmp, "SELECT u.url, u.title, $col FROM $join WHERE $col > $([long]$since[$f]) ORDER BY $col LIMIT 100")
            foreach ($row in $rows) {
                $since[$f] = [long]$row[2]
                if ($row[0] -notmatch '^https?://') { continue }
                New-Event 'site' $row[1] ($row[0] -replace '[?#].*$', '' -replace '^(https?://)[^/@]*@', '$1') $epoch.AddTicks([long]$row[2] * 10)
            }
        } catch { } finally { Remove-Item "$tmp*" -Force -ErrorAction SilentlyContinue }
    }
}

# Yangi ochilgan dasturlar (oynasi borlari)
$script:apps = @{}
function Get-AppEvents {
    $now = @{}
    Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object {
        $now[$_.ProcessName] = $true
        if (-not $script:apps.ContainsKey($_.ProcessName)) { New-Event 'app' $_.ProcessName $_.MainWindowTitle }
    }
    $script:apps = $now
}

# Downloads papkasidagi yangi fayllar (brauzer, Telegram va boshqalar)
function Get-DownloadEvents($state, $dir) {
    $from = if ($state.ContainsKey('downloads')) { [long]$state.downloads } else { [DateTime]::UtcNow.Ticks }
    $state.downloads = $from
    Get-ChildItem -LiteralPath $dir -File -Recurse -Depth 2 -ErrorAction SilentlyContinue |
        Where-Object { $_.CreationTimeUtc.Ticks -gt $from -and $_.Extension -notin '.crdownload', '.part', '.tmp' } |
        Sort-Object CreationTimeUtc | Select-Object -First 50 | ForEach-Object {
            $state.downloads = $_.CreationTimeUtc.Ticks
            New-Event 'download' $_.Name ('{0:N1} MB  {1}' -f ($_.Length / 1MB), $_.DirectoryName) $_.CreationTimeUtc
        }
}
