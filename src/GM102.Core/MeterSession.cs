using GM102.Protocol;

namespace GM102.Core;

public enum ConnectionState { Disconnected, Connecting, Connected, Stale, Error }

/// <summary>A snapshot of everything the UI shows.</summary>
public sealed record MeterSnapshot(
    ConnectionState State,
    string? PortName,
    Gm102Status? Status,
    double? PeakForwardWatts,
    DateTimeOffset? LastFrameAt,
    long FrameCount,
    string? Error,
    string? LastRawFrame = null,
    long DiscardedBytes = 0);

/// <summary>
/// Owns one connection to a GM-102: reads frames, keeps the latest status,
/// detects a silent meter, reconnects after errors, and sends setting commands.
/// </summary>
public sealed class MeterSession : IAsyncDisposable
{
    /// <summary>No frame for this long marks the reading stale.</summary>
    public static readonly TimeSpan StaleAfter = TimeSpan.FromSeconds(2);

    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(2);

    private readonly Func<IMeterTransport> _transportFactory;
    private readonly TimeProvider _time;
    private readonly TrafficLog _log;
    private readonly object _gate = new();
    private readonly CancellationTokenSource _cts = new();
    private readonly SemaphoreSlim _writeLock = new(1, 1);
    private IMeterTransport? _transport;
    private Task? _loop;
    private MeterSnapshot _snapshot;
    private double _peak;
    private DateTimeOffset _peakAt;

    /// <summary>How long the app's own peak readout holds before decaying to the live value.</summary>
    public TimeSpan PeakHold { get; set; } = TimeSpan.FromSeconds(2);

    /// <summary>Raised on every new frame and every state change. Called on a background thread.</summary>
    public event Action<MeterSnapshot>? Changed;

    public MeterSession(string portName, Func<IMeterTransport> transportFactory, TimeProvider? time = null, TrafficLog? log = null)
    {
        _transportFactory = transportFactory;
        _time = time ?? TimeProvider.System;
        _log = log ?? new TrafficLog(100);
        _snapshot = new MeterSnapshot(ConnectionState.Disconnected, portName, null, null, null, 0, null);
    }

    public MeterSnapshot Snapshot
    {
        get
        {
            lock (_gate)
            {
                // Report staleness lazily so callers polling the snapshot see it too.
                if (_snapshot.State == ConnectionState.Connected && _snapshot.LastFrameAt is { } at
                    && _time.GetUtcNow() - at > StaleAfter)
                    return _snapshot with { State = ConnectionState.Stale };
                return _snapshot;
            }
        }
    }

    public void Start() => _loop ??= Task.Run(() => RunAsync(_cts.Token));

    /// <summary>Sends a command built by <see cref="Gm102Commands"/>.</summary>
    public Task SendAsync(string command, CancellationToken ct = default) =>
        SendRawAsync(Gm102Commands.Encode(command), ct);

    /// <summary>Sends bytes as they are. Used by the Debug page.</summary>
    public async Task SendRawAsync(byte[] data, CancellationToken ct = default)
    {
        var transport = _transport ?? throw new InvalidOperationException("The meter isn't connected.");
        await _writeLock.WaitAsync(ct);
        try
        {
            await transport.WriteAsync(data, ct);
            _log.Tx(data);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _log.Error($"Send failed: {ex.Message}");
            throw;
        }
        finally { _writeLock.Release(); }
    }

    private async Task RunAsync(CancellationToken ct)
    {
        var buffer = new byte[512];
        while (!ct.IsCancellationRequested)
        {
            var reader = new Gm102FrameReader();
            IMeterTransport? transport = null;
            try
            {
                Update(s => s with { State = ConnectionState.Connecting, Error = null });
                transport = _transportFactory();
                _log.Info($"Opening {transport.Name}");
                await transport.OpenAsync(ct);
                _transport = transport;
                _log.Info($"Opened {transport.Name}");
                Update(s => s with { State = ConnectionState.Connected, PortName = transport.Name });

                using var staleTimer = new PeriodicTimer(TimeSpan.FromMilliseconds(500), _time);
                var staleTask = WatchStaleAsync(staleTimer, ct);

                while (!ct.IsCancellationRequested)
                {
                    int n = await transport.ReadAsync(buffer, ct);
                    if (n == 0) throw new IOException("The meter closed the connection.");
                    _log.Rx(buffer.AsSpan(0, n));
                    long discardedBefore = reader.DiscardedBytes;
                    var frames = reader.Push(buffer.AsSpan(0, n));
                    if (reader.DiscardedBytes > discardedBefore)
                        _log.Info($"Skipped {reader.DiscardedBytes - discardedBefore} byte(s) that weren't part of a status string");
                    foreach (var status in frames)
                        OnFrame(status, reader.LastFrame, reader.DiscardedBytes);
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _log.Error(ex.Message);
                Update(s => s with { State = ConnectionState.Error, Error = ex.Message });
            }
            finally
            {
                _transport = null;
                if (transport is not null)
                {
                    try { await transport.DisposeAsync(); } catch { /* already broken */ }
                }
            }

            try { await Task.Delay(RetryDelay, _time, ct); }
            catch (OperationCanceledException) { break; }
        }
        _log.Info("Disconnected");
        Update(s => s with { State = ConnectionState.Disconnected });
    }

    private async Task WatchStaleAsync(PeriodicTimer timer, CancellationToken ct)
    {
        var last = ConnectionState.Connected;
        try
        {
            while (await timer.WaitForNextTickAsync(ct))
            {
                var now = Snapshot.State;
                if (now != last && now is ConnectionState.Stale) Changed?.Invoke(Snapshot);
                last = now;
            }
        }
        catch (OperationCanceledException) { }
        catch (ObjectDisposedException) { }
    }

    private void OnFrame(Gm102Status status, string? raw, long discarded)
    {
        var now = _time.GetUtcNow();
        Update(s =>
        {
            if (status.ForwardWatts >= _peak || now - _peakAt > PeakHold)
            {
                _peak = status.ForwardWatts;
                _peakAt = now;
            }
            return s with
            {
                State = ConnectionState.Connected,
                Status = status,
                PeakForwardWatts = _peak,
                LastFrameAt = now,
                FrameCount = s.FrameCount + 1,
                Error = null,
                LastRawFrame = raw,
                DiscardedBytes = discarded,
            };
        });
    }

    private void Update(Func<MeterSnapshot, MeterSnapshot> change)
    {
        MeterSnapshot next;
        lock (_gate) { next = _snapshot = change(_snapshot); }
        Changed?.Invoke(next);
    }

    public async ValueTask DisposeAsync()
    {
        _cts.Cancel();
        if (_loop is not null)
        {
            try { await _loop; } catch { /* shutting down */ }
        }
        _cts.Dispose();
        _writeLock.Dispose();
    }
}
