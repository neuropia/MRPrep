# MRPrep

**▶ 웹에서 바로 쓰기: https://neuropia.github.io/MRPrep/** · [설치 파일 받기 (Windows · macOS · Linux)](https://github.com/neuropia/MRPrep/releases/latest)

찬양팀 공연·예배 준비용 MR 정리 도구입니다. MR 파일을 넣으면 한 번에:

1. **깨진 한글 파일 이름 복원**: macOS는 한글 파일 이름을 자모가 분리된 형태(NFD)로 저장합니다. 그래서 윈도우·리눅스에서는 `ㅈㅜㄴㅣㅁ`처럼 깨져 보이는데, 이를 정상 한글(NFC)로 고칩니다. 맥에서 압축한 ZIP(UTF-8 표시가 없는 경우)과 윈도우에서 압축한 ZIP(CP949)도 이름을 바르게 읽고, `__MACOSX`·`._파일`·`.DS_Store` 같은 찌꺼기 파일은 뺍니다.
2. **WAV·AIFF → MP3 변환**: 16/24/32bit, float, 96kHz WAV/AIFF를 모두 지원합니다. 결과는 CBR MP3(320/256/192kbps)라서 어떤 플레이어에서도 재생 시간이 정확하게 나옵니다. M4A·FLAC도 브라우저가 지원하면 변환됩니다.
3. **깨진 한글 태그 복원**: 파일에 이미 들어 있는 태그(MP3의 ID3v1·ID3v2.2/2.3/2.4, WAV의 LIST-INFO·id3 청크, AIFF의 NAME·AUTH·ANNO·ID3 청크)를 읽어 한글을 고칩니다.
   - 윈도우 한글(CP949)인데 Latin-1로 표시된 것: `ÁÖ´ÔÀÇ ¸¶À½` → `주님의 마음`
   - UTF-8이 CP1252로 잘못 읽혀 저장된 것: `ì£¼ì¼ì˜ˆë°°` → `주일예배`
   - 맥에서 자모가 분리된 채(NFD) 저장된 것
   - `Café`, `Señor`처럼 원래 라틴 문자인 것은 건드리지 않습니다.
   - 고친 항목은 목록에 **태그 복원** 표시와 함께 `고치기 전 → 고친 후`로 보여 줍니다.
   - 설정의 아티스트·앨범·장르·연도·메모 칸을 비워 두면 고친 원래 값을 그대로 씁니다.
4. **제목 태그 자동 입력**: 기존 태그에 제목이 있으면 그 제목을, 없으면 파일 이름에서 제목을 만듭니다(앞 번호 제거, `_` → 띄어쓰기, MR 표기 정리). 설정에서 "항상 파일 이름에서"로 바꿀 수 있습니다. 앨범(예: `2026.12.06 주일예배`), 아티스트, 장르, 트랙 번호도 함께 넣습니다. 태그는 **ID3v2.3 + UTF-16** 형식이라 윈도우 탐색기, 차량용·외장 플레이어에서 한글 제목이 잘 보입니다. 원래 MP3인 파일은 다시 인코딩하지 않고 태그만 새로 씁니다.
5. **저장**: `01. 제목.mp3`처럼 콘티 순서대로 이름을 붙여 폴더에 바로 저장하거나 ZIP으로 받습니다. 저장되는 ZIP은 UTF-8 표시가 들어가서 윈도우에서 풀어도 한글이 깨지지 않습니다. 악보 PDF 같은 다른 파일도 이름만 고쳐서 함께 담을 수 있습니다.

파일은 모두 내 컴퓨터 안에서만 처리되고 어디에도 업로드되지 않습니다.

## 쓰는 방법

| 환경 | 방법 |
|---|---|
| **Windows** | [릴리스](https://github.com/neuropia/MRPrep/releases/latest)에서 `MRPrep-Setup-1.0.1.exe`(설치형) 또는 `MRPrep-1.0.1-portable.exe`(설치 없이 실행)를 받습니다. 처음 실행할 때 SmartScreen 창이 뜨면 **추가 정보 → 실행**을 누릅니다. |
| **macOS** | [릴리스](https://github.com/neuropia/MRPrep/releases/latest)에서 `MRPrep-1.0.1-mac-universal.dmg`(Intel·Apple Silicon 공용)를 받아 앱을 응용 프로그램 폴더로 끌어다 놓습니다. Apple 서명·공증을 받은 앱이라 경고 없이 바로 열립니다. |
| **Linux** | [릴리스](https://github.com/neuropia/MRPrep/releases/latest)에서 `MRPrep-1.0.1-linux-x86_64.AppImage`(실행 권한을 주고 바로 실행) 또는 `MRPrep-1.0.1-linux-amd64.deb`(Debian·Ubuntu 설치형)를 받습니다. |
| **Web** | **https://neuropia.github.io/MRPrep/** 에서 바로 사용. Chrome·Edge에서는 주소창의 "설치" 버튼으로 앱처럼 설치할 수 있고, 오프라인에서도 열립니다(PWA). `app/`이 바뀌어 main에 푸시되면 자동으로 다시 배포됩니다(`.github/workflows/pages.yml`). |

화면에 파일, 폴더, ZIP을 끌어다 놓으면 바로 변환이 시작됩니다. 변환이 진행되는 동안 제목을 고치거나 ▲▼로 순서를 바꿀 수 있습니다. 변환을 다시 하지 않아도 태그와 파일 이름에 바로 반영됩니다. ▶ 버튼으로 원본을 미리 들어볼 수 있습니다.

> 폴더에 바로 저장하는 기능은 데스크톱 앱과 Chrome·Edge에서 지원됩니다. Firefox·Safari에서는 ZIP으로 받거나 파일을 하나씩 받습니다.

## 개발

```powershell
npm install
```

```powershell
npm start          # 데스크톱 앱 실행 (Electron)
```

```powershell
npm run web        # 웹 버전 http://localhost:5178
```

```powershell
npm run dist:win   # Windows 설치 파일 → dist/
```

### GitHub Actions로 세 OS 한 번에 빌드

`.github/workflows/build.yml`이 Windows(`.exe`)·macOS(`.dmg`, 인텔·애플실리콘 겸용)·Linux(`.AppImage`, `.deb`)를 각 OS의 서버에서 빌드합니다.

- **main에 푸시하거나 Actions 탭에서 "Build" → Run workflow**: 실행이 끝나면 그 실행 페이지 아래 **Artifacts**에서 `MRPrep-windows` / `MRPrep-macos` / `MRPrep-linux`를 받습니다.
- **릴리스**: 아래 두 줄이면 됩니다. 빌드가 끝나면 GitHub **Releases**에 설치 파일이 자동으로 올라갑니다. 팀원에게는 Releases 링크만 공유하면 됩니다.
  ```bash
  npm version patch -m "Release %s"   # 1.0.1 → 1.0.2 (기능 추가는 minor, 큰 변경은 major)
  git push --follow-tags              # main과 v1.0.2 태그를 함께 올림 → 릴리스 빌드 시작
  ```
  `npm version`은 package.json 버전을 올리고, README의 설치 파일 이름 버전도 새 버전으로 바꾼 뒤(`scripts/sync-readme-version.js`) 커밋과 태그를 한 번에 만듭니다. 태그와 package.json 버전이 다르면 빌드하지 않고 멈추니, 태그는 `git tag`로 직접 만들지 말고 `npm version`으로 만드세요.

> 맥 앱은 저장소 Secrets(`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`)로 Developer ID 서명과 Apple 공증을 받습니다. Secrets가 없으면 서명 없이 빌드되고, 그 앱은 처음 열 때 "확인되지 않은 개발자" 경고가 뜹니다(Finder에서 **우클릭 → 열기**). 윈도우 설치 파일은 서명이 없어서 SmartScreen에서 "추가 정보 → 실행"을 눌러야 합니다.

### 구조

```
app/                 웹앱 (데스크톱 앱도 이 화면을 그대로 사용)
  index.html, style.css
  js/names.js        NFC 복원, 제목 만들기, 안전한 파일 이름
  js/audio.js        WAV/AIFF 직접 해석 + 브라우저 디코더, 리샘플
  js/mp3.js          LAME MP3 인코딩 (Web Worker 병렬, 안 되면 메인 스레드)
  js/id3.js          ID3v2.3 쓰기 · 기존 태그 제거
  js/tags.js         기존 태그 읽기(MP3/WAV/AIFF) + 깨진 한글 복원
  js/zip.js          ZIP 읽기(맥/윈도우 이름 처리) · 쓰기(UTF-8)
  vendor/lame.min.js @breezystack/lamejs 1.2.7 (LGPL v3, 수정 없음)
  vendor/*.txt       LGPL·GPL v3 전문
  licenses.html      앱 안 오픈소스 라이선스 페이지
  sw.js, manifest.webmanifest   PWA(오프라인·설치)
electron/            데스크톱 껍데기 (app:// 프로토콜, 폴더 저장)
build/make-icon.js   아이콘 PNG 생성
```

## 문의

사용 중 궁금한 점, 버그, 기능 제안은 [Issues](https://github.com/neuropia/MRPrep/issues)에 남겨 주세요. 오른쪽 위 **New issue**를 누르고 어떤 상황에서 무엇이 안 되는지 적어 주시면 됩니다. 쓰는 방식(웹 또는 설치 앱)과 버전(예: 1.0.1), 운영체제(Windows/macOS/Linux)를 함께 적어 주시면 빨리 확인할 수 있습니다. 문제가 생긴 파일이 있으면 파일 이름과 형식(WAV, MP3 등)도 알려 주세요. 파일 자체를 올릴 때는 누구나 볼 수 있는 공개 게시판이라는 점을 생각해 주세요.

## 라이선스

- **MRPrep 코드**: [MIT](LICENSE) — 자유롭게 쓰고, 고치고, 다시 배포할 수 있습니다. 저작권 표시만 남겨 주세요.
- **MP3 인코더 `app/vendor/lame.min.js`**: [lamejs](https://github.com/shijinyu/lamejs)(`@breezystack/lamejs` 1.2.7, LAME 기반)는 **GNU LGPL v3**이며 MIT 적용 대상이 아닙니다. 수정하지 않은 원본을 별도 파일로 사용합니다. 전문은 `app/vendor/LGPL-3.0.txt`, `app/vendor/GPL-3.0.txt`에 있습니다.
- 자세한 고지는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)와 앱 상단의 **오픈소스 라이선스** 페이지에 있습니다.
