namespace GM102.App;

/// <summary>
/// Writes fatal startup errors to a file, because a windowed app has no console to show them.
/// The file is in the app's settings folder (see <see cref="AppPaths.DataFolder"/>).
/// </summary>
public static class StartupLog
{
    public static string FilePath => Path.Combine(AppPaths.DataFolder, "startup-error.log");

    public static void Write(Exception ex) => Write(ex.ToString());

    public static void Write(string message)
    {
        try
        {
            Directory.CreateDirectory(AppPaths.DataFolder);
            File.AppendAllText(FilePath, $"{DateTimeOffset.Now:O} {Diagnostics.AppVersion}\n{message}\n\n");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* nowhere to write */ }
    }
}

public static class AppPaths
{
    /// <summary>Per-user folder for settings, logs and the web view's data. Always writable.</summary>
    public static string DataFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "GM102WattMeter");

    /// <summary>Per-user, machine-local folder for the web view's cache.</summary>
    public static string WebViewFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GM102WattMeter", "WebView");
}
