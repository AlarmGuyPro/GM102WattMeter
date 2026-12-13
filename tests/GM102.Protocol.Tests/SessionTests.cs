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

public class TrafficLogTests
{
    private static byte[] B(string s) => System.Text.Encoding.ASCII.GetBytes(s);

    [Fact]
    public void Received_bytes_arriving_in_pieces_become_one_line_per_status_string()
    {
        var log = new TrafficLog();
        // A real meter's line arrives a few bytes per read (seen in a user's diagnostics).
        foreach (string piece in new[] { "P", "F", " ", "  0.0PR   0.1MT0", "SF1SR", "2PI0PT0HP1HT03S", "S03DE0", "M", "S0\r\n", "PF   1" })
            log.Rx(B(piece));
        var lines = log.Since(0);
        Assert.Single(lines);
        Assert.Equal(@"PF   0.0PR   0.1MT0SF1SR2PI0PT0HP1HT03SS03DE0MS0\r\n", lines[0].Text);
        Assert.Equal(TrafficKind.Rx, lines[0].Kind);
    }

    [Fact]
    public void A_sent_command_flushes_the_partial_received_line_first_so_order_is_kept()
    {
        var log = new TrafficLog();
        log.Rx(B("PF   1"));
        log.Tx(B("MT1"));
        var lines = log.Since(0);
        Assert.Equal(["PF   1", "MT1"], lines.Select(l => l.Text));
        Assert.Equal([TrafficKind.Rx, TrafficKind.Tx], lines.Select(l => l.Kind));
    }

    [Fact]
    public void The_log_is_bounded_and_events_outlive_the_received_data()
    {
        var log = new TrafficLog(capacity: 50, eventCapacity: 10);
        log.Info("Opened COM13");
        for (int i = 0; i < 500; i++) log.Rx(B($"line {i}\r\n"));
        Assert.Equal(50, log.Count);
        Assert.DoesNotContain(log.Since(0), l => l.Kind == TrafficKind.Info); // scrolled out of the main list
        string text = log.ToText();
        Assert.Contains("Opened COM13", text);                                 // ... but kept with the events
        Assert.Contains("line 499", text);
        Assert.DoesNotContain("line 100\\r", text);
    }

    [Fact]
    public void Since_returns_only_newer_lines_and_no_duplicates()
    {
        var log = new TrafficLog();
        for (int i = 0; i < 5; i++) log.Rx(B($"a{i}\n"));
        var first = log.Since(0);
        Assert.Equal(5, first.Count);
        log.Rx(B("b\n"));
        var next = log.Since(first[^1].Seq);
        Assert.Single(next);
        Assert.Equal(@"b\n", next[0].Text);
        Assert.Empty(log.Since(next[0].Seq));
    }

    [Fact]
    public void A_line_with_no_ending_is_cut_at_the_limit()
    {
        var log = new TrafficLog();
        log.Rx(new byte[300]);
        Assert.Equal(2, log.Since(0).Count); // two full 128-byte lines; the rest is still pending
    }

    [Fact]
    public void Nothing_is_recorded_while_receive_logging_is_off()
    {
        var log = new TrafficLog { RecordRx = false };
        log.Rx(B("PF\r\n"));
        Assert.Empty(log.Since(0));
    }
}
