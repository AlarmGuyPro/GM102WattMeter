using System.Diagnostics;
using System.Globalization;
using System.Text;

namespace GM102.App;

/// <summary>What the UI reports about its own page, for spotting leaks in the web view.</summary>
public sealed record UiStats(double? JsHeapMb, int DomNodes, double UptimeMinutes);

/// <summary>
/// Records the app's memory use every few minutes so a slow leak shows up over
/// a long run. Samples are appended to memory-history.csv in the settings
/// folder (so they survive a crash or restart) and go into the diagnostics zip.
/// The file prunes itself: samples older than two days are dropped.
/// </summary>
public sealed class MemoryMonitor : IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);
    /// <summary>Samples older than this are dropped from the history file.</summary>
    public static readonly TimeSpan Keep = TimeSpan.FromDays(2);
    private const long MaxFileBytes = 256 * 1024; // backstop; two days of samples is about 60 KB
    private const string Header =
        "time_utc,uptime_hours,working_set_mb,private_mb,managed_heap_mb,gc_gen0,gc_gen1,gc_gen2,threads,handles,ui_js_heap_mb,ui_dom_nodes,ui_uptime_min,traffic_entries,frames";

    private readonly string _path = Path.Combine(AppPaths.DataFolder, "memory-history.csv");
    private readonly Lock _gate = new();
    private readonly Func<(int TrafficEntries, long Frames)> _counters;
    private readonly ILogger _log;
    private readonly Timer _timer;
    private readonly Timer _tidy;
    private int _tidyRuns;
    private readonly DateTimeOffset _started = DateTimeOffset.UtcNow;
    private UiStats? _ui;
    private int _samples;

    public MemoryMonitor(Func<(int TrafficEntries, long Frames)> counters, ILogger<MemoryMonitor> log)
    {
        _counters = counters;
        _log = log;
        // First sample after a minute (startup has settled), then every Interval.
        _timer = new Timer(_ => Sample(), null, TimeSpan.FromMinutes(1), Interval);
        _tidy = new Timer(_ => Tidy(), null, TidyInterval, TidyInterval);
    }

    public static readonly TimeSpan TidyInterval = TimeSpan.FromMinutes(1);

    /// <summary>
    /// Runs a small garbage collection every minute, and a full one every hour.
    /// The app allocates only a few megabytes a minute, so left to itself the
    /// runtime goes an hour or more between collections and the process's
    /// memory climbs by hundreds of megabytes in the meantime (measured in soak
    /// tests). Collecting this little this often takes a few milliseconds and
    /// keeps memory flat over days.
    /// </summary>
    private void Tidy()
    {
        bool full = Interlocked.Increment(ref _tidyRuns) % 60 == 0;
        GC.Collect(full ? GC.MaxGeneration : 1, GCCollectionMode.Forced, blocking: false, compacting: false);
    }

    public string FilePath => _path;

    public void ReportUi(UiStats stats) { lock (_gate) _ui = stats; }

    /// <summary>Takes one sample now and appends it to the history file.</summary>
    public void Sample()
    {
        try
        {
            string line = Line();
            lock (_gate)
            {
                Directory.CreateDirectory(AppPaths.DataFolder);
                bool fresh = !File.Exists(_path);
                // Prune at the first sample and then hourly.
                if (!fresh && _samples++ % 12 == 0) Prune(DateTimeOffset.UtcNow - Keep);
                fresh = !File.Exists(_path);
                File.AppendAllText(_path, (fresh ? Header + "\n" : "") + line + "\n");
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            _log.LogWarning("Couldn't record memory use: {Message}", ex.Message);
        }
    }

    /// <summary>The whole history, ending with a sample taken now.</summary>
    public string ReadAll()
    {
        Sample();
        lock (_gate)
        {
            try { return File.ReadAllText(_path); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return $"(couldn't read: {ex.Message})"; }
        }
    }

    private string Line()
    {
        using var p = Process.GetCurrentProcess();
        p.Refresh();
        UiStats? ui;
        lock (_gate) ui = _ui;
        var (traffic, frames) = _counters();
        const double Mb = 1024 * 1024;
        string F(double v) => v.ToString("0.0", CultureInfo.InvariantCulture);
        return string.Join(',',
            DateTimeOffset.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture),
            ((DateTimeOffset.UtcNow - _started).TotalHours).ToString("0.00", CultureInfo.InvariantCulture),
            F(p.WorkingSet64 / Mb),
            F(p.PrivateMemorySize64 / Mb),
            F(GC.GetTotalMemory(false) / Mb),
            GC.CollectionCount(0), GC.CollectionCount(1), GC.CollectionCount(2),
            p.Threads.Count,
            OperatingSystem.IsWindows() ? p.HandleCount : 0,
            ui?.JsHeapMb is { } h ? F(h) : "",
            ui?.DomNodes.ToString(CultureInfo.InvariantCulture) ?? "",
            ui is null ? "" : F(ui.UptimeMinutes),
            traffic, frames);
    }

    /// <summary>
    /// Drops samples older than <paramref name="cutoff"/> (and, as a backstop, the
    /// older half if the file is still too big). Call with the lock held.
    /// </summary>
    private void Prune(DateTimeOffset cutoff)
    {
        string[] lines = File.ReadAllLines(_path);
        var kept = lines.Skip(1).Where(l =>
            DateTimeOffset.TryParse(l.AsSpan(0, Math.Max(0, l.IndexOf(','))), CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal, out var at) && at >= cutoff).ToList();
        if (new FileInfo(_path).Length > MaxFileBytes) kept = kept.Skip(kept.Count / 2).ToList();
        if (kept.Count == lines.Length - 1 && lines.Length > 0 && lines[0] == Header) return;
        var sb = new StringBuilder(Header).Append('\n');
        foreach (string l in kept) sb.Append(l).Append('\n');
        File.WriteAllText(_path, sb.ToString());
    }

    public void Dispose() { _timer.Dispose(); _tidy.Dispose(); }
}
