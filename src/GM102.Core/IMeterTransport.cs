namespace GM102.Core;

/// <summary>
/// A byte pipe to the meter. The standalone app implements it with
/// System.IO.Ports; the Zeus plugin will supply its own.
/// </summary>
public interface IMeterTransport : IAsyncDisposable
{
    /// <summary>Human-readable name shown in the UI, e.g. "COM5" or "Simulator".</summary>
    string Name { get; }

    Task OpenAsync(CancellationToken ct);

    /// <summary>Reads at least one byte, or returns 0 when the port has closed.</summary>
    ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct);

    ValueTask WriteAsync(ReadOnlyMemory<byte> data, CancellationToken ct);
}
