using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Channels;
using GM102.App;
using GM102.Core;
using GM102.Protocol;
using Photino.NET;

// Usage: GM102WattMeter [--browser] [--no-window] [--http-port N]
//   default      opens the app in its own desktop window
//   --browser    serves the UI and opens it in the default web browser
//   --no-window  serves the UI only (prints the address); for testing and headless use
bool browser = args.Contains("--browser");
bool headless = args.Contains("--no-window");
int httpPort = 0;
int portArg = Array.IndexOf(args, "--http-port");
if (portArg >= 0 && portArg + 1 < args.Length) int.TryParse(args[portArg + 1], out httpPort);

var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions
{
    Args = [],
    ContentRootPath = AppContext.BaseDirectory,
    WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot"),
});
builder.WebHost.UseUrls($"http://127.0.0.1:{httpPort}");
builder.Logging.SetMinimumLevel(LogLevel.Warning);
builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJson.Default);
});
builder.Services.AddSingleton(AppSettings.Load());
builder.Services.AddSingleton<MeterService>();

var app = builder.Build();

// Only this machine's own UI may use the API: refuse other Host names (DNS
// rebinding) and require a custom header on writes (a web page on another site
// can't send one without a CORS preflight, which this server never allows).
app.Use(async (ctx, next) =>
{
    string host = ctx.Request.Host.Host;
    if (host is not ("127.0.0.1" or "localhost"))
    {
        ctx.Response.StatusCode = 403;
        return;
    }
    if (HttpMethods.IsPost(ctx.Request.Method) && !ctx.Request.Headers.ContainsKey("X-GM102"))
    {
        ctx.Response.StatusCode = 403;
        return;
    }
    await next();
});

app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");

api.MapGet("/ports", () => new PortList([.. SerialTransport.ListPorts(), SimulatedTransport.PortName]));

api.MapGet("/status", (MeterService meter) => ToDto(meter.Snapshot));

api.MapPost("/connect", async (ConnectRequest req, MeterService meter) =>
{
    if (string.IsNullOrWhiteSpace(req.Port)) return Results.BadRequest(new ApiError("Choose a port."));
    await meter.ConnectAsync(req.Port);
    return Results.Ok(ToDto(meter.Snapshot));
});

api.MapPost("/disconnect", async (MeterService meter) =>
{
    await meter.DisconnectAsync();
    return Results.Ok(ToDto(meter.Snapshot));
});

api.MapPost("/setting", async (SettingRequest req, MeterService meter) =>
{
    if (!Gm102Commands.TryBuild(req.Tag, req.Value, out var command))
        return Results.BadRequest(new ApiError($"{req.Tag}={req.Value} isn't a setting the meter accepts."));
    try
    {
        await meter.SendAsync(command);
        return Results.Ok(new SettingResult(command));
    }
    catch (Exception ex) when (ex is InvalidOperationException or IOException or TimeoutException)
    {
        return Results.Conflict(new ApiError(ex.Message));
    }
});

// Live readings as Server-Sent Events, at most 20 updates a second.
api.MapGet("/stream", async (HttpContext ctx, MeterService meter, CancellationToken ct) =>
{
    ctx.Response.Headers.ContentType = "text/event-stream";
    ctx.Response.Headers.CacheControl = "no-cache";
    var signal = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });
    void OnChanged(MeterSnapshot _) => signal.Writer.TryWrite(true);
    meter.Changed += OnChanged;
    try
    {
        signal.Writer.TryWrite(true);
        while (!ct.IsCancellationRequested)
        {
            // Wake on a change, or once a second so the UI sees a silent meter go stale.
            using (var tick = CancellationTokenSource.CreateLinkedTokenSource(ct))
            {
                tick.CancelAfter(TimeSpan.FromSeconds(1));
                try { await signal.Reader.WaitToReadAsync(tick.Token); }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
            }
            signal.Reader.TryRead(out _);
            var json = JsonSerializer.Serialize(ToDto(meter.Snapshot), AppJson.Default.StatusDto);
            await ctx.Response.WriteAsync($"data: {json}\n\n", ct);
            await ctx.Response.Body.FlushAsync(ct);
            await Task.Delay(50, ct);
        }
    }
    catch (OperationCanceledException) { }
    finally { meter.Changed -= OnChanged; }
});

await app.StartAsync();
string url = app.Urls.First();

// Reconnect to the port used last time, if it's still there.
var settings = app.Services.GetRequiredService<AppSettings>();
if (settings.LastPort is { } last &&
    (last == SimulatedTransport.PortName || SerialTransport.ListPorts().Contains(last)))
    await app.Services.GetRequiredService<MeterService>().ConnectAsync(last);

if (headless)
{
    Console.WriteLine($"GM102WattMeter UI at {url}");
    await app.WaitForShutdownAsync();
}
else if (browser)
{
    Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    Console.WriteLine($"GM102WattMeter UI at {url} (Ctrl+C to quit)");
    await app.WaitForShutdownAsync();
}
else
{
    try
    {
        var window = new PhotinoWindow()
            .SetLogVerbosity(0)
            .SetTitle("GM-102 SWR & Wattmeter")
            .SetUseOsDefaultSize(false)
            .SetSize(580, 560)
            .SetMinSize(360, 420)
            .Center()
            .Load(new Uri(url));
        string icon = Path.Combine(AppContext.BaseDirectory, "wwwroot", "icon.png");
        if (File.Exists(icon)) window.SetIconFile(icon);
        window.WaitForClose();
        await app.StopAsync();
    }
    catch (Exception ex) when (ex is ApplicationException or DllNotFoundException or TypeInitializationException)
    {
        // No usable web view (on Linux: libwebkit2gtk-4.1 missing). Use the browser instead.
        Console.Error.WriteLine($"Couldn't open the app window ({ex.InnerException?.Message ?? ex.Message}).");
        Console.Error.WriteLine("On Linux, install libwebkit2gtk-4.1-0 and libnotify4. Opening in your web browser instead.");
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { /* no browser either */ }
        Console.WriteLine($"GM102WattMeter UI at {url} (Ctrl+C to quit)");
        await app.WaitForShutdownAsync();
    }
}
await app.Services.GetRequiredService<MeterService>().DisposeAsync();

static StatusDto ToDto(MeterSnapshot s) => new(
    s.State, s.PortName, s.Error, s.FrameCount, s.LastFrameAt,
    s.Status is { } st ? new ReadingDto(
        st.ForwardWatts, st.ReflectedWatts, Math.Round(st.NetWatts, 1), Round(st.Swr, 2),
        Round(st.ReturnLossDb, 1), s.PeakForwardWatts,
        st.ForwardFullScaleWatts, st.ReflectedFullScaleWatts) : null,
    s.Status is { } c ? new MeterSettingsDto(
        (int)c.MeterType, (int)c.ForwardScale, (int)c.ReflectedScale, (int)c.AnalogReading,
        (int)c.PowerMode, (int)c.PeakHoldType, c.PeakHoldTimeoutMs, c.ScreenSaverSeconds,
        (int)c.ScreenSaverWake, (int)c.ScaleRange) : null);

static double? Round(double? v, int digits) => v is { } x ? Math.Round(x, digits) : null;

namespace GM102.App
{
    public sealed record PortList(IReadOnlyList<string> Ports);
    public sealed record ConnectRequest(string Port);
    public sealed record SettingRequest(string Tag, int Value);
    public sealed record SettingResult(string Sent);
    public sealed record ApiError(string Error);

    public sealed record ReadingDto(
        double Forward, double Reflected, double Net, double? Swr, double? ReturnLossDb,
        double? PeakForward, int ForwardFullScale, int ReflectedFullScale);

    /// <summary>Settings by tag, using the same values the /api/setting endpoint accepts.</summary>
    public sealed record MeterSettingsDto(
        [property: JsonPropertyName("MT")] int MT, [property: JsonPropertyName("SF")] int SF,
        [property: JsonPropertyName("SR")] int SR, [property: JsonPropertyName("PI")] int PI,
        [property: JsonPropertyName("PT")] int PT, [property: JsonPropertyName("HP")] int HP,
        [property: JsonPropertyName("HT")] int HT, [property: JsonPropertyName("SS")] int SS,
        [property: JsonPropertyName("DE")] int DE, [property: JsonPropertyName("MS")] int MS);

    public sealed record StatusDto(
        ConnectionState State, string? Port, string? Error, long Frames, DateTimeOffset? LastFrameAt,
        ReadingDto? Reading, MeterSettingsDto? Settings);

    [JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
        UseStringEnumConverter = true)]
    [JsonSerializable(typeof(StatusDto))]
    [JsonSerializable(typeof(PortList))]
    [JsonSerializable(typeof(ConnectRequest))]
    [JsonSerializable(typeof(SettingRequest))]
    [JsonSerializable(typeof(SettingResult))]
    [JsonSerializable(typeof(ApiError))]
    public sealed partial class AppJson : JsonSerializerContext;
}
