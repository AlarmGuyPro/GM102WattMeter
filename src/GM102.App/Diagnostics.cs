using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using GM102.Core;

namespace GM102.App;

/// <summary>Builds the diagnostics zip: system info, ports, settings, status, traffic and app logs.</summary>
public static class Diagnostics
{
    public static string AppVersion =>
        typeof(Diagnostics).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0]
        ?? typeof(Diagnostics).Assembly.GetName().Version?.ToString() ?? "0.0.0";

    // One shared instance: each JsonSerializerOptions builds and keeps its own type cache.
    private static readonly JsonSerializerOptions Json = new()
    {
        WriteIndented = true,
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
    };

    public static string FileName() => $"GM102WattMeter-diagnostics-{DateTime.Now:yyyyMMdd-HHmmss}.zip";

    public static byte[] Build(object status, AppSettings settings, TrafficLog traffic, AppLog appLog, MemoryMonitor memory)
    {
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            Add(zip, "README.txt",
                "GM-102 Watt Meter diagnostics\n\n" +
                "system.txt    app version, OS and runtime\n" +
                "ports.json    serial ports and their USB details\n" +
                "status.json   the meter's last reading and settings\n" +
                "settings.json the app's saved settings\n" +
                "traffic.log   connection events and commands, then everything sent to and received from the meter (last 20000 lines, about 10 minutes)\n" +
                "app.log       the app's own messages\n" +
                "memory-history.csv  the app's memory use, sampled every 5 minutes (last two days, kept across restarts)\n" +
                "startup-error.log   present only if the app window ever failed to open\n");
            Add(zip, "system.txt",
                $"App version:   {AppVersion}\n" +
                $"Time (UTC):    {DateTimeOffset.UtcNow:O}\n" +
                $"OS:            {RuntimeInformation.OSDescription}\n" +
                $"Architecture:  {RuntimeInformation.OSArchitecture} (process {RuntimeInformation.ProcessArchitecture})\n" +
                $".NET:          {RuntimeInformation.FrameworkDescription}\n" +
                $"Runtime ID:    {RuntimeInformation.RuntimeIdentifier}\n");
            var json = Json;
            Add(zip, "ports.json", Safe(() => JsonSerializer.Serialize(PortScanner.List(), json)));
            Add(zip, "status.json", Safe(() => JsonSerializer.Serialize(status, json)));
            Add(zip, "settings.json", Safe(() => JsonSerializer.Serialize(settings, json)));
            Add(zip, "traffic.log", traffic.ToText());
            Add(zip, "app.log", appLog.ToText());
            Add(zip, "memory-history.csv", memory.ReadAll());
            if (File.Exists(StartupLog.FilePath)) Add(zip, "startup-error.log", Safe(() => File.ReadAllText(StartupLog.FilePath)));
        }
        return ms.ToArray();
    }

    /// <summary>Saves the zip to the user's Downloads folder (or home) and returns the path.</summary>
    public static string Save(byte[] zip)
    {
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string downloads = Path.Combine(home, "Downloads");
        string dir = Directory.Exists(downloads) ? downloads : home;
        string path = Path.Combine(dir, FileName());
        File.WriteAllBytes(path, zip);
        return path;
    }

    private static string Safe(Func<string> f)
    {
        try { return f(); } catch (Exception ex) { return $"(couldn't collect: {ex.Message})"; }
    }

    private static void Add(ZipArchive zip, string name, string text)
    {
        var entry = zip.CreateEntry(name, CompressionLevel.Optimal);
        using var w = new StreamWriter(entry.Open(), new UTF8Encoding(false));
        w.Write(text);
    }
}
