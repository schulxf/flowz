; Flowz installer hooks (Tauri NSIS).
;
; Flowz 1.x (Python, Inno Setup) installed into the same per-user folder. Remove it
; cleanly before installing 2.x, otherwise Windows lists two "Flowz" apps and running
; the old uninstaller later would delete the new executable and its startup entry.

!macro NSIS_HOOK_PREINSTALL
  Push $R0
  Push $R1
  IfFileExists "$LOCALAPPDATA\Flowz\unins000.exe" 0 flowz_v1_done
    ; Remember whether 1.x started with Windows; Flowz 2 re-enables it on first launch.
    ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Flowz"
    StrCmp $R0 "" flowz_v1_uninstall
      CreateDirectory "$APPDATA\Flowz"
      FileOpen $R1 "$APPDATA\Flowz\.v1-autostart" w
      FileClose $R1
    flowz_v1_uninstall:
    nsExec::Exec 'taskkill /F /IM Flowz.exe'
    Pop $R0
    ExecWait '"$LOCALAPPDATA\Flowz\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
    ; Inno's uninstaller relaunches itself from %TEMP% and returns early: wait for it.
    StrCpy $R1 0
    flowz_v1_wait:
      IfFileExists "$LOCALAPPDATA\Flowz\unins000.exe" 0 flowz_v1_done
      IntOp $R1 $R1 + 1
      IntCmp $R1 80 flowz_v1_done
      Sleep 250
      Goto flowz_v1_wait
  flowz_v1_done:
  Pop $R1
  Pop $R0
!macroend
