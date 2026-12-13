using System.Text;

namespace GM102.Core;

public enum TrafficKind { Rx, Tx, Info, Error }

/// <summary>One line of the traffic log, as shown and exported.</summary>
public sealed record TrafficEntry(long Seq, DateTimeOffset At, TrafficKind Kind, string Text, string? Hex);

/// <summary>
/// A bounded, in-memory record of what was sent to and received from the meter.
/// Nothing is written to disk, and old lines fall off the end, so it cannot grow.
///
/// Received data is logged one line per status string, not one line per read:
/// Windows hands the bytes over a few at a time (a real meter's 50-byte line
/// arrives as about ten reads), which would fill the log in seconds.
///
/// Connection events, sent commands and errors are also kept in a second, small
/// list, so they are still there after hours of received data have scrolled by.
/// </summary>
public sealed class TrafficLog(int capacity = 20000, int eventCapacity = 500)
{
    /// <summary>A received line is cut here if no line ending arrives.</summary>
    private const int MaxLineBytes = 128;
    /// <summary>Received bytes with no line ending are logged after waiting this long.</summary>
    private static readonly TimeSpan PartialLineAge = TimeSpan.FromMilliseconds(250);

    private readonly record struct Item(long Seq, DateTimeOffset At, TrafficKind Kind, byte[]? Data, string? Message);

    private readonly Queue<Item> _entries = new();
    private readonly Queue<Item> _events = new();
    private readonly object _gate = new();
    private readonly List<byte> _rxLine = new(MaxLineBytes);
    private DateTimeOffset _rxLineStarted;
    private long _seq;

    /// <summary>Received data is logged only while this is on (the Debug page can switch it off).</summary>
    public bool RecordRx { get; set; } = true;

    /// <summary>Lines held now (never more than the capacity).</summary>
    public int Count { get { lock (_gate) return _entries.Count; } }

    public void Rx(ReadOnlySpan<byte> data)
    {
        if (!RecordRx) return;
        lock (_gate)
        {
            foreach (byte b in data)
            {
                if (_rxLine.Count == 0) _rxLineStarted = DateTimeOffset.UtcNow;
                _rxLine.Add(b);
                if (b == (byte)'\n' || _rxLine.Count >= MaxLineBytes) FlushRx();
            }
        }
    }

    public void Tx(ReadOnlySpan<byte> data)
    {
        byte[] copy = data.Length > MaxLineBytes ? data[..MaxLineBytes].ToArray() : data.ToArray();
        lock (_gate) { FlushRx(); Add(new Item(++_seq, DateTimeOffset.UtcNow, TrafficKind.Tx, copy, null), isEvent: true); }
    }

    public void Info(string message) => AddMessage(TrafficKind.Info, message);

    public void Error(string message) => AddMessage(TrafficKind.Error, message);

    private void AddMessage(TrafficKind kind, string message)
    {
        lock (_gate) { FlushRx(); Add(new Item(++_seq, DateTimeOffset.UtcNow, kind, null, message), isEvent: true); }
    }

    /// <summary>Turns the received bytes collected so far into a log line. Call with the lock held.</summary>
    private void FlushRx()
    {
        if (_rxLine.Count == 0) return;
        Add(new Item(++_seq, _rxLineStarted, TrafficKind.Rx, [.. _rxLine], null), isEvent: false);
        _rxLine.Clear();
    }

    private void FlushStaleRx()
    {
        if (_rxLine.Count > 0 && DateTimeOffset.UtcNow - _rxLineStarted > PartialLineAge) FlushRx();
    }

    private void Add(Item item, bool isEvent)
    {
        _entries.Enqueue(item);
        while (_entries.Count > capacity) _entries.Dequeue();
        if (!isEvent) return;
        _events.Enqueue(item);
        while (_events.Count > eventCapacity) _events.Dequeue();
    }

    private static TrafficEntry ToEntry(Item i) => i.Data is { } d
        ? new TrafficEntry(i.Seq, i.At, i.Kind, Escape(d), Convert.ToHexString(d))
        : new TrafficEntry(i.Seq, i.At, i.Kind, i.Message ?? "", null);

    /// <summary>Lines newer than <paramref name="afterSeq"/>, oldest first, at most <paramref name="max"/> (the newest ones).</summary>
    public IReadOnlyList<TrafficEntry> Since(long afterSeq, int max = 1000)
    {
        lock (_gate)
        {
            FlushStaleRx();
            // Sequence numbers are consecutive, so the new lines are a known number at the end.
            long newest = _seq;
            int take = (int)Math.Min(Math.Min(max, _entries.Count), Math.Max(0, newest - afterSeq));
            if (take == 0) return [];
            var list = new List<TrafficEntry>(take);
            foreach (var item in _entries.Skip(_entries.Count - take))
                if (item.Seq > afterSeq) list.Add(ToEntry(item));
            return list;
        }
    }

    public void Clear()
    {
        lock (_gate) { _entries.Clear(); _events.Clear(); _rxLine.Clear(); }
    }

    /// <summary>Printable form of raw bytes: control and non-ASCII bytes become \r, \n, \xHH.</summary>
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

    /// <summary>The whole log as text, for the diagnostics zip: the kept events first, then every line.</summary>
    public string ToText()
    {
        var sb = new StringBuilder();
        lock (_gate)
        {
            FlushStaleRx();
            sb.AppendLine($"== Connection events, commands sent and errors (last {eventCapacity}) ==");
            foreach (var e in _events) Write(sb, e, hex: true);
            sb.AppendLine();
            sb.AppendLine($"== All traffic (last {capacity} lines) ==");
            foreach (var e in _entries) Write(sb, e, hex: false);
        }
        return sb.ToString();
    }

    private static void Write(StringBuilder sb, Item i, bool hex)
    {
        var e = ToEntry(i);
        sb.Append(e.At.ToString("yyyy-MM-dd HH:mm:ss.fff")).Append("Z  ")
          .Append(e.Kind.ToString().ToUpperInvariant().PadRight(5)).Append(' ').Append(e.Text);
        // Hex only for what was sent: received lines are plain text and the escapes already show their endings.
        if (hex && e.Hex is { Length: > 0 }) sb.Append("    [").Append(e.Hex).Append(']');
        sb.AppendLine();
    }
}
