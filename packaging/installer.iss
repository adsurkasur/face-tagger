; Inno Setup 6 script for Face Tagger Gallery Windows Installer
#ifndef AppVersion
  #define AppVersion "1.2.0"
#endif

[Setup]
AppId={{8D6B5F2E-5C3A-4E8B-B69C-2F3E4A7D9B10}
AppName=Face Tagger Gallery
AppVersion={#AppVersion}
AppPublisher=AdsurKasur
AppPublisherURL=https://github.com/adsurkasur/face-tagger
AppSupportURL=https://github.com/adsurkasur/face-tagger/issues
DefaultDirName={localappdata}\Programs\FaceTaggerGallery
DefaultGroupName=Face Tagger Gallery
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist\release
OutputBaseFilename=FaceTaggerGallery-v{#AppVersion}-windows-x64-setup
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
LicenseFile=..\LICENSE
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\dist\FaceTaggerGallery\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Face Tagger Gallery"; Filename: "{app}\FaceTaggerGallery.exe"
Name: "{group}\Uninstall Face Tagger Gallery"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Face Tagger Gallery"; Filename: "{app}\FaceTaggerGallery.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\FaceTaggerGallery.exe"; Description: "{cm:LaunchProgram,Face Tagger Gallery}"; Flags: nowait postinstall skipifsilent
