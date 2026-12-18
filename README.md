# 옷 연성 옵션 계산기

스크린샷을 올리거나 옵션과 수치를 입력하면 품질과 나올 확률을 계산하는 비공식 계산기입니다.

사이트: https://whitepenguin27.github.io/option-calc/

- 품질 = (수치 − 최소) ÷ (최대 − 최소)
- 옵션 확률은 게임 내 표시 기준, "이 품질 이상 확률"은 개인 뽑기 기록 130회 기반 추정치입니다.
- 스크린샷 글자 인식은 브라우저 안에서만 처리합니다(Tesseract.js).

## 파일

- `index.html` 계산기
- `records.html` 뽑기 기록 (품질 1% 단위 그래프, 전체 기록과 품질 막대)
- `simulation.html` 연성 시뮬레이션 (직접 뽑아 보기, 원하는 옵션이 나올 때까지)
- `options.js` 옵션 확률표, 확률 모델, 공용 계산 (세 페이지가 함께 사용)
- `style.css` 공용 스타일
- `stats.json` 통계 자료(뽑기 기록)

## 고친 뒤 올리기 전에

`style.css` 나 `options.js` 를 고쳤으면 아래를 실행합니다. 세 HTML 이 부르는 주소 뒤의 `?v=` 값이 바뀌어, 방문자 브라우저가 예전 파일을 붙들고 있지 않게 됩니다.

```
python tools/stamp.py
```

## 통계 자료 갱신

`stats.json` 은 `옵션 확률표.xlsx` 의 뽑기 기록에서 만듭니다.

```
python tools/export_stats.py "옵션 확률표.xlsx" stats.json
```
