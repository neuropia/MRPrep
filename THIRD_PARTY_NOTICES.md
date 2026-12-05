# Third-party notices / 제3자 라이선스 고지

MRPrep 자체 코드는 [MIT 라이선스](LICENSE)입니다. 아래 구성 요소는 각자의 라이선스를 따르며 MIT 라이선스의 적용을 받지 않습니다.

## lamejs (MP3 인코더) — GNU LGPL v3

- 파일: `app/vendor/lame.min.js` (수정하지 않은 원본 빌드 `dist/lamejs.iife.js`)
- 패키지: [`@breezystack/lamejs` 1.2.7](https://www.npmjs.com/package/@breezystack/lamejs/v/1.2.7)
- 소스 코드: https://github.com/shijinyu/lamejs (원본: https://github.com/zhuker/lamejs)
- 저작권: lamejs © Alex Zhukov 및 기여자. LAME © The LAME Project 기여자
- LAME 프로젝트: https://lame.sourceforge.io/
- 라이선스: GNU Lesser General Public License v3 — 전문 [`app/vendor/LGPL-3.0.txt`](app/vendor/LGPL-3.0.txt). LGPL v3는 GNU GPL v3에 추가 조항을 붙인 형태이므로 [`app/vendor/GPL-3.0.txt`](app/vendor/GPL-3.0.txt)도 함께 제공합니다.

MRPrep는 lamejs를 수정하지 않았으며 별도 파일로 불러서 사용합니다. 이 파일을 다른 버전(직접 수정한 버전 포함)으로 바꿔 쓸 수 있습니다.

- 웹: `app/vendor/lame.min.js`를 교체
- 데스크톱 앱: 설치 폴더의 `resources/app.asar.unpacked/app/vendor/lame.min.js`를 교체 (macOS는 `MRPrep.app/Contents/Resources/...`)

## Electron / Chromium

데스크톱 앱에 포함된 Electron(MIT)과 Chromium 및 그 구성 요소의 라이선스는 설치 폴더의 `LICENSE.electron.txt`, `LICENSES.chromium.html`에 들어 있습니다.
