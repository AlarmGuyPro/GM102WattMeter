using System.Text.Json;
using GM102.Core;

namespace GM102.App;

/// <summary>Holds the one active meter session and remembers the last port.</summary>
public sealed class MeterService(AppSettings settings, TrafficLog traffic, ILogger<MeterService> log) : IAsyncDisposable
{
    private readonly SemaphoreSlim _lock = new(1, 1);
    private MeterSession? _session;

    public event Action<MeterSnapshot>? Changed;

    public MeterSnapshot Snapshot => _session?.Snapshot
        ?? new MeterSnapshot(ConnectionState.Disconnected, settings.LastPort, null, null, null, 0, null);

    public async Task ConnectAsync(string port)
    {
        await _lock.WaitAsync();
        try
        {
            await DisconnectCoreAsync();
            Func<IMeterTransport> factory = SimulatedTransport.IsSimulator(port)
                ? () => new SimulatedTransport(highSwr: port == SimulatedTransport.HighSwrPortName)
                : () => new SerialTransport(port);
            var session = new MeterSession(port, factory, log: traffic);
            session.Changed += s => Changed?.Invoke(s);
            _session = session;
            session.Start();
            settings.LastPort = port;
            settings.Save();
            log.LogInformation("Connecting to {Port}", port);
        }
        finally { _lock.Release(); }
    }

    public async Task DisconnectAsync()
    {
        await _lock.WaitAsync();
        try
        {
            await DisconnectCoreAsync();
            settings.LastPort = null;
            settings.Save();
            Changed?.Invoke(Snapshot);
        }
        finally { _lock.Release(); }
    }

    public Task SendAsync(string command) =>
        (_session ?? throw new InvalidOperationException("The meter isn't connected.")).SendAsync(command);

    public Task SendRawAsync(byte[] data) =>
        (_session ?? throw new InvalidOperationException("The meter isn't connected.")).SendRawAsync(data);

    /// <summary>The port in use, or null when disconnected.</summary>
    public string? ActivePort => _session?.Snapshot.PortName;

    private async Task DisconnectCoreAsync()
    {
        if (_session is null) return;
        await _session.DisposeAsync();
        _session = null;
    }

    public async ValueTask DisposeAsync()
    {
        await DisconnectCoreAsync();
        _lock.Dispose();
    }
}

/// <summary>Small settings file in the user's app-data folder.</summary>
public sealed class AppSettings
{
    private static readonly string Dir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "GM102WattMeter");
    private static readonly string File = Path.Combine(Dir, "settings.json");

    public string? LastPort { get; set; }

    /// <summary>The UI's display preferences, stored as the JSON the UI sent.</summary>
    public JsonElement? UiPrefs { get; set; }
    /// <summary>The app window's size when it was last closed.</summary>
    public int? WindowWidth { get; set; }
    public int? WindowHeight { get; set; }

    public static AppSettings Load()
    {
        try
        {
            if (System.IO.File.Exists(File))
                return JsonSerializer.Deserialize<AppSettings>(System.IO.File.ReadAllText(File)) ?? new();
        }
        catch { /* corrupt file: start fresh */ }
        return new();
    }

    private static readonly object SaveLock = new();

    public void Save()
    {
        lock (SaveLock) SaveCore();
    }

    private void SaveCore()
    {
        try
        {
            Directory.CreateDirectory(Dir);
            System.IO.File.WriteAllText(File, JsonSerializer.Serialize(this));
        }
        catch { /* read-only home: settings just aren't remembered */ }
    }
}
