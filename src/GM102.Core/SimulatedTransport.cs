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

    private readonly Channel<byte[]> _out = Channel.CreateUnbounded<byte[]>();
    private readonly CancellationTokenSource _cts = new();
    private readonly object _gate = new();
    private readonly List<byte> _cmd = [];
    private Gm102Status _state = new(0, 0, MeterType.Needle, MeterScale.Mid, MeterScale.Low,
        AnalogReading.Forward, PowerMode.Normal, PeakHoldType.Hardware, 500, 0,
        ScreenSaverWake.TouchOrPower, ScaleRange.Standard);
    private byte[] _pending = [];
    private int _pendingPos;

    public string Name => PortName;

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
                double refl = fwd * 0.035; // about 1.45:1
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
