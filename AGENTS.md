# 프로젝트 작업 규칙

이 프로젝트는 Vanilla JavaScript와 Vite를 사용합니다. 코드 작업 전에 이 규칙을 확인합니다.

1. HTML, CSS, JavaScript는 각각 별도의 파일에 작성합니다.
2. `index.html`과 `vite.config.js` 등 설정 파일은 프로젝트 루트에 둡니다. 애플리케이션의 CSS와 JavaScript 파일은 `src/`에 둡니다.
3. JavaScript는 ES 모듈로 연결합니다. CSS는 JavaScript 진입 파일에서 `import`하여 Vite 빌드에 포함합니다.
4. 외부 JavaScript 라이브러리는 `npm install`로 설치하고 `import`하여 사용합니다. CDN은 사용하지 않습니다.
5. 변경 전에 기존 파일과 설정을 확인하고 필요한 부분만 수정합니다.

## 빌드와 배포

Vite는 루트의 `index.html`, `student.html`, `teacherMonitor.html`을 `dist/`에 빌드합니다. `npm run build`로 빌드를 검증합니다.

GitHub 저장소를 Netlify에 연결할 때 **Build command**에는 `npm run build`, **Publish directory**에는 `dist`를 입력합니다.
