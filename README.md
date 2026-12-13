# 홀덤, 한 수씩 — 입문자 바이블

텍사스 홀덤을 처음 시작하는 사람을 위한 인터랙티브 웹앱입니다. 규칙과 쇼다운부터 조합·확률·기대값까지 한 권으로 읽고, 포지션·레인지·베팅 사이징·확률 표를 화면에서 바로 확인합니다.

- 앱: https://lukeleekr.github.io/holdem-handranking-academy/
- 핸드 랭킹 아카데미: https://lukeleekr.github.io/holdem-handranking-academy/academy.html

## 무엇이 들어 있나

| 화면 | 내용 |
| --- | --- |
| 시작 | 읽기 진행률, 이어 읽기, 3분 요약 |
| 가이드 | 6인 테이블 포지션 SVG(자리별 오픈 전략), 한 판 진행 흐름 SVG, 포지션별 169칸 오픈/콜/3-bet 레인지, 베팅 사이징 공식과 계산기, 초보자 실수 TOP 5, 뱅크롤·틸트 체크리스트 |
| 바이블 | 14개 장 · 676개 읽기 위치. **본편**(개념 311개 위치)과 **연습·드릴**(535문항) 분리, 목차·검색·책갈피·글자 크기·스와이프 |
| 치트시트 | 족보 10단계, 2/4 법칙, 아웃 2~15 확률표, 베팅 크기별 필요 승률, 포지션·오픈 크기 |
| 아카데미 | 기존 G1~G8 핸드 랭킹 학습·암기·공간 기억 훈련 (academy.html) |

## 파일 구조

```
index.html            앱 셸 (시작·가이드·바이블·치트시트)
academy.html          핸드 랭킹 아카데미 (기존 기능 + 포지션 레인지 강조)
assets/app.css        스타일 (라이트/다크)
assets/app.js         화면 로직, 리더, 레인지·확률 계산기
data/book-data.json   본문 데이터 (1,604쪽 → 676개 읽기 위치로 묶음)
manifest.webmanifest  PWA 매니페스트 (standalone)
sw.js                 서비스 워커 (오프라인 캐시)
icon.svg, icon-*.png  아이콘
```

## 데이터에 반영한 검수 수정 (PR #97)

- 매트릭스 칸의 출처 라벨을 `Hand Ranking Academy v11 그룹` + `Sklansky–Malmuth 보완`으로 정리 (정의 없는 "Mr. Twice 분류" 제거)
- 파일에 없는 첨부물을 가리키던 표현 정리: "첨부 목차" → "원저", "첨부 사진"/"사진 속" → "원저 사례"/"예제"
- 국문 오류: "콜의 매력이 줄 수 있다" → "줄어든다", "빅블라인드 앤티 600다" → "600이다", 위치 194 순환 정의, 위치 12 체크 설명 분리
- 위치 291 예제 라벨 "팟 18" → "K♥J♥의 작은 베팅"
- 출처 제목을 URL당 하나로 정규화하고, YES24 대소문자 중복 주소를 합침. `wsop.gg-global-cdn.com` PDF는 호스트가 드러나는 제목으로 수정
- 정적 본문 사본 제거(데이터 한 벌), `<main>` 하나로 정리

## 로컬에서 열기

```bash
python3 -m http.server 8000
# http://localhost:8000/
```

서비스 워커와 JSON fetch 때문에 `file://`이 아니라 로컬 서버로 열어야 합니다.

## 배포

`main` 브랜치에 푸시하면 GitHub Pages(`/ (root)`)에 그대로 반영됩니다.

정적 자산을 고쳤을 때는 세 곳의 버전을 함께 올립니다. 서비스 워커가 오래된 파일을 계속 돌려주는 것을 막기 위해서입니다.

1. `index.html`의 `assets/app.css?v=…`, `assets/app.js?v=…`
2. `sw.js`의 `QUERY` (위 값과 동일하게)와 `ASSETS`의 `book-data.json?v=…`
3. `assets/app.js`의 `fetch('./data/book-data.json?v=…')`
4. `sw.js`의 `VERSION` (캐시 이름)

본문만 고쳤다면 `data/book-data.json?v=` 값과 `VERSION`만 올려도 됩니다.

## 게임 효과음

[Kenney Vleugels의 Casino Audio 1.1](https://kenney.nl/assets/casino-audio) ([CC0](https://creativecommons.org/publicdomain/zero/1.0/))을 편집해 사용합니다. [원본 배포처](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips)에서 받은 소리를 다듬고 음량을 맞춘 뒤 32 kHz, 16비트 모노 WAV 한 파일에 200 ms씩 담았습니다.

`assets/table-foley.wav`에 들어 있는 샘플 순서는 다음과 같습니다.

- 0–9번은 chip-lay 1~3, chips-collide 1~4, chips-stack 1·2·6입니다.
- 10–12번은 chips-handle 1과 chips-handle 5의 두 구간입니다.
- 13–23번은 card-slide 1·2·5·6, card-place 1~4, card-shove 1·3, card-fan 1입니다.

`assets/table-sound.js`가 상황별로 소리를 섞습니다. 체크는 합성음을 사용하며, 파일을 불러오지 못하면 나머지 동작도 합성음으로 재생합니다.

## 2~6인 캐시게임

게임하기에서 테이블 인원과 시작 스택을 선택합니다. 기본값은 6인 100BB(200칩)이며 블라인드는 1칩과 2칩입니다. 인원과 시작 스택 조합별로 현재 핸드를 기기에 저장합니다. 잔액이 0인 자리만 다음 핸드 직전에 재충전합니다. 새 테이블을 열면 봇의 성향과 스택이 초기화되고, 끝난 핸드 기록은 유지됩니다. 기존 1대1 모드의 기록과 진행 상황은 별도로 보관합니다.

봇은 7가지 기본 성향에 5가지 변화를 준 35개 설정 중에서 고릅니다. 자신의 두 장과 공개 보드, 베팅 상황을 바탕으로 결정하는 규칙 기반 연습 상대입니다. 복기에는 폴드한 상대의 카드를 기록하지 않습니다.

- `assets/cash.js`에서 베팅 순서와 올인, 팟 분배, 봇의 행동을 처리합니다.
- `assets/tables.js`에서 좌석과 액션, 테이블 전환, 한국시간 날짜별 복기와 TXT 내보내기를 처리합니다.
- Node.js 24에서 `node --test tests/*.mjs`로 테스트합니다.
