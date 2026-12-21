# Invoked by the receiver over private stdin/stdout pipes. Never run with a
# terminal transcript: successful export replies contain biometric templates.
$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object Text.UTF8Encoding($false)
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
$zk=$null
function Stop-SdkOperation([string]$code){throw $code}
function Check-Serial {
 $serialValue=''
 if(-not $zk.GetSerialNumber(1,[ref]$serialValue) -or $serialValue.Trim() -ne $inputJob.serial){Stop-SdkOperation 'DEVICE_SERIAL_MISMATCH'}
}
function Read-Snapshot {
 $name='';$password='';$privilege=0;$enabled=$false
 $found=$zk.SSR_GetUserInfo(1,$inputJob.pin,[ref]$name,[ref]$password,[ref]$privilege,[ref]$enabled)
 if(-not $found){Check-Serial;return $null}
 if($privilege -ne 0){Stop-SdkOperation 'PRIVILEGED_DEVICE_USER'}
 $card='';if(-not $zk.GetStrCardNumber([ref]$card)){Stop-SdkOperation 'CARD_BACKUP_UNAVAILABLE'}
 $fingers=@()
 for($fid=0;$fid -lt 10;$fid++){
  $flag=0;$template='';$length=0
  if($zk.GetUserTmpExStr(1,$inputJob.pin,$fid,[ref]$flag,[ref]$template,[ref]$length)){
   if($template.Length -eq 0 -or $length -le 0){Stop-SdkOperation 'INCOMPLETE_FINGERPRINT_BACKUP'}
   $fingers+=@{index=$fid;flag=$flag;length=$length;template=$template}
  }else{
   $code=0;[void]$zk.GetLastError([ref]$code)
   # This firmware returns -4993 for an empty slot. Any other failure blocks deletion.
   if($code -ne -4993){Stop-SdkOperation 'FINGERPRINT_BACKUP_UNAVAILABLE'}
  }
 }
 Check-Serial
 return [pscustomobject]@{format='zk-finger-vx10';serial=$inputJob.serial;pin=$inputJob.pin;profile=@{name=$name;password=$password;card=$card;privilege=$privilege;enabled=[bool]$enabled};fingers=@($fingers)}
}
function Match-Snapshot($current,$saved,[bool]$allowSubset=$false){
 if($null -eq $current -or $null -eq $saved){return $false}
 if($current.pin -cne $saved.pin -or $current.serial -cne $saved.serial){return $false}
 foreach($field in @('name','password','card','privilege')){if($current.profile.$field -cne $saved.profile.$field){return $false}}
 if(-not $allowSubset -and @($current.fingers).Count -ne @($saved.fingers).Count){return $false}
 foreach($finger in $current.fingers){
  $match=@($saved.fingers|Where-Object {$_.index -eq $finger.index})
  if($match.Count -ne 1 -or $match[0].template -cne $finger.template -or $match[0].flag -ne $finger.flag){return $false}
 }
 return $true
}
try{
 $inputJob=[Console]::In.ReadToEnd()|ConvertFrom-Json
 if($inputJob.action -notin @('export','remove','restore') -or $inputJob.serial -notmatch '^[A-Za-z0-9_-]{1,64}$' -or $inputJob.pin -notmatch '^[A-Za-z0-9_-]{1,64}$' -or $inputJob.deviceHost -notmatch '^[A-Za-z0-9.-]{1,253}$' -or [int]$inputJob.port -lt 1 -or [int]$inputJob.port -gt 65535){Stop-SdkOperation 'INVALID_SDK_REQUEST'}
 $zk=New-Object -ComObject 'zkemkeeper.ZKEM.1'
 if(-not $zk.Connect_Net($inputJob.deviceHost,[int]$inputJob.port)){Stop-SdkOperation 'DEVICE_UNAVAILABLE'}
 Check-Serial
 $snapshot=Read-Snapshot
 if($inputJob.action -eq 'export'){
  @{ok=$true;exists=($null -ne $snapshot);snapshot=$snapshot}|ConvertTo-Json -Depth 10 -Compress
 }elseif($inputJob.action -eq 'remove'){
  if($null -eq $inputJob.snapshot){Stop-SdkOperation 'VERIFIED_BACKUP_REQUIRED'}
  if($null -ne $snapshot){
   if(-not (Match-Snapshot $snapshot $inputJob.snapshot)){Stop-SdkOperation 'DEVICE_USER_CHANGED'}
   if(-not $zk.SSR_DeleteEnrollDataExt(1,$inputJob.pin,12)){Stop-SdkOperation 'DEVICE_DELETE_FAILED'}
   [void]$zk.RefreshData(1)
   if($null -ne (Read-Snapshot)){Stop-SdkOperation 'DEVICE_DELETE_NOT_CONFIRMED'}
  }
  Check-Serial;@{ok=$true;removed=$true}|ConvertTo-Json -Compress
 }else{
  if($null -eq $inputJob.snapshot -or $inputJob.snapshot.profile.privilege -ne 0){Stop-SdkOperation 'VERIFIED_BACKUP_REQUIRED'}
  if($null -ne $snapshot -and -not (Match-Snapshot $snapshot $inputJob.snapshot $true)){Stop-SdkOperation 'DEVICE_USER_CONFLICT'}
  if($null -eq $snapshot){
   if(-not $zk.SetStrCardNumber([string]$inputJob.snapshot.profile.card)){Stop-SdkOperation 'DEVICE_RESTORE_FAILED'}
   if(-not $zk.SSR_SetUserInfo(1,$inputJob.pin,[string]$inputJob.snapshot.profile.name,[string]$inputJob.snapshot.profile.password,0,[bool]$inputJob.snapshot.profile.enabled)){Stop-SdkOperation 'DEVICE_RESTORE_FAILED'}
  }
  foreach($finger in $inputJob.snapshot.fingers){
   if(-not $zk.SetUserTmpExStr(1,$inputJob.pin,[int]$finger.index,[int]$finger.flag,[string]$finger.template)){Stop-SdkOperation 'DEVICE_RESTORE_FAILED'}
  }
  [void]$zk.RefreshData(1)
  if(-not (Match-Snapshot (Read-Snapshot) $inputJob.snapshot)){Stop-SdkOperation 'DEVICE_RESTORE_NOT_CONFIRMED'}
  @{ok=$true;restored=$true}|ConvertTo-Json -Compress
 }
}catch{
 $code=[string]$_.Exception.Message
 if($code -notmatch '^[A-Z_]{1,40}$'){$code='SDK_OPERATION_FAILED'}
 @{ok=$false;code=$code}|ConvertTo-Json -Compress
 exit 1
}finally{if($zk){try{$zk.Disconnect()}catch{};[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($zk)}}
