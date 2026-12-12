using System.IO.Ports;
using GM102.Core;

namespace GM102.App;

/// <summary>The GM-102's USB CDC serial port (ESP32-S3 USB Serial/JTAG).</summary>
public sealed class SerialTransport(string portName) : IMeterTransport
{
    private SerialPort? _port;

    public string Name => portName;

    public Task OpenAsync(CancellationToken ct)
    {
        // USB CDC ignores the baud rate; 115200 8N1 is set for adapters that don't.
        // DTR on and RTS off: some CDC devices only send while DTR is set, and on
        // the ESP32-S3 RTS on with DTR off resets the chip. Confirm on hardware.
        _port = new SerialPort(portName, 115200, Parity.None, 8, StopBits.One)
        {
            DtrEnable = true,
            RtsEnable = false,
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
