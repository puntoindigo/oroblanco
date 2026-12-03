# Lee una credencial genérica del Administrador de credenciales de Windows y la escribe en stdout
# como dos líneas (usuario, contraseña) para que la consuma el sync. No se loguea en ningún lado.
# Guardarla (una vez, en una terminal de Windows):  cmdkey /generic:oroblanco-docux /user:USUARIO /pass
param([string]$Target = "oroblanco-docux")
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CredMan {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public long LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob;
    public int Persist; public int AttributeCount; public IntPtr Attributes;
    public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool CredRead(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr cred);
  public static string[] Read(string target) {
    IntPtr p;
    if (!CredRead(target, 1, 0, out p)) return null;
    try {
      var c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      var pass = c.CredentialBlobSize > 0 ? Marshal.PtrToStringUni(c.CredentialBlob, c.CredentialBlobSize / 2) : "";
      return new[] { c.UserName ?? "", pass };
    } finally { CredFree(p); }
  }
}
'@
$r = [CredMan]::Read($Target)
if ($null -eq $r) { [Console]::Error.WriteLine("No hay credencial '$Target' en el Administrador de credenciales de Windows."); exit 2 }
[Console]::Out.Write($r[0] + "`n" + $r[1])
