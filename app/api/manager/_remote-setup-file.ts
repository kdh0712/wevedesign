// The Windows file behind 원격 지원 → 설치 파일 받기: it installs RustDesk, points it at our own server and reports the PC's
// number, so a staff member only double-clicks and presses 예 (asked for by the 대표 on 2026-12-29).
// The server's address and key come from the server's settings, never from this repository: it is public.
import { RUSTDESK_DOWNLOAD_SHA256, RUSTDESK_DOWNLOAD_URL } from '../../lib/remote-support.ts';

export type RemoteServerSettings = { host: string; key: string };

export const SETUP_FILE_NAME = 'WEVE-원격지원-설치.bat';

// Null when either is missing or not what it should be. Both are written into a file that runs as administrator.
export function remoteServerSettings(env: Record<string, string | undefined> = process.env): RemoteServerSettings | null {
  const host = env.REMOTE_SUPPORT_HOST?.trim() ?? '';
  const key = env.REMOTE_SUPPORT_KEY?.trim() ?? '';
  return /^[A-Za-z0-9][A-Za-z0-9.-]{2,252}$/.test(host) && /^[A-Za-z0-9+/]{43}=$/.test(key) ? { host, key } : null;
}

// What RustDesk takes with --config and from the clipboard ('서버 구성 가져오기'): base64url JSON, written backwards.
export const rustdeskSettingsText = ({ host, key }: RemoteServerSettings) =>
  [...Buffer.from(JSON.stringify({ host, relay: '', api: '', key }), 'utf8').toString('base64url')].reverse().join('');

let cp949: Map<string, [number, number]> | null = null;

// Windows' command window reads a Korean .bat in code page 949, which Node can only read; so the table is turned around.
export function toCp949(text: string): Uint8Array {
  if (!cp949) {
    cp949 = new Map();
    const decoder = new TextDecoder('euc-kr');
    for (let lead = 0x81; lead <= 0xfe; lead += 1) {
      for (let trail = 0x41; trail <= 0xfe; trail += 1) {
        const letter = decoder.decode(Uint8Array.of(lead, trail));
        if ([...letter].length === 1 && letter !== '\ufffd' && !cp949.has(letter)) cp949.set(letter, [lead, trail]);
      }
    }
  }
  const bytes: number[] = [];
  for (const letter of text) {
    const code = letter.codePointAt(0)!;
    const pair = code < 0x80 ? [code] : cp949.get(letter);
    if (!pair) throw new Error(`'${letter}' cannot be written in a Windows command file`);
    bytes.push(...pair);
  }
  return Uint8Array.from(bytes);
}

// No parentheses around several lines and no quotes inside quotes: the command window reads both in surprising ways.
// It leaves the folder it was opened in first, because the window would run a curl.exe lying there, and looks for programs only
// where Windows keeps its own: other tools bring a different 'find'. CONF is what RustDesk's
// service reads; until the service answers, RustDesk writes to and reads from the signed-in user's own settings instead, so its
// own word is taken only when that file never appears. The number is read ten seconds later: our server may give out a new one.
// The elevated copy is started through cmd with doubled quotes, because 'WEVE (1).bat' does not start as administrator otherwise.
const TEMPLATE = String.raw`@echo off
setlocal
chcp 949 >nul
title WEVE 원격 지원 준비
set "SELF=%~f0"
set "WORK="
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\Wbem;%SystemRoot%\System32\WindowsPowerShell\v1.0"
cd /d "%SystemRoot%\System32"
fltmc >nul 2>&1
if not errorlevel 1 goto admin
echo.
echo  잠시 뒤 이 앱을 허용할지 묻는 창이 떠요. [예]를 눌러 주세요.
powershell -NoProfile -Command "$q=[char]34; Start-Process -FilePath $env:ComSpec -Verb RunAs -ArgumentList ('/c '+$q+$q+$env:SELF+$q+$q)"
if errorlevel 1 goto denied
exit /b 0

:admin
set "PF=%ProgramFiles%"
if defined ProgramW6432 set "PF=%ProgramW6432%"
set "RD=%PF%\RustDesk\RustDesk.exe"
set "PC="
set "CONF=%SystemRoot%\ServiceProfiles\LocalService\AppData\Roaming\RustDesk\config\RustDesk2.toml"
set "WORK=%PF%\weve-remote-%RANDOM%%RANDOM%"
mkdir "%WORK%"
if errorlevel 1 goto nofolder
echo.
echo  이 PC의 원격 지원을 준비하고 있어요. 이 창을 닫지 마세요.
echo.
if exist "%RD%" goto installed
echo  [1/3] RustDesk를 받고 있어요. 1~2분 걸려요.
curl --ssl-no-revoke -fL --progress-bar --retry 2 --connect-timeout 20 --max-time 900 -o "%WORK%\rustdesk-setup.exe" "{URL}"
if errorlevel 1 goto nodownload
certutil -hashfile "%WORK%\rustdesk-setup.exe" SHA256 | findstr /i /c:"{SHA256}" >nul
if errorlevel 1 goto wrongfile
echo        RustDesk를 설치하고 있어요.
start "" /wait "%WORK%\rustdesk-setup.exe" --silent-install
set "TRIES=0"
:waitinstall
if exist "%RD%" goto installed
set /a TRIES+=1
if %TRIES% geq 45 goto noinstall
ping -n 3 127.0.0.1 >nul
goto waitinstall

:installed
echo  [2/3] 우리 회사 설정을 넣고 있어요.
set "TRIES=0"
:waitservice
sc query RustDesk | find "RUNNING" >nul
if not errorlevel 1 goto config
set /a TRIES+=1
if %TRIES% equ 5 sc start RustDesk >nul 2>&1
if %TRIES% equ 10 start "" "%RD%" --install-service
if %TRIES% geq 25 goto noservice
ping -n 3 127.0.0.1 >nul
goto waitservice

:config
set "TRIES=0"
:waitconfig
start "" /wait "%RD%" --config {SETTINGS}
findstr /l /c:"{HOST}" "%CONF%" >nul 2>&1
if errorlevel 1 goto notyet
findstr /l /c:"{KEY}" "%CONF%" >nul 2>&1
if not errorlevel 1 goto number
:notyet
set /a TRIES+=1
if %TRIES% geq 20 goto noconfig
if %TRIES% lss 10 goto configagain
if exist "%CONF%" goto configagain
"%RD%" --option custom-rendezvous-server | findstr /l /c:"{HOST}" >nul
if not errorlevel 1 goto number
:configagain
ping -n 3 127.0.0.1 >nul
goto waitconfig

:number
echo  [3/3] PC 번호를 등록하고 있어요.
set "TRIES=0"
ping -n 11 127.0.0.1 >nul
:waitnumber
"%RD%" --get-id | findstr /r "^[0-9]" > "%WORK%\id.txt"
set /p PC=<"%WORK%\id.txt"
if defined PC goto report
set /a TRIES+=1
if %TRIES% geq 15 goto nonumber
ping -n 3 127.0.0.1 >nul
goto waitnumber

:report
curl --ssl-no-revoke -fsS --retry 2 --connect-timeout 20 --max-time 60 -o nul -d "token={TOKEN}" -d "pc=%PC%" "{ORIGIN}/api/manager/remote-support/ready"
if errorlevel 1 goto noreport
echo.
echo  준비가 끝났어요! 관리 페이지의 [원격 지원] 창이 저절로 바뀌어요.
set "RESULT=0"
goto finish

:denied
echo.
echo  [예]를 누르지 않아 준비하지 못했어요. 파일을 다시 더블클릭해 주세요.
set "RESULT=1"
goto finish

:nofolder
set "WHY=임시 폴더를 만들지 못했어요."
goto failed
:nodownload
set "WHY=RustDesk를 받지 못했어요. 인터넷 연결을 확인해 주세요."
goto failed
:wrongfile
set "WHY=받은 RustDesk 파일이 원래 파일과 달라서 설치하지 않았어요."
goto failed
:noinstall
set "WHY=RustDesk가 설치되지 않았어요. 백신이 막았는지 확인해 주세요."
goto failed
:noservice
set "WHY=RustDesk가 켜지지 않았어요. PC를 다시 시작해 주세요."
goto failed
:noconfig
set "WHY=회사 설정이 들어가지 않았어요."
goto failed
:nonumber
set "WHY=PC 번호를 읽지 못했어요."
goto failed

:failed
echo.
echo  %WHY%
echo  이 파일을 한 번 더 더블클릭해 보세요. 그대로면 [원격 지원] 창의 [직접 하기]를 눌러 주세요.
set "RESULT=2"
goto finish

:noreport
echo.
echo  설치와 설정은 끝났는데 번호를 등록하지 못했어요. 파일을 받은 지 1시간이 지나면 이래요.
echo  [원격 지원] 창의 [직접 하기]에 이 번호를 넣어 주세요:  %PC%
set "RESULT=3"
goto finish

:finish
if defined WORK if exist "%WORK%" rd /s /q "%WORK%"
echo.
pause
exit /b %RESULT%
`;

export function buildSetupFile({ settings, origin, token }: { settings: RemoteServerSettings; origin: string; token: string }): Uint8Array {
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(origin)) throw new Error('This address cannot be written into the setup file');
  if (!/^[\w.-]+$/.test(token)) throw new Error('This token cannot be written into the setup file');
  const values: Record<string, string> = {
    URL: RUSTDESK_DOWNLOAD_URL,
    SHA256: RUSTDESK_DOWNLOAD_SHA256,
    SETTINGS: rustdeskSettingsText(settings),
    HOST: settings.host,
    KEY: settings.key,
    TOKEN: token,
    ORIGIN: origin,
  };
  return toCp949(TEMPLATE.replace(/\{([A-Z0-9]+)\}/g, (_, name: string) => values[name]).replace(/\r?\n/g, '\r\n'));
}
