using System.Text;

namespace GM102.Core;

public enum TrafficKind { Rx, Tx, Info, Error }

public sealed record TrafficEntry(long Seq, DateTimeOffset At, TrafficKind Kind, string Text, string? Hex);

/// <summary>
/// A bounded, thread-safe log of everything sent to and received from the meter,
/// plus connection events. Kept in memory only; shown on the Debug page and
/// written into the diagnostics zip.
/// </summary>
public sealed class TrafficLog(int capacity = 5000)
{
    private const int MaxBytesPerEntry = 512;
    private readonly LinkedList<TrafficEntry> _entries = new();
    private readonly object _gate = new();
    private long _seq;

    /// <summary>Off pauses recording of received data (events and sends are always kept).</summary>
    public bool RecordRx { get; set; } = true;

    /// <summary>Entries held now (never more than the capacity).</summary>
    public int Count { get { lock (_gate) return _entries.Count; } }

    public void Rx(ReadOnlySpan<byte> data)
    {
        if (RecordRx) Add(TrafficKind.Rx, data);
    }

    public void Tx(ReadOnlySpan<byte> data) => Add(TrafficKind.Tx, data);

    public void Info(string message) => Add(TrafficKind.Info, message, null);

    public void Error(string message) => Add(TrafficKind.Error, message, null);

    private void Add(TrafficKind kind, ReadOnlySpan<byte> data)
    {
        var slice = data.Length > MaxBytesPerEntry ? data[..MaxBytesPerEntry] : data;
        string suffix = data.Length > MaxBytesPerEntry ? $" …(+{data.Length - MaxBytesPerEntry} bytes)" : "";
        Add(kind, Escape(slice) + suffix, Convert.ToHexString(slice));
    }

    private void Add(TrafficKind kind, string text, string? hex)
    {
        lock (_gate)
        {
            _entries.AddLast(new TrafficEntry(++_seq, DateTimeOffset.UtcNow, kind, text, hex));
            while (_entries.Count > capacity) _entries.RemoveFirst();
        }
    }

    /// <summary>Entries newer than <paramref name="afterSeq"/>, oldest first.</summary>
    public IReadOnlyList<TrafficEntry> Since(long afterSeq, int max = 1000)
    {
        lock (_gate)
        {
            var list = _entries.Where(e => e.Seq > afterSeq).ToList();
            return list.Count > max ? list[^max..] : list;
        }
    }

    public void Clear()
    {
        lock (_gate) _entries.Clear();
    }

    /// <summary>Printable ASCII as-is; control bytes as \r, \n, or \xNN.</summary>
    public static string Escape(ReadOnlySpan<byte> data)
    {
        var sb = new StringBuilder(data.Length + 8);
        foreach (byte b in data)
        {
            switch (b)
            {
                case (byte)'\r': sb.Append("\\r"); break;
                case (byte)'\n': sb.Append("\\n"); break;
                case (byte)'\t': sb.Append("\\t"); break;
                case (byte)'\\': sb.Append("\\\\"); break;
                case >= 0x20 and <= 0x7E: sb.Append((char)b); break;
                default: sb.Append("\\x").Append(b.ToString("X2")); break;
            }
        }
        return sb.ToString();
    }

    public string ToText()
    {
        var sb = new StringBuilder();
        lock (_gate)
        {
            foreach (var e in _entries)
            {
                sb.Append(e.At.ToString("yyyy-MM-dd HH:mm:ss.fff")).Append("Z  ")
                  .Append(e.Kind.ToString().ToUpperInvariant().PadRight(5)).Append(' ').Append(e.Text);
                if (e.Hex is { Length: > 0 }) sb.Append("    [").Append(e.Hex).Append(']');
                sb.AppendLine();
            }
        }
        return sb.ToString();
    }
}
