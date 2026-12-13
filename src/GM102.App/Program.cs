using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Channels;
using GM102.App;
using GM102.Core;
using GM102.Protocol;
using Photino.NET;

internal static class Program
{
    // The window must be created on the process's main thread, and on Windows that
    // thread must be STA for WebView2. So Main is synchronous: an async Main would
    // continue on a thread-pool thread after its first await and show a blank window.
    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            StartupLog.Prune();
            Run(args);
            return 0;
        }
        catch (Exception ex)
        {
            StartupLog.Write(ex);
            throw;
        }
    }

    private static int uiConnections;
    /// <summary>The app window, once it exists; null in browser and headless modes.</summary>
    private static volatile PhotinoWindow? window;
    // Small enough for the compact strip (forward power and SWR only).
    private const int MinWindowWidth = 240;
    private const int MinWindowHeight = 120;

    private static bool windowIconSet;
    private static readonly Lock TrayGate = new();
    [System.Runtime.Versioning.SupportedOSPlatform("windows")]
    private static WindowsTray? tray;
    private static Timer? trayTip;

    private static WindowStateDto WindowState()
    {
        if (window is not { } w) return new(false, false, false, null);
        if (!OperatingSystem.IsWindows()) return new(true, true, false, null);
        IntPtr h = w.WindowHandle;
        return new(true, WindowsShell.IsVisible(h), tray is { Active: true }, WindowsShell.HasWindowIcon(h) && windowIconSet);
    }

    /// <summary>Adds or removes the tray icon. Its tooltip follows the reading.</summary>
    [System.Runtime.Versioning.SupportedOSPlatform("windows")]
    private static void SetTray(bool on, MeterService meter)
    {
        lock (TrayGate)
        {
            if (on && tray is null && window is { } w)
            {
                tray = new WindowsTray(
                    show: () => WindowsShell.ShowAndFocus(w.WindowHandle),
                    exit: () => { try { w.Invoke(w.Close); } catch (Exception) { /* already closing */ } });
                trayTip = new Timer(_ => tray?.SetTooltip(TrayText(meter.Snapshot)), null, TimeSpan.Zero, TimeSpan.FromSeconds(2));
            }
            else if (!on && tray is not null)
            {
                trayTip?.Dispose();
                trayTip = null;
                // Never leave the window hidden with no icon to bring it back.
                if (window is { } open) WindowsShell.ShowAndFocus(open.WindowHandle);
                tray.Dispose();
                tray = null;
            }
        }
    }

    private static string TrayText(MeterSnapshot s) => s.State switch
    {
        ConnectionState.Connected when s.Status is { } st =>
            $"GM-102  {st.ForwardWatts:0.#} W" + (st.Swr is { } swr ? $"  SWR {swr:0.00}" : ""),
        ConnectionState.Disconnected => "GM-102 Watt Meter: Not Connected",
        _ => $"GM-102 Watt Meter: {s.State}",
    };

    private static void Run(string[] args)
    {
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
        builder.Logging.SetMinimumLevel(LogLevel.Information);
        builder.Logging.AddFilter<Microsoft.Extensions.Logging.Console.ConsoleLoggerProvider>(level => level >= LogLevel.Warning);
        builder.Services.ConfigureHttpJsonOptions(o =>
        {
            o.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
            o.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJson.Default);
        });
        var appLog = new AppLog();
        builder.Logging.AddProvider(appLog);
        builder.Services.AddSingleton(appLog);
        builder.Services.AddSingleton(new TrafficLog());
        builder.Services.AddSingleton(AppSettings.Load());
        builder.Services.AddSingleton<MeterService>();
        builder.Services.AddSingleton(sp =>
        {
            var meter = sp.GetRequiredService<MeterService>();
            var traffic = sp.GetRequiredService<TrafficLog>();
            return new MemoryMonitor(() => (traffic.Count, meter.Snapshot.FrameCount), sp.GetRequiredService<ILogger<MemoryMonitor>>());
        });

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

        // The page itself is never cached, and it asks for its script and styles under a
        // name that changes with every build, so an update can't be hidden by an old cache.
        app.MapGet("/", (IWebHostEnvironment env, HttpContext ctx) =>
        {
            string root = env.WebRootPath;
            string stamp = File.GetLastWriteTimeUtc(Path.Combine(root, "app.js")).Ticks.ToString("x");
            string html = File.ReadAllText(Path.Combine(root, "index.html"))
                .Replace("./app.js", $"./app.js?v={stamp}")
                .Replace("./app.css", $"./app.css?v={stamp}");
            ctx.Response.Headers.CacheControl = "no-store";
            return Results.Content(html, "text/html; charset=utf-8");
        });
        app.UseStaticFiles(new StaticFileOptions
        {
            // The web view keeps a cache between runs. Without this it would go on showing
            // the previous version's UI after an update. "no-cache" means "check with the
            // server first"; unchanged files still come from the cache (ETag). Font file
            // names carry a content hash, so those can be cached for good.
            OnPrepareResponse = ctx =>
            {
                bool hashed = ctx.Context.Request.Path.StartsWithSegments("/fonts");
                ctx.Context.Response.Headers.CacheControl = hashed ? "public, max-age=31536000, immutable" : "no-cache";
            },
        });

        var api = app.MapGroup("/api");

        // The UI polls this while disconnected; USB details are only looked up again when the set of ports changes.
        api.MapGet("/ports", (bool? fresh) => new PortList(
            [.. PortScanner.List(fresh == true), new PortInfo(SimulatedTransport.PortName, "Simulated meter (no hardware)", null, null, null, null, false),
                new PortInfo(SimulatedTransport.HighSwrPortName, "Simulated meter that steps through high SWR, to try the alarm", null, null, null, null, false)]));

        // Tries each real port for a GM-102 status string. Only while disconnected, so it never steals the meter's port.
        api.MapPost("/ports/probe", async (MeterService meter, CancellationToken ct) =>
        {
            if (meter.ActivePort is not null) return Results.Conflict(new ApiError("Disconnect first, then auto-detect."));
            var ports = PortScanner.List();
            // Opening a port raises DTR and RTS, which keys some radios. So ports that Windows
            // identifies as some other USB device (a radio, a USB to serial cable) are left alone.
            var skipped = ports.Where(p => !p.LikelyMeter && p.Vid is not null).ToList();
            var order = ports.Where(p => p.LikelyMeter).Concat(ports.Where(p => !p.LikelyMeter && p.Vid is null)).Select(p => p.Name);
            var (found, notes) = await PortScanner.ProbeAsync(order, TimeSpan.FromSeconds(2), ct);
            notes.AddRange(skipped.Select(p => $"{p.Name}: skipped, it belongs to another device ({p.Description ?? p.Vid + ":" + p.Pid})"));
            return Results.Ok(new ProbeResult(found, notes));
        });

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

        // ── Debug page ──
        api.MapGet("/debug/log", (long? after, TrafficLog traffic) =>
            new TrafficPage([.. traffic.Since(after ?? 0)], traffic.RecordRx));

        api.MapPost("/debug/clear", (TrafficLog traffic) => { traffic.Clear(); return Results.NoContent(); });

        api.MapPost("/debug/record", (RecordRequest req, TrafficLog traffic) => { traffic.RecordRx = req.Rx; return Results.NoContent(); });

        // Sends text as typed, for testing the protocol by hand. Printable ASCII only, plus an optional line ending.
        api.MapPost("/debug/send", async (RawSendRequest req, MeterService meter) =>
        {
            string text = req.Text ?? "";
            if (text.Length is 0 or > 64 || text.Any(ch => ch < 0x20 || ch > 0x7E))
                return Results.BadRequest(new ApiError("Type 1 to 64 plain characters."));
            string ending = req.Ending switch { "CR" => "\r", "LF" => "\n", "CRLF" => "\r\n", _ => "" };
            try
            {
                await meter.SendRawAsync(System.Text.Encoding.ASCII.GetBytes(text + ending));
                return Results.NoContent();
            }
            catch (Exception ex) when (ex is InvalidOperationException or IOException or TimeoutException)
            {
                return Results.Conflict(new ApiError(ex.Message));
            }
        });

        api.MapGet("/debug/info", () => new AppInfo(Diagnostics.AppVersion,
            System.Runtime.InteropServices.RuntimeInformation.OSDescription, UpdateChecker.PlatformTag,
            AppPaths.DataFolder, Volatile.Read(ref uiConnections), window is not null,
            OperatingSystem.IsWindows() && window is not null));

        // The page reports its own memory use every few minutes, for the memory history.
        api.MapPost("/debug/ui-stats", (UiStats stats, MemoryMonitor memory) => { memory.ReportUi(stats); return Results.NoContent(); });

        // System tray (Windows): with it on, minimizing hides the window to an icon by the clock.
        api.MapPost("/window/tray", (TopMostRequest req, MeterService meter) =>
        {
            if (OperatingSystem.IsWindows() && window is not null) SetTray(req.On, meter);
            return Results.Ok(WindowState());
        });
        api.MapGet("/window/state", () => WindowState());
        // The same thing minimizing does when the tray is on, and what clicking the tray icon does.
        api.MapPost("/window/hide", () =>
        {
            if (OperatingSystem.IsWindows() && window is { } w && tray is { Active: true }) WindowsShell.Hide(w.WindowHandle);
            return Results.Ok(WindowState());
        });
        api.MapPost("/window/show", () =>
        {
            if (OperatingSystem.IsWindows() && window is { } w) WindowsShell.ShowAndFocus(w.WindowHandle);
            return Results.Ok(WindowState());
        });

        // Keeps the app window above other windows. No effect when running in a browser.
        api.MapPost("/window/topmost", (TopMostRequest req) =>
        {
            if (window is not { } w) return Results.NoContent();
            try { w.Invoke(() => w.SetTopMost(req.On)); }
            catch (Exception ex) when (ex is ApplicationException or InvalidOperationException) { return Results.Problem(ex.Message); }
            return Results.NoContent();
        });

        // Diagnostics zip: GET downloads it (browser mode); POST saves it to Downloads (app window).
        api.MapGet("/diagnostics", (MeterService meter, AppSettings settings, TrafficLog traffic, AppLog log, MemoryMonitor memory) =>
            Results.File(Diagnostics.Build(ToDto(meter.Snapshot), settings, traffic, log, memory), "application/zip", Diagnostics.FileName()));

        api.MapPost("/diagnostics", (MeterService meter, AppSettings settings, TrafficLog traffic, AppLog log, MemoryMonitor memory) =>
        {
            try
            {
                string path = Diagnostics.Save(Diagnostics.Build(ToDto(meter.Snapshot), settings, traffic, log, memory));
                SavedFiles.Add(path);
                return Results.Ok(new SavedFile(path));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                return Results.Problem(ex.Message);
            }
        });

        // Shows a file this app saved in the system file browser.
        api.MapPost("/reveal", (SavedFile req) =>
        {
            if (!SavedFiles.Contains(req.Path) || !File.Exists(req.Path)) return Results.NotFound(new ApiError("File not found."));
            try { SavedFiles.Reveal(req.Path); return Results.NoContent(); }
            catch (Exception ex) { return Results.Problem(ex.Message); }
        });

        // ── Updates ──
        api.MapGet("/update", (CancellationToken ct) => UpdateChecker.CheckAsync(ct));

        api.MapPost("/update/download", async (CancellationToken ct) =>
        {
            var info = await UpdateChecker.CheckAsync(ct);
            if (info.Asset is null) return Results.NotFound(new ApiError(info.Error ?? "No download for this system in the latest release."));
            try
            {
                string path = await UpdateChecker.DownloadAsync(info.Asset, ct);
                SavedFiles.Add(path);
                return Results.Ok(new SavedFile(path));
            }
            catch (Exception ex) when (ex is HttpRequestException or IOException or InvalidOperationException)
            {
                return Results.Problem(ex.Message);
            }
        });

        // Display preferences are kept in the settings file rather than browser storage,
        // because the app's local address (and so its storage) changes on every run.
        api.MapGet("/prefs", (AppSettings settings) =>
            settings.UiPrefs is { } p ? Results.Text(p.GetRawText(), "application/json") : Results.NoContent());

        api.MapPost("/prefs", async (HttpContext ctx, AppSettings settings) =>
        {
            if (ctx.Request.ContentLength is > 16_384) return Results.StatusCode(413);
            try
            {
                using var doc = await JsonDocument.ParseAsync(ctx.Request.Body);
                if (doc.RootElement.ValueKind != JsonValueKind.Object) return Results.BadRequest(new ApiError("Expected an object."));
                settings.UiPrefs = doc.RootElement.Clone();
                settings.Save();
                return Results.NoContent();
            }
            catch (JsonException) { return Results.BadRequest(new ApiError("Not valid JSON.")); }
        });

        // Live readings as Server-Sent Events, at most 20 updates a second.
        api.MapGet("/stream", async (HttpContext ctx, MeterService meter, ILogger<MeterService> log, CancellationToken ct) =>
        {
            // The UI opens this as soon as it has rendered, so the count shows the window's page is alive.
            if (Interlocked.Increment(ref uiConnections) == 1) log.LogInformation("UI connected");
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

        app.StartAsync().GetAwaiter().GetResult();
        app.Services.GetRequiredService<MemoryMonitor>(); // starts sampling
        string url = app.Urls.First();

        // Reconnect to the port used last time, if it's still there.
        var settings = app.Services.GetRequiredService<AppSettings>();
        if (settings.LastPort is { } last &&
            (SimulatedTransport.IsSimulator(last) || SerialTransport.ListPorts().Contains(last)))
            app.Services.GetRequiredService<MeterService>().ConnectAsync(last).GetAwaiter().GetResult();

        if (headless)
        {
            Console.WriteLine($"GM102WattMeter UI at {url}");
            app.WaitForShutdown();
        }
        else if (browser)
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            Console.WriteLine($"GM102WattMeter UI at {url} (Ctrl+C to quit)");
            app.WaitForShutdown();
        }
        else
        {
            try
            {
                var settingsForWindow = app.Services.GetRequiredService<AppSettings>();
                // Reopen at the size it was closed at (it may have been shrunk to a strip).
                int width = Math.Clamp(settingsForWindow.WindowWidth ?? 920, MinWindowWidth, 8000);
                int height = Math.Clamp(settingsForWindow.WindowHeight ?? 640, MinWindowHeight, 8000);
                var w = new PhotinoWindow()
                    .SetLogVerbosity(0)
                    .SetTitle("GM-102 SWR & Wattmeter")
                    .SetUseOsDefaultSize(false)
                    .SetSize(width, height)
                    .SetMinSize(MinWindowWidth, MinWindowHeight)
                    .Center();
                // WebView2 (Windows) keeps its data here. The default is beside the
                // executable, which isn't writable when installed under Program Files.
                Directory.CreateDirectory(AppPaths.WebViewFolder);
                w.SetTemporaryFilesPath(AppPaths.WebViewFolder);
                // Let the SWR alert tone play when the app starts already connected,
                // before the user has clicked anything (WebView2 blocks audio until then).
                if (OperatingSystem.IsWindows()) w.SetBrowserControlInitParameters("--autoplay-policy=no-user-gesture-required");
                string icon = Path.Combine(AppContext.BaseDirectory, "wwwroot",
                    OperatingSystem.IsWindows() ? "favicon.ico" : "icon.png");
                if (File.Exists(icon)) w.SetIconFile(icon);
                w.RegisterWindowClosingHandler((sender, _) =>
                {
                    try
                    {
                        var size = ((PhotinoWindow)sender!).Size;
                        if (size.Width >= MinWindowWidth && size.Height >= MinWindowHeight)
                        {
                            settingsForWindow.WindowWidth = size.Width;
                            settingsForWindow.WindowHeight = size.Height;
                            settingsForWindow.Save();
                        }
                    }
                    catch (Exception) { /* keep the old size; never get in the way of closing */ }
                    return false; // allow the close
                });
                if (OperatingSystem.IsWindows())
                {
                    // The toolkit's own icon call leaves the taskbar showing a generic icon, so set it directly.
                    w.RegisterWindowCreatedHandler((_, _) => { if (OperatingSystem.IsWindows()) windowIconSet = WindowsShell.SetWindowIcon(w.WindowHandle); });
                    // With "minimize to tray" on, minimizing takes the window off the taskbar.
                    w.RegisterMinimizedHandler((_, _) => { if (OperatingSystem.IsWindows() && tray is { Active: true }) WindowsShell.Hide(w.WindowHandle); });
                }
                w.Load(new Uri(url));
                window = w;
                w.WaitForClose();
                window = null;
                if (OperatingSystem.IsWindows()) SetTray(false, app.Services.GetRequiredService<MeterService>());
                app.StopAsync().GetAwaiter().GetResult();
            }
            catch (Exception ex) when (ex is ApplicationException or DllNotFoundException or TypeInitializationException)
            {
                // No usable web view (on Linux: libwebkit2gtk-4.1 missing). Use the browser instead.
                StartupLog.Write(ex);
                Console.Error.WriteLine($"Couldn't open the app window ({ex.InnerException?.Message ?? ex.Message}).");
                Console.Error.WriteLine("On Linux, install libwebkit2gtk-4.1-0 and libnotify4. Opening in your web browser instead.");
                try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { /* no browser either */ }
                Console.WriteLine($"GM102WattMeter UI at {url} (Ctrl+C to quit)");
                app.WaitForShutdown();
            }
        }
        app.Services.GetRequiredService<MeterService>().DisposeAsync().AsTask().GetAwaiter().GetResult();
    }

    static StatusDto ToDto(MeterSnapshot s) => new(
        s.State, s.PortName, s.Error, s.FrameCount, s.LastFrameAt, s.LastRawFrame, s.DiscardedBytes,
        s.Status is { } st ? new ReadingDto(
            st.ForwardWatts, st.ReflectedWatts, Math.Round(st.NetWatts, 1), Round(st.Swr, 2),
            Round(st.ReturnLossDb, 1), s.PeakForwardWatts,
            st.ForwardFullScaleWatts, st.ReflectedFullScaleWatts) : null,
        s.Status is { } c ? new MeterSettingsDto(
            (int)c.MeterType, (int)c.ForwardScale, (int)c.ReflectedScale, (int)c.AnalogReading,
            (int)c.PowerMode, (int)c.PeakHoldType, c.PeakHoldTimeoutMs, c.ScreenSaverSeconds,
            (int)c.ScreenSaverWake, (int)c.ScaleRange) : null);

    static double? Round(double? v, int digits) => v is { } x ? Math.Round(x, digits) : null;
}

namespace GM102.App
{
    public sealed record PortList(IReadOnlyList<PortInfo> Ports);
    public sealed record ProbeResult(string? Found, IReadOnlyList<string> Notes);
    public sealed record TrafficPage(IReadOnlyList<GM102.Core.TrafficEntry> Entries, bool RecordingRx);
    public sealed record RecordRequest(bool Rx);
    public sealed record RawSendRequest(string? Text, string? Ending);
    public sealed record SavedFile(string Path);
    public sealed record AppInfo(string Version, string Os, string Platform, string SettingsFolder, int UiConnections, bool HasWindow, bool CanTray);
    /// <summary>For the tray option and for CI checks. Icon is null where it doesn't apply (not Windows).</summary>
    public sealed record WindowStateDto(bool HasWindow, bool Visible, bool TrayActive, bool? Icon);
    public sealed record TopMostRequest(bool On);

    /// <summary>Files this run saved, so /api/reveal can't be pointed anywhere else.</summary>
    public static class SavedFiles
    {
        private static readonly HashSet<string> Paths = [];
        public static void Add(string path) { lock (Paths) Paths.Add(path); }
        public static bool Contains(string path) { lock (Paths) return Paths.Contains(path); }

        public static void Reveal(string path)
        {
            if (OperatingSystem.IsWindows())
                System.Diagnostics.Process.Start("explorer.exe", ["/select,", path]);
            else if (OperatingSystem.IsMacOS())
                System.Diagnostics.Process.Start("open", ["-R", path]);
            else
                System.Diagnostics.Process.Start("xdg-open", [Path.GetDirectoryName(path)!]);
        }
    }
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
        string? LastRawFrame, long DiscardedBytes,
        ReadingDto? Reading, MeterSettingsDto? Settings);

    [JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
        UseStringEnumConverter = true)]
    [JsonSerializable(typeof(StatusDto))]
    [JsonSerializable(typeof(PortList))]
    [JsonSerializable(typeof(ProbeResult))]
    [JsonSerializable(typeof(TrafficPage))]
    [JsonSerializable(typeof(RecordRequest))]
    [JsonSerializable(typeof(RawSendRequest))]
    [JsonSerializable(typeof(SavedFile))]
    [JsonSerializable(typeof(AppInfo))]
    [JsonSerializable(typeof(TopMostRequest))]
    [JsonSerializable(typeof(WindowStateDto))]
    [JsonSerializable(typeof(UiStats))]
    [JsonSerializable(typeof(UpdateInfo))]
    [JsonSerializable(typeof(ConnectRequest))]
    [JsonSerializable(typeof(SettingRequest))]
    [JsonSerializable(typeof(SettingResult))]
    [JsonSerializable(typeof(ApiError))]
    public sealed partial class AppJson : JsonSerializerContext;
}
