; Native NSIS script: can be compiled on Linux without executing a Windows stub.
!include "MUI2.nsh"
!include "x64.nsh"
Name "${PRODUCT_NAME}"
InstallDir "$LOCALAPPDATA\Programs\FocusWorkbench"
InstallDirRegKey HKCU "Software\FocusWorkbench" "InstallPath"
RequestExecutionLevel user
SetCompressor /SOLID zlib
SetCompress auto
ShowInstDetails show
ShowUninstDetails show
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "欢迎安装 Focus 工作台。$\r$\n$\r$\n所有任务与专注记录仅保存在本机，无需账号，可离线使用。$\r$\n$\r$\n升级前请从系统托盘退出正在运行的 Focus。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${PRODUCT_FILENAME}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "打开 Focus 工作台"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"
Function .onInit
 ${IfNot} ${RunningX64}
  MessageBox MB_OK|MB_ICONSTOP "此安装包需要 64 位 Windows。"
  Abort
 ${EndIf}
 FindWindow $0 "" "Focus 工作台"
 ${If} $0 != 0
  MessageBox MB_OK|MB_ICONEXCLAMATION "请先从系统托盘退出 Focus 工作台，再继续安装。"
  Abort
 ${EndIf}
FunctionEnd
Section "Install"
 SetShellVarContext current
 SetOutPath "$INSTDIR"
 ClearErrors
 File /r "${PROJECT_DIR}/release/win-unpacked/*"
 IfErrors 0 +3
  MessageBox MB_OK|MB_ICONSTOP "无法写入安装目录，请检查权限并确保 Focus 已退出。"
  Abort
 WriteUninstaller "$INSTDIR\Uninstall Focus.exe"
 CreateDirectory "$SMPROGRAMS\Focus 工作台"
 CreateShortcut "$SMPROGRAMS\Focus 工作台\Focus 工作台.lnk" "$INSTDIR\${PRODUCT_FILENAME}.exe"
 WinShell::SetLnkAUMI "$SMPROGRAMS\Focus 工作台\Focus 工作台.lnk" "${APP_ID}"
 CreateShortcut "$DESKTOP\Focus 工作台.lnk" "$INSTDIR\${PRODUCT_FILENAME}.exe"
 WinShell::SetLnkAUMI "$DESKTOP\Focus 工作台.lnk" "${APP_ID}"
 WriteRegStr HKCU "Software\FocusWorkbench" "InstallPath" "$INSTDIR"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench" "DisplayName" "${PRODUCT_NAME}"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench" "Publisher" "Focus Workbench"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench" "DisplayIcon" "$INSTDIR\${PRODUCT_FILENAME}.exe"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench" "UninstallString" '$\"$INSTDIR\Uninstall Focus.exe$\"'
 WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench" "NoModify" 1
 WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench" "NoRepair" 1
SectionEnd
Function un.onInit
 FindWindow $0 "" "Focus 工作台"
 ${If} $0 != 0
  MessageBox MB_OK|MB_ICONEXCLAMATION "请先从系统托盘退出 Focus 工作台，再卸载。"
  Abort
 ${EndIf}
FunctionEnd
Section "Uninstall"
 SetShellVarContext current
 !include "${BUILD_RESOURCES_DIR}/uninstall-files.nsh"
 Delete "$INSTDIR\Uninstall Focus.exe"
 RMDir "$INSTDIR"
 Delete "$SMPROGRAMS\Focus 工作台\Focus 工作台.lnk"
 RMDir "$SMPROGRAMS\Focus 工作台"
 Delete "$DESKTOP\Focus 工作台.lnk"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FocusWorkbench"
 DeleteRegKey HKCU "Software\FocusWorkbench"
 ; Intentionally preserve %APPDATA%\focus-workbench and unrelated files.
SectionEnd
