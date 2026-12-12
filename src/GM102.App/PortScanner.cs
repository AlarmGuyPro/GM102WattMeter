using System.Diagnostics;
using System.IO.Ports;
using System.Runtime.Versioning;
using System.Text.RegularExpressions;
using GM102.Core;
using GM102.Protocol;

namespace GM102.App;

/// <summary>A serial port with whatever the OS tells us about the USB device behind it.</summary>
public sealed record PortInfo(
    string Name,
    string? Description,
    string? Manufacturer,
    string? Vid,
    string? Pid,
    string? SerialNumber,
    bool LikelyMeter);

/// <summary>Lists serial ports with USB details and can probe them for a GM-102.</summary>
public static partial class PortScanner
{
    /// <summary>Espressif's USB vendor id; the GM-102's ESP32-S3 uses its built-in USB Serial/JTAG (PID 1001).</summary>
    public const string EspressifVid = "303A";

    public static IReadOnlyList<PortInfo> List()
    {
        var names = SerialTransport.ListPorts();
        var details = OperatingSystem.IsWindows() ? WindowsDetails()
            : OperatingSystem.IsLinux() ? LinuxDetails(names)
            : OperatingSystem.IsMacOS() ? MacDetails()
            : new Dictionary<string, PortInfo>();

        var list = names.Select(n =>
        {
            if (details.TryGetValue(n, out var d)) return d;
            // macOS names the ESP32-S3 port after its serial number; usbmodem alone is only a hint.
            return new PortInfo(n, null, null, null, null, null, false);
        }).ToList();

        return [.. list.OrderByDescending(p => p.LikelyMeter).ThenBy(p => p.Name, StringComparer.OrdinalIgnoreCase)];
    }

    /// <summary>
    /// Opens each port for up to <paramref name="perPort"/> and returns the first one that
    /// sends a valid GM-102 status string. Ports already in use are skipped.
    /// </summary>
    public static async Task<(string? Port, List<string> Notes)> ProbeAsync(IEnumerable<string> ports, TimeSpan perPort, CancellationToken ct)
    {
        var notes = new List<string>();
        foreach (var port in ports)
        {
            ct.ThrowIfCancellationRequested();
            await using var t = new SerialTransport(port);
            try
            {
                await t.OpenAsync(ct);
            }
            catch (Exception ex)
            {
                notes.Add($"{port}: couldn't open ({ex.Message})");
                continue;
            }

            var reader = new Gm102FrameReader();
            var buffer = new byte[256];
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(perPort);
            long bytes = 0;
            try
            {
                while (true)
                {
                    int n = await t.ReadAsync(buffer, timeout.Token);
                    if (n == 0) break;
                    bytes += n;
                    if (reader.Push(buffer.AsSpan(0, n)).Count > 0)
                    {
                        notes.Add($"{port}: GM-102 found");
                        return (port, notes);
                    }
                }
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
            catch (Exception ex) { notes.Add($"{port}: read failed ({ex.Message})"); continue; }
            notes.Add(bytes == 0 ? $"{port}: no data" : $"{port}: {bytes} bytes, but no GM-102 status string");
        }
        return (null, notes);
    }

    private static PortInfo Make(string name, string? desc, string? mfr, string? vid, string? pid, string? serial)
    {
        vid = vid?.ToUpperInvariant();
        pid = pid?.ToUpperInvariant();
        return new PortInfo(name, desc, mfr, vid, pid, serial, vid == EspressifVid);
    }

    // Linux: /sys/class/tty/ttyACM0/device -> the USB interface; its parent has idVendor etc.
    private static Dictionary<string, PortInfo> LinuxDetails(IEnumerable<string> names)
    {
        var map = new Dictionary<string, PortInfo>();
        foreach (var name in names)
        {
            try
            {
                string dev = Path.Combine("/sys/class/tty", Path.GetFileName(name), "device");
                if (!Directory.Exists(dev)) continue;
                string? usb = new DirectoryInfo(dev).ResolveLinkTarget(true)?.FullName ?? dev;
                // Walk up to the USB device directory (the one with idVendor).
                var dir = new DirectoryInfo(usb);
                while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "idVendor"))) dir = dir.Parent;
                if (dir is null) continue;
                string? Read(string f) { var p = Path.Combine(dir.FullName, f); return File.Exists(p) ? File.ReadAllText(p).Trim() : null; }
                map[name] = Make(name, Read("product"), Read("manufacturer"), Read("idVendor"), Read("idProduct"), Read("serial"));
            }
            catch { /* permissions or odd sysfs layout: leave the port bare */ }
        }
        return map;
    }

    // macOS: ioreg lists USB devices with their callout device (/dev/cu.*).
    private static Dictionary<string, PortInfo> MacDetails()
    {
        var map = new Dictionary<string, PortInfo>();
        try
        {
            var psi = new ProcessStartInfo("ioreg", "-r -c IOUSBHostDevice -l -w 0") { RedirectStandardOutput = true, UseShellExecute = false };
            using var p = Process.Start(psi);
            if (p is null) return map;
            string text = p.StandardOutput.ReadToEnd();
            p.WaitForExit(3000);
            // Each top-level device block starts with "+-o"; within it, find the callout device.
            foreach (var block in text.Split("\n+-o "))
            {
                var callout = CalloutRegex().Match(block);
                if (!callout.Success) continue;
                string? Get(string key) { var m = Regex.Match(block, $"\"{Regex.Escape(key)}\" = \"?([^\"\\n]*)\"?"); return m.Success ? m.Groups[1].Value.Trim() : null; }
                string? vid = int.TryParse(Get("idVendor"), out int v) ? v.ToString("X4") : null;
                string? pid = int.TryParse(Get("idProduct"), out int pr) ? pr.ToString("X4") : null;
                string name = callout.Groups[1].Value;
                map[name] = Make(name, Get("USB Product Name"), Get("USB Vendor Name"), vid, pid, Get("USB Serial Number"));
            }
        }
        catch { /* ioreg missing or changed format */ }
        return map;
    }

    [GeneratedRegex("\"IOCalloutDevice\" = \"(/dev/cu\\.[^\"]+)\"")]
    private static partial Regex CalloutRegex();

    // Windows: HKLM\SYSTEM\CurrentControlSet\Enum\USB\VID_xxxx&PID_xxxx\<serial>\Device Parameters\PortName
    private static Dictionary<string, PortInfo> WindowsDetails()
    {
        var map = new Dictionary<string, PortInfo>();
        if (!OperatingSystem.IsWindows()) return map;
        try { ReadWindowsRegistry(map); } catch { /* registry access refused */ }
        return map;
    }

    [SupportedOSPlatform("windows")]
    private static void ReadWindowsRegistry(Dictionary<string, PortInfo> map)
    {
        using var usb = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Enum\USB");
        if (usb is null) return;
        foreach (var idName in usb.GetSubKeyNames())
        {
            var m = Regex.Match(idName, "VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})");
            if (!m.Success) continue;
            using var id = usb.OpenSubKey(idName);
            if (id is null) continue;
            foreach (var instName in id.GetSubKeyNames())
            {
                using var inst = id.OpenSubKey(instName);
                using var parms = inst?.OpenSubKey("Device Parameters");
                if (parms?.GetValue("PortName") is not string port) continue;
                string? desc = inst!.GetValue("FriendlyName") as string ?? inst.GetValue("DeviceDesc") as string;
                string? mfr = inst.GetValue("Mfg") as string;
                // DeviceDesc and Mfg look like "@usbser.inf,%...%;USB Serial Device"; keep the readable part.
                static string? Clean(string? s) => s is null ? null : s.Contains(';') ? s[(s.LastIndexOf(';') + 1)..] : s;
                map[port] = Make(port, Clean(desc), Clean(mfr), m.Groups[1].Value, m.Groups[2].Value, instName.Contains('&') ? null : instName);
            }
        }
    }
}
