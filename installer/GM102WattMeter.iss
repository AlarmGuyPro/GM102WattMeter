; Inno Setup script for the Windows installer.
; Built in CI:  iscc /DAppVersion=1.0.0 /DSourceDir=..\out\GM102WattMeter-win-x64 /DOutputDir=..\out installer\GM102WattMeter.iss

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\out\GM102WattMeter-win-x64"
#endif
#ifndef OutputDir
  #define OutputDir "..\out"
#endif

; Windows file versions are numbers only: 0.9.0-beta.1 becomes 0.9.0.
#define NumericVersion Copy(AppVersion, 1, Pos("-", AppVersion + "-") - 1)

[Setup]
; Keep this AppId for the life of the product: it is how upgrades find the earlier install.
AppId={{6B0C2E0B-7C1F-4B7C-9B8E-2A7D7C0F5A41}
AppName=GM-102 Watt Meter
AppVersion={#AppVersion}
AppVerName=GM-102 Watt Meter {#AppVersion}
AppPublisher=AlarmGuyPro
AppPublisherURL=https://github.com/AlarmGuyPro/GM102WattMeter
AppSupportURL=https://github.com/AlarmGuyPro/GM102WattMeter/issues
AppUpdatesURL=https://github.com/AlarmGuyPro/GM102WattMeter/releases
VersionInfoVersion={#NumericVersion}
VersionInfoProductTextVersion={#AppVersion}
DefaultDirName={autopf}\GM-102 Watt Meter
DefaultGroupName=GM-102 Watt Meter
DisableProgramGroupPage=yes
; Installs for the current user with no admin prompt; the first page offers "all users" instead.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir={#OutputDir}
OutputBaseFilename=GM102WattMeter-win-x64-setup
SetupIconFile=..\src\GM102.App\wwwroot\favicon.ico
UninstallDisplayIcon={app}\GM102WattMeter.exe
UninstallDisplayName=GM-102 Watt Meter
LicenseFile=..\LICENSE
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; Closes a running copy before replacing its files, so upgrades work.
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
; Drop UI files from an earlier version (their names carry content hashes).
Type: filesandordirs; Name: "{app}\wwwroot"

[Icons]
Name: "{autoprograms}\GM-102 Watt Meter"; Filename: "{app}\GM102WattMeter.exe"
Name: "{autodesktop}\GM-102 Watt Meter"; Filename: "{app}\GM102WattMeter.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\GM102WattMeter.exe"; Description: "{cm:LaunchProgram,GM-102 Watt Meter}"; Flags: nowait postinstall skipifsilent

[Code]
// The app's window uses Microsoft's WebView2 runtime. Windows 11 and current Windows 10 include it.
function WebView2Installed(): Boolean;
var
  Version: String;
begin
  Result :=
    (RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
     or RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
     or RegQueryStringValue(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version))
    and (Version <> '') and (Version <> '0.0.0.0');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ErrorCode: Integer;
begin
  if (CurStep = ssPostInstall) and (not WizardSilent) and (not WebView2Installed()) then
    if MsgBox('GM-102 Watt Meter needs the Microsoft Edge WebView2 Runtime, which was not found on this PC.'#13#10#13#10 +
              'Open Microsoft''s download page now? (Choose the "Evergreen Bootstrapper".)', mbConfirmation, MB_YESNO) = IDYES then
      ShellExec('open', 'https://developer.microsoft.com/microsoft-edge/webview2/', '', '', SW_SHOWNORMAL, ewNoWait, ErrorCode);
end;
