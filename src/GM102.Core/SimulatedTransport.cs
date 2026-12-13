using System.Threading.Channels;
using GM102.Protocol;

namespace GM102.Core;

/// <summary>
/// A pretend GM-102 for working without hardware. It sends a status string every
/// 100 ms with a keyed/unkeyed power pattern, and applies setting commands like the
/// real meter so the UI round-trips.
/// </summary>
public sealed class SimulatedTransport : IMeterTransport
{
    public const string PortName = "Simulator";
    /// <summary>A second simulator whose transmissions step through good, caution and high SWR, for trying the alarm.</summary>
    public const string HighSwrPortName = "Simulator (high SWR)";

    public static bool IsSimulator(string port) => port is PortName or HighSwrPortName;

    private readonly bool _highSwr;
    // Bounded: if nothing reads, old frames are dropped instead of piling up.
    private readonly Channel<byte[]> _out = Channel.CreateBounded<byte[]>(
        new BoundedChannelOptions(64) { FullMode = BoundedChannelFullMode.DropOldest, SingleReader = true, SingleWriter = true });
    private readonly CancellationTokenSource _cts = new();
    private readonly object _gate = new();
    private readonly List<byte> _cmd = [];
    private Gm102Status _state = new(0, 0, MeterType.Needle, MeterScale.Mid, MeterScale.Low,
        AnalogReading.Forward, PowerMode.Normal, PeakHoldType.Hardware, 500, 0,
        ScreenSaverWake.TouchOrPower, ScaleRange.Standard);
    private byte[] _pending = [];
    private int _pendingPos;

    public SimulatedTransport(bool highSwr = false)
    {
        _highSwr = highSwr;
        if (highSwr) _state = _state with { ReflectedScale = MeterScale.Mid };
    }

    public string Name => _highSwr ? HighSwrPortName : PortName;

    public Task OpenAsync(CancellationToken ct)
    {
        _ = Task.Run(() => EmitAsync(_cts.Token), CancellationToken.None);
        return Task.CompletedTask;
    }

    public async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct)
    {
        if (_pendingPos >= _pending.Length)
        {
            _pending = await _out.Reader.ReadAsync(ct);
            _pendingPos = 0;
        }
        int n = Math.Min(buffer.Length, _pending.Length - _pendingPos);
        _pending.AsMemory(_pendingPos, n).CopyTo(buffer);
        _pendingPos += n;
        return n;
    }

    public ValueTask WriteAsync(ReadOnlyMemory<byte> data, CancellationToken ct)
    {
        lock (_gate)
        {
            foreach (byte b in data.Span)
            {
                if (b < 0x20) { _cmd.Clear(); continue; } // line endings end a command
                _cmd.Add(b);
                TryApply();
            }
        }
        return ValueTask.CompletedTask;
    }

    private void TryApply()
    {
        if (_cmd.Count < 3) return;
        string tag = $"{(char)_cmd[0]}{(char)_cmd[1]}";
        int width = tag is "HT" or "SS" ? 2 : 1;
        if (_cmd.Count < 2 + width) return;
        string value = new([.. _cmd.Skip(2).Take(width).Select(b => (char)b)]);
        _cmd.Clear();
        if (!int.TryParse(value, out int v)) return;

        _state = tag switch
        {
            "MT" when v <= 2 => _state with { MeterType = (MeterType)v },
            "SF" when v <= 2 => _state with { ForwardScale = (MeterScale)v },
            "SR" when v <= 2 => _state with { ReflectedScale = (MeterScale)v },
            "PI" when v <= 1 => _state with { AnalogReading = (AnalogReading)v },
            "PT" when v <= 1 => _state with { PowerMode = (PowerMode)v },
            "HP" when v <= 1 => _state with { PeakHoldType = (PeakHoldType)v },
            "HT" when v <= 19 => _state with { PeakHoldTimeoutMs = Gm102Codes.PeakHoldCodeToMs(v) },
            "SS" when v <= 15 => _state with { ScreenSaverSeconds = v },
            "DE" when v <= 1 => _state with { ScreenSaverWake = (ScreenSaverWake)v },
            _ => _state,
        };
    }

    private async Task EmitAsync(CancellationToken ct)
    {
        var rng = new Random(102);
        var started = DateTime.UtcNow;
        try
        {
            while (!ct.IsCancellationRequested)
            {
                double t = (DateTime.UtcNow - started).TotalSeconds;
                // 6 s cycle: 4 s keyed with SSB-like fluctuation, 2 s unkeyed.
                bool keyed = t % 6 < 4;
                double fwd = keyed ? Math.Max(0, 80 + 60 * Math.Sin(t * 7) * rng.NextDouble()) : 0;
                // Reflected fraction 0.035 is about 1.45:1. The high-SWR simulator steps each
                // transmission through 1.45, 2.7 and 3.4 to exercise the caution and high alarms.
                double fraction = _highSwr ? ((int)(t / 6) % 3) switch { 1 => 0.21, 2 => 0.30, _ => 0.035 } : 0.035;
                double refl = fwd * fraction;
                string frame;
                lock (_gate)
                {
                    _state = _state with { ForwardWatts = Math.Round(fwd, 1), ReflectedWatts = Math.Round(refl, 1) };
                    frame = Gm102Formatter.Format(_state) + "\r\n";
                }
                await _out.Writer.WriteAsync(System.Text.Encoding.ASCII.GetBytes(frame), ct);
                await Task.Delay(100, ct);
            }
        }
        catch (OperationCanceledException) { }
    }

    public ValueTask DisposeAsync()
    {
        _cts.Cancel();
        _out.Writer.TryComplete();
        _cts.Dispose();
        return ValueTask.CompletedTask;
    }
}
