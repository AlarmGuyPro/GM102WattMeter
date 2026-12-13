using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace GM102.App;

/// <summary>
/// Windows-only window chores the window toolkit doesn't do: the taskbar icon
/// and the system tray icon. Native calls are fine here; this is the desktop
/// app, not the code shared with the Zeus plugin.
/// </summary>
[SupportedOSPlatform("windows")]
internal static class WindowsShell
{
    private const int WM_SETICON = 0x0080, WM_GETICON = 0x007F, ICON_SMALL = 0, ICON_BIG = 1;
    private const int SW_HIDE = 0, SW_SHOW = 5, SW_RESTORE = 9;

    /// <summary>
    /// Gives the window the application's own icon (the one embedded in the exe),
    /// so the taskbar and Alt+Tab show it instead of the generic window icon.
    /// </summary>
    public static bool SetWindowIcon(IntPtr hwnd)
    {
        var (large, small) = AppIcons();
        if (large == IntPtr.Zero && small == IntPtr.Zero) return false;
        SendMessageW(hwnd, WM_SETICON, ICON_BIG, large != IntPtr.Zero ? large : small);
        SendMessageW(hwnd, WM_SETICON, ICON_SMALL, small != IntPtr.Zero ? small : large);
        return HasWindowIcon(hwnd);
    }

    public static bool HasWindowIcon(IntPtr hwnd) =>
        hwnd != IntPtr.Zero && SendMessageW(hwnd, WM_GETICON, ICON_BIG, IntPtr.Zero) != IntPtr.Zero;

    private static (IntPtr Large, IntPtr Small) icons;

    /// <summary>The exe's icon, loaded once (the handles live as long as the app).</summary>
    public static (IntPtr Large, IntPtr Small) AppIcons()
    {
        if (icons.Large != IntPtr.Zero || icons.Small != IntPtr.Zero) return icons;
        string? exe = Environment.ProcessPath;
        if (exe is null) return icons;
        var large = new IntPtr[1];
        var small = new IntPtr[1];
        if (ExtractIconExW(exe, 0, large, small, 1) > 0) icons = (large[0], small[0]);
        return icons;
    }

    public static void Hide(IntPtr hwnd) => ShowWindow(hwnd, SW_HIDE);

    public static void ShowAndFocus(IntPtr hwnd)
    {
        ShowWindow(hwnd, SW_SHOW);
        ShowWindow(hwnd, SW_RESTORE);
        SetForegroundWindow(hwnd);
    }

    public static bool IsVisible(IntPtr hwnd) => IsWindowVisible(hwnd);

    [DllImport("user32.dll")] private static extern IntPtr SendMessageW(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern uint ExtractIconExW(string file, int index, IntPtr[] large, IntPtr[] small, uint count);
}

/// <summary>
/// An icon in the Windows notification area (system tray). Left-click or
/// double-click shows the window; right-click offers Show and Exit. It runs its
/// own small message loop on a background thread.
/// </summary>
[SupportedOSPlatform("windows")]
internal sealed class WindowsTray : IDisposable
{
    private const int WM_APP_TRAY = 0x8000 + 1, WM_CLOSE = 0x0010, WM_DESTROY = 0x0002;
    private const int WM_LBUTTONUP = 0x0202, WM_LBUTTONDBLCLK = 0x0203, WM_RBUTTONUP = 0x0205, WM_CONTEXTMENU = 0x007B;
    private const int NIM_ADD = 0, NIM_MODIFY = 1, NIM_DELETE = 2;
    private const int NIF_MESSAGE = 1, NIF_ICON = 2, NIF_TIP = 4;
    private const int MF_STRING = 0, MF_SEPARATOR = 0x800, TPM_RETURNCMD = 0x100, TPM_RIGHTBUTTON = 0x2;
    private const int CmdShow = 1, CmdExit = 2;
    private static readonly IntPtr HWND_MESSAGE = new(-3);

    private readonly Action _show;
    private readonly Action _exit;
    private readonly Thread _thread;
    private readonly ManualResetEventSlim _ready = new();
    private readonly Lock _gate = new();
    private WndProc? _proc; // kept so the delegate isn't collected while Windows holds it
    private IntPtr _hwnd;
    private uint _taskbarCreated;
    private string _tip = "GM-102 Watt Meter";
    private bool _added;

    /// <summary>True once the icon is in the notification area.</summary>
    public bool Active { get { lock (_gate) return _added; } }

    public WindowsTray(Action show, Action exit)
    {
        _show = show;
        _exit = exit;
        _thread = new Thread(Run) { IsBackground = true, Name = "Tray icon" };
        _thread.SetApartmentState(ApartmentState.STA);
        _thread.Start();
        _ready.Wait(TimeSpan.FromSeconds(5));
    }

    /// <summary>The text shown when the pointer rests on the icon (at most 127 characters).</summary>
    public void SetTooltip(string text)
    {
        lock (_gate)
        {
            if (text == _tip || !_added) { _tip = text; return; }
            _tip = text;
            var data = Data(NIF_TIP);
            Shell_NotifyIconW(NIM_MODIFY, ref data);
        }
    }

    private NOTIFYICONDATA Data(int flags)
    {
        var (large, small) = WindowsShell.AppIcons();
        return new NOTIFYICONDATA
        {
            cbSize = Marshal.SizeOf<NOTIFYICONDATA>(),
            hWnd = _hwnd,
            uID = 1,
            uFlags = flags,
            uCallbackMessage = WM_APP_TRAY,
            hIcon = small != IntPtr.Zero ? small : large,
            szTip = _tip.Length > 127 ? _tip[..127] : _tip,
            szInfo = "",
            szInfoTitle = "",
        };
    }

    private void Add()
    {
        lock (_gate)
        {
            var data = Data(NIF_MESSAGE | NIF_ICON | NIF_TIP);
            _added = Shell_NotifyIconW(NIM_ADD, ref data);
        }
    }

    private void Run()
    {
        try
        {
            _proc = Handle;
            string cls = "GM102WattMeterTray";
            var wc = new WNDCLASS { lpfnWndProc = Marshal.GetFunctionPointerForDelegate(_proc), hInstance = GetModuleHandleW(null), lpszClassName = cls };
            RegisterClassW(ref wc);
            _hwnd = CreateWindowExW(0, cls, "", 0, 0, 0, 0, 0, HWND_MESSAGE, IntPtr.Zero, wc.hInstance, IntPtr.Zero);
            // Explorer sends this when the taskbar is (re)created, e.g. after it restarts: put the icon back.
            _taskbarCreated = RegisterWindowMessageW("TaskbarCreated");
            if (_hwnd != IntPtr.Zero) Add();
        }
        finally { _ready.Set(); }
        if (_hwnd == IntPtr.Zero) return;
        while (GetMessageW(out var msg, IntPtr.Zero, 0, 0) > 0)
        {
            TranslateMessage(ref msg);
            DispatchMessageW(ref msg);
        }
    }

    private IntPtr Handle(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam)
    {
        if (msg == WM_APP_TRAY)
        {
            switch ((int)lParam & 0xFFFF)
            {
                case WM_LBUTTONUP or WM_LBUTTONDBLCLK: _show(); break;
                case WM_RBUTTONUP or WM_CONTEXTMENU: Menu(); break;
            }
            return IntPtr.Zero;
        }
        if (msg == _taskbarCreated && _taskbarCreated != 0) { Add(); return IntPtr.Zero; }
        if (msg == WM_CLOSE) { DestroyWindow(hwnd); return IntPtr.Zero; }
        if (msg == WM_DESTROY) { PostQuitMessage(0); return IntPtr.Zero; }
        return DefWindowProcW(hwnd, msg, wParam, lParam);
    }

    private void Menu()
    {
        IntPtr menu = CreatePopupMenu();
        try
        {
            AppendMenuW(menu, MF_STRING, CmdShow, "Show GM-102 Watt Meter");
            AppendMenuW(menu, MF_SEPARATOR, 0, null);
            AppendMenuW(menu, MF_STRING, CmdExit, "Exit");
            GetCursorPos(out var pt);
            SetForegroundWindow(_hwnd); // so the menu closes when the user clicks elsewhere
            int cmd = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, pt.X, pt.Y, 0, _hwnd, IntPtr.Zero);
            if (cmd == CmdShow) _show();
            else if (cmd == CmdExit) _exit();
        }
        finally { DestroyMenu(menu); }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            if (_added)
            {
                var data = Data(0);
                Shell_NotifyIconW(NIM_DELETE, ref data);
                _added = false;
            }
        }
        if (_hwnd != IntPtr.Zero) PostMessageW(_hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
        _ready.Dispose();
    }

    private delegate IntPtr WndProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WNDCLASS
    {
        public uint style; public IntPtr lpfnWndProc; public int cbClsExtra; public int cbWndExtra; public IntPtr hInstance;
        public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground; public string? lpszMenuName; public string lpszClassName;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct NOTIFYICONDATA
    {
        public int cbSize; public IntPtr hWnd; public int uID; public int uFlags; public int uCallbackMessage; public IntPtr hIcon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip;
        public int dwState; public int dwStateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo;
        public int uTimeoutOrVersion;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle;
        public int dwInfoFlags; public Guid guidItem; public IntPtr hBalloonIcon;
    }

    [StructLayout(LayoutKind.Sequential)] private struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    private struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public POINT pt; }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] private static extern bool Shell_NotifyIconW(int message, ref NOTIFYICONDATA data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern ushort RegisterClassW(ref WNDCLASS wc);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateWindowExW(int exStyle, string cls, string name, int style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
    [DllImport("user32.dll")] private static extern IntPtr DefWindowProcW(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern void PostQuitMessage(int code);
    [DllImport("user32.dll")] private static extern int GetMessageW(out MSG msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")] private static extern bool TranslateMessage(ref MSG msg);
    [DllImport("user32.dll")] private static extern IntPtr DispatchMessageW(ref MSG msg);
    [DllImport("user32.dll")] private static extern bool PostMessageW(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern uint RegisterWindowMessageW(string name);
    [DllImport("user32.dll")] private static extern IntPtr CreatePopupMenu();
    [DllImport("user32.dll")] private static extern bool DestroyMenu(IntPtr menu);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool AppendMenuW(IntPtr menu, int flags, nint id, string? text);
    [DllImport("user32.dll")] private static extern int TrackPopupMenu(IntPtr menu, int flags, int x, int y, int reserved, IntPtr hwnd, IntPtr rect);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out POINT pt);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr GetModuleHandleW(string? name);
}
