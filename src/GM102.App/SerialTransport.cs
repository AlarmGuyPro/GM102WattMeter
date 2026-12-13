using System.IO.Ports;
using GM102.Core;

namespace GM102.App;

/// <summary>The GM-102's USB CDC serial port (ESP32-S3 USB CDC).</summary>
public sealed class SerialTransport(string portName) : IMeterTransport
{
    private SerialPort? _port;

    public string Name => portName;

    public Task OpenAsync(CancellationToken ct)
    {
        // USB CDC ignores the baud rate; 115200 8N1 is set for adapters that don't.
        // DTR and RTS are both on, and that matters. The meter's board (ESP32-S3, Arduino USB CDC)
        // restarts into its firmware loader when it sees the line sequence esptool uses:
        // RTS only, both, DTR only, neither. Opening on Windows with DTR on and RTS off walks
        // exactly those steps (the driver starts with RTS on, .NET raises DTR, then drops RTS),
        // and closing the port sends the last one, so the meter fell off USB until a power cycle.
        // With RTS left on the sequence can't complete. Never open this port at 1200 baud either:
        // that is the same board's other "enter the loader" signal.
        _port = new SerialPort(portName, 115200, Parity.None, 8, StopBits.One)
        {
            DtrEnable = true,
            RtsEnable = true,
            Handshake = Handshake.None,
            ReadTimeout = SerialPort.InfiniteTimeout,
            WriteTimeout = 1000,
        };
        _port.Open();
        return Task.CompletedTask;
    }

    public async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct)
    {
        var port = _port ?? throw new InvalidOperationException("Port not open.");
        return await port.BaseStream.ReadAsync(buffer, ct);
    }

    public async ValueTask WriteAsync(ReadOnlyMemory<byte> data, CancellationToken ct)
    {
        var port = _port ?? throw new InvalidOperationException("Port not open.");
        await port.BaseStream.WriteAsync(data, ct);
        await port.BaseStream.FlushAsync(ct);
    }

    public ValueTask DisposeAsync()
    {
        // Drop DTR before RTS so the close can never look like the loader sequence either.
        try { if (_port is { IsOpen: true }) { _port.DtrEnable = false; _port.RtsEnable = false; } } catch { /* unplugged */ }
        try { _port?.Close(); } catch { /* unplugged */ }
        _port?.Dispose();
        _port = null;
        return ValueTask.CompletedTask;
    }

    /// <summary>Serial ports on this machine, best guesses for the meter first.</summary>
    public static IReadOnlyList<string> ListPorts()
    {
        var ports = SerialPort.GetPortNames().Distinct();
        if (!OperatingSystem.IsWindows())
        {
            // Linux lists every /dev/ttyS*; the meter is ttyACM* (Linux) or cu.usbmodem* (macOS).
            ports = ports.Where(p => p.Contains("ACM") || p.Contains("USB") || p.Contains("usbmodem")
                                     || p.Contains("usbserial"));
            if (OperatingSystem.IsMacOS()) ports = ports.Where(p => p.StartsWith("/dev/cu."));
        }
        return [.. ports.OrderBy(p => p.Length).ThenBy(p => p, StringComparer.OrdinalIgnoreCase)];
    }
}
