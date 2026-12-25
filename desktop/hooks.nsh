; Included by the installer that Tauri generates. ASCII only.
;
; AI apps run our MCP servers with the bundled node.exe for as long as they are
; open, and closing the window does not end them. Windows refuses to overwrite a
; program in use ("Error opening file for writing: ...\node.exe"), but it can be
; renamed. They go on with the old file until they are restarted.
!macro KANADE_SET_ASIDE FILE
  ClearErrors
  ${If} ${FileExists} "$INSTDIR\runtime\${FILE}"
    FileOpen $R8 "$INSTDIR\runtime\${FILE}" a
    ${If} ${Errors}
      ClearErrors
      System::Call 'kernel32::GetTickCount() i .R9'
      Rename "$INSTDIR\runtime\${FILE}" "$INSTDIR\runtime\${FILE}.$R9.kanade-old"
      ; An installation that stops before the new file leaves this one.
      CopyFiles /SILENT "$INSTDIR\runtime\${FILE}.$R9.kanade-old" "$INSTDIR\runtime\${FILE}"
    ${Else}
      FileClose $R8
    ${EndIf}
  ${EndIf}
  ClearErrors
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Those of earlier updates. Files still in use stay until the next time.
  Delete "$INSTDIR\runtime\*.kanade-old"
  !insertmacro KANADE_SET_ASIDE "node.exe"
  !insertmacro KANADE_SET_ASIDE "kanade-core.exe"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Delete "$INSTDIR\runtime\*.kanade-old"
!macroend
