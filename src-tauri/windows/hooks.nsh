; Modulo NSIS installer hooks.
;
; Tauri's built-in "is the app running?" check uses the Windows Restart Manager,
; which gives up ("Failed to kill Modulo") when a leftover modulo.exe or its
; WebView2 children don't shut down cleanly. These hooks run *before* that check
; and force-close any Modulo running from the install folder, including its
; child process tree. Dev builds (target\debug\modulo.exe) are never touched
; because processes are matched by full path, not just by name.

!macro MODULO_CLOSE_RUNNING
  !define MODULO_ID ${__LINE__}
  ; Pass the exact exe path through an env var so odd characters in the
  ; install path can't break the PowerShell quoting.
  System::Call 'Kernel32::SetEnvironmentVariable(t "MODULO_EXE", t "$INSTDIR\${MAINBINARYNAME}.exe") i .r0'

  ; Count running copies of this install.
  nsExec::ExecToStack `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "@(Get-CimInstance Win32_Process -Filter \"Name='${MAINBINARYNAME}.exe'\" | Where-Object { $$_.ExecutablePath -eq $$env:MODULO_EXE }).Count"`
  Pop $0 ; exit code
  Pop $1 ; output (count)

  ${If} $0 == 0
  ${AndIf} $1 > 0
    ; Ask first in normal interactive installs; silent/passive updates just proceed.
    IfSilent modulo_kill_${MODULO_ID} 0
    ${If} $PassiveMode != 1
      MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "${PRODUCTNAME} is still running. Click OK to close it and continue." IDOK modulo_kill_${MODULO_ID}
      Abort
    ${EndIf}
    modulo_kill_${MODULO_ID}:
    ; taskkill /T takes the WebView2 children down with the main process.
    nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='${MAINBINARYNAME}.exe'\" | Where-Object { $$_.ExecutablePath -eq $$env:MODULO_EXE } | ForEach-Object { taskkill.exe /F /T /PID $$_.ProcessId | Out-Null }"`
    Pop $0
    ; Give Windows a moment to release the file handles.
    Sleep 1500
  ${EndIf}
  !undef MODULO_ID
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro MODULO_CLOSE_RUNNING
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro MODULO_CLOSE_RUNNING
!macroend
