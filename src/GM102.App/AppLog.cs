using System.Collections.Concurrent;

namespace GM102.App;

/// <summary>Keeps the app's own log messages (warnings and up, plus our info) in memory for the diagnostics zip.</summary>
public sealed class AppLog : ILoggerProvider
{
    private readonly ConcurrentQueue<string> _lines = new();
    private const int Max = 2000;

    public void Add(string line)
    {
        _lines.Enqueue($"{DateTimeOffset.UtcNow:yyyy-MM-dd HH:mm:ss.fff}Z {line}");
        while (_lines.Count > Max) _lines.TryDequeue(out _);
    }

    public string ToText() => string.Join(Environment.NewLine, _lines);

    public ILogger CreateLogger(string categoryName) => new Logger(this, categoryName);

    public void Dispose() { }

    private sealed class Logger(AppLog owner, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel level) =>
            level >= LogLevel.Warning || (level >= LogLevel.Information && category.StartsWith("GM102", StringComparison.Ordinal));

        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> formatter)
        {
            if (!IsEnabled(level)) return;
            owner.Add($"{level,-11} {category}: {formatter(state, ex)}{(ex is null ? "" : Environment.NewLine + ex)}");
        }
    }
}
