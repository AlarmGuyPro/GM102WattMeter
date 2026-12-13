using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace GM102.App;

public sealed record UpdateAsset(string Name, string Url, long Size);

public sealed record UpdateInfo(
    string Current,
    string? Latest,
    bool UpdateAvailable,
    string? ReleaseUrl,
    string? Notes,
    UpdateAsset? Asset,
    string? Error);

/// <summary>
/// Looks for a newer release in the app's GitHub repository. Releases are made
/// by CI when a version tag (v0.2.0 etc.) is pushed.
/// </summary>
public static class UpdateChecker
{
    public const string Repo = "AlarmGuyPro/GM102WattMete";

    private static readonly HttpClient Http = CreateClient();

    private static HttpClient CreateClient()
    {
        var h = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        h.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("GM102WattMeter", Diagnostics.AppVersion));
        h.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        return h;
    }

    /// <summary>This build's asset name suffix, matching the CI artifact names.</summary>
    public static string PlatformTag =>
        (OperatingSystem.IsWindows() ? "win" : OperatingSystem.IsMacOS() ? "osx" : "linux") + "-" +
        (RuntimeInformation.OSArchitecture == Architecture.Arm64 ? "arm64" : "x64");

    public static async Task<UpdateInfo> CheckAsync(CancellationToken ct)
    {
        string current = Diagnostics.AppVersion;
        try
        {
            using var res = await Http.GetAsync($"https://api.github.com/repos/{Repo}/releases/latest", ct);
            if (res.StatusCode == System.Net.HttpStatusCode.NotFound)
                return new(current, null, false, null, null, null,
                    "No releases found. (If the repository is private, the app can't see its releases; make it public or download builds from GitHub directly.)");
            res.EnsureSuccessStatusCode();
            using var doc = await JsonDocument.ParseAsync(await res.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var root = doc.RootElement;
            string tag = root.GetProperty("tag_name").GetString() ?? "";
            string latest = tag.TrimStart('v', 'V');
            string? url = root.TryGetProperty("html_url", out var u) ? u.GetString() : null;
            string? notes = root.TryGetProperty("body", out var b) ? b.GetString() : null;
            UpdateAsset? asset = null;
            if (root.TryGetProperty("assets", out var assets))
                foreach (var a in assets.EnumerateArray())
                {
                    string name = a.GetProperty("name").GetString() ?? "";
                    if (!name.Contains(PlatformTag, StringComparison.OrdinalIgnoreCase)) continue;
                    // Windows releases carry both a setup program and a plain zip; prefer the setup program.
                    bool isSetup = name.EndsWith("-setup.exe", StringComparison.OrdinalIgnoreCase);
                    if (asset is null || isSetup)
                        asset = new UpdateAsset(name, a.GetProperty("browser_download_url").GetString() ?? "", a.GetProperty("size").GetInt64());
                }
            return new(current, latest, IsNewer(latest, current), url, notes, asset, null);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException)
        {
            return new(current, null, false, null, null, null, $"Couldn't check for updates: {ex.Message}");
        }
    }

    public static bool IsNewer(string latest, string current) =>
        Version.TryParse(Normalize(latest), out var l) && Version.TryParse(Normalize(current), out var c) && l > c;

    private static string Normalize(string v)
    {
        v = v.Split('-', '+')[0];
        return v.Count(ch => ch == '.') == 0 ? v + ".0" : v;
    }

    /// <summary>Downloads the release zip to the user's Downloads folder and returns its path.</summary>
    public static async Task<string> DownloadAsync(UpdateAsset asset, CancellationToken ct)
    {
        if (!Uri.TryCreate(asset.Url, UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            !(uri.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith(".githubusercontent.com", StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException("Unexpected download address.");
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string dir = Directory.Exists(Path.Combine(home, "Downloads")) ? Path.Combine(home, "Downloads") : home;
        string path = Path.Combine(dir, Path.GetFileName(asset.Name));
        using var res = await Http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct);
        res.EnsureSuccessStatusCode();
        await using (var fs = File.Create(path))
            await res.Content.CopyToAsync(fs, ct);
        return path;
    }
}
