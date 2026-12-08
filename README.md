# P2N2

**Push To Next, Push To New** — 루틴을 그대로 따라 하며 세트·중량·횟수·RPE를 기록하는 미니멀 운동 기록 트래커(PWA).

세트 체크와 동시에 **자동 휴식 타이머**가 돌고, 모든 입력이 **기기 안(IndexedDB)에 즉시 저장**됩니다.
계정도 서버도 없고, 설치하면 오프라인에서도 그대로 동작합니다.

- **로컬 저장** — 기록은 브라우저 IndexedDB에만 저장. 전송·수집 없음
- **설치형 PWA** — manifest + service worker, 홈 화면에 추가하면 주소창 없이 실행
- **오프라인 완전 동작** — 앱 셸과 폰트까지 캐시
- **외부 요청 0** — 폰트·아이콘·스크립트 전부 로컬, 분석 도구 없음

## 바로 실행

```bash
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/index.html
```

Android Chrome 메뉴 → "홈 화면에 추가", iOS Safari 공유 → "홈 화면에 추가"로 설치합니다.
`file://`로 열어도 화면은 동작하지만 service worker(오프라인 캐시)는 http(s)에서만 등록됩니다.

## 폴더 구조

```
index.html              앱 셸 (스크립트 3개만 로드, 스크린리더 안내 영역)
manifest.webmanifest    PWA 매니페스트 (standalone, 아이콘 3종, 테마 #F5F5F7)
sw.js                   앱 셸 오프라인 캐시 (데이터는 IndexedDB, 캐시 p2n2-v1 · 폰트까지 캐시)
css/app.css             디자인 시스템 (오프화이트 #F5F5F7 · 잉크 #1D1D1F · 오로라 그라데이션 ·
                        화이트 플로팅 카드 · 3D 다크 캡슐 · 글로우 링), @font-face, tabular-nums
js/catalog.js           종목 카탈로그 48종 + 기본 3분할 루틴 3개
js/db.js                IndexedDB 스키마·리포지토리 (Routine / Session / LoggedSet 분리)
js/app.js               화면·라우터·세트 편집·휴식 타이머·요약·기록·1RM·설정
fonts/                  내장 웹폰트 (Pretendard 3웨이트 + Outfit 3웨이트, woff2) + OFL 라이선스
icons/                  앱 아이콘 (192 / 512 / maskable / apple-touch) + icon.svg
```

## 기능

| 영역 | 내용 |
|---|---|
| 홈 | 다음 루틴 카드 + 원탭 시작, 진행 중 세션 복구 배너, 이번 주 스트립, 주간 운동/볼륨/세트 |
| 루틴 | 목록, 생성·편집(이름·종목·세트·횟수 범위·휴식), 드래그 순서 변경, 삭제, 샘플 3분할, 자유 운동 |
| 종목 | 48종 카탈로그(주동근·부위·기구), 검색·부위 필터, 커스텀 종목 |
| 운동 실행 | 컴팩트 세트 테이블(직전 → kg → 회 → RPE → ✓), 시스템 숫자 키패드, 경과 시간, 세트 추가·종목 교체·순서·휴식 변경, 종목 메모 |
| 휴식 타이머 | 체크 즉시 시작, 하단 고정 바, −15/+15/건너뛰기, 체크 해제 시 정리, 종료 시 진동·토스트 |
| 요약 | 총 볼륨(Σ 무게×횟수), 세트 수, 소요 시간, PR 배지, 6축 레이더 부위 밸런스, 종목별 볼륨·최고 e1RM |
| 기록 | 월 캘린더, 최근 6회 볼륨 막대, 추정 1RM 스파크라인 → 종목별 상세(기간 필터·라인 차트·세션 표) |
| 설정 | JSON 내보내기/가져오기, 전체 초기화, 데이터 요약 |

**순서 변경** — HTML5 Drag and Drop은 모바일 터치에서 동작하지 않아 **Pointer Events**로 직접 구현했습니다. 손잡이에서만 드래그가 시작되고(6px 임계), 끄는 동안 자동 스크롤, 놓으면 `orderIndex`를 다시 매겨 한 트랜잭션에 저장합니다. 키보드로는 `ArrowUp`/`ArrowDown`과 `↑`/`↓` 버튼, 이동 결과는 `aria-live`로 안내합니다.

**추정 1RM** — Epley `무게 × (1 + 횟수 / 30)`. 완료된 세션의 작업 세트만 사용하고(웜업 제외), 세션 1개 = 점 1개. 저장하지 않고 매번 계산하는 파생값이라 원본 기록을 고치면 그래프도 함께 맞습니다.

## 데이터 구조 (루틴 템플릿 ↔ 실제 세션 분리)

```
routines            { id, title, orderIndex, exercises[] }        ← 템플릿
  exercises[]       { exerciseId, targetSets, targetRepMin, targetRepMax, restSec }

sessions            { id, routineId?, title, startedAt, endedAt?, status,
                      totalVolumeKg, totalSets, restEndsAt, restSE }   ← 실제 수행 헤더
sessionExercises    { id, sessionId, exerciseId, orderIndex, restSec, targetSets, replacedFrom? }
loggedSets          { id, sessionId, sessionExerciseId, exerciseId, setIndex, setType,
                      weightKg, reps, rpe, isCompleted, completedAt, historyAt }
bodyWeights         { date, weightKg }
```

핵심 원칙

1. **운동 시작 시 복사** — 루틴의 종목·목표 세트·휴식을 세션으로 복사한다. 이후 루틴을 고쳐도 진행 중인 운동과 과거 기록은 바뀌지 않는다.
2. **세션 수정은 세션에만** — 운동 중 종목 교체·순서 변경은 `sessionExercises`만 바꾸고, 루틴 반영은 완료 요약에서 명시적으로 눌렀을 때만 한다.
3. **세트 단위 트랜잭션** — 입력은 그 세트 레코드만 `put`. 완료 체크는 `세트 완료 + restEndsAt`을 한 트랜잭션에 묶고, 저장을 다시 읽어 확인한 뒤 UI를 확정한다.
4. **복구는 시각 기반** — 앱을 껐다 켜면 `restEndsAt`으로 남은 초를 재계산하고, `IN_PROGRESS` 세션은 홈의 "이어서 하기" 배너로 돌아온다.
5. **직전 기록** — `[exerciseId, historyAt]` 인덱스에서 가장 최근 완료 세션만 역순으로 읽어 세트 번호별로 매칭한다.

## 디자인

라이트 웰니스 UI(Bevel / Gentler Streak / Apple Modern 톤) — 배경 `#F5F5F7`, 본문 `#1D1D1F`, 포인트 코랄 `#FF6B4A` ↔ 스카이 `#6EC6D9` ↔ 민트 `#26C9B4`.

- 화이트 플로팅 카드(이중 소프트 섀도우 + 상단 내부 하이라이트)
- 3D 다크 캡슐 위젯 + 네온 글로우 링(주간 목표, 휴식 타이머, 1RM 차트)
- 블랙 필 CTA, 프로스티드 글래스 오버레이·바텀시트
- 아이콘은 전부 둥근 아웃라인 SVG(1.8px, round cap)

**폰트**는 앱이 직접 들고 있어 오프라인에서도 같은 타이포가 나옵니다.
한글 본문·제목은 **Pretendard**(400/700/800, KS X 1001 서브셋 woff2), 숫자·영문 포인트는 **Outfit**(600/700/800)을 쓰고, 숫자는 `tabular-nums`로 고정폭을 유지해 타이머가 흔들리지 않습니다.
두 폰트 모두 **SIL Open Font License 1.1**로 상업적 사용·재배포가 가능합니다(`fonts/LICENSE-*.txt`).

## 검증

Playwright(Chromium, 390×844, DPR2, ko-KR)로 실제 UI를 조작해 확인했습니다.

| 세트 | 내용 | 결과 |
|---|---|---|
| P0 | 루틴 → 완주, 휴식 타이머, 강제 종료 후 복구, 직전 기록, 템플릿 격리 | 18/18 통과 |
| P1 | 드래그·키보드 순서 변경, 세션 저장, e1RM 계산·웜업 제외·기간 필터, 기록 탭 연동 | 22/22 통과 |
| 배포 준비 | 파일 200, 매니페스트, SW 등록·캐시, 오프라인 재실행, 외부 요청 없음, 개인정보 없음 | 11/11 통과 |

## 개인정보

이 앱은 **어떤 데이터도 서버로 보내지 않습니다.** 기록은 기기의 IndexedDB에만 남고, 백업은 설정의 JSON 내보내기로 직접 받습니다. 계정·로그인·광고·분석 도구가 없습니다.

## 배포

정적 호스팅이면 어디든 됩니다(`index.html`이 루트).
GitHub Pages는 저장소 Settings → Pages에서 브랜치 루트(`/`)를 지정하면 되고, Cloudflare Pages·Netlify·Vercel은 저장소를 연결하면 빌드 없이 그대로 올라갑니다. 하위 경로(`/p2n2/`)에 올려도 `start_url`·`scope`가 상대경로(`./`)라 그대로 동작합니다.
Android 앱으로 감쌀 때는 [PWABuilder](https://www.pwabuilder.com)에 배포 URL을 넣거나 `bubblewrap init --manifest <URL>/manifest.webmanifest`로 TWA를 만들고, `.well-known/assetlinks.json`으로 도메인을 연결합니다.
