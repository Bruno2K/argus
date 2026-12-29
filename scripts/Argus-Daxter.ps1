# Windows user vault. No credential on the command line or in configuration files.
[CmdletBinding(DefaultParameterSetName='Server')]
param(
 [Parameter(ParameterSetName='Enroll')][switch]$Enroll,
 [Parameter(ParameterSetName='Check')][switch]$Check,
 [Parameter(ParameterSetName='Forget')][switch]$Forget,
 [Parameter(ParameterSetName='Fixture',Mandatory=$true)][switch]$Fixture,
 [Parameter(ParameterSetName='Server')][Parameter(ParameterSetName='Fixture')][switch]$Call
)
$ErrorActionPreference='Stop'
$target='ArgusLibrarian/Daxter/18128'
$node=Join-Path $env:ProgramFiles 'nodejs\node.exe'
if(-not [IO.File]::Exists($node)){throw 'Install a supported Windows Node.js distribution in Program Files first.'}
if(-not ('ArgusLocalVault' -as [type])){
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Security;
public static class ArgusLocalVault {
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
 struct Credential{
  public UInt32 flags, type;
  public string target, comment;
  public System.Runtime.InteropServices.ComTypes.FILETIME lastWritten;
  public UInt32 size;
  public IntPtr blob;
  public UInt32 persist, count;
  public IntPtr attributes;
  public string alias,user;
 }
 [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool CredWriteW(ref Credential cred,uint flags);
 [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool CredReadW(string key,uint type,uint flags,out IntPtr ptr);
 [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool CredDeleteW(string key,uint type,uint flags);
 [DllImport("advapi32.dll")]static extern void CredFree(IntPtr ptr);
 public static void Save(string target,SecureString secret){
  IntPtr ptr=Marshal.SecureStringToGlobalAllocUnicode(secret);
  try{
   var c=new Credential{type=1,target=target,user="Daxter",persist=2,size=(uint)(secret.Length*2),blob=ptr};
   if(!CredWriteW(ref c,0))throw new InvalidOperationException("Credential Manager write failed");
  }finally{Marshal.ZeroFreeGlobalAllocUnicode(ptr);}
 }
 public static string Load(string target){
  IntPtr ptr;
  if(!CredReadW(target,1,0,out ptr))throw new InvalidOperationException("Enroll this Windows user first.");
  try{var c=(Credential)Marshal.PtrToStructure(ptr,typeof(Credential));return Marshal.PtrToStringUni(c.blob,(int)c.size/2);}
  finally{CredFree(ptr);}
 }
 public static void Forget(string target){
  if(!CredDeleteW(target,1,0)&&Marshal.GetLastWin32Error()!=1168)throw new InvalidOperationException("Removal failed");
 }
}
'@
}
if($Forget){[ArgusLocalVault]::Forget($target);return}
$testSaved=$false
try{
 if($Fixture){
  $target='ArgusLibrarian/isolated/'+[guid]::NewGuid().ToString('N')
  $value=[Security.SecureString]::new()
  foreach($char in $env:ARGUS_TEST_SECRET.ToCharArray()){$value.AppendChar($char)}
  $env:ARGUS_TEST_SECRET=$null
  [ArgusLocalVault]::Save($target,$value)
  $testSaved=$true
  $value.Dispose()
 }
 $env:ARGUS_TEST_PORT=if($Fixture){'18238'}else{$null}
 if($Enroll){
  $value=Read-Host 'Argus client credential (masked)' -AsSecureString
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($value)
  try{$env:ARGUS_CLIENT_SECRET=[Runtime.InteropServices.Marshal]::PtrToStringUni($ptr)}
  finally{[Runtime.InteropServices.Marshal]::ZeroFreeGlobalAllocUnicode($ptr)}
 }else{$env:ARGUS_CLIENT_SECRET=[ArgusLocalVault]::Load($target)}
 if($Enroll -or $Check -or ($Fixture -and -not $Call)){
  & $node (Join-Path $PSScriptRoot 'argus-check.mjs')
  if($LASTEXITCODE){throw 'Local client verification failed. Check the grant and running service.'}
  if($Enroll){[ArgusLocalVault]::Save($target,$value);Write-Output 'Saved for this Windows user.'}
 }else{
  # Native stdio must reach Node directly, without PowerShell pipeline conversion.
  $start=New-Object System.Diagnostics.ProcessStartInfo
  $start.FileName=$node
  $start.Arguments='"'+(Join-Path $PSScriptRoot 'argus-mcp.mjs')+'"'
  if($Call){$start.Arguments='"'+(Join-Path $PSScriptRoot 'argus-check.mjs')+'" --call'}
  $start.UseShellExecute=$false
  $process=[System.Diagnostics.Process]::Start($start)
  $env:ARGUS_CLIENT_SECRET=$null
  $process.WaitForExit()
  if($process.ExitCode){throw 'Local MCP exited with an error.'}
 }
}finally{
 $env:ARGUS_CLIENT_SECRET=$null
 if($Enroll -and $value){$value.Dispose()}
 if($testSaved){[ArgusLocalVault]::Forget($target)}
}
