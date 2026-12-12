using GM102.Core;
using GM102.Protocol;

namespace GM102.Protocol.Tests;

public class SessionTests
{
    [Fact]
    public async Task ConnectsToSimulatorAndAppliesSettings()
    {
        await using var session = new MeterSession(SimulatedTransport.PortName, () => new SimulatedTransport());
        session.Start();
        await WaitFor(() => session.Snapshot.FrameCount >= 2);
        Assert.Equal(ConnectionState.Connected, session.Snapshot.State);

        await session.SendAsync(Gm102Commands.ForwardScale(MeterScale.High));
        await WaitFor(() => session.Snapshot.Status?.ForwardScale == MeterScale.High);
    }

    [Fact]
    public async Task ReportsErrorWhenPortCantOpen()
    {
        await using var session = new MeterSession("COM99", () => new FailingTransport());
        session.Start();
        await WaitFor(() => session.Snapshot.State == ConnectionState.Error);
        Assert.Contains("no such port", session.Snapshot.Error);
    }

    private static async Task WaitFor(Func<bool> condition)
    {
        var until = DateTime.UtcNow.AddSeconds(5);
        while (!condition())
        {
            if (DateTime.UtcNow > until) throw new TimeoutException();
            await Task.Delay(20);
        }
    }

    private sealed class FailingTransport : IMeterTransport
    {
        public string Name => "COM99";
        public Task OpenAsync(CancellationToken ct) => throw new IOException("no such port");
        public ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct) => throw new NotSupportedException();
        public ValueTask WriteAsync(ReadOnlyMemory<byte> data, CancellationToken ct) => throw new NotSupportedException();
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
